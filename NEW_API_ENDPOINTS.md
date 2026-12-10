# New & Enhanced API Endpoints Reference

All endpoints enforce JWT Bearer authentication (`get_current_user`) and role/tenant authorization (`require_roles(...)`), Pydantic request validation, and sanitized error handling.

---

## 1. Shared Ecosystem Intelligence (`/api/events/*`, `/api/intelligence/*`)

| Method | Path | Allowed Roles | Purpose & Behavior |
|---|---|---|---|
| `GET` | `/api/events/stream` | Authenticated (query `?token=` or `Authorization` header) | Server-Sent Events (SSE) real-time push stream delivering `connected` and `domain_event` frames scoped to user ID and role. |
| `GET` | `/api/events/recent` | All authenticated (`admin` sees platform-wide; others tenant-scoped) | Lists recent persisted `domain_events` (pagination via `?limit=`). |
| `GET` | `/api/intelligence/passport/{lot_id}` | Tenant-scoped (`business` owner, matched/eligible `organization`, assigned `delivery_partner`, linked `sponsor`, `admin`) | Immutable Food Safety Passport assembling lot metadata, safety checks, allocations, custody events, cold-chain logs, delivery & incident timeline. |
| `GET` | `/api/intelligence/balancer` | All authenticated | Predictive Surplus-Demand Balancer computing supply vs. demand, net balance, and courier capacity bottlenecks per city and category (optional `?city=`, `?category=`). |

---

## 2. Business Surplus Intelligence (`/api/business/intelligence/*`)

| Method | Path | Allowed Roles | Purpose & Behavior |
|---|---|---|---|
| `GET` | `/api/business/intelligence/predictions` | `business`, `admin` | AI Surplus Predictor analyzing real lot history & retail sales telemetry (`?business_id=` for admin); labels `"limited"` confidence when observations are insufficient. |
| `POST` | `/api/business/intelligence/sales-records` | `business`, `admin` | Records daily produced vs. sold/unsold telemetry by category and day of week (`surplus_predictions`). |
| `GET` | `/api/business/intelligence/recommendations` | `business`, `admin` | Smart Markdown vs. Donation evaluation across all active lots belonging to the business. |
| `GET` | `/api/business/intelligence/recommendations/{lot_id}` | `business` (owner), `admin` | Single-lot recommendation (`discount_quick_sale`, `redistribute_to_orgs`, `hold_for_match`, or `non_human_recovery` when unsafe/quarantined). |
| `POST` | `/api/business/intelligence/scan-image` | `business`, `admin` | Multimodal Surplus Camera Scanner (rate-limited, <=5 MB JPEG/PNG/WebP). Calls Gemini Vision (`gemini-3.8-flash`) if `GEMINI_API_KEY` is configured; returns `{ available: false, blocked_by_external_config: true }` when unconfigured. |
| `GET` | `/api/business/intelligence/waste-analytics` | `business`, `admin` | Date-filterable (`?start_date=`, `?end_date=`) waste pattern intelligence: listed/delivered/unrecovered kg, recovery rate %, recurring surplus days, top categories. |
| `GET` | `/api/business/intelligence/recovery-planner` | `business`, `admin` | Recommends optimal surplus listing timing using expiry curves, courier capacity, and local demand readiness. |

---

## 3. Organization Demand Intelligence (`/api/organization/intelligence/*`)

| Method | Path | Allowed Roles | Purpose & Behavior |
|---|---|---|---|
| `GET` | `/api/organization/intelligence/demand-plan` | `organization`, `admin` | Computes daily food demand, effective available stock, projected shortage, and data-basis caveats (`?organization_id=` for admin). |
| `PUT` | `/api/organization/intelligence/demand-profile` | `organization`, `admin` | Creates/updates `organization_demand_profiles` (beneficiaries, daily meals, required categories, dietary restrictions, storage capacity, radius, facilities) and emits `demand.updated`. |
| `GET` | `/api/organization/intelligence/compatibility` | `organization`, `admin` | Evaluates listed surplus lots for storage compatibility, dietary restriction conflicts, remaining capacity, prep facilities, and independent food safety status. |
| `GET` | `/api/organization/intelligence/emergency-requests` | `organization`, `business`, `admin` | Lists organization's urgent requests (or `open` requests for businesses / all for admin). |
| `POST` | `/api/organization/intelligence/emergency-requests` | Verified `organization` | Creates an `open` urgent food request (`emergency_requests`), notifies businesses/admins, and publishes `emergency.requested`. |
| `PATCH` | `/api/organization/intelligence/emergency-requests/{request_id}/cancel` | `organization` (owner), `admin` | Cancels an organization's emergency request. |
| `GET` | `/api/organization/intelligence/stock` | `organization`, `admin` | Lists received stock lots in `organization_stock`, separating `received_kg`, `distributed_kg`, and `remaining_kg` with expiry alerts. |
| `POST` | `/api/organization/intelligence/stock/{stock_id}/distribute` | `organization` (owner), `admin` | Records anonymized beneficiary distribution without allowing `distributed_kg` to exceed available `remaining_kg`. |

