"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  Bell,
  Building2,
  CalendarClock,
  CheckCircle2,
  Inbox,
  MapPin,
  Package,
  SlidersHorizontal,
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
import { KpiCard } from "@/components/ui/KpiCard";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useOrganizationWorkspace } from "@/components/organization/OrganizationWorkspaceContext";

export default function OrganizationOverviewPage() {
  const { user } = useAuth();
  const prefersReduced = useReducedMotion();
  const {
    allocations,
    deliveries,
    myRequests,
    notifications,
    myForecast,
    incomingRequests,
    acceptedDonations,
    loading,
    refreshing,
    errorMsg,
    sidebarCounts,
    refresh,
    openCapacityModal,
  } = useOrganizationWorkspace();

  const activePickupsCount = useMemo(
    () => deliveries.filter((d) => d.status !== "delivered" && d.status !== "cancelled").length,
    [deliveries]
  );

  const recentSummary = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      detail: string;
      time: string;
      href: string;
      tone: "success" | "warning" | "info" | "danger";
      kind: "notification" | "delivery" | "request";
    }> = [];

    for (const n of notifications.slice(0, 3)) {
      items.push({
        id: `n-${n.id}`,
        title: n.title,
        detail: n.message,
        time: n.created_at,
        href: "/dashboard/organization/activity",
        tone: n.type?.includes("approved") || n.type?.includes("delivered") ? "success" : "info",
        kind: "notification",
      });
    }
    for (const d of deliveries.slice(0, 2)) {
      items.push({
        id: `d-${d.id}`,
        title: `${d.inventory_title} — ${d.status.replace(/_/g, " ")}`,
        detail: `${d.allocated_kg} kg from ${d.business_name}`,
        time: d.delivered_at || d.created_at,
        href: "/dashboard/organization/deliveries",
        tone: d.status === "delivered" ? "success" : "info",
        kind: "delivery",
      });
    }
    for (const a of allocations.slice(0, 2)) {
      items.push({
        id: `a-${a.id}`,
        title: `Matched Offer: ${a.inventory_title}`,
        detail: `${a.allocated_kg} kg • ${a.distance_km} km away`,
        time: a.created_at,
        href: "/dashboard/organization/requests",
        tone: a.status === "proposed" ? "warning" : "success",
        kind: "request",
      });
    }
    items.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
    return items.slice(0, 4);
  }, [notifications, deliveries, allocations]);

  const quickActions = [
    {
      title: "Find Nearby Surplus",
      subtitle: "Browse fresh available food by category, radius & PIN code",
      image: "/media/fresh-vegetables.jpg",
      icon: MapPin,
      badge: "Map search",
      href: "/dashboard/organization/surplus",
    },
    {
      title: "Incoming Requests",
      subtitle: "Review and accept matched surplus food offers",
      image: "/media/volunteers-packing.jpg",
      icon: Inbox,
      badge:
        incomingRequests.length > 0
          ? `${incomingRequests.length} awaiting response`
          : "All caught up",
      highlight: incomingRequests.length > 0,
      href: "/dashboard/organization/requests",
    },
    {
      title: "Storage & Capacity",
      subtitle: "Keep daily intake limits & cold storage up to date",
      image: "/media/warehouse-shelves.jpg",
      icon: SlidersHorizontal,
      badge: myForecast ? `${myForecast.remaining_capacity_kg} kg open` : "Configure",
      onClick: openCapacityModal,
    },
    {
      title: "AI Assistant",
      subtitle: "Ask for donor recommendations & match explanations",
      image: "/media/prepared-meals.jpg",
      icon: Sparkles,
      badge: "Smart help",
      href: "/dashboard/organization/assistant",
    },
  ];

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Recipient Portal"
        title={`Welcome, ${user?.organization_name || "Recipient Partner"}`}
        description="Discover local food donations, confirm incoming surplus offers, manage receiving storage capacity, and coordinate pickups."
        icon={Building2}
        imageSrc="/media/community-meals.jpg"
        imageAlt="Community meal preparation and surplus food receiving"
        badgeText={user?.location?.city || "Verified Organization"}
        actions={
          <>
            <Button
              variant="outline"
              onClick={openCapacityModal}
              className="border-white/25 bg-white/10 text-white hover:bg-white/20"
            >
              <SlidersHorizontal className="h-4 w-4 text-[#B6DC76]" />
              Update Capacity
            </Button>
            <Link href="/dashboard/organization/surplus">
              <Button className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]">
                <MapPin className="h-4 w-4" />
                Find Surplus
              </Button>
            </Link>
          </>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {loading && allocations.length === 0 && !myForecast ? (
        <DashboardSkeleton />
      ) : (
        <>
          {/* 4 Essential Metrics */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Incoming Requests"
              value={incomingRequests.length}
              helper="Awaiting your response"
              icon={Inbox}
              tone={incomingRequests.length > 0 ? "amber" : "forest"}
            />
            <KpiCard
              label="Accepted Donations"
              value={acceptedDonations.length}
              helper={`${myRequests.filter((r) => r.status === "pending_business_review").length} direct requests pending`}
              icon={CheckCircle2}
              tone="emerald"
            />
            <KpiCard
              label="Available Capacity"
              value={
                myForecast ? `${myForecast.remaining_capacity_kg} kg` : "Configured"
              }
              helper={
                myForecast
                  ? `Of ${myForecast.daily_capacity_kg} kg daily limit`
                  : "Set capacity anytime"
              }
              icon={Building2}
              tone="forest"
            />
            <KpiCard
              label="Active Pickups"
              value={activePickupsCount}
              helper="Scheduled & in transit"
              icon={CalendarClock}
              tone={activePickupsCount > 0 ? "emerald" : "forest"}
            />
          </section>

          {sidebarCounts.incomingRequestsCount > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#49A078]/50 bg-[#EAF4D9]/55 px-4 py-3 text-xs text-[#172F28]">
              <span className="font-semibold">
                You have {sidebarCounts.incomingRequestsCount} surplus donation offer
                {sidebarCounts.incomingRequestsCount === 1 ? "" : "s"} waiting for acceptance.
              </span>
              <Link
                href="/dashboard/organization/requests"
                className="inline-flex items-center gap-1 font-semibold text-[#245443] hover:underline"
              >
                Review Requests
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : null}

          {/* Quick Actions */}
          <section className="space-y-3">
            <div>
              <h2 className="sc-section-title">Quick Actions</h2>
              <p className="text-xs text-[#52635B]">
                Navigate straight to discovering surplus, confirming offers, or tracking pickups.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {quickActions.map((act) => {
                const Icon = act.icon;
                const inner = (
                  <motion.div
                    whileHover={prefersReduced ? undefined : { y: -3 }}
                    className={`group overflow-hidden rounded-2xl border bg-white p-4 text-left shadow-2xs transition-all hover:shadow-md h-full flex flex-col justify-between ${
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
                        <span className="absolute top-2 right-2 rounded-full bg-[#172F28]/85 px-2.5 py-0.5 text-[10px] font-semibold text-[#B6DC76]">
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
                    <div className="mt-3 flex items-center justify-end text-[11px] font-semibold text-[#245443]">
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
          <Card className="border-[#DFDAC8] bg-white space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3DFD0] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#172F28] text-[#B6DC76]">
                  <Activity className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="sc-section-title">Recent Activity Summary</h2>
                  <p className="text-xs text-[#52635B]">
                    Latest surplus offers, delivery schedules, and alerts.
                  </p>
                </div>
              </div>
              <Link href="/dashboard/organization/activity">
                <Button size="sm" variant="outline">
                  <Bell className="h-3.5 w-3.5" />
                  All Notifications
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>

            {recentSummary.length === 0 ? (
              <EmptyState
                icon={Package}
                title="No Activity Yet"
                description="Browse nearby surplus listings or update your daily capacity to start receiving matches."
                action={
                  <Link href="/dashboard/organization/surplus">
                    <Button size="sm">Find Surplus</Button>
                  </Link>
                }
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {recentSummary.map((entry) => {
                  const Icon =
                    entry.kind === "delivery"
                      ? Truck
                      : entry.kind === "request"
                      ? Inbox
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
