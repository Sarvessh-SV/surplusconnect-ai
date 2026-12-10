"""Business Surplus Intelligence Router (Features 2.1 - 2.5)."""

from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status

from app.auth import require_roles
from app.database import db_manager, get_db
from app.models.schemas import SalesTelemetryRecordCreate, UserRole
from app.security import rate_limit
from app.services.business_intel_service import business_intel_service
from app.services.gemini_service import gemini_service

router = APIRouter(prefix="/api/business/intelligence", tags=["Business Surplus Intelligence"])


def _resolve_business_id(current_user: Dict[str, Any], business_id: Optional[str]) -> str:
    if current_user["role"] == UserRole.ADMIN.value and business_id:
        return business_id
    return current_user["id"]


@router.get("/predictions")
async def get_surplus_predictions(
    business_id: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    target_id = _resolve_business_id(current_user, business_id)
    return await business_intel_service.compute_predictions(db, target_id)


@router.post("/sales-records", status_code=status.HTTP_201_CREATED)
async def log_sales_telemetry(
    payload: SalesTelemetryRecordCreate,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    doc = await business_intel_service.record_sales_telemetry(
        db=db,
        business_id=current_user["id"],
        payload=payload.model_dump(),
    )
    await db_manager.maybe_persist()
    return {"record": {k: v for k, v in doc.items() if k != "_id"}}


@router.get("/recommendations")
async def get_all_lot_recommendations(
    business_id: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    target_id = _resolve_business_id(current_user, business_id)
    return await business_intel_service.recommend_all_lots(db, target_id)


@router.get("/recommendations/{lot_id}")
async def get_single_lot_recommendation(
    lot_id: str,
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    lot = await db["inventory_lots"].find_one({"id": lot_id})
    if not lot:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory lot not found.")
    if current_user["role"] == UserRole.BUSINESS.value and lot["business_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this inventory lot.")
    rec = await business_intel_service.recommend_lot_action(db, lot)
    return {"recommendation": rec}


@router.post(
    "/scan-image",
    dependencies=[Depends(rate_limit("vision_scan", max_requests=15, window_seconds=60))],
)
async def scan_surplus_camera_image(
    file: UploadFile = File(...),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    """Feature 2.3: Surplus Camera Scanner (real Gemini vision model when configured; never simulated)."""
    allowed_types = {"image/jpeg", "image/png", "image/webp", "image/jpg"}
    ctype = (file.content_type or "image/jpeg").lower()
    if ctype not in allowed_types:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported image format. Upload JPEG, PNG, or WebP.",
        )
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded image file is empty.")
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Image exceeds 5 MB limit.")

    return await gemini_service.analyze_surplus_image(
        image_bytes=raw,
        mime_type="image/jpeg" if ctype == "image/jpg" else ctype,
        filename=file.filename or "surplus.jpg",
    )


@router.get("/waste-analytics")
async def get_waste_pattern_analytics(
    start_date: Optional[str] = Query(default=None, max_length=32),
    end_date: Optional[str] = Query(default=None, max_length=32),
    business_id: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    target_id = _resolve_business_id(current_user, business_id)
    return await business_intel_service.compute_waste_analytics(db, target_id, start_date=start_date, end_date=end_date)


@router.get("/recovery-planner")
async def get_automated_recovery_planner(
    business_id: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(require_roles(UserRole.BUSINESS, UserRole.ADMIN)),
) -> Dict[str, Any]:
    db = get_db()
    target_id = _resolve_business_id(current_user, business_id)
    return await business_intel_service.compute_recovery_plan(db, target_id)

