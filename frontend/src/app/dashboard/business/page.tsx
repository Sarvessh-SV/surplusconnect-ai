"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  Bell,
  Boxes,
  Clock,
  HeartHandshake,
  MapPin,
  Package,
  Plus,
  Sparkles,
  Truck,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  StatusIndicator,
} from "@/components/ui/primitives";
import { BusinessControlHeaderAndMetrics } from "@/components/business/BusinessControlHeaderAndMetrics";
import {
  BusinessErrorBanner,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useBusinessWorkspace } from "@/components/business/BusinessWorkspaceContext";

export default function BusinessOverviewPage() {
  const { user } = useAuth();
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const {
    lots,
    allocations,
    deliveries,
    notifications,
    loading,
    refreshing,
    errorMsg,
    metrics,
    sidebarCounts,
    refresh,
    openAddSurplus,
  } = useBusinessWorkspace();

  const recentSummary = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      detail: string;
      time: string;
      href: string;
      tone: "success" | "warning" | "info" | "danger";
      kind: "notification" | "delivery" | "listing";
    }> = [];

    for (const n of notifications.slice(0, 3)) {
      items.push({
        id: `n-${n.id}`,
        title: n.title,
        detail: n.message,
        time: n.created_at,
        href: "/dashboard/business/activity",
        tone:
          n.type?.includes("expiry") || n.type?.includes("failed")
            ? "warning"
            : n.type?.includes("delivered") || n.type?.includes("approved")
            ? "success"
            : "info",
        kind: "notification",
      });
    }

    for (const d of deliveries.slice(0, 2)) {
      items.push({
        id: `d-${d.id}`,
        title: `${d.inventory_title} — ${d.status.replace(/_/g, " ")}`,
        detail: `${d.allocated_kg} kg to ${d.organization_name}`,
        time: d.delivered_at || d.created_at,
        href: "/dashboard/business/deliveries",
        tone: d.status === "delivered" ? "success" : "info",
        kind: "delivery",
      });
    }

    for (const l of lots.slice(0, 2)) {
      items.push({
        id: `l-${l.id}`,
        title: `Surplus Added: ${l.title}`,
        detail: `${l.remaining_kg ?? l.quantity_kg} kg remaining • ${l.category.replace(
          "_",
          " "
        )}`,
        time: l.created_at,
        href: "/dashboard/business/inventory",
        tone: "success",
        kind: "listing",
      });
    }

    items.sort(
      (a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()
    );
    return items.slice(0, 4);
  }, [notifications, deliveries, lots]);

  const quickActions = [
    {
      title: "Add Surplus Food",
      subtitle: "Upload food photos & match charities automatically",
      image: "/media/fresh-vegetables.jpg",
      icon: Plus,
      badge: `${metrics.activeDonationsCount} active`,
      onClick: () => openAddSurplus(),
    },
    {
      title: "Find Recipients",
      subtitle: "Search Indian PIN codes & view nearby verified kitchens",
      image: "/media/community-meals.jpg",
      icon: MapPin,
      badge: "Map search",
      href: "/dashboard/business/recipients",
    },
    {
      title: "Recipient Requests",
      subtitle: "Review and approve incoming food requests",
      image: "/media/volunteers-packing.jpg",
      icon: HeartHandshake,
      badge:
        sidebarCounts.pendingRequestsCount > 0
          ? `${sidebarCounts.pendingRequestsCount} awaiting decision`
          : "All caught up",
      highlight: sidebarCounts.pendingRequestsCount > 0,
      href: "/dashboard/business/requests",
    },
    {
      title: "AI Assistant",
      subtitle: "Ask questions, plan surplus & explain match results",
      image: "/media/prepared-meals.jpg",
      icon: Sparkles,
      badge: "Smart help",
      href: "/dashboard/business/assistant",
    },
  ];

  return (
    <BusinessPageTransition>
      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {loading && lots.length === 0 ? (
        <DashboardSkeleton />
      ) : (
        <>
          {/* Welcome Header + 6 Animated Metric Counters */}
          <BusinessControlHeaderAndMetrics
            metrics={metrics}
            organizationName={user?.organization_name || "Business Partner"}
            location={user?.location}
            lots={lots}
            allocations={allocations}
            onQuickAddSurplus={() => openAddSurplus()}
            onSwitchToIntelligence={() =>
              router.push("/dashboard/business/assistant")
            }
          />

          {/* Compact Attention Banner (Only shown when real items need attention) */}
          {sidebarCounts.urgentExpiryCount > 0 ||
          sidebarCounts.pendingRequestsCount > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/80 bg-gradient-to-r from-amber-50 to-[#FAF8F2] px-4 py-3 text-xs text-[#172F28] shadow-2xs">
              <div className="flex flex-wrap items-center gap-4">
                {sidebarCounts.urgentExpiryCount > 0 ? (
                  <Link
                    href="/dashboard/business/expiry"
                    className="inline-flex items-center gap-2 font-semibold text-amber-900 hover:underline"
                  >
                    <Clock className="h-4 w-4 text-amber-700 motion-safe:animate-pulse" />
                    <span>
                      {sidebarCounts.urgentExpiryCount} batch
                      {sidebarCounts.urgentExpiryCount === 1 ? "" : "es"} expiring
                      within 24 hours
                    </span>
                  </Link>
                ) : null}
                {sidebarCounts.pendingRequestsCount > 0 ? (
                  <Link
                    href="/dashboard/business/requests"
                    className="inline-flex items-center gap-2 font-semibold text-[#245443] hover:underline"
                  >
                    <HeartHandshake className="h-4 w-4 text-[#49A078]" />
                    <span>
                      {sidebarCounts.pendingRequestsCount} recipient request
                      {sidebarCounts.pendingRequestsCount === 1 ? "" : "s"}{" "}
                      waiting for your review
                    </span>
                  </Link>
                ) : null}
              </div>
              <Link
                href={
                  sidebarCounts.pendingRequestsCount > 0
                    ? "/dashboard/business/requests"
                    : "/dashboard/business/expiry"
                }
                className="inline-flex items-center gap-1 font-semibold text-[#172F28] hover:text-[#245443]"
              >
                Review now
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : null}

          {/* Quick Actions Grid */}
          <section aria-label="Quick Actions" className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="sc-section-title">Quick Actions</h2>
                <p className="text-xs text-[#52635B]">
                  Jump straight into listing food, locating organizations, or reviewing requests.
                </p>
              </div>
              <Link
                href="/dashboard/business/inventory"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#245443] hover:text-[#172F28]"
              >
                <Boxes className="h-3.5 w-3.5" />
                View My Inventory
              </Link>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {quickActions.map((act) => {
                const Icon = act.icon;
                const inner = (
                  <motion.div
                    whileHover={prefersReduced ? undefined : { y: -3 }}
                    className={`group relative overflow-hidden rounded-2xl border bg-white p-4 text-left shadow-2xs transition-all hover:shadow-md h-full flex flex-col justify-between ${
                      act.highlight
                        ? "border-[#49A078] ring-1 ring-[#B6DC76]/50"
                        : "border-[#DFDAC8] hover:border-[#49A078]"
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="relative h-24 w-full overflow-hidden rounded-xl bg-[#EAF4D9]/40">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={act.image}
                          alt={act.title}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#172F28]/65 via-transparent to-transparent" />
                        <span className="absolute top-2 right-2 rounded-full bg-[#172F28]/85 px-2.5 py-0.5 text-[10px] font-semibold text-[#B6DC76] backdrop-blur-xs">
                          {act.badge}
                        </span>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EAF4D9] text-[#245443] group-hover:bg-[#172F28] group-hover:text-[#B6DC76] transition-colors">
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-[#172F28]">
                            {act.title}
                          </h3>
                          <p className="mt-0.5 text-xs text-[#52635B] leading-snug">
                            {act.subtitle}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-end text-[11px] font-semibold text-[#245443] group-hover:text-[#172F28]">
                      <span>Open</span>
                      <ArrowRight className="ml-1 h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </motion.div>
                );

                return act.onClick ? (
                  <button
                    key={act.title}
                    type="button"
                    onClick={act.onClick}
                    className="text-left cursor-pointer"
                  >
                    {inner}
                  </button>
                ) : (
                  <Link key={act.title} href={act.href!} className="block">
                    {inner}
                  </Link>
                );
              })}
            </div>
          </section>

          {/* Small Recent Activity Summary */}
          <Card className="border-[#DFDAC8] bg-white/95 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3DFD0] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#172F28] text-[#B6DC76]">
                  <Activity className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="sc-section-title">Recent Activity Summary</h2>
                  <p className="text-xs text-[#52635B]">
                    Latest inventory updates, pickup milestones, and alerts.
                  </p>
                </div>
              </div>
              <Link href="/dashboard/business/activity">
                <Button size="sm" variant="outline">
                  <Bell className="h-3.5 w-3.5" />
                  View All Updates
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>

            {recentSummary.length === 0 ? (
              <EmptyState
                icon={Package}
                title="No Recent Activity Yet"
                description="Add your first surplus food listing to start matching with verified nearby organizations."
                action={
                  <Button size="sm" onClick={() => openAddSurplus()}>
                    <Plus className="h-4 w-4" />
                    Add Surplus
                  </Button>
                }
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {recentSummary.map((entry) => {
                  const Icon =
                    entry.kind === "delivery"
                      ? Truck
                      : entry.kind === "listing"
                      ? Package
                      : Bell;
                  return (
                    <Link
                      key={entry.id}
                      href={entry.href}
                      className="flex items-start justify-between gap-3 rounded-2xl border border-[#DFDAC8] bg-[#FAF8F2]/80 p-3.5 transition-all hover:border-[#49A078] hover:bg-white"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EAF4D9] text-[#245443]">
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#172F28] truncate">
                            {entry.title}
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#52635B] truncate">
                            {entry.detail}
                          </p>
                          <div className="mt-1 text-[10px] text-[#68756D]">
                            {new Date(entry.time).toLocaleString()}
                          </div>
                        </div>
                      </div>
                      <StatusIndicator label={entry.kind} tone={entry.tone} />
                    </Link>
                  );
                })}
              </div>
            )}
          </Card>
        </>
      )}
    </BusinessPageTransition>
  );
}
