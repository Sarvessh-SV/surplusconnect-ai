"""SurplusConnect AI FastAPI entrypoint."""

from __future__ import annotations

import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any, Dict

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.auth import hash_password
from app.config import get_settings
from app.database import db_manager, get_db
from app.ml.demand_forecaster import demand_forecaster
from app.routers import (
    admin,
    admin_intel,
    agent,
    analytics,
    auth,
    business_intel,
    demand,
    funding,
    intelligence,
    inventory,
    logistics,
    logistics_intel,
    matching,
    notifications,
    organization_intel,
    requests as surplus_requests,
    sponsor_intel,
)
from app.services.automation_service import automation_service
from app.services.seed_service import seed_demo_data


async def _ensure_bootstrap_admin() -> None:
    """Optionally creates an initial administrator account from secure env vars when none exists."""
    settings = get_settings()
    if not (settings.BOOTSTRAP_ADMIN_EMAIL.strip() and settings.BOOTSTRAP_ADMIN_PASSWORD.strip()):
        return
    db = get_db()
    existing_admin = await db["users"].find_one({"role": "admin", "is_demo_seed": {"$ne": True}})
    if existing_admin:
        return
    email_norm = settings.BOOTSTRAP_ADMIN_EMAIL.strip().lower()
    if await db["users"].find_one({"email": email_norm}):
        return
    now = datetime.now(timezone.utc)
    admin_id = f"user-adm-{uuid.uuid4().hex[:8]}"
    await db["users"].insert_one(
        {
            "id": admin_id,
            "email": email_norm,
            "password_hash": hash_password(settings.BOOTSTRAP_ADMIN_PASSWORD),
            "full_name": settings.BOOTSTRAP_ADMIN_NAME,
            "role": "admin",
            "organization_name": settings.BOOTSTRAP_ADMIN_ORG,
            "verified": True,
            "location": {
                "lat": 0.0,
                "lng": 0.0,
                "address": "Platform Operations",
                "city": settings.BOOTSTRAP_ADMIN_CITY,
            },
            "storage_capabilities": ["ambient", "dry_bulk", "refrigerated", "frozen"],
            "is_demo_seed": False,
            "created_at": now,
        }
    )
    await db_manager.maybe_persist()


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    settings.validate_production_security()
    await db_manager.connect()
    db = get_db()
    if settings.is_dev_seed_enabled:
        await seed_demo_data(db)
    else:
        history = await db["demand_history"].find({}).to_list(length=500)
        if history:
            demand_forecaster.retrain_with_history(history)
    await _ensure_bootstrap_admin()
    await automation_service.sweep_expiry_and_alerts(db)
    automation_service.start_background_loop()
    yield
    await automation_service.stop_background_loop()
    await db_manager.disconnect()


def create_app() -> FastAPI:
    settings = get_settings()
    show_docs = settings.APP_ENV.lower() != "production" or settings.EXPOSE_API_DOCS
    app = FastAPI(
        title="SurplusConnect AI API",
        version="1.0.0",
        description="AI-powered surplus inventory redistribution platform with Gemini, LangGraph, Scikit-learn, OpenStreetMap/OSRM Routing, MongoDB, and PayPal Sandbox.",
        docs_url="/docs" if show_docs else None,
        redoc_url="/redoc" if show_docs else None,
        openapi_url="/openapi.json" if show_docs else None,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response

    @app.exception_handler(Exception)
    async def safe_unhandled_exception_handler(request: Request, exc: Exception):
        return JSONResponse(
            status_code=500,
            content={"detail": "An unexpected internal error occurred. Please try again."},
        )

    app.include_router(auth.router)
    app.include_router(inventory.router)
    app.include_router(surplus_requests.router)
    app.include_router(matching.router)
    app.include_router(demand.router)
    app.include_router(logistics.router)
    app.include_router(funding.router)
    app.include_router(agent.router)
    app.include_router(admin.router)
    app.include_router(analytics.router)
    app.include_router(notifications.router)
    app.include_router(intelligence.router)
    app.include_router(business_intel.router)
    app.include_router(organization_intel.router)
    app.include_router(logistics_intel.router)
    app.include_router(sponsor_intel.router)
    app.include_router(admin_intel.router)

    @app.get("/health")
    async def liveness() -> Dict[str, Any]:
        return {
            "status": "ok",
            "service": settings.APP_NAME,
            "environment": settings.APP_ENV,
        }

    @app.get("/ready")
    async def readiness():
        db_ok = False
        if db_manager.client is not None and db_manager.db is not None:
            try:
                if db_manager.db_mode == "mongodb_atlas":
                    await db_manager.client.admin.command("ping")
                else:
                    await db_manager.db.list_collection_names()
                db_ok = True
            except Exception:
                db_ok = False

        payload = {
            "status": "ready" if db_ok else "unavailable",
            "database_ready": db_ok,
            "database_mode": db_manager.db_mode,
            "indexes_ready": db_manager.indexes_ready,
        }
        return JSONResponse(status_code=200 if db_ok else 503, content=payload)

    @app.get("/api/health")
    async def health() -> Dict[str, Any]:
        safe_db_error = (
            "Connection check failed"
            if (settings.APP_ENV.lower() == "production" and db_manager.last_error)
            else db_manager.last_error
        )
        return {
            "status": "ok",
            "service": settings.APP_NAME,
            "environment": settings.APP_ENV,
            "database_mode": db_manager.db_mode,
            "database_indexes_ready": db_manager.indexes_ready,
            "database_error": safe_db_error,
            "automation_last_sweep": automation_service.last_sweep_at.isoformat() if automation_service.last_sweep_at else None,
            "integrations": {
                "mongodb_atlas": settings.has_mongodb_atlas,
                "gemini_api": settings.has_gemini,
                "gemini_model": settings.GEMINI_MODEL,
                "google_maps": settings.has_google_maps,
                "paypal_sandbox": settings.has_paypal,
                "paypal_webhook_configured": bool(settings.PAYPAL_WEBHOOK_ID.strip()),
            },
        }

    return app


app = create_app()

