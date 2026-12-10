"""Background automation: perishable lot expiry enforcement and urgent expiry alerts."""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict

from app.database import db_manager, get_db
from app.services.notification_service import notification_service

logger = logging.getLogger(__name__)


def _parse_utc(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except Exception:
        return None


class AutomationService:
    """Monitors perishable lot expiry and keeps allocation/campaign state consistent."""

    def __init__(self) -> None:
        self._task: asyncio.Task[None] | None = None
        self.last_sweep_at: datetime | None = None
        self.last_expired_count: int = 0

    async def sweep_expiry_and_alerts(self, db: Any = None) -> Dict[str, Any]:
        target_db = db if db is not None else get_db()
        now = datetime.now(timezone.utc)
        urgent_cutoff = now + timedelta(hours=6)

        active_lots = await target_db["inventory_lots"].find(
            {"status": {"$nin": ["completed", "expired", "blocked_unsafe"]}}
        ).to_list(length=1000)

        expired_count = 0
        urgent_alerts_sent = 0
        dirty = False

        for lot in active_lots:
            exp = _parse_utc(lot.get("expires_at"))
            if not exp:
                continue

            if exp <= now:
                async with db_manager.get_lot_lock(lot["id"]):
                    await target_db["inventory_lots"].update_one(
                        {"id": lot["id"]},
                        {"$set": {"status": "expired", "updated_at": now}},
                    )
                    await target_db["surplus_requests"].update_many(
                        {"inventory_id": lot["id"], "status": "pending_business_review"},
                        {
                            "$set": {
                                "status": "expired",
                                "decision_notes": "Surplus lot passed expiry window before review.",
                                "updated_at": now,
                            }
                        },
                    )
                    await target_db["allocations"].update_many(
                        {"inventory_id": lot["id"], "status": {"$in": ["proposed", "awaiting_safety_approval"]}},
                        {"$set": {"status": "declined", "response_notes": "Automatically closed on expiry.", "updated_at": now}},
                    )
                    await target_db["funding_campaigns"].update_many(
                        {"inventory_id": lot["id"], "status": "open"},
                        {"$set": {"status": "cancelled", "updated_at": now}},
                    )
                    await target_db["deliveries"].update_many(
                        {"inventory_id": lot["id"], "status": {"$in": ["pending_funding", "ready_for_dispatch"]}},
                        {"$set": {"status": "cancelled", "updated_at": now}},
                    )
                    await target_db["approval_requests"].update_many(
                        {"inventory_id": lot["id"], "status": "pending"},
                        {"$set": {"status": "rejected", "reviewer_notes": "Closed automatically: lot expired.", "resolved_at": now}},
                    )
                    await target_db["audit_logs"].insert_one(
                        {
                            "id": f"audit-{uuid.uuid4().hex[:10]}",
                            "actor_id": "system-automation",
                            "actor_role": "system",
                            "action": "inventory_expired",
                            "target_id": lot["id"],
                            "details": f"Marked '{lot.get('title', lot['id'])}' as expired and closed pending matches.",
                            "created_at": now,
                        }
                    )
                    if lot.get("business_id"):
                        await notification_service.create(
                            user_id=lot["business_id"],
                            notif_type="inventory_expired",
                            title="Surplus lot expired",
                            message=f"'{lot.get('title', 'Surplus lot')}' passed its shelf-life window and was closed automatically.",
                            link_path="/dashboard/business/inventory",
                            entity_id=lot["id"],
                            db=target_db,
                            persist=False,
                        )
                expired_count += 1
                dirty = True
            elif exp <= urgent_cutoff and not lot.get("urgent_expiry_notified"):
                hrs_left = max(0.5, round((exp - now).total_seconds() / 3600.0, 1))
                await target_db["inventory_lots"].update_one(
                    {"id": lot["id"]},
                    {"$set": {"urgent_expiry_notified": True, "updated_at": now}},
                )
                if lot.get("business_id"):
                    await notification_service.create(
                        user_id=lot["business_id"],
                        notif_type="urgent_expiry",
                        title="Urgent expiry alert (< 6 hours left)",
                        message=f"'{lot.get('title', 'Surplus lot')}' expires in ~{hrs_left}h. Prioritize dispatch or matching.",
                        link_path="/dashboard/business/inventory",
                        entity_id=lot["id"],
                        db=target_db,
                        persist=False,
                    )
                urgent_alerts_sent += 1
                dirty = True

        self.last_sweep_at = now
        self.last_expired_count = expired_count
        if dirty:
            await db_manager.maybe_persist()
        return {"expired_count": expired_count, "urgent_alerts_sent": urgent_alerts_sent}

    async def _background_loop(self) -> None:
        while True:
            try:
                await asyncio.sleep(60)
                await self.sweep_expiry_and_alerts()
            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.warning("Background expiry sweep warning: %s", exc)

    def start_background_loop(self) -> None:
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._background_loop())

    async def stop_background_loop(self) -> None:
        if self._task is not None and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None


automation_service = AutomationService()

