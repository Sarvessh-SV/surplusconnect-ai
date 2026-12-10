"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Clock,
  HeartHandshake,
  Package,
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
import { useBusinessWorkspace } from "@/components/business/BusinessWorkspaceContext";

type TimelineFilter =
  | "all"
  | "unread"
  | "listing"
  | "match"
  | "delivery"
  | "safety";

interface TimelineEntry {
  id: string;
  kind: "listing" | "match" | "delivery" | "notification" | "event";
  categoryTag: "listing" | "match" | "delivery" | "safety";
  title: string;
  detail: string;
  timestamp: string;
  tone: StatusTone;
  unread?: boolean;
  notifId?: string;
}

export default function BusinessActivityPage() {
  const {
    lots,
    allocations,
    deliveries,
    notifications,
    domainEvents,
    loading,
    refreshing,
    errorMsg,
    sidebarCounts,
    refresh,
    markNotificationRead,
    markAllNotificationsRead,
  } = useBusinessWorkspace();

  const [filter, setFilter] = useState<TimelineFilter>("all");

  const entries = useMemo<TimelineEntry[]>(() => {
    const items: TimelineEntry[] = [];

    for (const n of notifications) {
      const t = (n.type || "").toLowerCase();
      const categoryTag: TimelineEntry["categoryTag"] = t.includes("delivery")
        ? "delivery"
        : t.includes("request") || t.includes("alloc") || t.includes("match")
        ? "match"
        : t.includes("expiry") || t.includes("safety") || t.includes("quarant")
        ? "safety"
        : "listing";

      const tone: StatusTone =
        t.includes("failed") || t.includes("declined") || t.includes("expiry")
          ? "warning"
          : t.includes("approved") ||
            t.includes("delivered") ||
            t.includes("confirmed")
          ? "success"
          : "info";

      items.push({
        id: `notif-${n.id}`,
        kind: "notification",
        categoryTag,
        title: n.title,
        detail: n.message,
        timestamp: n.created_at,
        tone,
        unread: !n.read,
        notifId: n.id,
      });
    }

    for (const d of deliveries) {
      const tone: StatusTone =
        d.status === "delivered"
          ? "success"
          : d.status === "failed" ||
            d.status === "quarantined" ||
            d.status === "cancelled"
          ? "danger"
          : d.status === "collected" || d.status === "in_transit"
          ? "info"
          : "warning";

      items.push({
        id: `deliv-${d.id}`,
        kind: "delivery",
        categoryTag: "delivery",
        title: `Delivery Update: ${d.inventory_title} (${d.status.replace(
          /_/g,
          " "
        )})`,
        detail: `${d.allocated_kg} kg to ${d.organization_name}${
          d.partner_name
            ? ` • Courier: ${d.partner_name}`
            : " • Waiting for courier"
        }`,
        timestamp: d.delivered_at || d.created_at,
        tone,
      });
    }

    for (const a of allocations) {
      const tone: StatusTone =
        a.status === "delivered" ||
        a.status === "accepted" ||
        a.status === "confirmed"
          ? "success"
          : a.status === "declined" || a.status === "awaiting_safety_approval"
          ? "warning"
          : "info";

      items.push({
        id: `alloc-${a.id}`,
        kind: "match",
        categoryTag: "match",
        title: `Match Update: ${a.organization_name} (${a.status.replace(
          /_/g,
          " "
        )})`,
        detail: `${a.allocated_kg} kg of ${a.inventory_title} • ${a.distance_km} km away`,
        timestamp: a.created_at,
        tone,
      });
    }

    for (const evt of domainEvents) {
      const ts = String(evt.created_at || "");
      if (!ts) continue;
      const evtType = String(evt.event_type || "update");
      const categoryTag: TimelineEntry["categoryTag"] = evtType.startsWith(
        "delivery"
      )
        ? "delivery"
        : evtType.startsWith("safety")
        ? "safety"
        : evtType.startsWith("request") || evtType.startsWith("allocation")
        ? "match"
        : "listing";

      items.push({
        id: `evt-${String(evt.id)}`,
        kind: "event",
        categoryTag,
        title: evtType.replace(/\./g, " • "),
        detail: String(evt.summary || ""),
        timestamp: ts,
        tone: evtType.includes("quarantined") ? "danger" : "info",
      });
    }

    for (const lot of lots) {
      const isSafetyIssue =
        lot.status === "expired" ||
        lot.status === "quarantined" ||
        lot.status === "blocked_unsafe";
      items.push({
        id: `lot-${lot.id}`,
        kind: "listing",
        categoryTag: isSafetyIssue ? "safety" : "listing",
        title: `Inventory Listed: ${lot.title}`,
        detail: `${lot.quantity_kg} kg • ${lot.storage_requirement.replace(
          "_",
          " "
        )} • Status: ${lot.status.replace(/_/g, " ")}`,
        timestamp: lot.created_at,
        tone: isSafetyIssue ? "danger" : "success",
      });
    }

    const seen = new Set<string>();
    const unique: TimelineEntry[] = [];
    for (const item of items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      unique.push(item);
    }
    unique.sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    return unique;
  }, [lots, allocations, deliveries, notifications, domainEvents]);

  const filteredEntries = useMemo(() => {
    if (filter === "all") return entries;
    if (filter === "unread") return entries.filter((e) => e.unread);
    return entries.filter((e) => e.categoryTag === filter);
  }, [entries, filter]);

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Live Updates"
        title="Activity & Notifications"
        description="A complete timeline of inventory additions, recipient matches, request approvals, pickup progress, and expiry warnings."
        icon={Bell}
        imageSrc="/media/community-meals.jpg"
        imageAlt="Community food redistribution timeline updates"
        badgeText={
          sidebarCounts.unreadNotificationsCount > 0
            ? `${sidebarCounts.unreadNotificationsCount} unread alert${
                sidebarCounts.unreadNotificationsCount === 1 ? "" : "s"
              }`
            : "All notifications read"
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

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "all", label: `All Updates (${entries.length})` },
            {
              id: "unread",
              label: `Unread (${sidebarCounts.unreadNotificationsCount})`,
            },
            { id: "listing", label: "Inventory" },
            { id: "match", label: "Matches & Requests" },
            { id: "delivery", label: "Deliveries" },
            { id: "safety", label: "Expiry & Safety" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`min-h-9 rounded-xl border px-3.5 text-xs font-semibold transition-all cursor-pointer ${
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
      ) : filteredEntries.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={Clock}
            title="No Updates to Show"
            description="When you add surplus inventory, receive recipient requests, or complete pickups, updates will stream here."
          />
        </Card>
      ) : (
        <Card className="border-[#DFDAC8] bg-white divide-y divide-[#E3DFD0]">
          {filteredEntries.map((entry) => {
            const Icon =
              entry.kind === "delivery"
                ? Truck
                : entry.kind === "match"
                ? HeartHandshake
                : entry.kind === "listing"
                ? Package
                : entry.tone === "warning" || entry.tone === "danger"
                ? AlertTriangle
                : entry.kind === "notification"
                ? Bell
                : CheckCircle2;

            return (
              <div
                key={entry.id}
                className={`flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 py-3.5 px-2 transition-colors ${
                  entry.unread ? "bg-[#EAF4D9]/45 rounded-xl my-1 px-3" : ""
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      entry.tone === "success"
                        ? "bg-[#EAF4D9] text-[#245443]"
                        : entry.tone === "danger"
                        ? "bg-red-50 text-red-700"
                        : entry.tone === "warning"
                        ? "bg-amber-50 text-amber-700"
                        : "bg-[#FAF8F2] text-[#245443]"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#172F28]">
                        {entry.title}
                      </span>
                      {entry.unread ? (
                        <span className="inline-flex h-2 w-2 rounded-full bg-[#245443]" />
                      ) : null}
                    </div>
                    <p className="text-xs text-[#52635B] leading-relaxed">
                      {entry.detail}
                    </p>
                    <div className="flex items-center gap-2 text-[11px] text-[#68756D]">
                      <Activity className="h-3 w-3 text-[#49A078]" />
                      <span>{new Date(entry.timestamp).toLocaleString()}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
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

