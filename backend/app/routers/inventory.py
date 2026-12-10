"""Business surplus inventory listing, validation, and AI Surplus Detection endpoints."""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse

from app.auth import get_current_user, require_roles
from app.config import BACKEND_DIR, get_settings
from app.database import db_manager, get_db
from app.ml.surplus_detector import surplus_detector
from app.models.schemas import InventoryCreateRequest, InventoryUpdateRequest, UserRole
from app.security import rate_limit, sanitize_text
from app.services.automation_service import automation_service
from app.services.event_service import event_service
from app.services.gemini_service import gemini_service
from app.services.langgraph_agent import run_autonomous_coordination
from app.services.notification_service import notification_service

router = APIRouter(prefix="/api/inventory", tags=["Surplus Inventory"])

UPLOAD_DIR = BACKEND_DIR / "uploads" / "inventory"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
_ALLOWED_IMAGE_TYPES = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}


@router.post(
    "/upload-images",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("inventory_image_upload", max_requests=25, window_seconds=60))],
)
async def upload_inventory_images(
    files: List[UploadFile] = File(...),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    """Securely stores 1-6 surplus product photographs (JPG, PNG, WebP) under backend/uploads/inventory."""
    if not files:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="At least one image file is required.")
    if len(files) > 6:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Maximum 6 images can be uploaded per batch.")

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    saved_items: List[Dict[str, Any]] = []
    total_bytes = 0

    for f in files:
        ctype = (f.content_type or "").lower()
        ext = _ALLOWED_IMAGE_TYPES.get(ctype)
        if not ext:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail=f"Unsupported file type '{ctype or 'unknown'}'. Upload JPG, JPEG, PNG, or WebP.",
            )
        raw = await f.read()
        if not raw:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="One of the uploaded files is empty.")
        if len(raw) > 5 * 1024 * 1024:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"Image '{f.filename or 'file'}' exceeds the 5 MB per-file limit.",
            )
        total_bytes += len(raw)
        if total_bytes > 18 * 1024 * 1024:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Combined image upload exceeds 18 MB limit.",
            )

        safe_name = f"inv-{uuid.uuid4().hex[:16]}.{ext}"
        dest = UPLOAD_DIR / safe_name
        dest.write_bytes(raw)
        saved_items.append(
            {
                "filename": safe_name,
                "url": f"/api/inventory/images/{safe_name}",
                "content_type": "image/jpeg" if ctype == "image/jpg" else ctype,
                "size_bytes": len(raw),
            }
        )

    return {"items": saved_items, "total": len(saved_items)}


@router.get("/images/{filename}")
async def serve_inventory_image(filename: str):
    """Serves uploaded inventory images safely without allowing directory traversal."""
    if not re.fullmatch(r"inv-[a-f0-9]{16}\.(jpg|png|webp)", filename):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found.")
    target = (UPLOAD_DIR / filename).resolve()
    if target.parent != UPLOAD_DIR.resolve() or not target.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found.")
    media = "image/jpeg" if filename.endswith(".jpg") else ("image/png" if filename.endswith(".png") else "image/webp")
    return FileResponse(target, media_type=media, headers={"Cache-Control": "public, max-age=86400"})


