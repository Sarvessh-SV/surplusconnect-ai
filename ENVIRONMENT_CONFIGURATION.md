# Environment & External Integration Configuration

This document records all environment variables read by `backend/app/config.py` (`Settings`), their current observed status in this workspace (without exposing secret values), and behavior when an external credential is absent.

---

## 1. Core Application & Security Settings

| Variable | Current Workspace State | Required For | Fallback / Behavior When Unset |
|---|---|---|---|
| `APP_ENV` | `"production"` | Runtime environment mode | Defaults to `"production"` (enforces strong JWT validation) |
| `JWT_SECRET_KEY` | **Configured (`>=32` non-placeholder chars)** | Signing/verifying JWT auth & SSE tokens | Raises `RuntimeError` in `APP_ENV=production` if unset or placeholder |
| `JWT_ALGORITHM` | `"HS256"` (default) | JWT signing algorithm | Uses `HS256` |
| `JWT_EXPIRE_MINUTES` | `1440` (default) | Session token TTL | 24 hours |
| `CORS_ORIGINS` | `"http://localhost:3000,http://127.0.0.1:3000"` | Frontend browser CORS access | Comma-separated origins |
| `ENABLE_DEV_SEED` | `false` | Seeding synthetic demo accounts on startup | Never seeds automatically when `APP_ENV=production` |
| `REQUIRE_MONGODB_IN_PROD` | `false` | Hard-failing startup if MongoDB Atlas is absent | Falls back cleanly to `local_store.json` unless set `true` |

---

## 2. Database & External Integrations Status

| Integration | Env Variable(s) | Current Status | Runtime Behavior in Workspace |
|---|---|---|---|
| **MongoDB Atlas** | `MONGODB_URI`, `MONGODB_DB_NAME` | **Unset (`has_mongodb_atlas: false`)** | Transparently uses `mongomock-motor` with atomic disk persistence at `backend/data/local_store.json`. All 26 collections persist across restarts in dev/local mode. Configure `MONGODB_URI` for multi-instance production Atlas deployment. |
| **Google Gemini AI** | `GEMINI_API_KEY`, `GEMINI_MODEL` (`gemini-3.8-flash`) | **Unset (`has_gemini: false`)** | `/api/business/intelligence/scan-image` returns `{ available: false, blocked_by_external_config: true }` (never fabricates image detections). Matching & demand predictions execute deterministic/statistical rules transparently without faking LLM reasoning. |
| **Google Maps API** | `GOOGLE_MAPS_API_KEY` | **Unset (`has_google_maps: false`)** | Interactive map uses OpenStreetMap tiles & Nominatim/OSRM + local database-backed marker coordinates and Haversine calculations where routing keys are absent. |
| **PayPal REST v2** | `PAYPAL_MODE` (`sandbox`), `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` | **Sandbox Credentials Present (`has_paypal: true`)** | Orders v2 & Payouts v1 target `https://api-m.sandbox.paypal.com`. Live order capture & payout require valid sandbox buyer approval or live credentials; never simulates fake money capture. |
| **PayPal Webhooks** | `PAYPAL_WEBHOOK_ID` | **Unset (`has_paypal_webhook_id: false`)** | `POST /api/funding/paypal/webhook` refuses unverified webhook payloads with HTTP `401`/`503` (never skips signature verification). Configure `PAYPAL_WEBHOOK_ID` from PayPal Developer Dashboard to verify incoming webhook events and enable webhook-driven recurring charge notifications. |

---

## 3. Production Deployment Checklist
1. Provide `MONGODB_URI` and set `REQUIRE_MONGODB_IN_PROD=true` in `.env`.
2. Provide `GEMINI_API_KEY` to activate live LangGraph explanations and Feature 2.3 multimodal food image scanning (`gemini-3.8-flash`).
3. Provide `PAYPAL_WEBHOOK_ID` (and switch `PAYPAL_MODE=live` + `PAYPAL_BASE_URL=https://api-m.paypal.com` when moving out of Sandbox) so PayPal webhook signature validation and automated recurring billing webhook reconciliation can run.
4. Ensure `NEXT_PUBLIC_API_URL` in `frontend/.env.local` points to your deployed FastAPI origin (`http://localhost:8000` locally).

