"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type {
  AgentRun,
  AllocationRecord,
  ApprovalRequest,
  DeliveryRecord,
  InventoryLot,
  NotificationRecord,
  SurplusRequestRecord,
} from "@/lib/types";
import type { BusinessMetricsSummary } from "./BusinessControlHeaderAndMetrics";
import { InventoryFormModal } from "@/components/inventory/InventoryFormModal";
import { FoodSafetyPassportModal } from "@/components/intelligence/FoodSafetyPassportModal";

interface BusinessWorkspaceContextValue {
  lots: InventoryLot[];
  allocations: AllocationRecord[];
  requests: SurplusRequestRecord[];
  deliveries: DeliveryRecord[];
  notifications: NotificationRecord[];
  domainEvents: Array<Record<string, unknown>>;
  runs: AgentRun[];
  approvals: ApprovalRequest[];
  loading: boolean;
  refreshing: boolean;
  errorMsg: string | null;
  metrics: BusinessMetricsSummary & { pendingRequestsCount: number };
  sidebarCounts: {
    urgentExpiryCount: number;
    activeDeliveriesCount: number;
    pendingRequestsCount: number;
    unreadNotificationsCount: number;
  };
  refresh: (opts?: { silent?: boolean }) => Promise<void>;
  openAddSurplus: (lotToEdit?: InventoryLot | null) => void;
  openPassport: (lotId: string) => void;
  markNotificationRead: (notifId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const BusinessWorkspaceContext = createContext<BusinessWorkspaceContextValue | null>(
  null
);

export function BusinessWorkspaceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading: authLoading } = useAuth();
  const [lots, setLots] = useState<InventoryLot[]>([]);
  const [allocations, setAllocations] = useState<AllocationRecord[]>([]);
  const [requests, setRequests] = useState<SurplusRequestRecord[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [domainEvents, setDomainEvents] = useState<Array<Record<string, unknown>>>([]);
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingLot, setEditingLot] = useState<InventoryLot | null>(null);
  const [passportLotId, setPassportLotId] = useState<string | null>(null);

