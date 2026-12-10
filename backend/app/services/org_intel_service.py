"""Phase B (Features 3.1, 3.2, 3.4, 3.5, 3.6): Organization Demand Planner, Compatibility, Emergency Requests, Stock & Distribution."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from app.ml.surplus_detector import surplus_detector
from app.services.event_service import event_service
from app.services.matching_engine import is_storage_compatible
from app.services.notification_service import notification_service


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


class OrganizationIntelligenceService:
    """Manages community demand planning, food compatibility, emergency requests, and stock distribution."""

    async def get_demand_plan(self, db: Any, org_user: Dict[str, Any]) -> Dict[str, Any]:
        org_id = org_user["id"]
        profile = await db["organization_demand_profiles"].find_one({"organization_id": org_id})
        stock_docs = await db["organization_stock"].find({"organization_id": org_id}).to_list(length=500)
        past_allocs = await db["allocations"].find({"organization_id": org_id, "status": {"$ne": "declined"}}).to_list(length=500)
        past_reqs = await db["surplus_requests"].find({"organization_id": org_id}).to_list(length=500)

        active_stock_kg = round(sum(float(s.get("remaining_kg", 0.0)) for s in stock_docs), 2)
        if not profile:
            daily_cap = float(org_user.get("daily_capacity_kg") or 120.0)
            return {
                "profile_configured": False,
                "preliminary": True,
                "data_basis_note": "Demand profile has not been configured yet; showing preliminary capacity-based baseline.",
                "profile": None,
                "current_demand_kg": round(daily_cap * 0.65, 1),
                "available_stock_kg": active_stock_kg,
                "projected_shortage_kg": round(max(0.0, daily_cap * 0.65 - active_stock_kg), 1),
                "priority_categories": org_user.get("preferred_categories") or ["prepared_meals", "produce"],
                "recommended_surplus_requirements": "Configure beneficiary count and daily meals to generate accurate demand targets.",
            }

        beneficiaries = int(profile.get("beneficiaries_count", 0))
        daily_meals = int(profile.get("daily_meal_requirements", 0))
        # ~0.4 kg food weight per standard community meal
        estimated_daily_need_kg = round(max(beneficiaries * 0.45, daily_meals * 0.40), 1)
        declared_stock = float(profile.get("current_stock_kg", 0.0))
        effective_stock = round(max(declared_stock, active_stock_kg), 1)
        projected_shortage = round(max(0.0, estimated_daily_need_kg - effective_stock), 1)
        preliminary = (len(past_allocs) + len(past_reqs)) < 3

        req_cats = profile.get("required_categories") or ["prepared_meals", "produce"]
        return {
            "profile_configured": True,
            "preliminary": preliminary,
            "data_basis_note": (
                "Estimates are preliminary until >=3 allocation/intake cycles are observed."
                if preliminary
                else f"Grounded on {len(past_allocs)} allocation(s) and {beneficiaries} beneficiaries."
            ),
            "profile": {k: v for k, v in profile.items() if k != "_id"},
            "current_demand_kg": estimated_daily_need_kg,
            "available_stock_kg": effective_stock,
            "projected_shortage_kg": projected_shortage,
            "priority_categories": req_cats,
            "recommended_surplus_requirements": (
                f"Prioritize {projected_shortage} kg across {', '.join(c.replace('_', ' ') for c in req_cats[:3])}."
                if projected_shortage > 0
                else "Current stock covers today's estimated meal demand."
            ),
        }

    async def evaluate_lot_compatibility(
        self,
        db: Any,
        org_user: Dict[str, Any],
        lot: Dict[str, Any],
        active_allocated_kg: float = 0.0,
    ) -> Dict[str, Any]:
        """Feature 3.2: Evaluates storage, dietary, prep facility, capacity & independent safety compatibility."""
        profile = await db["organization_demand_profiles"].find_one({"organization_id": org_user["id"]})
        ml_eval = surplus_detector.validate_and_analyze(lot)
        reasons: List[str] = []
        blockers: List[str] = []

        # 1. Independent Food Safety Check (AI cannot override)
        if lot.get("status") == "quarantined" or not ml_eval.get("is_eligible", False):
            blockers.append("Fails food safety, quarantine, or shelf-life rules.")

        # 2. Storage Capability Check
        stor = str(lot.get("storage_requirement", "ambient"))
        caps = org_user.get("storage_capabilities") or []
        storage_ok = is_storage_compatible(stor, caps)
        if storage_ok:
            reasons.append(f"Compatible {stor.replace('_', ' ')} storage available.")
        else:
            blockers.append(f"Requires {stor.replace('_', ' ')} storage not supported by organization.")

        # 3. Capacity Check
        daily_cap = float((profile or {}).get("storage_capacity_kg") or org_user.get("daily_capacity_kg") or 120.0)
        free_cap = round(max(0.0, daily_cap - active_allocated_kg), 1)
        if free_cap >= 2.0:
            reasons.append(f"{free_cap} kg daily receiving capacity open.")
        else:
            blockers.append("Daily receiving capacity is full.")

        # 4. Dietary Restrictions Check
        restrictions = [str(r).strip().lower() for r in ((profile or {}).get("dietary_restrictions") or []) if r]
        allergens = [str(a).strip().lower() for a in (lot.get("allergens") or []) if a]
        title_desc = f"{lot.get('title', '')} {lot.get('description', '')}".lower()
        diet_conflicts: List[str] = []
        for res in restrictions:
            core = res.removesuffix("_free").removesuffix("-free").removeprefix("no_").removeprefix("no-")
            if any(core in al or al in core for al in allergens if core) or (core and core in title_desc):
                diet_conflicts.append(res)
        if diet_conflicts:
            blockers.append(f"Dietary conflict with restriction(s): {', '.join(diet_conflicts)}.")
        elif restrictions:
            reasons.append("No conflict with declared dietary restrictions.")

        # 5. Category & Preparation Fit
        req_cats = (profile or {}).get("required_categories") or []
        cat_match = not req_cats or lot.get("category") in req_cats
        if req_cats:
            if cat_match:
                reasons.append(f"Matches required category '{str(lot.get('category')).replace('_', ' ')}'.")
            else:
                reasons.append(f"Category '{str(lot.get('category')).replace('_', ' ')}' is outside primary priority list.")

        prep_facs = [str(f).lower() for f in ((profile or {}).get("preparation_facilities") or [])]
        if lot.get("category") == "prepared_meals" and prep_facs and not any(
            k in " ".join(prep_facs) for k in ("kitchen", "reheat", "oven", "serving", "fridge")
        ):
            reasons.append("Prepared meals may require warming/serving setup.")

        compatible = len(blockers) == 0
        return {
            "lot_id": lot["id"],
            "title": lot.get("title"),
            "category": lot.get("category"),
            "storage_requirement": stor,
            "remaining_kg": float(lot.get("remaining_kg") or lot.get("quantity_kg") or 0.0),
            "compatible": compatible,
            "suitability_label": "Suitable" if (compatible and cat_match) else ("Compatible (Secondary)" if compatible else "Unsuitable"),
            "reasons": reasons,
            "blockers": blockers,
            "safety_status": ml_eval.get("safety_status"),
        }

    async def list_stock_ledger(self, db: Any, organization_id: str) -> Dict[str, Any]:
        """Feature 3.5: Organization received stock & expiry monitor without double counting distributed kg."""
        items = await db["organization_stock"].find({"organization_id": organization_id}).sort("expires_at", 1).to_list(length=500)
        now = datetime.now(timezone.utc)
        total_received = 0.0
        total_distributed = 0.0
        total_remaining = 0.0
        expiring_soon_count = 0
        out: List[Dict[str, Any]] = []

        for doc in items:
            rec_kg = float(doc.get("received_kg", 0.0))
            dist_kg = float(doc.get("distributed_kg", 0.0))
            rem_kg = round(max(0.0, rec_kg - dist_kg), 2)
            total_received += rec_kg
            total_distributed += dist_kg
            total_remaining += rem_kg

            exp = _parse_utc(doc.get("expires_at"))
            hrs_left = round((exp - now).total_seconds() / 3600.0, 1) if exp else None
            expiry_alert = "normal"
            if hrs_left is not None and rem_kg > 0:
                if hrs_left <= 0:
                    expiry_alert = "expired"
                elif hrs_left <= 24:
                    expiry_alert = "urgent_24h"
                    expiring_soon_count += 1
                elif hrs_left <= 72:
                    expiry_alert = "soon_72h"
                    expiring_soon_count += 1

            cleaned = {k: v for k, v in doc.items() if k != "_id"}
            cleaned["remaining_kg"] = rem_kg
            cleaned["hours_until_expiry"] = hrs_left
            cleaned["expiry_alert"] = expiry_alert
            out.append(cleaned)

        return {
            "summary": {
                "total_received_kg": round(total_received, 1),
                "total_distributed_kg": round(total_distributed, 1),
                "total_available_remaining_kg": round(total_remaining, 1),
                "expiring_soon_count": expiring_soon_count,
            },
            "items": out,
        }


org_intel_service = OrganizationIntelligenceService()

