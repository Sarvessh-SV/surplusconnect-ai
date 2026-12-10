"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Send } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type {
  AllocationRecord,
  DeliveryRecord,
  FoodCategory,
  InventoryLot,
  NotificationRecord,
  OrganizationDemandForecast,
  SurplusRequestRecord,
} from "@/lib/types";
import { Button } from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { FoodSafetyPassportModal } from "@/components/intelligence/FoodSafetyPassportModal";

interface OrganizationWorkspaceContextValue {
  allocations: AllocationRecord[];
  deliveries: DeliveryRecord[];
  nearbyLots: InventoryLot[];
  myRequests: SurplusRequestRecord[];
  forecasts: OrganizationDemandForecast[];
  regional7d: Array<{
    day_label: string;
    total_predicted_need_kg: number;
    total_confidence_low_kg: number;
    total_confidence_high_kg: number;
  }>;
  notifications: NotificationRecord[];
  domainEvents: Array<Record<string, unknown>>;
  evalCategory: FoodCategory;
  setEvalCategory: (c: FoodCategory) => void;
  myForecast: OrganizationDemandForecast | undefined;
  incomingRequests: AllocationRecord[];
  acceptedDonations: AllocationRecord[];
  loading: boolean;
  refreshing: boolean;
  errorMsg: string | null;
  sidebarCounts: {
    incomingRequestsCount: number;
    upcomingPickupsCount: number;
    activeDeliveriesCount: number;
    unreadNotificationsCount: number;
  };
  refresh: (opts?: { silent?: boolean }) => Promise<void>;
  openRequestModal: (lot: InventoryLot) => void;
  openCapacityModal: () => void;
  openPassport: (lotId: string) => void;
  markNotificationRead: (notifId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const OrganizationWorkspaceContext =
  createContext<OrganizationWorkspaceContextValue | null>(null);

export function OrganizationWorkspaceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading: authLoading } = useAuth();
  const { notify } = useToast();

