# SurplusConnect AI — Comprehensive Technical & Functional Role/Feature Audit

**Audit Scope:** Strictly Read-Only Inspection of `d:\surplusconnect-ai` (Zero source code, schema, API, database, or UI modifications performed)  
**Deliverable:** `d:\surplusconnect-ai\SURPLUSCONNECT_ROLE_FEATURE_AUDIT.md`

---

## 1. Executive Summary

SurplusConnect AI is a full-stack surplus food and grocery redistribution platform built with a **Next.js 16 App Router (React 19 + TypeScript + Tailwind CSS v4)** frontend and an asynchronous **FastAPI (Python + Pydantic v2)** backend. Across **60 audited features and sub-features** spanning the public portal, shared cross-role subsystems, and all five operational roles (`business`, `organization`, `delivery_partner`, `sponsor`, `admin`):

| Classification | Count | Share | Notes |
| --- | ---: | ---: | --- |
| `IMPLEMENTED AND VERIFIED` | 27 | 45.0% | End-to-end backend + UI + persistence + tests/browser verified |
| `IMPLEMENTED BUT NOT FULLY VERIFIED` | 3 | 5.0% | Production-gated dev seeding; PayPal capture/payout live server settlement (monkeypatched in automated tests) |
| `PARTIALLY IMPLEMENTED` | 17 | 28.3% | Backend/UI contract drifts, missing guards, unused backend APIs, or incomplete enforcement |
| `INACTIVE INTEGRATION` | 3 | 5.0% | Code exists; runtime env keys (`GEMINI_API_KEY`, `GOOGLE_MAPS_API_KEY`, `PAYPAL_WEBHOOK_ID`) are unset |
| `UI ONLY / MOCKED` | 0 | 0.0% | All UI dashboards call live FastAPI endpoints (note: ML engines train on synthetic bootstrap data in code) |
| `NOT IMPLEMENTED` | 10 | 16.7% | Missing operational controls, dispute/failure states, refunds, and self-service editing |
| **Total Features Inspected** | **60** | **100.0%** | |

