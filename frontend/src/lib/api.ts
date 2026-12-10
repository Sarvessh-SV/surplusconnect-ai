import type {
  AgentRun,
  AllocationRecord,
  ApprovalRequest,
  AuthResponse,
  DeliveryRecord,
  FoodSafetyPassport,
  FundingCampaign,
  GeocodeCandidate,
  HealthResponse,
  ImpactAnalyticsResponse,
  IndianPincodeLookupResult,
  InventoryLot,
  NearbyRecipientItem,
  NetworkMapData,
  NotificationRecord,
  OrganizationDemandForecast,
  RoadRouteResult,
  StorageHub,
  StorageType,
  SurplusDemandBalancer,
  SurplusRequestRecord,
  TransactionRecord,
  UserPublic,
  UserRole,
} from "./types";

function resolveApiBase(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
  if (configured) return configured;
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") {
      return window.location.origin;
    }
  }
  return "http://127.0.0.1:8000";
}

const API_BASE = resolveApiBase();

const TOKEN_STORAGE_KEY = "surplusconnect_jwt";

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {}
): Promise<T> {
  const { auth = true, headers = {}, ...rest } = options;
  const reqHeaders = new Headers(headers);
  if (!reqHeaders.has("Content-Type") && rest.body) {
    reqHeaders.set("Content-Type", "application/json");
  }
  if (auth) {
    const token = getStoredToken();
    if (token) {
      reqHeaders.set("Authorization", `Bearer ${token}`);
    }
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      headers: reqHeaders,
      cache: "no-store",
    });
  } catch (err) {
    throw new ApiError(
      0,
      `Unable to reach SurplusConnect backend (${API_BASE}). Ensure FastAPI is running.`,
      err
    );
  }

  const text = await res.text();
  let parsed: Record<string, unknown> | null = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { detail: text };
    }
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    const detail = parsed?.detail;
    if (typeof detail === "string") {
      msg = detail;
    } else if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: string };
      msg = first?.msg || JSON.stringify(detail);
    } else if (detail && typeof detail === "object") {
      const obj = detail as { message?: string; quality_risk_flags?: string[] };
      msg = obj.message || JSON.stringify(detail);
    }
    throw new ApiError(res.status, msg, detail);
  }

  return (parsed as unknown) as T;
}

