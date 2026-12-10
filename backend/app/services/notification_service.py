"""Persistent in-app notification service stored in MongoDB."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.database import db_manager, get_db


class NotificationService:
    """Creates, queries, and updates user-scoped persistent notifications."""

    async def create(
        self,
        *,
        user_id: str,
        notif_type: str,
        title: str,
        message: str,
        link_path: Optional[str] = None,
        entity_id: Optional[str] = None,
        dedupe_key: Optional[str] = None,
        db: Any = None,
        persist: bool = True,
    ) -> Dict[str, Any]:
        target_db = db if db is not None else get_db()
        if dedupe_key:
            existing = await target_db["notifications"].find_one(
                {"user_id": user_id, "dedupe_key": dedupe_key}
            )
            if existing:
                return existing
        now = datetime.now(timezone.utc)
        doc = {
            "id": f"notif-{uuid.uuid4().hex[:10]}",
            "user_id": user_id,
            "type": notif_type,
            "title": title[:160],
            "message": message[:500],
            "link_path": link_path,
            "entity_id": entity_id,
            "dedupe_key": dedupe_key,
            "read": False,
            "created_at": now,
        }
        await target_db["notifications"].insert_one(dict(doc))
        if persist:
            await db_manager.maybe_persist()
        return doc

    async def notify_role(
        self,
        *,
        role: str,
        notif_type: str,
        title: str,
        message: str,
        link_path: Optional[str] = None,
        entity_id: Optional[str] = None,
        verified_only: bool = True,
        db: Any = None,
        persist: bool = True,
    ) -> int:
        target_db = db if db is not None else get_db()
        query: Dict[str, Any] = {"role": role}
        if verified_only:
            query["verified"] = True
        recipients = await target_db["users"].find(query).to_list(length=200)
        count = 0
        for u in recipients:
            await self.create(
                user_id=u["id"],
                notif_type=notif_type,
                title=title,
                message=message,
                link_path=link_path,
                entity_id=entity_id,
                db=target_db,
                persist=False,
            )
            count += 1
        if persist and count > 0:
            await db_manager.maybe_persist()
        return count


notification_service = NotificationService()

