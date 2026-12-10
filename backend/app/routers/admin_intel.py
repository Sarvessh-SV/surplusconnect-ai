"""Admin Governance & Network Intelligence Router (Features 6.1 - 6.7)."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.auth import require_roles
from app.database import db_manager, get_db
from app.models.schemas import (
    AnomalyDecisionRequest,
    EmergencyAllocationCommitRequest,
    SafetyIncidentCreate,
    SafetyIncidentUpdate,
    UserRole,
)
from app.security import sanitize_text
from app.services.admin_intel_service import admin_intel_service
from app.services.event_service import event_service
from app.services.logistics_service import logistics_service
from app.services.maps_service import haversine_km
from app.services.matching_engine import is_storage_compatible
from app.services.notification_service import notification_service

router = APIRouter(prefix="/api/admin/intelligence", tags=["Admin Governance & Network Intelligence"])


@router.post("/anomalies/scan")
async def run_anomaly_scan(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    res = await admin_intel_service.scan_anomalies(db)
    await db_manager.maybe_persist()
    return res


@router.get("/anomalies")
async def list_anomaly_cases(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    cases = await db["anomaly_cases"].find({}).sort("created_at", -1).to_list(length=200)
    return {"items": [{k: v for k, v in c.items() if k != "_id"} for c in cases], "total": len(cases)}


@router.post("/anomalies/{case_id}/decision")
async def decide_anomaly_case(
    case_id: str,
    payload: AnomalyDecisionRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    case = await db["anomaly_cases"].find_one({"id": case_id})
    if not case:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anomaly case not found.")
    now = datetime.now(timezone.utc)
    await db["anomaly_cases"].update_one(
        {"id": case_id},
        {
            "$set": {
                "status": payload.decision,
                "admin_decision": payload.decision,
                "reviewer_notes": sanitize_text(payload.reviewer_notes, 500),
                "resolved_by": current_user["id"],
                "resolved_at": now,
                "updated_at": now,
            }
        },
    )
    await db["audit_logs"].insert_one(
        {
            "id": f"audit-{uuid.uuid4().hex[:10]}",
            "actor_id": current_user["id"],
            "actor_role": current_user["role"],
            "action": f"anomaly_{payload.decision}",
            "target_id": case_id,
            "details": payload.reviewer_notes,
            "created_at": now,
        }
    )
    await db_manager.maybe_persist()
    updated = await db["anomaly_cases"].find_one({"id": case_id})
    return {"anomaly_case": {k: v for k, v in (updated or {}).items() if k != "_id"}}


@router.get("/network-health")
async def get_network_health_monitor(
    category: Optional[str] = Query(default=None),
    city: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    return await admin_intel_service.compute_network_health(db, category=category, city=city)


@router.get("/org-reliability")
async def get_organization_reliability_profiles(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    return await admin_intel_service.compute_org_reliability(db)


@router.get("/emergency-allocations/suggestions")
async def get_emergency_allocation_suggestions(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    return await admin_intel_service.suggest_emergency_allocations(db)


@router.post("/emergency-allocations/commit", status_code=status.HTTP_201_CREATED)
async def commit_emergency_allocation(
    payload: EmergencyAllocationCommitRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    async with db_manager.get_lot_lock(payload.inventory_id):
        lot = await db["inventory_lots"].find_one({"id": payload.inventory_id})
        if not lot:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory lot not found.")
        if lot.get("status") in {"quarantined", "blocked_unsafe", "expired", "completed"}:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Lot unavailable (status={lot.get('status')}).")
        org = await db["users"].find_one({"id": payload.organization_id, "role": "organization"})
        if not org or not org.get("verified", False) or org.get("suspended", False):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Target organization must be verified and active.")
        if not is_storage_compatible(lot["storage_requirement"], org.get("storage_capabilities", [])):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Storage capabilities incompatible.")

        allocs = await db["allocations"].find(
            {"inventory_id": lot["id"], "status": {"$ne": "declined"}}
        ).to_list(length=500)
        used = sum(float(a.get("allocated_kg", 0.0)) for a in allocs)
        rem = round(max(0.0, float(lot.get("quantity_kg", 0.0)) - used), 2)
        if payload.allocated_kg > rem + 0.01:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Requested {payload.allocated_kg} kg exceeds {rem} kg remaining.")

        now = datetime.now(timezone.utc)
        log_plan = await logistics_service.recommend_partners_and_route(
            db=db,
            origin_loc=lot["pickup_location"],
            dest_loc=org["location"],
            weight_kg=payload.allocated_kg,
            storage_requirement=lot["storage_requirement"],
            is_fallback=True,
        )
        total_cost = float(log_plan["cost_breakdown"]["total_estimated_cost_usd"])
        alloc_id = f"alloc-{uuid.uuid4().hex[:10]}"
        funded_enough = payload.funding_mode.value == "self_funded"
        alloc_doc = {
            "id": alloc_id,
            "inventory_id": lot["id"],
            "inventory_title": lot["title"],
            "category": lot["category"],
            "storage_requirement": lot["storage_requirement"],
            "business_id": lot["business_id"],
            "business_name": lot["business_name"],
            "pickup_location": lot["pickup_location"],
            "organization_id": org["id"],
            "organization_name": org["organization_name"],
            "dropoff_location": org["location"],
            "allocated_kg": round(payload.allocated_kg, 2),
            "servings_estimate": int(round(payload.allocated_kg * 2.5)),
            "distance_km": log_plan["route"]["distance_km"],
            "match_score": 96.0,
            "urgency_score": 95.0,
            "is_fallback_match": True,
            "fallback_tier": "admin_emergency_allocation",
            "fallback_radius_km": 75.0,
            "match_rationale": sanitize_text(payload.notes, 400) or "Admin-authorized Smart Emergency Allocation.",
            "status": "confirmed" if funded_enough else "accepted",
            "selected_funding_mode": payload.funding_mode.value,
            "route": log_plan.get("route"),
            "cost_breakdown": log_plan.get("cost_breakdown"),
            "recommended_partner": (log_plan.get("recommended_partners") or [None])[0],
            "expires_at": lot["expires_at"],
            "created_at": now,
            "updated_at": now,
        }
        await db["allocations"].insert_one(dict(alloc_doc))

        camp_id = f"camp-{uuid.uuid4().hex[:10]}"
        camp_doc = {
            "id": camp_id,
            "allocation_id": alloc_id,
            "inventory_id": lot["id"],
            "title": f"EMERGENCY Rescue {payload.allocated_kg} kg {lot['title']} -> {org['organization_name']}",
            "business_name": lot["business_name"],
            "organization_id": org["id"],
            "organization_name": org["organization_name"],
            "funding_mode": payload.funding_mode.value,
            "required_amount_usd": total_cost,
            "self_funded_committed_usd": total_cost if funded_enough else 0.0,
            "sponsor_target_usd": 0.0 if funded_enough else total_cost,
            "funded_amount_usd": total_cost if funded_enough else 0.0,
            "status": "funded" if funded_enough else "open",
            "distance_km": alloc_doc["distance_km"],
            "allocated_kg": payload.allocated_kg,
            "urgency_score": 95.0,
            "is_fallback_match": True,
            "created_at": now,
            "updated_at": now,
        }
        await db["funding_campaigns"].insert_one(dict(camp_doc))

        deliv_id = f"deliv-{uuid.uuid4().hex[:10]}"
        deliv_doc = {
            "id": deliv_id,
            "allocation_id": alloc_id,
            "inventory_id": lot["id"],
            "inventory_title": lot["title"],
            "business_id": lot["business_id"],
            "business_name": lot["business_name"],
            "organization_id": org["id"],
            "organization_name": org["organization_name"],
            "partner_id": None,
            "partner_name": None,
            "pickup_location": lot["pickup_location"],
            "dropoff_location": org["location"],
            "allocated_kg": payload.allocated_kg,
            "storage_requirement": lot["storage_requirement"],
            "route": log_plan.get("route"),
            "estimated_cost_usd": total_cost,
            "status": "ready_for_dispatch" if funded_enough else "pending_funding",
            "payout_eligible": False,
            "payout_status": "not_initiated",
            "created_at": now,
            "updated_at": now,
        }
        await db["deliveries"].insert_one(dict(deliv_doc))

        if payload.emergency_request_id:
            await db["emergency_requests"].update_one(
                {"id": payload.emergency_request_id},
                {"$set": {"status": "matched", "allocation_id": alloc_id, "updated_at": now}},
            )
        new_rem = round(max(0.0, rem - payload.allocated_kg), 2)
        await db["inventory_lots"].update_one(
            {"id": lot["id"]},
            {"$set": {"status": "matched" if new_rem <= 0.5 else "partially_allocated", "updated_at": now}},
        )
        await notification_service.create(
            user_id=org["id"],
            notif_type="emergency_allocation_created",
            title="Emergency food allocation authorized",
            message=f"Administrator allocated {payload.allocated_kg} kg of '{lot['title']}' to your organization.",
            link_path="/dashboard/organization",
            entity_id=alloc_id,
            db=db,
            persist=False,
        )
        await db_manager.maybe_persist()
        return {"allocation": alloc_doc, "campaign": camp_doc, "delivery": deliv_doc}


@router.get("/incidents")
async def list_food_safety_incidents(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    fs_incidents = await db["food_safety_records"].find({"record_type": "safety_incident"}).sort("created_at", -1).to_list(length=200)
    deliv_incidents = await db["delivery_incidents"].find({}).sort("created_at", -1).to_list(length=200)
    return {
        "safety_incidents": [{k: v for k, v in r.items() if k != "_id"} for r in fs_incidents],
        "delivery_incidents": [{k: v for k, v in d.items() if k != "_id"} for d in deliv_incidents],
    }


@router.post("/incidents", status_code=status.HTTP_201_CREATED)
async def create_food_safety_incident(
    payload: SafetyIncidentCreate,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN, UserRole.DELIVERY_PARTNER, UserRole.ORGANIZATION, UserRole.BUSINESS)),
) -> Dict[str, Any]:
    db = get_db()
    lot = await db["inventory_lots"].find_one({"id": payload.lot_id})
    if not lot:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory lot not found.")
    now = datetime.now(timezone.utc)
    inc_id = f"fsinc-{uuid.uuid4().hex[:10]}"
    doc = {
        "id": inc_id,
        "record_type": "safety_incident",
        "lot_id": payload.lot_id,
        "delivery_id": payload.delivery_id,
        "incident_type": payload.incident_type,
        "severity": payload.severity,
        "description": sanitize_text(payload.description, 600) or payload.description,
        "evidence_reference": sanitize_text(payload.evidence_reference, 250),
        "status": "quarantined" if payload.quarantine_lot else "investigating",
        "quarantined": payload.quarantine_lot,
        "reported_by": current_user["id"],
        "recorded_by_name": current_user.get("organization_name") or current_user.get("full_name"),
        "created_at": now,
        "updated_at": now,
    }
    await db["food_safety_records"].insert_one(dict(doc))
    if payload.quarantine_lot:
        await event_service.publish(
            event_type="safety.quarantined",
            entity_id=payload.lot_id,
            summary=f"Safety incident ({payload.incident_type}): lot quarantined.",
            payload={"lot_id": payload.lot_id, "incident_id": inc_id, "reason": doc["description"]},
            actor_id=current_user["id"],
            actor_role=current_user["role"],
            db=db,
            persist=False,
        )
    await db_manager.maybe_persist()
    return {"incident": {k: v for k, v in doc.items() if k != "_id"}}


@router.patch("/incidents/{incident_id}")
async def resolve_food_safety_incident(
    incident_id: str,
    payload: SafetyIncidentUpdate,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    inc = await db["food_safety_records"].find_one({"id": incident_id, "record_type": "safety_incident"})
    if not inc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Safety incident not found.")
    now = datetime.now(timezone.utc)
    quarantined = False if payload.release_quarantine else (payload.status == "quarantined" or bool(inc.get("quarantined")))
    await db["food_safety_records"].update_one(
        {"id": incident_id},
        {
            "$set": {
                "status": payload.status,
                "resolution_notes": sanitize_text(payload.resolution_notes, 500),
                "quarantined": quarantined,
                "resolved_by": current_user["id"],
                "resolved_at": now,
                "updated_at": now,
            }
        },
    )
    if payload.release_quarantine and inc.get("lot_id"):
        await db["inventory_lots"].update_one(
            {"id": inc["lot_id"], "status": "quarantined"},
            {"$set": {"status": "analyzed", "updated_at": now}},
        )
    elif payload.status == "quarantined" and inc.get("lot_id"):
        await event_service.publish(
            event_type="safety.quarantined",
            entity_id=inc["lot_id"],
            summary=f"Admin quarantined lot from incident {incident_id}.",
            payload={"lot_id": inc["lot_id"], "incident_id": incident_id, "reason": payload.resolution_notes},
            actor_id=current_user["id"],
            actor_role=current_user["role"],
            db=db,
            persist=False,
        )
    await db_manager.maybe_persist()
    updated = await db["food_safety_records"].find_one({"id": incident_id})
    return {"incident": {k: v for k, v in (updated or {}).items() if k != "_id"}}


@router.get("/reconciliation")
async def get_financial_reconciliation_intelligence(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    return await admin_intel_service.compute_reconciliation(db)


@router.get("/environmental-impact")
async def get_environmental_impact_analytics(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    return await admin_intel_service.compute_environmental_impact(db)

