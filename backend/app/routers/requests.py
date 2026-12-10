"""Recipient organization surplus request submission & business approval workflow."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth import get_current_user, require_roles
from app.database import db_manager, get_db
from app.ml.surplus_detector import surplus_detector
from app.models.schemas import (
    FundingMode,
    SurplusRequestCreate,
    SurplusRequestDecision,
    UserRole,
)
from app.security import sanitize_text
from app.services.event_service import event_service
from app.services.logistics_service import logistics_service
from app.services.maps_service import haversine_km
from app.services.matching_engine import is_storage_compatible
from app.services.notification_service import notification_service

router = APIRouter(prefix="/api/requests", tags=["Surplus Requests"])


def _parse_utc(val: Any) -> datetime:
    if isinstance(val, datetime):
        return val if val.tzinfo else val.replace(tzinfo=timezone.utc)
    dt = datetime.fromisoformat(str(val).replace("Z", "+00:00"))
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


async def compute_remaining_lot_kg(db: Any, lot: Dict[str, Any]) -> float:
    allocs = await db["allocations"].find(
        {
            "inventory_id": lot["id"],
            "status": {"$in": ["proposed", "accepted", "awaiting_safety_approval", "confirmed", "in_delivery", "delivered"]},
        }
    ).to_list(length=500)
    used_kg = sum(float(a.get("allocated_kg", 0.0)) for a in allocs)
    return round(max(0.0, float(lot.get("quantity_kg", 0.0)) - used_kg), 2)


@router.get("")
async def list_surplus_requests(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ORGANIZATION, UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    query: Dict[str, Any] = {}
    role = current_user["role"]
    if role == UserRole.ORGANIZATION.value:
        query["organization_id"] = current_user["id"]
    elif role == UserRole.BUSINESS.value:
        query["business_id"] = current_user["id"]

    docs = await db["surplus_requests"].find(query).sort("created_at", -1).to_list(length=300)
    cleaned = [{k: v for k, v in d.items() if k != "_id"} for d in docs]
    return {"items": cleaned, "total": len(cleaned)}


@router.post("", status_code=status.HTTP_201_CREATED)
async def submit_surplus_request(
    payload: SurplusRequestCreate,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ORGANIZATION)),
) -> Dict[str, Any]:
    """Allows a verified recipient organization to request a specific quantity of surplus inventory."""
    db = get_db()
    if not current_user.get("verified", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Organization verification is required before requesting surplus inventory.",
        )

    async with db_manager.get_lot_lock(payload.inventory_id):
        lot = await db["inventory_lots"].find_one({"id": payload.inventory_id})
        if not lot:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Surplus inventory lot not found.")

        if lot.get("status") in {"completed", "expired", "blocked_unsafe", "quarantined"}:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Inventory lot is no longer available (status={lot.get('status')}).",
            )

        now = datetime.now(timezone.utc)
        if _parse_utc(lot["expires_at"]) <= now:
            await db["inventory_lots"].update_one(
                {"id": lot["id"]},
                {"$set": {"status": "expired", "updated_at": now}},
            )
            await db_manager.maybe_persist()
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This surplus lot has expired.")

        if not is_storage_compatible(lot["storage_requirement"], current_user.get("storage_capabilities", [])):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Storage incompatibility: '{lot['title']}' requires '{lot['storage_requirement']}' storage, "
                    "which is not listed in your organization's capabilities."
                ),
            )

        existing_pending = await db["surplus_requests"].find_one(
            {
                "inventory_id": lot["id"],
                "organization_id": current_user["id"],
                "status": "pending_business_review",
            }
        )
        if existing_pending:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You already have a pending request for this inventory lot.",
            )

        remaining_kg = await compute_remaining_lot_kg(db, lot)
        if remaining_kg < 0.2:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This surplus lot is already fully allocated.",
            )
        if payload.requested_kg > remaining_kg + 0.01:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Requested {payload.requested_kg} kg exceeds currently available {remaining_kg} kg.",
            )

        p_loc = lot.get("pickup_location") or {}
        d_loc = current_user.get("location") or {}
        dist_km = round(
            haversine_km(float(p_loc.get("lat", 0)), float(p_loc.get("lng", 0)), float(d_loc.get("lat", 0)), float(d_loc.get("lng", 0))),
            2,
        )

        req_id = f"req-{uuid.uuid4().hex[:10]}"
        req_doc = {
            "id": req_id,
            "inventory_id": lot["id"],
            "inventory_title": lot["title"],
            "category": lot["category"],
            "storage_requirement": lot["storage_requirement"],
            "business_id": lot["business_id"],
            "business_name": lot["business_name"],
            "organization_id": current_user["id"],
            "organization_name": current_user["organization_name"],
            "organization_type": current_user.get("organization_type", "ngo"),
            "requested_kg": round(float(payload.requested_kg), 2),
            "urgency_level": payload.urgency_level.value,
            "funding_mode": payload.funding_mode.value,
            "self_funded_share_pct": round(float(payload.self_funded_share_pct), 1),
            "distance_km": dist_km,
            "notes": sanitize_text(payload.notes, max_length=500),
            "status": "pending_business_review",
            "allocation_id": None,
            "delivery_id": None,
            "decision_notes": None,
            "expires_at": lot["expires_at"],
            "created_at": now,
            "updated_at": now,
        }
        await db["surplus_requests"].insert_one(dict(req_doc))
        await db["audit_logs"].insert_one(
            {
                "id": f"audit-{uuid.uuid4().hex[:10]}",
                "actor_id": current_user["id"],
                "actor_role": current_user["role"],
                "action": "surplus_request_submitted",
                "target_id": req_id,
                "details": f"{current_user['organization_name']} requested {req_doc['requested_kg']} kg of '{lot['title']}'.",
                "created_at": now,
            }
        )
        await notification_service.create(
            user_id=lot["business_id"],
            notif_type="request_received",
            title="New surplus request received",
            message=f"{current_user['organization_name']} requested {req_doc['requested_kg']} kg of '{lot['title']}'.",
            link_path="/dashboard/business",
            entity_id=req_id,
            db=db,
            persist=False,
        )
        await db_manager.maybe_persist()
        return {"request": {k: v for k, v in req_doc.items() if k != "_id"}}


@router.post("/{request_id}/decision")
async def decide_surplus_request(
    request_id: str,
    payload: SurplusRequestDecision,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    """Business donor (or admin) approves or rejects an organization's surplus request."""
    db = get_db()
    req_doc = await db["surplus_requests"].find_one({"id": request_id})
    if not req_doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Surplus request not found.")

    if current_user["role"] == UserRole.BUSINESS.value and req_doc["business_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot review requests for another business's inventory.")

    if req_doc["status"] != "pending_business_review":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Request has already been resolved ({req_doc['status']}).",
        )

    now = datetime.now(timezone.utc)
    clean_notes = sanitize_text(payload.notes, max_length=500)

    if payload.decision == "reject":
        await db["surplus_requests"].update_one(
            {"id": request_id},
            {
                "$set": {
                    "status": "rejected",
                    "decision_notes": clean_notes or "Declined by donor business.",
                    "decided_by": current_user["id"],
                    "decided_at": now,
                    "updated_at": now,
                }
            },
        )
        await db["audit_logs"].insert_one(
            {
                "id": f"audit-{uuid.uuid4().hex[:10]}",
                "actor_id": current_user["id"],
                "actor_role": current_user["role"],
                "action": "surplus_request_rejected",
                "target_id": request_id,
                "details": clean_notes or f"Rejected request for '{req_doc['inventory_title']}'.",
                "created_at": now,
            }
        )
        await notification_service.create(
            user_id=req_doc["organization_id"],
            notif_type="request_rejected",
            title="Surplus request declined",
            message=f"{req_doc['business_name']} declined your request for '{req_doc['inventory_title']}'.",
            link_path="/dashboard/organization",
            entity_id=request_id,
            db=db,
            persist=False,
        )
        await db_manager.maybe_persist()
        updated = await db["surplus_requests"].find_one({"id": request_id})
        return {"request": {k: v for k, v in (updated or {}).items() if k != "_id"}}

    # Approve under lot concurrency lock so simultaneous approvals cannot over-allocate
    async with db_manager.get_lot_lock(req_doc["inventory_id"]):
        lot = await db["inventory_lots"].find_one({"id": req_doc["inventory_id"]})
        if not lot:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory lot no longer exists.")

        if _parse_utc(lot["expires_at"]) <= now:
            await db["inventory_lots"].update_one({"id": lot["id"]}, {"$set": {"status": "expired", "updated_at": now}})
            await db_manager.maybe_persist()
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Cannot approve request: inventory lot has expired.")

        ml_check = surplus_detector.validate_and_analyze(lot)
        if not ml_check["is_eligible"]:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Lot no longer passes food-safety/expiry rules.",
            )

        remaining_kg = await compute_remaining_lot_kg(db, lot)
        alloc_kg = round(float(payload.approved_kg or req_doc["requested_kg"]), 2)
        if alloc_kg > remaining_kg + 0.01:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Cannot allocate {alloc_kg} kg; only {remaining_kg} kg remains unallocated.",
            )

        org_doc = await db["users"].find_one({"id": req_doc["organization_id"]})
        if not org_doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recipient organization not found.")

        log_plan = await logistics_service.recommend_partners_and_route(
            db=db,
            origin_loc=lot["pickup_location"],
            dest_loc=org_doc["location"],
            weight_kg=alloc_kg,
            storage_requirement=lot["storage_requirement"],
            is_fallback=req_doc.get("distance_km", 0.0) > 10.0,
        )
        total_cost = float(log_plan["cost_breakdown"]["total_estimated_cost_usd"])
        funding_mode = req_doc.get("funding_mode", FundingMode.SPONSOR_FUNDED.value)
        if funding_mode == FundingMode.SELF_FUNDED.value:
            self_pct = 100.0
        elif funding_mode == FundingMode.SPONSOR_FUNDED.value:
            self_pct = 0.0
        else:
            self_pct = float(req_doc.get("self_funded_share_pct") or 40.0)

        self_amt = round(total_cost * (self_pct / 100.0), 2)
        sponsor_target = round(max(0.0, total_cost - self_amt), 2)

        needs_safety_gate = bool(ml_check.get("requires_safety_approval", False))
        # Reuse existing approved safety gate if already signed off for this lot
        if needs_safety_gate:
            approved_gate = await db["approval_requests"].find_one(
                {"inventory_id": lot["id"], "gate_type": "food_safety_approval", "status": "approved"}
            )
            if approved_gate:
                needs_safety_gate = False

        alloc_id = f"alloc-{uuid.uuid4().hex[:10]}"
        top_partner = (log_plan.get("recommended_partners") or [None])[0]
        funded_enough = funding_mode == FundingMode.SELF_FUNDED.value
        alloc_status = (
            "awaiting_safety_approval"
            if needs_safety_gate
            else ("confirmed" if funded_enough else "accepted")
        )

        alloc_doc = {
            "id": alloc_id,
            "inventory_id": lot["id"],
            "inventory_title": lot["title"],
            "category": lot["category"],
            "storage_requirement": lot["storage_requirement"],
            "business_id": lot["business_id"],
            "business_name": lot["business_name"],
            "pickup_location": lot["pickup_location"],
            "organization_id": org_doc["id"],
            "organization_name": org_doc["organization_name"],
            "organization_type": org_doc.get("organization_type", "ngo"),
            "dropoff_location": org_doc["location"],
            "allocated_kg": alloc_kg,
            "servings_estimate": int(round(alloc_kg * 2.5)),
            "distance_km": req_doc.get("distance_km", log_plan["route"]["distance_km"]),
            "match_score": 92.0,
            "urgency_score": 90.0 if req_doc.get("urgency_level") == "critical" else 78.0,
            "is_fallback_match": bool(req_doc.get("distance_km", 0.0) > 10.0),
            "fallback_tier": "direct_request",
            "fallback_radius_km": 10.0,
            "match_rationale": f"Direct recipient request ({alloc_kg} kg) approved by {lot['business_name']}.",
            "status": alloc_status,
            "selected_funding_mode": funding_mode,
            "vehicle_requirements": log_plan.get("vehicle_requirements"),
            "route": log_plan.get("route"),
            "cost_breakdown": log_plan.get("cost_breakdown"),
            "recommended_partner": top_partner,
            "funding_plan": {
                "recommended_mode": funding_mode,
                "self_funded_share_pct": self_pct,
                "self_funded_amount_usd": self_amt,
                "sponsor_target_amount_usd": sponsor_target,
                "total_required_usd": total_cost,
                "rationale": f"Selected during recipient request ({funding_mode.replace('_', ' ')}).",
            },
            "expires_at": lot["expires_at"],
            "created_at": now,
            "updated_at": now,
            "is_demo_seed": False,
        }
        await db["allocations"].insert_one(dict(alloc_doc))

        camp_id = f"camp-{uuid.uuid4().hex[:10]}"
        camp_status = "funded" if funded_enough else "open"
        camp_doc = {
            "id": camp_id,
            "allocation_id": alloc_id,
            "inventory_id": lot["id"],
            "title": f"Rescue {alloc_kg} kg {lot['title']} -> {org_doc['organization_name']}",
            "business_name": lot["business_name"],
            "organization_id": org_doc["id"],
            "organization_name": org_doc["organization_name"],
            "funding_mode": funding_mode,
            "required_amount_usd": total_cost,
            "self_funded_committed_usd": self_amt,
            "sponsor_target_usd": sponsor_target,
            "sponsor_target_amount_usd": sponsor_target,
            "funded_amount_usd": self_amt if funded_enough else 0.0,
            "status": camp_status,
            "distance_km": alloc_doc["distance_km"],
            "allocated_kg": alloc_kg,
            "urgency_score": alloc_doc["urgency_score"],
            "is_fallback_match": alloc_doc["is_fallback_match"],
            "is_demo_seed": False,
            "created_at": now,
            "updated_at": now,
        }
        await db["funding_campaigns"].insert_one(dict(camp_doc))

        deliv_id = f"deliv-{uuid.uuid4().hex[:10]}"
        deliv_status = "ready_for_dispatch" if (funded_enough and not needs_safety_gate) else "pending_funding"
        deliv_doc = {
            "id": deliv_id,
            "allocation_id": alloc_id,
            "inventory_id": lot["id"],
            "inventory_title": lot["title"],
            "business_id": lot["business_id"],
            "business_name": lot["business_name"],
            "organization_id": org_doc["id"],
            "organization_name": org_doc["organization_name"],
            "recommended_partner_id": (top_partner or {}).get("partner_id"),
            "recommended_partner_name": (top_partner or {}).get("partner_name"),
            "partner_id": None,
            "partner_name": None,
            "partner_payout_email": None,
            "pickup_location": lot["pickup_location"],
            "dropoff_location": org_doc["location"],
            "allocated_kg": alloc_kg,
            "storage_requirement": lot["storage_requirement"],
            "route": log_plan.get("route"),
            "estimated_cost_usd": total_cost,
            "status": deliv_status,
            "payout_eligible": False,
            "payout_status": "not_initiated",
            "is_demo_seed": False,
            "created_at": now,
            "updated_at": now,
        }
        await db["deliveries"].insert_one(dict(deliv_doc))

        if needs_safety_gate:
            gate_id = f"appr-{uuid.uuid4().hex[:10]}"
            gate_reason = "; ".join(ml_check.get("quality_risk_flags") or ["Food-safety human verification required."])
            await db["approval_requests"].insert_one(
                {
                    "id": gate_id,
                    "inventory_id": lot["id"],
                    "allocation_id": alloc_id,
                    "all_allocation_ids": [alloc_id],
                    "gate_type": "food_safety_approval",
                    "title": f"Food Safety Sign-Off: {lot['title']} ({ml_check['hours_until_expiry']}h shelf life)",
                    "reason": gate_reason,
                    "summary": gate_reason,
                    "risk_flags": list(ml_check.get("quality_risk_flags") or []),
                    "severity": "high",
                    "status": "pending",
                    "is_demo_seed": False,
                    "created_at": now,
                }
            )
            await notification_service.notify_role(
                role="admin",
                notif_type="approval_required",
                title="Food safety approval needed",
                message=f"Approved request for '{lot['title']}' requires admin safety sign-off.",
                link_path="/dashboard/admin",
                entity_id=gate_id,
                db=db,
                persist=False,
            )

        new_remaining = round(max(0.0, remaining_kg - alloc_kg), 2)
        new_lot_status = (
            "awaiting_approval"
            if needs_safety_gate
            else ("matched" if new_remaining <= 0.5 else "partially_allocated")
        )
        await db["inventory_lots"].update_one(
            {"id": lot["id"]},
            {"$set": {"status": new_lot_status, "updated_at": now}},
        )

        await db["surplus_requests"].update_one(
            {"id": request_id},
            {
                "$set": {
                    "status": "approved",
                    "approved_kg": alloc_kg,
                    "allocation_id": alloc_id,
                    "delivery_id": deliv_id,
                    "decision_notes": clean_notes or "Approved by donor business.",
                    "decided_by": current_user["id"],
                    "decided_at": now,
                    "updated_at": now,
                }
            },
        )
        await db["audit_logs"].insert_one(
            {
                "id": f"audit-{uuid.uuid4().hex[:10]}",
                "actor_id": current_user["id"],
                "actor_role": current_user["role"],
                "action": "surplus_request_approved",
                "target_id": request_id,
                "details": f"Approved {alloc_kg} kg allocation of '{lot['title']}' to {org_doc['organization_name']}.",
                "created_at": now,
            }
        )
        await notification_service.create(
            user_id=org_doc["id"],
            notif_type="request_approved",
            title="Surplus request approved",
            message=f"{lot['business_name']} approved your request for {alloc_kg} kg of '{lot['title']}'.",
            link_path="/dashboard/organization",
            entity_id=alloc_id,
            db=db,
            persist=False,
        )
        if deliv_status == "ready_for_dispatch":
            await notification_service.notify_role(
                role="delivery_partner",
                notif_type="delivery_available",
                title="New delivery assignment ready",
                message=f"{alloc_kg} kg pickup from {lot['business_name']} to {org_doc['organization_name']} is ready.",
                link_path="/dashboard/delivery",
                entity_id=deliv_id,
                db=db,
                persist=False,
            )
        await event_service.publish(
            event_type="request.approved",
            entity_id=request_id,
            summary=f"{lot['business_name']} approved {alloc_kg} kg '{lot['title']}' for {org_doc['organization_name']}.",
            payload={"allocation_id": alloc_id, "delivery_id": deliv_id, "inventory_id": lot["id"]},
            event_key=f"req_approved:{request_id}",
            actor_id=current_user["id"],
            actor_role=current_user["role"],
            target_user_ids=[org_doc["id"], lot["business_id"]],
            target_roles=["delivery_partner", "sponsor"],
            db=db,
            persist=False,
        )
        await db_manager.maybe_persist()

        updated_req = await db["surplus_requests"].find_one({"id": request_id})
        return {
            "request": {k: v for k, v in (updated_req or {}).items() if k != "_id"},
            "allocation": alloc_doc,
            "campaign": camp_doc,
            "delivery": deliv_doc,
        }