---

## 4. Delivery Partner Intelligence & Custody (`/api/logistics/intelligence/*`, `/api/logistics/*`, `/api/auth/vehicle-profile`)

| Method | Path | Allowed Roles | Purpose & Behavior |
|---|---|---|---|
| `PATCH` | `/api/auth/vehicle-profile` | `delivery_partner`, `admin` | Updates vehicle type, capacity (kg), refrigeration availability, cold-chain certification, temperature monitoring availability, and availability status. |
| `GET` | `/api/logistics/intelligence/job-queue` | `delivery_partner`, `admin` | Ranks open and assigned delivery jobs by expiry urgency, deadhead distance, cold-chain compatibility, and vehicle capacity. |
| `POST` | `/api/logistics/intelligence/multi-stop-route` | `delivery_partner`, `admin` | Computes ordered pickup/dropoff stop sequence and total distance across selected deliveries using OSRM/Haversine. |
| `GET` | `/api/logistics/intelligence/deliveries/{delivery_id}/custody` | Assigned driver, owning business/org, `admin` | Returns pickup 6-digit OTP (`pickup_otp`), `qr_payload`, and chronological `custody_events`. |
| `POST` | `/api/logistics/intelligence/deliveries/{delivery_id}/custody/verify-pickup` | Assigned verified `delivery_partner`, `admin` | Verifies pickup OTP/QR, writes immutable pickup custody event, transitions delivery to `collected` and allocation to `in_delivery`. |
| `POST` | `/api/logistics/intelligence/deliveries/{delivery_id}/custody/verify-dropoff` | Assigned `delivery_partner`, `admin` | Enforces required temperature reading for cold-chain lots, writes dropoff proof custody event, sets `delivered` & `payout_eligible`, emits `delivery.confirmed`. |
| `GET` | `/api/logistics/intelligence/deliveries/{delivery_id}/temperature` | `delivery_partner`, `business`, `organization`, `admin` | Lists logged temperature readings for a delivery. |
| `POST` | `/api/logistics/intelligence/deliveries/{delivery_id}/temperature` | Assigned `delivery_partner`, `admin` | Logs manual or `iot_sensor` temperature reading, checks food-category thermal thresholds, creates violation alert & safety record if out of range. |
| `POST` | `/api/logistics/intelligence/deliveries/{delivery_id}/fail` | Assigned `delivery_partner`, `admin` | Marks an active delivery `failed` and generates `delivery_incidents` record with food-safety recoverability check and recovery recommendations. |
| `POST` | `/api/logistics/intelligence/deliveries/{delivery_id}/recover` | `admin` (all strategies), assigned `delivery_partner` (`retry_original_recipient` only) | Executes recovery (`retry_original_recipient`, `reassign_driver`, `redirect_organization` to verified org only, or `quarantine`). |
| `GET` | `/api/logistics/intelligence/performance` | `delivery_partner`, `admin` | Computes real driver KPIs: completed deliveries, failures, cold-chain compliance %, verified custody handovers. |
| `POST` | `/api/logistics/deliveries/{delivery_id}/unassign` | Assigned `delivery_partner`, `admin` | Releases an uncollected (`pickup_scheduled`) assignment back to `ready_for_dispatch` / `pending_funding`. |
| `POST` | `/api/logistics/deliveries/{delivery_id}/recipient-confirm` | `organization` (recipient), `admin` | Independently confirms receipt condition (`intact`, `short_quantity`, `partial_damage`, `temperature_concern`), updates `organization_stock`, and logs incident if damaged. |

---

