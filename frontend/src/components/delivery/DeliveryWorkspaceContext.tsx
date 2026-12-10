"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { ThermometerSnowflake } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type {
  DeliveryRecord,
  NotificationRecord,
  TransactionRecord,
} from "@/lib/types";
import { Button } from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { useToast } from "@/components/ui/ToastProvider";

interface DeliveryWorkspaceContextValue {
  deliveries: DeliveryRecord[];
  transactions: TransactionRecord[];
  notifications: NotificationRecord[];
  partnerVerified: boolean;
  loading: boolean;
  refreshing: boolean;
  errorMsg: string | null;
  busyId: string | null;
  sidebarCounts: {
    availablePickupsCount: number;
    myActiveCount: number;
    unreadNotificationsCount: number;
  };
  metrics: {
    open: number;
    inTransit: number;
    completed: number;
    earnings: number;
  };
  refresh: (opts?: { silent?: boolean }) => Promise<void>;
  claimDispatch: (deliv: DeliveryRecord) => Promise<void>;
  unassignDispatch: (deliv: DeliveryRecord) => Promise<void>;
  updateStep: (deliv: DeliveryRecord, nextStatus: string) => Promise<void>;
  openConfirmDelivery: (deliv: DeliveryRecord) => void;
  markNotificationRead: (notifId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const DeliveryWorkspaceContext =
  createContext<DeliveryWorkspaceContextValue | null>(null);

export function DeliveryWorkspaceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading: authLoading } = useAuth();
  const { notify } = useToast();

  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [partnerVerified, setPartnerVerified] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Delivery POD confirmation modal
  const [confirmTarget, setConfirmTarget] = useState<DeliveryRecord | null>(
    null
  );
  const [recipientName, setRecipientName] = useState("");
  const [tempC, setTempC] = useState("3.2");
  const [notes, setNotes] = useState("Handed over intact in sealed containers.");

