"""Organization Matching, Multi-Org Split, Intelligent Fallback, and Recipient Review endpoints."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth import get_current_user, require_roles
from app.config import get_settings
from app.database import db_manager, get_db
from app.ml.demand_forecaster import demand_forecaster
from app.models.schemas import MatchingRequest, OrganizationResponseRequest, UserRole
from app.security import sanitize_text
from app.services.event_service import event_service
from app.services.langgraph_agent import run_autonomous_coordination
from app.services.notification_service import notification_service

router = APIRouter(prefix="/api/matching", tags=["Matching & Fallback"])


@router.post("/inventory/{lot_id}/run")
async def run_matching_for_lot(
    lot_id: str,
    payload: MatchingRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    lot = await db["inventory_lots"].find_one({"id": lot_id})
    if not lot:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory lot not found.")
    if current_user["role"] == UserRole.BUSINESS.value and lot["business_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this inventory lot.")

    donor = await db["users"].find_one({"id": lot["business_id"]})
    if not donor:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Donor account not found.")

    async with db_manager.get_lot_lock(lot_id):
        result = await run_autonomous_coordination(
            db=db,
            lot=lot,
            donor=donor,
            triggered_by=current_user["id"],
            primary_radius_km=payload.primary_radius_km,
            max_fallback_radius_km=payload.max_fallback_radius_km if payload.activate_fallback_if_needed else payload.primary_radius_km,
        )
    return result


@router.get("/allocations")
async def list_allocations(
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_db()
    settings = get_settings()
    query: Dict[str, Any] = dict(settings.prod_filter)
    role = current_user["role"]
    if role == UserRole.ORGANIZATION.value:
        query["organization_id"] = current_user["id"]
    elif role == UserRole.BUSINESS.value:
        query["business_id"] = current_user["id"]
    elif role == UserRole.DELIVERY_PARTNER.value:
        delivs = await db["deliveries"].find(
            {"$or": [{"partner_id": current_user["id"]}, {"partner_id": None, "status": "ready_for_dispatch"}]}
        ).to_list(length=300)
        alloc_ids = [d["allocation_id"] for d in delivs if d.get("allocation_id")]
        if not alloc_ids:
            return {"items": [], "total": 0}
        query["id"] = {"$in": alloc_ids}
    elif role == UserRole.SPONSOR.value:
        camps = await db["funding_campaigns"].find({"status": {"$in": ["open", "funded"]}}).to_list(length=300)
        alloc_ids = [c["allocation_id"] for c in camps if c.get("allocation_id")]
        if not alloc_ids:
            return {"items": [], "total": 0}
        query["id"] = {"$in": alloc_ids}

    docs = await db["allocations"].find(query).sort("created_at", -1).to_list(length=300)
    cleaned = [{k: v for k, v in d.items() if k != "_id"} for d in docs]
    return {"items": cleaned, "total": len(cleaned)}


@router.post("/allocations/{allocation_id}/respond")
async def respond_to_allocation(
    allocation_id: str,
    payload: OrganizationResponseRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ORGANIZATION, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    alloc = await db["allocations"].find_one({"id": allocation_id})
    if not alloc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Allocation not found.")

    if current_user["role"] == UserRole.ORGANIZATION.value and alloc["organization_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot respond to another organization's match.")

    if alloc.get("status") not in {"proposed", "awaiting_safety_approval"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Allocation cannot be modified in current status '{alloc.get('status')}'.",
        )

    now = datetime.now(timezone.utc)
    clean_notes = sanitize_text(payload.notes, max_length=400)

    if payload.action == "decline":
        async with db_manager.get_lot_lock(alloc["inventory_id"]):
            await db["allocations"].update_one(
                {"id": allocation_id},
                {"$set": {"status": "declined", "response_notes": clean_notes, "updated_at": now}},
            )
            await db["funding_campaigns"].update_many(
                {"allocation_id": allocation_id, "status": "open"},
                {"$set": {"status": "cancelled", "updated_at": now}},
            )
            await db["deliveries"].update_many(
                {"allocation_id": allocation_id, "status": {"$in": ["pending_funding", "ready_for_dispatch"]}},
                {"$set": {"status": "cancelled", "updated_at": now}},
            )
            await db["allocation_outcomes"].insert_one(
                {
                    "id": f"out-{uuid.uuid4().hex[:10]}",
                    "allocation_id": allocation_id,
                    "inventory_id": alloc["inventory_id"],
                    "organization_id": alloc["organization_id"],
                    "category": alloc.get("category"),
                    "distance_km": alloc.get("distance_km"),
                    "allocated_kg": alloc.get("allocated_kg"),
                    "match_score": alloc.get("match_score"),
                    "accepted": False,
                    "created_at": now,
                }
            )
            await db["audit_logs"].insert_one(
                {
                    "id": f"audit-{uuid.uuid4().hex[:10]}",
                    "actor_id": current_user["id"],
                    "actor_role": current_user["role"],
                    "action": "allocation_declined",
                    "target_id": allocation_id,
                    "details": clean_notes or "Organization declined allocation; initiating rematch.",
                    "created_at": now,
                }
            )

            lot = await db["inventory_lots"].find_one({"id": alloc["inventory_id"]})
            donor = await db["users"].find_one({"id": alloc["business_id"]}) if lot else None
            rematched_count = 0
            if lot and donor and lot.get("status") not in {"completed", "expired", "blocked_unsafe"}:
                rematch = await run_autonomous_coordination(
                    db=db,
                    lot=lot,
                    donor=donor,
                    triggered_by="system-rematch",
                    primary_radius_km=10.0,
                    max_fallback_radius_km=75.0,
                )
                rematched_count = len(rematch.get("allocations", []))
                if rematched_count == 0:
                    active_left = await db["allocations"].count_documents(
                        {"inventory_id": lot["id"], "status": {"$ne": "declined"}}
                    )
                    await db["inventory_lots"].update_one(
                        {"id": lot["id"]},
                        {"$set": {"status": "partially_allocated" if active_left > 0 else "listed", "updated_at": now}},
                    )

            await notification_service.create(
                user_id=alloc["business_id"],
                notif_type="allocation_declined_rematched",
                title="Recipient declined match",
                message=(
                    f"{alloc['organization_name']} declined {alloc['allocated_kg']} kg of '{alloc['inventory_title']}'. "
                    + (f"Platform proposed {rematched_count} alternative match(es)." if rematched_count else "Lot reopened for matching.")
                ),
                link_path="/dashboard/business",
                entity_id=alloc["inventory_id"],
                db=db,
                persist=False,
            )
            await db_manager.maybe_persist()
        return {"allocation_id": allocation_id, "status": "declined", "rematched_allocations": rematched_count}

    # Check if food safety human approval gate is still pending or lot quarantined
    parent_lot = await db["inventory_lots"].find_one({"id": alloc["inventory_id"]})
    if parent_lot and parent_lot.get("status") in {"quarantined", "blocked_unsafe", "expired"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Lot is unavailable for acceptance (status={parent_lot.get('status')}).",
        )
    if alloc["status"] == "awaiting_safety_approval":
        pending_safety = await db["approval_requests"].find_one(
            {"inventory_id": alloc["inventory_id"], "gate_type": "food_safety_approval", "status": "pending"}
        )
        if pending_safety:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Food safety human approval gate is still pending. Admin sign-off is required before recipient acceptance.",
            )

    # Accept allocation & configure funding mode + delivery record
    total_cost = float((alloc.get("cost_breakdown") or {}).get("total_estimated_cost_usd", 25.0))
    if payload.funding_mode.value == "self_funded":
        self_share_pct = 100.0
    elif payload.funding_mode.value == "sponsor_funded":
        self_share_pct = 0.0
    else:
        self_share_pct = payload.self_funded_share_pct if payload.self_funded_share_pct > 0 else 40.0

    self_amt = round(total_cost * (self_share_pct / 100.0), 2)
    sponsor_target = round(max(0.0, total_cost - self_amt), 2)

    campaign = await db["funding_campaigns"].find_one({"allocation_id": allocation_id})
    if not campaign:
        camp_id = f"camp-{uuid.uuid4().hex[:10]}"
        campaign = {
            "id": camp_id,
            "allocation_id": allocation_id,
            "inventory_id": alloc["inventory_id"],
            "title": f"Rescue {alloc['allocated_kg']} kg {alloc['inventory_title']} -> {alloc['organization_name']}",
            "business_name": alloc["business_name"],
            "organization_id": alloc["organization_id"],
            "organization_name": alloc["organization_name"],
            "funding_mode": payload.funding_mode.value,
            "required_amount_usd": total_cost,
            "self_funded_committed_usd": self_amt,
            "sponsor_target_amount_usd": sponsor_target,
            "sponsor_target_usd": sponsor_target,
            "funded_amount_usd": self_amt if payload.funding_mode.value == "self_funded" else 0.0,
            "status": "funded" if payload.funding_mode.value == "self_funded" else "open",
            "distance_km": alloc["distance_km"],
            "allocated_kg": alloc["allocated_kg"],
            "urgency_score": alloc.get("urgency_score", 75.0),
            "is_fallback_match": alloc.get("is_fallback_match", False),
            "is_demo_seed": False,
            "created_at": now,
            "updated_at": now,
        }
        await db["funding_campaigns"].insert_one(dict(campaign))
    else:
        funded_already = float(campaign.get("funded_amount_usd", 0.0))
        new_funded = max(funded_already, self_amt) if payload.funding_mode.value != "sponsor_funded" else funded_already
        camp_status = "funded" if new_funded >= total_cost - 0.01 else "open"
        await db["funding_campaigns"].update_one(
            {"id": campaign["id"]},
            {
                "$set": {
                    "funding_mode": payload.funding_mode.value,
                    "self_funded_committed_usd": self_amt,
                    "sponsor_target_usd": sponsor_target,
                    "funded_amount_usd": round(new_funded, 2),
                    "status": camp_status,
                    "updated_at": now,
                }
            },
        )
        campaign = await db["funding_campaigns"].find_one({"id": campaign["id"]})

    # Ensure delivery record exists
    delivery = await db["deliveries"].find_one({"allocation_id": allocation_id})
    rec_partner = alloc.get("recommended_partner") or {}
    funded_enough = float((campaign or {}).get("funded_amount_usd", 0.0)) >= total_cost - 0.01
    delivery_status = "ready_for_dispatch" if funded_enough else "pending_funding"

    if not delivery:
        delivery_id = f"deliv-{uuid.uuid4().hex[:10]}"
        delivery = {
            "id": delivery_id,
            "allocation_id": allocation_id,
            "inventory_id": alloc["inventory_id"],
            "inventory_title": alloc["inventory_title"],
            "business_id": alloc["business_id"],
            "business_name": alloc["business_name"],
            "organization_id": alloc["organization_id"],
            "organization_name": alloc["organization_name"],
            "recommended_partner_id": rec_partner.get("partner_id"),
            "recommended_partner_name": rec_partner.get("partner_name"),
            "partner_id": None,
            "partner_name": None,
            "partner_payout_email": None,
            "pickup_location": alloc["pickup_location"],
            "dropoff_location": alloc["dropoff_location"],
            "allocated_kg": alloc["allocated_kg"],
            "storage_requirement": alloc["storage_requirement"],
            "route": alloc.get("route"),
            "estimated_cost_usd": total_cost,
            "status": delivery_status,
            "payout_eligible": False,
            "payout_status": "not_initiated",
            "is_demo_seed": False,
            "created_at": now,
            "updated_at": now,
        }
        await db["deliveries"].insert_one(dict(delivery))

    await db["allocations"].update_one(
        {"id": allocation_id},
        {
            "$set": {
                "status": "confirmed" if funded_enough else "accepted",
                "selected_funding_mode": payload.funding_mode.value,
                "response_notes": clean_notes,
                "updated_at": now,
            }
        },
    )
    await db["allocation_outcomes"].insert_one(
        {
            "id": f"out-{uuid.uuid4().hex[:10]}",
            "allocation_id": allocation_id,
            "inventory_id": alloc["inventory_id"],
            "organization_id": alloc["organization_id"],
            "category": alloc.get("category"),
            "distance_km": alloc.get("distance_km"),
            "allocated_kg": alloc.get("allocated_kg"),
            "match_score": alloc.get("match_score"),
            "accepted": True,
            "created_at": now,
        }
    )
    org_doc = await db["users"].find_one({"id": alloc["organization_id"]})
    if org_doc:
        cap = max(10.0, float(org_doc.get("daily_capacity_kg") or 120.0))
        await db["demand_history"].insert_one(
            {
                "organization_id": org_doc["id"],
                "org_type": org_doc.get("organization_type", "ngo"),
                "category": alloc.get("category", "groceries"),
                "daily_capacity_kg": cap,
                "current_utilization": round(min(0.95, float(alloc["allocated_kg"]) / cap), 2),
                "urgency_bias": float(org_doc.get("urgency_bias", 0.72)),
                "day_of_week": now.weekday(),
                "observed_demand_kg": float(alloc["allocated_kg"]),
                "is_demo_seed": False,
                "created_at": now,
            }
        )
        history = await db["demand_history"].find({}).to_list(length=500)
        demand_forecaster.retrain_with_history(history)

    await db["audit_logs"].insert_one(
        {
            "id": f"audit-{uuid.uuid4().hex[:10]}",
            "actor_id": current_user["id"],
            "actor_role": current_user["role"],
            "action": "allocation_accepted",
            "target_id": allocation_id,
            "details": f"Accepted {alloc['allocated_kg']} kg with funding mode {payload.funding_mode.value}.",
            "created_at": now,
        }
    )
    await notification_service.create(
        user_id=alloc["business_id"],
        notif_type="allocation_accepted",
        title="Recipient accepted surplus match",
        message=f"{alloc['organization_name']} accepted {alloc['allocated_kg']} kg of '{alloc['inventory_title']}' ({delivery_status.replace('_', ' ')}).",
        link_path="/dashboard/business",
        entity_id=allocation_id,
        db=db,
        persist=False,
    )
    if delivery_status == "ready_for_dispatch":
        await notification_service.notify_role(
            role="delivery_partner",
            notif_type="delivery_available",
            title="Delivery ready for pickup",
            message=f"{alloc['allocated_kg']} kg pickup from {alloc['business_name']} to {alloc['organization_name']}.",
            link_path="/dashboard/delivery",
            entity_id=(delivery or {}).get("id"),
            db=db,
            persist=False,
        )
    await event_service.publish(
        event_type="allocation.accepted",
        entity_id=allocation_id,
        summary=f"{alloc['organization_name']} accepted {alloc['allocated_kg']} kg of '{alloc['inventory_title']}'.",
        payload={"inventory_id": alloc["inventory_id"], "delivery_id": (delivery or {}).get("id")},
        event_key=f"alloc_accepted:{allocation_id}",
        actor_id=current_user["id"],
        actor_role=current_user["role"],
        target_user_ids=[alloc["business_id"], alloc["organization_id"]],
        target_roles=["delivery_partner", "sponsor"],
        db=db,
        persist=False,
    )
    await db_manager.maybe_persist()

    return {
        "allocation_id": allocation_id,
        "status": "confirmed" if funded_enough else "accepted",
        "campaign": {k: v for k, v in (campaign or {}).items() if k != "_id"},
        "delivery": {k: v for k, v in (delivery or {}).items() if k != "_id"},
    }