## 5. Sponsor Impact Intelligence (`/api/sponsor/intelligence/*`)

| Method | Path | Allowed Roles | Purpose & Behavior |
|---|---|---|---|
| `GET` | `/api/sponsor/intelligence/recommendations` | `sponsor`, `admin` | Ranks open funding campaigns by urgency, demand gap, expiry window, and sponsor objective (`?objective=`, `?organization_id=`). |
| `GET` | `/api/sponsor/intelligence/impact-tracker` | `sponsor`, `admin` | Computes 4 strictly separated outcome weights (`food_funded_kg`, `food_allocated_kg`, `food_delivered_kg`, `recipient_confirmed_kg`), verified meals, and date-range totals. |
| `GET` | `/api/sponsor/intelligence/report` | `sponsor`, `admin` | Exports corporate impact summary as `format=json` or downloadable `format=csv` including methodology notes. |
| `GET` | `/api/sponsor/intelligence/recurring` | `sponsor`, `admin` | Lists recurring pledge plans alongside gateway recurring-billing capability metadata (`PAYPAL_WEBHOOK_ID` gate). |
| `POST` | `/api/sponsor/intelligence/recurring` | `sponsor`, `admin` | Creates a recurring sponsorship pledge plan; rejects `authorization_confirmed=false` with HTTP `422`. |
| `PATCH` | `/api/sponsor/intelligence/recurring/{plan_id}` | `sponsor` (owner), `admin` | Updates plan status (`active`, `paused`, `cancelled`). |

---

## 6. Admin Governance & Cross-Role Enhancements (`/api/admin/intelligence/*`, `/api/admin/*`, `/api/requests/*`)

| Method | Path | Allowed Roles | Purpose & Behavior |
|---|---|---|---|
| `POST` | `/api/admin/users/{user_id}/suspend` | `admin` | Suspends or reactivates user access independently of partner `verified` status. |
| `DELETE` | `/api/requests/{request_id}` | `organization` (owner), `admin` | Withdraws an organization's `pending_business_review` direct surplus request. |
| `POST` | `/api/admin/intelligence/anomalies/scan` | `admin` | Scans lots, allocations, deliveries, incidents, and transactions for duplicates, over-allocations, repeated failures, or orphan/mismatch patterns into `anomaly_cases`. |
| `GET` | `/api/admin/intelligence/anomalies` | `admin` | Lists anomaly review cases. |
| `POST` | `/api/admin/intelligence/anomalies/{case_id}/decision` | `admin` | Records admin review decision (`under_review`, `dismissed`, `action_taken`) and audit log entry without auto-banning users. |
| `GET` | `/api/admin/intelligence/network-health` | `admin` | Combines Balancer zones, area surplus/deficit summary, open emergencies, and bottlenecks (`?category=`, `?city=`). |
| `GET` | `/api/admin/intelligence/org-reliability` | `admin` | Objective operational reliability metrics per organization (verified status separated from receipt confirmations, handling compliance, incidents). |
| `GET` | `/api/admin/intelligence/emergency-allocations/suggestions` | `admin` | Matches open `emergency_requests` with eligible safe surplus lots and compatible couriers. |
| `POST` | `/api/admin/intelligence/emergency-allocations/commit` | `admin` | Locks lot atomically, creates allocation, campaign, delivery, and marks emergency request `matched`. |
| `GET` | `/api/admin/intelligence/incidents` | `admin` | Lists all `food_safety_records` safety incidents and `delivery_incidents`. |
| `POST` | `/api/admin/intelligence/incidents` | `admin`, `delivery_partner`, `organization`, `business` | Reports spoilage/temp violation/quality incident; if `quarantine_lot=true`, cascades lot quarantine via `safety.quarantined` event. |
| `PATCH` | `/api/admin/intelligence/incidents/{incident_id}` | `admin` | Updates investigation status (`investigating`, `quarantined`, `resolved`, `closed`) and optional `release_quarantine`. |
| `GET` | `/api/admin/intelligence/reconciliation` | `admin` | Reconciles completed sponsor transactions vs. campaign funded amounts, duplicate order IDs, orphan funded campaigns, and unpaid delivered payouts. |
| `GET` | `/api/admin/intelligence/environmental-impact` | `admin` | Computes physically recovered vs. recipient-confirmed weights and EPA/WRAP baseline CO2e estimates with explicit methodology disclosure. |

