"""Production readiness, security, health/readiness, and seed-isolation tests."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Dict

import pytest
from httpx import AsyncClient

from app.config import Settings
from app.database import db_manager, get_db


async def _login(client: AsyncClient, email: str, password: str = "SurplusDemo2026!") -> Dict[str, str]:
    resp = await client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_production_settings_validation_rules() -> None:
    # Wildcard CORS must be rejected whenever credentials are enabled
    with pytest.raises(RuntimeError, match="CORS_ORIGINS"):
        Settings(
            APP_ENV="production",
            JWT_SECRET_KEY="a" * 40,
            CORS_ORIGINS="*",
        ).validate_production_security()

    # Insecure placeholder JWT in production must fail fast
    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
        Settings(
            APP_ENV="production",
            JWT_SECRET_KEY="dev-ephemeral-secret-change-in-production-surplusconnect-ai",
            CORS_ORIGINS="https://app.surplusconnect.example",
        ).validate_production_security()

    # REQUIRE_MONGODB_IN_PROD=true without MONGODB_URI must fail fast
    with pytest.raises(RuntimeError, match="MONGODB_URI"):
        Settings(
            APP_ENV="production",
            JWT_SECRET_KEY="x" * 48,
            CORS_ORIGINS="https://app.surplusconnect.example",
            REQUIRE_MONGODB_IN_PROD=True,
            MONGODB_URI="",
        ).validate_production_security()

    # Seed filter isolates demo records in production even if ENABLE_DEV_SEED=true
    prod_cfg = Settings(APP_ENV="production", ENABLE_DEV_SEED=True, JWT_SECRET_KEY="x" * 48)
    assert prod_cfg.is_dev_seed_enabled is False
    assert prod_cfg.prod_filter == {"is_demo_seed": {"$ne": True}}

    # Valid production config succeeds
    valid_cfg = Settings(
        APP_ENV="production",
        JWT_SECRET_KEY="y" * 48,
        CORS_ORIGINS="https://app.surplusconnect.example",
        REQUIRE_MONGODB_IN_PROD=True,
        MONGODB_URI="mongodb+srv://user:pass@cluster.example.mongodb.net/?retryWrites=true",
    )
    valid_cfg.validate_production_security()


@pytest.mark.asyncio
async def test_liveness_and_readiness_endpoints(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    live = await client.get("/health")
    assert live.status_code == 200
    assert live.json()["status"] == "ok"

    ready = await client.get("/ready")
    assert ready.status_code == 200
    assert ready.json()["status"] == "ready"
    assert ready.json()["database_ready"] is True

    # Simulate DB disconnection -> /ready returns 503 without leaking secrets
    orig_client = db_manager.client
    try:
        monkeypatch.setattr(db_manager, "client", None)
        not_ready = await client.get("/ready")
        assert not_ready.status_code == 503
        assert not_ready.json()["database_ready"] is False
    finally:
        monkeypatch.setattr(db_manager, "client", orig_client)


@pytest.mark.asyncio
async def test_logistics_partners_rbac_and_pii_redaction(client: AsyncClient) -> None:
    unauth = await client.get("/api/logistics/partners")
    assert unauth.status_code == 401

    sponsor_hdrs = await _login(client, "sponsor@impactfund.demo")
    sponsor_resp = await client.get("/api/logistics/partners", headers=sponsor_hdrs)
    assert sponsor_resp.status_code == 403

    business_hdrs = await _login(client, "donor@freshharvestmarket.demo")
    biz_resp = await client.get("/api/logistics/partners", headers=business_hdrs)
    assert biz_resp.status_code == 200
    biz_items = biz_resp.json()["items"]
    assert len(biz_items) >= 1
    for partner in biz_items:
        assert "paypal_payout_email" not in partner
        assert partner["full_name"] == partner["organization_name"]
        assert set(partner["location"].keys()) <= {"city"}

    admin_hdrs = await _login(client, "admin@surplusconnect.demo")
    admin_resp = await client.get("/api/logistics/partners", headers=admin_hdrs)
    assert admin_resp.status_code == 200
    admin_items = admin_resp.json()["items"]
    assert len(admin_items) >= 1
    assert "lat" in (admin_items[0].get("location") or {})


@pytest.mark.asyncio
async def test_allocations_scoped_for_sponsor_and_driver(client: AsyncClient) -> None:
    db = get_db()
    secret_alloc_id = f"alloc-private-{uuid.uuid4().hex[:8]}"
    now = datetime.now(timezone.utc)
    await db["allocations"].insert_one(
        {
            "id": secret_alloc_id,
            "inventory_id": "inv-unrelated",
            "inventory_title": "Private Unfunded Lot",
            "category": "bakery",
            "business_id": "biz-unrelated",
            "business_name": "Unrelated Bakery",
            "organization_id": "org-unrelated",
            "organization_name": "Unrelated Shelter",
            "allocated_kg": 10.0,
            "distance_km": 2.0,
            "status": "proposed",
            "is_demo_seed": False,
            "created_at": now,
            "updated_at": now,
        }
    )

    driver_hdrs = await _login(client, "driver@ecohaul.demo")
    driver_allocs = await client.get("/api/matching/allocations", headers=driver_hdrs)
    assert driver_allocs.status_code == 200
    driver_ids = {a["id"] for a in driver_allocs.json()["items"]}
    assert secret_alloc_id not in driver_ids

    sponsor_hdrs = await _login(client, "sponsor@impactfund.demo")
    sponsor_allocs = await client.get("/api/matching/allocations", headers=sponsor_hdrs)
    assert sponsor_allocs.status_code == 200
    sponsor_ids = {a["id"] for a in sponsor_allocs.json()["items"]}
    assert secret_alloc_id not in sponsor_ids

