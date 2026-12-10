# SurplusConnect AI — Production Readiness Audit & Deployment Guide

This document summarizes the production audit, security & configuration fixes, elimination of development hardcoding, database backup/rollback procedures, and the isolated public **Surplus Tour** feature.

---

## 1. Production Audit Findings & Remediations

| Severity | Finding | Location | Remediation Applied |
|---|---|---|---|
| **High** | Cross-role enumeration on `GET /api/matching/allocations` allowed `delivery_partner` and `sponsor` accounts to view unrelated allocations across businesses/organizations. | [matching.py](file:///d:/surplusconnect-ai/backend/app/routers/matching.py) | Scoped `delivery_partner` queries to their assigned deliveries or `ready_for_dispatch` open jobs, scoped `sponsor` queries to open/funded campaigns, and enforced `settings.prod_filter`. |
| **High** | `GET /api/logistics/partners` previously lacked strict role dependencies and returned full partner names, exact addresses, and payout emails to non-admin callers. | [logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py) | Added `require_roles(ADMIN, BUSINESS, ORGANIZATION, DELIVERY_PARTNER)` and redacted `full_name`, exact `location` fields (retaining `city` only), and `paypal_payout_email` unless caller is `admin` or record owner. |
| **High** | `CORS_ORIGINS="*"` with `allow_credentials=True` was not rejected during startup validation, and MongoDB requirement in cloud production needed explicit enforcement toggle. | [config.py](file:///d:/surplusconnect-ai/backend/app/config.py) | `validate_production_security()` now rejects `"*"` in `CORS_ORIGINS` and requires `MONGODB_URI` whenever `APP_ENV=production` and `REQUIRE_MONGODB_IN_PROD=true`. |
| **Medium** | Swagger UI (`/docs`, `/redoc`, `/openapi.json`) remained exposed in production by default, and `/api/health` returned raw `db_manager.last_error` text. Dedicated `/health` and `/ready` probes were missing. | [main.py](file:///d:/surplusconnect-ai/backend/app/main.py) | Disabled API docs routes in production unless `EXPOSE_API_DOCS=true`; added `GET /health` (liveness) and `GET /ready` (database connectivity check returning `200` or `503`); masked raw DB errors under `APP_ENV=production`. |
| **Medium** | Demo-seeded documents (`is_demo_seed=True`) could surface alongside real production listings/requests if present in a shared database while `ENABLE_DEV_SEED=false`. | [config.py](file:///d:/surplusconnect-ai/backend/app/config.py), [inventory.py](file:///d:/surplusconnect-ai/backend/app/routers/inventory.py), [admin.py](file:///d:/surplusconnect-ai/backend/app/routers/admin.py), [funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py), [logistics.py](file:///d:/surplusconnect-ai/backend/app/routers/logistics.py), [matching.py](file:///d:/surplusconnect-ai/backend/app/routers/matching.py) | Added `settings.prod_filter` (`{"is_demo_seed": {"$ne": True}}` when seeding is disabled) across operational read endpoints (`inventory`, `allocations`, `deliveries`, `partners`, `funding_campaigns`, `transactions`, `admin/overview`, `analytics/impact`, `balancer_service`). |
| **Medium** | Hardcoded development fallback coordinates (`37.7749, -122.4194`, `"San Francisco"`), hardcoded PayPal return fallback `"http://localhost:3000"`, and hardcoded `"http://127.0.0.1:8000"` API fallback in frontend. | [main.py](file:///d:/surplusconnect-ai/backend/app/main.py), [schemas.py](file:///d:/surplusconnect-ai/backend/app/models/schemas.py), [admin.py](file:///d:/surplusconnect-ai/backend/app/routers/admin.py), [auth.py](file:///d:/surplusconnect-ai/backend/app/routers/auth.py), [funding.py](file:///d:/surplusconnect-ai/backend/app/routers/funding.py), [balancer_service.py](file:///d:/surplusconnect-ai/backend/app/services/balancer_service.py), [logistics_intel_service.py](file:///d:/surplusconnect-ai/backend/app/services/logistics_intel_service.py), [admin/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/admin/page.tsx), [api.ts](file:///d:/surplusconnect-ai/frontend/src/lib/api.ts) | Replaced `"San Francisco"` / SF coordinate fallbacks with `"Unspecified"` / explicit coordinate checks (and configurable `BOOTSTRAP_ADMIN_CITY`); replaced PayPal origin fallback with `settings.cors_origin_list[0]`; updated `resolveApiBase()` in `api.ts` to use `NEXT_PUBLIC_API_URL`, `window.location.origin` on deployed hosts, and `127.0.0.1:8000` only on local loopback. |
| **Low** | Storage Hub creation form in Admin Dashboard initialized with static `37.7749 / -122.4194` strings without explicit user input check. | [admin/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/dashboard/admin/page.tsx) | Removed SF defaults and added explicit numeric latitude/longitude validation before submitting `api.createStorageHub`. |

---

## 2. Hardcoded Data vs. Legitimate Constants

- **Removed:** Hardcoded city/coordinate defaults (`"San Francisco"`, `37.7749`, `-122.4194`) in backend user/admin provisioning, driver distance scoring, frontend Admin hub creation, PayPal checkout redirect fallbacks, and unguarded deployed API base URL fallbacks.
- **Preserved (Legitimate Configuration/UI Metadata):** Food safety categories (`prepared_meals`, `produce`, `bakery`, `dairy`, `groceries`), storage conditions (`ambient`, `refrigerated`, `frozen`), shelf-life validation bounds, Indian 6-digit PIN format regex, design tokens (`#202923`, `#344B3C`, `#A3D65C`, `#EAF4D9`, `#F8FAF5`), and authenticated role route maps.

---

## 3. Environment & Secret Configuration

- Root template: [.env.example](file:///d:/surplusconnect-ai/.env.example)
- Backend template: [backend/.env.example](file:///d:/surplusconnect-ai/backend/.env.example)
- Frontend template: [frontend/.env.example](file:///d:/surplusconnect-ai/frontend/.env.example)

### Production Checklist
1. **`APP_ENV=production`** and **`ENABLE_DEV_SEED=false`** (prevents demo seeding and hides demo fixtures).
2. **`REQUIRE_MONGODB_IN_PROD=true`** and valid **`MONGODB_URI`** for cloud deployments (keeps ephemeral local snapshot fallback disabled).
3. **`JWT_SECRET_KEY`**: 64+ character cryptographically random secret (startup aborts if weak or placeholder).
4. **`CORS_ORIGINS`**: Explicit comma-separated HTTPS origin(s), never `*`.
5. **`EXPOSE_API_DOCS=false`**: Keeps `/docs`, `/redoc`, and `/openapi.json` disabled unless explicitly toggled.
6. **`BOOTSTRAP_ADMIN_EMAIL`** & **`BOOTSTRAP_ADMIN_PASSWORD`**: Set out-of-band on first deployment to provision the initial administrator account securely.
7. **`NEXT_PUBLIC_API_URL`**: Set to the public HTTPS backend origin before `next build` (never put private secrets in `NEXT_PUBLIC_*`).
8. **PayPal Production Switch**: Update `PAYPAL_MODE=live`, `PAYPAL_BASE_URL=https://api-m.paypal.com`, and live PayPal Client ID/Secret/Webhook ID before accepting live sponsor funds.

---

## 4. Database Integrity, Concurrency & Backup/Rollback

- **Indexes & Uniqueness:** Managed in [database.py](file:///d:/surplusconnect-ai/backend/app/database.py) (`users.id`, `users.email` unique, `allocations` / `surplus_requests` / `deliveries` / `payment_transactions` / `notifications` / `domain_events` unique ID and idempotency keys).
- **Concurrency Safety:** Per-lot asyncio locks (`db_manager.get_lot_lock(lot_id)`) serialize concurrent recipient requests, approvals, and fallback rematching so `allocated_kg` cannot exceed remaining lot weight.
- **Backup & Rollback Protocol (Non-Destructive):**
  1. Before any deployment or schema/index update on MongoDB Atlas, trigger an on-demand Atlas Snapshot or export collections via `mongodump --uri="$MONGODB_URI" --archive="backup-$(Get-Date -Format yyyyMMdd-HHmmss).gz" --gzip`.
  2. Never run `delete_many({})` or reset collections during production startup.
  3. Rollback procedure: restore from Atlas Cloud Backup snapshot or `mongorestore --uri="$MONGODB_URI" --archive=<snapshot>.gz --gzip --nsInclude="surplusconnect_ai.*"`, and redeploy the previous release tag.

---

## 5. Public "Surplus Tour" (`/tour`) Isolation

- Route: [frontend/src/app/tour/page.tsx](file:///d:/surplusconnect-ai/frontend/src/app/tour/page.tsx)
- Component: [SurplusTourExperience.tsx](file:///d:/surplusconnect-ai/frontend/src/components/landing/SurplusTourExperience.tsx)
- Isolated Fixtures: [tour-demo-data.ts](file:///d:/surplusconnect-ai/frontend/src/lib/tour-demo-data.ts)
- Accessible directly from the homepage via **"Take a Tour"** (desktop/mobile navbar, hero CTA, and footer) without authentication.
- All 8 guided sections use strictly client-side sample fixtures clearly marked **Sample Tour Data**, performing zero database writes and never polluting production records.