### Key Highlights & Top Architectural Risks
1. **Production Environment Running on Local JSON Fallback:** `backend/.env` sets `APP_ENV=production` while `MONGODB_URI` is unset and `REQUIRE_MONGODB_IN_PROD` defaults to `False` ([config.py](file:///d:/surplusconnect-ai/backend/app/config.py#L43)), causing the server to operate on in-memory `mongomock-motor` backed by [local_store.json](file:///d:/surplusconnect-ai/backend/data/local_store.json) (`20` users, `17` lots, `17` allocations, `9` deliveries). Multi-worker scaling would break single-process `asyncio.Lock` concurrency controls ([database.py](file:///d:/surplusconnect-ai/backend/app/database.py#L51-L59)).
2. **Broken Runtime API Contract in AI Chat Console (`F-10`):** `POST /api/agent/chat` returns `{ response_text, tool_calls: [{ tool, arguments, result }], ai_provider }` ([gemini_service.py](file:///d:/surplusconnect-ai/backend/app/services/gemini_service.py#L239-L285)), whereas [api.ts](file:///d:/surplusconnect-ai/frontend/src/lib/api.ts#L423-L432) and [agent/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/agent/page.tsx#L120-L125) read `res.answer` and `tc.name` — rendering `undefined` (blank text) for chat replies and empty tool labels in the UI.
3. **Storage Hub Enum Validation Bug (`F-59`):** Admin Storage Hub modal ([admin/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/admin/page.tsx#L1008)) offers `"dry"` instead of backend schema enum `"dry_bulk"` ([schemas.py](file:///d:/surplusconnect-ai/backend/app/models/schemas.py#L18-L22)), triggering HTTP `422` when selected.
4. **Verification / Suspension Enforcement Gap (`F-53`):** `verify_or_suspend_user` ([admin.py](file:///d:/surplusconnect-ai/backend/app/routers/admin.py#L54-L96)) toggles `user.verified`, and `require_verified_user` ([auth.py](file:///d:/surplusconnect-ai/backend/app/auth.py#L119-L126)) is defined but **never imported or used**. Pausing verification does not revoke JWTs, block `/login`, or stop businesses/sponsors/orgs from listing, donating, or accepting matches.
5. **Password Reset Delivery Dead End (`F-05`):** `POST /api/auth/forgot-password` persists a 30-minute token in `password_resets` ([auth.py](file:///d:/surplusconnect-ai/backend/app/routers/auth.py#L148-L186)), but no email/SMTP provider exists, leaving users unable to obtain the token on [forgot-password/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/forgot-password/page.tsx) without DB/admin access.

---

## 2. Project Architecture & Tech Stack

### 2.1 Frontend Architecture & Frameworks
- **Framework:** Next.js `16.1.6` (App Router, `'use client'` interactive portals), React `19.2.3`, TypeScript `5` ([package.json](file:///d:/surplusconnect-ai/frontend/package.json#L11-L31)).
- **Styling & Design System:** Tailwind CSS `4.2.2` (`@tailwindcss/postcss`), custom theme tokens in [globals.css](file:///d:/surplusconnect-ai/frontend/src/app/globals.css#L3-L27) (`#202923` charcoal, `#344B3C` forest, `#A3D65C` lime, `#EAF4D9` light lime, `#F8FAF5` canvas), `clsx` + `tailwind-merge`.
- **UI & Visualization Libraries:**
  - Icons: `lucide-react` `0.577.0`
  - Charts: `recharts` `3.7.0` ([ImpactCharts.tsx](file:///d:/surplusconnect-ai/frontend/src/components/charts/ImpactCharts.tsx))
  - Animations: `framer-motion` `12.38.0` ([RedistributionWorkflowViz.tsx](file:///d:/surplusconnect-ai/frontend/src/components/landing/RedistributionWorkflowViz.tsx))
  - Geospatial Maps: `leaflet` `1.9.4`, `react-leaflet` `5.0.0`, `react-leaflet-cluster` `4.0.0` (loaded client-side via `next/dynamic(..., { ssr: false })` in [LogisticsMap.tsx](file:///d:/surplusconnect-ai/frontend/src/components/maps/LogisticsMap.tsx) and [LocationPickerModal.tsx](file:///d:/surplusconnect-ai/frontend/src/components/maps/LocationPickerModal.tsx)).
- **State & Networking:** Centralized HTTP client (`fetch` wrapper `request<T>` in [api.ts](file:///d:/surplusconnect-ai/frontend/src/lib/api.ts#L11-L69)) injecting `Bearer` JWT from `localStorage` (`sc_token`, `sc_user`), managed by React Context ([auth-context.tsx](file:///d:/surplusconnect-ai/frontend/src/lib/auth-context.tsx)). API base URL configured via `NEXT_PUBLIC_API_URL` (defaults to `http://localhost:8000` in [api.ts](file:///d:/surplusconnect-ai/frontend/src/lib/api.ts#L5); `frontend/.env.local` does not currently exist).

### 2.2 Backend Architecture & Frameworks
- **Framework:** FastAPI `0.115.6`, Uvicorn `0.34.0`, Pydantic `2.10.6` + `pydantic-settings` ([requirements.txt](file:///d:/surplusconnect-ai/backend/requirements.txt), [main.py](file:///d:/surplusconnect-ai/backend/app/main.py)).
- **Security & Rate Limiting:** PyJWT (`HS256`) + direct `bcrypt` hashing in [auth.py](file:///d:/surplusconnect-ai/backend/app/auth.py#L43-L69); sliding-window in-memory IP rate limiter (`rate_limit`) and control-char text sanitizer (`sanitize_text`) in [security.py](file:///d:/surplusconnect-ai/backend/app/security.py); HTTP security headers middleware (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`) + safe 500 exception handler in [main.py](file:///d:/surplusconnect-ai/backend/app/main.py#L97-L110).

### 2.3 Database Technology & Data Models
- **Engine (`database.py`):** Dual-mode async wrapper `DatabaseManager` ([database.py](file:///d:/surplusconnect-ai/backend/app/database.py#L31-L157)):
  - Primary: MongoDB Atlas (`motor.motor_asyncio.AsyncIOMotorClient`) when `MONGODB_URI` is set and reachable.
  - Fallback: `mongomock-motor` in-memory store hydrated from and persisted via atomic temp-file swap to [local_store.json](file:///d:/surplusconnect-ai/backend/data/local_store.json) (`db_mode="local_disk_fallback"`).
- **16 Persisted Collections:** `users`, `inventory_lots`, `surplus_requests`, `allocations`, `allocation_outcomes`, `demand_history`, `demand_forecasts`, `deliveries`, `funding_campaigns`, `transactions`, `notifications`, `password_resets`, `agent_runs`, `approval_requests`, `audit_logs`, `storage_hubs`.
- **Indexes Created (`database.py:160-179`):** Unique indexes on `users.email`, `users.id`, `inventory_lots.id`, `surplus_requests.id`, `allocations.id`, `deliveries.id`, `funding_campaigns.id`, `transactions.id`, `notifications.id`, `password_resets.token`, `agent_runs.id`, `approval_requests.id`; compound/query indexes on `inventory_lots (business_id, status)`, `surplus_requests (inventory_id, status)`, `notifications (user_id, read, created_at)`, `password_resets.expires_at`.
- **Concurrency Locking:** Per-lot (`_lot_locks[lot_id]`) and per-campaign (`_campaign_locks[campaign_id]`) `asyncio.Lock` instances ([database.py](file:///d:/surplusconnect-ai/backend/app/database.py#L51-L59)). Effective within one Uvicorn worker; not safe across multi-process/multi-pod deployments.

### 2.4 Authentication & Authorization Implementation
- **Registration & Provisioning:** Public `/api/auth/register` supports 4 roles (`business`, `organization`, `delivery_partner`, `sponsor`) and explicitly rejects `admin` at schema level ([schemas.py](file:///d:/surplusconnect-ai/backend/app/models/schemas.py#L109-L114)) and route level ([auth.py](file:///d:/surplusconnect-ai/backend/app/routers/auth.py#L44-L48)). Delivery partners start `verified=False`; all other roles start `verified=True`. Admin accounts are created only via env bootstrap ([main.py](file:///d:/surplusconnect-ai/backend/app/main.py#L23-L57)), CLI script ([create_admin.py](file:///d:/surplusconnect-ai/backend/scripts/create_admin.py)), or `POST /api/admin/users/provision-admin` ([admin.py](file:///d:/surplusconnect-ai/backend/app/routers/admin.py#L99-L147)).
- **Login & JWT:** `POST /api/auth/login` verifies bcrypt hash and optional `expected_role` portal validation (`403` on mismatch), issuing `HS256` JWT containing `sub`, `email`, `role`, `iat`, `exp` (10080 min / 7 days default in `.env`).
- **Frontend Guards:** [RoleGuard.tsx](file:///d:/surplusconnect-ai/frontend/src/components/layout/RoleGuard.tsx#L50) restricts routes per role while allowing `user.role === "admin"` to open any guarded portal; [AppShell.tsx](file:///d:/surplusconnect-ai/frontend/src/components/layout/AppShell.tsx) renders role-filtered sidebar/mobile navigation.

### 2.5 API Structure
11 FastAPI routers mounted in [main.py](file:///d:/surplusconnect-ai/backend/app/main.py#L112-L142):
- `/api/auth` ([auth.py](file:///d:/surplusconnect-ai/backend/app/routers/auth.py)) — register, login, forgot/reset password, `/me`, `/location`, `/demo-accounts`
- `/api/inventory` ([inventory.py](file:///d:/surplusconnect-ai/backend/app/routers/inventory.py)) — CRUD, filtering, `/analyze`
- `/api/requests` ([requests.py](file:///d:/surplusconnect-ai/backend/app/routers/requests.py)) — organization pull requests & business decision
- `/api/matching` ([matching.py](file:///d:/surplusconnect-ai/backend/app/routers/matching.py)) — manual match run, allocations list, organization accept/decline
- `/api/demand` ([demand.py](file:///d:/surplusconnect-ai/backend/app/routers/demand.py)) — 7-day forecast intelligence, demand signal update
- `/api/logistics` ([logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py)) — partners, deliveries, route preview, assign, status update, Nominatim geocode, OSRM road route, network map
- `/api/funding` ([funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py)) — campaigns, funding plan update, PayPal orders create/cancel/capture, payouts, webhook, payout status, transactions
- `/api/agent` ([agent.py](file:///d:/surplusconnect-ai/backend/app/routers/agent.py)) — LangGraph coordinate, chat console, agent runs, approvals list & resolution
- `/api/admin` ([admin.py](file:///d:/surplusconnect-ai/backend/app/routers/admin.py)) — overview, verify/pause user, provision admin, storage hubs
- `/api/analytics` ([analytics.py](file:///d:/surplusconnect-ai/backend/app/routers/analytics.py)) — live vs demo-seed impact metrics
- `/api/notifications` ([notifications.py](file:///d:/surplusconnect-ai/backend/app/routers/notifications.py)) — list, mark read, mark all read
- `/api/health` ([main.py](file:///d:/surplusconnect-ai/backend/app/main.py#L124-L142)) — runtime DB/integration telemetry

### 2.6 AI / ML & Agentic Components
1. **Surplus Detection & Safety Validator ([surplus_detector.py](file:///d:/surplusconnect-ai/backend/app/ml/surplus_detector.py)):**
   - **Rule Layer:** Hard-enforces `CATEGORY_STORAGE_RULES` (e.g., dairy requires refrigerated/frozen; frozen_goods requires frozen), expiry check, minimum safe rescue windows (`2.0h` / `3.0h`), and HITL safety flags (`prepared_meals`, `<= 18h` left, cold-chain `>= 90 kg`).
   - **ML Layer:** `RandomForestClassifier` (`surplus_probability`) + `GradientBoostingRegressor` (`spoilage_urgency_score`). **Critically, both train exclusively on 360 synthetic rows generated by `np.random.default_rng(42)` on startup; `observed_samples_count` stays `0` with no retraining pipeline.**
2. **Demand Forecasting Engine ([demand_forecaster.py](file:///d:/surplusconnect-ai/backend/app/ml/demand_forecaster.py)):**
   - `GradientBoostingRegressor` trained on 420 synthetic rows to output 7-day forecast intervals (`1.0 ± 0.16 * pred`). Supports `retrain_with_history()` blending `demand_history` records once `len(history_docs) >= 10` (currently `0` rows exist in `local_store.json`).
3. **Deterministic Matching & Fallback Engine ([matching_engine.py](file:///d:/surplusconnect-ai/backend/app/services/matching_engine.py)):**
   - Weighted deterministic formula (`0.35*proximity + 0.30*urgency + 0.20*demand_fit + 0.15*capacity_fit + 6.0 category_bonus`, capped at `99.5`) using straight-line `haversine_km`, multi-org capacity-aware splitting, progressive geographic fallback (`10 km` -> `tier_1_metro` `>=25 km` -> `tier_2_corridor` `>=50 km` -> `tier_3_regional`), `storage_hubs` lookup, and `+8h` future rescue windows.
4. **LangGraph Orchestrator ([langgraph_agent.py](file:///d:/surplusconnect-ai/backend/app/services/langgraph_agent.py)):**
   - Compiled 5-node `StateGraph`: `analyze_surplus` -> conditional `_route_after_safety` -> `match_and_fallback` -> `logistics_and_funding` -> `persist_and_gate` -> `synthesize`, logging traces in `agent_runs` and triggering HITL `approval_requests` (`food_safety_approval` and `financial_logistics_approval` when cost `>= $120` or distance `> 35 km`).
5. **Gemini Interactions Service ([gemini_service.py](file:///d:/surplusconnect-ai/backend/app/services/gemini_service.py)):**
   - Uses `google-genai` `client.interactions.create(model="gemini-3.8-flash", ...)` for structured safety briefs, coordination synthesis, and multi-turn tool calling (`platform_overview`, `demand_hotspots`, `coordinate_inventory`). Gracefully falls back to `deterministic_engine (GEMINI_API_KEY not configured)` when API key is missing.

### 2.7 Third-Party Integrations & Runtime Activation Status
Inspected safely without reading secret values from `backend/.env`:

| Integration | Code Implementation | Current Runtime Config | Status |
| --- | --- | --- | --- |
| PayPal Sandbox Orders v2 & Payouts v1 | [paypal_service.py](file:///d:/surplusconnect-ai/backend/app/services/paypal_service.py) | `PAYPAL_MODE=sandbox`, `PAYPAL_CLIENT_ID` & `SECRET` **SET** | Active (Create Order verified; Capture/Payout live sandbox settlement not exercised in automated tests) |
| PayPal Webhook Verification | [funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py#L466-L522) | `PAYPAL_WEBHOOK_ID` **UNSET** | `INACTIVE INTEGRATION` (Returns `503`) |
| Google Gemini API (`gemini-3.8-flash`) | [gemini_service.py](file:///d:/surplusconnect-ai/backend/app/services/gemini_service.py) | `GEMINI_API_KEY` **UNSET** | `INACTIVE INTEGRATION` (Runs deterministic engine) |
| OpenStreetMap Nominatim & OSRM | [maps_service.py](file:///d:/surplusconnect-ai/backend/app/services/maps_service.py) | `NOMINATIM_BASE_URL` / `OSRM_BASE_URL` public defaults | Active (rate-limited at `1.05s` spacing for Nominatim) |
| Google Geocoding / Routes API v2 | [maps_service.py](file:///d:/surplusconnect-ai/backend/app/services/maps_service.py#L140-L246) | `GOOGLE_MAPS_API_KEY` **UNSET** | `INACTIVE INTEGRATION` (Uses OSM/OSRM/Haversine) |
| MongoDB Atlas | [database.py](file:///d:/surplusconnect-ai/backend/app/database.py) | `MONGODB_URI` **UNSET** | Fallback (`mongomock-motor` + `local_store.json`) |
| Email / SMTP Provider | None | None | `NOT IMPLEMENTED` |

### 2.8 Background Jobs, Real-Time Mechanisms & Deployment
- **Background Jobs:** Single in-process `asyncio` task (`AutomationService._loop` in [automation_service.py](file:///d:/surplusconnect-ai/backend/app/services/automation_service.py#L28-L45)) running every `60s` (plus on-demand during `GET /api/inventory`) to mark expired lots `expired`, reject pending surplus requests on expired lots, cancel open funding campaigns/pending deliveries, mark unapproved `proposed` allocations expired, and send `<=4h` expiry-warning notifications once per lot (`expiry_alert_sent`).
- **Real-Time Communication:** **None (no WebSockets, no SSE).** Live updates rely on 25-second polling in [NotificationBell.tsx](file:///d:/surplusconnect-ai/frontend/src/components/layout/NotificationBell.tsx#L39-L44) and manual page refreshes.
- **Deployment Config:** No `Dockerfile`, `docker-compose.yml`, CI/CD workflows, or cloud deployment manifests exist in the repository; local execution uses `uvicorn app.main:app` and `next dev` / `next build`.

---

## 3. Master Feature Count & Role-by-Role Feature Audit

### 3.1 Classification Key
- **`IMPLEMENTED AND VERIFIED`**: Complete backend + frontend + DB persistence, verified via source code and test/UI checks.
- **`IMPLEMENTED BUT NOT FULLY VERIFIED`**: Implemented cleanly across layers, but gated off in current runtime config or monkeypatched during automated test verification.
- **`PARTIALLY IMPLEMENTED`**: Exists in part, but suffers from contract bugs, missing UI controls, unguarded transitions, or incomplete authorization enforcement.
- **`UI ONLY / MOCKED`**: UI renders without live backend logic or persistence.
- **`INACTIVE INTEGRATION`**: Backend code exists for an external service whose required API credentials/webhooks are unset in current environment.
- **`NOT IMPLEMENTED`**: Referenced or operationally expected workflow with no backend endpoint or UI support.

### 3.2 Shared, Public & Cross-Role Features (`F-01` – `F-13`)

| ID | Feature / Subfeature | Classification | Backend Evidence | Frontend Evidence | Notes & Gaps |
| --- | --- | --- | --- | --- | --- |
| `F-01` | Customer-Facing Landing Page & Live Impact Counter | `IMPLEMENTED AND VERIFIED` | `GET /api/analytics/impact` ([analytics.py](file:///d:/surplusconnect-ai/backend/app/routers/analytics.py#L15-L67)) | [page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/page.tsx), [AmbientHeroBackdrop.tsx](file:///d:/surplusconnect-ai/frontend/src/components/landing/AmbientHeroBackdrop.tsx), [RedistributionWorkflowViz.tsx](file:///d:/surplusconnect-ai/frontend/src/components/landing/RedistributionWorkflowViz.tsx) | Displays live DB impact stats + category chart; hero visualization panel is explicitly labeled `"Illustrative"`. |
| `F-02` | Role-Aware Registration + Geo-Pin Onboarding | `IMPLEMENTED AND VERIFIED` | `POST /api/auth/register` ([auth.py](file:///d:/surplusconnect-ai/backend/app/routers/auth.py#L37-L114)), `RegisterRequest` ([schemas.py](file:///d:/surplusconnect-ai/backend/app/models/schemas.py#L88-L114)) | [register/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/register/page.tsx), [LocationPickerModal.tsx](file:///d:/surplusconnect-ai/frontend/src/components/maps/LocationPickerModal.tsx) | Supports 4 roles + storage capabilities, vehicle capacity, cold-chain certification, and map pin selection. |
| `F-03` | Role-Validated Login, JWT Session & Rate Limiting | `IMPLEMENTED AND VERIFIED` | `POST /api/auth/login` ([auth.py](file:///d:/surplusconnect-ai/backend/app/routers/auth.py#L117-L141)), `rate_limit` ([security.py](file:///d:/surplusconnect-ai/backend/app/security.py)) | [login/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/login/page.tsx), [RoleLoginForm.tsx](file:///d:/surplusconnect-ai/frontend/src/components/auth/RoleLoginForm.tsx), [auth-context.tsx](file:///d:/surplusconnect-ai/frontend/src/lib/auth-context.tsx) | Enforces `expected_role` (`403` on portal mismatch) and `20 req/min` rate limit. |
| `F-04` | Self-Admin Registration Blocking & Admin Provisioning | `IMPLEMENTED AND VERIFIED` | `disallow_self_admin_registration` ([schemas.py](file:///d:/surplusconnect-ai/backend/app/models/schemas.py#L109-L114)), `_ensure_bootstrap_admin` ([main.py](file:///d:/surplusconnect-ai/backend/app/main.py#L23-L57)), [create_admin.py](file:///d:/surplusconnect-ai/backend/scripts/create_admin.py) | Blocked in [roles.ts](file:///d:/surplusconnect-ai/frontend/src/lib/roles.ts) & [register/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/register/page.tsx) | Tested in pytest `test_health_and_demo_accounts_and_rbac`. |
| `F-05` | Self-Service Password Recovery (`forgot` / `reset`) | `PARTIALLY IMPLEMENTED` | `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` ([auth.py](file:///d:/surplusconnect-ai/backend/app/routers/auth.py#L144-L224)) | [forgot-password/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/forgot-password/page.tsx) | **Gap:** Token is saved to `password_resets` (`30m` TTL) but never emailed or sent; UI prompts user to paste a token they cannot self-retrieve. |
| `F-06` | Verified Profile Location Update & Cascading Sync | `IMPLEMENTED AND VERIFIED` | `PATCH /api/auth/location` ([auth.py](file:///d:/surplusconnect-ai/backend/app/routers/auth.py#L232-L284)) | [LocationPickerModal.tsx](file:///d:/surplusconnect-ai/frontend/src/components/maps/LocationPickerModal.tsx), [LogisticsMap.tsx](file:///d:/surplusconnect-ai/frontend/src/components/maps/LogisticsMap.tsx) | Rejects `(0,0)` Null Island; cascades coordinates into active lots, allocations, and pending deliveries. |
| `F-07` | Real-Time Notifications & Unread Counter | `PARTIALLY IMPLEMENTED` | `GET /api/notifications`, `POST .../read`, `POST .../read-all` ([notifications.py](file:///d:/surplusconnect-ai/backend/app/routers/notifications.py)) | [NotificationBell.tsx](file:///d:/surplusconnect-ai/frontend/src/components/layout/NotificationBell.tsx#L39-L44) | Persistent DB notifications work, but **no WebSockets/SSE** exist — relies on `25s` interval polling. |
| `F-08` | Interactive Donation Network Map & OSRM Road Routing | `IMPLEMENTED AND VERIFIED` | `GET /api/logistics/network-map`, `POST /api/logistics/road-route`, `GET /api/logistics/geocode` ([logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py#L414-L576)), [maps_service.py](file:///d:/surplusconnect-ai/backend/app/services/maps_service.py) | [LogisticsMap.tsx](file:///d:/surplusconnect-ai/frontend/src/components/maps/LogisticsMap.tsx), [LeafletNetworkCanvas.tsx](file:///d:/surplusconnect-ai/frontend/src/components/maps/LeafletNetworkCanvas.tsx) | Real OSM tiles, marker clustering, polyline decoding, OSRM caching. Note: `/geocode` is public/unauthenticated; `/network-map` exposes all non-demo org pins across tenants. |
| `F-09` | Google Maps / Routes v2 API Upgrade | `INACTIVE INTEGRATION` | `geocode_google`, `compute_google_route` ([maps_service.py](file:///d:/surplusconnect-ai/backend/app/services/maps_service.py#L140-L246)) | N/A (Transparent via backend route) | `GOOGLE_MAPS_API_KEY` is unset; silently defaults to OSM/OSRM/Haversine. |
| `F-10` | AI Coordination Agent Interactive Chat Console | `PARTIALLY IMPLEMENTED` | `POST /api/agent/chat` ([agent.py](file:///d:/surplusconnect-ai/backend/app/routers/agent.py#L54-L154)), `run_agent_chat` ([gemini_service.py](file:///d:/surplusconnect-ai/backend/app/services/gemini_service.py#L197-L285)) | [agent/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/agent/page.tsx#L120-L125,L348-L366), [api.ts](file:///d:/surplusconnect-ai/frontend/src/lib/api.ts#L423-L432) | **Bug:** Backend returns `response_text` and `tool_calls[].tool`, but `api.ts` and `agent/page.tsx` read `res.answer` and `tc.name` (`undefined`), leaving reply body & tool name blank in chat UI! |
| `F-11` | Live Gemini 3.8 Flash AI Reasoning & Explanations | `INACTIVE INTEGRATION` | [gemini_service.py](file:///d:/surplusconnect-ai/backend/app/services/gemini_service.py#L31-L285) | [AiResponseCard.tsx](file:///d:/surplusconnect-ai/frontend/src/components/agent/AiResponseCard.tsx) | `GEMINI_API_KEY` is unset; all calls run deterministic template fallback (`ai_provider: deterministic_engine`). |
| `F-12` | Demo Account Seeding & Quick Login Panel | `IMPLEMENTED BUT NOT FULLY VERIFIED` | `GET /api/auth/demo-accounts` ([auth.py](file:///d:/surplusconnect-ai/backend/app/routers/auth.py#L287-L311)), [seed_service.py](file:///d:/surplusconnect-ai/backend/app/services/seed_service.py) | [RoleLoginForm.tsx](file:///d:/surplusconnect-ai/frontend/src/components/auth/RoleLoginForm.tsx) | Intentionally gated off when `APP_ENV=production` or `ENABLE_DEV_SEED=false` (current runtime returns `404`). |
| `F-13` | Responsive Portal Layout & RoleGuard RBAC Routing | `IMPLEMENTED AND VERIFIED` | JWT role claims via `require_roles` ([auth.py](file:///d:/surplusconnect-ai/backend/app/auth.py#L106-L116)) | [AppShell.tsx](file:///d:/surplusconnect-ai/frontend/src/components/layout/AppShell.tsx), [RoleGuard.tsx](file:///d:/surplusconnect-ai/frontend/src/components/layout/RoleGuard.tsx), [dashboard/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/page.tsx) | Desktop sidebar, mobile bottom nav + drawer, and role redirects work cleanly. |

---

### 3.3 Role 1: Business Donor (`business`) (`F-14` – `F-23`)

| ID | Feature / Subfeature | Classification | Backend Evidence | Frontend Evidence | Notes & Gaps |
| --- | --- | --- | --- | --- | --- |
| `F-14` | Business Dashboard KPIs & Pipeline Overview | `IMPLEMENTED AND VERIFIED` | `GET /api/inventory`, `GET /api/requests`, `GET /api/matching/allocations`, `GET /api/logistics/deliveries` | [business/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/business/page.tsx#L168-L185,L278-L307) | Live KPIs for active listings, pending requests, matched kg, completed pickups. |
| `F-15` | Create Surplus Inventory Lot + Food Safety Validation + Auto-Coordinate | `IMPLEMENTED AND VERIFIED` | `POST /api/inventory` ([inventory.py](file:///d:/surplusconnect-ai/backend/app/routers/inventory.py#L134-L219)), `SurplusDetectionEngine` | [InventoryFormModal.tsx](file:///d:/surplusconnect-ai/frontend/src/components/inventory/InventoryFormModal.tsx) | Enforces expiry future check (`422`), category-storage rules, optional `auto_coordinate` LangGraph run. |
| `F-16` | Standalone Surplus Re-Analysis Endpoint | `PARTIALLY IMPLEMENTED` | `POST /api/inventory/{lot_id}/analyze` ([inventory.py](file:///d:/surplusconnect-ai/backend/app/routers/inventory.py#L222-L248)) | `api.analyzeInventory` defined ([api.ts](file:///d:/surplusconnect-ai/frontend/src/lib/api.ts#L185)), **unused in UI** | Backend route works; no "Re-analyze" button exists in Business UI. |
| `F-17` | Edit Surplus Lot Details | `PARTIALLY IMPLEMENTED` | `PATCH /api/inventory/{lot_id}` ([inventory.py](file:///d:/surplusconnect-ai/backend/app/routers/inventory.py#L290-L355)) | [InventoryFormModal.tsx](file:///d:/surplusconnect-ai/frontend/src/components/inventory/InventoryFormModal.tsx#L86-L104) | **Gap:** Backend does NOT reject lowering `quantity_kg` below already-allocated `allocated_total_kg`, nor does extending `expires_at` recover an `expired` lot. |
| `F-18` | Delete Surplus Lot | `PARTIALLY IMPLEMENTED` | `DELETE /api/inventory/{lot_id}` ([inventory.py](file:///d:/surplusconnect-ai/backend/app/routers/inventory.py#L358-L399)) | [business/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/business/page.tsx#L118-L141), [business/inventory/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/business/inventory/page.tsx) | Blocks deletion if delivery is `collected`/`in_transit`/`delivered`, **but silently orphans `funded` funding campaigns/transactions without refunding sponsor payments** (`delete_many` only removes `status: "open"`). |
| `F-19` | Manually Close / Withdraw / Cancel Surplus Lot | `NOT IMPLEMENTED` | None | None | Business must hard-delete a lot instead of archiving or cancelling it cleanly while preserving history. |
| `F-20` | Dedicated Inventory Search, Category/Storage Filter & View | `IMPLEMENTED AND VERIFIED` | `GET /api/inventory` query filters ([inventory.py](file:///d:/surplusconnect-ai/backend/app/routers/inventory.py#L50-L131)) | [business/inventory/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/business/inventory/page.tsx), [InventoryCard.tsx](file:///d:/surplusconnect-ai/frontend/src/components/inventory/InventoryCard.tsx) | Card + Table views, remaining kg calculation, urgent expiry warnings, fallback cards. |
| `F-21` | Manual Matching & Fallback Re-Run (`Run Matching`) | `IMPLEMENTED AND VERIFIED` | `POST /api/agent/coordinate` ([agent.py](file:///d:/surplusconnect-ai/backend/app/routers/agent.py#L23-L51)), `POST /api/matching/inventory/{lot_id}/run` ([matching.py](file:///d:/surplusconnect-ai/backend/app/routers/matching.py#L22-L48)) | [business/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/business/page.tsx#L143-L165), [agent/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/agent/page.tsx#L141-L164) | Triggers LangGraph pipeline under `get_lot_lock` and displays splits + fallback radius. |
| `F-22` | Approve or Reject Direct Organization Requests | `IMPLEMENTED AND VERIFIED` | `POST /api/requests/{id}/decision` ([requests.py](file:///d:/surplusconnect-ai/backend/app/routers/requests.py#L190-L516)) | [business/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/business/page.tsx#L94-L116,L379-L416) | Serializes concurrent approvals via `get_lot_lock`, creates allocation, campaign, delivery, optional safety gate, and notifications. |
| `F-23` | Partial Request Quantity Approval (`approved_kg`) | `PARTIALLY IMPLEMENTED` | `SurplusRequestDecision.approved_kg` ([schemas.py](file:///d:/surplusconnect-ai/backend/app/models/schemas.py#L384), [requests.py](file:///d:/surplusconnect-ai/backend/app/routers/requests.py#L271)) | [business/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/business/page.tsx#L94-L103) | Backend validates and allocates partial `approved_kg`, **but UI `handleDecideRequest` hardcodes full approval without any partial quantity input modal**. |

---

### 3.4 Role 2: Recipient Organization (`organization`) (`F-24` – `F-33`)

| ID | Feature / Subfeature | Classification | Backend Evidence | Frontend Evidence | Notes & Gaps |
| --- | --- | --- | --- | --- | --- |
| `F-24` | Organization Dashboard KPIs & 7-Day Demand Forecast Chart | `IMPLEMENTED AND VERIFIED` | `GET /api/demand/intelligence` ([demand.py](file:///d:/surplusconnect-ai/backend/app/routers/demand.py#L25-L73)) | [organization/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/organization/page.tsx), [ImpactCharts.tsx](file:///d:/surplusconnect-ai/frontend/src/components/charts/ImpactCharts.tsx) | Displays active offers, receiving capacity, forecast chart, and collection history table. |
| `F-25` | Browse Available Surplus Inventory with Multi-Filter Search | `IMPLEMENTED AND VERIFIED` | `GET /api/inventory?available_only=true` ([inventory.py](file:///d:/surplusconnect-ai/backend/app/routers/inventory.py#L70-L131)) | [organization/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/organization/page.tsx#L735-L815) | Shows `remaining_kg`, storage compatibility check badge, category/storage/search filters. |
| `F-26` | Submit Direct Pull-Side Surplus Request | `IMPLEMENTED AND VERIFIED` | `POST /api/requests` ([requests.py](file:///d:/surplusconnect-ai/backend/app/routers/requests.py#L64-L187)) | [organization/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/organization/page.tsx#L964-L1057) | Enforces verified org check, storage compatibility (`422`), duplicate pending block (`409`), `remaining_kg` guard (`422`). |
| `F-27` | Cancel or Edit Pending Surplus Request | `NOT IMPLEMENTED` | None in [requests.py](file:///d:/surplusconnect-ai/backend/app/routers/requests.py) | Read-only tracking cards ([organization/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/organization/page.tsx#L819-L859)) | Once submitted, an organization cannot edit quantity or withdraw a `pending_business_review` request. |
| `F-28` | Accept or Decline AI-Proposed Allocation (+ Rematch) | `PARTIALLY IMPLEMENTED` | `POST /api/matching/allocations/{id}/respond` ([matching.py](file:///d:/surplusconnect-ai/backend/app/routers/matching.py#L68-L353)) | [organization/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/organization/page.tsx#L194-L259,L587-L686) | Supports funding mode selection (`sponsor_funded`, `shared_funding` 40/60, `self_funded`) & auto-rematch on decline. **Gap:** Backend does NOT guard against re-accepting/declining already `confirmed`/`delivered`/`declined` allocations, and does NOT check `verified` status for accepting matches. |
| `F-29` | Update Storage Capacity & Urgency Demand Signal | `IMPLEMENTED AND VERIFIED` | `POST /api/demand/signals` ([demand.py](file:///d:/surplusconnect-ai/backend/app/routers/demand.py#L76-L113)) | [organization/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/organization/page.tsx#L261-L295,L909-L962) | Updates user doc, writes `demand_history`, retrains `demand_forecaster`, refreshes 7-day curve. |
| `F-30` | Modify Funding Plan on Existing Open Campaign | `PARTIALLY IMPLEMENTED` | `PATCH /api/funding/campaigns/{id}/plan` ([funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py#L50-L98)) | `api.updateFundingPlan` defined ([api.ts](file:///d:/surplusconnect-ai/frontend/src/lib/api.ts#L357)), **unused in UI** | Backend supports switching funding mode post-acceptance (and unlocking delivery if switched to `self_funded`), but Organization UI has no control for it. |
| `F-31` | Organization Self-Pay via PayPal Sandbox | `PARTIALLY IMPLEMENTED` | `ORGANIZATION` permitted on `/paypal/orders` & `/capture` ([funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py#L106,L203)) | [PayPalCheckoutModal.tsx](file:///d:/surplusconnect-ai/frontend/src/components/paypal/PayPalCheckoutModal.tsx) mounted only in [sponsor/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/sponsor/page.tsx) | Backend permits orgs to pay shared/self-funded balances via PayPal, but Organization dashboard lacks any PayPal payment button/modal (`return_url` also redirects to `/dashboard/sponsor`). |
| `F-32` | Organization-Initiated Delivery Partner Assignment | `PARTIALLY IMPLEMENTED` | `ORGANIZATION` permitted on `POST /api/logistics/assign` ([logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py#L125)) | No courier assignment UI in [organization/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/organization/page.tsx) | Backend supports org choosing a partner; UI relies solely on drivers self-claiming. |
| `F-33` | Recipient Proof-of-Receipt Sign-Off or Dispute Action | `NOT IMPLEMENTED` | None (`recipient_confirmation_name` is typed by driver in [logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py#L314-L338)) | History table is read-only ([organization/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/organization/page.tsx#L875-L895)) | Recipient organization has no button/endpoint to confirm receipt independently or report damaged/short deliveries. |

---

### 3.5 Role 3: Delivery Partner (`delivery_partner`) (`F-34` – `F-42`)

| ID | Feature / Subfeature | Classification | Backend Evidence | Frontend Evidence | Notes & Gaps |
| --- | --- | --- | --- | --- | --- |
| `F-34` | Delivery Partner Portal KPIs & Admin Verification Gate | `IMPLEMENTED AND VERIFIED` | `GET /api/logistics/deliveries` returns `partner_verified: False` + `[]` ([logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py#L61-L69)) | [delivery/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/delivery/page.tsx#L219-L261) | Unverified drivers cannot view dispatch queue or claim routes (`403`). |
| `F-35` | Browse Funded Available Dispatch Assignments | `IMPLEMENTED AND VERIFIED` | `GET /api/logistics/deliveries` (`status: "ready_for_dispatch"`, `partner_id: None`) | [delivery/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/delivery/page.tsx#L298-L355) | Filters out unverified drivers and shows weight, cold-chain requirement, payout fee, pickup/dropoff cities. |
| `F-36` | Claim Delivery with Cold-Chain & Capacity Checks | `IMPLEMENTED AND VERIFIED` | `POST /api/logistics/assign` ([logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py#L121-L267)) | [delivery/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/delivery/page.tsx#L103-L124) | Blocks unverified (`403`), double-claim (`409`), missing cold-chain certification (`422`), insufficient `vehicle_capacity_kg` (`422`). |
| `F-37` | Delivery Execution Status Progression | `PARTIALLY IMPLEMENTED` | `POST /api/logistics/deliveries/{id}/status` ([logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py#L270-L411)) | [delivery/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/delivery/page.tsx#L418-L449) | Blocks dispatch while `pending_funding` or `food_safety_approval` pending. **Gap:** Backend does NOT enforce sequential transitions (UI intentionally allows skipping `collected`/`in_transit` to "Confirm Delivery" directly from `pickup_scheduled`), nor block reverting a `delivered` delivery back to `collected`. |
| `F-38` | Proof-of-Delivery & Mandatory Cold-Chain Temp Logging | `IMPLEMENTED AND VERIFIED` | [logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py#L314-L345) | POD modal in [delivery/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/delivery/page.tsx#L472-L547) | Requires `recipient_confirmation_name` and requires `temperature_verified_c` (`422` if omitted) for `refrigerated`/`frozen` loads; unlocks `payout_eligible=True`. |
| `F-39` | Release / Unassign / Reject Claimed Delivery | `NOT IMPLEMENTED` | None | None | Once a driver claims a delivery, they cannot release/unassign it back to `ready_for_dispatch` (only Admin can overwrite `partner_id` via `POST /assign`). |
| `F-40` | Failed Delivery / Incident / Delay Reporting | `NOT IMPLEMENTED` | `DeliveryStatus` has no `failed`/`delayed`/`incident` enum ([schemas.py](file:///d:/surplusconnect-ai/backend/app/models/schemas.py#L63-L70)) | None | Drivers cannot mark a pickup rejected, spoiled on arrival, or recipient-unavailable. |
| `F-41` | Delivery Partner Payout History & Live Batch Lookup | `PARTIALLY IMPLEMENTED` | `GET /api/funding/transactions` scopes to `delivery_id`, `GET /api/funding/paypal/payouts/{batch_id}` allows `DELIVERY_PARTNER` ([funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py#L525-L548)) | [delivery/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/delivery/page.tsx) shows `payout_status` badge on completed table only | Neither `/api/funding/transactions` nor `/paypal/payouts/{batch_id}` is called in `delivery/page.tsx`. |
| `F-42` | Update Vehicle Specs, Capacity & Payout Email Post-Signup | `NOT IMPLEMENTED` | Only `PATCH /api/auth/location` exists for user profile edits | None | Cannot update `vehicle_type`, `vehicle_capacity_kg`, `cold_chain_certified`, or `paypal_payout_email` after registration. |

---

### 3.6 Role 4: Sponsor (`sponsor`) (`F-43` – `F-49`)

| ID | Feature / Subfeature | Classification | Backend Evidence | Frontend Evidence | Notes & Gaps |
| --- | --- | --- | --- | --- | --- |
| `F-43` | Sponsor Dashboard KPIs & Contribution Impact | `IMPLEMENTED AND VERIFIED` | `GET /api/funding/campaigns`, `GET /api/funding/transactions` | [sponsor/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/sponsor/page.tsx#L149-L164,L275-L304) | Computes open/funded count, completed USD contributed, and estimated meals (`allocated_kg * 2.5`). |
| `F-44` | Browse, Search & Filter Open/Funded Delivery Campaigns | `IMPLEMENTED AND VERIFIED` | `GET /api/funding/campaigns` ([funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py#L27-L47)) | [sponsor/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/sponsor/page.tsx#L306-L410) | Shows progress bar, distance, weight, urgent fallback badge, and remaining USD gap. |
| `F-45` | PayPal Sandbox Order Creation (`Orders API v2`) | `IMPLEMENTED AND VERIFIED` | `POST /api/funding/paypal/orders` ([funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py#L101-L160)), [paypal_service.py](file:///d:/surplusconnect-ai/backend/app/services/paypal_service.py#L51-L119) | [PayPalCheckoutModal.tsx](file:///d:/surplusconnect-ai/frontend/src/components/paypal/PayPalCheckoutModal.tsx#L62-L98) | Supports partial/full gap contributions (`> $0.50`, `<= remaining_needed`), returns real PayPal `approval_url`. |
| `F-46` | PayPal Approval Return Handling & Order Capture | `IMPLEMENTED BUT NOT FULLY VERIFIED` | `POST /api/funding/paypal/orders/capture` ([funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py#L199-L347)) | [sponsor/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/sponsor/page.tsx#L94-L147,L256-L269), [PayPalCheckoutModal.tsx](file:///d:/surplusconnect-ai/frontend/src/components/paypal/PayPalCheckoutModal.tsx#L100-L122) | Coded with `get_campaign_lock`, capture idempotency, and campaign/delivery unlock; automated E2E tests monkeypatched `paypal_service.capture_order` rather than executing live PayPal Sandbox login+capture. |
| `F-47` | PayPal Order Cancel Before Capture & Transaction Ledger | `IMPLEMENTED AND VERIFIED` | `POST /api/funding/paypal/orders/{id}/cancel`, `GET /api/funding/transactions` ([funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py#L163-L196,L533-L570)) | [sponsor/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/sponsor/page.tsx#L101-L113,L412-L436) | Records `CREATED`, `CANCELLED`, `FAILED`, `COMPLETED` transaction statuses accurately. |
| `F-48` | Sponsor Contribution Refund / Campaign Cancellation Handling | `NOT IMPLEMENTED` | None (no PayPal Refunds v2 call in [paypal_service.py](file:///d:/surplusconnect-ai/backend/app/services/paypal_service.py)) | None | Paid sponsor contributions are trapped in `COMPLETED` if a delivery/lot never completes or is deleted/cancelled. |
| `F-49` | Sponsor Custom Campaign / General Pool Donation | `NOT IMPLEMENTED` | Campaigns created solely by allocation acceptance/requests | None | Sponsors can only fund system-generated route campaigns. |

---

### 3.7 Role 5: Admin (`admin`) (`F-50` – `F-60`)

| ID | Feature / Subfeature | Classification | Backend Evidence | Frontend Evidence | Notes & Gaps |
| --- | --- | --- | --- | --- | --- |
| `F-50` | Governance Overview KPIs, Audit Logs & Integration Status | `IMPLEMENTED AND VERIFIED` | `GET /api/admin/overview` ([admin.py](file:///d:/surplusconnect-ai/backend/app/routers/admin.py#L25-L50)) | [admin/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/admin/page.tsx#L461-L495,L780-L805) | Aggregates users, approvals, deliveries, audit logs, impact metrics, integration flags. |
| `F-51` | Food-Safety Human-in-the-Loop Gate Resolution | `IMPLEMENTED AND VERIFIED` | `POST /api/agent/approvals/{id}/decision` ([agent.py](file:///d:/surplusconnect-ai/backend/app/routers/agent.py#L214-L326)) | [admin/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/admin/page.tsx#L533-L618) | Approve unblocks allocations (`proposed`/`accepted`/`confirmed`) & lot (`matched`); Reject declines allocations, blocks lot (`blocked_unsafe`), cancels campaigns. |
| `F-52` | Financial/Logistics HITL Gate Resolution | `PARTIALLY IMPLEMENTED` | `financial_logistics_approval` created in [langgraph_agent.py](file:///d:/surplusconnect-ai/backend/app/services/langgraph_agent.py#L290-L325); checked only in `/paypal/payouts` ([funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py#L374-L385)) | [admin/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/admin/page.tsx#L533-L618) | **Gap:** Rejecting a `financial_logistics_approval` gate in `resolve_approval_gate` ([agent.py](file:///d:/surplusconnect-ai/backend/app/routers/agent.py#L246)) runs **no cascade** on `allocations`, `campaigns`, or `deliveries`; it only freezes `payout` later. |
| `F-53` | Partner & User Verification Toggle (`Verify` / `Pause`) | `PARTIALLY IMPLEMENTED` | `POST /api/admin/users/{id}/verify` ([admin.py](file:///d:/surplusconnect-ai/backend/app/routers/admin.py#L53-L96)) | [admin/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/admin/page.tsx#L666-L729) | Works for gating delivery partners & org `/requests` + auto-matching, **but `require_verified_user` ([auth.py](file:///d:/surplusconnect-ai/backend/app/auth.py#L119)) is unused**, `/login` ignores `verified`, and pausing a business/sponsor/org answering an allocation does not block access. |
| `F-54` | Account Suspension Flag, Role Reassignment, or User Deletion | `NOT IMPLEMENTED` | No `active`/`suspended` user field, no `DELETE /users` or role change endpoint | None | Pausing verification is the only governance control over users. |
| `F-55` | Admin PayPal Sandbox Delivery Partner Payout Execution | `IMPLEMENTED BUT NOT FULLY VERIFIED` | `POST /api/funding/paypal/payouts` ([funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py#L350-L463)), [paypal_service.py](file:///d:/surplusconnect-ai/backend/app/services/paypal_service.py#L166-L220) | [admin/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/admin/page.tsx#L318-L383,L639-L663) | Enforces `delivered`, `payout_eligible`, funded check, and no pending financial gate; monkeypatched in pytest E2E tests (live PayPal Payouts v1 settlement unverified). |
| `F-56` | Live PayPal Payout Batch Status Refresh | `PARTIALLY IMPLEMENTED` | `GET /api/funding/paypal/payouts/{batch_id}` ([funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py#L525-L530)) | Not wired into [api.ts](file:///d:/surplusconnect-ai/frontend/src/lib/api.ts) or [admin/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/admin/page.tsx) | Because `PAYPAL_WEBHOOK_ID` is unset and UI never calls this endpoint, submitted payouts stay `PENDING`/`submitted` instead of transitioning to `paid`. |
| `F-57` | PayPal Webhook Signature Verification & Async Sync | `INACTIVE INTEGRATION` | `POST /api/funding/paypal/webhook` ([funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py#L466-L522)), [paypal_service.py](file:///d:/surplusconnect-ai/backend/app/services/paypal_service.py#L222-L260) | N/A | Code cleanly handles `PAYMENT.CAPTURE.*` and `PAYMENT.PAYOUTS-ITEM.*`, but `PAYPAL_WEBHOOK_ID` is unset (`503`). |
| `F-58` | Provision Additional Administrator Accounts | `IMPLEMENTED AND VERIFIED` | `POST /api/admin/users/provision-admin` ([admin.py](file:///d:/surplusconnect-ai/backend/app/routers/admin.py#L99-L147)) | [admin/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/admin/page.tsx#L210-L242,L827-L916) | Protected by `require_roles(UserRole.ADMIN)`, hashes password, logs audit event. |
| `F-59` | Regional Storage Hub Registry & Fallback Integration | `PARTIALLY IMPLEMENTED` | `GET/POST /api/admin/storage-hubs` ([admin.py](file:///d:/surplusconnect-ai/backend/app/routers/admin.py#L150-L189)), read in [matching_engine.py](file:///d:/surplusconnect-ai/backend/app/services/matching_engine.py#L139-L162) | [admin/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/admin/page.tsx#L733-L778,L918-L1042) | **Bug:** UI modal button passes `"dry"` instead of `"dry_bulk"` (`422` error). No hub edit/delete, and fallback engine only *suggests* hubs read-only without decrementing `available_capacity_kg` or routing multi-leg deliveries through them. |
| `F-60` | Admin Delivery Force-Cancel / Dispute Resolution Controls | `NOT IMPLEMENTED` | `DeliveryStatus.CANCELLED` exists in enum; no cancel endpoint/cascade in [logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py) or [admin.py](file:///d:/surplusconnect-ai/backend/app/routers/admin.py) | Payouts tab ([admin/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/admin/page.tsx#L318-L383)) has only "Release Payout" | Admin cannot cancel a stalled delivery, unassign a driver cleanly from UI, or resolve delivery disputes. |

---

## 4. End-to-End Lifecycle Traceability (15-Step Audit)

Tracing the complete SurplusConnect AI operational lifecycle across both paths (**AI Push Matching** vs. **Direct Pull Request**):

| Step | Action & Expected Behavior | Status | Traceability & Findings |
| --- | --- | --- | --- |
| **1** | **Business Registers / Logs In** | `IMPLEMENTED` | `POST /api/auth/register` (`verified=True`) / `/login`; lands on `/dashboard/business`. |
| **2** | **Business Lists Surplus Inventory Lot** | `IMPLEMENTED` | `POST /api/inventory` validates schema (`expires_at > now`, windows), runs `surplus_detector.validate_and_analyze()`. Rejects unsafe storage or expired lots (`422`). |
| **3** | **AI Surplus Analysis & Urgency Scoring** | `IMPLEMENTED` | Rule-based safety checks + RF/GBR synthetic ML model + `gemini_service.explain_surplus_lot()` (`deterministic_engine` when Gemini key unset). |
| **4** | **Recipient Matching (or Open Listing)** | `IMPLEMENTED` | `auto_coordinate=true` invokes 5-node LangGraph pipeline (`langgraph_agent.py`) generating `allocations`, optional `fallback` (10 -> 25 -> 50 -> 75 km), and `agent_runs`. `auto_coordinate=false` leaves `status="analyzed"` for pull requests. |
| **5** | **Safety / Financial HITL Review (if flagged)** | `PARTIALLY IMPLEMENTED` | `food_safety_approval` blocks org acceptance (`409`) and dispatch (`409`) until Admin resolves via `/api/agent/approvals/{id}/decision`. **`financial_logistics_approval`** only gates later PayPal payout and has no reject cascade. |
| **6** | **Org Discovers & Requests Inventory (Pull)** | `IMPLEMENTED` | `GET /api/inventory?available_only=true` lists remaining kg (`_attach_remaining_kg`); `POST /api/requests` validates verified org, storage compatibility, duplicate request, and `requested_kg <= remaining_kg` under `get_lot_lock`. |
| **7** | **Business Reviews & Approves Request** | `PARTIALLY IMPLEMENTED` | `POST /api/requests/{id}/decision` creates `allocation`, `funding_campaign`, `delivery` atomically under `get_lot_lock` (preventing concurrent over-allocation). **UI Gap:** `business/page.tsx` does not pass partial `approved_kg` even though API supports it. |
| **8** | **Org Accepts/Declines Push Allocation & Funding Plan** | `PARTIALLY IMPLEMENTED` | `POST /api/matching/allocations/{id}/respond` supports `sponsor_funded`, `shared_funding`, `self_funded`. Decline cancels open campaigns/deliveries & triggers rematch. **Gap:** Missing state guard allows re-responding to non-`proposed` allocations; `updateFundingPlan` unused in UI. |
| **9** | **Sponsor Funds Delivery Campaign (PayPal Checkout)** | `IMPLEMENTED BUT NOT FULLY VERIFIED` | `POST /api/funding/paypal/orders` creates Sandbox v2 Order; user approves in PayPal URL; `POST /paypal/orders/capture` captures under `get_campaign_lock`, marks campaign `funded`, promotes `allocation -> confirmed` & `delivery -> ready_for_dispatch`. Live PayPal capture monkeypatched in automated tests. |
| **10** | **Admin Verifies Delivery Partner** | `IMPLEMENTED` | New drivers register with `verified=False`; Admin toggles `POST /api/admin/users/{id}/verify` -> `verified=True`. |
| **11** | **Delivery Partner Claims Assignment** | `IMPLEMENTED` | `POST /api/logistics/assign` validates verified driver, cold-chain certification, `vehicle_capacity_kg >= allocated_kg`, sets `status="pickup_scheduled"`. No unassign mechanism exists afterward. |
| **12** | **Pickup, Transit & Arrival** | `PARTIALLY IMPLEMENTED` | `POST /api/logistics/deliveries/{id}/status` advances `pickup_scheduled -> collected -> in_transit`. **Gap:** No strict transition order enforced; UI allows skipping directly to `delivered`. |
| **13** | **Delivery Confirmation & Cold-Chain POD** | `PARTIALLY IMPLEMENTED` | Driver supplies `recipient_confirmation_name` + `temperature_verified_c` (mandatory for chilled/frozen); marks `delivery="delivered"`, `allocation="delivered"`, `lot="completed"` (when all sibling allocs delivered), `payout_eligible=True`. **Gap:** Recipient org cannot independently confirm receipt or file a dispute. |
| **14** | **Admin Releases Delivery Payout (PayPal Payouts)** | `IMPLEMENTED BUT NOT FULLY VERIFIED` | `POST /api/funding/paypal/payouts` checks `delivered`, `payout_eligible`, funded balance, and no pending financial gate; calls PayPal Payouts v1. Live payout completion webhook inactive (`PAYPAL_WEBHOOK_ID` unset); status polling endpoint unused in Admin UI. |
| **15** | **Live Impact Metrics & Expiry Automation** | `IMPLEMENTED` | `GET /api/analytics/impact` computes `live_metrics` (`delivered` deliveries + `COMPLETED` sponsor txns); 60s `automation_service` sweeps past-due lots and expires pending requests/campaigns. |

---

## 5. Complete State & Status Matrix (All 12 Entities)

### 5.1 Entity 1: `User` (`users` collection)
- **Key State Fields:** `role` (`business | organization | delivery_partner | sponsor | admin`), `verified` (`bool`), `location_verified` (`bool`)
- **Initial State:** `verified=False` for `delivery_partner`; `verified=True` for `business`, `organization`, `sponsor`, `admin`.

| Transition | Trigger / Endpoint | Enforced / Impacted Where | Notes / Gaps |
| --- | --- | --- | --- |
| `verified: false -> true` | Admin `POST /api/admin/users/{id}/verify` | Unlocks `/logistics/deliveries`, `/logistics/assign`, `/requests`, `matching_engine` | Audited + notification sent. |
| `verified: true -> false` | Admin `POST /api/admin/users/{id}/verify` | Blocks future `/requests`, `/logistics/*`, auto-matching | **Security Gap:** Does NOT block `/login`, invalidate JWTs, or block Business inventory creation, Sponsor payments, or Org allocation acceptance. |
| **Missing** | `suspended`, `deleted`, `role` edit | None | No active/suspended flag or account deletion exists. |

### 5.2 Entity 2: `InventoryLot` (`inventory_lots` collection)
- **Defined Enum (`InventoryStatus`, [schemas.py](file:///d:/surplusconnect-ai/backend/app/models/schemas.py#L35-L44)):** `listed`, `analyzed`, `matched`, `partially_allocated`, `awaiting_approval`, `dispatched`, `completed`, `blocked_unsafe`, `expired`

| From | To | Trigger | Notes |
| --- | --- | --- | --- |
| *(new)* | `listed` -> `analyzed` | `POST /api/inventory` (`auto_coordinate=false`) or `POST /inventory/{id}/analyze` | Immediate `surplus_detector` rejection (`422`) prevents creation if unsafe/expired. |
| `listed`/`analyzed`/`matched`/`partially_allocated` | `awaiting_approval` | `langgraph_agent` / `requests.py` when `requires_safety_approval=True` | Waiting on admin `food_safety_approval`. |
| `listed`/`analyzed`/`awaiting_approval` | `matched` / `partially_allocated` | `langgraph_agent`, `requests.py` approval (`new_remaining <= 0.5`), or `agent.py` safety approve | Dynamic remaining qty tracked via `_attach_remaining_kg`. |
| `awaiting_approval` | `blocked_unsafe` | Admin rejects `food_safety_approval` or `/analyze` fails | Terminal unless edited? `PATCH` does NOT clear `blocked_unsafe`! |
| any non-terminal | `completed` | All non-declined sibling allocations reach `delivered` (`logistics.py:365`) | Terminal. |
| any non-completed | `expired` | `automation_service.sweep_expiry_and_alerts` or request/decision expiry check | Terminal. `PATCH` cannot un-expire. |
| **`dispatched`** | *(Dead State)* | Defined in `InventoryStatus` enum; **never written anywhere in codebase** | Dead enum value. |
| **Missing** | `cancelled` / `withdrawn` | None | Only hard `DELETE` exists (`inventory.py:358`). |

### 5.3 Entity 3: `SurplusRequest` (`surplus_requests` collection)
- **States:** `pending_business_review`, `approved`, `rejected` ([requests.py](file:///d:/surplusconnect-ai/backend/app/routers/requests.py))

| From | To | Trigger | Notes / Gaps |
| --- | --- | --- | --- |
| *(new)* | `pending_business_review` | Org `POST /api/requests` | Blocks duplicate `pending_business_review` per `(inventory_id, org_id)`. |
| `pending_business_review` | `approved` | Business/Admin `POST /api/requests/{id}/decision` (`decision="approve"`) | Terminal. |
| `pending_business_review` | `rejected` | Business/Admin `decide` (`reject`) OR `automation_service` on lot expiry | Terminal. |
| **Missing** | `withdrawn` / `cancelled` | None | Organization cannot cancel its own pending request. |

### 5.4 Entity 4: `Allocation` (`allocations` collection)
- **Defined Enum (`AllocationStatus`, [schemas.py](file:///d:/surplusconnect-ai/backend/app/models/schemas.py#L47-L54)):** `proposed`, `accepted`, `declined`, `awaiting_safety_approval`, `confirmed`, `in_delivery`, `delivered`

| From | To | Trigger | Notes / Gaps |
| --- | --- | --- | --- |
| *(new)* | `proposed` / `awaiting_safety_approval` | `langgraph_agent.persist_and_gate` | Push matching creates allocation before org accepts. |
| *(new)* | `accepted` / `confirmed` / `awaiting_safety_approval` | `requests.py` business approval | Self-funded without safety gate goes straight to `confirmed`. |
| `awaiting_safety_approval` | `proposed` / `accepted` / `confirmed` | Admin approves `food_safety_approval` (`agent.py:248-269`) | Checks if `selected_funding_mode` and campaign funded. |
| `awaiting_safety_approval` | `declined` | Admin rejects `food_safety_approval` | Cancels associated campaigns. |
| `proposed` | `accepted` / `confirmed` | Org `POST /matching/allocations/{id}/respond` (`accept`) | **Bug:** Endpoint lacks guard rejecting `confirmed`/`in_delivery`/`delivered`/`declined` re-calls. |
| `proposed` *(unguarded)* | `declined` | Org `respond` (`decline`) or `automation_service` expiry (`proposed`/`awaiting_safety_approval` only) | Cancels open campaigns & triggers rematch. **Gap:** If lot expires while `accepted` (awaiting sponsor funding), `automation_service` cancels the campaign/delivery but leaves `allocation.status` as `accepted`! |
| `accepted` | `confirmed` | PayPal capture completes campaign (`funding.py:293`) | Unlocks dispatch. |
| `confirmed` | `in_delivery` | Delivery `collected` or `in_transit` (`logistics.py:349-359`) | |
| `in_delivery` / `confirmed` | `delivered` | Delivery `delivered` (`logistics.py:353`) | Terminal. |

### 5.5 Entity 5: `Delivery` (`deliveries` collection)
- **Defined Enum (`DeliveryStatus`, [schemas.py](file:///d:/surplusconnect-ai/backend/app/models/schemas.py#L63-L70)):** `pending_funding`, `ready_for_dispatch`, `pickup_scheduled`, `collected`, `in_transit`, `delivered`, `cancelled`

| From | To | Trigger | Notes / Gaps |
| --- | --- | --- | --- |
| *(new)* | `pending_funding` / `ready_for_dispatch` | Org accepts match (`matching.py`) or Business approves request (`requests.py`) or direct `assign` (`logistics.py`) | Self-funded (without pending safety gate) starts `ready_for_dispatch`. |
| `pending_funding` | `ready_for_dispatch` | Campaign funded via PayPal capture (`funding.py:290`), plan update (`funding.py:93`), or safety approve (`agent.py:262`) | **Note:** If a driver was pre-assigned (`partner_id` set via `assign` during `pending_funding`), `funding.py` only updates `status: "pending_funding" -> "ready_for_dispatch"` cleanly, keeping `partner_id` intact. |
| `ready_for_dispatch` | `pickup_scheduled` | Driver/Org/Admin `POST /api/logistics/assign` (when funded) | **Gap:** If `partner_id` assigned while `pending_funding`, status stays `pending_funding`. |
| `pickup_scheduled`/`ready_for_dispatch` | `collected` -> `in_transit` -> `delivered` | `POST /api/logistics/deliveries/{id}/status` | **Gap:** No transition guard! Any verified assigned driver can skip intermediate states or revert `delivered -> collected`. |
| `pending_funding` / `ready_for_dispatch` | `cancelled` | `matching.py` decline or `automation_service` expiry | **Gap:** Updating status directly to `cancelled` via `/deliveries/{id}/status` does NOT reset `allocation` or release `remaining_kg` on the lot. |
| **Missing** | `failed`, `returned`, `disputed` | None | No failure or unassign transition exists. |

### 5.6 Entity 6: `FundingCampaign` (`funding_campaigns` collection)
- **States:** `open`, `funded`, `cancelled` ([funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py), [matching.py](file:///d:/surplusconnect-ai/backend/app/routers/matching.py))
- **Transitions:** `(new) -> open | funded` -> `funded` (via `paypal/orders/capture` or `PATCH /plan` when `funded_amount_usd >= required - 0.01`) OR `open -> cancelled` (via org decline, safety rejection, or `automation_service` expiry).
- **Missing State:** `refunded` / `partially_refunded` / `closed` — cancelling or deleting a `funded` allocation has no refund flow.

### 5.7 Entity 7: `Transaction` (`transactions` collection)
- **Types:** `paypal_order_created`, `sponsor_contribution`, `delivery_partner_payout`
- **Statuses:** Order record (`CREATED -> CANCELLED | FAILED | COMPLETED`); Contribution (`COMPLETED` / webhook update); Payout (`PENDING | submitted` -> `COMPLETED | FAILED` via webhook).
- **Gap:** `COMPLETED` contributions cannot transition to `REFUNDED`; without `PAYPAL_WEBHOOK_ID`, payout transactions remain `PENDING`/`submitted` indefinitely.

### 5.8 Entity 8: `ApprovalRequest` (`approval_requests` collection)
- **Gate Types:** `food_safety_approval`, `financial_logistics_approval`
- **States:** `pending` -> `approved` | `rejected` (`POST /api/agent/approvals/{id}/decision`, blocks duplicate resolution with `409`).
- **Critical Gap:** Only `food_safety_approval` updates downstream `allocations`/`inventory_lots`/`funding_campaigns`; `financial_logistics_approval` rejection only updates `approval_requests.status` (still blocks payout, but never halts allocation or delivery).

### 5.9 Entities 9–12: Supporting Domain Records
- **Entity 9 (`AgentRun`, `agent_runs`):** Created per coordination run with `status` (`completed` / `blocked`), `node_trace[]`, `fallback_activated`, `ai_provider`. Immutable log.
- **Entity 10 (`Notification`, `notifications`):** `read: false -> true` via `POST /api/notifications/{id}/read` or `/read-all` (owner-scoped). No delete/dismiss endpoint.
- **Entity 11 (`StorageHub`, `storage_hubs`):** Created via `POST /api/admin/storage-hubs` with `available_capacity_kg`. Static registry: no `active`/`inactive` status, no edit/delete endpoints, and `available_capacity_kg` is never updated when referenced by fallback recommendations.
- **Entity 12 (`PasswordReset`, `password_resets`):** `used: false -> true` with `30m` expiry via `/forgot-password` and `/reset-password`. Not invalidated if a new token is requested before expiry.

---

## 6. Data Persistence & Real vs. Synthetic Verification

| Component | Source / Behavior | Current State (`local_store.json` + Runtime `.env`) |
| --- | --- | --- |
| Operational CRUD (`users`, `inventory_lots`, `surplus_requests`, `allocations`, `deliveries`, `funding_campaigns`, `transactions`, `notifications`, `audit_logs`, `agent_runs`, `approval_requests`) | 100% real DB persistence via `motor` / `mongomock-motor` + disk JSON sync (`db_manager.maybe_persist()`). | **Real persisted data:** `20` users, `17` lots, `11` requests, `17` allocations, `9` deliveries, `17` campaigns, `10` transactions, `86` notifications, `8` agent runs, `3` approvals, `82` audits (`0` demo seeds). |
| Impact Analytics (`GET /api/analytics/impact`) | Computes `live_metrics` vs `demo_seed_metrics` directly from DB collections. | **Real**, except landing page hero card [RedistributionWorkflowViz.tsx](file:///d:/surplusconnect-ai/frontend/src/components/landing/RedistributionWorkflowViz.tsx#L61-L71) is explicitly an `"Illustrative"` animated diagram showing static example labels (`30 kg`, `20 kg`, `10 kg`). |
| `SurplusDetectionEngine` ML (`ml/surplus_detector.py`) | Trained on 360 synthetic rows from `np.random.default_rng(42)` on process boot. | **Synthetic model weights** (`observed_samples_count` hardcoded to `0` and never incremented). |
| `DemandForecastingEngine` ML (`ml/demand_forecaster.py`) | Pre-trained on 420 synthetic rows; blends real `demand_history` when `>= 10` docs exist. | Currently **100% synthetic** in runtime because `demand_history` has `0` rows in `local_store.json` (only `matching.py` and `demand/signals` append to `demand_history`; `requests.py` does not!). |
| `StorageHub` (`storage_hubs`) | Admin-registered hubs read by `matching_engine.py`. | `0` docs in runtime; capacity is never reserved/decremented. |
| Dead / Drifted Fields | `InventoryStatus.DISPATCHED` (never written); `requests.py` omits `recommended_partner_id`/`recommended_partner_name` on `deliveries`; `types.ts` `CostBreakdown` & `RecommendedPartner` field names differ from `logistics_service.py`. | `CostBreakdown` works only for `total_estimated_cost_usd` (`base_dispatch_fee_usd` vs `base_dispatch_usd` etc. are unused/mismatched). |

---

## 7. Security, Access Control & Validation Audit

1. **Unused Verification Enforcement (`HIGH`):** `require_verified_user` ([auth.py](file:///d:/surplusconnect-ai/backend/app/auth.py#L119-L126)) is never used. Only `/requests` (`POST`), `/logistics` (`GET /deliveries`, `POST /assign`, `POST .../status`), and `matching_engine` candidate selection check `verified`. Admin clicking "Pause" on a Business, Sponsor, or even an Organization answering a push `Allocation` does not block login (`POST /api/auth/login`), JWT acceptance, inventory creation, PayPal checkout, or allocation acceptance.
2. **Broken Self-Service Password Reset Delivery (`MEDIUM-HIGH`):** Token created in DB (`auth.py:155-165`), never sent via email/SMS/webhook.
3. **Unauthenticated Public Geocode Endpoint (`MEDIUM`):** `GET /api/logistics/geocode` ([logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py#L414)) has **no `get_current_user` dependency** and no API `rate_limit`, exposing outbound Nominatim queries to unauthenticated callers (mitigated only by a `1.05s` global spacing lock).
4. **Cross-Tenant Read Exposure (`MEDIUM`):**
   - `GET /api/logistics/network-map` ([logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py#L454)) returns all business/org names, addresses, coordinates, and allocation routes to **any** authenticated user (including Sponsors and unverified Delivery Partners).
   - `POST /api/logistics/routes/preview` ([logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py#L99)) allows any authenticated user to query any `allocation_id` pickup/dropoff details without ownership check.
   - `GET /api/demand/intelligence` ([demand.py](file:///d:/surplusconnect-ai/backend/app/routers/demand.py#L25)) exposes all verified recipient organizations' locations, capacities, and forecasts to any authenticated user (e.g., Sponsor or Driver).
   - `GET /api/inventory/{lot_id}` ([inventory.py](file:///d:/surplusconnect-ai/backend/app/routers/inventory.py#L251)) enforces ownership/participation checks for `business`, `delivery_partner`, and `sponsor`, **but not `organization`** (any org can read full details of a `blocked_unsafe` or unrelated lot by ID, though `allocations` sub-list is filtered).
   - `GET /api/logistics/partners` ([logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py#L29)) allows any authenticated user to enumerate all `delivery_partner` locations and vehicle metadata (`paypal_payout_email` is properly hidden unless admin/self).
5. **JWT Storage & Session Revocation (`MEDIUM`):** Frontend stores JWT in `localStorage` (`sc_token`, vulnerable to XSS if introduced; though React escapes JSX and backend uses `sanitize_text`). Tokens are stateless (`7d` expiry) with no blocklist/token-version revocation upon password reset or verification pause.
6. **Production Fallback & Webhook Config (`HIGH`):** `APP_ENV=production` runs without MongoDB Atlas because `REQUIRE_MONGODB_IN_PROD` is `false`, and `PAYPAL_WEBHOOK_ID` is unset (`503`). Single-process `asyncio.Lock` prevents horizontal scaling.
7. **Input Validation & Security Positives:** Strong `bcrypt` hashing, `min_length=8` passwords, `disallow_self_admin_registration`, IP rate limits on auth/chat/webhooks, strict production placeholder JWT rejection (`validate_production_security`), PayPal campaign-ID cross-check (`capture.get("campaign_reference") != camp["id"]`), and zero traceback leaks in 500 handler.

---

## 8. Prioritized Gap Analysis & Recommendations

### Critical / High Priority Bugs & Security Fixes
1. **Fix AI Chat Console Response Contract Bug (`F-10`):** Align [api.ts](file:///d:/surplusconnect-ai/frontend/src/lib/api.ts#L423-L432) and [agent/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/agent/page.tsx#L120-L125,L348-L366) to read `res.response_text` and `tc.tool` (or normalize backend output), plus align `CostBreakdown`/`RecommendedPartner` in [types.ts](file:///d:/surplusconnect-ai/frontend/src/lib/types.ts#L143-L195) with `logistics_service.py`.
2. **Fix Admin Storage Hub Enum Bug (`F-59`):** Change `"dry"` to `"dry_bulk"` in [admin/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/admin/page.tsx#L1008) and add hub edit/delete + real hub capacity tracking.
3. **Enforce User Suspension & Verification Properly (`F-53`, `F-54`):** Wire `require_verified_user` (or add a dedicated `active`/`suspended` flag checked in `get_current_user` and `login` + `token_version` invalidation) so Admin pausing/suspending an account takes immediate effect across all roles.
4. **Enforce MongoDB in Production & Distributed Locks:** Set `MONGODB_URI` and `REQUIRE_MONGODB_IN_PROD=true` in production `.env`, and replace in-memory `asyncio.Lock` / rate-limit state with Redis/MongoDB atomic conditional updates (`find_one_and_update`) before running `>1` worker.
5. **Prevent Inventory Over-Shrinking & Funded Lot Orphan Deletion (`F-17`, `F-18`):** Block `PATCH /api/inventory/{lot_id}` if `quantity_kg < allocated_total_kg`, block `DELETE` when any `funded` campaign exists unless refunded, and add a non-destructive `cancelled`/`closed` lot transition (`F-19`).

### Workflow Completeness & Data Integrity Improvements
6. **Guard Allocation & Delivery State Transitions (`F-28`, `F-37`):**
   - Reject `POST /matching/allocations/{id}/respond` unless `alloc.status in {"proposed", "awaiting_safety_approval"}` (preventing double outcome/history writes and post-delivery declines).
   - Enforce sequential delivery state machine (`pickup_scheduled -> collected -> in_transit -> delivered`) and prevent backward transitions; add `failed`/`incident` status (`F-40`) and driver unassign (`F-39`).
   - Make rejecting `financial_logistics_approval` (`F-52`) cleanly hold/cancel downstream allocation & delivery rather than only blocking later payout.
   - Ensure `requests.py` writes `allocation_outcomes`, `demand_history`, and `recommended_partner_id` cleanly so pull-path matches match push-path ML telemetry.
7. **Close UI-to-Backend Parity Gaps (`F-16`, `F-23`, `F-27`, `F-30`, `F-31`, `F-33`, `F-56`):**
   - Add partial `approved_kg` input to Business request approval UI ([business/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/business/page.tsx)).
   - Add Organization request withdrawal (`DELETE /api/requests/{id}`), funding plan editor (`updateFundingPlan`), self-checkout PayPal trigger (`PayPalCheckoutModal`), and independent Recipient Proof-of-Receipt / Dispute endpoint (`F-33`).
   - Add Admin "Check Payout Status" button calling `GET /api/funding/paypal/payouts/{batch_id}` and wire `PAYPAL_WEBHOOK_ID` (`F-57`) + PayPal Refund support (`F-48`).
8. **Enable Inactive Integrations & Email Delivery (`F-05`, `F-09`, `F-11`):** Configure `SMTP`/transactional email for `forgot-password` tokens, `GEMINI_API_KEY` for live `gemini-3.8-flash` reasoning, and `GOOGLE_MAPS_API_KEY` if Google Routes v2 SLA routing is desired.
9. **Add Real-Time Event Streaming & Harden Read Scoping:** Upgrade 25s polling to SSE/WebSockets (`F-07`) and add auth + rate limiting to `/api/logistics/geocode` plus role/tenant filtering on `/network-map`, `/routes/preview`, `/demand/intelligence`, and `/inventory/{lot_id}`.

