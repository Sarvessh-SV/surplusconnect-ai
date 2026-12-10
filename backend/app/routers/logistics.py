"""AI Logistics Optimization, Google Routes API proxy, delivery assignment, and driver status updates."""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timezone
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.auth import get_current_user, require_roles
from app.config import get_settings
from app.database import db_manager, get_db
from app.models.schemas import (
    DeliveryAssignmentRequest,
    DeliveryStatus,
    DeliveryStatusUpdateRequest,
    RecipientReceiptConfirmRequest,
    RoadRouteRequest,
    UserRole,
)
from app.services.event_service import event_service
from app.services.logistics_service import logistics_service
from app.services.maps_service import haversine_km, maps_service
from app.security import rate_limit, sanitize_text
from app.services.notification_service import notification_service

router = APIRouter(prefix="/api/logistics", tags=["Logistics & Delivery"])

_ALLOWED_DELIVERY_TRANSITIONS: Dict[str, set[str]] = {
    "pending_funding": {"cancelled"},
    "ready_for_dispatch": {"pickup_scheduled", "collected", "cancelled", "quarantined"},
    "pickup_scheduled": {"collected", "failed", "cancelled", "quarantined"},
    "collected": {"in_transit", "delivered", "failed", "quarantined"},
    "in_transit": {"delivered", "failed", "quarantined"},
    "failed": {"ready_for_dispatch", "pickup_scheduled", "cancelled", "quarantined"},
    "delivered": set(),
    "cancelled": set(),
    "quarantined": set(),
}


@router.get("/partners")
async def list_delivery_partners(
    current_user: Dict[str, Any] = Depends(
        require_roles(UserRole.ADMIN, UserRole.BUSINESS, UserRole.ORGANIZATION, UserRole.DELIVERY_PARTNER)
    ),
) -> Dict[str, Any]:
    db = get_db()
    settings = get_settings()
    partners = await db["users"].find({**settings.prod_filter, "role": "delivery_partner"}).to_list(length=200)
    is_admin = current_user["role"] == UserRole.ADMIN.value
    cleaned = [
        {
            "id": p["id"],
            "organization_name": p["organization_name"],
            "full_name": p["full_name"] if (is_admin or p["id"] == current_user["id"]) else p["organization_name"],
            "verified": p.get("verified", False),
            "vehicle_type": p.get("vehicle_type"),
            "vehicle_capacity_kg": p.get("vehicle_capacity_kg"),
            "cold_chain_certified": p.get("cold_chain_certified", False),
            "rating": p.get("rating", 4.8),
            "location": (
                p.get("location")
                if (is_admin or p["id"] == current_user["id"])
                else {"city": (p.get("location") or {}).get("city", "")}
            ),
            **({"paypal_payout_email": p.get("paypal_payout_email")} if (is_admin or p["id"] == current_user["id"]) else {}),
        }
        for p in partners
    ]
    return {"items": cleaned, "total": len(cleaned)}


