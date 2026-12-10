"""Phase B (Features 2.1 - 2.5): Business Surplus Prediction, Smart Markdown vs Donation, Waste Analytics & Recovery Planner."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from app.ml.demand_forecaster import demand_forecaster
from app.ml.surplus_detector import surplus_detector
from app.services.maps_service import haversine_km

WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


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


class BusinessIntelligenceService:
    """Provides explainable surplus prediction, recovery recommendations, waste analytics, and scheduling."""

    async def record_sales_telemetry(
        self,
        db: Any,
        business_id: str,
        payload: Dict[str, Any],
    ) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        produced = float(payload["produced_kg"])
        sold = min(produced, float(payload["sold_kg"]))
        unsold = (
            float(payload["unsold_kg"])
            if payload.get("unsold_kg") is not None
            else round(max(0.0, produced - sold), 2)
        )
        cat_val = payload["category"].value if hasattr(payload["category"], "value") else str(payload["category"])
        doc = {
            "id": f"pred-{uuid.uuid4().hex[:10]}",
            "business_id": business_id,
            "category": cat_val,
            "day_of_week": int(payload["day_of_week"]),
            "day_name": WEEKDAY_NAMES[int(payload["day_of_week"]) % 7],
            "produced_kg": round(produced, 2),
            "sold_kg": round(sold, 2),
            "unsold_kg": round(unsold, 2),
            "recorded_date": payload.get("recorded_date") or now.strftime("%Y-%m-%d"),
            "notes": payload.get("notes"),
            "created_at": now,
        }
        await db["surplus_predictions"].insert_one(dict(doc))
        return doc

    async def compute_predictions(self, db: Any, business_id: str) -> Dict[str, Any]:
        """Feature 2.1: AI Surplus Predictor combining real sales logs & historical surplus lots transparently."""
        lots = await db["inventory_lots"].find({"business_id": business_id}).sort("created_at", -1).to_list(length=500)
        sales_docs = await db["surplus_predictions"].find({"business_id": business_id}).sort("created_at", -1).to_list(length=500)

        total_observations = len(lots) + len(sales_docs)
        if total_observations == 0:
            return {
                "confidence": "limited",
                "insufficient_data": True,
                "data_points_count": 0,
                "message": "No historical surplus lots or sales telemetry recorded yet. Log daily sales or list batches to generate evidence-backed predictions.",
                "predictions": [],
                "recurring_patterns": [],
            }

        # Group by (category, day_of_week) using real lots and real sales records
        buckets: Dict[tuple[str, int], Dict[str, Any]] = {}
        for s in sales_docs:
            key = (str(s["category"]), int(s["day_of_week"]))
            b = buckets.setdefault(key, {"samples": 0, "unsold_sum": 0.0, "produced_sum": 0.0, "lot_count": 0})
            b["samples"] += 1
            b["unsold_sum"] += float(s.get("unsold_kg", 0.0))
            b["produced_sum"] += float(s.get("produced_kg", 0.0))

        for l in lots:
            dt = _parse_utc(l.get("created_at")) or datetime.now(timezone.utc)
            key = (str(l["category"]), dt.weekday())
            b = buckets.setdefault(key, {"samples": 0, "unsold_sum": 0.0, "produced_sum": 0.0, "lot_count": 0})
            b["samples"] += 1
            b["lot_count"] += 1
            b["unsold_sum"] += float(l.get("quantity_kg", 0.0))
            b["produced_sum"] += float(l.get("historical_daily_turnover_kg") or l.get("quantity_kg", 0.0))

        predictions: List[Dict[str, Any]] = []
        recurring_patterns: List[Dict[str, Any]] = []

        for (cat, dow), b in buckets.items():
            samples = b["samples"]
            avg_unsold = round(b["unsold_sum"] / max(1, samples), 1)
            avg_prod = round(b["produced_sum"] / max(1, samples), 1)
            surplus_ratio = round(min(1.0, avg_unsold / max(avg_prod, 1.0)), 2)

            if samples >= 4 and len(sales_docs) >= 3:
                conf = "high"
                conf_score = min(0.92, round(0.65 + samples * 0.03, 2))
            elif samples >= 2:
                conf = "medium"
                conf_score = round(0.45 + samples * 0.06, 2)
            else:
                conf = "limited"
                conf_score = 0.28

            day_label = WEEKDAY_NAMES[dow % 7]
            reasons = [
                f"Observed {samples} record(s) for {cat.replace('_', ' ')} on {day_label}s with average {avg_unsold} kg surplus."
            ]
            if len(sales_docs) == 0:
                reasons.append("Based solely on surplus lot listings (no retail sales telemetry logged yet — confidence is limited).")

            if samples >= 2 and avg_unsold >= 8.0:
                recurring_patterns.append(
                    {
                        "category": cat,
                        "day_of_week": dow,
                        "day_name": day_label,
                        "occurrences": samples,
                        "avg_surplus_kg": avg_unsold,
                        "recommendation": (
                            f"Recurring {day_label} {cat.replace('_', ' ')} surplus (~{avg_unsold} kg). "
                            f"Consider trimming {day_label} batch production by {round(avg_unsold * 0.5, 1)} kg or scheduling pre-closing surplus listing."
                        ),
                    }
                )

            action = (
                f"Trim {day_label} production by ~{round(avg_unsold * 0.4, 1)} kg and open early donation window"
                if avg_unsold >= 15.0
                else f"Prepare early listing 4h before closing for ~{avg_unsold} kg {cat.replace('_', ' ')}"
            )
            predictions.append(
                {
                    "category": cat,
                    "day_of_week": dow,
                    "day_name": day_label,
                    "predicted_surplus_kg": avg_unsold,
                    "surplus_rate": surplus_ratio,
                    "confidence": conf,
                    "confidence_score": conf_score,
                    "sample_count": samples,
                    "reasons": reasons,
                    "recommended_action": action,
                }
            )

        predictions.sort(key=lambda x: (x["sample_count"], x["predicted_surplus_kg"]), reverse=True)
        overall_conf = (
            "high"
            if (len(sales_docs) >= 5 and len(lots) >= 5)
            else ("medium" if total_observations >= 4 else "limited")
        )
        return {
            "confidence": overall_conf,
            "insufficient_data": total_observations < 4 or len(sales_docs) == 0,
            "data_points_count": total_observations,
            "sales_records_count": len(sales_docs),
            "lot_records_count": len(lots),
            "message": (
                "Predictions incorporate recorded sales telemetry and surplus lot history."
                if len(sales_docs) >= 3
                else "Limited historical sales data: add daily sales/unsold records to unlock high-confidence production trimming insights."
            ),
            "predictions": predictions[:12],
            "recurring_patterns": recurring_patterns[:6],
        }

    async def recommend_lot_action(self, db: Any, lot: Dict[str, Any]) -> Dict[str, Any]:
        """Feature 2.2: Smart Markdown vs Donation Recommendation respecting strict food-safety rules."""
        ml_eval = surplus_detector.validate_and_analyze(lot)
        hours_left = float(ml_eval.get("hours_until_expiry", 0.0))
        qty_total = float(lot.get("quantity_kg", 0.0))

        active_allocs = await db["allocations"].find(
            {"inventory_id": lot["id"], "status": {"$in": ["proposed", "accepted", "awaiting_safety_approval", "confirmed", "in_delivery", "delivered"]}}
        ).to_list(length=200)
        allocated_kg = sum(float(a.get("allocated_kg", 0.0)) for a in active_allocs)
        recoverable_kg = round(max(0.0, qty_total - allocated_kg), 2)

        # Hard Food Safety Gate: AI NEVER overrides unsafe/expired/quarantined food
        if lot.get("status") == "quarantined" or not ml_eval.get("is_eligible", False):
            return {
                "lot_id": lot["id"],
                "title": lot.get("title"),
                "recommended_action": "non_human_recovery",
                "action_label": "Route to Non-Human Recovery (Compost / Biogas / Animal Feed)",
                "reason": "; ".join(ml_eval.get("quality_risk_flags") or ["Lot failed food safety, quarantine, or expiry rules."]),
                "urgency": "critical",
                "recoverable_kg": recoverable_kg,
                "estimated_time_window_hours": 0.0,
                "safety_status": "quarantined" if lot.get("status") == "quarantined" else ml_eval.get("safety_status"),
                "food_safety_blocked_human_consumption": True,
                "nearby_compatible_demand_kg": 0.0,
                "available_couriers_count": 0,
            }

        # Evaluate real nearby demand and verified courier capacity
        orgs = await db["users"].find({"role": "organization", "verified": True}).to_list(length=300)
        drivers = await db["users"].find({"role": "delivery_partner", "verified": True}).to_list(length=200)
        p_loc = lot.get("pickup_location") or {}
        lat1, lng1 = float(p_loc.get("lat", 0.0)), float(p_loc.get("lng", 0.0))
        stor = str(lot.get("storage_requirement", "ambient"))

        nearby_demand_kg = 0.0
        for org in orgs:
            caps = org.get("storage_capabilities") or []
            if stor not in caps and not (stor == "ambient" and ("dry_bulk" in caps or "refrigerated" in caps)):
                continue
            o_loc = org.get("location") or {}
            dist = haversine_km(lat1, lng1, float(o_loc.get("lat", 0.0)), float(o_loc.get("lng", 0.0)))
            if dist <= 50.0:
                fcast = demand_forecaster.predict_organization_demand(org, category=str(lot["category"]))
                nearby_demand_kg += float(fcast["remaining_capacity_kg"])

        compatible_drivers = 0
        for drv in drivers:
            if drv.get("availability_status") == "offline":
                continue
            if float(drv.get("vehicle_capacity_kg") or 0.0) < max(5.0, recoverable_kg):
                continue
            if stor in {"refrigerated", "frozen"} and not drv.get("cold_chain_certified", False):
                continue
            compatible_drivers += 1

        urgency = "critical" if hours_left <= 12 else ("high" if hours_left <= 28 else "moderate")

        if recoverable_kg <= 0.2:
            action = "hold_for_match"
            label = "Fully Allocated — Monitor Handoff"
            reason = "Available batch quantity is already allocated across recipient organizations."
            window = round(min(hours_left, 12.0), 1)
        elif nearby_demand_kg >= recoverable_kg * 0.6 and compatible_drivers > 0 and (hours_left <= 24 or stor in {"refrigerated", "frozen"}):
            action = "redistribute_to_orgs"
            label = "Redistribute to Eligible Organizations"
            reason = (
                f"Strong compatible demand nearby ({round(nearby_demand_kg, 1)} kg) with {compatible_drivers} verified courier(s) "
                f"and {hours_left:.1f}h shelf life remaining."
            )
            window = float(ml_eval.get("recommended_rescue_window_hours", 6.0))
        elif hours_left >= 20.0 and stor in {"ambient", "dry_bulk", "bakery"} and nearby_demand_kg < recoverable_kg * 0.4:
            action = "discount_quick_sale"
            label = "Discount for Quick Sale (30–50% Markdown)"
            reason = (
                f"Shelf life ({hours_left:.1f}h) permits retail markdown first; local NGO absorption capacity "
                f"is {round(nearby_demand_kg, 1)} kg vs {recoverable_kg} kg available."
            )
            window = round(min(hours_left * 0.4, 18.0), 1)
        elif hours_left >= 18.0 and not ml_eval.get("requires_safety_approval", False) and compatible_drivers == 0:
            action = "hold_for_match"
            label = "Hold Safely for Next Courier / Intake Window"
            reason = (
                f"Safe storage validated with {hours_left:.1f}h remaining while awaiting compatible verified transport."
            )
            window = round(min(hours_left * 0.35, 12.0), 1)
        elif nearby_demand_kg > 0:
            action = "redistribute_to_orgs"
            label = "Redistribute to Eligible Organizations"
            reason = f"Prioritize donation due to {hours_left:.1f}h expiry window and {round(nearby_demand_kg, 1)} kg community demand."
            window = float(ml_eval.get("recommended_rescue_window_hours", 6.0))
        else:
            action = "discount_quick_sale" if hours_left > 6.0 else "non_human_recovery"
            label = "Discount for Quick Sale" if hours_left > 6.0 else "Route to Non-Human Recovery"
            reason = (
                "No compatible recipient capacity or transport within safe rescue corridor; recover via store discount."
                if hours_left > 6.0
                else "Insufficient time to match & transport safely before expiry."
            )
            window = round(max(1.0, hours_left * 0.4), 1)

        return {
            "lot_id": lot["id"],
            "title": lot.get("title"),
            "recommended_action": action,
            "action_label": label,
            "reason": reason,
            "urgency": urgency,
            "recoverable_kg": recoverable_kg,
            "estimated_time_window_hours": window,
            "safety_status": ml_eval.get("safety_status"),
            "food_safety_blocked_human_consumption": False,
            "nearby_compatible_demand_kg": round(nearby_demand_kg, 1),
            "available_couriers_count": compatible_drivers,
        }

    async def recommend_all_lots(self, db: Any, business_id: str) -> Dict[str, Any]:
        lots = await db["inventory_lots"].find(
            {"business_id": business_id, "status": {"$ne": "completed"}}
        ).sort("expires_at", 1).to_list(length=100)
        recs = [await self.recommend_lot_action(db, l) for l in lots]
        return {"items": recs, "total": len(recs)}

    async def compute_waste_analytics(
        self,
        db: Any,
        business_id: str,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Feature 2.4: Waste Pattern Intelligence across real lots and delivered allocations."""
        lots = await db["inventory_lots"].find({"business_id": business_id}).sort("created_at", 1).to_list(length=1000)
        allocs = await db["allocations"].find({"business_id": business_id}).to_list(length=2000)

        s_dt = _parse_utc(start_date)
        e_dt = _parse_utc(end_date)
        if e_dt and len(str(end_date or "")) <= 10:
            e_dt = e_dt + timedelta(days=1)

        filtered_lots = []
        for l in lots:
            c_dt = _parse_utc(l.get("created_at"))
            if s_dt and c_dt and c_dt < s_dt:
                continue
            if e_dt and c_dt and c_dt >= e_dt:
                continue
            filtered_lots.append(l)

        delivered_by_lot: Dict[str, float] = {}
        allocated_by_lot: Dict[str, float] = {}
        for a in allocs:
            lid = a.get("inventory_id")
            if not lid or a.get("status") == "declined":
                continue
            allocated_by_lot[lid] = allocated_by_lot.get(lid, 0.0) + float(a.get("allocated_kg", 0.0))
            if a.get("status") == "delivered":
                delivered_by_lot[lid] = delivered_by_lot.get(lid, 0.0) + float(a.get("allocated_kg", 0.0))

        total_listed_kg = 0.0
        total_delivered_kg = 0.0
        total_unrecovered_kg = 0.0
        by_category: Dict[str, Dict[str, float]] = {}
        by_weekday: Dict[str, float] = {d: 0.0 for d in WEEKDAY_NAMES}
        trend_by_date: Dict[str, Dict[str, float]] = {}

        for l in filtered_lots:
            qty = float(l.get("quantity_kg", 0.0))
            deliv = min(qty, delivered_by_lot.get(l["id"], 0.0))
            unrec = (
                max(0.0, qty - deliv)
                if l.get("status") in {"expired", "blocked_unsafe", "quarantined"}
                else 0.0
            )
            total_listed_kg += qty
            total_delivered_kg += deliv
            total_unrecovered_kg += unrec

            cat = str(l.get("category", "groceries"))
            c_entry = by_category.setdefault(cat, {"listed_kg": 0.0, "delivered_kg": 0.0, "unrecovered_kg": 0.0})
            c_entry["listed_kg"] += qty
            c_entry["delivered_kg"] += deliv
            c_entry["unrecovered_kg"] += unrec

            c_dt = _parse_utc(l.get("created_at")) or datetime.now(timezone.utc)
            by_weekday[WEEKDAY_NAMES[c_dt.weekday()]] += qty
            d_key = c_dt.strftime("%Y-%m-%d")
            t_entry = trend_by_date.setdefault(d_key, {"date": d_key, "listed_kg": 0.0, "delivered_kg": 0.0, "unrecovered_kg": 0.0})
            t_entry["listed_kg"] += qty
            t_entry["delivered_kg"] += deliv
            t_entry["unrecovered_kg"] += unrec

        recovery_rate = round((total_delivered_kg / total_listed_kg) * 100.0, 1) if total_listed_kg > 0 else 0.0
        wasted_cats = sorted(
            [
                {
                    "category": k,
                    "listed_kg": round(v["listed_kg"], 1),
                    "delivered_kg": round(v["delivered_kg"], 1),
                    "unrecovered_kg": round(v["unrecovered_kg"], 1),
                }
                for k, v in by_category.items()
            ],
            key=lambda x: (x["unrecovered_kg"], x["listed_kg"]),
            reverse=True,
        )
        repeated_days = sorted(
            [{"day": k, "surplus_kg": round(v, 1)} for k, v in by_weekday.items() if v > 0],
            key=lambda x: x["surplus_kg"],
            reverse=True,
        )

        planning_recs: List[str] = []
        if wasted_cats and wasted_cats[0]["unrecovered_kg"] > 0:
            top = wasted_cats[0]
            planning_recs.append(
                f"Prioritize earlier listing for '{top['category'].replace('_', ' ')}' ({top['unrecovered_kg']} kg unrecovered)."
            )
        if repeated_days:
            peak = repeated_days[0]
            planning_recs.append(
                f"{peak['day']} accounts for peak surplus volume ({peak['surplus_kg']} kg); schedule proactive prep cuts or auto-matching."
            )
        if not planning_recs:
            planning_recs.append("Maintain current cold-chain & early listing cadence; log daily sales to unlock finer waste prevention insights.")

        return {
            "total_lots": len(filtered_lots),
            "total_listed_kg": round(total_listed_kg, 1),
            "total_delivered_kg": round(total_delivered_kg, 1),
            "total_unrecovered_kg": round(total_unrecovered_kg, 1),
            "recovery_rate_pct": recovery_rate,
            "frequently_wasted_categories": wasted_cats,
            "repeated_surplus_days": repeated_days,
            "quantity_trends": sorted(trend_by_date.values(), key=lambda x: x["date"])[-14:],
            "recommendations": planning_recs,
        }

    async def compute_recovery_plan(self, db: Any, business_id: str) -> Dict[str, Any]:
        """Feature 2.5: Automated Recovery Planner estimating optimal listing lead times & transport feasibility."""
        lots = await db["inventory_lots"].find(
            {"business_id": business_id, "status": {"$in": ["listed", "analyzed", "partially_allocated", "matched"]}}
        ).sort("expires_at", 1).to_list(length=50)
        reqs = await db["surplus_requests"].find({"business_id": business_id}).to_list(length=300)
        drivers = await db["users"].find({"role": "delivery_partner", "verified": True}).to_list(length=100)

        # Calculate real observed average response time (hours) from requests/decisions if present
        response_hours: List[float] = []
        for r in reqs:
            c_dt = _parse_utc(r.get("created_at"))
            d_dt = _parse_utc(r.get("decided_at"))
            if c_dt and d_dt and d_dt >= c_dt:
                response_hours.append((d_dt - c_dt).total_seconds() / 3600.0)
        avg_response_hrs = round(sum(response_hours) / len(response_hours), 1) if response_hours else 2.5

        plans: List[Dict[str, Any]] = []
        now = datetime.now(timezone.utc)
        for lot in lots:
            exp = _parse_utc(lot.get("expires_at"))
            if not exp:
                continue
            hours_left = round((exp - now).total_seconds() / 3600.0, 1)
            if hours_left <= 0:
                continue
            stor = str(lot.get("storage_requirement", "ambient"))
            compat_drivers = sum(
                1
                for d in drivers
                if d.get("availability_status") != "offline"
                and (stor not in {"refrigerated", "frozen"} or d.get("cold_chain_certified", False))
            )
            transit_buffer_hrs = 2.0 if stor in {"refrigerated", "frozen"} else 1.5
            lead_needed_hrs = round(avg_response_hrs + transit_buffer_hrs, 1)
            optimal_list_at = exp - timedelta(hours=min(hours_left, max(lead_needed_hrs * 1.6, 6.0)))
            actionable_now = hours_left <= lead_needed_hrs * 2.2 or lot.get("status") in {"listed", "analyzed"}
            plans.append(
                {
                    "lot_id": lot["id"],
                    "title": lot.get("title"),
                    "category": lot.get("category"),
                    "quantity_kg": float(lot.get("quantity_kg", 0.0)),
                    "hours_until_expiry": hours_left,
                    "avg_response_latency_hours": avg_response_hrs,
                    "recommended_lead_hours": lead_needed_hrs,
                    "optimal_list_time": optimal_list_at.isoformat(),
                    "compatible_couriers_available": compat_drivers,
                    "ready_for_matching": actionable_now and compat_drivers > 0,
                    "guidance": (
                        f"Coordinate now: ~{lead_needed_hrs}h needed for confirmation + {stor.replace('_', ' ')} pickup "
                        f"({compat_drivers} verified driver(s) ready)."
                        if actionable_now
                        else f"Schedule automated match release at {optimal_list_at.strftime('%Y-%m-%d %H:%M UTC')}."
                    ),
                }
            )
        return {
            "avg_observed_response_hours": avg_response_hrs,
            "response_samples_count": len(response_hours),
            "plans": plans,
        }


business_intel_service = BusinessIntelligenceService()

