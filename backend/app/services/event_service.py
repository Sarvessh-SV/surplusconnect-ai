"""Shared Intelligence Event System: idempotent domain events, SSE streaming, and cross-role cascades."""

from __future__ import annotations

import asyncio
import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set, Tuple

from app.database import db_manager, get_db
from app.services.notification_service import notification_service

logger = logging.getLogger(__name__)


class DomainEventService:
    """Publishes deduplicated cross-role domain events and pushes SSE updates to connected portals."""

    def __init__(self) -> None:
        # (user_id, role, queue)
        self._subscribers: Set[Tuple[str, str, asyncio.Queue[Dict[str, Any]]]] = set()

    def subscribe(self, user_id: str, role: str) -> asyncio.Queue[Dict[str, Any]]:
        q: asyncio.Queue[Dict[str, Any]] = asyncio.Queue(maxsize=100)
        self._subscribers.add((user_id, role, q))
        return q

    def unsubscribe(self, user_id: str, role: str, q: asyncio.Queue[Dict[str, Any]]) -> None:
        self._subscribers.discard((user_id, role, q))

    def _broadcast_sse(
        self,
        event: Dict[str, Any],
        target_user_ids: Optional[List[str]] = None,
        target_roles: Optional[List[str]] = None,
    ) -> None:
        u_set = set(target_user_ids or [])
        r_set = set(target_roles or []) | {"admin"}
        payload = {
            "id": event["id"],
            "event_type": event["event_type"],
            "entity_id": event.get("entity_id"),
            "summary": event.get("summary"),
            "payload": event.get("payload") or {},
            "created_at": event["created_at"].isoformat()
            if isinstance(event.get("created_at"), datetime)
            else str(event.get("created_at")),
        }
        for sub_uid, sub_role, q in list(self._subscribers):
            if sub_role in r_set or sub_uid in u_set or (not u_set and not target_roles):
                try:
                    if q.full():
                        q.get_nowait()
                    q.put_nowait(payload)
                except Exception:
                    pass

    async def publish(
        self,
        *,
        event_type: str,
        entity_id: str,
        summary: str,
        payload: Optional[Dict[str, Any]] = None,
        event_key: Optional[str] = None,
        actor_id: str = "system",
        actor_role: str = "system",
        target_user_ids: Optional[List[str]] = None,
        target_roles: Optional[List[str]] = None,
        db: Any = None,
        persist: bool = True,
    ) -> Dict[str, Any]:
        target_db = db if db is not None else get_db()
        key = event_key or f"{event_type}:{entity_id}:{uuid.uuid4().hex[:10]}"

        existing = await target_db["domain_events"].find_one({"event_key": key})
        if existing:
            return {"duplicate": True, "event": {k: v for k, v in existing.items() if k != "_id"}}

        now = datetime.now(timezone.utc)
        doc: Dict[str, Any] = {
            "id": f"evt-{uuid.uuid4().hex[:10]}",
            "event_key": key,
            "event_type": event_type,
            "entity_id": entity_id,
            "summary": summary[:300],
            "payload": payload or {},
            "actor_id": actor_id,
            "actor_role": actor_role,
            "target_user_ids": list(target_user_ids or []),
            "target_roles": list(target_roles or []),
            "created_at": now,
        }
        await target_db["domain_events"].insert_one(dict(doc))

        # Execute reliable idempotent cross-role side effects
        await self._handle_side_effects(target_db, doc)

        if persist:
            await db_manager.maybe_persist()

        self._broadcast_sse(doc, target_user_ids=target_user_ids, target_roles=target_roles)
        return {"duplicate": False, "event": doc}

    async def _handle_side_effects(self, db: Any, doc: Dict[str, Any]) -> None:
        etype = doc["event_type"]
        payload = doc.get("payload") or {}
        now = datetime.now(timezone.utc)

        if etype == "delivery.confirmed":
            # Auto-sync received inventory into organization_stock without double counting
            alloc_id = payload.get("allocation_id")
            org_id = payload.get("organization_id")
            lot_id = payload.get("inventory_id")
            delivery_id = doc.get("entity_id")
            received_kg = float(payload.get("received_kg") or payload.get("allocated_kg") or 0.0)
            if alloc_id and org_id and received_kg > 0:
                existing_stock = await db["organization_stock"].find_one({"allocation_id": alloc_id})
                if not existing_stock:
                    lot = await db["inventory_lots"].find_one({"id": lot_id}) if lot_id else None
                    stock_doc = {
                        "id": f"stk-{uuid.uuid4().hex[:10]}",
                        "organization_id": org_id,
                        "lot_id": lot_id,
                        "inventory_id": lot_id,
                        "allocation_id": alloc_id,
                        "delivery_id": delivery_id,
                        "title": payload.get("inventory_title") or (lot or {}).get("title", "Surplus Stock"),
                        "category": payload.get("category") or (lot or {}).get("category", "groceries"),
                        "storage_requirement": payload.get("storage_requirement")
                        or (lot or {}).get("storage_requirement", "ambient"),
                        "received_kg": round(received_kg, 2),
                        "distributed_kg": 0.0,
                        "remaining_kg": round(received_kg, 2),
                        "expires_at": payload.get("expires_at") or (lot or {}).get("expires_at") or now,
                        "status": "in_stock",
                        "distributions": [],
                        "created_at": now,
                        "updated_at": now,
                    }
                    await db["organization_stock"].insert_one(dict(stock_doc))

        elif etype == "safety.quarantined":
            lot_id = payload.get("lot_id") or doc.get("entity_id")
            reason = payload.get("reason") or "Safety incident quarantine triggered."
            if lot_id:
                await db["inventory_lots"].update_one(
                    {"id": lot_id, "status": {"$ne": "completed"}},
                    {"$set": {"status": "quarantined", "quarantine_reason": reason, "updated_at": now}},
                )
                await db["surplus_requests"].update_many(
                    {"inventory_id": lot_id, "status": "pending_business_review"},
                    {"$set": {"status": "rejected", "decision_notes": f"Quarantined: {reason}", "updated_at": now}},
                )
                await db["allocations"].update_many(
                    {"inventory_id": lot_id, "status": {"$in": ["proposed", "awaiting_safety_approval", "accepted"]}},
                    {"$set": {"status": "declined", "response_notes": f"Quarantined: {reason}", "updated_at": now}},
                )
                await db["funding_campaigns"].update_many(
                    {"inventory_id": lot_id, "status": "open"},
                    {"$set": {"status": "cancelled", "updated_at": now}},
                )
                await db["deliveries"].update_many(
                    {"inventory_id": lot_id, "status": {"$in": ["pending_funding", "ready_for_dispatch", "pickup_scheduled"]}},
                    {"$set": {"status": "quarantined", "updated_at": now}},
                )
                lot = await db["inventory_lots"].find_one({"id": lot_id})
                if lot and lot.get("business_id"):
                    await notification_service.create(
                        user_id=lot["business_id"],
                        notif_type="inventory_quarantined",
                        title="Inventory quarantined for safety review",
                        message=f"'{lot.get('title', lot_id)}' was quarantined: {reason}",
                        link_path="/dashboard/business/inventory",
                        entity_id=lot_id,
                        db=db,
                        persist=False,
                    )
                await notification_service.notify_role(
                    role="admin",
                    notif_type="safety_quarantine",
                    title="Food safety quarantine active",
                    message=f"Lot '{(lot or {}).get('title', lot_id)}' quarantined: {reason}",
                    link_path="/dashboard/admin",
                    entity_id=lot_id,
                    db=db,
                    persist=False,
                )


event_service = DomainEventService()

