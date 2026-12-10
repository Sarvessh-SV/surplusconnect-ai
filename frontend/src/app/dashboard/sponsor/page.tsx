"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  Award,
  BarChart3,
  Bell,
  CheckCircle2,
  DollarSign,
  HeartHandshake,
  Receipt,
  Sparkles,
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
import { useSponsorWorkspace } from "@/components/sponsor/SponsorWorkspaceContext";

export default function SponsorOverviewPage() {
  const { user } = useAuth();
  const prefersReduced = useReducedMotion();
  const {
    campaigns,
    transactions,
    notifications,
    loading,
    refreshing,
    errorMsg,
    metrics,
    sidebarCounts,
    refresh,
  } = useSponsorWorkspace();

  const recentFeed = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      detail: string;
      time: string;
      href: string;
      tone: "success" | "warning" | "info" | "danger";
    }> = [];

    for (const t of transactions.slice(0, 3)) {
      const ok = ["COMPLETED", "SUCCESS"].includes(t.status.toUpperCase());
      items.push({
        id: `t-${t.id}`,
        title: `PayPal Payment: $${t.amount_usd.toFixed(2)} ${t.currency}`,
        detail: `${t.type.replace(/_/g, " ")} • Status: ${t.status}`,
        time: t.created_at,
        href: "/dashboard/sponsor/payments",
        tone: ok ? "success" : "warning",
      });
    }
    for (const c of campaigns.slice(0, 2)) {
      items.push({
        id: `c-${c.id}`,
        title: c.title,
        detail: `${c.business_name} → ${c.organization_name} (${c.allocated_kg} kg)`,
        time: c.created_at,
        href: "/dashboard/sponsor/sponsorships",
        tone: c.status === "funded" ? "success" : "info",
      });
    }
    for (const n of notifications.slice(0, 2)) {
      items.push({
        id: `n-${n.id}`,
        title: n.title,
        detail: n.message,
        time: n.created_at,
        href: "/dashboard/sponsor/activity",
        tone: "info",
      });
    }

    items.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
    return items.slice(0, 4);
  }, [transactions, campaigns, notifications]);

  const quickActions = [
    {
      title: "Available Sponsorships",
      subtitle: "Support open food rescue routes via PayPal Sandbox",
      image: "/media/community-meals.jpg",
      icon: HeartHandshake,
      badge: `${sidebarCounts.openCampaignsCount} open`,
      highlight: sidebarCounts.openCampaignsCount > 0,
      href: "/dashboard/sponsor/sponsorships",
    },
    {
      title: "Funding Requests",
      subtitle: "Review high-urgency logistics needs & funding gaps",
      image: "/media/volunteers-packing.jpg",
      icon: Sparkles,
      badge: `${sidebarCounts.urgentRequestsCount} urgent`,
      href: "/dashboard/sponsor/requests",
    },
    {
      title: "Payment History",
      subtitle: "Verify PayPal Sandbox receipts and contribution status",
      image: "/media/warehouse-shelves.jpg",
      icon: Receipt,
      badge: `${transactions.length} records`,
      href: "/dashboard/sponsor/payments",
    },
    {
      title: "Impact & Reports",
      subtitle: "View meals funded & export corporate impact reports",
      image: "/media/fresh-vegetables.jpg",
      icon: BarChart3,
      badge: "CSV / JSON",
      href: "/dashboard/sponsor/impact",
    },
  ];

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Impact Funding Portal"
        title={`Welcome, ${user?.organization_name || user?.full_name || "Sponsor Partner"}`}
        description="Sponsor verified food rescue logistics through PayPal Sandbox and track every meal funded from donor pickup to charity receipt."
        icon={HeartHandshake}
        imageSrc="/media/community-meals.jpg"
        imageAlt="Sponsored surplus food delivery reaching community kitchens"
        badgeText="PayPal Sandbox Connected"
        actions={
          <Link href="/dashboard/sponsor/sponsorships">
            <Button className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]">
              <HeartHandshake className="h-4 w-4" />
              Browse Campaigns
            </Button>
          </Link>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {loading && campaigns.length === 0 && transactions.length === 0 ? (
        <DashboardSkeleton />
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Open Campaigns"
              value={metrics.open}
              helper="Ready for sponsorship"
              icon={HeartHandshake}
              tone={metrics.open > 0 ? "amber" : "forest"}
            />
            <KpiCard
              label="Funded Rescues"
              value={metrics.funded}
              helper="Cleared for dispatch"
              icon={CheckCircle2}
              tone="emerald"
            />
            <KpiCard
              label="Total Contributed"
              value={`$${metrics.totalContributed.toFixed(2)}`}
              helper="Completed payments"
              icon={DollarSign}
              tone="forest"
            />
            <KpiCard
              label="Meals Supported"
              value={metrics.mealsSupported}
              helper="From funded deliveries"
              icon={Award}
              tone="emerald"
            />
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="sc-section-title">Quick Actions</h2>
              <p className="text-xs text-[#52635B]">
                Fund open transport routes, review receipts, or download impact statements.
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
                  <h2 className="sc-section-title">Recent Funding Summary</h2>
                  <p className="text-xs text-[#52635B]">
                    Recent contributions, active campaigns, and PayPal confirmations.
                  </p>
                </div>
              </div>
              <Link href="/dashboard/sponsor/activity">
                <Button size="sm" variant="outline">
                  <Bell className="h-3.5 w-3.5" />
                  All Updates
                </Button>
              </Link>
            </div>

            {recentFeed.length === 0 ? (
              <EmptyState
                icon={HeartHandshake}
                title="No Funding Activity Yet"
                description="Explore Available Sponsorships to fund your first verified surplus rescue delivery."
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