@router.get("/deliveries")
async def list_deliveries(
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_db()
    settings = get_settings()
    query: Dict[str, Any] = dict(settings.prod_filter)
    role = current_user["role"]
    if role == UserRole.DELIVERY_PARTNER.value:
        if not current_user.get("verified", False):
            return {"items": [], "total": 0, "partner_verified": False}
        query = {
            "$or": [
                {"partner_id": current_user["id"]},
                {"partner_id": None, "status": "ready_for_dispatch"},
            ]
        }
    elif role == UserRole.ORGANIZATION.value:
        query = {"organization_id": current_user["id"]}
    elif role == UserRole.BUSINESS.value:
        my_lots = await db["inventory_lots"].find({"business_id": current_user["id"]}).to_list(length=500)
        my_lot_ids = [l["id"] for l in my_lots]
        if not my_lot_ids:
            return {"items": [], "total": 0}
        query = {"$or": [{"business_id": current_user["id"]}, {"inventory_id": {"$in": my_lot_ids}}]}
    elif role == UserRole.SPONSOR.value:
        my_txns = await db["transactions"].find(
            {"payer_id": current_user["id"], "type": "sponsor_contribution", "status": "COMPLETED"}
        ).to_list(length=300)
        alloc_ids = [t["allocation_id"] for t in my_txns if t.get("allocation_id")]
        if not alloc_ids:
            return {"items": [], "total": 0}
        query = {"allocation_id": {"$in": alloc_ids}}

    docs = await db["deliveries"].find(query).sort("created_at", -1).to_list(length=300)
    cleaned = [
        {
            k: v
            for k, v in d.items()
            if k != "_id" and (role == UserRole.ADMIN.value or d.get("partner_id") == current_user["id"] or k != "partner_payout_email")
        }
        for d in docs
    ]
    return {"items": cleaned, "total": len(cleaned)}


@router.post("/routes/preview")
async def preview_allocation_logistics(
    payload: DeliveryAssignmentRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_db()
    alloc = await db["allocations"].find_one({"id": payload.allocation_id})
    if not alloc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Allocation not found.")

    plan = await logistics_service.recommend_partners_and_route(
        db=db,
        origin_loc=alloc["pickup_location"],
        dest_loc=alloc["dropoff_location"],
        weight_kg=float(alloc["allocated_kg"]),
        storage_requirement=alloc["storage_requirement"],
        is_fallback=bool(alloc.get("is_fallback_match", False)),
        travel_mode=payload.travel_mode,
    )
    return {"allocation_id": payload.allocation_id, **plan}


@router.post("/assign")
async def assign_delivery_partner(
    payload: DeliveryAssignmentRequest,
    current_user: Dict[str, Any] = Depends(
        require_roles(UserRole.DELIVERY_PARTNER, UserRole.ORGANIZATION, UserRole.ADMIN)
    ),
) -> Dict[str, Any]:
    db = get_db()
    if current_user["role"] == UserRole.DELIVERY_PARTNER.value and not current_user.get("verified", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator verification is required before claiming delivery assignments.",
        )

    alloc = await db["allocations"].find_one({"id": payload.allocation_id})
    if not alloc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Allocation not found.")
    if current_user["role"] == UserRole.ORGANIZATION.value and alloc["organization_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this allocation.")

    delivery = await db["deliveries"].find_one({"allocation_id": payload.allocation_id})
    if delivery and delivery.get("partner_id") and current_user["role"] != UserRole.ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This delivery has already been claimed by a delivery partner.",
        )

    partner_id = (
        current_user["id"]
        if current_user["role"] == UserRole.DELIVERY_PARTNER.value
        else (payload.partner_id or (alloc.get("recommended_partner") or {}).get("partner_id"))
    )
    if not partner_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No partner_id specified or recommended.")

    partner = await db["users"].find_one({"id": partner_id, "role": "delivery_partner"})
    if not partner:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery partner not found.")
    if not partner.get("verified", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Selected delivery partner has not been verified by an administrator.",
        )

    # Enforce cold-chain & capacity validation
    if alloc["storage_requirement"] in {"refrigerated", "frozen"} and not partner.get("cold_chain_certified", False):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Selected delivery partner lacks cold-chain certification required for refrigerated/frozen inventory.",
        )
    if float(partner.get("vehicle_capacity_kg", 0.0)) < float(alloc["allocated_kg"]):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Selected partner vehicle capacity is smaller than allocated lot weight.",
        )

    now = datetime.now(timezone.utc)
    delivery = await db["deliveries"].find_one({"allocation_id": payload.allocation_id})
    if delivery and delivery.get("partner_id") and current_user["role"] != UserRole.ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This delivery has already been claimed by a delivery partner.",
        )

    if partner.get("availability_status") == "offline":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Selected delivery partner is currently marked offline.",
        )

    campaign = await db["funding_campaigns"].find_one({"allocation_id": payload.allocation_id})
    total_cost = float((alloc.get("cost_breakdown") or {}).get("total_estimated_cost_usd", 25.0))
    funded_enough = bool(campaign and float(campaign.get("funded_amount_usd", 0.0)) >= total_cost - 0.01)

    next_status = "pickup_scheduled" if funded_enough else "pending_funding"
    pickup_otp = (delivery or {}).get("pickup_otp") or f"{secrets.randbelow(900000) + 100000}"
    if delivery:
        await db["deliveries"].update_one(
            {"id": delivery["id"]},
            {
                "$set": {
                    "business_id": alloc.get("business_id"),
                    "partner_id": partner["id"],
                    "partner_name": partner["organization_name"],
                    "partner_payout_email": partner.get("paypal_payout_email") or partner["email"],
                    "pickup_otp": pickup_otp,
                    "status": next_status if delivery["status"] in {"pending_funding", "ready_for_dispatch", "failed"} else delivery["status"],
                    "updated_at": now,
                }
            },
        )
        delivery = await db["deliveries"].find_one({"id": delivery["id"]})
    else:
        delivery_id = f"deliv-{uuid.uuid4().hex[:10]}"
        delivery = {
            "id": delivery_id,
            "allocation_id": payload.allocation_id,
            "inventory_id": alloc["inventory_id"],
            "inventory_title": alloc["inventory_title"],
            "business_id": alloc.get("business_id"),
            "business_name": alloc["business_name"],
            "organization_id": alloc["organization_id"],
            "organization_name": alloc["organization_name"],
            "partner_id": partner["id"],
            "partner_name": partner["organization_name"],
            "partner_payout_email": partner.get("paypal_payout_email") or partner["email"],
            "pickup_otp": pickup_otp,
            "pickup_location": alloc["pickup_location"],
            "dropoff_location": alloc["dropoff_location"],
            "allocated_kg": alloc["allocated_kg"],
            "storage_requirement": alloc["storage_requirement"],
            "route": alloc.get("route"),
            "estimated_cost_usd": total_cost,
            "status": next_status,
            "payout_eligible": False,
            "payout_status": "not_initiated",
            "is_demo_seed": False,
            "created_at": now,
            "updated_at": now,
        }
        await db["deliveries"].insert_one(dict(delivery))

    await db["audit_logs"].insert_one(
        {
            "id": f"audit-{uuid.uuid4().hex[:10]}",
            "actor_id": current_user["id"],
            "actor_role": current_user["role"],
            "action": "delivery_partner_assigned",
            "target_id": delivery["id"],
            "details": f"Assigned {partner['organization_name']} to allocation {payload.allocation_id} ({next_status}).",
            "created_at": now,
        }
    )
    if alloc.get("business_id"):
        await notification_service.create(
            user_id=alloc["business_id"],
            notif_type="delivery_claimed",
            title="Delivery partner assigned",
            message=f"{partner['organization_name']} claimed pickup for '{alloc['inventory_title']}'.",
            link_path="/dashboard/business",
            entity_id=delivery["id"],
            db=db,
            persist=False,
        )
    await notification_service.create(
        user_id=alloc["organization_id"],
        notif_type="delivery_claimed",
        title="Courier assigned to your delivery",
        message=f"{partner['organization_name']} is scheduled to deliver '{alloc['inventory_title']}'.",
        link_path="/dashboard/organization",
        entity_id=delivery["id"],
        db=db,
        persist=False,
    )
    await db_manager.maybe_persist()
    return {"delivery": {k: v for k, v in delivery.items() if k != "_id"}}


