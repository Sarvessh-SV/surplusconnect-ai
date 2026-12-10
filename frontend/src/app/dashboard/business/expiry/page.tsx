"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Boxes,
  Clock,
  FileText,
  Flame,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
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
import { useToast } from "@/components/ui/ToastProvider";
import { getExpirySummary } from "@/components/inventory/InventoryCard";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useBusinessWorkspace } from "@/components/business/BusinessWorkspaceContext";

type UrgencyTier = "critical" | "urgent" | "approaching" | "normal" | "expired";

function getUrgencyTier(lot: InventoryLot): {
  tier: UrgencyTier;
  hoursLeft: number;
  suggestion: string;
} {
  const hoursLeft =
    (new Date(lot.expires_at).getTime() - Date.now()) / 3600000;

  if (
    lot.status === "expired" ||
    lot.status === "blocked_unsafe" ||
    lot.status === "quarantined" ||
    hoursLeft <= 0
  ) {
    return {
      tier: "expired",
      hoursLeft,
      suggestion:
        "No longer eligible for normal donation. Review safety rules or remove expired stock.",
    };
  }
  if (hoursLeft <= 4) {
    return {
      tier: "critical",
      hoursLeft,
      suggestion:
        "Dispatch immediately within 4 hours or run wide-radius matching to prevent spoilage.",
    };
  }
  if (hoursLeft <= 12) {
    return {
      tier: "urgent",
      hoursLeft,
      suggestion:
        "Prioritize immediate pickup scheduling and confirm open recipient requests.",
    };
  }
  if (hoursLeft <= 24) {
    return {
      tier: "approaching",
      hoursLeft,
      suggestion:
        "Keep storage conditions steady and confirm recipient collection today.",
    };
  }
  return {
    tier: "normal",
    hoursLeft,
    suggestion:
      "Healthy remaining shelf life. Eligible for standard matching and split allocation.",
  };
}

