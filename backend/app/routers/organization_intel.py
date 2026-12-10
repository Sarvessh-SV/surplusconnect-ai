"""Organization Intelligence Router (Features 3.1, 3.2, 3.4, 3.5, 3.6)."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.auth import require_roles
from app.database import db_manager, get_db
from app.models.schemas import (
    EmergencyFoodRequestCreate,
    OrganizationDemandProfileRequest,
    StockDistributionCreate,
    UserRole,
)
from app.security import sanitize_text
from app.services.event_service import event_service
from app.services.notification_service import notification_service
from app.services.org_intel_service import org_intel_service

router = APIRouter(prefix="/api/organization/intelligence", tags=["Organization Community Demand Intelligence"])


@router.get("/demand-plan")
async def get_organization_demand_plan(
    organization_id: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ORGANIZATION, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    target_org = current_user
    if current_user["role"] == UserRole.ADMIN.value and organization_id:
        found = await db["users"].find_one({"id": organization_id, "role": "organization"})
        if not found:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found.")
        target_org = found
    return await org_intel_service.get_demand_plan(db, target_org)


@router.put("/demand-profile")
async def save_organization_demand_profile(
    payload: OrganizationDemandProfileRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ORGANIZATION, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    now = datetime.now(timezone.utc)
    org_id = current_user["id"]
    profile_doc: Dict[str, Any] = {
        "organization_id": org_id,
        "beneficiaries_count": payload.beneficiaries_count,
        "daily_meal_requirements": payload.daily_meal_requirements,
        "required_categories": [c.value for c in payload.required_categories],
        "current_stock_kg": round(float(payload.current_stock_kg), 2),
        "storage_capacity_kg": round(float(payload.storage_capacity_kg), 2),
        "dietary_restrictions": [sanitize_text(r, 60) or r for r in payload.dietary_restrictions if r.strip()],
        "preferred_collection_radius_km": round(float(payload.preferred_collection_radius_km), 1),
        "preparation_facilities": [sanitize_text(f, 80) or f for f in payload.preparation_facilities if f.strip()],
        "updated_at": now,
    }
    existing = await db["organization_demand_profiles"].find_one({"organization_id": org_id})
    if existing:
        await db["organization_demand_profiles"].update_one({"organization_id": org_id}, {"$set": profile_doc})
    else:
        profile_doc["id"] = f"dprof-{uuid.uuid4().hex[:10]}"
        profile_doc["created_at"] = now
        await db["organization_demand_profiles"].insert_one(dict(profile_doc))

    await db["users"].update_one(
        {"id": org_id},
        {
            "$set": {
                "daily_capacity_kg": profile_doc["storage_capacity_kg"],
                "preferred_categories": profile_doc["required_categories"],
                "updated_at": now,
            }
        },
    )
    await event_service.publish(
        event_type="demand.updated",
        entity_id=org_id,
        summary=f"{current_user.get('organization_name')} updated community demand profile ({payload.beneficiaries_count} beneficiaries).",
        payload={"organization_id": org_id, "storage_capacity_kg": profile_doc["storage_capacity_kg"]},
        actor_id=org_id,
        actor_role=current_user["role"],
        target_roles=["business", "admin"],
        db=db,
        persist=False,
    )
    await db_manager.maybe_persist()
    plan = await org_intel_service.get_demand_plan(db, current_user)
    return plan


@router.get("/compatibility")
async def get_surplus_compatibility_evaluation(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ORGANIZATION, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    lots = await db["inventory_lots"].find(
        {"status": {"$in": ["listed", "analyzed", "matched", "partially_allocated"]}}
    ).sort("expires_at", 1).to_list(length=100)
    open_allocs = await db["allocations"].find(
        {
            "organization_id": current_user["id"],
            "status": {"$in": ["proposed", "accepted", "awaiting_safety_approval", "confirmed", "in_delivery"]},
        }
    ).to_list(length=300)
    active_load = sum(float(a.get("allocated_kg", 0.0)) for a in open_allocs)
    evaluations = [
        await org_intel_service.evaluate_lot_compatibility(db, current_user, lot, active_allocated_kg=active_load)
        for lot in lots
    ]
    return {"items": evaluations, "total": len(evaluations)}


@router.get("/emergency-requests")
async def list_emergency_food_requests(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ORGANIZATION, UserRole.ADMIN, UserRole.BUSINESS)),
) -> Dict[str, Any]:
    db = get_db()
    query: Dict[str, Any] = {}
    if current_user["role"] == UserRole.ORGANIZATION.value:
        query["organization_id"] = current_user["id"]
    elif current_user["role"] == UserRole.BUSINESS.value:
        query["status"] = "open"
    docs = await db["emergency_requests"].find(query).sort("created_at", -1).to_list(length=200)
    return {"items": [{k: v for k, v in d.items() if k != "_id"} for d in docs], "total": len(docs)}


@router.post("/emergency-requests", status_code=status.HTTP_201_CREATED)
async def create_emergency_food_request(
    payload: EmergencyFoodRequestCreate,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ORGANIZATION)),
) -> Dict[str, Any]:
    if not current_user.get("verified", False):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Verified organization account required.")
    db = get_db()
    now = datetime.now(timezone.utc)
    req_by = payload.required_by if payload.required_by.tzinfo else payload.required_by.replace(tzinfo=timezone.utc)
    if req_by <= now:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="required_by timestamp must be in the future.")

    er_id = f"emg-{uuid.uuid4().hex[:10]}"
    er_doc = {
        "id": er_id,
        "organization_id": current_user["id"],
        "organization_name": current_user["organization_name"],
        "location": current_user.get("location"),
        "category": payload.category.value,
        "required_kg": round(float(payload.required_kg), 2),
        "beneficiaries_count": payload.beneficiaries_count,
        "urgency": payload.urgency.value,
        "required_by": req_by,
        "fulfillment_preference": payload.fulfillment_preference,
        "additional_requirements": sanitize_text(payload.additional_requirements, 500),
        "status": "open",
        "created_at": now,
        "updated_at": now,
    }
    await db["emergency_requests"].insert_one(dict(er_doc))
    await notification_service.notify_role(
        role="admin",
        notif_type="emergency_food_request",
        title="Urgent community food request",
        message=f"{current_user['organization_name']} needs {er_doc['required_kg']} kg of {er_doc['category'].replace('_', ' ')} for {payload.beneficiaries_count} people.",
        link_path="/dashboard/admin",
        entity_id=er_id,
        db=db,
        persist=False,
    )
    await notification_service.notify_role(
        role="business",
        notif_type="emergency_food_request",
        title="Local emergency food request posted",
        message=f"{current_user['organization_name']} urgently requests {er_doc['required_kg']} kg of {er_doc['category'].replace('_', ' ')}.",
        link_path="/dashboard/business",
        entity_id=er_id,
        db=db,
        persist=False,
    )
    await event_service.publish(
        event_type="emergency.requested",
        entity_id=er_id,
        summary=f"{current_user['organization_name']} posted emergency request ({er_doc['required_kg']} kg {er_doc['category']}).",
        payload={"category": er_doc["category"], "required_kg": er_doc["required_kg"]},
        event_key=f"emergency_req:{er_id}",
        actor_id=current_user["id"],
        actor_role=current_user["role"],
        target_roles=["business", "admin"],
        db=db,
        persist=False,
    )
    await db_manager.maybe_persist()
    return {"emergency_request": {k: v for k, v in er_doc.items() if k != "_id"}}


@router.patch("/emergency-requests/{request_id}/cancel")
async def cancel_emergency_request(
    request_id: str,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ORGANIZATION, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    doc = await db["emergency_requests"].find_one({"id": request_id})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Emergency request not found.")
    if current_user["role"] == UserRole.ORGANIZATION.value and doc["organization_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized.")
    now = datetime.now(timezone.utc)
    await db["emergency_requests"].update_one({"id": request_id}, {"$set": {"status": "cancelled", "updated_at": now}})
    await db_manager.maybe_persist()
    updated = await db["emergency_requests"].find_one({"id": request_id})
    return {"emergency_request": {k: v for k, v in (updated or {}).items() if k != "_id"}}


@router.get("/stock")
async def list_organization_stock(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ORGANIZATION, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    return await org_intel_service.list_stock_ledger(db, current_user["id"])


@router.post("/stock/{stock_id}/distribute")
async def record_beneficiary_distribution(
    stock_id: str,
    payload: StockDistributionCreate,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ORGANIZATION, UserRole.ADMIN)),
) -> Dict[str, Any]:
    """Feature 3.6: Records anonymized beneficiary distribution without double-counting available stock."""
    db = get_db()
    stock = await db["organization_stock"].find_one({"id": stock_id})
    if not stock:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stock item not found.")
    if current_user["role"] == UserRole.ORGANIZATION.value and stock["organization_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to distribute another organization's stock.")

    rec_kg = float(stock.get("received_kg", 0.0))
    dist_so_far = float(stock.get("distributed_kg", 0.0))
    avail_kg = round(max(0.0, rec_kg - dist_so_far), 2)
    req_dist = round(float(payload.distributed_kg), 2)
    if req_dist > avail_kg + 0.01:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot distribute {req_dist} kg; only {avail_kg} kg remains available in stock.",
        )

    now = datetime.now(timezone.utc)
    new_dist_total = round(dist_so_far + req_dist, 2)
    new_rem = round(max(0.0, rec_kg - new_dist_total), 2)
    entry = {
        "id": f"dist-{uuid.uuid4().hex[:8]}",
        "distributed_kg": req_dist,
        "beneficiaries_served": payload.beneficiaries_served,
        "distribution_date": (payload.distribution_date or now).isoformat(),
        "notes": sanitize_text(payload.notes, 400),
        "evidence_reference": sanitize_text(payload.evidence_reference, 250),
        "recorded_at": now.isoformat(),
    }
    await db["organization_stock"].update_one(
        {"id": stock_id},
        {
            "$set": {
                "distributed_kg": new_dist_total,
                "remaining_kg": new_rem,
                "status": "fully_distributed" if new_rem <= 0.1 else "partially_distributed",
                "updated_at": now,
            },
            "$push": {"distributions": entry},
        },
    )
    await db_manager.maybe_persist()
    updated = await db["organization_stock"].find_one({"id": stock_id})
    return {"stock_item": {k: v for k, v in (updated or {}).items() if k != "_id"}}