@router.post("/deliveries/{delivery_id}/status")
async def update_delivery_status(
    delivery_id: str,
    payload: DeliveryStatusUpdateRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DELIVERY_PARTNER, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    if current_user["role"] == UserRole.DELIVERY_PARTNER.value and not current_user.get("verified", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator verification is required before updating delivery status.",
        )
    delivery = await db["deliveries"].find_one({"id": delivery_id})
    if not delivery:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery not found.")

    if current_user["role"] == UserRole.DELIVERY_PARTNER.value and delivery.get("partner_id") != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to this delivery.")

    curr_status = str(delivery.get("status", "pending_funding"))
    target_status = payload.status.value
    if curr_status != target_status:
        allowed_next = _ALLOWED_DELIVERY_TRANSITIONS.get(curr_status, set())
        if target_status not in allowed_next:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Invalid delivery status transition: '{curr_status}' -> '{target_status}'. Allowed: {sorted(allowed_next) or ['none (terminal)']}.",
            )

    # Enforce funding & safety gates before pickup/transit/delivery
    if payload.status in {
        DeliveryStatus.PICKUP_SCHEDULED,
        DeliveryStatus.COLLECTED,
        DeliveryStatus.IN_TRANSIT,
        DeliveryStatus.DELIVERED,
    }:
        if delivery["status"] == "pending_funding":
            campaign = await db["funding_campaigns"].find_one({"allocation_id": delivery["allocation_id"]})
            funded = float((campaign or {}).get("funded_amount_usd", 0.0))
            required = float(delivery.get("estimated_cost_usd", 0.0))
            if funded < required - 0.01:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Delivery cannot dispatch until transport funding is complete (${funded:.2f} / ${required:.2f}).",
                )
        pending_safety = await db["approval_requests"].find_one(
            {"inventory_id": delivery["inventory_id"], "gate_type": "food_safety_approval", "status": "pending"}
        )
        if pending_safety:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Food safety approval is still pending. Admin sign-off is required before pickup.",
            )

    if payload.status == DeliveryStatus.DELIVERED:
        if not payload.recipient_confirmation_name or not payload.recipient_confirmation_name.strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Recipient confirmation name is required to complete delivery.",
            )
        if delivery.get("storage_requirement") in {"refrigerated", "frozen"} and payload.temperature_verified_c is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Cold-chain temperature verification (C) is required on delivery confirmation.",
            )

    now = datetime.now(timezone.utc)
    update_fields: Dict[str, Any] = {
        "status": payload.status.value,
        "updated_at": now,
    }
    if payload.temperature_verified_c is not None:
        update_fields["temperature_verified_c"] = payload.temperature_verified_c
    if payload.recipient_confirmation_name:
        update_fields["recipient_confirmation_name"] = sanitize_text(payload.recipient_confirmation_name, 120)
    if payload.delivery_notes:
        update_fields["delivery_notes"] = sanitize_text(payload.delivery_notes, 500)
    if payload.proof_reference:
        update_fields["proof_reference"] = sanitize_text(payload.proof_reference, 250)

    if payload.status == DeliveryStatus.DELIVERED:
        update_fields["delivered_at"] = now
        update_fields["payout_eligible"] = True
        if delivery.get("payout_status") == "not_initiated":
            update_fields["payout_status"] = "eligible_pending_approval"

    await db["deliveries"].update_one({"id": delivery_id}, {"$set": update_fields})

    # Sync allocation & lot completion
    alloc_status_map = {
        DeliveryStatus.PICKUP_SCHEDULED: "confirmed",
        DeliveryStatus.COLLECTED: "in_delivery",
        DeliveryStatus.IN_TRANSIT: "in_delivery",
        DeliveryStatus.DELIVERED: "delivered",
    }
    if payload.status in alloc_status_map:
        await db["allocations"].update_one(
            {"id": delivery["allocation_id"]},
            {"$set": {"status": alloc_status_map[payload.status], "updated_at": now}},
        )

    if payload.status == DeliveryStatus.DELIVERED:
        sibling_allocs = await db["allocations"].find(
            {"inventory_id": delivery["inventory_id"], "status": {"$ne": "declined"}}
        ).to_list(length=100)
        if sibling_allocs and all(a["status"] == "delivered" for a in sibling_allocs):
            await db["inventory_lots"].update_one(
                {"id": delivery["inventory_id"]},
                {"$set": {"status": "completed", "updated_at": now}},
            )

    await db["audit_logs"].insert_one(
        {
            "id": f"audit-{uuid.uuid4().hex[:10]}",
            "actor_id": current_user["id"],
            "actor_role": current_user["role"],
            "action": f"delivery_{payload.status.value}",
            "target_id": delivery_id,
            "details": f"Delivery updated to {payload.status.value}.",
            "created_at": now,
        }
    )
    status_label = payload.status.value.replace("_", " ")
    biz_id = delivery.get("business_id")
    if not biz_id and delivery.get("inventory_id"):
        lot_ref = await db["inventory_lots"].find_one({"id": delivery["inventory_id"]})
        biz_id = (lot_ref or {}).get("business_id")
    if biz_id:
        await notification_service.create(
            user_id=biz_id,
            notif_type="delivery_status_updated",
            title=f"Delivery {status_label}",
            message=f"'{delivery.get('inventory_title', 'Surplus')}' delivery to {delivery.get('organization_name', 'recipient')} is now {status_label}.",
            link_path="/dashboard/business",
            entity_id=delivery_id,
            db=db,
            persist=False,
        )
    if delivery.get("organization_id"):
        await notification_service.create(
            user_id=delivery["organization_id"],
            notif_type="delivery_status_updated",
            title=f"Incoming delivery {status_label}",
            message=f"Your surplus delivery '{delivery.get('inventory_title', '')}' is now {status_label}.",
            link_path="/dashboard/organization",
            entity_id=delivery_id,
            db=db,
            persist=False,
        )
    if payload.status == DeliveryStatus.DELIVERED:
        await event_service.publish(
            event_type="delivery.confirmed",
            entity_id=delivery_id,
            summary=f"Delivered {delivery.get('allocated_kg', 0)} kg of '{delivery.get('inventory_title', '')}' to {delivery.get('organization_name', '')}.",
            payload={
                "allocation_id": delivery.get("allocation_id"),
                "inventory_id": delivery.get("inventory_id"),
                "inventory_title": delivery.get("inventory_title"),
                "organization_id": delivery.get("organization_id"),
                "allocated_kg": delivery.get("allocated_kg"),
                "received_kg": delivery.get("allocated_kg"),
                "storage_requirement": delivery.get("storage_requirement"),
            },
            event_key=f"delivery_confirmed:{delivery_id}",
            actor_id=current_user["id"],
            actor_role=current_user["role"],
            target_user_ids=[u for u in [biz_id, delivery.get("organization_id")] if u],
            target_roles=["sponsor", "admin"],
            db=db,
            persist=False,
        )
    await db_manager.maybe_persist()
    updated = await db["deliveries"].find_one({"id": delivery_id})
    return {"delivery": {k: v for k, v in (updated or {}).items() if k != "_id"}}


