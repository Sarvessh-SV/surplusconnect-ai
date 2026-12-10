"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  FileText,
  History,
  LayoutGrid,
  List,
  MapPin,
  Package,
  Plus,
  Search,
} from "lucide-react";
import { api } from "@/lib/api";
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
import { useBusinessWorkspace } from "@/components/business/BusinessWorkspaceContext";

export default function BusinessDonationHistoryPage() {
  const {
    lots,
    allocations,
    deliveries,
    loading,
    refreshing,
    errorMsg,
    refresh,
    openAddSurplus,
    openPassport,
  } = useBusinessWorkspace();

  const [viewMode, setViewMode] = useState<"timeline" | "table">("timeline");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"newest" | "quantity" | "distance">(
    "newest"
  );

  const lotById = useMemo(() => {
    const map: Record<string, (typeof lots)[number]> = {};
    for (const l of lots) map[l.id] = l;
    return map;
  }, [lots]);

  const deliveryByAllocId = useMemo(() => {
    const map: Record<string, (typeof deliveries)[number]> = {};
    for (const d of deliveries) map[d.allocation_id] = d;
    return map;
  }, [deliveries]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allocations.filter((a) => {
      if (
        q &&
        !a.inventory_title.toLowerCase().includes(q) &&
        !a.organization_name.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (statusFilter !== "all" && a.status !== statusFilter) {
        return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "quantity") return b.allocated_kg - a.allocated_kg;
      if (sortBy === "distance") return a.distance_km - b.distance_km;
      return (
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    });
    return list;
  }, [allocations, searchQuery, statusFilter, sortBy]);

  const totalDonatedKg = useMemo(
    () =>
      Math.round(
        allocations
          .filter((a) => a.status !== "declined")
          .reduce((sum, a) => sum + (a.allocated_kg || 0), 0) * 10
      ) / 10,
    [allocations]
  );

  const columns: DataColumn<AllocationRecord>[] = [
    {
      key: "item",
      header: "Surplus Food",
      render: (a) => {
        const lot = lotById[a.inventory_id];
        return (
          <div className="flex items-center gap-2.5">
            {lot?.image_urls && lot.image_urls.length > 0 ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={api.resolveImageUrl(lot.image_urls[0])}
                alt={a.inventory_title}
                className="h-9 w-9 shrink-0 rounded-lg border border-border-subtle object-cover"
              />
            ) : null}
            <div>
              <div className="font-semibold text-forest">{a.inventory_title}</div>
              <div className="text-xs text-ink-muted capitalize">
                {a.category.replace("_", " ")}
              </div>
            </div>
          </div>
        );
      },
    },
    {
      key: "org",
      header: "Recipient Organization",
      render: (a) => (
        <div>
          <div className="font-medium text-forest">{a.organization_name}</div>
          <div className="text-xs text-ink-muted">{a.distance_km} km away</div>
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
      key: "outcome",
      header: "Delivery Status",
      render: (a) => {
        const deliv = deliveryByAllocId[a.id];
        const statusLabel = deliv
          ? deliv.status.replace(/_/g, " ")
          : a.status.replace(/_/g, " ");
        const tone =
          statusLabel === "delivered" ||
          statusLabel === "accepted" ||
          statusLabel === "confirmed"
            ? "success"
            : statusLabel.includes("declined") || statusLabel.includes("failed")
            ? "danger"
            : "warning";
        return <StatusIndicator label={statusLabel} tone={tone} />;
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
        eyebrow="Complete Record"
        title="Donation History"
        description="Search and filter past surplus matches, recipient organizations, quantities donated, and final delivery outcomes."
        icon={History}
        imageSrc="/media/grocery-produce.jpg"
        imageAlt="Curated grocery and produce donations ready for delivery"
        badgeText={`${totalDonatedKg} kg matched across ${allocations.length} record${
          allocations.length === 1 ? "" : "s"
        }`}
        actions={
          <Button
            onClick={() => openAddSurplus()}
            className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]"
          >
            <Plus className="h-4 w-4" />
            Add Surplus
          </Button>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {/* Search, Filters & View Toggle */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#68756D]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search product or charity..."
              className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white pl-9 pr-3 text-xs text-[#172F28]"
            />
          </div>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-10 rounded-xl border border-[#DFDAC8] bg-white px-3 text-xs font-medium text-[#172F28]"
          >
            <option value="all">All Outcomes</option>
            <option value="delivered">Delivered</option>
            <option value="in_delivery">In Delivery</option>
            <option value="confirmed">Confirmed</option>
            <option value="accepted">Accepted</option>
            <option value="proposed">Proposed</option>
            <option value="declined">Declined</option>
          </select>

          <select
            aria-label="Sort donations"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="min-h-10 rounded-xl border border-[#DFDAC8] bg-white px-3 text-xs font-medium text-[#172F28]"
          >
            <option value="newest">Newest First</option>
            <option value="quantity">Highest Quantity</option>
            <option value="distance">Closest Recipient</option>
          </select>
        </div>

        <div className="inline-flex w-fit rounded-xl border border-[#DFDAC8] bg-white p-1">
          <button
            type="button"
            onClick={() => setViewMode("timeline")}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium flex items-center gap-1 cursor-pointer ${
              viewMode === "timeline"
                ? "bg-[#172F28] text-[#B6DC76]"
                : "text-[#52635B] hover:text-[#172F28]"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Cards
          </button>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium flex items-center gap-1 cursor-pointer ${
              viewMode === "table"
                ? "bg-[#172F28] text-[#B6DC76]"
                : "text-[#52635B] hover:text-[#172F28]"
            }`}
          >
            <List className="h-3.5 w-3.5" />
            Table
          </button>
        </div>
      </div>

      {loading && allocations.length === 0 ? (
        <DashboardSkeleton />
      ) : filtered.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={Package}
            title="No Donation Records Match"
            description="Add surplus inventory or adjust your search and filter selections to inspect historical matches."
            action={
              <Link href="/dashboard/business/inventory">
                <Button size="sm">Open My Inventory</Button>
              </Link>
            }
          />
        </Card>
      ) : viewMode === "table" ? (
        <DataTable
          rows={filtered}
          columns={columns}
          keyExtractor={(a) => a.id}
          caption="Business surplus donation and delivery history"
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((alloc) => {
            const lot = lotById[alloc.inventory_id];
            const deliv = deliveryByAllocId[alloc.id];
            const finalStatus = deliv ? deliv.status : alloc.status;
            const tone =
              finalStatus === "delivered" ||
              finalStatus === "accepted" ||
              finalStatus === "confirmed"
                ? "success"
                : finalStatus === "declined" || finalStatus === "failed"
                ? "danger"
                : "warning";

            return (
              <Card
                key={alloc.id}
                className="flex flex-col justify-between gap-3 border-[#DFDAC8] bg-white hover:border-[#49A078] transition-all"
              >
                <div className="flex items-start gap-3">
                  {lot?.image_urls && lot.image_urls.length > 0 ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={api.resolveImageUrl(lot.image_urls[0])}
                      alt={alloc.inventory_title}
                      className="h-14 w-14 shrink-0 rounded-xl border border-[#DFDAC8] object-cover"
                    />
                  ) : (
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#EAF4D9] text-[#245443]">
                      <Package className="h-5 w-5" />
                    </span>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#172F28] truncate">
                        {alloc.inventory_title}
                      </h3>
                      <StatusIndicator
                        label={finalStatus.replace(/_/g, " ")}
                        tone={tone}
                      />
                    </div>
                    <div className="text-xs text-[#245443] font-medium truncate">
                      {alloc.organization_name}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#52635B]">
                      <span className="font-semibold text-[#172F28]">
                        {alloc.allocated_kg} kg
                      </span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-[#49A078]" />
                        {alloc.distance_km} km
                      </span>
                      <span>•</span>
                      <span>{new Date(alloc.created_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[#E3DFD0] pt-2.5 text-xs">
                  <span className="text-[#52635B]">
                    Match Score:{" "}
                    <strong className="text-[#172F28]">
                      {alloc.match_score}/100
                    </strong>
                    {deliv?.partner_name
                      ? ` • Courier: ${deliv.partner_name}`
                      : ""}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => openPassport(alloc.inventory_id)}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Safety Passport
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </BusinessPageTransition>
  );
}

