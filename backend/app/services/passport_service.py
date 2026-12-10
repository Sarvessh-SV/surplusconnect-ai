"""Feature 7.1: Immutable Food Safety Passport assembling full lot traceability timeline."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List


def _ts_str(val: Any) -> str:
    if isinstance(val, datetime):
        dt = val if val.tzinfo else val.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    return str(val or "")


class FoodSafetyPassportService:
    """Builds verifiable lot-level provenance timeline without mutating historical logs."""

    async def build_passport(self, db: Any, lot: Dict[str, Any]) -> Dict[str, Any]:
        lot_id = lot["id"]
        allocs = await db["allocations"].find({"inventory_id": lot_id}).sort("created_at", 1).to_list(length=200)
        deliveries = await db["deliveries"].find({"inventory_id": lot_id}).sort("created_at", 1).to_list(length=200)
        approvals = await db["approval_requests"].find({"inventory_id": lot_id}).sort("created_at", 1).to_list(length=100)
        custody = await db["custody_events"].find({"lot_id": lot_id}).sort("timestamp", 1).to_list(length=300)
        safety_recs = await db["food_safety_records"].find({"lot_id": lot_id}).sort("created_at", 1).to_list(length=300)
        incidents = await db["delivery_incidents"].find({"lot_id": lot_id}).sort("created_at", 1).to_list(length=100)
        stock_items = await db["organization_stock"].find({"lot_id": lot_id}).to_list(length=100)

        timeline: List[Dict[str, Any]] = []

        # 1. Lot Origin & Food Safety Gate Analysis
        timeline.append(
            {
                "stage": "lot_listed",
                "timestamp": _ts_str(lot.get("created_at")),
                "actor": lot.get("business_name", "Business Donor"),
                "title": f"Listed {lot.get('quantity_kg')} kg ({lot.get('category')})",
                "detail": (
                    f"Storage: {lot.get('storage_requirement')}. Packaging: {lot.get('packaging_type', 'Standard')}. "
                    f"Expires: {_ts_str(lot.get('expires_at'))}."
                ),
                "verified": True,
            }
        )
        if lot.get("analysis"):
            an = lot["analysis"]
            timeline.append(
                {
                    "stage": "safety_screening",
                    "timestamp": _ts_str(lot.get("updated_at") or lot.get("created_at")),
                    "actor": an.get("ai_provider", "SurplusDetectionEngine"),
                    "title": f"Safety Status: {an.get('safety_status', 'checked')}",
                    "detail": an.get("storage_validation_notes", ""),
                    "verified": bool(an.get("is_eligible", False)),
                }
            )

        for ap in approvals:
            timeline.append(
                {
                    "stage": "human_approval_gate",
                    "timestamp": _ts_str(ap.get("resolved_at") or ap.get("created_at")),
                    "actor": ap.get("resolved_by_name") or "Pending Admin Review",
                    "title": f"{ap.get('gate_type', 'approval').replace('_', ' ').title()}: {ap.get('status')}",
                    "detail": ap.get("reviewer_notes") or ap.get("summary") or "",
                    "verified": ap.get("status") == "approved",
                }
            )

        for al in allocs:
            timeline.append(
                {
                    "stage": "allocation",
                    "timestamp": _ts_str(al.get("created_at")),
                    "actor": al.get("organization_name", "Recipient Organization"),
                    "title": f"Allocation {al.get('allocated_kg')} kg ({al.get('status')})",
                    "detail": al.get("match_rationale") or "",
                    "verified": al.get("status") in {"accepted", "confirmed", "in_delivery", "delivered"},
                }
            )

        for d in deliveries:
            timeline.append(
                {
                    "stage": "delivery_dispatch",
                    "timestamp": _ts_str(d.get("created_at")),
                    "actor": d.get("partner_name") or "Awaiting Courier Assignment",
                    "title": f"Delivery {d.get('status')} ({d.get('allocated_kg')} kg)",
                    "detail": (
                        f"Signed by {d.get('recipient_confirmation_name')}"
                        if d.get("recipient_confirmation_name")
                        else f"Route est. ${float(d.get('estimated_cost_usd', 0)):.2f}"
                    ),
                    "verified": d.get("status") == "delivered",
                }
            )
            if d.get("recipient_receipt_confirmed"):
                timeline.append(
                    {
                        "stage": "recipient_confirmation",
                        "timestamp": _ts_str(d.get("recipient_confirmed_at") or d.get("updated_at")),
                        "actor": d.get("organization_name", "Recipient"),
                        "title": f"Recipient Confirmed ({d.get('recipient_condition', 'intact')})",
                        "detail": (
                            f"Confirmed {d.get('recipient_confirmed_kg', d.get('allocated_kg'))} kg by "
                            f"{d.get('recipient_confirmation_name', 'Signatory')}."
                        ),
                        "verified": d.get("recipient_condition") == "intact",
                    }
                )

        for ce in custody:
            timeline.append(
                {
                    "stage": f"custody_{ce.get('stage', 'event')}",
                    "timestamp": _ts_str(ce.get("timestamp")),
                    "actor": ce.get("actor_name") or ce.get("actor_id", "Courier"),
                    "title": f"Custody {ce.get('stage', '').replace('_', ' ').title()} ({ce.get('quantity_kg')} kg)",
                    "detail": f"OTP Verified={ce.get('otp_verified', False)} • Ref={ce.get('proof_reference') or 'N/A'}",
                    "verified": bool(ce.get("verified", True)),
                }
            )

        for sr in safety_recs:
            is_temp = sr.get("record_type") == "temperature_reading"
            timeline.append(
                {
                    "stage": "cold_chain_temp" if is_temp else "safety_incident",
                    "timestamp": _ts_str(sr.get("created_at")),
                    "actor": sr.get("recorded_by_name") or sr.get("source", "Monitor"),
                    "title": (
                        f"Temp Check: {sr.get('temperature_c')}°C ({'In Range' if sr.get('in_range') else 'VIOLATION'})"
                        if is_temp
                        else f"Safety Incident [{sr.get('severity')}]: {sr.get('incident_type')}"
                    ),
                    "detail": sr.get("notes") or sr.get("description") or "",
                    "verified": bool(sr.get("in_range", False)) if is_temp else sr.get("status") == "resolved",
                }
            )

        for inc in incidents:
            timeline.append(
                {
                    "stage": "delivery_incident",
                    "timestamp": _ts_str(inc.get("created_at")),
                    "actor": inc.get("reported_by_name") or "Delivery Partner",
                    "title": f"Delivery Failure ({inc.get('category')}): {inc.get('status')}",
                    "detail": inc.get("reason", ""),
                    "verified": inc.get("status") == "resolved",
                }
            )

        timeline.sort(key=lambda item: item["timestamp"])
        quarantined = lot.get("status") == "quarantined" or any(sr.get("quarantined") for sr in safety_recs)

        return {
            "passport_id": f"PSP-{lot_id.upper()}",
            "immutable": True,
            "lot_id": lot_id,
            "title": lot.get("title"),
            "business_id": lot.get("business_id"),
            "business_name": lot.get("business_name"),
            "category": lot.get("category"),
            "initial_quantity_kg": float(lot.get("quantity_kg", 0.0)),
            "storage_requirement": lot.get("storage_requirement"),
            "expires_at": _ts_str(lot.get("expires_at")),
            "current_status": lot.get("status"),
            "quarantined": quarantined,
            "temperature_readings_count": sum(1 for sr in safety_recs if sr.get("record_type") == "temperature_reading"),
            "incidents_count": sum(1 for sr in safety_recs if sr.get("record_type") != "temperature_reading") + len(incidents),
            "custody_events_count": len(custody),
            "recipient_stock_batches": len(stock_items),
            "timeline": timeline,
        }


passport_service = FoodSafetyPassportService()