@router.delete("/{request_id}")
async def cancel_surplus_request(
    request_id: str,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ORGANIZATION, UserRole.ADMIN)),
) -> Dict[str, Any]:
    """Allows a recipient organization (or admin) to withdraw a pending surplus request before review."""
    db = get_db()
    req_doc = await db["surplus_requests"].find_one({"id": request_id})
    if not req_doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Surplus request not found.")
    if current_user["role"] == UserRole.ORGANIZATION.value and req_doc["organization_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot cancel another organization's request.")
    if req_doc.get("status") != "pending_business_review":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Only pending requests can be withdrawn (status={req_doc.get('status')}).",
        )

    now = datetime.now(timezone.utc)
    await db["surplus_requests"].update_one(
        {"id": request_id},
        {"$set": {"status": "withdrawn", "decision_notes": "Withdrawn by recipient organization.", "updated_at": now}},
    )
    await db["audit_logs"].insert_one(
        {
            "id": f"audit-{uuid.uuid4().hex[:10]}",
            "actor_id": current_user["id"],
            "actor_role": current_user["role"],
            "action": "surplus_request_withdrawn",
            "target_id": request_id,
            "details": f"Withdrew request for '{req_doc.get('inventory_title', request_id)}'.",
            "created_at": now,
        }
    )
    await db_manager.maybe_persist()
    return {"cancelled": True, "id": request_id, "status": "withdrawn"}