  const refresh = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!user) return;
      if (opts?.silent) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);
      try {
        const [delivRes, txnRes, notifRes] = await Promise.all([
          api.listDeliveries(),
          api
            .listTransactions()
            .catch(() => ({ items: [] as TransactionRecord[], total: 0 })),
          api.listNotifications(false).catch(() => ({
            items: [] as NotificationRecord[],
            unread_count: 0,
            total: 0,
          })),
        ]);
        setDeliveries(delivRes.items || []);
        setPartnerVerified(
          delivRes.partner_verified !== false && (user ? user.verified : true)
        );
        setTransactions(txnRes.items || []);
        setNotifications(notifRes.items || []);
      } catch (err) {
        setErrorMsg(
          err instanceof ApiError
            ? err.message
            : "Unable to load delivery assignments."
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
        (detail.event_type.startsWith("delivery.") ||
          detail.event_type.startsWith("safety.") ||
          detail.event_type.startsWith("payout."))
      ) {
        void refresh({ silent: true });
      }
    };
    window.addEventListener("sc:domain-event", handler);
    return () => window.removeEventListener("sc:domain-event", handler);
  }, [refresh]);

  const claimDispatch = useCallback(
    async (deliv: DeliveryRecord) => {
      setBusyId(deliv.id);
      try {
        await api.assignDeliveryPartner({ allocation_id: deliv.allocation_id });
        notify({
          tone: "success",
          title: "Pickup claimed",
          message: `You are assigned to ${deliv.inventory_title}.`,
        });
        await refresh({ silent: true });
      } catch (err) {
        notify({
          tone: "error",
          title: "Could not claim pickup",
          message:
            err instanceof ApiError ? err.message : "Please try again.",
        });
      } finally {
        setBusyId(null);
      }
    },
    [notify, refresh]
  );

  const unassignDispatch = useCallback(
    async (deliv: DeliveryRecord) => {
      setBusyId(deliv.id);
      try {
        await api.unassignDeliveryPartner(deliv.id);
        notify({
          tone: "info",
          title: "Assignment released",
          message: `${deliv.inventory_title} returned to available pickups.`,
        });
        await refresh({ silent: true });
      } catch (err) {
        notify({
          tone: "error",
          title: "Could not release pickup",
          message:
            err instanceof Error ? err.message : "Please try again.",
        });
      } finally {
        setBusyId(null);
      }
    },
    [notify, refresh]
  );

  const updateStep = useCallback(
    async (deliv: DeliveryRecord, nextStatus: string) => {
      setBusyId(deliv.id);
      try {
        await api.updateDeliveryStatus(deliv.id, {
          status: nextStatus,
          delivery_notes: `Delivery status updated to ${nextStatus.replace(
            "_",
            " "
          )}.`,
        });
        notify({
          tone: "success",
          title: "Status updated",
          message: `${deliv.inventory_title} marked ${nextStatus.replace(
            "_",
            " "
          )}.`,
        });
        await refresh({ silent: true });
      } catch (err) {
        notify({
          tone: "error",
          title: "Update blocked",
          message:
            err instanceof ApiError ? err.message : "Please check details.",
        });
      } finally {
        setBusyId(null);
      }
    },
    [notify, refresh]
  );

  const openConfirmDelivery = useCallback((deliv: DeliveryRecord) => {
    setConfirmTarget(deliv);
    setRecipientName("");
    setTempC(
      deliv.storage_requirement === "frozen"
        ? "-18.2"
        : deliv.storage_requirement === "refrigerated"
        ? "3.4"
        : "19.0"
    );
    setNotes("Handed over intact in sealed containers.");
  }, []);

  const handleSubmitConfirmation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmTarget) return;
    setBusyId(confirmTarget.id);
    try {
      await api.updateDeliveryStatus(confirmTarget.id, {
        status: "delivered",
        recipient_confirmation_name: recipientName.trim(),
        temperature_verified_c: Number(tempC),
        delivery_notes: notes.trim(),
        proof_reference: `POD-${confirmTarget.id.slice(-6).toUpperCase()}`,
      });
      setConfirmTarget(null);
      setRecipientName("");
      notify({
        tone: "success",
        title: "Delivery confirmed",
        message: `${confirmTarget.inventory_title} marked delivered and payout-ready.`,
      });
      await refresh({ silent: true });
    } catch (err) {
      notify({
        tone: "error",
        title: "Confirmation failed",
        message:
          err instanceof ApiError ? err.message : "Please review details.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const markNotificationRead = useCallback(async (notifId: string) => {
    try {
      await api.markNotificationRead(notifId);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
      );
    } catch {
      // Ignore transient error
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      // Ignore transient error
    }
  }, []);

  const metrics = useMemo(() => {
    const open = deliveries.filter(
      (d) =>
        d.status === "ready_for_dispatch" || d.status === "pickup_scheduled"
    ).length;
    const inTransit = deliveries.filter(
      (d) => d.status === "collected" || d.status === "in_transit"
    ).length;
    const completed = deliveries.filter((d) => d.status === "delivered").length;
    const earnings = deliveries
      .filter((d) => d.status === "delivered")
      .reduce((sum, d) => sum + (d.estimated_cost_usd || 0), 0);
    return { open, inTransit, completed, earnings };
  }, [deliveries]);

  const sidebarCounts = useMemo(() => {
    const availablePickupsCount = deliveries.filter(
      (d) => !d.partner_id && d.status === "ready_for_dispatch"
    ).length;
    const myActiveCount = deliveries.filter(
      (d) =>
        Boolean(d.partner_id) &&
        ["pickup_scheduled", "collected", "in_transit"].includes(d.status)
    ).length;
    const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

    return {
      availablePickupsCount,
      myActiveCount,
      unreadNotificationsCount,
    };
  }, [deliveries, notifications]);

  const value = useMemo<DeliveryWorkspaceContextValue>(
    () => ({
      deliveries,
      transactions,
      notifications,
      partnerVerified,
      loading,
      refreshing,
      errorMsg,
      busyId,
      sidebarCounts,
      metrics,
      refresh,
      claimDispatch,
      unassignDispatch,
      updateStep,
      openConfirmDelivery,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [
      deliveries,
      transactions,
      notifications,
      partnerVerified,
      loading,
      refreshing,
      errorMsg,
      busyId,
      sidebarCounts,
      metrics,
      refresh,
      claimDispatch,
      unassignDispatch,
      updateStep,
      openConfirmDelivery,
      markNotificationRead,
      markAllNotificationsRead,
    ]
  );

  return (
    <DeliveryWorkspaceContext.Provider value={value}>
      {children}

      <ModalDialog
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        title="Confirm Completed Delivery"
        subtitle={
          confirmTarget
            ? `${confirmTarget.inventory_title} → ${confirmTarget.organization_name}`
            : undefined
        }
      >
        <form onSubmit={handleSubmitConfirmation} className="space-y-4">
          <div>
            <label
              htmlFor="deliv-pod-name"
              className="block text-xs font-semibold text-forest mb-1.5"
            >
              Recipient Signatory Name
            </label>
            <input
              id="deliv-pod-name"
              type="text"
              required
              minLength={2}
              placeholder="Full name of person receiving items"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              className="w-full rounded-xl border border-border-subtle bg-white px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="deliv-pod-temp"
              className="flex items-center gap-1.5 text-xs font-semibold text-forest mb-1.5"
            >
              <ThermometerSnowflake className="h-4 w-4 text-emerald" />
              Recorded Temperature (°C)
            </label>
            <input
              id="deliv-pod-temp"
              type="number"
              step="0.1"
              min={-30}
              max={45}
              required
              value={tempC}
              onChange={(e) => setTempC(e.target.value)}
              className="w-full rounded-xl border border-border-subtle bg-white px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="deliv-pod-notes"
              className="block text-xs font-semibold text-forest mb-1.5"
            >
              Delivery Notes
            </label>
            <textarea
              id="deliv-pod-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-border-subtle bg-white px-3.5 py-2 text-sm"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={Boolean(busyId)}>
              Confirm Delivery
            </Button>
          </div>
        </form>
      </ModalDialog>
    </DeliveryWorkspaceContext.Provider>
  );
}

export function useDeliveryWorkspace() {
  const ctx = useContext(DeliveryWorkspaceContext);
  if (!ctx) {
    throw new Error(
      "useDeliveryWorkspace must be used inside DeliveryWorkspaceProvider"
    );
  }
  return ctx;
}

