"""Verification tests for the Business role upgrade: Indian PIN lookup, nearby recipients, image uploads & serving."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Dict

import pytest
from httpx import AsyncClient

from app.services.maps_service import maps_service


async def login_demo(client: AsyncClient, email: str, password: str = "SurplusDemo2026!") -> Dict[str, str]:
    resp = await client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


async def register_user(client: AsyncClient, payload: Dict) -> Dict:
    resp = await client.post("/api/auth/register", json=payload)
    assert resp.status_code == 201, resp.text
    return resp.json()


@pytest.mark.asyncio
async def test_indian_pincode_validation_and_lookup(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    # 1. Invalid 6-digit PIN format returns clear validation error
    bad_fmt = await client.get("/api/logistics/pincode/6000A")
    assert bad_fmt.status_code == 200
    assert bad_fmt.json()["valid_pincode"] is False

    # 2. Mock external India Post HTTP & Nominatim call to verify deterministic parsing without hardcoding PIN tables
    class _FakeResp:
        def __init__(self, code: int, data):
            self.status_code = code
            self._data = data

        def json(self):
            return self._data

    class _FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, **kwargs):
            if "postalpincode.in/pincode/600028" in url:
                return _FakeResp(
                    200,
                    [
                        {
                            "Message": "Number of Post office(s) found:1",
                            "Status": "Success",
                            "PostOffice": [
                                {
                                    "Name": "Mandaveli",
                                    "BranchType": "Sub Post Office",
                                    "DeliveryStatus": "Delivery",
                                    "District": "Chennai",
                                    "Division": "Chennai City South",
                                    "Region": "Chennai",
                                    "State": "Tamil Nadu",
                                    "Country": "India",
                                }
                            ],
                        }
                    ],
                )
            return _FakeResp(200, [{"Message": "No records found", "Status": "Error", "PostOffice": None}])

    async def fake_nominatim(query: str, limit: int = 5, countrycodes=None):
        assert countrycodes == "in"
        return {
            "available": True,
            "items": [
                {
                    "display_name": "Mandaveli, Chennai, Tamil Nadu, 600028, India",
                    "lat": 13.0258,
                    "lng": 80.2642,
                    "address": "Mandaveli",
                    "city": "Chennai",
                }
            ],
            "reason": None,
        }

    maps_service._pincode_cache.clear()
    monkeypatch.setattr("app.services.maps_service.httpx.AsyncClient", _FakeAsyncClient)
    monkeypatch.setattr(maps_service, "search_nominatim", fake_nominatim)

    res = await client.get("/api/logistics/pincode/600028")
    assert res.status_code == 200
    body = res.json()
    assert body["valid_pincode"] is True
    assert body["locality"] == "Mandaveli"
    assert body["district"] == "Chennai"
    assert body["state"] == "Tamil Nadu"
    assert body["approximate_location"] is True
    assert body["coordinates"]["lat"] == pytest.approx(13.0258, abs=1e-4)

    miss = await client.get("/api/logistics/pincode/999999")
    assert miss.status_code == 200
    assert miss.json()["valid_pincode"] is False


@pytest.mark.asyncio
async def test_business_nearby_recipients_radius_filtering(client: AsyncClient) -> None:
    biz = await register_user(
        client,
        {
            "email": "chennaibakery@test.demo",
            "password": "StrongPassword123!",
            "full_name": "Karthik Subramanian",
            "role": "business",
            "organization_name": "Mylapore Oven Fresh",
            "location": {"lat": 13.0338, "lng": 80.2687, "address": "Mandaveli", "city": "Chennai"},
        },
    )
    biz_hdrs = {"Authorization": f"Bearer {biz['access_token']}"}

    # Register near (within 5km in Chennai) and far (>300km in Bengaluru) recipients
    await register_user(
        client,
        {
            "email": "adyarngo@test.demo",
            "password": "StrongPassword123!",
            "full_name": "Lakshmi Narayanan",
            "role": "organization",
            "organization_name": "Adyar Community Shelter",
            "storage_capabilities": ["ambient", "refrigerated"],
            "location": {"lat": 13.0012, "lng": 80.2565, "address": "Adyar", "city": "Chennai"},
        },
    )
    await register_user(
        client,
        {
            "email": "blrngo@test.demo",
            "password": "StrongPassword123!",
            "full_name": "Rohan Rao",
            "role": "organization",
            "organization_name": "Bengaluru Hunger Relief",
            "storage_capabilities": ["ambient", "refrigerated"],
            "location": {"lat": 12.9716, "lng": 77.5946, "address": "MG Road", "city": "Bengaluru"},
        },
    )

    near_10 = await client.get(
        "/api/logistics/nearby-recipients?lat=13.0338&lng=80.2687&radius_km=10",
        headers=biz_hdrs,
    )
    assert near_10.status_code == 200
    names_10 = [i["organization_name"] for i in near_10.json()["items"]]
    assert "Adyar Community Shelter" in names_10
    assert "Bengaluru Hunger Relief" not in names_10
    assert all(i["distance_km"] <= 10.0 for i in near_10.json()["items"])


@pytest.mark.asyncio
async def test_business_image_upload_serving_and_inventory_creation(client: AsyncClient) -> None:
    donor_hdrs = await login_demo(client, "donor@greenhearthbakery.demo")
    org_hdrs = await login_demo(client, "org@hopehaven.demo")

    # 1. Unsupported MIME type rejected 415
    bad_mime = await client.post(
        "/api/inventory/upload-images",
        headers=donor_hdrs,
        files=[("files", ("script.txt", b"not-an-image", "text/plain"))],
    )
    assert bad_mime.status_code == 415

    # 2. Organization role blocked from business image upload (403)
    forb = await client.post(
        "/api/inventory/upload-images",
        headers=org_hdrs,
        files=[("files", ("photo.jpg", b"\xff\xd8\xff\xe0testjpeg", "image/jpeg"))],
    )
    assert forb.status_code == 403

    # 3. Valid multi-image upload stores files and returns clean /api/inventory/images URLs
    up = await client.post(
        "/api/inventory/upload-images",
        headers=donor_hdrs,
        files=[
            ("files", ("loaf1.jpg", b"\xff\xd8\xff\xe0jpeg1data", "image/jpeg")),
            ("files", ("loaf2.png", b"\x89PNG\r\n\x1a\npng2data", "image/png")),
        ],
    )
    assert up.status_code == 201, up.text
    items = up.json()["items"]
    assert len(items) == 2
    img_url = items[0]["url"]
    assert img_url.startswith("/api/inventory/images/")

    # 4. Serve uploaded image safely & reject traversal pattern
    served = await client.get(img_url)
    assert served.status_code == 200
    assert served.content == b"\xff\xd8\xff\xe0jpeg1data"

    trav = await client.get("/api/inventory/images/..%2F..%2Fconfig.py")
    assert trav.status_code == 404

    # 5. Create surplus inventory lot referencing uploaded image URLs
    created = await client.post(
        "/api/inventory",
        headers=donor_hdrs,
        json={
            "title": "Photographed Artisan Sourdough",
            "description": "Baked this morning in sealed crates",
            "category": "bakery",
            "quantity_kg": 18.0,
            "storage_requirement": "ambient",
            "expires_at": (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat(),
            "image_urls": [i["url"] for i in items],
            "auto_coordinate": False,
        },
    )
    assert created.status_code == 201
    assert len(created.json()["lot"]["image_urls"]) == 2


@pytest.mark.asyncio
async def test_structured_pincode_registration_and_role_location_updates(client: AsyncClient) -> None:
    # 1. Business registration with full structured Indian PIN fields
    biz_res = await register_user(
        client,
        {
            "email": "pin_biz@test.demo",
            "password": "StrongPassword123!",
            "full_name": "Ananya Iyer",
            "role": "business",
            "organization_name": "Adyar Tiffin House",
            "phone": "+91 98400 11111",
            "business_type": "restaurant",
            "storage_capabilities": ["ambient", "refrigerated"],
            "location": {
                "lat": 13.0067,
                "lng": 80.2546,
                "address": "12 Gandhi Nagar 1st Main Rd, Adyar",
                "city": "Chennai",
                "pin_code": "600020",
                "state": "Tamil Nadu",
                "locality": "Adyar",
            },
        },
    )
    assert biz_res["user"]["location"]["pin_code"] == "600020"
    assert biz_res["user"]["location"]["state"] == "Tamil Nadu"
    assert biz_res["user"]["location"]["locality"] == "Adyar"

    # 2. Organization & Delivery Partner registration with PIN fields
    org_res = await register_user(
        client,
        {
            "email": "pin_org@test.demo",
            "password": "StrongPassword123!",
            "full_name": "Vikram Rao",
            "role": "organization",
            "organization_name": "Mylapore Relief Kitchen",
            "organization_type": "community_kitchen",
            "daily_capacity_kg": 220,
            "storage_capabilities": ["ambient", "refrigerated"],
            "location": {
                "lat": 13.0338,
                "lng": 80.2687,
                "address": "44 Luz Church Rd, Mylapore",
                "city": "Chennai",
                "pin_code": "600004",
                "state": "Tamil Nadu",
                "locality": "Mylapore",
            },
        },
    )
    assert org_res["user"]["location"]["pin_code"] == "600004"

    deliv_res = await register_user(
        client,
        {
            "email": "pin_driver@test.demo",
            "password": "StrongPassword123!",
            "full_name": "Kiran Kumar",
            "role": "delivery_partner",
            "organization_name": "SouthMetro Cold Vans",
            "service_area": "South Chennai",
            "vehicle_type": "refrigerated_van",
            "vehicle_capacity_kg": 400,
            "cold_chain_certified": True,
            "storage_capabilities": ["ambient", "refrigerated"],
            "location": {
                "lat": 13.0258,
                "lng": 80.2642,
                "address": "Mandaveli Depot",
                "city": "Chennai",
                "pin_code": "600028",
                "state": "Tamil Nadu",
                "locality": "Mandaveli",
            },
        },
    )
    assert deliv_res["user"]["verified"] is False
    assert deliv_res["user"]["location"]["pin_code"] == "600028"

    # 3. Sponsor registration without mandatory street/coordinates succeeds cleanly
    sp_res = await register_user(
        client,
        {
            "email": "pin_sponsor@test.demo",
            "password": "StrongPassword123!",
            "full_name": "Meera Nair",
            "role": "sponsor",
            "organization_name": "CleanPlates Impact Fund",
            "storage_capabilities": ["ambient"],
            "location": {
                "lat": 0,
                "lng": 0,
                "address": "Sponsor Partner Account",
                "city": "India / Remote",
            },
        },
    )
    assert sp_res["user"]["role"] == "sponsor"

    # 4. Sponsor updating location later via PATCH /api/auth/location persists structured PIN fields
    sp_hdrs = {"Authorization": f"Bearer {sp_res['access_token']}"}
    patch_res = await client.patch(
        "/api/auth/location",
        headers=sp_hdrs,
        json={
            "lat": 13.0827,
            "lng": 80.2707,
            "address": "Anna Salai Tower, Chennai",
            "city": "Chennai",
            "pin_code": "600002",
            "state": "Tamil Nadu",
            "locality": "Mount Road",
        },
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["location"]["pin_code"] == "600002"
    assert patch_res.json()["location"]["state"] == "Tamil Nadu"
    assert patch_res.json()["location"]["locality"] == "Mount Road"