@router.post("/deliveries/{delivery_id}/unassign")
async def unassign_delivery_partner(
    delivery_id: str,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DELIVERY_PARTNER, UserRole.ADMIN)),
) -> Dict[str, Any]:
    """Allows a delivery partner (or admin) to release an uncollected pickup assignment."""
    db = get_db()
    delivery = await db["deliveries"].find_one({"id": delivery_id})
    if not delivery:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery not found.")
    if current_user["role"] == UserRole.DELIVERY_PARTNER.value and delivery.get("partner_id") != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to this delivery.")
    if delivery.get("status") not in {"pickup_scheduled", "pending_funding"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot unassign delivery once it is in status '{delivery.get('status')}'. Report failure if transit already started.",
        )

    now = datetime.now(timezone.utc)
    campaign = await db["funding_campaigns"].find_one({"allocation_id": delivery.get("allocation_id")})
    funded = bool(campaign and campaign.get("status") == "funded")
    reverted_status = "ready_for_dispatch" if funded else "pending_funding"
    await db["deliveries"].update_one(
        {"id": delivery_id},
        {
            "$set": {
                "partner_id": None,
                "partner_name": None,
                "partner_payout_email": None,
                "status": reverted_status,
                "updated_at": now,
            }
        },
    )
    await db["audit_logs"].insert_one(
        {
            "id": f"audit-{uuid.uuid4().hex[:10]}",
            "actor_id": current_user["id"],
            "actor_role": current_user["role"],
            "action": "delivery_unassigned",
            "target_id": delivery_id,
            "details": f"Released delivery assignment back to {reverted_status}.",
            "created_at": now,
        }
    )
    await db_manager.maybe_persist()
    updated = await db["deliveries"].find_one({"id": delivery_id})
    return {"delivery": {k: v for k, v in (updated or {}).items() if k != "_id"}}


