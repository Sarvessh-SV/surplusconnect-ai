# SurplusConnect AI — Master Innovation Implementation Plan

**Project Root:** `d:\surplusconnect-ai`  
**Audit Baseline:** [SURPLUSCONNECT_ROLE_FEATURE_AUDIT.md](file:///d:/surplusconnect-ai/SURPLUSCONNECT_ROLE_FEATURE_AUDIT.md)

---

## 1. Existing Implementation Discovered

### Backend (`backend/app/`)
- **Framework & Core:** FastAPI + Pydantic v2 (`schemas.py`), PyJWT (`HS256`) + `bcrypt` (`auth.py`), in-memory rate limiting & sanitization (`security.py`), dual-mode async DB (`database.py`: MongoDB Atlas via `motor` or `mongomock-motor` + `data/local_store.json`), single-process `asyncio.Lock` per lot/campaign, 60s expiry sweep (`automation_service.py`).
- **Existing Collections (16):** `users`, `inventory_lots`, `surplus_requests`, `allocations`, `allocation_outcomes`, `demand_history`, `demand_forecasts`, `deliveries`, `funding_campaigns`, `transactions`, `notifications`, `password_resets`, `agent_runs`, `approval_requests`, `audit_logs`, `storage_hubs`.
- **Existing Services & ML:**
  - `ml/surplus_detector.py`: Rule-based food safety & storage matrix + RandomForest/GBR baseline trained on 360 synthetic rows (`observed_samples_count=0`).
  - `ml/demand_forecaster.py`: GradientBoostingRegressor baseline (420 synthetic rows) with `retrain_with_history()` blending `demand_history` when `>= 10` docs exist.
  - `services/matching_engine.py`: Deterministic weighted scoring (`proximity`, `urgency`, `demand_fit`, `capacity_fit`, `category_bonus`), multi-org capacity splitting, and Intelligent Fallback Matching (10 -> 25 -> 50 -> 75 km, `storage_hubs`, `+8h` windows).
  - `services/langgraph_agent.py`: 5-node `StateGraph` (`analyze_surplus -> match_and_fallback -> logistics_and_funding -> persist_and_gate -> synthesize`) with `food_safety_approval` and `financial_logistics_approval` HITL gates.
  - `services/gemini_service.py`: Official `google-genai` Interactions API (`gemini-3.8-flash`) with deterministic fallback when `GEMINI_API_KEY` is unset.
  - `services/logistics_service.py` & `services/maps_service.py`: Vehicle sizing, cost formula, OSRM road geometry, Nominatim geocoding, optional Google Routes/Geocoding v2.
  - `services/paypal_service.py`: PayPal Sandbox Orders API v2 (`create_order`, `capture_order`), Payouts API v1 (`create_payout`, `get_payout_status`), Webhook signature verification.
  - `services/notification_service.py`: User/role persistent DB notifications.
- **Known Existing Bugs Identified to Fix Non-Destructively:**
  1. `POST /api/agent/chat` returns `response_text` and `tool_calls[].tool`, whereas `frontend/src/lib/api.ts` & `dashboard/agent/page.tsx` expect `answer` and `tc.name`.
  2. `frontend/src/app/dashboard/admin/page.tsx` sends `"dry"` instead of `"dry_bulk"` in the Storage Hub creation modal (`422` validation failure).
  3. `types.ts` `CostBreakdown` / `RecommendedPartner` field names drift slightly from `logistics_service.py`.
  4. `requests.py` supports `approved_kg` partial approval, `organization` lacks request cancellation & receipt confirmation, and `deliveries` lacks `failed` recovery state and strict step validation.

### Frontend (`frontend/src/`)
- Next.js 16.1.6 App Router, React 19, TypeScript, Tailwind CSS v4 (`#202923` charcoal, `#344B3C` forest, `#A3D65C` lime, `#EAF4D9` light lime, `#F8FAF5` background).
- Complete role portals: `/dashboard/business`, `/dashboard/business/inventory`, `/dashboard/organization`, `/dashboard/delivery`, `/dashboard/sponsor`, `/dashboard/admin`, `/dashboard/agent`, plus landing page `/`, `/login/[role]`, `/register`, `/forgot-password`.
- Components: `AppShell`, `NotificationBell` (25s polling), `LogisticsMap` (Leaflet + OSRM), `ImpactCharts` (Recharts), `PayPalCheckoutModal`, `InventoryFormModal`, `FallbackMatcherCard`, `WorkflowStepper`.

---

## 2. Feature Extension & Gap Mapping

### Already Implemented / Ready to Extend
- Inventory listing + rule-based food safety validator (`surplus_detector.py`) -> extend with **Markdown vs Donation (`2.2`)**, **Surplus Predictor (`2.1`)**, **Waste Analytics (`2.4`)**, **Recovery Planner (`2.5`)**.
- Intelligent Fallback Matching (`matching_engine.py`) -> extend with **Org Demand Profiles (`3.1`)**, **Compatibility Matrix (`3.2`)**, **Multi-Org Distribution (`3.3`)**, **Emergency Request priority (`3.4`)**.
- Logistics Routing & Delivery (`logistics_service.py`, `maps_service.py`, `logistics.py`) -> extend with **AI Job Queue (`4.1`)**, **Multi-Stop Optimizer (`4.2`)**, **Vehicle Compatibility & Editing (`4.3`)**, **Digital Chain of Custody (`4.4`)**, **Cold-Chain Temp Logging (`4.5`)**, **Dynamic Delivery Recovery (`4.6`)**, **Driver Performance (`4.7`)**.
- Sponsor PayPal Campaigns & Transactions (`funding.py`, `paypal_service.py`) -> extend with **Objectives & Recommendations (`5.1`, `5.2`)**, **Distinct Live Impact Stages (`5.3`)**, **Corporate Reports (`5.4`)**, **Recurring Plans (`5.5`)**, **Collaborative Breakdown (`5.6`)**.
- Admin Governance Overview & Approvals (`admin.py`, `agent.py`) -> extend with **Anomaly Center (`6.1`)**, **Network Health (`6.2`)**, **Smart Emergency Allocation (`6.3`)**, **Org Reliability (`6.4`)**, **Safety Incident Center + Quarantine (`6.5`)**, **Financial Reconciliation (`6.6`)**, **Environmental Impact (`6.7`)**.
- Notifications & Audit Logs -> extend with **Food Safety Passport (`7.1`)**, **Predictive Surplus-Demand Balancer (`7.2`)**, **Shared Intelligence Event System + SSE (`7.3`)**.

### Requires New Backend Endpoints & Services
- `services/event_service.py` + `routers/intelligence.py` (SSE `/api/events/stream`, Passport `/api/intelligence/passport/{lot_id}`, Balancer `/api/intelligence/balancer`, Domain Events).
- `services/business_intel_service.py` + `routers/business_intel.py` (Predictions, Sales Telemetry, Markdown vs Donation Recommendations, Camera Scanner multipart upload using `google-genai`, Waste Analytics, Recovery Planner).
- `services/org_intel_service.py` + `routers/organization_intel.py` (Demand Profile, Compatibility Evaluation, Emergency Food Requests, Received Stock Expiry Monitor, Beneficiary Distribution Tracker, Request Cancel, Independent Recipient Receipt Confirmation).
- `services/logistics_intel_service.py` + `routers/logistics_intel.py` (Job Queue Ranking, Multi-Stop Route Optimizer, Vehicle Profile Update, Custody Pickup OTP/Dropoff Verification, Cold-Chain Temp Logs, Delivery Fail + Dynamic Recovery, Driver Performance).
- `services/sponsor_intel_service.py` + `routers/sponsor_intel.py` (Campaign Objectives, AI Funding Recommendations, Verified Multi-Stage Impact Tracker, CSV/JSON Corporate Reports, Recurring Sponsorship Plans).
- `services/admin_intel_service.py` + `routers/admin_intel.py` (Anomaly Scanner + Decisions, Network Health Aggregation, Smart Emergency Allocation, Organization Reliability Profiles, Safety Incident Center + Lot Quarantine, Financial Reconciliation, Environmental Impact).

### Requires New Frontend Workstyles & Components
- Shared: SSE event hook + `NotificationBell` real-time push, `FoodSafetyPassportModal`, fix `agent/page.tsx` chat rendering.
- Clean workspace tab navigation inside each of the 5 role dashboards preserving existing flows while surfacing every new module cleanly with loading, empty, error, and success states.

---

## 3. Database Schema Changes (Minimal, Additive, Backward-Compatible)

Reuse existing `inventory_lots`, `surplus_requests`, `allocations`, `deliveries`, `funding_campaigns`, `transactions`, `notifications`, `approval_requests`, `audit_logs`, `users`, `storage_hubs`, `demand_forecasts`.  
Add strictly necessary collections to `database.COLLECTIONS`:
1. `surplus_predictions` — stores Business sales/unsold observations and prediction snapshots (`business_id`, `category`, `day_of_week`, `sold_kg`, `unsold_kg`, `created_at`).
2. `organization_demand_profiles` — stores structured NGO/org needs (`organization_id`, `beneficiaries_count`, `daily_meals_target`, `required_categories`, `current_stock_kg`, `storage_capacity_kg`, `dietary_restrictions`, `preferred_radius_km`, `prep_facilities`, `updated_at`).
3. `emergency_requests` — urgent priority food requests (`id`, `organization_id`, `category`, `required_kg`, `beneficiaries_count`, `urgency`, `required_by`, `fulfillment_preference`, `status`, `created_at`).
4. `organization_stock` — received stock ledger & non-PII beneficiary distributions (`id`, `organization_id`, `lot_id`, `allocation_id`, `delivery_id`, `received_kg`, `distributed_kg`, `remaining_kg`, `expires_at`, `storage_requirement`, `distributions[]`).
5. `custody_events` — pickup OTP verification, handover quantities, dropoff confirmation (`id`, `delivery_id`, `lot_id`, `allocation_id`, `stage`, `actor_id`, `otp_verified`, `quantity_kg`, `timestamp`, `proof_reference`).
6. `food_safety_records` — cold-chain temp readings + food safety incidents & quarantine flags (`id`, `record_type`: `temperature_reading | safety_incident`, `lot_id`, `delivery_id`, `temperature_c`, `in_range`, `source`, `incident_type`, `severity`, `status`, `quarantined`, `created_at`).
7. `delivery_incidents` — failure reasons, safety check outcome, recovery candidate recommendations, resolution (`id`, `delivery_id`, `lot_id`, `allocation_id`, `reason`, `status`, `recovery_options`, `resolved_by`).
8. `anomaly_cases` — flagged anomalies (`id`, `anomaly_type`, `severity`, `evidence`, `related_ids`, `status`, `admin_decision`, `created_at`).
9. `recurring_sponsorships` — optional recurring plans (`id`, `sponsor_id`, `amount_usd`, `frequency`, `objective`, `start_date`, `end_date`, `status`, `authorization_confirmed`).
10. `domain_events` — idempotent cross-role event log (`id`, `event_key`, `event_type`, `entity_id`, `payload`, `created_at`).

---

## 4. External Integrations

- **Gemini 3.8 Flash (`GEMINI_API_KEY`):** Optional live structured LLM & Multimodal Vision Scanner (`gemini-3.8-flash`). Never simulated when key is missing; Vision returns `503`/unavailable state cleanly.
- **PayPal Sandbox (`PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`):** Already configured for Sandbox Orders & Payouts; collaborative/recurring sponsorship respects authorization boundaries and flags `PAYPAL_WEBHOOK_ID` when absent.
- **OpenStreetMap / OSRM + Optional Google Routes (`GOOGLE_MAPS_API_KEY`):** Reused for multi-stop distance/ETA matrices without fabricating traffic or distances.
- **MongoDB Atlas (`MONGODB_URI`):** Supported seamlessly via `motor`; local disk fallback preserved for local execution.

---

## 5. Phased Implementation Sequence

1. **Phase A — Shared Foundations:** Database schema/collections + indexes, existing bug fixes (`agent/chat`, `"dry_bulk"`, `types.ts`, user suspension flag `suspended`, strict status transition guards), `event_service.py` (with SSE), `passport_service.py`, `balancer_service.py`, `FoodSafetyPassportModal`.
2. **Phase B — Business & Organization Intelligence:** `business_intel_service.py` + router, `org_intel_service.py` + router, enhanced `matching_engine.py`, partial approval UI, Business & Org dashboard tabs & Camera Scanner UI.
3. **Phase C — Delivery Partner Logistics Intelligence:** `logistics_intel_service.py` + router, OTP Custody + Temp Logging + Multi-Stop routing + Failure Recovery, Delivery dashboard tabs.
4. **Phase D — Sponsor Impact Intelligence:** `sponsor_intel_service.py` + router, Objectives, AI Recommendations, Distinct Impact Stages, CSV/JSON Corporate Reports, Recurring Plans, Sponsor dashboard tabs.
5. **Phase E — Admin Governance Intelligence:** `admin_intel_service.py` + router, Anomaly Detection, Network Health Monitor, Emergency Allocation, Org Reliability, Safety Incident Center + Quarantine, Reconciliation, Environmental Impact, Admin dashboard tabs.
6. **Phase F — Integration, Regression & Full Test Validation:** Comprehensive pytest suite covering all 18+ mandatory test scenarios, `tsc --noEmit`, `next build`, and final documentation deliverables (`INNOVATION_IMPLEMENTATION_REPORT.md`, `NEW_API_ENDPOINTS.md`, `DATABASE_SCHEMA_CHANGES.md`, `ENVIRONMENT_CONFIGURATION.md`, `TESTING_AND_VERIFICATION_REPORT.md`).