  const [allocations, setAllocations] = useState<AllocationRecord[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [nearbyLots, setNearbyLots] = useState<InventoryLot[]>([]);
  const [myRequests, setMyRequests] = useState<SurplusRequestRecord[]>([]);
  const [forecasts, setForecasts] = useState<OrganizationDemandForecast[]>([]);
  const [regional7d, setRegional7d] = useState<
    OrganizationWorkspaceContextValue["regional7d"]
  >([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [domainEvents, setDomainEvents] = useState<
    Array<Record<string, unknown>>
  >([]);
  const [evalCategory, setEvalCategory] =
    useState<FoodCategory>("prepared_meals");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Shared Modals: Request Surplus, Update Capacity, Safety Passport
  const [requestTargetLot, setRequestTargetLot] = useState<InventoryLot | null>(
    null
  );
  const [reqKg, setReqKg] = useState("20");
  const [reqUrgency, setReqUrgency] = useState<"normal" | "high" | "critical">(
    "high"
  );
  const [reqFundingMode, setReqFundingMode] = useState<
    "sponsor_funded" | "shared_funding" | "self_funded"
  >("sponsor_funded");
  const [reqNotes, setReqNotes] = useState("");
  const [reqBusy, setReqBusy] = useState(false);

  const [capacityModalOpen, setCapacityModalOpen] = useState(false);
  const [dailyCapInput, setDailyCapInput] = useState("150");
  const [urgencyInput, setUrgencyInput] = useState("0.85");
  const [capBusy, setCapBusy] = useState(false);

  const [passportLotId, setPassportLotId] = useState<string | null>(null);

  const refresh = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!user) return;
      if (opts?.silent) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);
      try {
        const [allocRes, delivRes, invRes, reqRes, demRes, notifRes, evtRes] =
          await Promise.all([
            api.listAllocations(),
            api
              .listDeliveries()
              .catch(() => ({ items: [] as DeliveryRecord[], total: 0 })),
            api
              .listInventory(false, { availableOnly: true })
              .catch(() => ({ items: [] as InventoryLot[], total: 0 })),
            api.listSurplusRequests().catch(() => ({
              items: [] as SurplusRequestRecord[],
              total: 0,
            })),
            api.getDemandIntelligence(evalCategory),
            api.listNotifications(false).catch(() => ({
              items: [] as NotificationRecord[],
              unread_count: 0,
              total: 0,
            })),
            api.listRecentEvents(30).catch(() => ({
              items: [] as Array<Record<string, unknown>>,
              total: 0,
            })),
          ]);
        setAllocations(allocRes.items || []);
        setDeliveries(delivRes.items || []);
        setNearbyLots(invRes.items || []);
        setMyRequests(reqRes.items || []);
        setForecasts(demRes.organizations || []);
        setRegional7d(demRes.regional_7d_forecast || []);
        setNotifications(notifRes.items || []);
        setDomainEvents(evtRes.items || []);
      } catch (err) {
        setErrorMsg(
          err instanceof ApiError
            ? err.message
            : "Unable to load organization dashboard data."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user, evalCategory]
  );

  useEffect(() => {
    if (authLoading || !user) return;
    void refresh();
  }, [authLoading, user, refresh]);

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ event_type?: string }>).detail;
      if (
        detail?.event_type &&
        (detail.event_type.startsWith("inventory.") ||
          detail.event_type.startsWith("allocation.") ||
          detail.event_type.startsWith("delivery.") ||
          detail.event_type.startsWith("demand.") ||
          detail.event_type.startsWith("request.") ||
          detail.event_type.startsWith("safety."))
      ) {
        void refresh({ silent: true });
      }
    };
    window.addEventListener("sc:domain-event", handler);
    return () => window.removeEventListener("sc:domain-event", handler);
  }, [refresh]);

  const myForecast = useMemo(
    () => forecasts.find((f) => f.organization_id === user?.id) || forecasts[0],
    [forecasts, user?.id]
  );

  const incomingRequests = useMemo(
    () =>
      allocations.filter(
        (a) =>
          a.status === "proposed" || a.status === "awaiting_safety_approval"
      ),
    [allocations]
  );

  const acceptedDonations = useMemo(
    () =>
      allocations.filter((a) =>
        ["accepted", "confirmed", "in_delivery", "delivered"].includes(a.status)
      ),
    [allocations]
  );

  const sidebarCounts = useMemo(() => {
    const incomingRequestsCount = incomingRequests.length;
    const upcomingPickupsCount = deliveries.filter((d) =>
      ["pending_funding", "ready_for_dispatch", "pickup_scheduled"].includes(
        d.status
      )
    ).length;
    const activeDeliveriesCount = deliveries.filter(
      (d) => !["delivered", "cancelled", "failed"].includes(d.status)
    ).length;
    const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

    return {
      incomingRequestsCount,
      upcomingPickupsCount,
      activeDeliveriesCount,
      unreadNotificationsCount,
    };
  }, [incomingRequests.length, deliveries, notifications]);

  const openRequestModal = useCallback((lot: InventoryLot) => {
    const avail = lot.remaining_kg ?? lot.quantity_kg;
    setRequestTargetLot(lot);
    setReqKg(String(Math.min(avail, Math.max(5, Math.round(avail * 0.5)))));
    setReqUrgency("high");
    setReqFundingMode("sponsor_funded");
    setReqNotes("");
  }, []);

  const openCapacityModal = useCallback(() => {
    if (myForecast?.daily_capacity_kg) {
      setDailyCapInput(String(myForecast.daily_capacity_kg));
    }
    setCapacityModalOpen(true);
  }, [myForecast?.daily_capacity_kg]);

  const openPassport = useCallback((lotId: string) => {
    setPassportLotId(lotId);
  }, []);

  const markNotificationRead = useCallback(async (notifId: string) => {
    try {
      await api.markNotificationRead(notifId);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
      );
    } catch {
      // Ignore transient mark-read failure
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      // Ignore transient failure
    }
  }, []);

  const handleSubmitSurplusRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestTargetLot) return;
    setReqBusy(true);
    try {
      await api.createSurplusRequest({
        inventory_id: requestTargetLot.id,
        requested_kg: Number(reqKg),
        urgency_level: reqUrgency,
        funding_mode: reqFundingMode,
        self_funded_share_pct: reqFundingMode === "shared_funding" ? 40 : 0,
        notes: reqNotes.trim() || undefined,
      });
      notify({
        tone: "success",
        title: "Surplus request submitted",
        message: `Requested ${Number(reqKg)} kg from ${requestTargetLot.business_name}. Awaiting business approval.`,
      });
      setRequestTargetLot(null);
      await refresh({ silent: true });
    } catch (err) {
      notify({
        tone: "error",
        title: "Unable to submit request",
        message:
          err instanceof ApiError
            ? err.message
            : "Please verify compatibility and quantity.",
      });
    } finally {
      setReqBusy(false);
    }
  };

  const handleUpdateCapacity = async (e: React.FormEvent) => {
    e.preventDefault();
    setCapBusy(true);
    try {
      await api.submitDemandSignal({
        category: evalCategory,
        daily_capacity_kg: Number(dailyCapInput),
        urgency_bias: Number(urgencyInput),
      });
      setCapacityModalOpen(false);
      notify({
        tone: "success",
        title: "Storage capacity updated",
        message: `Updated receiving capacity to ${dailyCapInput} kg/day.`,
      });
      await refresh({ silent: true });
    } catch (err) {
      notify({
        tone: "error",
        title: "Update failed",
        message:
          err instanceof ApiError ? err.message : "Unable to save capacity.",
      });
    } finally {
      setCapBusy(false);
    }
  };

  const value = useMemo<OrganizationWorkspaceContextValue>(
    () => ({
      allocations,
      deliveries,
      nearbyLots,
      myRequests,
      forecasts,
      regional7d,
      notifications,
      domainEvents,
      evalCategory,
      setEvalCategory,
      myForecast,
      incomingRequests,
      acceptedDonations,
      loading,
      refreshing,
      errorMsg,
      sidebarCounts,
      refresh,
      openRequestModal,
      openCapacityModal,
      openPassport,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [
      allocations,
      deliveries,
      nearbyLots,
      myRequests,
      forecasts,
      regional7d,
      notifications,
      domainEvents,
      evalCategory,
      myForecast,
      incomingRequests,
      acceptedDonations,
      loading,
      refreshing,
      errorMsg,
      sidebarCounts,
      refresh,
      openRequestModal,
      openCapacityModal,
      openPassport,
      markNotificationRead,
      markAllNotificationsRead,
    ]
  );

  return (
    <OrganizationWorkspaceContext.Provider value={value}>
      {children}

      {/* Shared Request Surplus Dialog */}
      <ModalDialog
        open={Boolean(requestTargetLot)}
        onClose={() => setRequestTargetLot(null)}
        title={`Request Surplus: ${requestTargetLot?.title || ""}`}
        subtitle={
          requestTargetLot
            ? `${requestTargetLot.business_name} • ${
                requestTargetLot.remaining_kg ?? requestTargetLot.quantity_kg
              } kg available (${requestTargetLot.storage_requirement.replace(
                "_",
                " "
              )})`
            : undefined
        }
      >
        <form onSubmit={handleSubmitSurplusRequest} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="org-req-kg"
                className="block text-xs font-semibold text-forest mb-1.5"
              >
                Requested Quantity (kg)
              </label>
              <input
                id="org-req-kg"
                type="number"
                step="0.5"
                min={0.5}
                max={
                  requestTargetLot
                    ? requestTargetLot.remaining_kg ?? requestTargetLot.quantity_kg
                    : 5000
                }
                required
                value={reqKg}
                onChange={(e) => setReqKg(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3.5 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="org-req-urgency"
                className="block text-xs font-semibold text-forest mb-1.5"
              >
                Urgency Level
              </label>
              <select
                id="org-req-urgency"
                value={reqUrgency}
                onChange={(e) =>
                  setReqUrgency(e.target.value as "normal" | "high" | "critical")
                }
                className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
              >
                <option value="normal">Normal</option>
                <option value="high">High Priority</option>
                <option value="critical">Critical Need</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="org-req-funding"
              className="block text-xs font-semibold text-forest mb-1.5"
            >
              Preferred Delivery Funding
            </label>
            <select
              id="org-req-funding"
              value={reqFundingMode}
              onChange={(e) =>
                setReqFundingMode(
                  e.target.value as
                    | "sponsor_funded"
                    | "shared_funding"
                    | "self_funded"
                )
              }
              className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
            >
              <option value="sponsor_funded">
                Request Sponsor Funding (PayPal Sandbox)
              </option>
              <option value="shared_funding">
                Shared Cost (40% Org / 60% Sponsor)
              </option>
              <option value="self_funded">Self-Funded Delivery</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="org-req-notes"
              className="block text-xs font-semibold text-forest mb-1.5"
            >
              Receiving Window / Notes (Optional)
            </label>
            <textarea
              id="org-req-notes"
              rows={2}
              maxLength={500}
              placeholder="e.g., Loading dock open 9 AM – 2 PM, refrigerated intake ready."
              value={reqNotes}
              onChange={(e) => setReqNotes(e.target.value)}
              className="w-full rounded-xl border border-border-subtle bg-white px-3.5 py-2 text-sm"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={reqBusy}
              onClick={() => setRequestTargetLot(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={reqBusy}>
              <Send className="h-4 w-4" />
              {reqBusy ? "Submitting..." : "Submit Request"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Shared Storage Capacity Modal */}
      <ModalDialog
        open={capacityModalOpen}
        onClose={() => setCapacityModalOpen(false)}
        title="Update Storage Capacity"
        subtitle="Keep your daily receiving capacity current for accurate surplus matching."
      >
        <form onSubmit={handleUpdateCapacity} className="space-y-4">
          <div>
            <label
              htmlFor="org-cap-input"
              className="block text-xs font-semibold text-forest mb-1.5"
            >
              Daily Receiving Capacity (kg)
            </label>
            <input
              id="org-cap-input"
              type="number"
              min={10}
              max={20000}
              required
              value={dailyCapInput}
              onChange={(e) => setDailyCapInput(e.target.value)}
              className="w-full rounded-xl border border-border-subtle bg-white px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="org-urg-input"
              className="block text-xs font-semibold text-forest mb-1.5"
            >
              Urgency Priority (0.10 – 1.00)
            </label>
            <input
              id="org-urg-input"
              type="number"
              step="0.05"
              min={0.1}
              max={1.0}
              required
              value={urgencyInput}
              onChange={(e) => setUrgencyInput(e.target.value)}
              className="w-full rounded-xl border border-border-subtle bg-white px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCapacityModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={capBusy}>
              {capBusy ? "Saving..." : "Save Capacity"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <FoodSafetyPassportModal
        lotId={passportLotId}
        open={Boolean(passportLotId)}
        onClose={() => setPassportLotId(null)}
      />
    </OrganizationWorkspaceContext.Provider>
  );
}

export function useOrganizationWorkspace() {
  const ctx = useContext(OrganizationWorkspaceContext);
  if (!ctx) {
    throw new Error(
      "useOrganizationWorkspace must be used inside OrganizationWorkspaceProvider"
    );
  }
  return ctx;
}