export default function BusinessExpiryAlertsPage() {
  const { notify } = useToast();
  const {
    lots,
    loading,
    refreshing,
    errorMsg,
    refresh,
    openAddSurplus,
    openPassport,
  } = useBusinessWorkspace();

  const [tierFilter, setTierFilter] = useState<"all" | UrgencyTier>("all");
  const [matchingId, setMatchingId] = useState<string | null>(null);

  const categorized = useMemo(() => {
    const active = lots.filter(
      (l) => !["completed", "cancelled"].includes(l.status)
    );
    const enriched = active
      .map((lot) => ({ lot, ...getUrgencyTier(lot) }))
      .sort((a, b) => a.hoursLeft - b.hoursLeft);

    const counts: Record<UrgencyTier, number> = {
      critical: 0,
      urgent: 0,
      approaching: 0,
      normal: 0,
      expired: 0,
    };
    for (const item of enriched) {
      counts[item.tier] += 1;
    }
    return { enriched, counts };
  }, [lots]);

  const visibleItems = useMemo(() => {
    if (tierFilter === "all") return categorized.enriched;
    return categorized.enriched.filter((i) => i.tier === tierFilter);
  }, [categorized.enriched, tierFilter]);

  const handleDispatchMatch = async (lot: InventoryLot) => {
    setMatchingId(lot.id);
    try {
      await api.runMatching(lot.id, {
        primary_radius_km: 15,
        allow_split_allocation: true,
        activate_fallback_if_needed: true,
        max_fallback_radius_km: 75,
      });
      notify({
        tone: "success",
        title: "Urgent match triggered",
        message: `Expanded nearby recipient search for ${lot.title}.`,
      });
      await refresh({ silent: true });
    } catch (err) {
      notify({
        tone: "error",
        title: "Matching unavailable",
        message:
          err instanceof ApiError
            ? err.message
            : "Check food safety eligibility first.",
      });
    } finally {
      setMatchingId(null);
    }
  };

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Shelf-Life Monitor"
        title="Expiry Alerts"
        description="Track every food batch by remaining safe-use time so urgent surplus reaches organizations before spoilage."
        icon={Clock}
        imageSrc="/media/produce-market.jpg"
        imageAlt="Fresh produce crates inspected for shelf-life priority"
        badgeText={`${
          categorized.counts.critical +
          categorized.counts.urgent +
          categorized.counts.approaching
        } needing attention within 24h`}
        actions={
          <>
            <Link href="/dashboard/business/inventory">
              <Button
                variant="outline"
                className="border-white/25 bg-white/10 text-white hover:bg-white/20"
              >
                <Boxes className="h-4 w-4 text-[#B6DC76]" />
                All Inventory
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

      {/* Urgency Tier Summary Cards / Filter Buttons */}
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
        {(
          [
            {
              key: "critical" as const,
              label: "Critical (<= 4h)",
              count: categorized.counts.critical,
              style: "border-red-300 bg-red-50/75 text-red-900",
              icon: Flame,
            },
            {
              key: "urgent" as const,
              label: "Urgent (4–12h)",
              count: categorized.counts.urgent,
              style: "border-amber-300 bg-amber-50/80 text-amber-900",
              icon: AlertTriangle,
            },
            {
              key: "approaching" as const,
              label: "Approaching (12–24h)",
              count: categorized.counts.approaching,
              style: "border-yellow-300 bg-yellow-50/75 text-yellow-900",
              icon: Clock,
            },
            {
              key: "normal" as const,
              label: "Normal (> 24h)",
              count: categorized.counts.normal,
              style: "border-[#CFE0D5] bg-white text-[#172F28]",
              icon: ShieldCheck,
            },
            {
              key: "expired" as const,
              label: "Expired / Flagged",
              count: categorized.counts.expired,
              style: "border-stone-300 bg-stone-100/80 text-stone-800",
              icon: AlertTriangle,
            },
          ]
        ).map((bucket) => {
          const Icon = bucket.icon;
          const selected = tierFilter === bucket.key;
          return (
            <button
              key={bucket.key}
              type="button"
              onClick={() =>
                setTierFilter(selected ? "all" : bucket.key)
              }
              className={`rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                bucket.style
              } ${
                selected
                  ? "ring-2 ring-[#172F28] shadow-sm"
                  : "hover:shadow-xs"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider opacity-85">
                  {bucket.label}
                </span>
                <Icon className="h-4 w-4 opacity-80" />
              </div>
              <div className="mt-2 text-2xl font-bold">{bucket.count}</div>
            </button>
          );
        })}
      </div>

      {tierFilter !== "all" ? (
        <div className="flex items-center justify-between rounded-xl border border-[#DFDAC8] bg-[#FAF8F2] px-4 py-2 text-xs">
          <span>
            Showing{" "}
            <strong className="capitalize text-[#172F28]">{tierFilter}</strong>{" "}
            shelf-life items ({visibleItems.length})
          </span>
          <button
            type="button"
            onClick={() => setTierFilter("all")}
            className="font-semibold text-[#245443] hover:underline cursor-pointer"
          >
            Show all items
          </button>
        </div>
      ) : null}

      {loading && lots.length === 0 ? (
        <DashboardSkeleton />
      ) : visibleItems.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={ShieldCheck}
            title="All Clear on Shelf Life"
            description="No food batches currently fall under this urgency filter."
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleItems.map(({ lot, tier, suggestion }) => {
            const exp = getExpirySummary(lot.expires_at);
            const isCriticalOrUrgent = tier === "critical" || tier === "urgent";
            const remaining = lot.remaining_kg ?? lot.quantity_kg;

            return (
              <Card
                key={lot.id}
                className={`flex flex-col justify-between gap-4 transition-all ${
                  tier === "critical"
                    ? "border-red-300 bg-gradient-to-br from-red-50/75 to-white sc-urgency-pulse"
                    : tier === "urgent"
                    ? "border-amber-300 bg-gradient-to-br from-amber-50/75 to-white sc-urgency-pulse"
                    : "border-[#DFDAC8] bg-white"
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    {lot.image_urls && lot.image_urls.length > 0 ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={api.resolveImageUrl(lot.image_urls[0])}
                        alt={lot.title}
                        className="h-16 w-16 shrink-0 rounded-xl border border-[#DFDAC8] object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-[#EAF4D9] text-[#245443]">
                        <Clock className="h-6 w-6" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="text-base font-semibold text-[#172F28] truncate">
                          {lot.title}
                        </h3>
                        <StatusIndicator label={exp.label} tone={exp.tone} />
                      </div>
                      <div className="mt-1 text-xs text-[#52635B] capitalize">
                        {remaining} kg left (of {lot.quantity_kg} kg) •{" "}
                        {lot.category.replace("_", " ")} •{" "}
                        {lot.storage_requirement.replace("_", " ")}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#68756D]">
                        Expires: {new Date(lot.expires_at).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                      isCriticalOrUrgent
                        ? "border-amber-200 bg-white/90 text-[#172F28]"
                        : "border-[#E3DFD0] bg-[#FAF8F2] text-[#52635B]"
                    }`}
                  >
                    <strong className="text-[#245443]">Suggested Action: </strong>
                    {suggestion}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3DFD0] pt-3">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => openPassport(lot.id)}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Safety Passport
                  </Button>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openAddSurplus(lot)}
                    >
                      Edit Lot
                    </Button>
                    {tier !== "expired" && remaining > 0.1 ? (
                      <Button
                        size="sm"
                        disabled={matchingId === lot.id}
                        onClick={() => void handleDispatchMatch(lot)}
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            matchingId === lot.id ? "animate-spin" : ""
                          }`}
                        />
                        {matchingId === lot.id
                          ? "Matching..."
                          : "Find Recipients Now"}
                      </Button>
                    ) : (
                      <Link href="/dashboard/business/assistant">
                        <Button size="sm" variant="secondary">
                          <Sparkles className="h-3.5 w-3.5" />
                          Ask AI
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </BusinessPageTransition>
  );
}

