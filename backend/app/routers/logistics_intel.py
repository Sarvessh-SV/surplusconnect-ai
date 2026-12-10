"""Delivery Partner Intelligence Router (Features 4.1 - 4.7)."""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timezone
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth import require_roles
from app.database import db_manager, get_db
from app.models.schemas import (
    CustodyDropoffVerifyRequest,
    CustodyPickupVerifyRequest,
    DeliveryFailureReportRequest,
    DeliveryRecoveryExecuteRequest,
    MultiStopRouteRequest,
    TemperatureLogCreate,
    UserRole,
)
from app.security import sanitize_text
from app.services.event_service import event_service
from app.services.logistics_intel_service import logistics_intel_service
from app.services.notification_service import notification_service

router = APIRouter(prefix="/api/logistics/intelligence", tags=["Delivery Partner Logistics Intelligence"])


@router.get("/job-queue")
async def get_prioritized_job_queue(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DELIVERY_PARTNER, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    return await logistics_intel_service.rank_driver_jobs(db, current_user)


@router.post("/multi-stop-route")
async def compute_multi_stop_route(
    payload: MultiStopRouteRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DELIVERY_PARTNER, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    return await logistics_intel_service.optimize_multi_stop_route(
        db=db,
        driver=current_user,
        delivery_ids=payload.delivery_ids,
        travel_mode=payload.travel_mode,
    )


@router.get("/deliveries/{delivery_id}/custody")
async def get_delivery_custody_record(
    delivery_id: str,
    current_user: Dict[str, Any] = Depends(
        require_roles(UserRole.DELIVERY_PARTNER, UserRole.BUSINESS, UserRole.ORGANIZATION, UserRole.ADMIN)
    ),
) -> Dict[str, Any]:
    db = get_db()
    deliv = await db["deliveries"].find_one({"id": delivery_id})
    if not deliv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery not found.")

    role = current_user["role"]
    uid = current_user["id"]
    if role == UserRole.DELIVERY_PARTNER.value and deliv.get("partner_id") != uid:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to this delivery.")
    if role == UserRole.BUSINESS.value and deliv.get("business_id") != uid:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this business delivery.")
    if role == UserRole.ORGANIZATION.value and deliv.get("organization_id") != uid:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this recipient delivery.")

    if not deliv.get("pickup_otp"):
        otp = f"{secrets.randbelow(900000) + 100000}"
        await db["deliveries"].update_one({"id": delivery_id}, {"$set": {"pickup_otp": otp}})
        deliv["pickup_otp"] = otp
        await db_manager.maybe_persist()

    events = await db["custody_events"].find({"delivery_id": delivery_id}).sort("timestamp", 1).to_list(length=50)
    return {
        "delivery_id": delivery_id,
        "pickup_otp": deliv.get("pickup_otp"),
        "qr_payload": f"SC-CUSTODY:{delivery_id}:{deliv.get('pickup_otp')}",
        "events": [{k: v for k, v in e.items() if k != "_id"} for e in events],
    }


@router.post("/deliveries/{delivery_id}/custody/verify-pickup")
async def verify_pickup_custody(
    delivery_id: str,
    payload: CustodyPickupVerifyRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DELIVERY_PARTNER, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    deliv = await db["deliveries"].find_one({"id": delivery_id})
    if not deliv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery not found.")
    if current_user["role"] == UserRole.DELIVERY_PARTNER.value:
        if not current_user.get("verified", False):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Verified delivery partner required.")
        if deliv.get("partner_id") != current_user["id"]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to this delivery.")

    if deliv.get("status") not in {"pickup_scheduled", "ready_for_dispatch"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Pickup handover only valid before collection (status={deliv.get('status')}).",
        )

    expected_otp = str(deliv.get("pickup_otp") or "")
    if expected_otp and payload.otp_code.strip() != expected_otp:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid pickup OTP/QR verification code.")

    now = datetime.now(timezone.utc)
    evt = {
        "id": f"cust-{uuid.uuid4().hex[:10]}",
        "delivery_id": delivery_id,
        "allocation_id": deliv.get("allocation_id"),
        "lot_id": deliv.get("inventory_id"),
        "stage": "pickup",
        "actor_id": current_user["id"],
        "actor_name": current_user.get("organization_name") or current_user.get("full_name"),
        "otp_verified": True,
        "verified": True,
        "quantity_kg": round(float(payload.collected_kg), 2),
        "notes": sanitize_text(payload.notes, 300),
        "timestamp": now,
    }
    await db["custody_events"].insert_one(dict(evt))
    await db["deliveries"].update_one(
        {"id": delivery_id},
        {"$set": {"status": "collected", "collected_kg": evt["quantity_kg"], "collected_at": now, "updated_at": now}},
    )
    await db["allocations"].update_one(
        {"id": deliv["allocation_id"]},
        {"$set": {"status": "in_delivery", "updated_at": now}},
    )
    await db_manager.maybe_persist()
    return {"custody_event": evt, "delivery_status": "collected"}


@router.post("/deliveries/{delivery_id}/custody/verify-dropoff")
async def verify_dropoff_custody(
    delivery_id: str,
    payload: CustodyDropoffVerifyRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DELIVERY_PARTNER, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    deliv = await db["deliveries"].find_one({"id": delivery_id})
    if not deliv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery not found.")
    if current_user["role"] == UserRole.DELIVERY_PARTNER.value and deliv.get("partner_id") != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to this delivery.")
    if deliv.get("status") not in {"collected", "in_transit"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Delivery must be collected or in_transit before dropoff verification (status={deliv.get('status')}).",
        )
    if deliv.get("storage_requirement") in {"refrigerated", "frozen"} and payload.temperature_verified_c is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Temperature reading (°C) required for refrigerated/frozen dropoff handover.",
        )

    now = datetime.now(timezone.utc)
    evt = {
        "id": f"cust-{uuid.uuid4().hex[:10]}",
        "delivery_id": delivery_id,
        "allocation_id": deliv.get("allocation_id"),
        "lot_id": deliv.get("inventory_id"),
        "stage": "dropoff",
        "actor_id": current_user["id"],
        "actor_name": current_user.get("organization_name") or current_user.get("full_name"),
        "otp_verified": True,
        "verified": True,
        "quantity_kg": round(float(payload.delivered_kg), 2),
        "recipient_signatory": sanitize_text(payload.recipient_confirmation_name, 120),
        "proof_reference": sanitize_text(payload.proof_reference, 250) or f"POD-{delivery_id[-6:].upper()}",
        "notes": sanitize_text(payload.notes, 400),
        "timestamp": now,
    }
    await db["custody_events"].insert_one(dict(evt))
    deliv_updates: Dict[str, Any] = {
        "status": "delivered",
        "delivered_at": now,
        "delivered_kg": evt["quantity_kg"],
        "recipient_confirmation_name": evt["recipient_signatory"],
        "proof_reference": evt["proof_reference"],
        "payout_eligible": True,
        "updated_at": now,
    }
    if payload.temperature_verified_c is not None:
        deliv_updates["temperature_verified_c"] = payload.temperature_verified_c
    if deliv.get("payout_status") == "not_initiated":
        deliv_updates["payout_status"] = "eligible_pending_approval"

    await db["deliveries"].update_one({"id": delivery_id}, {"$set": deliv_updates})
    await db["allocations"].update_one(
        {"id": deliv["allocation_id"]},
        {"$set": {"status": "delivered", "updated_at": now}},
    )
    sibling_allocs = await db["allocations"].find(
        {"inventory_id": deliv["inventory_id"], "status": {"$ne": "declined"}}
    ).to_list(length=100)
    if sibling_allocs and all(a["status"] == "delivered" for a in sibling_allocs):
        await db["inventory_lots"].update_one(
            {"id": deliv["inventory_id"]},
            {"$set": {"status": "completed", "updated_at": now}},
        )
    await event_service.publish(
        event_type="delivery.confirmed",
        entity_id=delivery_id,
        summary=f"Digital custody dropoff completed ({evt['quantity_kg']} kg) for '{deliv.get('inventory_title')}'.",
        payload={
            "allocation_id": deliv.get("allocation_id"),
            "inventory_id": deliv.get("inventory_id"),
            "inventory_title": deliv.get("inventory_title"),
            "organization_id": deliv.get("organization_id"),
            "allocated_kg": deliv.get("allocated_kg"),
            "received_kg": evt["quantity_kg"],
            "storage_requirement": deliv.get("storage_requirement"),
        },
        event_key=f"delivery_confirmed:{delivery_id}",
        actor_id=current_user["id"],
        actor_role=current_user["role"],
        target_user_ids=[u for u in [deliv.get("business_id"), deliv.get("organization_id")] if u],
        target_roles=["sponsor", "admin"],
        db=db,
        persist=False,
    )
    await db_manager.maybe_persist()
    return {"custody_event": evt, "delivery_status": "delivered"}


@router.get("/deliveries/{delivery_id}/temperature")
async def list_temperature_readings(
    delivery_id: str,
    current_user: Dict[str, Any] = Depends(
        require_roles(UserRole.DELIVERY_PARTNER, UserRole.BUSINESS, UserRole.ORGANIZATION, UserRole.ADMIN)
    ),
) -> Dict[str, Any]:
    db = get_db()
    deliv = await db["deliveries"].find_one({"id": delivery_id})
    if not deliv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery not found.")
    recs = await db["food_safety_records"].find(
        {"delivery_id": delivery_id, "record_type": "temperature_reading"}
    ).sort("created_at", -1).to_list(length=100)
    return {"items": [{k: v for k, v in r.items() if k != "_id"} for r in recs], "total": len(recs)}


@router.post("/deliveries/{delivery_id}/temperature")
async def log_cold_chain_temperature(
    delivery_id: str,
    payload: TemperatureLogCreate,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DELIVERY_PARTNER, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    deliv = await db["deliveries"].find_one({"id": delivery_id})
    if not deliv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery not found.")
    if current_user["role"] == UserRole.DELIVERY_PARTNER.value and deliv.get("partner_id") != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to this delivery.")
    res = await logistics_intel_service.log_temperature_reading(
        db=db,
        delivery=deliv,
        actor=current_user,
        temperature_c=payload.temperature_c,
        source=payload.source,
        sensor_id=sanitize_text(payload.sensor_id, 80),
        notes=sanitize_text(payload.notes, 300),
    )
    await db_manager.maybe_persist()
    return res


@router.post("/deliveries/{delivery_id}/fail")
async def report_delivery_failure(
    delivery_id: str,
    payload: DeliveryFailureReportRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DELIVERY_PARTNER, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    deliv = await db["deliveries"].find_one({"id": delivery_id})
    if not deliv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery not found.")
    if current_user["role"] == UserRole.DELIVERY_PARTNER.value and deliv.get("partner_id") != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to this delivery.")
    if deliv.get("status") not in {"pickup_scheduled", "collected", "in_transit"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Delivery cannot transition to failed from status '{deliv.get('status')}'.",
        )
    inc = await logistics_intel_service.report_delivery_failure(
        db=db,
        delivery=deliv,
        actor=current_user,
        reason=sanitize_text(payload.reason, 400) or payload.reason,
        category=payload.category,
        current_temp_c=payload.current_temperature_c,
    )
    await db_manager.maybe_persist()
    return {"incident": inc}


@router.post("/deliveries/{delivery_id}/recover")
async def execute_delivery_recovery(
    delivery_id: str,
    payload: DeliveryRecoveryExecuteRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN, UserRole.DELIVERY_PARTNER)),
) -> Dict[str, Any]:
    db = get_db()
    deliv = await db["deliveries"].find_one({"id": delivery_id})
    if not deliv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery not found.")
    if deliv.get("status") != "failed":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only failed deliveries can run recovery execution.")

    inc = await db["delivery_incidents"].find_one({"delivery_id": delivery_id, "status": "open"})
    if current_user["role"] != UserRole.ADMIN.value and payload.strategy != "retry_original_recipient":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator authorization required to reassign drivers, redirect organizations, or quarantine failed cargo.",
        )

    now = datetime.now(timezone.utc)
    if payload.strategy == "quarantine":
        await event_service.publish(
            event_type="safety.quarantined",
            entity_id=deliv["inventory_id"],
            summary=f"Quarantined '{deliv.get('inventory_title')}' after delivery failure recovery.",
            payload={"lot_id": deliv["inventory_id"], "reason": payload.notes or "Quarantined during delivery recovery."},
            actor_id=current_user["id"],
            actor_role=current_user["role"],
            db=db,
            persist=False,
        )
        await db["deliveries"].update_one({"id": delivery_id}, {"$set": {"status": "quarantined", "updated_at": now}})
    elif payload.strategy == "retry_original_recipient":
        if inc and not inc.get("safe_to_recover", False):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Food safety check marked lot unsafe for retry.")
        await db["deliveries"].update_one({"id": delivery_id}, {"$set": {"status": "pickup_scheduled", "updated_at": now}})
    elif payload.strategy == "reassign_driver":
        if not payload.new_partner_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="new_partner_id is required.")
        new_drv = await db["users"].find_one({"id": payload.new_partner_id, "role": "delivery_partner"})
        if not new_drv or not new_drv.get("verified", False) or new_drv.get("suspended", False):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Replacement driver must be verified and active.")
        if deliv.get("storage_requirement") in {"refrigerated", "frozen"} and not new_drv.get("cold_chain_certified", False):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Replacement driver lacks cold-chain certification.")
        await db["deliveries"].update_one(
            {"id": delivery_id},
            {
                "$set": {
                    "partner_id": new_drv["id"],
                    "partner_name": new_drv["organization_name"],
                    "partner_payout_email": new_drv.get("paypal_payout_email") or new_drv["email"],
                    "status": "pickup_scheduled",
                    "updated_at": now,
                }
            },
        )
        await notification_service.create(
            user_id=new_drv["id"],
            notif_type="delivery_recovery_assigned",
            title="Recovery pickup assigned",
            message=f"Assigned recovery pickup for '{deliv.get('inventory_title')}'.",
            link_path="/dashboard/delivery",
            entity_id=delivery_id,
            db=db,
            persist=False,
        )
    elif payload.strategy == "redirect_organization":
        if not payload.new_organization_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="new_organization_id is required.")
        new_org = await db["users"].find_one({"id": payload.new_organization_id, "role": "organization"})
        if not new_org or not new_org.get("verified", False) or new_org.get("suspended", False):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cannot redirect food to an unverified or suspended organization.",
            )
        await db["deliveries"].update_one(
            {"id": delivery_id},
            {
                "$set": {
                    "organization_id": new_org["id"],
                    "organization_name": new_org["organization_name"],
                    "dropoff_location": new_org["location"],
                    "status": "pickup_scheduled",
                    "updated_at": now,
                }
            },
        )
        await db["allocations"].update_one(
            {"id": deliv["allocation_id"]},
            {
                "$set": {
                    "organization_id": new_org["id"],
                    "organization_name": new_org["organization_name"],
                    "dropoff_location": new_org["location"],
                    "updated_at": now,
                }
            },
        )

    if inc:
        await db["delivery_incidents"].update_one(
            {"id": inc["id"]},
            {
                "$set": {
                    "status": "resolved",
                    "resolution_strategy": payload.strategy,
                    "resolution_notes": sanitize_text(payload.notes, 400),
                    "resolved_by": current_user["id"],
                    "resolved_at": now,
                    "updated_at": now,
                }
            },
        )
    await db_manager.maybe_persist()
    updated = await db["deliveries"].find_one({"id": delivery_id})
    return {"delivery": {k: v for k, v in (updated or {}).items() if k != "_id"}, "strategy": payload.strategy}


@router.get("/performance")
async def get_driver_performance_metrics(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.DELIVERY_PARTNER, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    return await logistics_intel_service.compute_driver_performance(db, current_user["id"])

