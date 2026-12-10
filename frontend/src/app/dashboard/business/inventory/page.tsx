"use client";

import React, { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  Boxes,
  Edit3,
  Eye,
  FileText,
  LayoutGrid,
  List,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { InventoryLot } from "@/lib/types";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  StatusIndicator,
} from "@/components/ui/primitives";
import { SearchFilterBar } from "@/components/ui/SearchFilterBar";
import { DataTable, type DataColumn } from "@/components/ui/DataTable";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { useToast } from "@/components/ui/ToastProvider";
import {
  InventoryCard,
  getExpirySummary,
  getLotStatusTone,
} from "@/components/inventory/InventoryCard";
import { FallbackMatcherCard } from "@/components/agent/FallbackMatcherCard";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useBusinessWorkspace } from "@/components/business/BusinessWorkspaceContext";

export default function BusinessInventoryPage() {
  const { notify } = useToast();
  const {
    lots,
    allocations,
    deliveries,
    runs,
    loading,
    refreshing,
    errorMsg,
    refresh,
    openAddSurplus,
    openPassport,
  } = useBusinessWorkspace();

  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");

  const [deletingLot, setDeletingLot] = useState<InventoryLot | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [inspectLot, setInspectLot] = useState<InventoryLot | null>(null);
  const [matchingBusy, setMatchingBusy] = useState(false);

  const resolveLifecycleCategory = useCallback(
    (lot: InventoryLot): string => {
      const lotDelivs = deliveries.filter((d) => d.inventory_id === lot.id);
      if (lot.status === "expired") return "expired";
      if (
        lot.status === "blocked_unsafe" ||
        lot.status === "quarantined" ||
        lot.status === "cancelled"
      ) {
        return "cancelled";
      }
      if (
        lot.status === "completed" ||
        lotDelivs.some((d) => d.status === "delivered")
      ) {
        return "delivered";
      }
      if (
        lotDelivs.some(
          (d) => d.status === "collected" || d.status === "in_transit"
        )
      ) {
        return "in_transit";
      }
      if (
        lotDelivs.some(
          (d) =>
            d.status === "pickup_scheduled" || d.status === "ready_for_dispatch"
        )
      ) {
        return "pickup_scheduled";
      }
      if (lot.status === "awaiting_approval") return "pending_verification";
      if (lot.status === "matched" || lot.status === "partially_allocated") {
        return "matched";
      }
      if (lot.status === "listed" || lot.status === "analyzed") {
        return "available";
      }
      return lot.status;
    },
    [deliveries]
  );

  const filteredLots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = lots.filter((l) => {
      if (
        q &&
        !l.title.toLowerCase().includes(q) &&
        !l.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (categoryFilter !== "all" && l.category !== categoryFilter) {
        return false;
      }
      if (statusFilter !== "all") {
        const lifecycle = resolveLifecycleCategory(l);
        if (lifecycle !== statusFilter && l.status !== statusFilter) {
          return false;
        }
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "expiry") {
        return (
          new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime()
        );
      }
      if (sortBy === "quantity") {
        return b.quantity_kg - a.quantity_kg;
      }
      return (
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    });
    return list;
  }, [
    lots,
    searchQuery,
    categoryFilter,
    statusFilter,
    sortBy,
    resolveLifecycleCategory,
  ]);

  const handleConfirmDelete = async () => {
    if (!deletingLot) return;
    setDeleteBusy(true);
    try {
      await api.deleteInventory(deletingLot.id);
      notify({
        tone: "success",
        title: "Inventory removed",
        message: `${deletingLot.title} was removed.`,
      });
      setDeletingLot(null);
      await refresh({ silent: true });
    } catch (err) {
      notify({
        tone: "error",
        title: "Could not delete item",
        message:
          err instanceof ApiError
            ? err.message
            : "Item may already have an active pickup.",
      });
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleRerunMatch = async (lot: InventoryLot) => {
    setMatchingBusy(true);
    try {
      await api.runMatching(lot.id, {
        primary_radius_km: 10,
        allow_split_allocation: true,
        activate_fallback_if_needed: true,
        max_fallback_radius_km: 75,
      });
      notify({
        tone: "success",
        title: "Matches updated",
        message: `Refreshed recipient matches for ${lot.title}.`,
      });
      await refresh({ silent: true });
    } catch (err) {
      notify({
        tone: "error",
        title: "Matching could not run",
        message:
          err instanceof ApiError ? err.message : "Unable to update matches.",
      });
    } finally {
      setMatchingBusy(false);
    }
  };

  const inspectAllocations = useMemo(
    () =>
      inspectLot
        ? allocations.filter((a) => a.inventory_id === inspectLot.id)
        : [],
    [inspectLot, allocations]
  );
  const inspectRun = useMemo(
    () =>
      inspectLot ? runs.find((r) => r.inventory_id === inspectLot.id) || null : null,
    [inspectLot, runs]
  );

  const tableColumns: DataColumn<InventoryLot>[] = [
    {
      key: "name",
      header: "Product",
      render: (l) => (
        <div className="flex items-center gap-2.5">
          {l.image_urls && l.image_urls.length > 0 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={api.resolveImageUrl(l.image_urls[0])}
              alt={l.title}
              className="h-9 w-9 shrink-0 rounded-lg border border-border-subtle object-cover"
            />
          ) : null}
          <div>
            <div className="font-semibold text-forest">{l.title}</div>
            <div className="text-xs text-ink-muted capitalize">
              {l.category.replace("_", " ")} •{" "}
              {l.storage_requirement.replace("_", " ")}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: "qty",
      header: "Quantity",
      render: (l) => (
        <span className="font-semibold text-forest">
          {l.remaining_kg !== undefined && l.remaining_kg < l.quantity_kg
            ? `${l.remaining_kg} / ${l.quantity_kg} kg`
            : `${l.quantity_kg} kg`}
        </span>
      ),
    },
    {
      key: "expiry",
      header: "Expiry Status",
      render: (l) => {
        const exp = getExpirySummary(l.expires_at);
        return <StatusIndicator label={exp.label} tone={exp.tone} />;
      },
    },
    {
      key: "status",
      header: "Match Status",
      render: (l) => (
        <StatusIndicator
          label={l.status.replace(/_/g, " ")}
          tone={getLotStatusTone(l.status)}
        />
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (l) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <Button size="sm" variant="outline" onClick={() => setInspectLot(l)}>
            <Eye className="h-3.5 w-3.5" />
            Details
          </Button>
          <button
            type="button"
            aria-label={`Edit ${l.title}`}
            onClick={() => openAddSurplus(l)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle text-forest hover:bg-mint-soft cursor-pointer"
          >
            <Edit3 className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label={`Delete ${l.title}`}
            onClick={() => setDeletingLot(l)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle text-danger hover:bg-danger-bg cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Surplus Catalog"
        title="My Inventory"
        description="Add fresh surplus items with photos or live camera capture, monitor storage and shelf life, and check recipient matches."
        icon={Boxes}
        imageSrc="/media/fresh-vegetables.jpg"
        imageAlt="Fresh surplus produce prepared for redistribution"
        badgeText={`${lots.length} total batch${lots.length === 1 ? "" : "es"}`}
        actions={
          <>
            <Link href="/dashboard/business/recipients">
              <Button
                variant="outline"
                className="border-white/25 bg-white/10 text-white hover:bg-white/20"
              >
                <MapPin className="h-4 w-4 text-[#B6DC76]" />
                Find Recipients
              </Button>
            </Link>
            <Button
              onClick={() => openAddSurplus()}
              className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]"
            >
              <Plus className="h-4 w-4" />
              Add Surplus
            </Button>
          </>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      <SearchFilterBar
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search items by name or food category..."
        filters={[
          {
            id: "category-filter",
            label: "Category",
            value: categoryFilter,
            onChange: setCategoryFilter,
            options: [
              { label: "All Categories", value: "all" },
              { label: "Bakery", value: "bakery" },
              { label: "Produce", value: "produce" },
              { label: "Prepared Meals", value: "prepared_meals" },
              { label: "Dairy", value: "dairy" },
              { label: "Groceries", value: "groceries" },
              { label: "Frozen Goods", value: "frozen_goods" },
              { label: "Beverages", value: "beverages" },
            ],
          },
          {
            id: "status-filter",
            label: "Status",
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { label: "All Statuses", value: "all" },
              { label: "Available", value: "available" },
              { label: "Pending Review", value: "pending_verification" },
              { label: "Matched", value: "matched" },
              { label: "Pickup Scheduled", value: "pickup_scheduled" },
              { label: "In Transit", value: "in_transit" },
              { label: "Delivered", value: "delivered" },
              { label: "Expired", value: "expired" },
              { label: "Cancelled / Blocked", value: "cancelled" },
            ],
          },
        ]}
        sortOptions={[
          { label: "Newest First", value: "newest" },
          { label: "Expiring Soonest", value: "expiry" },
          { label: "Highest Quantity", value: "quantity" },
        ]}
        sortValue={sortBy}
        onSortChange={setSortBy}
        actions={
          <div className="inline-flex rounded-xl border border-border-subtle bg-white p-1">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              aria-label="Card view"
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium flex items-center gap-1 cursor-pointer ${
                viewMode === "cards"
                  ? "bg-[#172F28] text-[#B6DC76]"
                  : "text-ink-muted hover:text-forest"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              aria-label="Table view"
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium flex items-center gap-1 cursor-pointer ${
                viewMode === "table"
                  ? "bg-[#172F28] text-[#B6DC76]"
                  : "text-ink-muted hover:text-forest"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Table
            </button>
          </div>
        }
      />

      {loading && lots.length === 0 ? (
        <DashboardSkeleton />
      ) : filteredLots.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={Boxes}
            title="No Inventory Items Match"
            description="Add a new surplus food listing or clear your search and filter settings."
            action={
              <Button onClick={() => openAddSurplus()}>
                <Plus className="h-4 w-4" />
                Add Surplus
              </Button>
            }
          />
        </Card>
      ) : viewMode === "cards" ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredLots.map((lot) => (
            <InventoryCard
              key={lot.id}
              lot={lot}
              onEdit={(l) => openAddSurplus(l)}
              onDelete={(l) => setDeletingLot(l)}
              onSelect={(l) => setInspectLot(l)}
            />
          ))}
        </div>
      ) : (
        <DataTable
          rows={filteredLots}
          columns={tableColumns}
          keyExtractor={(l) => l.id}
          caption="Business surplus inventory batches"
        />
      )}

      <ConfirmDialog
        open={Boolean(deletingLot)}
        onClose={() => setDeletingLot(null)}
        onConfirm={handleConfirmDelete}
        busy={deleteBusy}
        title="Remove Inventory Listing?"
        description={`This will delete "${deletingLot?.title || ""}" (${deletingLot?.quantity_kg || 0} kg). Active items already in transit cannot be deleted.`}
        confirmLabel="Remove Item"
      />

      <ModalDialog
        open={Boolean(inspectLot)}
        onClose={() => setInspectLot(null)}
        title={inspectLot?.title || "Item & Match Details"}
        subtitle={
          inspectLot
            ? `${inspectLot.quantity_kg} kg • ${inspectLot.category.replace("_", " ")}`
            : undefined
        }
      >
        {inspectLot ? (
          <div className="space-y-4">
            {inspectLot.image_urls && inspectLot.image_urls.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {inspectLot.image_urls.map((imgUrl, idx) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={`${imgUrl}-${idx}`}
                    src={api.resolveImageUrl(imgUrl)}
                    alt={`${inspectLot.title} photo ${idx + 1}`}
                    className="h-28 w-full rounded-xl border border-border-subtle object-cover"
                  />
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-canvas p-3 text-xs">
              <span>
                Status:{" "}
                <strong className="text-forest capitalize">
                  {inspectLot.status.replace(/_/g, " ")}
                </strong>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => openPassport(inspectLot.id)}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Food Safety Passport
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={matchingBusy}
                  onClick={() => void handleRerunMatch(inspectLot)}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${matchingBusy ? "animate-spin" : ""}`}
                  />
                  {matchingBusy ? "Matching..." : "Find Recipients Again"}
                </Button>
              </div>
            </div>

            <FallbackMatcherCard
              lot={inspectLot}
              allocations={inspectAllocations}
              run={inspectRun}
            />
          </div>
        ) : null}
      </ModalDialog>
    </BusinessPageTransition>
  );
}
