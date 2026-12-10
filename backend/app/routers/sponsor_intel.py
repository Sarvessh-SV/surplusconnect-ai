"""Sponsor Impact Intelligence Router (Features 5.1 - 5.6)."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from app.auth import require_roles
from app.database import db_manager, get_db
from app.models.schemas import RecurringSponsorshipCreate, RecurringSponsorshipUpdate, UserRole
from app.services.sponsor_intel_service import sponsor_intel_service

router = APIRouter(prefix="/api/sponsor/intelligence", tags=["Sponsor Impact Intelligence"])


@router.get("/recommendations")
async def get_sponsor_campaign_recommendations(
    objective: Optional[str] = Query(default=None),
    organization_id: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.SPONSOR, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    return await sponsor_intel_service.recommend_campaigns(db, objective=objective, organization_id=organization_id)


@router.get("/impact-tracker")
async def get_sponsor_impact_tracker(
    start_date: Optional[str] = Query(default=None, max_length=32),
    end_date: Optional[str] = Query(default=None, max_length=32),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.SPONSOR, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    return await sponsor_intel_service.compute_impact_tracker(
        db=db,
        sponsor_id=current_user["id"],
        is_admin=current_user["role"] == UserRole.ADMIN.value,
        start_date=start_date,
        end_date=end_date,
    )


@router.get("/report")
async def download_corporate_impact_report(
    start_date: Optional[str] = Query(default=None, max_length=32),
    end_date: Optional[str] = Query(default=None, max_length=32),
    format: str = Query(default="json", pattern="^(json|csv)$"),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.SPONSOR, UserRole.ADMIN)),
):
    db = get_db()
    report = await sponsor_intel_service.compute_impact_tracker(
        db=db,
        sponsor_id=current_user["id"],
        is_admin=current_user["role"] == UserRole.ADMIN.value,
        start_date=start_date,
        end_date=end_date,
    )
    if format == "csv":
        csv_body = sponsor_intel_service.render_csv_report(report)
        return Response(
            content=csv_body,
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="surplusconnect_impact_report.csv"'},
        )
    return report


@router.get("/recurring")
async def list_recurring_sponsorships(
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.SPONSOR, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    query: Dict[str, Any] = {} if current_user["role"] == UserRole.ADMIN.value else {"sponsor_id": current_user["id"]}
    plans = await db["recurring_sponsorships"].find(query).sort("created_at", -1).to_list(length=100)
    return {
        "capability": sponsor_intel_service.get_recurring_capability_status(),
        "items": [{k: v for k, v in p.items() if k != "_id"} for p in plans],
    }


@router.post("/recurring", status_code=status.HTTP_201_CREATED)
async def create_recurring_sponsorship(
    payload: RecurringSponsorshipCreate,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.SPONSOR, UserRole.ADMIN)),
) -> Dict[str, Any]:
    if not payload.authorization_confirmed:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Explicit sponsor authorization confirmation is required before saving a recurring pledge plan.",
        )
    db = get_db()
    now = datetime.now(timezone.utc)
    start_dt = payload.start_date if payload.start_date.tzinfo else payload.start_date.replace(tzinfo=timezone.utc)
    end_dt = (
        (payload.end_date if payload.end_date.tzinfo else payload.end_date.replace(tzinfo=timezone.utc))
        if payload.end_date
        else None
    )
    if end_dt and end_dt <= start_dt:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="end_date must be after start_date.")

    plan_doc = {
        "id": f"rec-{uuid.uuid4().hex[:10]}",
        "sponsor_id": current_user["id"],
        "sponsor_name": current_user.get("organization_name"),
        "amount_usd": round(float(payload.amount_usd), 2),
        "frequency": payload.frequency,
        "objective": payload.objective,
        "target_organization_id": payload.target_organization_id,
        "start_date": start_dt,
        "end_date": end_dt,
        "authorization_confirmed": True,
        "payment_status": "pledge_scheduled_manual_capture",
        "status": "active",
        "transactions": [],
        "created_at": now,
        "updated_at": now,
    }
    await db["recurring_sponsorships"].insert_one(dict(plan_doc))
    await db["audit_logs"].insert_one(
        {
            "id": f"audit-{uuid.uuid4().hex[:10]}",
            "actor_id": current_user["id"],
            "actor_role": current_user["role"],
            "action": "recurring_sponsorship_created",
            "target_id": plan_doc["id"],
            "details": f"Created {payload.frequency} ${plan_doc['amount_usd']:.2f} plan ({payload.objective}).",
            "created_at": now,
        }
    )
    await db_manager.maybe_persist()
    return {
        "plan": {k: v for k, v in plan_doc.items() if k != "_id"},
        "capability": sponsor_intel_service.get_recurring_capability_status(),
    }


@router.patch("/recurring/{plan_id}")
async def update_recurring_sponsorship(
    plan_id: str,
    payload: RecurringSponsorshipUpdate,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.SPONSOR, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    plan = await db["recurring_sponsorships"].find_one({"id": plan_id})
    if not plan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recurring plan not found.")
    if current_user["role"] != UserRole.ADMIN.value and plan["sponsor_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized.")
    now = datetime.now(timezone.utc)
    await db["recurring_sponsorships"].update_one(
        {"id": plan_id},
        {"$set": {"status": payload.status, "updated_at": now}},
    )
    await db_manager.maybe_persist()
    updated = await db["recurring_sponsorships"].find_one({"id": plan_id})
    return {"plan": {k: v for k, v in (updated or {}).items() if k != "_id"}}

