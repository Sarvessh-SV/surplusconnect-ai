"""Persistent user-scoped notification endpoints."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth import get_current_user
from app.database import db_manager, get_db

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


@router.get("")
async def list_notifications(
    unread_only: bool = False,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_db()
    query: Dict[str, Any] = {"user_id": current_user["id"]}
    if unread_only:
        query["read"] = False

    docs = await db["notifications"].find(query).sort("created_at", -1).to_list(length=50)
    unread_count = await db["notifications"].count_documents({"user_id": current_user["id"], "read": False})
    cleaned = [{k: v for k, v in d.items() if k != "_id"} for d in docs]
    return {"items": cleaned, "unread_count": unread_count, "total": len(cleaned)}


@router.post("/{notification_id}/read")
async def mark_notification_read(
    notification_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_db()
    notif = await db["notifications"].find_one({"id": notification_id})
    if not notif or notif.get("user_id") != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")

    now = datetime.now(timezone.utc)
    await db["notifications"].update_one(
        {"id": notification_id},
        {"$set": {"read": True, "read_at": now}},
    )
    await db_manager.maybe_persist()
    return {"id": notification_id, "read": True}


@router.post("/read-all")
async def mark_all_notifications_read(
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_db()
    now = datetime.now(timezone.utc)
    res = await db["notifications"].update_many(
        {"user_id": current_user["id"], "read": False},
        {"$set": {"read": True, "read_at": now}},
    )
    await db_manager.maybe_persist()
    return {"updated_count": res.modified_count}

