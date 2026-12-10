"use client";

import React, { useMemo } from "react";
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
import type {
  AllocationRecord,
  DeliveryRecord,
  InventoryLot,
  NotificationRecord,
} from "@/lib/types";
import { Button, Card, EmptyState, StatusIndicator, type StatusTone } from "@/components/ui/primitives";

interface TimelineEntry {
  id: string;
  kind: "listing" | "match" | "delivery" | "notification" | "event";
  title: string;
  detail: string;
  timestamp: string;
  tone: StatusTone;
  unread?: boolean;
  notifId?: string;
}

export function BusinessActivityFeed({
  lots,
  allocations,
  deliveries,
  notifications,
  domainEvents,
  onMarkNotificationRead,
}: {
  lots: InventoryLot[];
  allocations: AllocationRecord[];
  deliveries: DeliveryRecord[];
  notifications: NotificationRecord[];
  domainEvents: Array<Record<string, unknown>>;
  onMarkNotificationRead?: (notifId: string) => void | Promise<void>;
}) {
  const entries = useMemo<TimelineEntry[]>(() => {
    const items: TimelineEntry[] = [];

    for (const n of notifications.slice(0, 10)) {
      const t = n.type || "";
      const tone: StatusTone =
        t.includes("failed") || t.includes("declined") || t.includes("expiry")
          ? "warning"
          : t.includes("approved") || t.includes("delivered") || t.includes("confirmed")
          ? "success"
          : "info";
      items.push({
        id: `notif-${n.id}`,
        kind: "notification",
        title: n.title,
        detail: n.message,
        timestamp: n.created_at,
        tone,
        unread: !n.read,
        notifId: n.id,
      });
    }

    for (const d of deliveries.slice(0, 8)) {
      const tone: StatusTone =
        d.status === "delivered"
          ? "success"
          : d.status === "failed" || d.status === "quarantined" || d.status === "cancelled"
          ? "danger"
          : d.status === "collected" || d.status === "in_transit"
          ? "info"
          : "warning";
      items.push({
        id: `deliv-${d.id}`,
        kind: "delivery",
        title: `Logistics: ${d.inventory_title} (${d.status.replace(/_/g, " ")})`,
        detail: `${d.allocated_kg} kg -> ${d.organization_name}${
          d.partner_name ? ` via ${d.partner_name}` : " (awaiting courier claim)"
        }`,
        timestamp: d.delivered_at || d.created_at,
        tone,
      });
    }

    for (const a of allocations.slice(0, 8)) {
      const tone: StatusTone =
        a.status === "delivered" || a.status === "accepted" || a.status === "confirmed"
          ? "success"
          : a.status === "declined" || a.status === "awaiting_safety_approval"
          ? "warning"
          : "info";
      items.push({
        id: `alloc-${a.id}`,
        kind: "match",
        title: `Match: ${a.organization_name} (${a.status.replace(/_/g, " ")})`,
        detail: `${a.allocated_kg} kg of ${a.inventory_title} • ${a.distance_km} km (Score ${a.match_score}/100)`,
        timestamp: a.created_at,
        tone,
      });
    }

    for (const evt of domainEvents.slice(0, 8)) {
      const ts = String(evt.created_at || "");
      if (!ts) continue;
      items.push({
        id: `evt-${String(evt.id)}`,
        kind: "event",
        title: String(evt.event_type || "ecosystem.event").replace(".", " • "),
        detail: String(evt.summary || ""),
        timestamp: ts,
        tone: String(evt.event_type || "").includes("quarantined") ? "danger" : "info",
      });
    }

    for (const lot of lots.slice(0, 5)) {
      items.push({
        id: `lot-${lot.id}`,
        kind: "listing",
        title: `Surplus Listed: ${lot.title}`,
        detail: `${lot.quantity_kg} kg • ${lot.storage_requirement.replace("_", " ")} • Status: ${lot.status.replace(/_/g, " ")}`,
        timestamp: lot.created_at,
        tone: lot.status === "expired" || lot.status === "quarantined" ? "danger" : "success",
      });
    }

    // Deduplicate & sort descending by timestamp
    const seen = new Set<string>();
    const unique: TimelineEntry[] = [];
    for (const item of items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      unique.push(item);
    }
    unique.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    return unique.slice(0, 14);
  }, [lots, allocations, deliveries, notifications, domainEvents]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <Card className="space-y-4 border-[#DFDAC8] bg-[#FAF8F2]/95 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3DFD0] pb-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#172F28] text-[#B6DC76]">
            <Activity className="h-4 w-4" />
          </span>
          <div>
            <h2 className="sc-section-title">Real-Time Business Activity &amp; Alerts</h2>
            <p className="text-xs text-[#68756D]">
              Live verification, recipient acceptance, pickup scheduling, delivery status &amp; expiry warnings.
            </p>
          </div>
        </div>
        {unreadCount > 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#344B3C] px-3 py-1 text-[11px] font-semibold text-[#A3D65C]">
            <Bell className="h-3 w-3" />
            {unreadCount} unread alert{unreadCount === 1 ? "" : "s"}
          </span>
        ) : null}
      </div>

      {entries.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No Activity Recorded Yet"
          description="Listing surplus inventory, matching organizations, and courier pickups will stream here live."
        />
      ) : (
        <div className="divide-y divide-[#DFE6DC] max-h-[360px] overflow-y-auto pr-1">
          {entries.map((entry) => {
            const Icon =
              entry.kind === "delivery"
                ? Truck
                : entry.kind === "match"
                ? HeartHandshake
                : entry.kind === "listing"
                ? Package
                : entry.tone === "warning" || entry.tone === "danger"
                ? AlertTriangle
                : CheckCircle2;

            return (
              <div
                key={entry.id}
                className={`flex items-start justify-between gap-3 py-3 text-xs ${
                  entry.unread ? "bg-[#EAF4D9]/35 -mx-2 px-2 rounded-xl" : ""
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      entry.tone === "success"
                        ? "bg-[#EAF4D9] text-[#344B3C]"
                        : entry.tone === "danger"
                        ? "bg-red-50 text-red-700"
                        : entry.tone === "warning"
                        ? "bg-amber-50 text-amber-700"
                        : "bg-[#F8FAF5] text-[#344B3C]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold text-[#202923] truncate">{entry.title}</div>
                    <p className="text-[11px] text-[#68756D] leading-snug">{entry.detail}</p>
                    <div className="text-[10px] text-[#68756D]">
                      {new Date(entry.timestamp).toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {entry.unread && entry.notifId && onMarkNotificationRead ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => void onMarkNotificationRead(entry.notifId as string)}
                      title="Mark alert as read"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                    </Button>
                  ) : (
                    <StatusIndicator
                      label={entry.kind}
                      tone={entry.tone}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

