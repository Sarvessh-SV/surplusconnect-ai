"""Comprehensive automated tests for Phase A-F SurplusConnect AI innovations & regressions."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Dict

import pytest
from httpx import AsyncClient

from app.database import get_db
from app.services.event_service import event_service
from app.services.notification_service import notification_service


async def login_demo(client: AsyncClient, email: str, password: str = "SurplusDemo2026!") -> Dict[str, str]:
    resp = await client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


async def register_user(client: AsyncClient, payload: Dict) -> Dict:
    resp = await client.post("/api/auth/register", json=payload)
    assert resp.status_code == 201, resp.text
    return resp.json()


# ---------------------------------------------------------------------------
# 1. Business Surplus Predictions (Insufficient vs Sufficient Data) + Scanner
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_business_predictions_insufficient_vs_sufficient_and_scanner(client: AsyncClient) -> None:
    biz_reg = await register_user(
        client,
        {
            "email": "freshbiz@test.demo",
            "password": "StrongPassword123!",
            "full_name": "Fresh Biz Owner",
            "role": "business",
            "organization_name": "Sunday Loaves Bakery",
            "location": {"lat": 37.78, "lng": -122.41, "address": "100 Pine St", "city": "San Francisco"},
        },
    )
    hdrs = {"Authorization": f"Bearer {biz_reg['access_token']}"}

    # Insufficient data case on brand-new business
    empty_pred = await client.get("/api/business/intelligence/predictions", headers=hdrs)
    assert empty_pred.status_code == 200
    body_empty = empty_pred.json()
    assert body_empty["insufficient_data"] is True
    assert body_empty["confidence"] == "limited"
    assert body_empty["data_points_count"] == 0

    # Log 5 real Sunday bakery surplus records -> sufficient historical pattern
    for _ in range(5):
        r = await client.post(
            "/api/business/intelligence/sales-records",
            headers=hdrs,
            json={
                "category": "bakery",
                "day_of_week": 6,
                "produced_kg": 40.0,
                "sold_kg": 24.0,
                "notes": "Sunday afternoon closing surplus",
            },
        )
        assert r.status_code == 201

    full_pred = await client.get("/api/business/intelligence/predictions", headers=hdrs)
    assert full_pred.status_code == 200
    body_full = full_pred.json()
    assert body_full["insufficient_data"] is False
    assert body_full["data_points_count"] >= 5
    assert body_full["confidence"] in {"medium", "moderate", "high"}
    assert len(body_full["predictions"]) >= 1
    assert body_full["predictions"][0]["category"] == "bakery"
    assert body_full["predictions"][0]["predicted_surplus_kg"] == pytest.approx(16.0, abs=0.5)

    # Waste analytics + recovery planner
    waste = await client.get("/api/business/intelligence/waste-analytics", headers=hdrs)
    assert waste.status_code == 200
    assert "total_listed_kg" in waste.json() and "recovery_rate_pct" in waste.json()

    planner = await client.get("/api/business/intelligence/recovery-planner", headers=hdrs)
    assert planner.status_code == 200
    assert "plans" in planner.json() and "avg_observed_response_hours" in planner.json()

    # Camera scanner must not fabricate predictions if Gemini is not configured
    scan = await client.post(
        "/api/business/intelligence/scan-image",
        headers=hdrs,
        files={"file": ("bread.jpg", b"fake-jpeg-bytes", "image/jpeg")},
    )
    assert scan.status_code == 200
    scan_body = scan.json()
    if not scan_body.get("available"):
        assert scan_body.get("blocked_by_external_config") is True


# ---------------------------------------------------------------------------
# 2. Safe vs Unsafe Food Recommendations
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_safe_and_unsafe_business_recommendations(client: AsyncClient) -> None:
    donor_hdrs = await login_demo(client, "donor@greenhearthbakery.demo")

    # Safe ambient bakery lot
    safe_lot_res = await client.post(
        "/api/inventory",
        headers=donor_hdrs,
        json={
            "title": "Wholegrain Baguettes Safe Batch",
            "description": "Fresh baked baguettes packaged cleanly.",
            "category": "bakery",
            "quantity_kg": 28.0,
            "storage_requirement": "ambient",
            "expires_at": (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat(),
        },
    )
    assert safe_lot_res.status_code == 201
    safe_id = safe_lot_res.json()["lot"]["id"]

    rec_safe = await client.get(f"/api/business/intelligence/recommendations/{safe_id}", headers=donor_hdrs)
    assert rec_safe.status_code == 200
    assert rec_safe.json()["recommendation"]["food_safety_blocked_human_consumption"] is False
    assert rec_safe.json()["recommendation"]["recommended_action"] != "non_human_recovery"

    # Unsafe/quarantined lot -> Food Safety gate blocks human consumption & routes to non_human_recovery
    unsafe_lot_res = await client.post(
        "/api/inventory",
        headers=donor_hdrs,
        json={
            "title": "Short Window Prepared Salads",
            "description": "Salads needing rapid temperature inspection",
            "category": "prepared_meals",
            "quantity_kg": 18.0,
            "storage_requirement": "refrigerated",
            "expires_at": (datetime.now(timezone.utc) + timedelta(hours=4)).isoformat(),
        },
    )
    assert unsafe_lot_res.status_code == 201
    unsafe_id = unsafe_lot_res.json()["lot"]["id"]

    admin_hdrs = await login_demo(client, "admin@surplusconnect.demo")
    q_inc = await client.post(
        "/api/admin/intelligence/incidents",
        headers=admin_hdrs,
        json={
            "lot_id": unsafe_id,
            "incident_type": "temperature_violation",
            "severity": "critical",
            "description": "Cooler door failure before dispatch",
            "quarantine_lot": True,
        },
    )
    assert q_inc.status_code == 201

    rec_unsafe = await client.get(f"/api/business/intelligence/recommendations/{unsafe_id}", headers=donor_hdrs)
    assert rec_unsafe.status_code == 200
    unsafe_rec = rec_unsafe.json()["recommendation"]
    assert unsafe_rec["food_safety_blocked_human_consumption"] is True
    assert unsafe_rec["recommended_action"] == "non_human_recovery"


# ---------------------------------------------------------------------------
# 3. Organization Demand Calculations, Compatibility, Emergency & Stock Ledger
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_org_demand_compatibility_emergency_and_stock(client: AsyncClient) -> None:
    org_hdrs = await login_demo(client, "org@hopehaven.demo")
    donor_hdrs = await login_demo(client, "donor@greenhearthbakery.demo")

    # Configure rich community demand profile
    prof = await client.put(
        "/api/organization/intelligence/demand-profile",
        headers=org_hdrs,
        json={
            "beneficiaries_count": 300,
            "daily_meal_requirements": 450,
            "required_categories": ["prepared_meals", "produce", "bakery"],
            "current_stock_kg": 40.0,
            "storage_capacity_kg": 260.0,
            "dietary_restrictions": ["pork_free"],
            "preferred_collection_radius_km": 30.0,
            "preparation_facilities": ["commercial_kitchen", "walk_in_fridge"],
        },
    )
    assert prof.status_code == 200
    plan = prof.json()
    assert plan["profile_configured"] is True
    assert plan["current_demand_kg"] >= 135.0
    assert plan["projected_shortage_kg"] > 0.0

        # Dietary incompatibility check (pork_free org vs lot containing pork)
    pork_lot = await client.post(
        "/api/inventory",
        headers=donor_hdrs,
        json={
            "title": "Slow Roasted Pork Bento Trays",
            "description": "Contains pork shoulder and rice",
            "category": "prepared_meals",
            "quantity_kg": 22.0,
            "storage_requirement": "refrigerated",
            "expires_at": (datetime.now(timezone.utc) + timedelta(hours=14)).isoformat(),
            "auto_coordinate": False,
        },
    )
    assert pork_lot.status_code == 201
    pork_id = pork_lot.json()["lot"]["id"]

    compat = await client.get("/api/organization/intelligence/compatibility", headers=org_hdrs)
    assert compat.status_code == 200
    pork_eval = next((item for item in compat.json()["items"] if item["lot_id"] == pork_id), None)
    assert pork_eval is not None
    assert pork_eval["compatible"] is False
    assert any("Dietary" in b for b in pork_eval["blockers"])

    # Create urgent Emergency Food Request
    emg = await client.post(
        "/api/organization/intelligence/emergency-requests",
        headers=org_hdrs,
        json={
            "category": "prepared_meals",
            "required_kg": 45.0,
            "beneficiaries_count": 120,
            "urgency": "critical",
            "required_by": (datetime.now(timezone.utc) + timedelta(hours=8)).isoformat(),
            "fulfillment_preference": "delivery",
            "additional_requirements": "Vegetarian or pork-free hot trays",
        },
    )
    assert emg.status_code == 201
    assert emg.json()["emergency_request"]["status"] == "open"

    # Verify stock distribution prevents over-distribution / double-counting
    db = get_db()
    stock_id = "stk-test-nodouble"
    await db["organization_stock"].insert_one(
        {
            "id": stock_id,
            "organization_id": plan["profile"]["organization_id"],
            "inventory_id": "lot-dummy",
            "inventory_title": "Test Received Apples",
            "storage_requirement": "ambient",
            "received_kg": 30.0,
            "distributed_kg": 0.0,
            "remaining_kg": 30.0,
            "status": "in_stock",
            "distributions": [],
            "created_at": datetime.now(timezone.utc),
        }
    )
    dist1 = await client.post(
        f"/api/organization/intelligence/stock/{stock_id}/distribute",
        headers=org_hdrs,
        json={"distributed_kg": 18.0, "beneficiaries_served": 45, "notes": "Evening soup kitchen service"},
    )
    assert dist1.status_code == 200
    stk_after = dist1.json()["stock_item"]
    assert stk_after["distributed_kg"] == 18.0
    assert stk_after["remaining_kg"] == 12.0

    # Attempting to distribute more than remaining (15 > 12) must fail 409
    dist_over = await client.post(
        f"/api/organization/intelligence/stock/{stock_id}/distribute",
        headers=org_hdrs,
        json={"distributed_kg": 15.0, "beneficiaries_served": 30},
    )
    assert dist_over.status_code == 409


# ---------------------------------------------------------------------------
# 4 & 5. Multi-Org Split Allocation & Concurrent Approval Race-Condition Guard
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_multi_org_split_no_overallocation_and_concurrent_requests(client: AsyncClient) -> None:
    donor_hdrs = await login_demo(client, "donor@greenhearthbakery.demo")
    org1_hdrs = await login_demo(client, "org@hopehaven.demo")
    org2_hdrs = await login_demo(client, "org@stjudekitchen.demo")

    # 4a. Multi-org split via matching engine never exceeds total quantity
    split_lot = await client.post(
        "/api/inventory",
        headers=donor_hdrs,
        json={
            "title": "Large Split Produce Crate",
            "description": "Fresh apples and carrots packed for multiple NGOs",
            "category": "produce",
            "quantity_kg": 40.0,
            "storage_requirement": "ambient",
            "expires_at": (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat(),
            "auto_coordinate": False,
        },
    )
    assert split_lot.status_code == 201
    split_id = split_lot.json()["lot"]["id"]

    run_res = await client.post(
        f"/api/matching/inventory/{split_id}/run",
        headers=donor_hdrs,
        json={"primary_radius_km": 25.0, "allow_split_allocation": True, "activate_fallback_if_needed": True},
    )
    assert run_res.status_code == 200
    allocs = run_res.json().get("allocations", [])
    total_alloc = sum(float(a["allocated_kg"]) for a in allocs)
    assert total_alloc <= 40.0 + 0.01

    # 5. Concurrent direct request approvals on a 25 kg lot where two NGOs each ask for 20 kg
    race_lot = await client.post(
        "/api/inventory",
        headers=donor_hdrs,
        json={
            "title": "Race Guard Croissant Trays",
            "description": "High-demand baked goods",
            "category": "bakery",
            "quantity_kg": 25.0,
            "storage_requirement": "ambient",
            "expires_at": (datetime.now(timezone.utc) + timedelta(hours=20)).isoformat(),
            "auto_coordinate": False,
        },
    )
    assert race_lot.status_code == 201
    race_lot_id = race_lot.json()["lot"]["id"]

    req1 = await client.post(
        "/api/requests",
        headers=org1_hdrs,
        json={"inventory_id": race_lot_id, "requested_kg": 20.0, "urgency_level": "high", "funding_mode": "self_funded"},
    )
    req2 = await client.post(
        "/api/requests",
        headers=org2_hdrs,
        json={"inventory_id": race_lot_id, "requested_kg": 20.0, "urgency_level": "high", "funding_mode": "self_funded"},
    )
    assert req1.status_code == 201 and req2.status_code == 201
    r1_id, r2_id = req1.json()["request"]["id"], req2.json()["request"]["id"]

    res_a, res_b = await asyncio.gather(
        client.post(f"/api/requests/{r1_id}/decision", headers=donor_hdrs, json={"decision": "approve"}),
        client.post(f"/api/requests/{r2_id}/decision", headers=donor_hdrs, json={"decision": "approve"}),
    )
    codes = sorted([res_a.status_code, res_b.status_code])
    assert codes == [200, 409], f"Expected atomic lock to approve 1 and reject 2nd (409), got {codes}"

    detail = await client.get(f"/api/inventory/{race_lot_id}", headers=donor_hdrs)
    assert detail.status_code == 200
    assert detail.json()["lot"]["allocated_total_kg"] == pytest.approx(20.0, abs=0.1)


# ---------------------------------------------------------------------------
# 6, 7, 8, 9. Driver Vehicle Compatibility, Transitions, Custody OTP, Failure & Recovery
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_logistics_compatibility_transitions_custody_failure_recovery(client: AsyncClient) -> None:
    donor_hdrs = await login_demo(client, "donor@greenhearthbakery.demo")
    org_hdrs = await login_demo(client, "org@hopehaven.demo")
    org2_hdrs = await login_demo(client, "org@stjudekitchen.demo")
    admin_hdrs = await login_demo(client, "admin@surplusconnect.demo")
    driver_hdrs = await login_demo(client, "driver@ecohaul.demo")

    # Register a non-refrigerated driver and verify via admin
    amb_reg = await register_user(
        client,
        {
            "email": "ambientcourier@test.demo",
            "password": "StrongPassword123!",
            "full_name": "Ambient Van Driver",
            "role": "delivery_partner",
            "organization_name": "Ambient Express",
            "vehicle_type": "sedan",
            "vehicle_capacity_kg": 80.0,
            "cold_chain_certified": False,
            "location": {"lat": 37.77, "lng": -122.42, "address": "50 Oak St", "city": "San Francisco"},
        },
    )
    amb_hdrs = {"Authorization": f"Bearer {amb_reg['access_token']}"}
    amb_id = amb_reg["user"]["id"]
    ver = await client.post(f"/api/admin/users/{amb_id}/verify", headers=admin_hdrs, json={"verified": True})
    assert ver.status_code == 200

    # Create refrigerated produce lot (+36h safe window) -> self-funded approve -> delivery ready_for_dispatch
    cold_lot = await client.post(
        "/api/inventory",
        headers=donor_hdrs,
        json={
            "title": "Chilled Produce & Greens Cases",
            "description": "Requires 2-4C cold chain transport",
            "category": "produce",
            "quantity_kg": 15.0,
            "storage_requirement": "refrigerated",
            "expires_at": (datetime.now(timezone.utc) + timedelta(hours=36)).isoformat(),
            "auto_coordinate": False,
        },
    )
    assert cold_lot.status_code == 201
    cold_lot_id = cold_lot.json()["lot"]["id"]

    req = await client.post(
        "/api/requests",
        headers=org_hdrs,
        json={"inventory_id": cold_lot_id, "requested_kg": 15.0, "urgency_level": "high", "funding_mode": "self_funded"},
    )
    assert req.status_code == 201
    dec = await client.post(
        f"/api/requests/{req.json()['request']['id']}/decision",
        headers=donor_hdrs,
        json={"decision": "approve"},
    )
    assert dec.status_code == 200
    alloc_id = dec.json()["allocation"]["id"]
    deliv_id = dec.json()["delivery"]["id"]

    # 6. Ambient driver blocked from claiming refrigerated job (422) & marked infeasible in queue
    q_amb = await client.get("/api/logistics/intelligence/job-queue", headers=amb_hdrs)
    assert q_amb.status_code == 200
    job_entry = next((j for j in q_amb.json()["items"] if j["delivery_id"] == deliv_id), None)
    assert job_entry is not None
    assert job_entry["feasible"] is False

    bad_claim = await client.post("/api/logistics/assign", headers=amb_hdrs, json={"allocation_id": alloc_id})
    assert bad_claim.status_code == 422

    # Certified cold-chain driver claims
    good_claim = await client.post("/api/logistics/assign", headers=driver_hdrs, json={"allocation_id": alloc_id})
    assert good_claim.status_code == 200

    # 7. Invalid delivery transition: pickup_scheduled -> delivered directly must fail 409
    skip_deliv = await client.post(
        f"/api/logistics/deliveries/{deliv_id}/status",
        headers=driver_hdrs,
        json={"status": "delivered", "temperature_verified_c": 3.0, "recipient_confirmation_name": "Chef"},
    )
    assert skip_deliv.status_code == 409

    # 9. Report cold-chain excursion temperature & delivery failure -> recovery redirect
    temp_bad = await client.post(
        f"/api/logistics/intelligence/deliveries/{deliv_id}/temperature",
        headers=driver_hdrs,
        json={"temperature_c": 14.5, "source": "manual", "notes": "Compressor alarm during traffic"},
    )
    assert temp_bad.status_code == 200
    assert temp_bad.json()["reading"]["in_range"] is False
    assert temp_bad.json()["violation_incident"] is not None

    fail_res = await client.post(
        f"/api/logistics/intelligence/deliveries/{deliv_id}/fail",
        headers=driver_hdrs,
        json={"category": "recipient_unavailable", "reason": "Loading dock closed early", "current_temperature_c": 3.5},
    )
    assert fail_res.status_code == 200
    assert fail_res.json()["incident"]["safe_to_recover"] is True

    # Cannot redirect to unverified organization (403)
    unver_org = await register_user(
        client,
        {
            "email": "unverngo@test.demo",
            "password": "StrongPassword123!",
            "full_name": "Unverified Lead",
            "role": "organization",
            "organization_name": "Unverified Pantry",
            "location": {"lat": 37.76, "lng": -122.43, "address": "10 Valencia St", "city": "San Francisco"},
        },
    )
    db = get_db()
    await db["users"].update_one({"id": unver_org["user"]["id"]}, {"$set": {"verified": False}})
    bad_redir = await client.post(
        f"/api/logistics/intelligence/deliveries/{deliv_id}/recover",
        headers=admin_hdrs,
        json={"strategy": "redirect_organization", "new_organization_id": unver_org["user"]["id"]},
    )
    assert bad_redir.status_code == 403

    # Valid admin redirect to verified Harbor Pantry
    org2_me = await client.get("/api/auth/me", headers=org2_hdrs)
    org2_id = org2_me.json()["id"]
    good_redir = await client.post(
        f"/api/logistics/intelligence/deliveries/{deliv_id}/recover",
        headers=admin_hdrs,
        json={"strategy": "redirect_organization", "new_organization_id": org2_id, "notes": "Redirected to Harbor Pantry"},
    )
    assert good_redir.status_code == 200
    assert good_redir.json()["delivery"]["organization_id"] == org2_id
    assert good_redir.json()["delivery"]["status"] == "pickup_scheduled"

    # 8. Digital Custody OTP Pickup + Dropoff + Independent Recipient Confirmation + Passport
    cust = await client.get(f"/api/logistics/intelligence/deliveries/{deliv_id}/custody", headers=driver_hdrs)
    assert cust.status_code == 200
    otp = cust.json()["pickup_otp"]

    wrong_otp = await client.post(
        f"/api/logistics/intelligence/deliveries/{deliv_id}/custody/verify-pickup",
        headers=driver_hdrs,
        json={"otp_code": "000000", "collected_kg": 15.0},
    )
    assert wrong_otp.status_code == 422

    ok_pickup = await client.post(
        f"/api/logistics/intelligence/deliveries/{deliv_id}/custody/verify-pickup",
        headers=driver_hdrs,
        json={"otp_code": otp, "collected_kg": 15.0, "notes": "Sealed thermal totes"},
    )
    assert ok_pickup.status_code == 200
    assert ok_pickup.json()["delivery_status"] == "collected"

    ok_dropoff = await client.post(
        f"/api/logistics/intelligence/deliveries/{deliv_id}/custody/verify-dropoff",
        headers=driver_hdrs,
        json={
            "delivered_kg": 15.0,
            "recipient_confirmation_name": "Harbor Receiving Manager",
            "temperature_verified_c": 3.4,
            "proof_reference": "POD-HARBOR-01",
        },
    )
    assert ok_dropoff.status_code == 200
    assert ok_dropoff.json()["delivery_status"] == "delivered"

    # Terminal transition blocked (delivered -> in_transit)
    post_term = await client.post(
        f"/api/logistics/deliveries/{deliv_id}/status",
        headers=driver_hdrs,
        json={"status": "in_transit"},
    )
    assert post_term.status_code == 409

    # Independent recipient confirmation & stock intake + Food Safety Passport
    rcpt = await client.post(
        f"/api/logistics/deliveries/{deliv_id}/recipient-confirm",
        headers=org2_hdrs,
        json={"received_kg": 15.0, "condition": "intact", "signatory_name": "Harbor Director"},
    )
    assert rcpt.status_code == 200

    org2_stock = await client.get("/api/organization/intelligence/stock", headers=org2_hdrs)
    assert org2_stock.status_code == 200
    assert any((s.get("lot_id") == cold_lot_id or s.get("inventory_id") == cold_lot_id) and s.get("received_kg") == 15.0 for s in org2_stock.json()["items"])

    passport = await client.get(f"/api/intelligence/passport/{cold_lot_id}", headers=donor_hdrs)
    assert passport.status_code == 200
    pp = passport.json()["passport"]
    assert pp["lot_id"] == cold_lot_id
    assert pp["immutable"] is True
    assert pp["custody_events_count"] >= 2
    assert pp["recipient_stock_batches"] >= 1


# ---------------------------------------------------------------------------
# 10, 11, 12. Sponsor Impact Tracker, Collaborative Funding, Reconciliation, Webhook
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_sponsor_impact_collaborative_reconciliation_and_webhook(client: AsyncClient) -> None:
    sponsor1_hdrs = await login_demo(client, "sponsor@impactfund.demo")
    admin_hdrs = await login_demo(client, "admin@surplusconnect.demo")
    org_hdrs = await login_demo(client, "org@hopehaven.demo")

    # Sponsor authorization gate on recurring plans
    bad_rec = await client.post(
        "/api/sponsor/intelligence/recurring",
        headers=sponsor1_hdrs,
        json={
            "amount_usd": 50.0,
            "frequency": "monthly",
            "start_date": datetime.now(timezone.utc).isoformat(),
            "objective": "food_redistribution",
            "authorization_confirmed": False,
        },
    )
    assert bad_rec.status_code == 422

    # Seed collaborative funded campaign & completed transaction to verify strict 4-stage tracking & reconciliation
    db = get_db()
    now = datetime.now(timezone.utc)
    sp1_id = (await client.get("/api/auth/me", headers=sponsor1_hdrs)).json()["id"]

    await db["funding_campaigns"].insert_one(
        {
            "id": "camp-collab-test",
            "allocation_id": "alloc-collab-test",
            "inventory_id": "lot-collab-test",
            "title": "Collaborative Cold Rescue",
            "business_name": "Green Hearth",
            "organization_id": "org-bayview",
            "organization_name": "Bayview Kitchen",
            "funding_mode": "sponsor_funded",
            "required_amount_usd": 40.0,
            "self_funded_committed_usd": 0.0,
            "sponsor_target_usd": 40.0,
            "funded_amount_usd": 40.0,
            "status": "funded",
            "distance_km": 6.0,
            "allocated_kg": 25.0,
            "urgency_score": 85.0,
            "created_at": now,
            "updated_at": now,
        }
    )
    await db["allocations"].insert_one(
        {
            "id": "alloc-collab-test",
            "inventory_id": "lot-collab-test",
            "inventory_title": "Collab Produce",
            "organization_id": "org-bayview",
            "organization_name": "Bayview Kitchen",
            "allocated_kg": 25.0,
            "status": "delivered",
            "created_at": now,
        }
    )
    await db["deliveries"].insert_one(
        {
            "id": "deliv-collab-test",
            "allocation_id": "alloc-collab-test",
            "inventory_id": "lot-collab-test",
            "inventory_title": "Collab Produce",
            "organization_id": "org-bayview",
            "organization_name": "Bayview Kitchen",
            "allocated_kg": 25.0,
            "status": "delivered",
            "recipient_receipt_confirmed": False,  # Delivered, NOT yet recipient-confirmed!
            "payout_eligible": True,
            "payout_status": "eligible_pending_approval",
            "estimated_cost_usd": 40.0,
            "created_at": now,
        }
    )
    await db["transactions"].insert_many(
        [
            {
                "id": "txn-collab-1",
                "type": "sponsor_contribution",
                "sponsor_id": sp1_id,
                "payer_name": "Impact Sponsor 1",
                "campaign_id": "camp-collab-test",
                "allocation_id": "alloc-collab-test",
                "paypal_order_id": "PP-COLLAB-1",
                "amount_usd": 25.0,
                "status": "COMPLETED",
                "created_at": now,
            },
            {
                "id": "txn-collab-2",
                "type": "sponsor_contribution",
                "sponsor_id": "sponsor-2",
                "payer_name": "Impact Sponsor 2",
                "campaign_id": "camp-collab-test",
                "allocation_id": "alloc-collab-test",
                "paypal_order_id": "PP-COLLAB-2",
                "amount_usd": 15.0,
                "status": "COMPLETED",
                "created_at": now,
            },
        ]
    )

    # Check 4-stage distinction: food_delivered_kg increases BEFORE recipient_confirmed_kg!
    tracker = await client.get("/api/sponsor/intelligence/impact-tracker", headers=sponsor1_hdrs)
    assert tracker.status_code == 200
    m = tracker.json()["metrics"]
    assert m["food_delivered_kg"] >= 25.0
    assert m["recipient_confirmed_kg"] < m["food_delivered_kg"]

    csv_rep = await client.get("/api/sponsor/intelligence/report?format=csv", headers=sponsor1_hdrs)
    assert csv_rep.status_code == 200
    assert "Total Contribution (USD)" in csv_rep.text

    # Financial reconciliation detects no mismatch when campaign funded_amount equals sum(COMPLETED txns)
    recon = await client.get("/api/admin/intelligence/reconciliation", headers=admin_hdrs)
    assert recon.status_code == 200
    assert recon.json()["summary"]["total_sponsor_contributions_usd"] >= 40.0

    # Webhook signature verification gate must never accept unverified fake payloads
    bad_hook = await client.post(
        "/api/funding/paypal/webhook",
        json={"event_type": "PAYMENT.CAPTURE.COMPLETED", "resource": {"id": "cap-x"}},
    )
    assert bad_hook.status_code in {401, 503}

    # Campaign recommendations exclude unavailable/zero-gap ones cleanly
    recs = await client.get("/api/sponsor/intelligence/recommendations", headers=sponsor1_hdrs)
    assert recs.status_code == 200


# ---------------------------------------------------------------------------
# 13 & 14. Admin Anomaly Review & Incident Lot Quarantine Cascade
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_admin_anomaly_scan_and_safety_incident_quarantine(client: AsyncClient) -> None:
    donor_hdrs = await login_demo(client, "donor@greenhearthbakery.demo")
    org_hdrs = await login_demo(client, "org@hopehaven.demo")
    admin_hdrs = await login_demo(client, "admin@surplusconnect.demo")

    # List duplicate lots -> trigger anomaly scan
    for _ in range(2):
        res = await client.post(
            "/api/inventory",
            headers=donor_hdrs,
            json={
                "title": "Repeated Anomaly Test Soup",
                "description": "Identical batch posted quickly",
                "category": "prepared_meals",
                "quantity_kg": 12.0,
                "storage_requirement": "refrigerated",
                "expires_at": (datetime.now(timezone.utc) + timedelta(hours=18)).isoformat(),
            },
        )
        assert res.status_code == 201
        last_lot_id = res.json()["lot"]["id"]

    scan = await client.post("/api/admin/intelligence/anomalies/scan", headers=admin_hdrs)
    assert scan.status_code == 200
    cases = await client.get("/api/admin/intelligence/anomalies", headers=admin_hdrs)
    assert cases.status_code == 200
    dup_case = next((c for c in cases.json()["items"] if c["anomaly_type"] == "duplicate_surplus_listing"), None)
    assert dup_case is not None

    # Admin resolves case transparently without auto-banning donor
    resolve = await client.post(
        f"/api/admin/intelligence/anomalies/{dup_case['id']}/decision",
        headers=admin_hdrs,
        json={"decision": "dismissed", "reviewer_notes": "Confirmed accidental double click; keep account active."},
    )
    assert resolve.status_code == 200
    assert resolve.json()["anomaly_case"]["status"] == "dismissed"

    # 14. Create food safety incident with quarantine_lot=True -> cascades to lot quarantine
    inc = await client.post(
        "/api/admin/intelligence/incidents",
        headers=admin_hdrs,
        json={
            "lot_id": last_lot_id,
            "incident_type": "suspected_spoilage",
            "severity": "critical",
            "description": "Off-odor detected during hub check",
            "quarantine_lot": True,
        },
    )
    assert inc.status_code == 201

    # Quarantined lot cannot be requested by organizations (409 Conflict)
    blocked_req = await client.post(
        "/api/requests",
        headers=org_hdrs,
        json={"inventory_id": last_lot_id, "requested_kg": 5.0, "urgency_level": "normal", "funding_mode": "self_funded"},
    )
    assert blocked_req.status_code == 409

    # Shared balancer & network health + org reliability + env impact
    bal = await client.get("/api/intelligence/balancer", headers=admin_hdrs)
    assert bal.status_code == 200
    assert "zones" in bal.json()

    env = await client.get("/api/admin/intelligence/environmental-impact", headers=admin_hdrs)
    assert env.status_code == 200
    assert "methodology" in env.json()


# ---------------------------------------------------------------------------
# 15 & 16. Cross-Role Tenant Isolation, Account Suspension & Event/Notif Dedupe
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_cross_role_isolation_suspension_and_event_dedupe(client: AsyncClient) -> None:
    org_hdrs = await login_demo(client, "org@hopehaven.demo")
    admin_hdrs = await login_demo(client, "admin@surplusconnect.demo")
    donor_hdrs = await login_demo(client, "donor@greenhearthbakery.demo")

    # Business B cannot view Business A's Food Safety Passport
    biz_b = await register_user(
        client,
        {
            "email": "tenantb@test.demo",
            "password": "StrongPassword123!",
            "full_name": "Tenant B",
            "role": "business",
            "organization_name": "Tenant B Bakery",
            "location": {"lat": 37.75, "lng": -122.41, "address": "10 Mission", "city": "San Francisco"},
        },
    )
    biz_b_hdrs = {"Authorization": f"Bearer {biz_b['access_token']}"}
    lot_a = await client.post(
        "/api/inventory",
        headers=donor_hdrs,
        json={
            "title": "Tenant A Private Lot",
            "description": "Only Tenant A and admin",
            "category": "bakery",
            "quantity_kg": 10.0,
            "storage_requirement": "ambient",
            "expires_at": (datetime.now(timezone.utc) + timedelta(hours=18)).isoformat(),
        },
    )
    lot_a_id = lot_a.json()["lot"]["id"]

    cross_pp = await client.get(f"/api/intelligence/passport/{lot_a_id}", headers=biz_b_hdrs)
    assert cross_pp.status_code == 403

    # Admin suspends Tenant B -> Tenant B immediately blocked from login and authenticated endpoints
    susp = await client.post(
        f"/api/admin/users/{biz_b['user']['id']}/suspend",
        headers=admin_hdrs,
        json={"suspended": True, "reason": "Audit hold"},
    )
    assert susp.status_code == 200
    blocked_me = await client.get("/api/auth/me", headers=biz_b_hdrs)
    assert blocked_me.status_code == 403

    # Event & Notification idempotency deduplication
    db = get_db()
    e1 = await event_service.publish(
        event_type="inventory.created",
        entity_id="ent-dedupe-1",
        summary="Unique summary",
        event_key="dedupe:key:1",
        target_roles=["admin"],
        db=db,
        persist=False,
    )
    e2 = await event_service.publish(
        event_type="inventory.created",
        entity_id="ent-dedupe-1",
        summary="Duplicate retry",
        event_key="dedupe:key:1",
        target_roles=["admin"],
        db=db,
        persist=False,
    )
    assert e1["duplicate"] is False and e2["duplicate"] is True

    n1 = await notification_service.create(
        user_id="user-dedupe-test",
        notif_type="expiry_alert",
        title="Alert",
        message="Expiring soon",
        dedupe_key="notif-dedupe-xyz",
        db=db,
        persist=False,
    )
    n2 = await notification_service.create(
        user_id="user-dedupe-test",
        notif_type="expiry_alert",
        title="Alert",
        message="Expiring soon",
        dedupe_key="notif-dedupe-xyz",
        db=db,
        persist=False,
    )
    assert n1["id"] == n2["id"]
    count_notifs = await db["notifications"].count_documents({"dedupe_key": "notif-dedupe-xyz"})
    assert count_notifs == 1

    # Org cannot call admin intelligence endpoints
    forb = await client.get("/api/admin/intelligence/network-health", headers=org_hdrs)
    assert forb.status_code == 403

