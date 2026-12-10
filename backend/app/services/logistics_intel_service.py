"""Phase C (Features 4.1 - 4.7): AI Job Prioritization, Multi-Stop Routing, Digital Custody, Cold-Chain & Failure Recovery."""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from app.services.event_service import event_service
from app.services.logistics_service import logistics_service
from app.services.maps_service import haversine_km, maps_service
from app.services.matching_engine import is_storage_compatible
from app.services.notification_service import notification_service

TEMP_POLICY_C: Dict[str, Tuple[float, float]] = {
    "frozen": (-30.0, -15.0),
    "refrigerated": (0.0, 4.5),
    "ambient": (10.0, 26.0),
    "dry_bulk": (5.0, 28.0),
}


def _parse_utc(val: Any) -> Optional[datetime]:
    if not val:
        return None
    if isinstance(val, datetime):
        return val if val.tzinfo else val.replace(tzinfo=timezone.utc)
    try:
        dt = datetime.fromisoformat(str(val).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except Exception:
        return None


class LogisticsIntelligenceService:
    """Delivers logistics prioritization, multi-stop sequencing, custody verification, cold-chain monitoring & recovery."""

    async def rank_driver_jobs(self, db: Any, driver: Dict[str, Any]) -> Dict[str, Any]:
        if not driver.get("verified", False) or driver.get("suspended", False):
            return {"partner_verified": False, "active_load_kg": 0.0, "items": []}

        delivs = await db["deliveries"].find(
            {
                "$or": [
                    {"partner_id": driver["id"], "status": {"$in": ["pickup_scheduled", "collected", "in_transit"]}},
                    {"partner_id": None, "status": "ready_for_dispatch"},
                ]
            }
        ).to_list(length=200)

        lot_ids = list({d.get("inventory_id") for d in delivs if d.get("inventory_id")})
        lots = await db["inventory_lots"].find({"id": {"$in": lot_ids}}).to_list(length=200) if lot_ids else []
        lot_by_id = {l["id"]: l for l in lots}

        active_load = sum(
            float(d.get("allocated_kg", 0.0))
            for d in delivs
            if d.get("partner_id") == driver["id"] and d.get("status") in {"collected", "in_transit"}
        )
        veh_cap = float(driver.get("vehicle_capacity_kg") or 300.0)
        cold_ok = bool(driver.get("cold_chain_certified", False) or driver.get("refrigeration_available", False))
        d_loc = driver.get("location") or {}
        has_driver_coords = (
            isinstance(d_loc.get("lat"), (int, float))
            and isinstance(d_loc.get("lng"), (int, float))
            and not (abs(float(d_loc["lat"])) < 0.0001 and abs(float(d_loc["lng"])) < 0.0001)
        )
        now = datetime.now(timezone.utc)

        ranked: List[Dict[str, Any]] = []
        for d in delivs:
            lot = lot_by_id.get(d.get("inventory_id"), {})
            stor = str(d.get("storage_requirement", "ambient"))
            weight = float(d.get("allocated_kg", 0.0))
            exp = _parse_utc(lot.get("expires_at"))
            hours_left = round((exp - now).total_seconds() / 3600.0, 1) if exp else 24.0

            p_loc = d.get("pickup_location") or {}
            has_pickup_coords = (
                isinstance(p_loc.get("lat"), (int, float))
                and isinstance(p_loc.get("lng"), (int, float))
                and not (abs(float(p_loc["lat"])) < 0.0001 and abs(float(p_loc["lng"])) < 0.0001)
            )
            deadhead = (
                round(
                    haversine_km(float(d_loc["lat"]), float(d_loc["lng"]), float(p_loc["lat"]), float(p_loc["lng"])),
                    2,
                )
                if (has_driver_coords and has_pickup_coords)
                else 0.0
            )
            route_km = float((d.get("route") or {}).get("distance_km") or 5.0)

            incompat_reasons: List[str] = []
            if stor in {"refrigerated", "frozen"} and not cold_ok:
                incompat_reasons.append(f"Requires cold-chain/refrigerated vehicle for {stor} cargo.")
            if d.get("partner_id") is None and (active_load + weight) > veh_cap:
                incompat_reasons.append(f"Exceeds remaining vehicle capacity ({round(veh_cap - active_load, 1)} kg free).")
            if hours_left <= 0 or lot.get("status") == "quarantined":
                incompat_reasons.append("Lot expired or quarantined — unsafe for dispatch.")

            feasible = len(incompat_reasons) == 0
            urgency_pts = max(0.0, min(50.0, 50.0 * (1.0 - min(hours_left, 48.0) / 48.0)))
            dist_pts = max(0.0, min(30.0, 30.0 - (deadhead + route_km) * 0.45))
            fit_pts = 20.0 if feasible else 0.0
            score = round(urgency_pts + dist_pts + fit_pts, 1) if feasible else 0.0

            reasons = []
            if feasible:
                if hours_left <= 12:
                    reasons.append(f"Urgent shelf life ({hours_left}h left).")
                reasons.append(f"Deadhead {deadhead} km + transit {route_km} km.")
                reasons.append(f"Vehicle compatible ({stor.replace('_', ' ')}, {weight} kg).")
            else:
                reasons = incompat_reasons

            ranked.append(
                {
                    "delivery_id": d["id"],
                    "inventory_title": d.get("inventory_title"),
                    "business_name": d.get("business_name"),
                    "organization_name": d.get("organization_name"),
                    "status": d.get("status"),
                    "assigned_to_me": d.get("partner_id") == driver["id"],
                    "allocated_kg": weight,
                    "storage_requirement": stor,
                    "hours_until_expiry": hours_left,
                    "deadhead_km": deadhead,
                    "route_distance_km": route_km,
                    "estimated_cost_usd": float(d.get("estimated_cost_usd", 0.0)),
                    "feasible": feasible,
                    "priority_score": score,
                    "reasons": reasons,
                }
            )

        ranked.sort(key=lambda x: (x["feasible"], x["assigned_to_me"], x["priority_score"]), reverse=True)
        return {
            "partner_verified": True,
            "vehicle_capacity_kg": veh_cap,
            "cold_chain_capable": cold_ok,
            "active_load_kg": round(active_load, 1),
            "remaining_capacity_kg": round(max(0.0, veh_cap - active_load), 1),
            "items": ranked,
        }

    async def optimize_multi_stop_route(
        self,
        db: Any,
        driver: Dict[str, Any],
        delivery_ids: List[str],
        travel_mode: str = "DRIVE",
    ) -> Dict[str, Any]:
        """Feature 4.2: Multi-pickup/multi-dropoff greedy route sequencing enforcing vehicle & cold-chain constraints."""
        delivs = await db["deliveries"].find({"id": {"$in": delivery_ids}}).to_list(length=20)
        if not delivs:
            return {"feasible": False, "error": "No matching deliveries found.", "stops": []}

        veh_cap = float(driver.get("vehicle_capacity_kg") or 300.0)
        cold_ok = bool(driver.get("cold_chain_certified", False) or driver.get("refrigeration_available", False))
        for d in delivs:
            if d.get("storage_requirement") in {"refrigerated", "frozen"} and not cold_ok:
                return {
                    "feasible": False,
                    "error": f"Delivery '{d.get('inventory_title')}' requires cold-chain certification.",
                    "stops": [],
                }

        # Build pending actions: pickup first (unless already collected/in_transit), then dropoff
        remaining_actions: List[Dict[str, Any]] = []
        picked_up_set = set()
        initial_load = 0.0
        for d in delivs:
            w = float(d.get("allocated_kg", 0.0))
            if d.get("status") in {"collected", "in_transit"}:
                picked_up_set.add(d["id"])
                initial_load += w
            else:
                remaining_actions.append(
                    {
                        "delivery_id": d["id"],
                        "action": "pickup",
                        "label": d.get("business_name", "Pickup"),
                        "title": d.get("inventory_title"),
                        "weight_kg": w,
                        "location": d["pickup_location"],
                    }
                )
            remaining_actions.append(
                {
                    "delivery_id": d["id"],
                    "action": "dropoff",
                    "label": d.get("organization_name", "Dropoff"),
                    "title": d.get("inventory_title"),
                    "weight_kg": w,
                    "location": d["dropoff_location"],
                }
            )

        raw_loc = driver.get("location") or {}
        if (
            isinstance(raw_loc.get("lat"), (int, float))
            and isinstance(raw_loc.get("lng"), (int, float))
            and not (abs(float(raw_loc["lat"])) < 0.0001 and abs(float(raw_loc["lng"])) < 0.0001)
        ):
            curr_loc = dict(raw_loc)
        elif delivs and delivs[0].get("pickup_location"):
            curr_loc = dict(delivs[0]["pickup_location"])
        else:
            curr_loc = {"lat": 0.0, "lng": 0.0}
        curr_load = initial_load
        stops: List[Dict[str, Any]] = []
        total_km = 0.0
        total_min = 0

        while remaining_actions:
            eligible = [
                a
                for a in remaining_actions
                if (a["action"] == "dropoff" and a["delivery_id"] in picked_up_set)
                or (a["action"] == "pickup" and curr_load + a["weight_kg"] <= veh_cap + 0.01)
            ]
            if not eligible:
                return {
                    "feasible": False,
                    "error": f"Vehicle capacity ({veh_cap} kg) exceeded before completing all pickups/dropoffs.",
                    "stops": stops,
                }

            # Use compute_route_matrix (Google Routes API v2 if configured, or Haversine estimate) for next stop
            matrix = await maps_service.compute_route_matrix(
                origin={"lat": float(curr_loc["lat"]), "lng": float(curr_loc["lng"])},
                destinations=[{"lat": float(a["location"]["lat"]), "lng": float(a["location"]["lng"])} for a in eligible],
                travel_mode=travel_mode,
            )
            best_idx = 0
            best_dist = float("inf")
            best_dur = 5
            for m in matrix:
                idx = int(m["destination_index"])
                # Prioritize dropoff slightly when carrying load or near equal distance
                adj = float(m["distance_km"]) * (0.85 if eligible[idx]["action"] == "dropoff" else 1.0)
                if adj < best_dist:
                    best_dist = adj
                    best_idx = idx
                    best_dur = int(m["duration_minutes"])

            chosen = eligible[best_idx]
            remaining_actions.remove(chosen)
            leg_km = float(next((m["distance_km"] for m in matrix if m["destination_index"] == best_idx), best_dist))
            total_km += leg_km
            total_min += best_dur

            if chosen["action"] == "pickup":
                picked_up_set.add(chosen["delivery_id"])
                curr_load += chosen["weight_kg"]
            else:
                curr_load = max(0.0, curr_load - chosen["weight_kg"])

            curr_loc = chosen["location"]
            stops.append(
                {
                    "sequence": len(stops) + 1,
                    "delivery_id": chosen["delivery_id"],
                    "action": chosen["action"],
                    "stop_name": chosen["label"],
                    "item": chosen["title"],
                    "weight_delta_kg": chosen["weight_kg"] if chosen["action"] == "pickup" else -chosen["weight_kg"],
                    "load_after_stop_kg": round(curr_load, 1),
                    "leg_distance_km": round(leg_km, 2),
                    "leg_eta_minutes": best_dur,
                    "location": chosen["location"],
                }
            )

        return {
            "feasible": True,
            "vehicle_capacity_kg": veh_cap,
            "total_distance_km": round(total_km, 2),
            "total_estimated_minutes": total_min,
            "route_source": matrix[0]["route_source"] if stops and matrix else "maps_service",
            "stops": stops,
        }

    async def log_temperature_reading(
        self,
        db: Any,
        delivery: Dict[str, Any],
        actor: Dict[str, Any],
        temperature_c: float,
        source: str,
        sensor_id: Optional[str],
        notes: Optional[str],
    ) -> Dict[str, Any]:
        """Feature 4.5: Cold-chain monitoring with category/storage policy checks and automatic violation alerting."""
        stor = str(delivery.get("storage_requirement", "ambient"))
        min_t, max_t = TEMP_POLICY_C.get(stor, (0.0, 26.0))
        in_range = min_t <= temperature_c <= max_t
        now = datetime.now(timezone.utc)

        rec = {
            "id": f"temp-{uuid.uuid4().hex[:10]}",
            "record_type": "temperature_reading",
            "lot_id": delivery.get("inventory_id"),
            "delivery_id": delivery["id"],
            "storage_requirement": stor,
            "temperature_c": round(float(temperature_c), 2),
            "policy_min_c": min_t,
            "policy_max_c": max_t,
            "in_range": in_range,
            "source": source,
            "sensor_id": sensor_id,
            "notes": notes,
            "recorded_by": actor["id"],
            "recorded_by_name": actor.get("organization_name") or actor.get("full_name"),
            "created_at": now,
        }
        await db["food_safety_records"].insert_one(dict(rec))
        await db["deliveries"].update_one(
            {"id": delivery["id"]},
            {
                "$set": {
                    "temperature_verified_c": round(float(temperature_c), 2),
                    "cold_chain_violation": (not in_range) or bool(delivery.get("cold_chain_violation", False)),
                    "updated_at": now,
                }
            },
        )

        violation_incident = None
        if not in_range:
            inc_id = f"fsinc-{uuid.uuid4().hex[:10]}"
            violation_incident = {
                "id": inc_id,
                "record_type": "safety_incident",
                "lot_id": delivery.get("inventory_id"),
                "delivery_id": delivery["id"],
                "incident_type": "temperature_violation",
                "severity": "critical" if stor in {"refrigerated", "frozen"} else "high",
                "description": (
                    f"Cold-chain excursion: {temperature_c}°C recorded for {stor} cargo "
                    f"(allowed {min_t}°C to {max_t}°C)."
                ),
                "status": "investigating",
                "quarantined": False,
                "reported_by": actor["id"],
                "recorded_by_name": actor.get("organization_name") or actor.get("full_name"),
                "created_at": now,
            }
            await db["food_safety_records"].insert_one(dict(violation_incident))
            await notification_service.notify_role(
                role="admin",
                notif_type="cold_chain_violation",
                title="Cold-chain temperature violation alert",
                message=f"'{delivery.get('inventory_title')}' recorded {temperature_c}°C (allowed {min_t}..{max_t}°C).",
                link_path="/dashboard/admin",
                entity_id=inc_id,
                db=db,
                persist=False,
            )
            await event_service.publish(
                event_type="safety.temp_violation",
                entity_id=delivery["id"],
                summary=f"Cold-chain excursion ({temperature_c}°C) logged on '{delivery.get('inventory_title')}'.",
                payload={"lot_id": delivery.get("inventory_id"), "temperature_c": temperature_c},
                actor_id=actor["id"],
                actor_role=actor["role"],
                target_user_ids=[u for u in [delivery.get("business_id"), delivery.get("organization_id")] if u],
                target_roles=["admin"],
                db=db,
                persist=False,
            )

        return {"reading": rec, "violation_incident": violation_incident}

    async def report_delivery_failure(
        self,
        db: Any,
        delivery: Dict[str, Any],
        actor: Dict[str, Any],
        reason: str,
        category: str,
        current_temp_c: Optional[float],
    ) -> Dict[str, Any]:
        """Feature 4.6: Preserves failed history, validates safety window, and recommends compatible verified backup partners/orgs."""
        now = datetime.now(timezone.utc)
        lot = await db["inventory_lots"].find_one({"id": delivery.get("inventory_id")})
        exp = _parse_utc((lot or {}).get("expires_at"))
        hours_left = round((exp - now).total_seconds() / 3600.0, 1) if exp else 0.0
        stor = str(delivery.get("storage_requirement", "ambient"))
        min_t, max_t = TEMP_POLICY_C.get(stor, (0.0, 26.0))
        temp_safe = current_temp_c is None or (min_t <= current_temp_c <= max_t)
        safe_to_recover = (
            bool(lot)
            and lot.get("status") != "quarantined"
            and hours_left >= 2.5
            and temp_safe
            and category != "spoilage_or_temp"
        )

        # Find verified compatible alternate drivers & backup verified recipients
        alt_drivers: List[Dict[str, Any]] = []
        alt_orgs: List[Dict[str, Any]] = []
        weight = float(delivery.get("allocated_kg", 0.0))

        if safe_to_recover:
            drivers = await db["users"].find({"role": "delivery_partner", "verified": True}).to_list(length=100)
            p_loc = delivery.get("pickup_location") or {}
            for d in drivers:
                if d["id"] == delivery.get("partner_id") or d.get("suspended") or d.get("availability_status") == "offline":
                    continue
                if float(d.get("vehicle_capacity_kg") or 0.0) < weight:
                    continue
                if stor in {"refrigerated", "frozen"} and not d.get("cold_chain_certified", False):
                    continue
                d_loc = d.get("location") or p_loc
                dist = round(haversine_km(float(p_loc.get("lat", 0)), float(p_loc.get("lng", 0)), float(d_loc.get("lat", 0)), float(d_loc.get("lng", 0))), 2)
                alt_drivers.append({"partner_id": d["id"], "partner_name": d["organization_name"], "deadhead_km": dist})
            alt_drivers.sort(key=lambda x: x["deadhead_km"])

            orgs = await db["users"].find({"role": "organization", "verified": True}).to_list(length=100)
            for o in orgs:
                if o["id"] == delivery.get("organization_id") or o.get("suspended"):
                    continue
                if not is_storage_compatible(stor, o.get("storage_capabilities", [])):
                    continue
                if float(o.get("daily_capacity_kg") or 100.0) < weight:
                    continue
                o_loc = o.get("location") or p_loc
                dist = round(haversine_km(float(p_loc.get("lat", 0)), float(p_loc.get("lng", 0)), float(o_loc.get("lat", 0)), float(o_loc.get("lng", 0))), 2)
                alt_orgs.append({"organization_id": o["id"], "organization_name": o["organization_name"], "distance_km": dist})
            alt_orgs.sort(key=lambda x: x["distance_km"])

        inc_id = f"dinc-{uuid.uuid4().hex[:10]}"
        incident_doc = {
            "id": inc_id,
            "delivery_id": delivery["id"],
            "allocation_id": delivery.get("allocation_id"),
            "lot_id": delivery.get("inventory_id"),
            "original_partner_id": delivery.get("partner_id"),
            "original_organization_id": delivery.get("organization_id"),
            "reason": reason,
            "category": category,
            "current_temperature_c": current_temp_c,
            "remaining_shelf_life_hours": hours_left,
            "safe_to_recover": safe_to_recover,
            "original_recipient_eligible": safe_to_recover and category != "recipient_unavailable",
            "recommended_drivers": alt_drivers[:5],
            "recommended_organizations": alt_orgs[:5],
            "recommended_strategy": (
                "quarantine"
                if not safe_to_recover
                else ("redirect_organization" if category == "recipient_unavailable" and alt_orgs else ("reassign_driver" if alt_drivers else "retry_original_recipient"))
            ),
            "requires_admin_approval": (not safe_to_recover) or category in {"spoilage_or_temp", "recipient_unavailable"},
            "status": "open",
            "reported_by": actor["id"],
            "reported_by_name": actor.get("organization_name") or actor.get("full_name"),
            "created_at": now,
            "updated_at": now,
        }
        await db["delivery_incidents"].insert_one(dict(incident_doc))
        await db["deliveries"].update_one(
            {"id": delivery["id"]},
            {
                "$set": {
                    "status": "failed",
                    "failure_reason": reason,
                    "failure_incident_id": inc_id,
                    "failed_at": now,
                    "updated_at": now,
                }
            },
        )
        await notification_service.notify_role(
            role="admin",
            notif_type="delivery_failed",
            title="Delivery failure requires recovery",
            message=f"Delivery '{delivery.get('inventory_title')}' failed ({category}): {reason}",
            link_path="/dashboard/admin",
            entity_id=inc_id,
            db=db,
            persist=False,
        )
        await event_service.publish(
            event_type="delivery.failed",
            entity_id=delivery["id"],
            summary=f"Delivery failed for '{delivery.get('inventory_title')}': {reason}",
            payload={"incident_id": inc_id, "safe_to_recover": safe_to_recover, "lot_id": delivery.get("inventory_id")},
            actor_id=actor["id"],
            actor_role=actor["role"],
            target_user_ids=[u for u in [delivery.get("business_id"), delivery.get("organization_id")] if u],
            target_roles=["admin"],
            db=db,
            persist=False,
        )
        return incident_doc

    async def compute_driver_performance(self, db: Any, driver_id: str) -> Dict[str, Any]:
        """Feature 4.7: Measurable driver reliability & cold-chain compliance metrics from real records."""
        delivs = await db["deliveries"].find({"partner_id": driver_id}).to_list(length=500)
        d_ids = [d["id"] for d in delivs]
        lot_ids = list({d.get("inventory_id") for d in delivs if d.get("inventory_id")})
        lots = await db["inventory_lots"].find({"id": {"$in": lot_ids}}).to_list(length=300) if lot_ids else []
        lot_map = {l["id"]: l for l in lots}

        custody = await db["custody_events"].find({"delivery_id": {"$in": d_ids}}).to_list(length=500) if d_ids else []
        temps = (
            await db["food_safety_records"]
            .find({"delivery_id": {"$in": d_ids}, "record_type": "temperature_reading"})
            .to_list(length=500)
            if d_ids
            else []
        )
        incidents = await db["delivery_incidents"].find({"original_partner_id": driver_id}).to_list(length=200)

        completed = [d for d in delivs if d.get("status") == "delivered"]
        on_time = 0
        for d in completed:
            del_dt = _parse_utc(d.get("delivered_at") or d.get("updated_at"))
            exp_dt = _parse_utc((lot_map.get(d.get("inventory_id")) or {}).get("expires_at"))
            if del_dt and (not exp_dt or del_dt <= exp_dt):
                on_time += 1

        in_range_temps = sum(1 for t in temps if t.get("in_range", False))
        verified_handovers = len({c["delivery_id"] for c in custody if c.get("stage") == "dropoff" and c.get("verified")})
        total_attempts = len(completed) + len(incidents)

        return {
            "total_deliveries_assigned": len(delivs),
            "completed_deliveries": len(completed),
            "failed_deliveries": len(incidents),
            "on_time_rate_pct": round((on_time / len(completed)) * 100.0, 1) if completed else 0.0,
            "pickup_reliability_pct": round((len(completed) / total_attempts) * 100.0, 1) if total_attempts else 100.0,
            "cold_chain_compliance_pct": round((in_range_temps / len(temps)) * 100.0, 1) if temps else 100.0,
            "temperature_readings_logged": len(temps),
            "verified_handovers": verified_handovers,
        }


logistics_intel_service = LogisticsIntelligenceService()

