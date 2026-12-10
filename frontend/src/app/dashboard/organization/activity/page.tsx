"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  Bell,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  Inbox,
  Truck,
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
import { useOrganizationWorkspace } from "@/components/organization/OrganizationWorkspaceContext";

export default function OrganizationActivityPage() {
  const {
    notifications,
    allocations,
    deliveries,
    loading,
    refreshing,
    errorMsg,
    sidebarCounts,
    refresh,
    markNotificationRead,
    markAllNotificationsRead,
  } = useOrganizationWorkspace();

  const [filter, setFilter] = useState<"all" | "unread" | "requests" | "deliveries">("all");

  const entries = useMemo(() => {
    const list: Array<{
      id: string;
      tag: "requests" | "deliveries";
      title: string;
      detail: string;
      time: string;
      tone: StatusTone;
      unread?: boolean;
      notifId?: string;
    }> = [];

    for (const n of notifications) {
      const isDelivery = (n.type || "").toLowerCase().includes("delivery");
      list.push({
        id: `n-${n.id}`,
        tag: isDelivery ? "deliveries" : "requests",
        title: n.title,
        detail: n.message,
        time: n.created_at,
        tone: n.type?.includes("approved") || n.type?.includes("delivered") ? "success" : "info",
        unread: !n.read,
        notifId: n.id,
      });
    }

    for (const d of deliveries) {
      list.push({
        id: `d-${d.id}`,
        tag: "deliveries",
        title: `Pickup & Delivery: ${d.inventory_title} (${d.status.replace(/_/g, " ")})`,
        detail: `${d.allocated_kg} kg from ${d.business_name}${d.partner_name ? ` via ${d.partner_name}` : ""}`,
        time: d.delivered_at || d.created_at,
        tone: d.status === "delivered" ? "success" : "info",
      });
    }

    for (const a of allocations) {
      list.push({
        id: `a-${a.id}`,
        tag: "requests",
        title: `Donation Offer: ${a.inventory_title} (${a.status.replace(/_/g, " ")})`,
        detail: `${a.allocated_kg} kg from ${a.business_name} • ${a.distance_km} km away`,
        time: a.created_at,
        tone: a.status === "proposed" ? "warning" : "success",
      });
    }

    list.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
    return list;
  }, [notifications, deliveries, allocations]);

  const visible = useMemo(() => {
    if (filter === "all") return entries;
    if (filter === "unread") return entries.filter((e) => e.unread);
    return entries.filter((e) => e.tag === filter);
  }, [entries, filter]);

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Live Updates"
        title="Activity & Notifications"
        description="Track new surplus offers, business request approvals, collection reminders, and delivery updates."
        icon={Bell}
        imageSrc="/media/community-meals.jpg"
        imageAlt="Organization updates and receiving timeline"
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

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "all", label: `All (${entries.length})` },
            { id: "unread", label: `Unread (${sidebarCounts.unreadNotificationsCount})` },
            { id: "requests", label: "Requests & Offers" },
            { id: "deliveries", label: "Collections & Deliveries" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`min-h-9 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
              filter === tab.id
                ? "border-[#172F28] bg-[#172F28] text-[#B6DC76]"
                : "border-[#DFDAC8] bg-white text-[#245443] hover:border-[#49A078]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading && entries.length === 0 ? (
        <DashboardSkeleton />
      ) : visible.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={CalendarClock}
            title="No Updates Yet"
            description="Surplus offers, request decisions, and courier pickups will appear here in real time."
          />
        </Card>
      ) : (
        <Card className="border-[#DFDAC8] bg-white divide-y divide-[#E3DFD0]">
          {visible.map((entry) => {
            const Icon =
              entry.tag === "deliveries"
                ? Truck
                : entry.unread
                ? Bell
                : entry.tone === "success"
                ? CheckCircle2
                : Inbox;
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
                    <StatusIndicator label={entry.tag} tone={entry.tone} />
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

