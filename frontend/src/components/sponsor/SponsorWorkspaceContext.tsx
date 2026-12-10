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
  FundingCampaign,
  NotificationRecord,
  TransactionRecord,
} from "@/lib/types";
import { Button, Card } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/ToastProvider";
import { PayPalCheckoutModal } from "@/components/paypal/PayPalCheckoutModal";

interface SponsorWorkspaceContextValue {
  campaigns: FundingCampaign[];
  transactions: TransactionRecord[];
  notifications: NotificationRecord[];
  loading: boolean;
  refreshing: boolean;
  errorMsg: string | null;
  metrics: {
    open: number;
    funded: number;
    totalContributed: number;
    mealsSupported: number;
  };
  sidebarCounts: {
    openCampaignsCount: number;
    urgentRequestsCount: number;
    unreadNotificationsCount: number;
  };
  refresh: (opts?: { silent?: boolean }) => Promise<void>;
  openPayPalModal: (campaign: FundingCampaign) => void;
  markNotificationRead: (notifId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const SponsorWorkspaceContext =
  createContext<SponsorWorkspaceContextValue | null>(null);

export function SponsorWorkspaceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading: authLoading } = useAuth();
  const { notify } = useToast();

  const [campaigns, setCampaigns] = useState<FundingCampaign[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedCampaign, setSelectedCampaign] =
    useState<FundingCampaign | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [returnedPayPalOrder, setReturnedPayPalOrder] = useState<{
    orderId: string;
    campaignId: string;
  } | null>(null);
  const [capturingReturn, setCapturingReturn] = useState(false);

  const refresh = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!user) return;
      if (opts?.silent) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);
      try {
        const [campRes, txnRes, notifRes] = await Promise.all([
          api.listCampaigns(),
          api.listTransactions(),
          api.listNotifications(false).catch(() => ({
            items: [] as NotificationRecord[],
            unread_count: 0,
            total: 0,
          })),
        ]);
        setCampaigns(campRes.items || []);
        setTransactions(txnRes.items || []);
        setNotifications(notifRes.items || []);
      } catch (err) {
        setErrorMsg(
          err instanceof ApiError
            ? err.message
            : "Unable to load sponsor funding opportunities."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user]
  );

  useEffect(() => {
    const handler = () => void refresh({ silent: true });
    window.addEventListener("sc:domain-event", handler);
    return () => window.removeEventListener("sc:domain-event", handler);
  }, [refresh]);

  useEffect(() => {
    if (authLoading || !user) return;
    void refresh();
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const ppStatus = params.get("paypal_status");
      const token = params.get("token");
      const campId = params.get("campaign_id");
      if (ppStatus === "approved" && token && campId) {
        setReturnedPayPalOrder({ orderId: token, campaignId: campId });
      } else if (ppStatus === "cancelled" && token) {
        void api
          .cancelPayPalOrder(token)
          .then(() => {
            notify({
              tone: "warning",
              title: "Payment cancelled",
              message: "You cancelled PayPal checkout before capture.",
            });
            window.history.replaceState({}, "", "/dashboard/sponsor");
            void refresh({ silent: true });
          })
          .catch(() => {
            window.history.replaceState({}, "", "/dashboard/sponsor");
          });
      }
    }
  }, [authLoading, user, refresh, notify]);

  const handleCaptureReturnedOrder = async () => {
    if (!returnedPayPalOrder) return;
    setCapturingReturn(true);
    try {
      const res = await api.capturePayPalOrder({
        order_id: returnedPayPalOrder.orderId,
        campaign_id: returnedPayPalOrder.campaignId,
      });
      notify({
        tone: "success",
        title: "Payment completed",
        message: `Contributed $${res.transaction.amount_usd.toFixed(
          2
        )} USD via PayPal Sandbox.`,
      });
      setReturnedPayPalOrder(null);
      if (typeof window !== "undefined") {
        window.history.replaceState({}, "", "/dashboard/sponsor");
      }
      await refresh({ silent: true });
    } catch (err) {
      notify({
        tone: "error",
        title: "Payment confirmation failed",
        message:
          err instanceof ApiError
            ? err.message
            : "Unable to confirm PayPal contribution.",
      });
    } finally {
      setCapturingReturn(false);
    }
  };

  const openPayPalModal = useCallback((campaign: FundingCampaign) => {
    setSelectedCampaign(campaign);
    setModalOpen(true);
  }, []);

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
    const open = campaigns.filter((c) => c.status === "open").length;
    const funded = campaigns.filter((c) => c.status === "funded").length;
    const totalContributed = transactions
      .filter((t) =>
        ["COMPLETED", "SUCCESS"].includes(t.status.toUpperCase())
      )
      .reduce((sum, t) => sum + (t.amount_usd || 0), 0);
    const totalKg = campaigns
      .filter((c) => c.status === "funded")
      .reduce((sum, c) => sum + (c.allocated_kg || 0), 0);
    return {
      open,
      funded,
      totalContributed,
      mealsSupported: Math.round(totalKg * 2.5),
    };
  }, [campaigns, transactions]);

  const sidebarCounts = useMemo(() => {
    const openCampaignsCount = campaigns.filter(
      (c) => c.status === "open"
    ).length;
    const urgentRequestsCount = campaigns.filter(
      (c) => c.status === "open" && (c.urgency_score >= 0.7 || c.is_fallback_match)
    ).length;
    const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

    return {
      openCampaignsCount,
      urgentRequestsCount,
      unreadNotificationsCount,
    };
  }, [campaigns, notifications]);

  const value = useMemo<SponsorWorkspaceContextValue>(
    () => ({
      campaigns,
      transactions,
      notifications,
      loading,
      refreshing,
      errorMsg,
      metrics,
      sidebarCounts,
      refresh,
      openPayPalModal,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [
      campaigns,
      transactions,
      notifications,
      loading,
      refreshing,
      errorMsg,
      metrics,
      sidebarCounts,
      refresh,
      openPayPalModal,
      markNotificationRead,
      markAllNotificationsRead,
    ]
  );

  return (
    <SponsorWorkspaceContext.Provider value={value}>
      {returnedPayPalOrder ? (
        <div className="mb-4">
          <Card className="border-emerald bg-mint-soft/75 flex flex-wrap items-center justify-between gap-4">
            <div className="text-sm text-forest">
              <strong>PayPal Approval Received</strong> — Confirm your contribution below to finalize delivery funding.
            </div>
            <Button
              size="sm"
              disabled={capturingReturn}
              onClick={() => void handleCaptureReturnedOrder()}
            >
              {capturingReturn ? "Confirming..." : "Complete Payment"}
            </Button>
          </Card>
        </div>
      ) : null}

      {children}

      <PayPalCheckoutModal
        campaign={selectedCampaign}
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={() => void refresh({ silent: true })}
      />
    </SponsorWorkspaceContext.Provider>
  );
}

export function useSponsorWorkspace() {
  const ctx = useContext(SponsorWorkspaceContext);
  if (!ctx) {
    throw new Error(
      "useSponsorWorkspace must be used inside SponsorWorkspaceProvider"
    );
  }
  return ctx;
}

