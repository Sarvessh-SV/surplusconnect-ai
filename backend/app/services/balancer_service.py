"""Feature 7.2: Predictive Surplus-Demand Balancer across areas, categories, and courier capacity."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List

from app.config import get_settings


class SurplusDemandBalancerService:
    """Computes real area/category supply vs. community demand, bottlenecks, and confidence levels."""

    async def compute_balance(
        self,
        db: Any,
        city_filter: str | None = None,
        category_filter: str | None = None,
    ) -> Dict[str, Any]:
        settings = get_settings()
        pf = settings.prod_filter
        lots = await db["inventory_lots"].find(
            {**pf, "status": {"$in": ["listed", "analyzed", "matched", "partially_allocated", "awaiting_approval"]}}
        ).to_list(length=500)
        allocs = await db["allocations"].find(
            {**pf, "status": {"$in": ["proposed", "accepted", "awaiting_safety_approval", "confirmed", "in_delivery", "delivered"]}}
        ).to_list(length=1000)
        orgs = await db["users"].find({**pf, "role": "organization", "verified": True}).to_list(length=300)
        profiles = await db["organization_demand_profiles"].find({}).to_list(length=300)
        emergency_reqs = await db["emergency_requests"].find({"status": "open"}).to_list(length=300)
        drivers = await db["users"].find({**pf, "role": "delivery_partner", "verified": True}).to_list(length=200)
        demand_hist_count = await db["demand_history"].count_documents({})

        prof_by_org = {p["organization_id"]: p for p in profiles}
        alloc_by_lot: Dict[str, float] = {}
        for a in allocs:
            if a.get("status") != "declined":
                alloc_by_lot[a["inventory_id"]] = alloc_by_lot.get(a["inventory_id"], 0.0) + float(a.get("allocated_kg", 0.0))

        buckets: Dict[tuple[str, str], Dict[str, Any]] = {}

        def _get_bucket(city: str, category: str) -> Dict[str, Any]:
            c_norm = (city or "Unknown").strip()
            cat_norm = (category or "groceries").strip()
            key = (c_norm, cat_norm)
            if key not in buckets:
                buckets[key] = {
                    "area": c_norm,
                    "category": cat_norm,
                    "active_supply_kg": 0.0,
                    "unmatched_supply_kg": 0.0,
                    "declared_demand_kg": 0.0,
                    "emergency_demand_kg": 0.0,
                    "delivery_capacity_kg": 0.0,
                    "available_couriers": 0,
                }
            return buckets[key]

        for lot in lots:
            city = str((lot.get("pickup_location") or {}).get("city") or "Unspecified")
            cat = str(lot.get("category") or "groceries")
            if city_filter and city_filter.lower() not in city.lower():
                continue
            if category_filter and category_filter != "all" and cat != category_filter:
                continue
            qty = float(lot.get("quantity_kg", 0.0))
            unalloc = max(0.0, qty - alloc_by_lot.get(lot["id"], 0.0))
            b = _get_bucket(city, cat)
            b["active_supply_kg"] += qty
            b["unmatched_supply_kg"] += unalloc

        for org in orgs:
            city = str((org.get("location") or {}).get("city") or "Unspecified")
            if city_filter and city_filter.lower() not in city.lower():
                continue
            p = prof_by_org.get(org["id"])
            cats = (p or {}).get("required_categories") or org.get("preferred_categories") or ["prepared_meals", "produce"]
            daily_need = float((p or {}).get("daily_meal_requirements", 0) * 0.45) or float(org.get("daily_capacity_kg", 100.0)) * 0.55
            current_stock = float((p or {}).get("current_stock_kg", 0.0))
            net_need = max(5.0, daily_need - current_stock * 0.25)
            per_cat_need = net_need / max(1, len(cats))
            for cat in cats:
                if category_filter and category_filter != "all" and cat != category_filter:
                    continue
                b = _get_bucket(city, str(cat))
                b["declared_demand_kg"] += per_cat_need

        org_city_map = {o["id"]: str((o.get("location") or {}).get("city") or "Unspecified") for o in orgs}
        for er in emergency_reqs:
            city = org_city_map.get(er.get("organization_id"), "Unspecified")
            cat = str(er.get("category") or "prepared_meals")
            if city_filter and city_filter.lower() not in city.lower():
                continue
            if category_filter and category_filter != "all" and cat != category_filter:
                continue
            b = _get_bucket(city, cat)
            b["emergency_demand_kg"] += float(er.get("required_kg", 0.0))

        # Attribute driver capacity by city
        cap_by_city: Dict[str, tuple[float, int]] = {}
        for d in drivers:
            if d.get("availability_status") == "offline":
                continue
            c = str((d.get("location") or {}).get("city") or "Unspecified")
            prev_cap, prev_cnt = cap_by_city.get(c, (0.0, 0))
            cap_by_city[c] = (prev_cap + float(d.get("vehicle_capacity_kg") or 250.0), prev_cnt + 1)

        zones: List[Dict[str, Any]] = []
        excess_areas: List[Dict[str, Any]] = []
        deficit_areas: List[Dict[str, Any]] = []
        bottlenecks: List[Dict[str, Any]] = []

        for b in buckets.values():
            cap, cnt = cap_by_city.get(b["area"], (0.0, 0))
            b["delivery_capacity_kg"] = round(cap, 1)
            b["available_couriers"] = cnt
            total_demand = b["declared_demand_kg"] + b["emergency_demand_kg"]
            net_balance = round(b["active_supply_kg"] - total_demand, 1)
            b["active_supply_kg"] = round(b["active_supply_kg"], 1)
            b["unmatched_supply_kg"] = round(b["unmatched_supply_kg"], 1)
            b["declared_demand_kg"] = round(b["declared_demand_kg"], 1)
            b["emergency_demand_kg"] = round(b["emergency_demand_kg"], 1)
            b["net_balance_kg"] = net_balance

            if net_balance > 15.0:
                b["signal"] = "excess_surplus"
                excess_areas.append(b)
            elif net_balance < -15.0:
                b["signal"] = "insufficient_supply"
                deficit_areas.append(b)
            else:
                b["signal"] = "balanced"

            if (b["active_supply_kg"] > 0 or total_demand > 20) and cap < min(max(b["active_supply_kg"], 10.0), max(total_demand, 10.0)):
                bottlenecks.append(
                    {
                        "area": b["area"],
                        "category": b["category"],
                        "reason": f"Available courier capacity ({cap} kg across {cnt} driver(s)) below regional volume.",
                    }
                )
            zones.append(b)

        confidence = (
            "high"
            if (demand_hist_count >= 25 and len(profiles) >= 3)
            else ("medium" if (len(lots) >= 5 or len(profiles) >= 1) else "preliminary_baseline")
        )

        return {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "confidence": confidence,
            "data_basis": {
                "active_lots": len(lots),
                "demand_profiles": len(profiles),
                "emergency_requests": len(emergency_reqs),
                "observed_demand_history_records": demand_hist_count,
                "active_verified_couriers": len(drivers),
            },
            "zones": sorted(zones, key=lambda z: abs(z["net_balance_kg"]), reverse=True),
            "excess_surplus_areas": excess_areas,
            "deficit_areas": deficit_areas,
            "delivery_bottlenecks": bottlenecks,
        }


balancer_service = SurplusDemandBalancerService()