  const refresh = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!user) return;
      if (opts?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMsg(null);
      try {
        const [invRes, allocRes, reqRes, runsRes, delivRes, notifRes, evtRes, appRes] =
          await Promise.all([
            api.listInventory(true),
            api.listAllocations(),
            api.listSurplusRequests().catch(() => ({
              items: [] as SurplusRequestRecord[],
              total: 0,
            })),
            api.listAgentRuns(),
            api.listDeliveries().catch(() => ({
              items: [] as DeliveryRecord[],
              total: 0,
            })),
            api.listNotifications(false).catch(() => ({
              items: [] as NotificationRecord[],
              unread_count: 0,
              total: 0,
            })),
            api.listRecentEvents(30).catch(() => ({
              items: [] as Array<Record<string, unknown>>,
              total: 0,
            })),
            api.listApprovals().catch(() => ({
              items: [] as ApprovalRequest[],
              total: 0,
            })),
          ]);
        setLots(invRes.items || []);
        setAllocations(allocRes.items || []);
        setRequests(reqRes.items || []);
        setRuns(runsRes.items || []);
        setDeliveries(delivRes.items || []);
        setNotifications(notifRes.items || []);
        setDomainEvents(evtRes.items || []);
        setApprovals(appRes.items || []);
      } catch (err) {
        setErrorMsg(
          err instanceof ApiError
            ? err.message
            : "Unable to load your business workspace data."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user]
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
          detail.event_type.startsWith("request.") ||
          detail.event_type.startsWith("allocation.") ||
          detail.event_type.startsWith("delivery.") ||
          detail.event_type.startsWith("safety."))
      ) {
        void refresh({ silent: true });
      }
    };
    window.addEventListener("sc:domain-event", handler);
    return () => window.removeEventListener("sc:domain-event", handler);
  }, [refresh]);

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

  const openAddSurplus = useCallback((lotToEdit?: InventoryLot | null) => {
    setEditingLot(lotToEdit ?? null);
    setFormModalOpen(true);
  }, []);

  const openPassport = useCallback((lotId: string) => {
    setPassportLotId(lotId);
  }, []);

  const metrics = useMemo(() => {
    const totalSurplusKg = lots.reduce((sum, l) => sum + (l.quantity_kg || 0), 0);
    const activeLots = lots.filter(
      (l) =>
        ["listed", "analyzed", "matched", "partially_allocated"].includes(l.status) &&
        (l.remaining_kg ?? l.quantity_kg) > 0.1
    );
    const activeAvailableKg = activeLots.reduce(
      (sum, l) => sum + (l.remaining_kg ?? l.quantity_kg ?? 0),
      0
    );
    const successfulMatches = allocations.filter((a) =>
      ["accepted", "confirmed", "in_delivery", "delivered"].includes(a.status)
    );
    const completedDeliveries = deliveries.filter((d) => d.status === "delivered");
    const pendingPickups = deliveries.filter((d) =>
      ["ready_for_dispatch", "pickup_scheduled"].includes(d.status)
    );
    const rescuedKg =
      completedDeliveries.length > 0
        ? completedDeliveries.reduce((sum, d) => sum + (d.allocated_kg || 0), 0)
        : allocations
            .filter((a) => a.status === "delivered")
            .reduce((sum, a) => sum + (a.allocated_kg || 0), 0);
    const pendingReviewRequests = requests.filter(
      (r) => r.status === "pending_business_review"
    ).length;

    return {
      totalSurplusKg: Math.round(totalSurplusKg * 10) / 10,
      totalBatches: lots.length,
      activeDonationsCount: activeLots.length,
      activeAvailableKg: Math.round(activeAvailableKg * 10) / 10,
      successfulMatchesCount: successfulMatches.length,
      foodRescuedKg: Math.round(rescuedKg * 10) / 10,
      pendingPickupsCount: pendingPickups.length,
      completedDeliveriesCount: completedDeliveries.length,
      pendingRequestsCount: pendingReviewRequests,
    };
  }, [lots, allocations, deliveries, requests]);

  const sidebarCounts = useMemo(() => {
    const now = Date.now();
    const urgentExpiryCount = lots.filter((l) => {
      if (["completed", "cancelled", "expired"].includes(l.status)) return false;
      const hrs = (new Date(l.expires_at).getTime() - now) / 3600000;
      const rem = l.remaining_kg ?? l.quantity_kg ?? 0;
      return hrs > 0 && hrs <= 24 && rem > 0.1;
    }).length;

    const activeDeliveriesCount = deliveries.filter(
      (d) => !["delivered", "cancelled", "failed"].includes(d.status)
    ).length;

    const pendingRequestsCount = requests.filter(
      (r) => r.status === "pending_business_review"
    ).length;

    const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

    return {
      urgentExpiryCount,
      activeDeliveriesCount,
      pendingRequestsCount,
      unreadNotificationsCount,
    };
  }, [lots, deliveries, requests, notifications]);

  const value = useMemo<BusinessWorkspaceContextValue>(
    () => ({
      lots,
      allocations,
      requests,
      deliveries,
      notifications,
      domainEvents,
      runs,
      approvals,
      loading,
      refreshing,
      errorMsg,
      metrics,
      sidebarCounts,
      refresh,
      openAddSurplus,
      openPassport,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [
      lots,
      allocations,
      requests,
      deliveries,
      notifications,
      domainEvents,
      runs,
      approvals,
      loading,
      refreshing,
      errorMsg,
      metrics,
      sidebarCounts,
      refresh,
      openAddSurplus,
      openPassport,
      markNotificationRead,
      markAllNotificationsRead,
    ]
  );

  return (
    <BusinessWorkspaceContext.Provider value={value}>
      {children}

      <InventoryFormModal
        open={formModalOpen}
        editingLot={editingLot}
        onClose={() => {
          setFormModalOpen(false);
          setEditingLot(null);
        }}
        onSaved={() => void refresh({ silent: true })}
      />

      <FoodSafetyPassportModal
        lotId={passportLotId}
        open={Boolean(passportLotId)}
        onClose={() => setPassportLotId(null)}
      />
    </BusinessWorkspaceContext.Provider>
  );
}

export function useBusinessWorkspace() {
  const ctx = useContext(BusinessWorkspaceContext);
  if (!ctx) {
    throw new Error(
      "useBusinessWorkspace must be used inside BusinessWorkspaceProvider"
    );
  }
  return ctx;
}