export const api = {
  health: () => request<HealthResponse>("/api/health", { auth: false }),

  // Auth
  login: (email: string, password: string, expectedRole?: UserRole) =>
    request<AuthResponse>("/api/auth/login", {
      method: "POST",
      auth: false,
      body: JSON.stringify({
        email,
        password,
        ...(expectedRole ? { expected_role: expectedRole } : {}),
      }),
    }),
  register: (payload: Record<string, unknown>) =>
    request<AuthResponse>("/api/auth/register", {
      method: "POST",
      auth: false,
      body: JSON.stringify(payload),
    }),
  forgotPassword: (email: string) =>
    request<{ status: string; message: string }>("/api/auth/forgot-password", {
      method: "POST",
      auth: false,
      body: JSON.stringify({ email }),
    }),
  resetPassword: (token: string, newPassword: string) =>
    request<{ status: string; message: string }>("/api/auth/reset-password", {
      method: "POST",
      auth: false,
      body: JSON.stringify({ token, new_password: newPassword }),
    }),
  me: () => request<UserPublic>("/api/auth/me"),

  // Analytics
  impact: () =>
    request<ImpactAnalyticsResponse>("/api/analytics/impact", { auth: false }),

  // Inventory
  listInventory: (
    mineOnly = false,
    filters?: {
      availableOnly?: boolean;
      category?: string;
      storageRequirement?: string;
      city?: string;
      minKg?: number;
      maxExpiryHours?: number;
      search?: string;
    }
  ) => {
    const params = new URLSearchParams();
    params.set("mine_only", String(mineOnly));
    if (filters?.availableOnly) params.set("available_only", "true");
    if (filters?.category && filters.category !== "all") params.set("category", filters.category);
    if (filters?.storageRequirement && filters.storageRequirement !== "all") {
      params.set("storage_requirement", filters.storageRequirement);
    }
    if (filters?.city) params.set("city", filters.city);
    if (filters?.minKg !== undefined) params.set("min_kg", String(filters.minKg));
    if (filters?.maxExpiryHours !== undefined) params.set("max_expiry_hours", String(filters.maxExpiryHours));
    if (filters?.search) params.set("search", filters.search);
    return request<{ items: InventoryLot[]; total: number }>(`/api/inventory?${params.toString()}`);
  },
  createInventory: (payload: Record<string, unknown>) =>
    request<{ lot: InventoryLot; coordination: Record<string, unknown> | null }>(
      "/api/inventory",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  analyzeInventory: (lotId: string) =>
    request<{ inventory_id: string; status: string; analysis: Record<string, unknown> }>(
      `/api/inventory/${lotId}/analyze`,
      { method: "POST" }
    ),
  getInventoryDetail: (lotId: string) =>
    request<{
      lot: InventoryLot;
      allocations: AllocationRecord[];
      agent_runs: AgentRun[];
    }>(`/api/inventory/${lotId}`),
  updateInventory: (lotId: string, payload: Record<string, unknown>) =>
    request<{ lot: InventoryLot }>(`/api/inventory/${lotId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteInventory: (lotId: string) =>
    request<{ deleted: boolean; id: string }>(`/api/inventory/${lotId}`, {
      method: "DELETE",
    }),
  uploadInventoryImages: (
    files: File[],
    onProgress?: (pct: number) => void
  ): Promise<{
    items: Array<{
      filename: string;
      url: string;
      content_type: string;
      size_bytes: number;
    }>;
    total: number;
  }> =>
    new Promise((resolve, reject) => {
      const formData = new FormData();
      files.forEach((f) => formData.append("files", f));
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${API_BASE}/api/inventory/upload-images`);
      const token = getStoredToken();
      if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };
      xhr.onload = () => {
        try {
          const parsed = JSON.parse(xhr.responseText || "{}");
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(parsed);
          } else {
            reject(
              new ApiError(
                xhr.status,
                typeof parsed?.detail === "string" ? parsed.detail : "Image upload failed",
                parsed
              )
            );
          }
        } catch {
          reject(new ApiError(xhr.status, "Unable to parse image upload response"));
        }
      };
      xhr.onerror = () => reject(new ApiError(0, "Network error uploading images"));
      xhr.send(formData);
    }),
  resolveImageUrl: (path?: string | null) => {
    if (!path) return "";
    if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("blob:")) {
      return path;
    }
    return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
  },

  // Matching & Fallback
  runMatching: (
    lotId: string,
    payload: {
      primary_radius_km?: number;
      allow_split_allocation?: boolean;
      activate_fallback_if_needed?: boolean;
      max_fallback_radius_km?: number;
    } = {}
  ) =>
    request<Record<string, unknown>>(`/api/matching/inventory/${lotId}/run`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listAllocations: () =>
    request<{ items: AllocationRecord[]; total: number }>("/api/matching/allocations"),
  listSurplusRequests: () =>
    request<{ items: SurplusRequestRecord[]; total: number }>("/api/requests"),
  createSurplusRequest: (payload: {
    inventory_id: string;
    requested_kg: number;
    urgency_level: "normal" | "high" | "critical";
    funding_mode: "self_funded" | "sponsor_funded" | "shared_funding";
    self_funded_share_pct?: number;
    notes?: string;
  }) =>
    request<{ request: SurplusRequestRecord }>("/api/requests", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  decideSurplusRequest: (
    requestId: string,
    payload: {
      decision: "approve" | "reject";
      approved_kg?: number;
      notes?: string;
    }
  ) =>
    request<{
      request: SurplusRequestRecord;
      allocation?: AllocationRecord;
      campaign?: FundingCampaign;
      delivery?: DeliveryRecord;
    }>(`/api/requests/${requestId}/decision`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  respondAllocation: (
    allocationId: string,
    payload: {
      action: "accept" | "decline";
      funding_mode?: string;
      self_funded_share_pct?: number;
      notes?: string;
    }
  ) =>
    request<{
      allocation_id: string;
      status: string;
      campaign?: FundingCampaign;
      delivery?: DeliveryRecord;
    }>(`/api/matching/allocations/${allocationId}/respond`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Demand Intelligence
  getDemandIntelligence: (category = "prepared_meals") =>
    request<{
      model: string;
      category_evaluated: string;
      organizations: OrganizationDemandForecast[];
      regional_7d_forecast: Array<{
        date: string;
        day_label: string;
        total_predicted_need_kg: number;
        total_confidence_low_kg: number;
        total_confidence_high_kg: number;
      }>;
    }>(`/api/demand/intelligence?category=${encodeURIComponent(category)}`),
  submitDemandSignal: (payload: {
    category: string;
    daily_capacity_kg: number;
    urgency_bias: number;
  }) =>
    request<{ updated_forecast: OrganizationDemandForecast }>("/api/demand/signals", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Logistics & Routes
  listDeliveryPartners: () =>
    request<{ items: UserPublic[]; total: number }>("/api/logistics/partners"),
  listDeliveries: () =>
    request<{ items: DeliveryRecord[]; total: number; partner_verified?: boolean }>("/api/logistics/deliveries"),
  assignDeliveryPartner: (payload: {
    allocation_id: string;
    partner_id?: string;
    travel_mode?: string;
  }) =>
    request<{ delivery: DeliveryRecord }>("/api/logistics/assign", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  unassignDeliveryPartner: (deliveryId: string) =>
    request<{ delivery: DeliveryRecord }>(`/api/logistics/deliveries/${deliveryId}/unassign`, {
      method: "POST",
    }),
  updateDeliveryStatus: (
    deliveryId: string,
    payload: {
      status: string;
      temperature_verified_c?: number;
      recipient_confirmation_name?: string;
      delivery_notes?: string;
      proof_reference?: string;
    }
  ) =>
    request<{ delivery: DeliveryRecord }>(
      `/api/logistics/deliveries/${deliveryId}/status`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  updateLocation: (payload: {
    lat: number;
    lng: number;
    address: string;
    city: string;
    pin_code?: string | null;
    state?: string | null;
    locality?: string | null;
  }) =>
    request<UserPublic>("/api/auth/location", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  geocodeAddress: (q: string, country?: string) =>
    request<{ available: boolean; items: GeocodeCandidate[]; reason?: string | null }>(
      `/api/logistics/geocode?q=${encodeURIComponent(q)}${
        country ? `&country=${encodeURIComponent(country)}` : ""
      }`,
      { auth: false }
    ),
  lookupPincode: (pinCode: string) =>
    request<IndianPincodeLookupResult>(
      `/api/logistics/pincode/${encodeURIComponent(pinCode.trim())}`,
      { auth: false }
    ),
  listNearbyRecipients: (params: {
    lat: number;
    lng: number;
    radiusKm?: number;
    storageRequirement?: string;
  }) => {
    const qs = new URLSearchParams({
      lat: String(params.lat),
      lng: String(params.lng),
      radius_km: String(params.radiusKm ?? 25),
    });
    if (params.storageRequirement && params.storageRequirement !== "all") {
      qs.set("storage_requirement", params.storageRequirement);
    }
    return request<{
      origin: { lat: number; lng: number };
      radius_km: number;
      items: NearbyRecipientItem[];
      total: number;
      skipped_missing_coordinates_count: number;
    }>(`/api/logistics/nearby-recipients?${qs.toString()}`);
  },
  computeRoadRoute: (payload: {
    origin_lat: number;
    origin_lng: number;
    dest_lat: number;
    dest_lng: number;
    profile?: "driving" | "cycling" | "walking";
  }) =>
    request<RoadRouteResult>("/api/logistics/road-route", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  networkMap: () => request<NetworkMapData>("/api/logistics/network-map"),

  // Funding & PayPal Sandbox
  listCampaigns: () =>
    request<{ items: FundingCampaign[]; total: number }>("/api/funding/campaigns"),
  updateFundingPlan: (
    campaignId: string,
    payload: {
      funding_mode: string;
      self_funded_amount_usd?: number;
      sponsor_target_amount_usd?: number;
    }
  ) =>
    request<{ campaign: FundingCampaign }>(
      `/api/funding/campaigns/${campaignId}/plan`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    ),
  createPayPalOrder: (payload: {
    campaign_id: string;
    amount_usd: number;
    return_url?: string;
    cancel_url?: string;
    contributor_note?: string;
  }) =>
    request<{
      order_id: string;
      status: string;
      approval_url: string | null;
      environment: string;
    }>("/api/funding/paypal/orders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  capturePayPalOrder: (payload: { order_id: string; campaign_id: string }) =>
    request<{
      capture?: Record<string, unknown>;
      transaction: TransactionRecord;
      campaign: FundingCampaign;
    }>("/api/funding/paypal/orders/capture", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  cancelPayPalOrder: (orderId: string) =>
    request<{ order_id: string; status: string }>(`/api/funding/paypal/orders/${orderId}/cancel`, {
      method: "POST",
    }),
  triggerPayPalPayout: (payload: { delivery_id: string; note?: string }) =>
    request<{ payout: Record<string, unknown>; transaction: TransactionRecord }>(
      "/api/funding/paypal/payouts",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  listTransactions: () =>
    request<{ items: TransactionRecord[]; total: number }>("/api/funding/transactions"),

  // Agent & HITL
  coordinateAgent: (payload: {
    inventory_id: string;
    primary_radius_km?: number;
    max_fallback_radius_km?: number;
    preferred_funding_mode?: string;
  }) =>
    request<Record<string, unknown>>("/api/agent/coordinate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  chatAgent: (instruction: string) =>
    request<{
      response_text?: string;
      answer?: string;
      tool_calls: Array<{
        tool?: string;
        name?: string;
        arguments?: Record<string, unknown>;
        args?: Record<string, unknown>;
        result?: unknown;
        result_preview?: unknown;
      }>;
      ai_provider: string;
      model?: string;
    }>("/api/agent/chat", {
      method: "POST",
      body: JSON.stringify({ instruction }),
    }),
  listAgentRuns: () =>
    request<{ items: AgentRun[]; total: number }>("/api/agent/runs"),
  listApprovals: () =>
    request<{ items: ApprovalRequest[]; total: number }>("/api/agent/approvals"),
  resolveApproval: (
    approvalId: string,
    payload: { decision: "approve" | "reject"; reviewer_notes: string }
  ) =>
    request<{ approval: ApprovalRequest }>(
      `/api/agent/approvals/${approvalId}/decision`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  // Notifications
  listNotifications: (unreadOnly = false) =>
    request<{ items: NotificationRecord[]; unread_count: number; total: number }>(
      `/api/notifications?unread_only=${unreadOnly}`
    ),
  markNotificationRead: (id: string) =>
    request<{ id: string; read: boolean }>(`/api/notifications/${id}/read`, {
      method: "POST",
    }),
  markAllNotificationsRead: () =>
    request<{ updated_count: number }>("/api/notifications/read-all", {
      method: "POST",
    }),

  // Admin
  adminOverview: () =>
    request<{
      users: UserPublic[];
      approvals: ApprovalRequest[];
      deliveries: DeliveryRecord[];
      audit_logs: Array<{
        id: string;
        actor_role: string;
        action: string;
        target_id: string;
        details: string;
        created_at: string;
      }>;
      integrations: Record<string, unknown>;
    }>("/api/admin/overview"),
  verifyUser: (userId: string, payload: { verified: boolean; notes?: string }) =>
    request<{ user: UserPublic }>(`/api/admin/users/${userId}/verify`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  provisionAdmin: (payload: {
    email: string;
    password: string;
    full_name: string;
    organization_name: string;
    phone?: string;
  }) =>
    request<{ user: UserPublic }>("/api/admin/users/provision-admin", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listStorageHubs: () =>
    request<{ items: StorageHub[] }>("/api/admin/storage-hubs"),
  createStorageHub: (payload: {
    name: string;
    location: { lat: number; lng: number; address: string; city: string };
    supported_storage: StorageType[];
    available_capacity_kg: number;
  }) =>
    request<{ hub: StorageHub }>("/api/admin/storage-hubs", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  suspendUser: (userId: string, payload: { suspended: boolean; reason?: string }) =>
    request<{ user: UserPublic }>(`/api/admin/users/${userId}/suspend`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Shared Intelligence (SSE, Passport, Balancer)
  getEventStreamUrl: () => {
    const token = getStoredToken();
    return `${API_BASE}/api/events/stream${token ? `?token=${encodeURIComponent(token)}` : ""}`;
  },
  listRecentEvents: (limit = 25) =>
    request<{ items: Array<Record<string, unknown>>; total: number }>(`/api/events/recent?limit=${limit}`),
  getFoodSafetyPassport: (lotId: string) =>
    request<{ passport: FoodSafetyPassport }>(`/api/intelligence/passport/${lotId}`),
  getSurplusDemandBalancer: (params?: { city?: string; category?: string }) => {
    const qs = new URLSearchParams();
    if (params?.city) qs.set("city", params.city);
    if (params?.category && params.category !== "all") qs.set("category", params.category);
    return request<SurplusDemandBalancer>(`/api/intelligence/balancer?${qs.toString()}`);
  },

  // Business Intelligence (Features 2.1 - 2.5)
  getBusinessPredictions: () =>
    request<Record<string, unknown>>("/api/business/intelligence/predictions"),
  logBusinessSalesRecord: (payload: {
    category: string;
    day_of_week: number;
    produced_kg: number;
    sold_kg: number;
    unsold_kg?: number;
    notes?: string;
  }) =>
    request<{ record: Record<string, unknown> }>("/api/business/intelligence/sales-records", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getBusinessRecommendations: () =>
    request<{ items: Array<Record<string, unknown>>; total: number }>(
      "/api/business/intelligence/recommendations"
    ),
  scanSurplusImage: async (file: File) => {
    const token = getStoredToken();
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${API_BASE}/api/business/intelligence/scan-image`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      throw new ApiError(res.status, String(data.detail || "Image scan failed"), data);
    }
    return data;
  },
  getBusinessWasteAnalytics: (params?: { start_date?: string; end_date?: string }) => {
    const qs = new URLSearchParams();
    if (params?.start_date) qs.set("start_date", params.start_date);
    if (params?.end_date) qs.set("end_date", params.end_date);
    return request<Record<string, unknown>>(`/api/business/intelligence/waste-analytics?${qs.toString()}`);
  },
  getBusinessRecoveryPlanner: () =>
    request<Record<string, unknown>>("/api/business/intelligence/recovery-planner"),

  // Organization Intelligence (Features 3.1 - 3.6 + Cancel + Confirm Receipt)
  cancelSurplusRequest: (requestId: string) =>
    request<{ cancelled: boolean; id: string }>(`/api/requests/${requestId}`, { method: "DELETE" }),
  getOrganizationDemandPlan: () =>
    request<Record<string, unknown>>("/api/organization/intelligence/demand-plan"),
  saveOrganizationDemandProfile: (payload: {
    beneficiaries_count: number;
    daily_meal_requirements: number;
    required_categories: string[];
    current_stock_kg: number;
    storage_capacity_kg: number;
    dietary_restrictions: string[];
    preferred_collection_radius_km: number;
    preparation_facilities: string[];
  }) =>
    request<Record<string, unknown>>("/api/organization/intelligence/demand-profile", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  getOrganizationCompatibility: () =>
    request<{ items: Array<Record<string, unknown>>; total: number }>(
      "/api/organization/intelligence/compatibility"
    ),
  listEmergencyRequests: () =>
    request<{ items: Array<Record<string, unknown>>; total: number }>(
      "/api/organization/intelligence/emergency-requests"
    ),
  createEmergencyRequest: (payload: {
    category: string;
    required_kg: number;
    beneficiaries_count: number;
    urgency: string;
    required_by: string;
    fulfillment_preference: string;
    additional_requirements?: string;
  }) =>
    request<{ emergency_request: Record<string, unknown> }>(
      "/api/organization/intelligence/emergency-requests",
      { method: "POST", body: JSON.stringify(payload) }
    ),
  cancelEmergencyRequest: (requestId: string) =>
    request<{ emergency_request: Record<string, unknown> }>(
      `/api/organization/intelligence/emergency-requests/${requestId}/cancel`,
      { method: "PATCH" }
    ),
  getOrganizationStock: () =>
    request<{ summary: Record<string, number>; items: Array<Record<string, unknown>> }>(
      "/api/organization/intelligence/stock"
    ),
  distributeOrganizationStock: (
    stockId: string,
    payload: { distributed_kg: number; beneficiaries_served: number; notes?: string; evidence_reference?: string }
  ) =>
    request<{ stock_item: Record<string, unknown> }>(
      `/api/organization/intelligence/stock/${stockId}/distribute`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  recipientConfirmDelivery: (
    deliveryId: string,
    payload: { received_kg: number; condition: string; signatory_name: string; notes?: string }
  ) =>
    request<{ delivery: DeliveryRecord }>(`/api/logistics/deliveries/${deliveryId}/recipient-confirm`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Delivery Partner Intelligence (Features 4.1 - 4.7)
  updateVehicleProfile: (payload: Record<string, unknown>) =>
    request<UserPublic>("/api/auth/vehicle-profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  getDeliveryJobQueue: () =>
    request<Record<string, unknown>>("/api/logistics/intelligence/job-queue"),
  optimizeMultiStopRoute: (payload: { delivery_ids: string[]; travel_mode?: string }) =>
    request<Record<string, unknown>>("/api/logistics/intelligence/multi-stop-route", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getDeliveryCustody: (deliveryId: string) =>
    request<{ delivery_id: string; pickup_otp: string; qr_payload: string; events: Array<Record<string, unknown>> }>(
      `/api/logistics/intelligence/deliveries/${deliveryId}/custody`
    ),
  verifyCustodyPickup: (
    deliveryId: string,
    payload: { otp_code: string; collected_kg: number; notes?: string }
  ) =>
    request<Record<string, unknown>>(
      `/api/logistics/intelligence/deliveries/${deliveryId}/custody/verify-pickup`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  verifyCustodyDropoff: (
    deliveryId: string,
    payload: {
      recipient_confirmation_name: string;
      delivered_kg: number;
      temperature_verified_c?: number;
      proof_reference?: string;
      notes?: string;
    }
  ) =>
    request<Record<string, unknown>>(
      `/api/logistics/intelligence/deliveries/${deliveryId}/custody/verify-dropoff`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  logColdChainTemperature: (
    deliveryId: string,
    payload: { temperature_c: number; source?: "manual" | "iot_sensor"; sensor_id?: string; notes?: string }
  ) =>
    request<Record<string, unknown>>(
      `/api/logistics/intelligence/deliveries/${deliveryId}/temperature`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  listColdChainTemperatures: (deliveryId: string) =>
    request<{ items: Array<Record<string, unknown>>; total: number }>(
      `/api/logistics/intelligence/deliveries/${deliveryId}/temperature`
    ),
  reportDeliveryFailure: (
    deliveryId: string,
    payload: { reason: string; category: string; current_temperature_c?: number }
  ) =>
    request<{ incident: Record<string, unknown> }>(
      `/api/logistics/intelligence/deliveries/${deliveryId}/fail`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  executeDeliveryRecovery: (
    deliveryId: string,
    payload: { strategy: string; new_partner_id?: string; new_organization_id?: string; notes?: string }
  ) =>
    request<{ delivery: DeliveryRecord; strategy: string }>(
      `/api/logistics/intelligence/deliveries/${deliveryId}/recover`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  unassignDelivery: (deliveryId: string) =>
    request<{ delivery: DeliveryRecord }>(`/api/logistics/deliveries/${deliveryId}/unassign`, {
      method: "POST",
    }),
  getDriverPerformance: () =>
    request<Record<string, number>>("/api/logistics/intelligence/performance"),

  // Sponsor Intelligence (Features 5.1 - 5.6)
  getSponsorRecommendations: (params?: { objective?: string; organization_id?: string }) => {
    const qs = new URLSearchParams();
    if (params?.objective) qs.set("objective", params.objective);
    if (params?.organization_id) qs.set("organization_id", params.organization_id);
    return request<{ objective: string; items: Array<Record<string, unknown>>; total: number }>(
      `/api/sponsor/intelligence/recommendations?${qs.toString()}`
    );
  },
  getSponsorImpactTracker: (params?: { start_date?: string; end_date?: string }) => {
    const qs = new URLSearchParams();
    if (params?.start_date) qs.set("start_date", params.start_date);
    if (params?.end_date) qs.set("end_date", params.end_date);
    return request<Record<string, unknown>>(`/api/sponsor/intelligence/impact-tracker?${qs.toString()}`);
  },
  getSponsorReportUrl: (format: "csv" | "json" = "csv", params?: { start_date?: string; end_date?: string }) => {
    const qs = new URLSearchParams({ format });
    if (params?.start_date) qs.set("start_date", params.start_date);
    if (params?.end_date) qs.set("end_date", params.end_date);
    return `${API_BASE}/api/sponsor/intelligence/report?${qs.toString()}`;
  },
  listRecurringSponsorships: () =>
    request<{ capability: Record<string, unknown>; items: Array<Record<string, unknown>> }>(
      "/api/sponsor/intelligence/recurring"
    ),
  createRecurringSponsorship: (payload: {
    amount_usd: number;
    frequency: string;
    objective: string;
    start_date: string;
    end_date?: string;
    authorization_confirmed: boolean;
  }) =>
    request<{ plan: Record<string, unknown>; capability: Record<string, unknown> }>(
      "/api/sponsor/intelligence/recurring",
      { method: "POST", body: JSON.stringify(payload) }
    ),
  updateRecurringSponsorship: (planId: string, status: "active" | "paused" | "cancelled") =>
    request<{ plan: Record<string, unknown> }>(`/api/sponsor/intelligence/recurring/${planId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  // Admin Intelligence (Features 6.1 - 6.7)
  scanAnomalies: () =>
    request<{ newly_flagged: number; items: Array<Record<string, unknown>> }>(
      "/api/admin/intelligence/anomalies/scan",
      { method: "POST" }
    ),
  listAnomalies: () =>
    request<{ items: Array<Record<string, unknown>>; total: number }>("/api/admin/intelligence/anomalies"),
  decideAnomaly: (caseId: string, payload: { decision: string; reviewer_notes: string }) =>
    request<{ anomaly_case: Record<string, unknown> }>(`/api/admin/intelligence/anomalies/${caseId}/decision`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getAdminNetworkHealth: (params?: { category?: string; city?: string }) => {
    const qs = new URLSearchParams();
    if (params?.category && params.category !== "all") qs.set("category", params.category);
    if (params?.city) qs.set("city", params.city);
    return request<Record<string, unknown>>(`/api/admin/intelligence/network-health?${qs.toString()}`);
  },
  getAdminOrgReliability: () =>
    request<{ items: Array<Record<string, unknown>>; total: number }>(
      "/api/admin/intelligence/org-reliability"
    ),
  getEmergencyAllocationSuggestions: () =>
    request<{ items: Array<Record<string, unknown>>; total: number }>(
      "/api/admin/intelligence/emergency-allocations/suggestions"
    ),
  commitEmergencyAllocation: (payload: {
    inventory_id: string;
    organization_id: string;
    allocated_kg: number;
    emergency_request_id?: string;
    funding_mode: string;
    notes?: string;
  }) =>
    request<Record<string, unknown>>("/api/admin/intelligence/emergency-allocations/commit", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listSafetyIncidents: () =>
    request<{ safety_incidents: Array<Record<string, unknown>>; delivery_incidents: Array<Record<string, unknown>> }>(
      "/api/admin/intelligence/incidents"
    ),
  createSafetyIncident: (payload: {
    lot_id: string;
    delivery_id?: string;
    incident_type: string;
    severity: string;
    description: string;
    quarantine_lot: boolean;
  }) =>
    request<{ incident: Record<string, unknown> }>("/api/admin/intelligence/incidents", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  resolveSafetyIncident: (
    incidentId: string,
    payload: { status: string; resolution_notes: string; release_quarantine: boolean }
  ) =>
    request<{ incident: Record<string, unknown> }>(`/api/admin/intelligence/incidents/${incidentId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  getFinancialReconciliation: () =>
    request<Record<string, unknown>>("/api/admin/intelligence/reconciliation"),
  getEnvironmentalImpact: () =>
    request<Record<string, unknown>>("/api/admin/intelligence/environmental-impact"),
};

