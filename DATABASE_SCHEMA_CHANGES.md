# Database Schema & Collection Changes

All changes extend the existing MongoDB Atlas / local disk-persisted (`backend/data/local_store.json`) architecture in [database.py](file:///d:/surplusconnect-ai/backend/app/database.py) without breaking or resetting existing records. Backward compatibility with pre-existing collections is preserved (`Optional` defaults on new fields).

---

## 1. Existing Collections Extended

### 1.1 `users`
- **Added / Actively Persisted Fields:**
  - `suspended`: `bool` (default `false`; enforced in `get_current_user` and `POST /api/auth/login` separately from `verified`).
  - `suspension_reason`: `Optional[str]`
  - `refrigeration_available`: `bool` (default `false`)
  - `temperature_monitoring_available`: `bool` (default `false`)
  - `availability_status`: `"available" | "on_route" | "offline"` (default `"available"`)
- **Indexes:** Existing `email` (unique), `role`, `verified`.

### 1.2 `inventory_lots`
- **Status Enum Extended:** Added `"quarantined"` (`InventoryStatus.QUARANTINED`) in [schemas.py](file:///d:/surplusconnect-ai/backend/app/models/schemas.py).
- **Added Fields:**
  - `quarantined`: `bool`
  - `quarantine_reason`: `Optional[str]`
- **Indexes:** Existing `business_id`, `status`, `expires_at`.

### 1.3 `deliveries`
- **Status Enum Extended:** Added `"failed"` (`DeliveryStatus.FAILED`) and `"quarantined"` (`DeliveryStatus.QUARANTINED`).
- **Added Fields:**
  - `pickup_otp`: `Optional[str]` (6-digit code generated on assignment / custody lookup)
  - `recommended_partner_id`: `Optional[str]`
  - `recommended_partner_name`: `Optional[str]`
  - `collected_kg`: `Optional[float]`
  - `collected_at`: `Optional[datetime]`
  - `delivered_kg`: `Optional[float]`
  - `recipient_receipt_confirmed`: `bool`
  - `recipient_confirmed_kg`: `Optional[float]`
  - `recipient_condition`: `"intact" | "partial_damage" | "temperature_concern" | "short_quantity"`
  - `recipient_confirmed_by`: `Optional[str]`
  - `recipient_confirmed_at`: `Optional[datetime]`
  - `failure_reason`: `Optional[str]`
  - `failure_category`: `Optional[str]`
- **Indexes:** Existing `allocation_id`, `partner_id`.

### 1.4 `notifications`
- **Added Optional Field:** `dedupe_key`: `Optional[str]` used by `NotificationService.create` to prevent duplicate alert inserts on retries or repeat events.

---

## 2. New Collections Introduced

All 10 new collections are registered in `COLLECTIONS` inside `backend/app/database.py` (ensuring both MongoDB Atlas persistence and atomic serialization in `local_store.json`):

| Collection | Purpose | Unique / Primary Indexes | Key Fields |
|---|---|---|---|
| `surplus_predictions` | Business daily retail sales vs. unsold surplus telemetry (Feature 2.1) | `business_id` | `id`, `business_id`, `category`, `day_of_week`, `day_name`, `produced_kg`, `sold_kg`, `unsold_kg`, `recorded_date`, `created_at` |
| `organization_demand_profiles` | Community demand planner & dietary profile per NGO (Feature 3.1 / 3.2) | `organization_id` (unique) | `id`, `organization_id`, `beneficiaries_count`, `daily_meal_requirements`, `required_categories[]`, `current_stock_kg`, `storage_capacity_kg`, `dietary_restrictions[]`, `preferred_collection_radius_km`, `preparation_facilities[]`, `updated_at` |
| `emergency_requests` | Urgent NGO food shortage requests prioritized by MatchingEngine (Feature 3.4 / 6.3) | `organization_id`, `status` | `id`, `organization_id`, `organization_name`, `location`, `category`, `required_kg`, `beneficiaries_count`, `urgency`, `required_by`, `fulfillment_preference`, `status` (`open\|matched\|cancelled`), `allocation_id`, `created_at` |
| `organization_stock` | Received inventory stock ledger & anonymized distribution log without double-counting (Feature 3.5 / 3.6) | `organization_id`, `allocation_id` (unique) | `id`, `organization_id`, `allocation_id`, `inventory_id`, `inventory_title`, `storage_requirement`, `expires_at`, `received_kg`, `distributed_kg`, `remaining_kg`, `status` (`in_stock\|partially_distributed\|fully_distributed`), `distributions[]`, `created_at` |
| `custody_events` | Immutable pickup & dropoff digital chain-of-custody records (Feature 4.4 / 7.1) | `delivery_id`, `lot_id` | `id`, `delivery_id`, `allocation_id`, `lot_id`, `stage` (`pickup\|dropoff`), `actor_id`, `actor_name`, `otp_verified`, `verified`, `quantity_kg`, `recipient_signatory`, `proof_reference`, `timestamp` |
| `food_safety_records` | Cold-chain temperature logs & admin/role food safety incident records (Feature 4.5 / 6.5 / 7.1) | `lot_id`, `delivery_id` | `id`, `record_type` (`temperature_reading\|safety_incident`), `lot_id`, `delivery_id`, `temperature_c`, `compliant`, `source` (`manual\|iot_sensor`), `sensor_id`, `incident_type`, `severity`, `quarantined`, `status`, `created_at` |
| `delivery_incidents` | Delivery failure incidents & dynamic recovery resolution history (Feature 4.6) | `delivery_id` | `id`, `delivery_id`, `allocation_id`, `inventory_id`, `category`, `reason`, `reported_temp_c`, `safe_to_recover`, `recommended_actions[]`, `status` (`open\|resolved`), `resolution_strategy`, `resolved_by`, `created_at` |
| `anomaly_cases` | Non-punitive operational & financial anomaly review cases (Feature 6.1) | `status` | `id`, `signature`, `anomaly_type`, `severity`, `evidence`, `related_entities[]`, `status` (`open\|under_review\|dismissed\|action_taken`), `admin_decision`, `reviewer_notes`, `resolved_by`, `created_at` |
| `recurring_sponsorships` | Authorized recurring sponsor pledge plans & capability metadata (Feature 5.5) | `sponsor_id` | `id`, `sponsor_id`, `sponsor_name`, `amount_usd`, `frequency`, `objective`, `target_organization_id`, `start_date`, `end_date`, `authorization_confirmed`, `status` (`active\|paused\|cancelled`), `created_at` |
| `domain_events` | Idempotent cross-role event log powering real-time SSE & downstream state cascades (Feature 7.3) | `event_key` (unique), `created_at` | `id`, `event_key`, `event_type`, `entity_id`, `summary`, `payload`, `actor_id`, `actor_role`, `target_user_ids[]`, `target_roles[]`, `created_at` |

---

## 3. Concurrency & Integrity Controls
- **Per-Lot Asyncio Locks (`db_manager.get_lot_lock(lot_id)`):** Guard all concurrent allocation, request approval, partial approval, and emergency allocation commits so `sum(allocated_kg)` never exceeds `lot.quantity_kg`.
- **Per-Campaign Locks (`db_manager.get_campaign_lock(campaign_id)`):** Guard PayPal order capture and split/collaborative contributions against duplicate processing.
- **Unique Event & Stock Constraints:** `domain_events.event_key` and `organization_stock.allocation_id` prevent duplicate side effects upon retries.

