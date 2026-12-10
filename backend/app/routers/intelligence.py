"""Shared Intelligence Endpoints: Real-Time SSE Events, Food Safety Passport, and Surplus-Demand Balancer."""

from __future__ import annotations

import asyncio
import json
from typing import Any, Dict, Optional

import jwt
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse

from app.auth import get_current_user
from app.config import get_settings
from app.database import get_db
from app.models.schemas import UserRole
from app.services.balancer_service import balancer_service
from app.services.event_service import event_service
from app.services.passport_service import passport_service

router = APIRouter(tags=["Shared Ecosystem Intelligence"])


async def _resolve_sse_user(request: Request, token: Optional[str]) -> Dict[str, Any]:
    raw_token = token
    auth_header = request.headers.get("authorization") or ""
    if not raw_token and auth_header.lower().startswith("bearer "):
        raw_token = auth_header.split(" ", 1)[1].strip()
    if not raw_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication token required for stream.")

    settings = get_settings()
    try:
        payload = jwt.decode(raw_token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired stream token.") from exc

    uid = payload.get("sub")
    if not uid:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Malformed token payload.")
    db = get_db()
    user = await db["users"].find_one({"id": uid})
    if not user or user.get("suspended", False):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account unavailable.")
    return user


@router.get("/api/events/stream")
async def stream_domain_events(
    request: Request,
    token: Optional[str] = Query(default=None),
):
    """Real-time Server-Sent Events (SSE) stream pushing role/user-scoped domain updates."""
    user = await _resolve_sse_user(request, token)
    uid = user["id"]
    role = user["role"]
    q = event_service.subscribe(uid, role)

    async def _generator():
        try:
            yield f"event: connected\ndata: {json.dumps({'user_id': uid, 'role': role})}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    evt = await asyncio.wait_for(q.get(), timeout=20.0)
                    yield f"event: domain_event\ndata: {json.dumps(evt)}\n\n"
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            event_service.unsubscribe(uid, role, q)

    return StreamingResponse(
        _generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )


@router.get("/api/events/recent")
async def list_recent_domain_events(
    limit: int = Query(default=25, ge=1, le=100),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_db()
    role = current_user["role"]
    uid = current_user["id"]
    query: Dict[str, Any] = {}
    if role != UserRole.ADMIN.value:
        query["$or"] = [
            {"target_user_ids": uid},
            {"target_roles": role},
            {"actor_id": uid},
        ]
    docs = await db["domain_events"].find(query).sort("created_at", -1).to_list(length=limit)
    return {"items": [{k: v for k, v in d.items() if k != "_id"} for d in docs], "total": len(docs)}


@router.get("/api/intelligence/passport/{lot_id}")
async def get_food_safety_passport(
    lot_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Feature 7.1: Immutable lot-level Food Safety Passport with tenant-aware access control."""
    db = get_db()
    lot = await db["inventory_lots"].find_one({"id": lot_id})
    if not lot:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory lot not found.")

    role = current_user["role"]
    if role == UserRole.BUSINESS.value and lot.get("business_id") != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to view another business's passport.")
    elif role == UserRole.ORGANIZATION.value:
        alloc = await db["allocations"].find_one({"inventory_id": lot_id, "organization_id": current_user["id"]})
        req = await db["surplus_requests"].find_one({"inventory_id": lot_id, "organization_id": current_user["id"]})
        if not alloc and not req and lot.get("status") not in {"listed", "analyzed", "matched", "partially_allocated"}:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to view this lot passport.")
    elif role == UserRole.DELIVERY_PARTNER.value:
        deliv = await db["deliveries"].find_one({"inventory_id": lot_id, "partner_id": current_user["id"]})
        if not deliv:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to a delivery for this lot.")
    elif role == UserRole.SPONSOR.value:
        camp = await db["funding_campaigns"].find_one({"inventory_id": lot_id})
        if not camp:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No sponsor campaign linked to this lot.")

    passport = await passport_service.build_passport(db, lot)
    return {"passport": passport}


@router.get("/api/intelligence/balancer")
async def get_surplus_demand_balancer(
    city: Optional[str] = Query(default=None, max_length=120),
    category: Optional[str] = Query(default=None, max_length=50),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Feature 7.2: Predictive Surplus-Demand Balancer across areas, categories, and driver capacity."""
    db = get_db()
    return await balancer_service.compute_balance(db, city_filter=city, category_filter=category)

