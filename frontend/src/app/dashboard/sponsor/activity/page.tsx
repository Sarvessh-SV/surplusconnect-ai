"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  Bell,
  CheckCheck,
  CheckCircle2,
  CreditCard,
  HeartHandshake,
} from "lucide-react";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  StatusIndicator,
  type StatusTone,
} from "@/components/ui/primitives";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useSponsorWorkspace } from "@/components/sponsor/SponsorWorkspaceContext";

export default function SponsorActivityPage() {
  const {
    notifications,
    transactions,
    campaigns,
    loading,
    refreshing,
    errorMsg,
    sidebarCounts,
    refresh,
    markNotificationRead,
    markAllNotificationsRead,
  } = useSponsorWorkspace();

  const [filter, setFilter] = useState<"all" | "unread">("all");

  const entries = useMemo(() => {
    const items: Array<{
      id: string;
      kind: "notification" | "payment" | "campaign";
      title: string;
      detail: string;
      time: string;
      tone: StatusTone;
      unread?: boolean;
      notifId?: string;
    }> = [];

    for (const n of notifications) {
      items.push({
        id: `n-${n.id}`,
        kind: "notification",
        title: n.title,
        detail: n.message,
        time: n.created_at,
        tone: "info",
        unread: !n.read,
        notifId: n.id,
      });
    }
    for (const t of transactions) {
      const ok = ["COMPLETED", "SUCCESS"].includes(t.status.toUpperCase());
      items.push({
        id: `t-${t.id}`,
        kind: "payment",
        title: `PayPal Transaction ($${t.amount_usd.toFixed(2)} ${t.currency})`,
        detail: `${t.type.replace(/_/g, " ")} • Status: ${t.status}`,
        time: t.created_at,
        tone: ok ? "success" : "warning",
      });
    }
    for (const c of campaigns.slice(0, 8)) {
      items.push({
        id: `c-${c.id}`,
        kind: "campaign",
        title: `Campaign: ${c.title}`,
        detail: `${c.business_name} → ${c.organization_name} • $${c.funded_amount_usd.toFixed(2)} / $${c.required_amount_usd.toFixed(2)}`,
        time: c.created_at,
        tone: c.status === "funded" ? "success" : "info",
      });
    }

    items.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
    return items;
  }, [notifications, transactions, campaigns]);

  const visible = useMemo(
    () => (filter === "unread" ? entries.filter((e) => e.unread) : entries),
    [entries, filter]
  );

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Live Updates"
        title="Activity & Notifications"
        description="Real-time alerts for new sponsorship requests, PayPal Sandbox capture confirmations, and verified delivery outcomes."
        icon={Bell}
        imageSrc="/media/community-meals.jpg"
        imageAlt="Sponsor activity and payment notifications"
        badgeText={
          sidebarCounts.unreadNotificationsCount > 0
            ? `${sidebarCounts.unreadNotificationsCount} unread`
            : "All caught up"
        }
        actions={
          sidebarCounts.unreadNotificationsCount > 0 ? (
            <Button
              onClick={() => void markAllNotificationsRead()}
              className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]"
            >
              <CheckCheck className="h-4 w-4" />
              Mark All Read
            </Button>
          ) : undefined
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setFilter("all")}
          className={`min-h-9 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
            filter === "all"
              ? "border-[#172F28] bg-[#172F28] text-[#B6DC76]"
              : "border-[#DFDAC8] bg-white text-[#245443]"
          }`}
        >
          All Updates ({entries.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter("unread")}
          className={`min-h-9 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
            filter === "unread"
              ? "border-[#172F28] bg-[#172F28] text-[#B6DC76]"
              : "border-[#DFDAC8] bg-white text-[#245443]"
          }`}
        >
          Unread ({sidebarCounts.unreadNotificationsCount})
        </button>
      </div>

      {loading && entries.length === 0 ? (
        <DashboardSkeleton />
      ) : visible.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={HeartHandshake}
            title="No Updates Yet"
            description="Open funding campaigns and PayPal confirmations will stream here."
          />
        </Card>
      ) : (
        <Card className="border-[#DFDAC8] bg-white divide-y divide-[#E3DFD0]">
          {visible.map((entry) => {
            const Icon =
              entry.kind === "payment"
                ? CreditCard
                : entry.kind === "campaign"
                ? HeartHandshake
                : entry.unread
                ? Bell
                : CheckCircle2;
            return (
              <div
                key={entry.id}
                className={`flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 py-3.5 px-2 ${
                  entry.unread ? "bg-[#EAF4D9]/45 rounded-xl my-1 px-3" : ""
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF4D9] text-[#245443]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-semibold text-[#172F28]">
                      {entry.title}
                    </div>
                    <p className="text-xs text-[#52635B]">{entry.detail}</p>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#68756D]">
                      <Activity className="h-3 w-3 text-[#49A078]" />
                      <span>{new Date(entry.time).toLocaleString()}</span>
                    </div>
                  </div>
                </div>
                <div className="shrink-0">
                  {entry.unread && entry.notifId ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void markNotificationRead(entry.notifId!)}
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      Mark Read
                    </Button>
                  ) : (
                    <StatusIndicator label={entry.kind} tone={entry.tone} />
                  )}
                </div>
              </div>
            );
          })}
        </Card>
      )}
    </BusinessPageTransition>
  );
}