async def _attach_remaining_kg(db: Any, lots: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    if not lots:
        return []
    lot_ids = [l["id"] for l in lots]
    active_allocs = await db["allocations"].find(
        {
            "inventory_id": {"$in": lot_ids},
            "status": {"$in": ["proposed", "accepted", "awaiting_safety_approval", "confirmed", "in_delivery", "delivered"]},
        }
    ).to_list(length=2000)
    used_by_lot: Dict[str, float] = {}
    for a in active_allocs:
        iid = a.get("inventory_id")
        if iid:
            used_by_lot[iid] = used_by_lot.get(iid, 0.0) + float(a.get("allocated_kg", 0.0))

    out: List[Dict[str, Any]] = []
    for lot in lots:
        cleaned = {k: v for k, v in lot.items() if k != "_id"}
        qty = float(cleaned.get("quantity_kg", 0.0))
        cleaned["allocated_total_kg"] = round(used_by_lot.get(cleaned["id"], 0.0), 2)
        cleaned["remaining_kg"] = round(max(0.0, qty - cleaned["allocated_total_kg"]), 2)
        out.append(cleaned)
    return out


@router.get("")
async def list_inventory(
    mine_only: bool = False,
    available_only: bool = False,
    category: Optional[str] = Query(default=None, max_length=50),
    storage_requirement: Optional[str] = Query(default=None, max_length=40),
    city: Optional[str] = Query(default=None, max_length=120),
    min_kg: Optional[float] = Query(default=None, ge=0.0),
    max_expiry_hours: Optional[float] = Query(default=None, ge=1.0),
    search: Optional[str] = Query(default=None, max_length=120),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_db()
    settings = get_settings()
    await automation_service.sweep_expiry_and_alerts(db)

    query: Dict[str, Any] = dict(settings.prod_filter)
    role = current_user["role"]

    if role == UserRole.BUSINESS.value:
        query["business_id"] = current_user["id"]
    elif role == UserRole.ORGANIZATION.value:
        if available_only:
            query["status"] = {"$in": ["listed", "analyzed", "matched", "partially_allocated"]}
        else:
            org_allocs = await db["allocations"].find({"organization_id": current_user["id"]}).to_list(length=500)
            org_lot_ids = [a["inventory_id"] for a in org_allocs if a.get("inventory_id")]
            query["$or"] = [
                {"status": {"$in": ["listed", "analyzed", "matched", "partially_allocated", "awaiting_approval"]}},
                {"id": {"$in": org_lot_ids}},
            ]
    elif role == UserRole.DELIVERY_PARTNER.value:
        if not current_user.get("verified", False):
            return {"items": [], "total": 0}
        delivs = await db["deliveries"].find(
            {"$or": [{"partner_id": current_user["id"]}, {"partner_id": None, "status": "ready_for_dispatch"}]}
        ).to_list(length=300)
        lot_ids = [d["inventory_id"] for d in delivs if d.get("inventory_id")]
        if not lot_ids:
            return {"items": [], "total": 0}
        query["id"] = {"$in": lot_ids}
    elif role == UserRole.SPONSOR.value:
        camps = await db["funding_campaigns"].find({"status": {"$in": ["open", "funded"]}}).to_list(length=300)
        lot_ids = [c["inventory_id"] for c in camps if c.get("inventory_id")]
        if not lot_ids:
            return {"items": [], "total": 0}
        query["id"] = {"$in": lot_ids}
    elif mine_only:
        query["business_id"] = current_user["id"]

    if category and category != "all":
        query["category"] = category
    if storage_requirement and storage_requirement != "all":
        query["storage_requirement"] = storage_requirement

    lots = await db["inventory_lots"].find(query).sort("created_at", -1).to_list(length=250)
    enriched = await _attach_remaining_kg(db, lots)

    now = datetime.now(timezone.utc)
    q_text = (search or "").strip().lower()
    city_text = (city or "").strip().lower()
    filtered: List[Dict[str, Any]] = []
    for item in enriched:
        if available_only and item["remaining_kg"] <= 0.1:
            continue
        if q_text and q_text not in str(item.get("title", "")).lower() and q_text not in str(item.get("business_name", "")).lower() and q_text not in str(item.get("category", "")).lower():
            continue
        if city_text and city_text not in str((item.get("pickup_location") or {}).get("city", "")).lower():
            continue
        if min_kg is not None and item["remaining_kg"] < min_kg:
            continue
        if max_expiry_hours is not None and item.get("expires_at"):
            exp = item["expires_at"]
            if isinstance(exp, str):
                exp = datetime.fromisoformat(exp.replace("Z", "+00:00"))
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            hrs_left = (exp - now).total_seconds() / 3600.0
            if hrs_left > max_expiry_hours or hrs_left <= 0:
                continue
        filtered.append(item)

    return {"items": filtered, "total": len(filtered)}


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_inventory_lot(
    payload: InventoryCreateRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    now = datetime.now(timezone.utc)
    lot_id = f"lot-{uuid.uuid4().hex[:10]}"

    lot_doc: Dict[str, Any] = {
        "id": lot_id,
        "business_id": current_user["id"],
        "business_name": current_user["organization_name"],
        "pickup_location": current_user["location"],
        "title": sanitize_text(payload.title, 160) or payload.title,
        "description": sanitize_text(payload.description, 800) or payload.description,
        "category": payload.category.value,
        "quantity_kg": round(payload.quantity_kg, 2),
        "servings_estimate": payload.servings_estimate or int(payload.quantity_kg * 3),
        "unit_label": payload.unit_label,
        "storage_requirement": payload.storage_requirement.value,
        "prepared_at": payload.prepared_at,
        "expires_at": payload.expires_at,
        "pickup_window_start": payload.pickup_window_start or now,
        "pickup_window_end": payload.pickup_window_end or payload.expires_at,
        "packaging_type": sanitize_text(payload.packaging_type, 120) or payload.packaging_type,
        "allergens": payload.allergens,
        "handling_notes": sanitize_text(payload.handling_notes, 400),
        "estimated_retail_value_usd": payload.estimated_retail_value_usd,
        "historical_daily_turnover_kg": payload.historical_daily_turnover_kg,
        "image_urls": [u for u in payload.image_urls if isinstance(u, str) and u.startswith("/api/inventory/images/")][:8],
        "ai_image_insights": payload.ai_image_insights,
        "status": "listed",
        "fallback_activated": False,
        "expanded_radius_km": 10.0,
        "is_demo_seed": False,
        "created_at": now,
        "updated_at": now,
    }

    # Immediate AI Surplus Detection & strict food-safety validation
    ml_analysis = surplus_detector.validate_and_analyze(lot_doc)
    if not ml_analysis["is_eligible"]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": "Inventory failed food-safety and storage validation.",
                "safety_status": ml_analysis["safety_status"],
                "quality_risk_flags": ml_analysis["quality_risk_flags"],
                "storage_validation_notes": ml_analysis["storage_validation_notes"],
            },
        )

    await db["inventory_lots"].insert_one(dict(lot_doc))
    await db["audit_logs"].insert_one(
        {
            "id": f"audit-{uuid.uuid4().hex[:10]}",
            "actor_id": current_user["id"],
            "actor_role": current_user["role"],
            "action": "inventory_listed",
            "target_id": lot_id,
            "details": f"Listed {payload.quantity_kg} kg '{payload.title}' ({payload.storage_requirement.value}).",
            "created_at": now,
        }
    )

    coordination_result = None
    if payload.auto_coordinate:
        coordination_result = await run_autonomous_coordination(
            db=db,
            lot=lot_doc,
            donor=current_user,
            triggered_by=current_user["id"],
        )
    else:
        gemini_brief = await gemini_service.explain_surplus_lot(lot_doc, ml_analysis)
        analysis = {**ml_analysis, **gemini_brief}
        await db["inventory_lots"].update_one(
            {"id": lot_id},
            {"$set": {"analysis": analysis, "status": "analyzed", "updated_at": datetime.now(timezone.utc)}},
        )

    await db_manager.maybe_persist()
    saved_lot = await db["inventory_lots"].find_one({"id": lot_id})
    await event_service.publish(
        event_type="inventory.created",
        entity_id=lot_id,
        summary=f"{current_user['organization_name']} listed {payload.quantity_kg} kg '{payload.title}'.",
        payload={"inventory_id": lot_id, "category": payload.category.value, "quantity_kg": payload.quantity_kg},
        event_key=f"inv_created:{lot_id}",
        actor_id=current_user["id"],
        actor_role=current_user["role"],
        target_roles=["organization", "admin"],
        db=db,
        persist=True,
    )
    return {
        "lot": {k: v for k, v in (saved_lot or lot_doc).items() if k != "_id"},
        "coordination": coordination_result,
    }


@router.post("/{lot_id}/analyze")
async def analyze_inventory_lot(
    lot_id: str,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    lot = await db["inventory_lots"].find_one({"id": lot_id})
    if not lot:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory lot not found.")
    if current_user["role"] == UserRole.BUSINESS.value and lot["business_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot analyze another business's lot.")

    ml_analysis = surplus_detector.validate_and_analyze(lot)
    gemini_brief = await gemini_service.explain_surplus_lot(lot, ml_analysis)
    analysis = {**ml_analysis, **gemini_brief}
    new_status = lot["status"]
    if not analysis["is_eligible"]:
        new_status = "expired" if analysis["safety_status"] == "blocked_expired" else "blocked_unsafe"
    elif new_status == "listed":
        new_status = "analyzed"

    await db["inventory_lots"].update_one(
        {"id": lot_id},
        {"$set": {"analysis": analysis, "status": new_status, "updated_at": datetime.now(timezone.utc)}},
    )
    await db_manager.maybe_persist()
    return {"inventory_id": lot_id, "status": new_status, "analysis": analysis}


@router.get("/{lot_id}")
async def get_inventory_detail(
    lot_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_db()
    lot = await db["inventory_lots"].find_one({"id": lot_id})
    if not lot:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory lot not found.")

    role = current_user["role"]
    if role == UserRole.BUSINESS.value and lot["business_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to view another business's lot.")
    if role == UserRole.DELIVERY_PARTNER.value:
        deliv = await db["deliveries"].find_one({"inventory_id": lot_id, "partner_id": current_user["id"]})
        if not deliv or not current_user.get("verified", False):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to view this inventory lot.")
    if role == UserRole.SPONSOR.value:
        camp = await db["funding_campaigns"].find_one({"inventory_id": lot_id})
        if not camp:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to view this inventory lot.")

    alloc_query: Dict[str, Any] = {"inventory_id": lot_id}
    if role == UserRole.ORGANIZATION.value:
        alloc_query["organization_id"] = current_user["id"]
    allocations = await db["allocations"].find(alloc_query).to_list(length=100)
    runs = (
        await db["agent_runs"].find({"inventory_id": lot_id}).sort("created_at", -1).to_list(length=20)
        if role in {UserRole.ADMIN.value, UserRole.BUSINESS.value}
        else []
    )
    enriched = await _attach_remaining_kg(db, [lot])
    return {
        "lot": enriched[0],
        "allocations": [{k: v for k, v in a.items() if k != "_id"} for a in allocations],
        "agent_runs": [{k: v for k, v in r.items() if k != "_id"} for r in runs],
    }


@router.patch("/{lot_id}")
async def update_inventory_lot(
    lot_id: str,
    payload: InventoryUpdateRequest,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    lot = await db["inventory_lots"].find_one({"id": lot_id})
    if not lot:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory lot not found.")
    if current_user["role"] == UserRole.BUSINESS.value and lot["business_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot edit another business's inventory.")

    updates: Dict[str, Any] = {}
    if payload.title is not None:
        updates["title"] = payload.title
    if payload.description is not None:
        updates["description"] = payload.description
    if payload.category is not None:
        updates["category"] = payload.category.value
    if payload.quantity_kg is not None:
        enriched_check = await _attach_remaining_kg(db, [lot])
        allocated_already = float((enriched_check[0] or {}).get("allocated_total_kg", 0.0))
        if float(payload.quantity_kg) + 0.01 < allocated_already:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Cannot reduce quantity to {payload.quantity_kg} kg; {allocated_already} kg is already allocated.",
            )
        updates["quantity_kg"] = round(payload.quantity_kg, 2)
        updates["servings_estimate"] = int(payload.quantity_kg * 3)
    if payload.storage_requirement is not None:
        updates["storage_requirement"] = payload.storage_requirement.value
    if payload.expires_at is not None:
        updates["expires_at"] = payload.expires_at
    if payload.packaging_type is not None:
        updates["packaging_type"] = payload.packaging_type
    if payload.allergens is not None:
        updates["allergens"] = payload.allergens
    if payload.handling_notes is not None:
        updates["handling_notes"] = payload.handling_notes
    if payload.estimated_retail_value_usd is not None:
        updates["estimated_retail_value_usd"] = payload.estimated_retail_value_usd
    if payload.image_urls is not None:
        updates["image_urls"] = [u for u in payload.image_urls if isinstance(u, str) and u.startswith("/api/inventory/images/")][:8]
    if payload.ai_image_insights is not None:
        updates["ai_image_insights"] = payload.ai_image_insights

    merged_lot = {**lot, **updates}
    ml_analysis = surplus_detector.validate_and_analyze(merged_lot)
    if not ml_analysis["is_eligible"]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": "Updated inventory fails food-safety and storage validation.",
                "safety_status": ml_analysis["safety_status"],
                "quality_risk_flags": ml_analysis["quality_risk_flags"],
            },
        )

    now = datetime.now(timezone.utc)
    updates["analysis"] = {**(lot.get("analysis") or {}), **ml_analysis}
    updates["updated_at"] = now
    await db["inventory_lots"].update_one({"id": lot_id}, {"$set": updates})
    await db["audit_logs"].insert_one(
        {
            "id": f"audit-{uuid.uuid4().hex[:10]}",
            "actor_id": current_user["id"],
            "actor_role": current_user["role"],
            "action": "inventory_updated",
            "target_id": lot_id,
            "details": f"Updated surplus lot '{merged_lot['title']}'.",
            "created_at": now,
        }
    )
    await db_manager.maybe_persist()
    saved = await db["inventory_lots"].find_one({"id": lot_id})
    return {"lot": {k: v for k, v in (saved or merged_lot).items() if k != "_id"}}


@router.delete("/{lot_id}")
async def delete_inventory_lot(
    lot_id: str,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    lot = await db["inventory_lots"].find_one({"id": lot_id})
    if not lot:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory lot not found.")
    if current_user["role"] == UserRole.BUSINESS.value and lot["business_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot delete another business's inventory.")

    active_delivery = await db["deliveries"].find_one(
        {"inventory_id": lot_id, "status": {"$in": ["collected", "in_transit", "delivered"]}}
    )
    if active_delivery:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete inventory that has already been collected or delivered.",
        )
    funded_campaign = await db["funding_campaigns"].find_one({"inventory_id": lot_id, "status": "funded"})
    if funded_campaign:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete inventory with a funded sponsor campaign. Quarantine or resolve funding first.",
        )

    now = datetime.now(timezone.utc)
    async with db_manager.get_lot_lock(lot_id):
        await db["inventory_lots"].delete_one({"id": lot_id})
        await db["surplus_requests"].delete_many({"inventory_id": lot_id})
        await db["allocations"].delete_many({"inventory_id": lot_id})
        await db["funding_campaigns"].delete_many({"inventory_id": lot_id, "status": "open"})
        await db["deliveries"].delete_many({"inventory_id": lot_id, "status": {"$in": ["pending_funding", "ready_for_dispatch", "pickup_scheduled"]}})
        await db["approval_requests"].delete_many({"inventory_id": lot_id, "status": "pending"})
        await db["audit_logs"].insert_one(
            {
                "id": f"audit-{uuid.uuid4().hex[:10]}",
                "actor_id": current_user["id"],
                "actor_role": current_user["role"],
                "action": "inventory_deleted",
                "target_id": lot_id,
                "details": f"Removed surplus lot '{lot.get('title', lot_id)}'.",
                "created_at": now,
            }
        )
        await db_manager.maybe_persist()
    return {"deleted": True, "id": lot_id}

