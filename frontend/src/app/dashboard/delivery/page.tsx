"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  Bell,
  CheckCircle2,
  DollarSign,
  Navigation,
  PackagePlus,
  ShieldAlert,
  Truck,
  UserCog,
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
import { useDeliveryWorkspace } from "@/components/delivery/DeliveryWorkspaceContext";

export default function DeliveryOverviewPage() {
  const { user } = useAuth();
  const prefersReduced = useReducedMotion();
  const {
    deliveries,
    notifications,
    partnerVerified,
    loading,
    refreshing,
    errorMsg,
    metrics,
    sidebarCounts,
    refresh,
  } = useDeliveryWorkspace();

  const recentFeed = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      detail: string;
      time: string;
      href: string;
      tone: "success" | "warning" | "info" | "danger";
    }> = [];

    for (const n of notifications.slice(0, 2)) {
      items.push({
        id: `n-${n.id}`,
        title: n.title,
        detail: n.message,
        time: n.created_at,
        href: "/dashboard/delivery/activity",
        tone: n.type?.includes("verified") ? "success" : "info",
      });
    }
    for (const d of deliveries.slice(0, 4)) {
      items.push({
        id: `d-${d.id}`,
        title: `${d.inventory_title} (${d.status.replace(/_/g, " ")})`,
        detail: `${d.business_name} → ${d.organization_name} • ${d.allocated_kg} kg`,
        time: d.delivered_at || d.created_at,
        href:
          d.status === "delivered"
            ? "/dashboard/delivery/history"
            : "/dashboard/delivery/active",
        tone: d.status === "delivered" ? "success" : "info",
      });
    }
    items.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
    return items.slice(0, 4);
  }, [notifications, deliveries]);

  const quickActions = [
    {
      title: "Available Pickups",
      subtitle: "Browse open surplus dispatches ready for collection",
      image: "/media/couriers-loading.jpg",
      icon: PackagePlus,
      badge: `${sidebarCounts.availablePickupsCount} open`,
      highlight: sidebarCounts.availablePickupsCount > 0,
      href: "/dashboard/delivery/available",
    },
    {
      title: "My Active Deliveries",
      subtitle: "Log pickup collection, transit progress & temperature",
      image: "/media/warehouse-shelves.jpg",
      icon: Truck,
      badge: `${sidebarCounts.myActiveCount} in progress`,
      href: "/dashboard/delivery/active",
    },
    {
      title: "Route & Navigation",
      subtitle: "View turn-ready delivery maps & multi-stop paths",
      image: "/media/grocery-produce.jpg",
      icon: Navigation,
      badge: "Route planner",
      href: "/dashboard/delivery/routes",
    },
    {
      title: "Profile & Vehicle",
      subtitle: "Manage capacity, cold-chain certification & availability",
      image: "/media/fresh-vegetables.jpg",
      icon: UserCog,
      badge: user?.availability_status || "available",
      href: "/dashboard/delivery/profile",
    },
  ];

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Logistics Workspace"
        title={`Welcome, ${user?.organization_name || user?.full_name || "Courier Partner"}`}
        description="Claim verified food pickups, monitor cold-chain temperature compliance, follow optimized routes, and track reimbursements."
        icon={Truck}
        imageSrc="/media/couriers-loading.jpg"
        imageAlt="Delivery partner loading insulated food crates"
        badgeText={partnerVerified ? "Verified Courier" : "Verification Pending"}
        actions={
          <Link href="/dashboard/delivery/available">
            <Button className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]">
              <PackagePlus className="h-4 w-4" />
              Find Available Pickups
            </Button>
          </Link>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {!partnerVerified ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-sm text-amber-900"
        >
          <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <div className="font-semibold">Administrator Verification Pending</div>
            <p className="text-xs text-amber-800 mt-0.5">
              An administrator must verify your vehicle and cold-chain details before open delivery assignments can be claimed.
            </p>
          </div>
        </div>
      ) : null}

      {loading && deliveries.length === 0 ? (
        <DashboardSkeleton />
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Ready for Pickup"
              value={metrics.open}
              helper="Open & scheduled pickups"
              icon={PackagePlus}
              tone={metrics.open > 0 ? "amber" : "forest"}
            />
            <KpiCard
              label="In Transit"
              value={metrics.inTransit}
              helper="Active routes"
              icon={Navigation}
              tone="emerald"
            />
            <KpiCard
              label="Completed Deliveries"
              value={metrics.completed}
              helper="Verified handovers"
              icon={CheckCircle2}
              tone="emerald"
            />
            <KpiCard
              label="Completed Reimbursements"
              value={`$${metrics.earnings.toFixed(2)}`}
              helper="Eligible & settled fees"
              icon={DollarSign}
              tone="forest"
            />
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="sc-section-title">Quick Actions</h2>
              <p className="text-xs text-[#52635B]">
                Manage pickups, routes, and cold-chain vehicle settings.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {quickActions.map((act) => {
                const Icon = act.icon;
                return (
                  <Link key={act.title} href={act.href} className="block">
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
                  </Link>
                );
              })}
            </div>
          </section>

          <Card className="border-[#DFDAC8] bg-white space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3DFD0] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#172F28] text-[#B6DC76]">
                  <Activity className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="sc-section-title">Recent Delivery Updates</h2>
                  <p className="text-xs text-[#52635B]">
                    Recent claimed jobs, transit checkpoints, and notices.
                  </p>
                </div>
              </div>
              <Link href="/dashboard/delivery/activity">
                <Button size="sm" variant="outline">
                  <Bell className="h-3.5 w-3.5" />
                  All Updates
                </Button>
              </Link>
            </div>

            {recentFeed.length === 0 ? (
              <EmptyState
                icon={Truck}
                title="No Delivery Activity Yet"
                description="Claim an open pickup from Available Pickups to begin logging route updates."
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {recentFeed.map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    className="flex items-start justify-between gap-3 rounded-2xl border border-[#DFDAC8] bg-[#FAF8F2]/80 p-3.5 hover:border-[#49A078] hover:bg-white transition-all"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#172F28] truncate">
                        {item.title}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#52635B] truncate">
                        {item.detail}
                      </p>
                      <div className="mt-1 text-[10px] text-[#68756D]">
                        {new Date(item.time).toLocaleString()}
                      </div>
                    </div>
                    <StatusIndicator label={item.tone} tone={item.tone} />
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </BusinessPageTransition>
  );
}
