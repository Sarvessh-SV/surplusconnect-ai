"use client";

import React, { useMemo, useState } from "react";
import { FileText, History, PackageCheck, Search } from "lucide-react";
import type { AllocationRecord } from "@/lib/types";
import {
  Button,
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
import { useOrganizationWorkspace } from "@/components/organization/OrganizationWorkspaceContext";

export default function OrganizationDonationHistoryPage() {
  const {
    allocations,
    deliveries,
    loading,
    refreshing,
    errorMsg,
    refresh,
    openPassport,
  } = useOrganizationWorkspace();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const deliveryByAllocId = useMemo(() => {
    const map: Record<string, (typeof deliveries)[number]> = {};
    for (const d of deliveries) map[d.allocation_id] = d;
    return map;
  }, [deliveries]);

  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allocations
      .filter((a) => {
        if (
          q &&
          !a.inventory_title.toLowerCase().includes(q) &&
          !a.business_name.toLowerCase().includes(q)
        ) {
          return false;
        }
        if (statusFilter !== "all" && a.status !== statusFilter) return false;
        return true;
      })
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
  }, [allocations, searchQuery, statusFilter]);

  const columns: DataColumn<AllocationRecord>[] = [
    {
      key: "item",
      header: "Food Item",
      render: (a) => (
        <div>
          <div className="font-semibold text-forest">{a.inventory_title}</div>
          <div className="text-xs text-ink-muted capitalize">
            {a.category.replace("_", " ")}
          </div>
        </div>
      ),
    },
    {
      key: "donor",
      header: "Donor Business",
      render: (a) => (
        <div>
          <div className="font-medium text-forest">{a.business_name}</div>
          <div className="text-xs text-ink-muted">{a.distance_km} km</div>
        </div>
      ),
    },
    {
      key: "qty",
      header: "Quantity",
      render: (a) => (
        <span className="font-semibold text-forest">{a.allocated_kg} kg</span>
      ),
    },
    {
      key: "date",
      header: "Date",
      render: (a) => (
        <span className="text-xs text-ink-muted">
          {new Date(a.created_at).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "status",
      header: "Delivery Outcome",
      render: (a) => {
        const deliv = deliveryByAllocId[a.id];
        const statusText = deliv
          ? deliv.status.replace(/_/g, " ")
          : a.status.replace(/_/g, " ");
        return (
          <StatusIndicator
            label={statusText}
            tone={
              statusText === "delivered" || statusText === "confirmed"
                ? "success"
                : statusText === "declined" || statusText === "failed"
                ? "danger"
                : "info"
            }
          />
        );
      },
    },
    {
      key: "passport",
      header: "Record",
      align: "right",
      render: (a) => (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => openPassport(a.inventory_id)}
        >
          <FileText className="h-3.5 w-3.5" />
          Passport
        </Button>
      ),
    },
  ];

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Archive"
        title="Donation History"
        description="Search past surplus donations received, donor details, delivery outcomes, and Food Safety Passports."
        icon={History}
        imageSrc="/media/grocery-produce.jpg"
        imageAlt="Received community surplus archive"
        badgeText={`${allocations.length} historical record${
          allocations.length === 1 ? "" : "s"
        }`}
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
            placeholder="Search by item or donor business..."
            className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white pl-9 pr-3 text-xs text-[#172F28]"
          />
        </div>

        <select
          aria-label="Filter by outcome"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-10 rounded-xl border border-[#DFDAC8] bg-white px-3 text-xs font-medium text-[#172F28]"
        >
          <option value="all">All Outcomes</option>
          <option value="delivered">Delivered</option>
          <option value="confirmed">Confirmed</option>
          <option value="accepted">Accepted</option>
          <option value="proposed">Proposed</option>
          <option value="declined">Declined</option>
        </select>
      </div>

      {loading && allocations.length === 0 ? (
        <DashboardSkeleton />
      ) : (
        <Card className="border-[#DFDAC8] bg-white">
          <DataTable
            rows={rows}
            columns={columns}
            keyExtractor={(a) => a.id}
            caption="Organization donation and delivery history"
            emptyState={
              <EmptyState
                icon={PackageCheck}
                title="No Donation History Yet"
                description="Completed donations and historical matches will appear here."
              />
            }
          />
        </Card>
      )}
    </BusinessPageTransition>
  );
}

