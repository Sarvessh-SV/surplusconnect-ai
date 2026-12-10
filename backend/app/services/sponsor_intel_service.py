"""Phase D (Features 5.1 - 5.6): Impact-Based Sponsorship, AI Recommendations, Multi-Stage Impact, Reports & Recurring Plans."""

from __future__ import annotations

import csv
import io
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from app.config import get_settings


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


class SponsorIntelligenceService:
    """Computes verified sponsor impact stages, transparent campaign rankings, collaborative splits & reports."""

    async def recommend_campaigns(
        self,
        db: Any,
        objective: Optional[str] = None,
        organization_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Feature 5.1 & 5.2: Ranks open campaigns by urgency, demand need, funding gap, and transport feasibility."""
        campaigns = await db["funding_campaigns"].find({"status": "open"}).to_list(length=300)
        lot_ids = list({c.get("inventory_id") for c in campaigns if c.get("inventory_id")})
        alloc_ids = list({c.get("allocation_id") for c in campaigns if c.get("allocation_id")})

        lots = await db["inventory_lots"].find({"id": {"$in": lot_ids}}).to_list(length=300) if lot_ids else []
        allocs = await db["allocations"].find({"id": {"$in": alloc_ids}}).to_list(length=300) if alloc_ids else []
        txns = await db["transactions"].find(
            {"campaign_id": {"$in": [c["id"] for c in campaigns]}, "type": "sponsor_contribution", "status": "COMPLETED"}
        ).to_list(length=500) if campaigns else []
        drivers_count = await db["users"].count_documents({"role": "delivery_partner", "verified": True})

        lot_map = {l["id"]: l for l in lots}
        alloc_map = {a["id"]: a for a in allocs}
        contributors_by_camp: Dict[str, List[Dict[str, Any]]] = {}
        for t in txns:
            cid = t.get("campaign_id")
            if cid:
                contributors_by_camp.setdefault(cid, []).append(
                    {"payer_name": t.get("payer_name", "Sponsor"), "amount_usd": float(t.get("amount_usd", 0.0))}
                )

        now = datetime.now(timezone.utc)
        recs: List[Dict[str, Any]] = []
        for c in campaigns:
            if organization_id and c.get("organization_id") != organization_id:
                continue
            lot = lot_map.get(c.get("inventory_id"), {})
            if lot.get("status") == "quarantined":
                continue
            alloc = alloc_map.get(c.get("allocation_id"), {})
            req_usd = float(c.get("required_amount_usd", 0.0))
            funded_usd = float(c.get("funded_amount_usd", 0.0))
            gap_usd = round(max(0.0, req_usd - funded_usd), 2)
            if gap_usd <= 0.01:
                continue

            exp = _parse_utc(lot.get("expires_at"))
            hours_left = round((exp - now).total_seconds() / 3600.0, 1) if exp else 24.0
            if hours_left <= 0:
                continue

            urg = float(c.get("urgency_score", 70.0))
            gap_ratio = gap_usd / max(req_usd, 1.0)
            exp_pts = max(0.0, 40.0 * (1.0 - min(hours_left, 48.0) / 48.0))
            obj_bonus = 0.0
            if objective == "urgent_requirements" and (hours_left <= 18.0 or urg >= 80.0):
                obj_bonus = 12.0
            elif objective == "support_organization" and organization_id == c.get("organization_id"):
                obj_bonus = 15.0
            elif objective == "transportation_costs" and float(c.get("distance_km", 0.0)) > 10.0:
                obj_bonus = 10.0
            elif objective == "food_redistribution":
                obj_bonus = min(10.0, float(c.get("allocated_kg", 0.0)) / 10.0)

            has_transport = bool(alloc.get("recommended_partner")) or drivers_count > 0
            score = round(min(99.5, exp_pts + (urg * 0.35) + (1.0 - gap_ratio) * 15.0 + obj_bonus + (5.0 if has_transport else 0.0)), 1)

            reasons = [
                f"{hours_left}h remaining shelf life with {urg:.0f}/100 community urgency.",
                f"Funding gap ${gap_usd:.2f} of ${req_usd:.2f} ({c.get('allocated_kg', 0)} kg rescue).",
                "Verified delivery partner coverage available." if has_transport else "Awaiting verified courier match.",
            ]
            contribs = contributors_by_camp.get(c["id"], [])
            recs.append(
                {
                    "campaign": {k: v for k, v in c.items() if k != "_id"},
                    "recommendation_score": score,
                    "remaining_gap_usd": gap_usd,
                    "hours_until_expiry": hours_left,
                    "transport_feasible": has_transport,
                    "collaborative_contributors_count": len(contribs),
                    "collaborative_contributors": contribs,
                    "reasons": reasons,
                }
            )

        recs.sort(key=lambda r: r["recommendation_score"], reverse=True)
        return {"objective": objective or "all", "items": recs, "total": len(recs)}

    async def compute_impact_tracker(
        self,
        db: Any,
        sponsor_id: str,
        is_admin: bool = False,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Feature 5.3: Strictly separates Funded, Allocated, Delivered, and Recipient-Confirmed metrics."""
        txn_query: Dict[str, Any] = {"type": "sponsor_contribution", "status": "COMPLETED"}
        if not is_admin:
            txn_query["payer_id"] = sponsor_id
        all_txns = await db["transactions"].find(txn_query).sort("created_at", -1).to_list(length=1000)

        s_dt = _parse_utc(start_date)
        e_dt = _parse_utc(end_date)
        if e_dt and len(str(end_date or "")) <= 10:
            e_dt = e_dt + timedelta(days=1)

        txns = []
        for t in all_txns:
            dt = _parse_utc(t.get("created_at"))
            if s_dt and dt and dt < s_dt:
                continue
            if e_dt and dt and dt >= e_dt:
                continue
            txns.append(t)

        camp_ids = list({t.get("campaign_id") for t in txns if t.get("campaign_id")})
        alloc_ids = list({t.get("allocation_id") for t in txns if t.get("allocation_id")})

        camps = await db["funding_campaigns"].find({"id": {"$in": camp_ids}}).to_list(length=500) if camp_ids else []
        allocs = await db["allocations"].find({"id": {"$in": alloc_ids}}).to_list(length=500) if alloc_ids else []
        delivs = await db["deliveries"].find({"allocation_id": {"$in": alloc_ids}}).to_list(length=500) if alloc_ids else []
        custody = (
            await db["custody_events"]
            .find({"allocation_id": {"$in": alloc_ids}, "stage": "dropoff", "verified": True})
            .to_list(length=500)
            if alloc_ids
            else []
        )

        alloc_map = {a["id"]: a for a in allocs}
        deliv_map = {d["allocation_id"]: d for d in delivs if d.get("allocation_id")}
        verified_custody_allocs = {c["allocation_id"] for c in custody if c.get("allocation_id")}

        total_contributed_usd = round(sum(float(t.get("amount_usd", 0.0)) for t in txns), 2)
        funded_amount_allocated_usd = 0.0
        funded_kg = 0.0
        allocated_kg = 0.0
        delivered_kg = 0.0
        recipient_confirmed_kg = 0.0
        delivered_count = 0
        recipient_confirmed_count = 0

        breakdown: List[Dict[str, Any]] = []
        for c in camps:
            aid = c.get("allocation_id")
            alloc = alloc_map.get(aid, {})
            deliv = deliv_map.get(aid, {})
            kg = float(c.get("allocated_kg", 0.0))
            funded_kg += kg
            if c.get("status") == "funded":
                funded_amount_allocated_usd += float(c.get("funded_amount_usd", 0.0))

            is_allocated = alloc.get("status") in {"accepted", "confirmed", "in_delivery", "delivered"}
            is_delivered = deliv.get("status") == "delivered"
            is_recipient_confirmed = bool(
                deliv.get("recipient_receipt_confirmed", False) or aid in verified_custody_allocs
            )

            if is_allocated:
                allocated_kg += kg
            if is_delivered:
                delivered_kg += kg
                delivered_count += 1
            if is_recipient_confirmed:
                confirmed_weight = float(deliv.get("recipient_confirmed_kg") or deliv.get("delivered_kg") or kg)
                recipient_confirmed_kg += confirmed_weight
                recipient_confirmed_count += 1

            stage = (
                "recipient_confirmed"
                if is_recipient_confirmed
                else ("delivered" if is_delivered else ("allocated" if is_allocated else "funded"))
            )
            breakdown.append(
                {
                    "campaign_id": c["id"],
                    "title": c.get("title"),
                    "organization_name": c.get("organization_name"),
                    "required_amount_usd": float(c.get("required_amount_usd", 0.0)),
                    "campaign_funded_usd": float(c.get("funded_amount_usd", 0.0)),
                    "campaign_status": c.get("status"),
                    "allocated_kg": kg,
                    "lifecycle_stage": stage,
                    "delivery_status": deliv.get("status", "pending"),
                    "recipient_confirmed": is_recipient_confirmed,
                }
            )

        return {
            "reporting_period": {"start_date": start_date or "all_time", "end_date": end_date or "present"},
            "metrics": {
                "total_contribution_usd": total_contributed_usd,
                "amount_allocated_usd": round(funded_amount_allocated_usd, 2),
                "campaigns_supported": len(camps),
                "food_funded_kg": round(funded_kg, 1),
                "food_allocated_kg": round(allocated_kg, 1),
                "food_delivered_kg": round(delivered_kg, 1),
                "recipient_confirmed_kg": round(recipient_confirmed_kg, 1),
                "deliveries_completed": delivered_count,
                "recipient_confirmations": recipient_confirmed_count,
                "verified_meals_equivalent": int(round(recipient_confirmed_kg * 2.5)),
                "estimated_co2e_avoided_kg": round(delivered_kg * 2.5, 1),
            },
            "methodology": (
                "Funded, Allocated, Delivered, and Recipient-Confirmed weights are tracked independently. "
                "Verified meals (2.5 meals/kg) count ONLY recipient-confirmed handovers; CO2e estimate uses 2.5 kg CO2e/kg (EPA/WRAP baseline) on physically delivered volume."
            ),
            "campaigns": breakdown,
            "transactions": [{k: v for k, v in t.items() if k != "_id"} for t in txns],
        }

    def render_csv_report(self, report: Dict[str, Any]) -> str:
        buf = io.StringIO()
        writer = csv.writer(buf)
        m = report["metrics"]
        writer.writerow(["SurplusConnect AI Corporate Impact Report"])
        writer.writerow(["Reporting Period", report["reporting_period"]["start_date"], report["reporting_period"]["end_date"]])
        writer.writerow(["Total Contribution (USD)", m["total_contribution_usd"]])
        writer.writerow(["Campaigns Supported", m["campaigns_supported"]])
        writer.writerow(["Food Funded (kg)", m["food_funded_kg"]])
        writer.writerow(["Food Allocated (kg)", m["food_allocated_kg"]])
        writer.writerow(["Food Delivered (kg)", m["food_delivered_kg"]])
        writer.writerow(["Recipient Confirmed (kg)", m["recipient_confirmed_kg"]])
        writer.writerow(["Estimated CO2e Avoided (kg)", m["estimated_co2e_avoided_kg"]])
        writer.writerow(["Methodology", report["methodology"]])
        writer.writerow([])
        writer.writerow(["Campaign ID", "Title", "Organization", "Kg", "Funded USD", "Stage", "Recipient Confirmed"])
        for c in report["campaigns"]:
            writer.writerow(
                [
                    c["campaign_id"],
                    c["title"],
                    c["organization_name"],
                    c["allocated_kg"],
                    c["campaign_funded_usd"],
                    c["lifecycle_stage"],
                    c["recipient_confirmed"],
                ]
            )
        return buf.getvalue()

    def get_recurring_capability_status(self) -> Dict[str, Any]:
        settings = get_settings()
        return {
            "paypal_sandbox_configured": settings.has_paypal,
            "webhook_configured": bool(settings.PAYPAL_WEBHOOK_ID.strip()),
            "automated_offsession_billing_enabled": False,
            "note": (
                "Recurring pledge schedules are saved with explicit authorization; automated off-session charges require PayPal Subscriptions Billing Plan & PAYPAL_WEBHOOK_ID verification."
            ),
        }


sponsor_intel_service = SponsorIntelligenceService()