@router.post("/deliveries/{delivery_id}/recipient-confirm")
async def recipient_confirm_delivery_receipt(
    delivery_id: str,
    payload: RecipientReceiptConfirmRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ORGANIZATION, UserRole.ADMIN)),
) -> Dict[str, Any]:
    """Independent recipient verification of delivery quantity & condition, updating organization stock & sponsor impact."""
    db = get_db()
    delivery = await db["deliveries"].find_one({"id": delivery_id})
    if not delivery:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery not found.")
    if current_user["role"] == UserRole.ORGANIZATION.value and delivery.get("organization_id") != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to confirm another organization's delivery.")
    if delivery.get("status") not in {"collected", "in_transit", "delivered"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Delivery must be collected/in-transit/delivered before recipient confirmation (status={delivery.get('status')}).",
        )

    now = datetime.now(timezone.utc)
    clean_notes = sanitize_text(payload.notes, 500)
    signatory = sanitize_text(payload.signatory_name, 120) or payload.signatory_name
    updates: Dict[str, Any] = {
        "recipient_receipt_confirmed": True,
        "recipient_confirmed_kg": round(float(payload.received_kg), 2),
        "recipient_condition": payload.condition,
        "recipient_confirmation_name": signatory,
        "recipient_confirmed_by": current_user["id"],
        "recipient_confirmed_at": now,
        "updated_at": now,
    }
    if delivery.get("status") != "delivered":
        updates["status"] = "delivered"
        updates["delivered_at"] = now
        updates["payout_eligible"] = payload.condition in {"intact", "short_quantity"}
        if delivery.get("payout_status") == "not_initiated" and updates["payout_eligible"]:
            updates["payout_status"] = "eligible_pending_approval"

    await db["deliveries"].update_one({"id": delivery_id}, {"$set": updates})
    await db["allocations"].update_one(
        {"id": delivery["allocation_id"]},
        {"$set": {"status": "delivered", "updated_at": now}},
    )
    sibling_allocs = await db["allocations"].find(
        {"inventory_id": delivery["inventory_id"], "status": {"$ne": "declined"}}
    ).to_list(length=100)
    if sibling_allocs and all(a["status"] == "delivered" for a in sibling_allocs):
        await db["inventory_lots"].update_one(
            {"id": delivery["inventory_id"]},
            {"$set": {"status": "completed", "updated_at": now}},
        )

    # Flag incident if recipient reports damage or temperature concern
    if payload.condition in {"partial_damage", "temperature_concern"}:
        await db["food_safety_records"].insert_one(
            {
                "id": f"fsrec-{uuid.uuid4().hex[:10]}",
                "record_type": "safety_incident",
                "lot_id": delivery["inventory_id"],
                "delivery_id": delivery_id,
                "incident_type": "temperature_violation" if payload.condition == "temperature_concern" else "quality_complaint",
                "severity": "high",
                "description": clean_notes or f"Recipient reported {payload.condition.replace('_', ' ')} upon handover.",
                "status": "investigating",
                "quarantined": False,
                "reported_by": current_user["id"],
                "recorded_by_name": current_user.get("organization_name"),
                "created_at": now,
            }
        )
        await notification_service.notify_role(
            role="admin",
            notif_type="safety_incident_reported",
            title="Recipient reported delivery condition issue",
            message=f"{delivery.get('organization_name')} flagged {payload.condition.replace('_', ' ')} on '{delivery.get('inventory_title')}'.",
            link_path="/dashboard/admin",
            entity_id=delivery_id,
            db=db,
            persist=False,
        )

    await event_service.publish(
        event_type="delivery.confirmed",
        entity_id=delivery_id,
        summary=f"{delivery.get('organization_name')} confirmed receipt of {payload.received_kg} kg ({payload.condition}).",
        payload={
            "allocation_id": delivery.get("allocation_id"),
            "inventory_id": delivery.get("inventory_id"),
            "inventory_title": delivery.get("inventory_title"),
            "organization_id": delivery.get("organization_id"),
            "allocated_kg": delivery.get("allocated_kg"),
            "received_kg": round(float(payload.received_kg), 2),
            "storage_requirement": delivery.get("storage_requirement"),
        },
        event_key=f"delivery_confirmed:{delivery_id}",
        actor_id=current_user["id"],
        actor_role=current_user["role"],
        target_user_ids=[u for u in [delivery.get("business_id"), delivery.get("partner_id")] if u],
        target_roles=["sponsor", "admin"],
        db=db,
        persist=False,
    )
    await db_manager.maybe_persist()
    updated = await db["deliveries"].find_one({"id": delivery_id})
    return {"delivery": {k: v for k, v in (updated or {}).items() if k != "_id"}}


