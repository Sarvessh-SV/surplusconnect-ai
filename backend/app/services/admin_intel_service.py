"""Phase E (Features 6.1 - 6.7): AI Anomaly Detection, Network Health, Smart Emergency Allocation, Trust, Incidents, Reconciliation & Environment."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from app.services.balancer_service import balancer_service
from app.services.logistics_service import logistics_service
from app.services.maps_service import haversine_km
from app.services.matching_engine import is_storage_compatible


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


class AdminIntelligenceService:
    """Provides non-punitive AI anomaly detection, financial reconciliation, org reliability, and emergency optimization."""

    async def scan_anomalies(self, db: Any) -> Dict[str, Any]:
        """Feature 6.1: Detects suspicious operational/financial patterns and creates review cases without auto-penalizing."""
        lots = await db["inventory_lots"].find({}).to_list(length=1000)
        allocs = await db["allocations"].find({}).to_list(length=2000)
        delivs = await db["deliveries"].find({}).to_list(length=1000)
        incidents = await db["delivery_incidents"].find({}).to_list(length=500)
        txns = await db["transactions"].find({}).to_list(length=1000)
        existing_cases = await db["anomaly_cases"].find({"status": {"$in": ["open", "under_review"]}}).to_list(length=500)
        existing_sigs = {c.get("signature") for c in existing_cases if c.get("signature")}

        now = datetime.now(timezone.utc)
        detected: List[Dict[str, Any]] = []

        async def _raise_case(signature: str, atype: str, severity: str, evidence: str, related: List[str]):
            if signature in existing_sigs:
                return
            existing_sigs.add(signature)
            doc = {
                "id": f"anom-{uuid.uuid4().hex[:10]}",
                "signature": signature,
                "anomaly_type": atype,
                "severity": severity,
                "evidence": evidence,
                "related_entities": related,
                "status": "open",
                "admin_decision": None,
                "reviewer_notes": None,
                "created_at": now,
                "updated_at": now,
            }
            await db["anomaly_cases"].insert_one(dict(doc))
            detected.append(doc)

        # 1. Duplicate surplus listings (same business, normalized title & category within 4 hours)
        by_biz_title: Dict[tuple[str, str, str], List[Dict[str, Any]]] = {}
        for l in lots:
            key = (str(l.get("business_id")), str(l.get("title", "")).strip().lower(), str(l.get("category")))
            by_biz_title.setdefault(key, []).append(l)
        for (bid, title, cat), group in by_biz_title.items():
            if len(group) >= 2:
                times = sorted([_parse_utc(g.get("created_at")) or now for g in group])
                for i in range(1, len(times)):
                    if (times[i] - times[i - 1]) <= timedelta(hours=4):
                        await _raise_case(
                            signature=f"dup_lot:{bid}:{title}:{cat}",
                            atype="duplicate_surplus_listing",
                            severity="medium",
                            evidence=f"Business '{group[0].get('business_name')}' listed '{title}' ({cat}) {len(group)} times within 4 hours.",
                            related=[g["id"] for g in group[:5]],
                        )
                        break

        # 2. Allocation vs Lot Quantity inconsistency (over-allocation)
        alloc_sum_by_lot: Dict[str, float] = {}
        for a in allocs:
            if a.get("status") != "declined":
                alloc_sum_by_lot[a["inventory_id"]] = alloc_sum_by_lot.get(a["inventory_id"], 0.0) + float(a.get("allocated_kg", 0.0))
        for l in lots:
            qty = float(l.get("quantity_kg", 0.0))
            used = alloc_sum_by_lot.get(l["id"], 0.0)
            if used > qty + 0.5:
                await _raise_case(
                    signature=f"over_alloc:{l['id']}",
                    atype="inconsistent_allocation_quantity",
                    severity="high",
                    evidence=f"Lot '{l.get('title')}' has {used:.1f} kg allocated against {qty:.1f} kg total quantity.",
                    related=[l["id"]],
                )

        # 3. Repeated delivery failures per partner (>= 2 failures)
        fails_by_partner: Dict[str, List[str]] = {}
        for inc in incidents:
            pid = inc.get("original_partner_id")
            if pid:
                fails_by_partner.setdefault(pid, []).append(inc["id"])
        for pid, inc_ids in fails_by_partner.items():
            if len(inc_ids) >= 2:
                await _raise_case(
                    signature=f"rep_fail:{pid}:{len(inc_ids)}",
                    atype="repeated_delivery_failures",
                    severity="high",
                    evidence=f"Delivery partner '{pid}' accumulated {len(inc_ids)} recorded delivery failures.",
                    related=[pid] + inc_ids[:5],
                )

        # 4. Duplicate PayPal captures or suspicious contribution spikes
        caps_by_order: Dict[str, List[str]] = {}
        for t in txns:
            if t.get("type") == "sponsor_contribution" and t.get("status") == "COMPLETED" and t.get("paypal_order_id"):
                caps_by_order.setdefault(t["paypal_order_id"], []).append(t["id"])
        for oid, tids in caps_by_order.items():
            if len(tids) > 1:
                await _raise_case(
                    signature=f"dup_cap:{oid}",
                    atype="duplicate_sponsorship_capture",
                    severity="critical",
                    evidence=f"PayPal order {oid} recorded {len(tids)} COMPLETED sponsor_contribution transactions.",
                    related=tids,
                )

        # 5. Cold-chain violated deliveries marked delivered without resolution
        for d in delivs:
            if d.get("cold_chain_violation") and d.get("status") == "delivered":
                await _raise_case(
                    signature=f"cc_viol:{d['id']}",
                    atype="inconsistent_cold_chain_delivery",
                    severity="high",
                    evidence=f"Delivery '{d.get('inventory_title')}' completed despite logged cold-chain excursion ({d.get('temperature_verified_c')}°C).",
                    related=[d["id"], d.get("inventory_id", "")],
                )

        all_cases = await db["anomaly_cases"].find({}).sort("created_at", -1).to_list(length=200)
        return {
            "newly_flagged": len(detected),
            "items": [{k: v for k, v in c.items() if k != "_id"} for c in all_cases],
        }

    async def compute_network_health(
        self,
        db: Any,
        category: Optional[str] = None,
        city: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Feature 6.2: Geographical & category network intelligence aggregated cleanly without exposing PII."""
        balance = await balancer_service.compute_balance(db, city_filter=city, category_filter=category)
        hubs = await db["storage_hubs"].find({}).to_list(length=100)
        total_hub_cap = sum(float(h.get("available_capacity_kg", 0.0)) for h in hubs)
        return {
            **balance,
            "storage_hubs_count": len(hubs),
            "total_storage_hub_capacity_kg": round(total_hub_cap, 1),
        }

    async def compute_org_reliability(self, db: Any) -> Dict[str, Any]:
        """Feature 6.4: Measurable organization reliability metrics strictly separated from verification status."""
        orgs = await db["users"].find({"role": "organization"}).to_list(length=300)
        delivs = await db["deliveries"].find({}).to_list(length=1000)
        fs_recs = await db["food_safety_records"].find({"record_type": "safety_incident"}).to_list(length=500)
        d_incs = await db["delivery_incidents"].find({}).to_list(length=500)

        delivs_by_org: Dict[str, List[Dict[str, Any]]] = {}
        for d in delivs:
            oid = d.get("organization_id")
            if oid:
                delivs_by_org.setdefault(oid, []).append(d)

        noshow_by_org: Dict[str, int] = {}
        for inc in d_incs:
            if inc.get("category") == "recipient_unavailable" and inc.get("original_organization_id"):
                oid = inc["original_organization_id"]
                noshow_by_org[oid] = noshow_by_org.get(oid, 0) + 1

        disputes_by_deliv = {r.get("delivery_id") for r in fs_recs if r.get("delivery_id")}
        profiles = []
        for org in orgs:
            oid = org["id"]
            o_delivs = delivs_by_org.get(oid, [])
            delivered = [d for d in o_delivs if d.get("status") == "delivered"]
            confirmed = [d for d in delivered if d.get("recipient_receipt_confirmed") or d.get("recipient_confirmation_name")]
            with_temp_or_proof = [
                d for d in delivered
                if d.get("proof_reference") or d.get("temperature_verified_c") is not None
            ]
            disputed = sum(1 for d in o_delivs if d["id"] in disputes_by_deliv or d.get("recipient_condition") in {"partial_damage", "temperature_concern"})

            profiles.append(
                {
                    "organization_id": oid,
                    "organization_name": org.get("organization_name"),
                    "city": (org.get("location") or {}).get("city"),
                    "verified": bool(org.get("verified", False)),
                    "suspended": bool(org.get("suspended", False)),
                    "total_deliveries": len(o_delivs),
                    "completed_deliveries": len(delivered),
                    "receipt_confirmations": len(confirmed),
                    "record_completeness_pct": round((len(with_temp_or_proof) / len(delivered)) * 100.0, 1) if delivered else 100.0,
                    "handling_compliance_pct": round(((len(delivered) - disputed) / len(delivered)) * 100.0, 1) if delivered else 100.0,
                    "no_show_incidents": noshow_by_org.get(oid, 0),
                    "verified_disputes": disputed,
                }
            )
        return {"items": profiles, "total": len(profiles)}

    async def suggest_emergency_allocations(self, db: Any) -> Dict[str, Any]:
        """Feature 6.3: Matches open emergency requests to safe available lots & verified couriers."""
        emg_reqs = await db["emergency_requests"].find({"status": "open"}).to_list(length=100)
        lots = await db["inventory_lots"].find(
            {"status": {"$in": ["listed", "analyzed", "partially_allocated", "matched"]}}
        ).to_list(length=300)
        allocs = await db["allocations"].find({"status": {"$ne": "declined"}}).to_list(length=1000)
        orgs = await db["users"].find({"role": "organization", "verified": True}).to_list(length=200)
        drivers = await db["users"].find({"role": "delivery_partner", "verified": True}).to_list(length=200)

        org_map = {o["id"]: o for o in orgs}
        used_by_lot: Dict[str, float] = {}
        for a in allocs:
            used_by_lot[a["inventory_id"]] = used_by_lot.get(a["inventory_id"], 0.0) + float(a.get("allocated_kg", 0.0))

        suggestions: List[Dict[str, Any]] = []
        for er in emg_reqs:
            org = org_map.get(er.get("organization_id"))
            if not org or org.get("suspended"):
                continue
            o_loc = org.get("location") or {}
            req_kg = float(er.get("required_kg", 0.0))

            candidates: List[Dict[str, Any]] = []
            for l in lots:
                if l.get("status") == "quarantined":
                    continue
                rem = round(max(0.0, float(l.get("quantity_kg", 0.0)) - used_by_lot.get(l["id"], 0.0)), 2)
                if rem < 1.0 or l.get("category") != er.get("category"):
                    continue
                if not is_storage_compatible(l["storage_requirement"], org.get("storage_capabilities", [])):
                    continue
                p_loc = l.get("pickup_location") or {}
                dist = round(haversine_km(float(p_loc.get("lat", 0)), float(p_loc.get("lng", 0)), float(o_loc.get("lat", 0)), float(o_loc.get("lng", 0))), 2)
                alloc_kg = round(min(req_kg, rem), 1)
                compat_couriers = sum(
                    1
                    for d in drivers
                    if not d.get("suspended") and d.get("availability_status") != "offline"
                    and float(d.get("vehicle_capacity_kg") or 0.0) >= alloc_kg
                    and (l["storage_requirement"] not in {"refrigerated", "frozen"} or d.get("cold_chain_certified"))
                )
                candidates.append(
                    {
                        "inventory_id": l["id"],
                        "inventory_title": l.get("title"),
                        "business_name": l.get("business_name"),
                        "available_kg": rem,
                        "recommended_kg": alloc_kg,
                        "storage_requirement": l.get("storage_requirement"),
                        "distance_km": dist,
                        "compatible_couriers": compat_couriers,
                        "rationale": f"{alloc_kg} kg exact category match {dist} km away with {compat_couriers} verified courier(s).",
                    }
                )
            candidates.sort(key=lambda c: (c["compatible_couriers"] > 0, -c["distance_km"]))
            suggestions.append(
                {
                    "emergency_request": {k: v for k, v in er.items() if k != "_id"},
                    "candidates": candidates[:4],
                }
            )
        return {"items": suggestions, "total": len(suggestions)}

    async def compute_reconciliation(self, db: Any) -> Dict[str, Any]:
        """Feature 6.6: Compares transactions, campaigns, allocations & deliveries; flags mismatches without mutating records."""
        txns = await db["transactions"].find({}).to_list(length=2000)
        camps = await db["funding_campaigns"].find({}).to_list(length=1000)
        delivs = await db["deliveries"].find({}).to_list(length=1000)
        lots = await db["inventory_lots"].find({}).to_list(length=1000)

        lot_ids = {l["id"] for l in lots}
        camp_by_id = {c["id"]: c for c in camps}

        contrib_by_camp: Dict[str, float] = {}
        seen_orders: Dict[str, int] = {}
        for t in txns:
            if t.get("type") == "sponsor_contribution" and t.get("status") == "COMPLETED":
                cid = t.get("campaign_id")
                if cid:
                    contrib_by_camp[cid] = round(contrib_by_camp.get(cid, 0.0) + float(t.get("amount_usd", 0.0)), 2)
                oid = t.get("paypal_order_id")
                if oid:
                    seen_orders[oid] = seen_orders.get(oid, 0) + 1

        discrepancies: List[Dict[str, Any]] = []
        for oid, count in seen_orders.items():
            if count > 1:
                discrepancies.append(
                    {"type": "duplicate_order_capture", "severity": "critical", "entity_id": oid, "detail": f"Order {oid} has {count} COMPLETED contribution rows."}
                )

        for c in camps:
            recorded_funded = round(float(c.get("funded_amount_usd", 0.0)), 2)
            self_amt = round(float(c.get("self_funded_committed_usd", 0.0)), 2) if c.get("funding_mode") != "sponsor_funded" else 0.0
            txn_sum = contrib_by_camp.get(c["id"], 0.0)
            expected_min = round(txn_sum, 2)
            if txn_sum > 0 and abs(recorded_funded - (txn_sum + (self_amt if c.get("funding_mode") == "self_funded" else 0.0))) > 0.5 and recorded_funded < expected_min - 0.05:
                discrepancies.append(
                    {
                        "type": "campaign_transaction_mismatch",
                        "severity": "high",
                        "entity_id": c["id"],
                        "detail": f"Campaign '{c.get('title')}' funded_amount=${recorded_funded:.2f} vs COMPLETED sponsor txns=${txn_sum:.2f}.",
                    }
                )
            if c.get("status") == "funded" and c.get("inventory_id") and c["inventory_id"] not in lot_ids:
                discrepancies.append(
                    {
                        "type": "orphan_funded_campaign",
                        "severity": "high",
                        "entity_id": c["id"],
                        "detail": f"Funded campaign '{c.get('title')}' references missing inventory lot '{c.get('inventory_id')}'.",
                    }
                )

        unpaid_delivered = [
            d for d in delivs
            if d.get("status") == "delivered" and d.get("payout_eligible") and d.get("payout_status") in {"not_initiated", "eligible_pending_approval"}
        ]
        total_sponsor_completed = round(sum(contrib_by_camp.values()), 2)
        total_payout_submitted = round(
            sum(float(t.get("amount_usd", 0.0)) for t in txns if t.get("type") == "delivery_partner_payout"),
            2,
        )

        return {
            "summary": {
                "total_sponsor_contributions_usd": total_sponsor_completed,
                "total_partner_payouts_usd": total_payout_submitted,
                "total_campaigns": len(camps),
                "unpaid_eligible_deliveries": len(unpaid_delivered),
                "discrepancies_count": len(discrepancies),
            },
            "discrepancies": discrepancies,
            "unpaid_deliveries": [{"id": d["id"], "title": d.get("inventory_title"), "amount_usd": d.get("estimated_cost_usd")} for d in unpaid_delivered],
        }

    async def compute_environmental_impact(self, db: Any) -> Dict[str, Any]:
        """Feature 6.7: Separates physical verified outcomes vs. estimated waste & emissions avoided."""
        lots = await db["inventory_lots"].find({}).to_list(length=1000)
        delivs = await db["deliveries"].find({}).to_list(length=1000)

        listed_kg = sum(float(l.get("quantity_kg", 0.0)) for l in lots)
        delivered_delivs = [d for d in delivs if d.get("status") == "delivered"]
        delivered_kg = sum(float(d.get("allocated_kg", 0.0)) for d in delivered_delivs)
        confirmed_delivs = [d for d in delivered_delivs if d.get("recipient_receipt_confirmed") or d.get("recipient_confirmation_name")]
        confirmed_kg = sum(float(d.get("recipient_confirmed_kg") or d.get("allocated_kg", 0.0)) for d in confirmed_delivs)
        expired_kg = sum(float(l.get("quantity_kg", 0.0)) for l in lots if l.get("status") in {"expired", "blocked_unsafe", "quarantined"})

        co2e_factor = 2.5  # EPA / WRAP average mixed food waste emission factor
        return {
            "physical_outcomes": {
                "total_listed_kg": round(listed_kg, 1),
                "physically_delivered_kg": round(delivered_kg, 1),
                "recipient_confirmed_kg": round(confirmed_kg, 1),
                "unrecovered_expired_quarantined_kg": round(expired_kg, 1),
            },
            "estimated_impacts": {
                "estimated_food_waste_avoided_kg": round(delivered_kg, 1),
                "estimated_co2e_avoided_kg": round(delivered_kg * co2e_factor, 1),
                "estimated_meals_served": int(round(confirmed_kg * 2.5)),
            },
            "methodology": {
                "emission_factor_kg_co2e_per_kg_food": co2e_factor,
                "source_basis": "US EPA WARM / WRAP mixed retail food surplus baseline factor (2.5 kg CO2e per kg diverted from landfill).",
                "distinction": "CO2e and meal counts are modeled estimates derived strictly from physically delivered and recipient-confirmed database weights.",
            },
        }


admin_intel_service = AdminIntelligenceService()

