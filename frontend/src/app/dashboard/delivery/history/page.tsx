"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, History, Search } from "lucide-react";
import type { DeliveryRecord } from "@/lib/types";
import {
  Card,
  DashboardSkeleton,
  EmptyState,
  StatusIndicator,
} from "@/components/ui/primitives";
import { DataTable, type DataColumn } from "@/components/ui/DataTable";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useDeliveryWorkspace } from "@/components/delivery/DeliveryWorkspaceContext";

export default function DeliveryHistoryPage() {
  const { deliveries, loading, refreshing, errorMsg, refresh } =
    useDeliveryWorkspace();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return deliveries
      .filter((d) => {
        if (
          q &&
          !d.inventory_title.toLowerCase().includes(q) &&
          !d.business_name.toLowerCase().includes(q) &&
          !d.organization_name.toLowerCase().includes(q)
        ) {
          return false;
        }
        if (statusFilter === "completed" && d.status !== "delivered") return false;
        if (
          statusFilter === "failed" &&
          !["failed", "cancelled", "quarantined"].includes(d.status)
        ) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          new Date(b.delivered_at || b.created_at).getTime() -
          new Date(a.delivered_at || a.created_at).getTime()
      );
  }, [deliveries, searchQuery, statusFilter]);

  const columns: DataColumn<DeliveryRecord>[] = [
    {
      key: "item",
      header: "Route & Cargo",
      render: (d) => (
        <div>
          <div className="font-semibold text-forest">{d.inventory_title}</div>
          <div className="text-xs text-ink-muted">
            {d.business_name} → {d.organization_name}
          </div>
        </div>
      ),
    },
    {
      key: "qty",
      header: "Weight",
      render: (d) => (
        <span className="font-semibold text-forest">{d.allocated_kg} kg</span>
      ),
    },
    {
      key: "temp",
      header: "Recorded Temp",
      render: (d) => (
        <span className="text-xs text-ink-muted">
          {d.temperature_verified_c !== null &&
          d.temperature_verified_c !== undefined
            ? `${d.temperature_verified_c}°C`
            : "—"}
        </span>
      ),
    },
    {
      key: "signatory",
      header: "Recipient Sign-Off",
      render: (d) => (
        <span className="text-xs text-ink-muted">
          {d.recipient_confirmation_name || "Pending"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      render: (d) => (
        <StatusIndicator
          label={d.status.replace(/_/g, " ")}
          tone={
            d.status === "delivered"
              ? "success"
              : d.status === "failed" || d.status === "cancelled"
              ? "danger"
              : "info"
          }
        />
      ),
    },
  ];

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Completed & Archived"
        title="Delivery History"
        description="Review past deliveries, signed handover confirmations, and recorded transit temperatures."
        icon={History}
        imageSrc="/media/warehouse-shelves.jpg"
        imageAlt="Delivery handover logs and proof records"
        badgeText={`${deliveries.filter((d) => d.status === "delivered").length} completed`}
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#68756D]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search cargo, business, or charity..."
            className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white pl-9 pr-3 text-xs text-[#172F28]"
          />
        </div>

        <select
          aria-label="Filter history status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-10 rounded-xl border border-[#DFDAC8] bg-white px-3 text-xs font-medium text-[#172F28]"
        >
          <option value="all">All Records</option>
          <option value="completed">Delivered Only</option>
          <option value="failed">Failed / Cancelled</option>
        </select>
      </div>

      {loading && deliveries.length === 0 ? (
        <DashboardSkeleton />
      ) : (
        <Card className="border-[#DFDAC8] bg-white">
          <DataTable
            rows={rows}
            columns={columns}
            keyExtractor={(d) => d.id}
            caption="Delivery partner assignment history"
            emptyState={
              <EmptyState
                icon={CheckCircle2}
                title="No Delivery Records Yet"
                description="Completed pickups and recipient sign-offs will appear here."
              />
            }
          />
        </Card>
      )}
    </BusinessPageTransition>
  );
}