@router.get("/geocode")
async def geocode_address_search(
    q: str = Query(..., min_length=3, max_length=200),
    country: Optional[str] = Query(default=None, max_length=8),
) -> Dict[str, Any]:
    """Searches real street addresses responsibly via OpenStreetMap Nominatim."""
    return await maps_service.search_nominatim(q, countrycodes=country)


@router.get(
    "/pincode/{pin_code}",
    dependencies=[Depends(rate_limit("pincode_lookup", max_requests=30, window_seconds=60))],
)
async def lookup_indian_pincode(pin_code: str) -> Dict[str, Any]:
    """Resolves a 6-digit Indian PIN code via live India Post API & geocoding."""
    return await maps_service.lookup_indian_pincode(pin_code)


@router.get("/nearby-recipients")
async def list_nearby_recipients(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lng: float = Query(..., ge=-180.0, le=180.0),
    radius_km: float = Query(default=25.0, ge=1.0, le=250.0),
    storage_requirement: Optional[str] = Query(default=None, max_length=40),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    """Finds verified nearby recipient organizations within a real geographical radius using database coordinates."""
    db = get_db()
    settings = get_settings()
    prod_filter: Dict[str, Any] = {} if settings.is_dev_seed_enabled else {"is_demo_seed": {"$ne": True}}

    orgs = await db["users"].find({**prod_filter, "role": "organization", "verified": True}).to_list(length=300)
    allocs = await db["allocations"].find(
        {**prod_filter, "business_id": current_user["id"]}
    ).to_list(length=400)
    profiles = await db["organization_demand_profiles"].find({}).to_list(length=300)
    prof_by_org = {p.get("organization_id"): p for p in profiles}

    alloc_by_org: Dict[str, List[Dict[str, Any]]] = {}
    for a in allocs:
        oid = a.get("organization_id")
        if oid:
            alloc_by_org.setdefault(oid, []).append(a)

    items: List[Dict[str, Any]] = []
    skipped_missing_coords = 0

    for org in orgs:
        if org.get("suspended"):
            continue
        loc = org.get("location")
        if not _has_valid_coords(loc):
            skipped_missing_coords += 1
            continue
        o_lat = float(loc["lat"])
        o_lng = float(loc["lng"])
        dist = round(haversine_km(lat, lng, o_lat, o_lng), 2)
        if dist > radius_km:
            continue

        caps = org.get("storage_capabilities") or ["ambient"]
        if storage_requirement and storage_requirement != "all":
            stor_ok = storage_requirement in caps or (
                storage_requirement == "ambient" and ("dry_bulk" in caps or "refrigerated" in caps)
            )
            if not stor_ok:
                continue

        org_allocs = alloc_by_org.get(org["id"], [])
        has_confirmed = any(a.get("status") in {"accepted", "confirmed", "in_delivery", "delivered"} for a in org_allocs)
        has_pending = any(a.get("status") in {"proposed", "awaiting_safety_approval"} for a in org_allocs)
        match_status = "matched" if has_confirmed else ("pending" if has_pending else "unmatched")
        prof = prof_by_org.get(org["id"])

        items.append(
            {
                "id": org["id"],
                "organization_name": org["organization_name"],
                "organization_type": org.get("organization_type") or "ngo",
                "city": loc.get("city", ""),
                "area": loc.get("address", loc.get("city", "")),
                "location": {"lat": o_lat, "lng": o_lng, "address": loc.get("address", ""), "city": loc.get("city", "")},
                "distance_km": dist,
                "daily_capacity_kg": float((prof or {}).get("storage_capacity_kg") or org.get("daily_capacity_kg") or 120.0),
                "storage_capabilities": caps,
                "preferred_categories": (prof or {}).get("required_categories") or org.get("preferred_categories") or [],
                "match_status": match_status,
            }
        )

    items.sort(key=lambda x: x["distance_km"])
    return {
        "origin": {"lat": round(lat, 6), "lng": round(lng, 6)},
        "radius_km": radius_km,
        "items": items,
        "total": len(items),
        "skipped_missing_coordinates_count": skipped_missing_coords,
    }


@router.post("/road-route")
async def compute_road_route_geometry(
    payload: RoadRouteRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Computes genuine road-following route geometry using OSRM without inventing fallback geometry."""
    return await maps_service.compute_osrm_road_route(
        origin_lat=payload.origin_lat,
        origin_lng=payload.origin_lng,
        dest_lat=payload.dest_lat,
        dest_lng=payload.dest_lng,
        profile=payload.profile,
    )


def _has_valid_coords(loc: Any) -> bool:
    if not isinstance(loc, dict):
        return False
    lat = loc.get("lat")
    lng = loc.get("lng")
    if lat is None or lng is None:
        return False
    try:
        flat = float(lat)
        flng = float(lng)
    except (TypeError, ValueError):
        return False
    if not (-90.0 <= flat <= 90.0 and -180.0 <= flng <= 180.0):
        return False
    return not (abs(flat) < 0.0001 and abs(flng) < 0.0001)


@router.get("/network-map")
async def get_donation_network_map(
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Returns database-backed donor, recipient, allocation, and route markers with missing-coordinate flags."""
    db = get_db()
    settings = get_settings()
    prod_filter: Dict[str, Any] = {} if settings.is_dev_seed_enabled else {"is_demo_seed": {"$ne": True}}

    donors = await db["users"].find({**prod_filter, "role": "business"}).to_list(length=300)
    recipients = await db["users"].find({**prod_filter, "role": "organization"}).to_list(length=300)
    lots = await db["inventory_lots"].find({**prod_filter, "status": {"$nin": ["completed", "expired", "blocked_unsafe"]}}).to_list(length=500)
    allocations = await db["allocations"].find(prod_filter).sort("created_at", -1).to_list(length=400)
    deliveries = await db["deliveries"].find(prod_filter).sort("created_at", -1).to_list(length=400)

    lots_by_business: Dict[str, float] = {}
    for lot in lots:
        bid = lot.get("business_id")
        if bid:
            lots_by_business[bid] = round(lots_by_business.get(bid, 0.0) + float(lot.get("quantity_kg", 0.0)), 1)

    allocs_by_business: Dict[str, List[Dict[str, Any]]] = {}
    allocs_by_org: Dict[str, List[Dict[str, Any]]] = {}
    for alloc in allocations:
        bid = alloc.get("business_id")
        oid = alloc.get("organization_id")
        if bid:
            allocs_by_business.setdefault(bid, []).append(alloc)
        if oid:
            allocs_by_org.setdefault(oid, []).append(alloc)

    markers: List[Dict[str, Any]] = []
    missing_locations: List[Dict[str, Any]] = []

    for d in donors:
        loc = d.get("location")
        if not _has_valid_coords(loc):
            missing_locations.append(
                {"id": d["id"], "name": d["organization_name"], "role": "donor"}
            )
            continue
        b_allocs = allocs_by_business.get(d["id"], [])
        has_confirmed = any(a.get("status") in {"accepted", "confirmed", "in_delivery", "delivered"} for a in b_allocs)
        has_pending = any(a.get("status") in {"proposed", "awaiting_safety_approval"} for a in b_allocs)
        match_status = "matched" if has_confirmed else ("pending" if has_pending else "unmatched")
        markers.append(
            {
                "id": d["id"],
                "label": d["organization_name"],
                "role": "donor",
                "kind": "donor",
                "quantity_kg": lots_by_business.get(d["id"], 0.0),
                "match_status": match_status,
                "location": loc,
                "is_current_user": d["id"] == current_user["id"],
            }
        )

    for org in recipients:
        loc = org.get("location")
        if not _has_valid_coords(loc):
            missing_locations.append(
                {"id": org["id"], "name": org["organization_name"], "role": "recipient"}
            )
            continue
        o_allocs = allocs_by_org.get(org["id"], [])
        has_confirmed = any(a.get("status") in {"accepted", "confirmed", "in_delivery", "delivered"} for a in o_allocs)
        has_pending = any(a.get("status") in {"proposed", "awaiting_safety_approval"} for a in o_allocs)
        match_status = "matched" if has_confirmed else ("pending" if has_pending else "unmatched")
        best_dist = min((float(a.get("distance_km", 0.0)) for a in o_allocs if a.get("distance_km") is not None), default=None)
        markers.append(
            {
                "id": org["id"],
                "label": org["organization_name"],
                "role": "recipient",
                "kind": "pending_recipient" if has_pending and not has_confirmed else "recipient",
                "organization_type": org.get("organization_type") or "ngo",
                "storage_capabilities": org.get("storage_capabilities") or [],
                "preferred_categories": org.get("preferred_categories") or [],
                "quantity_kg": float(org.get("daily_capacity_kg") or 0.0),
                "distance_km": best_dist,
                "match_status": match_status,
                "location": loc,
                "is_current_user": org["id"] == current_user["id"],
            }
        )

    delivery_by_alloc = {d.get("allocation_id"): d for d in deliveries if d.get("allocation_id")}
    routes: List[Dict[str, Any]] = []
    for alloc in allocations:
        p_loc = alloc.get("pickup_location")
        d_loc = alloc.get("dropoff_location")
        if not (_has_valid_coords(p_loc) and _has_valid_coords(d_loc)):
            continue
        deliv = delivery_by_alloc.get(alloc["id"])
        is_confirmed = bool(
            alloc.get("status") in {"accepted", "confirmed", "in_delivery", "delivered"}
            or (deliv and deliv.get("status") in {"ready_for_dispatch", "pickup_scheduled", "collected", "in_transit", "delivered"})
        )
        route_info = alloc.get("route") or {}
        routes.append(
            {
                "id": alloc["id"],
                "donor_id": alloc.get("business_id"),
                "recipient_id": alloc.get("organization_id"),
                "donor_name": alloc.get("business_name"),
                "recipient_name": alloc.get("organization_name"),
                "inventory_title": alloc.get("inventory_title"),
                "allocated_kg": float(alloc.get("allocated_kg", 0.0)),
                "route_type": "confirmed" if is_confirmed else "suggested",
                "origin": {"lat": float(p_loc["lat"]), "lng": float(p_loc["lng"])},
                "destination": {"lat": float(d_loc["lat"]), "lng": float(d_loc["lng"])},
                "encoded_polyline": route_info.get("encoded_polyline"),
                "distance_km": route_info.get("distance_km"),
                "duration_minutes": route_info.get("duration_minutes"),
                "route_source": route_info.get("route_source"),
            }
        )

    current_loc = current_user.get("location")
    return {
        "markers": markers,
        "routes": routes,
        "missing_locations": missing_locations,
        "current_user_has_coordinates": _has_valid_coords(current_loc),
    }

