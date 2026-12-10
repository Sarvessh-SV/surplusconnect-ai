"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  HeartHandshake,
  MapPin,
  Package,
  Plus,
  Sparkles,
  TrendingUp,
  Truck,
} from "lucide-react";
import type { AllocationRecord, GeoPoint, InventoryLot } from "@/lib/types";

function useCountUp(target: number, decimals = 0, durationMs = 750): number {
  const [display, setDisplay] = useState(0);
  const prevRef = useRef(0);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setDisplay(target);
      prevRef.current = target;
      return;
    }

    const startVal = prevRef.current;
    const diff = target - startVal;
    if (Math.abs(diff) < 0.01) {
      setDisplay(target);
      return;
    }

    let rafId = 0;
    const t0 = performance.now();

    const tick = (now: number) => {
      const elapsed = now - t0;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = startVal + diff * eased;
      const factor = Math.pow(10, decimals);
      setDisplay(Math.round(next * factor) / factor);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setDisplay(target);
        prevRef.current = target;
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, decimals, durationMs]);

  return display;
}

export interface BusinessMetricsSummary {
  totalSurplusKg: number;
  totalBatches: number;
  activeDonationsCount: number;
  activeAvailableKg: number;
  successfulMatchesCount: number;
  foodRescuedKg: number;
  pendingPickupsCount: number;
  completedDeliveriesCount: number;
}

export function BusinessControlHeaderAndMetrics({
  metrics,
  organizationName,
  location,
  lots = [],
  allocations = [],
  onQuickAddSurplus,
  onSwitchToIntelligence,
}: {
  metrics: BusinessMetricsSummary;
  organizationName: string;
  location?: GeoPoint | null;
  lots?: InventoryLot[];
  allocations?: AllocationRecord[];
  onQuickAddSurplus?: () => void;
  onSwitchToIntelligence?: () => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const animTotalKg = useCountUp(metrics.totalSurplusKg, 1);
  const animActiveCount = useCountUp(metrics.activeDonationsCount, 0);
  const animMatches = useCountUp(metrics.successfulMatchesCount, 0);
  const animRescuedKg = useCountUp(metrics.foodRescuedKg, 1);
  const animPendingPickups = useCountUp(metrics.pendingPickupsCount, 0);
  const animCompletedDeliveries = useCountUp(metrics.completedDeliveriesCount, 0);

  // Genuine historical comparison indicator ONLY when real records exist across >= 2 distinct dates
  const realTrend = useMemo(() => {
    if (lots.length < 2) return null;
    const nowMs = Date.now();
    const recentKg = lots
      .filter((l) => nowMs - new Date(l.created_at).getTime() <= 7 * 86400000)
      .reduce((s, l) => s + (l.quantity_kg || 0), 0);
    const olderKg = lots
      .filter((l) => nowMs - new Date(l.created_at).getTime() > 7 * 86400000)
      .reduce((s, l) => s + (l.quantity_kg || 0), 0);
    if (olderKg <= 0 || recentKg <= 0) return null;
    const pct = Math.round(((recentKg - olderKg) / olderKg) * 100);
    return {
      label: `${pct >= 0 ? "+" : ""}${pct}% vs prior period`,
      positive: pct >= 0,
    };
  }, [lots]);

  const matchRatePct =
    allocations.length > 0
      ? Math.round((metrics.successfulMatchesCount / allocations.length) * 100)
      : null;

  const rescueRatioPct =
    metrics.totalSurplusKg > 0
      ? Math.min(100, Math.round((metrics.foodRescuedKg / metrics.totalSurplusKg) * 100))
      : 0;

  const activeMatchingStatus =
    lots.some((l) => l.status === "awaiting_approval")
      ? "Safety Review Pending"
      : metrics.pendingPickupsCount > 0
      ? "Pickup & Matching Active"
      : metrics.activeDonationsCount > 0
      ? "Ready for Matching"
      : "Standby";

  return (
    <section aria-label="Business Control Tower and Metrics" className="space-y-5">
      {/* Operational Control Tower */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="group relative overflow-hidden rounded-3xl border border-[#245443]/60 bg-gradient-to-br from-[#172F28] via-[#1D3E34] to-[#245443] p-5 sm:p-6 text-white shadow-lg transition-all duration-300 hover:shadow-xl"
      >
        {/* Subtle Moving Gradient & Animated Decorative Supply Route Arcs */}
        <div
          aria-hidden="true"
          className="sc-biz-mesh pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full blur-3xl"
          style={{
            background:
              "radial-gradient(circle, rgba(182,220,118,0.22) 0%, rgba(73,160,120,0.08) 70%, transparent 100%)",
          }}
        />
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
          preserveAspectRatio="none"
          viewBox="0 0 1100 260"
          fill="none"
        >
          <path
            d="M 40 210 Q 320 40, 620 140 T 1060 65"
            stroke="#B6DC76"
            strokeWidth="1.5"
            className="sc-trail-animate"
          />
          <path
            d="M 120 240 Q 460 110, 820 180 T 1080 120"
            stroke="#49A078"
            strokeWidth="1.2"
            strokeDasharray="5 8"
          />
          <circle cx="315" cy="108" r="4" fill="#B6DC76" />
          <circle cx="620" cy="140" r="4" fill="#49A078" />
        </svg>

        <div className="relative z-10 grid gap-5 lg:grid-cols-12 lg:items-center">
          {/* Left Identity & Real Location Status */}
          <div className="lg:col-span-6 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B6DC76]/40 bg-[#B6DC76]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#B6DC76]">
                <span className="h-2 w-2 rounded-full bg-[#B6DC76] motion-safe:animate-ping" />
                Live Store Overview
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3 py-1 text-[11px] font-medium text-[#F5F3EA]">
                <Activity className="h-3.5 w-3.5 text-[#49A078]" />
                {activeMatchingStatus}
              </span>
            </div>

            <div>
              <p className="text-xs font-medium text-[#B6DC76]/90">Welcome back,</p>
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-white">
                {organizationName}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#F5F3EA]/80">
                <MapPin className="h-3.5 w-3.5 text-[#B6DC76] shrink-0" />
                <span>
                  {location?.address ? `${location.address}, ` : ""}
                  {location?.city || "Location verification required"}
                </span>
                {location?.lat && location?.lng ? (
                  <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10px] text-[#B6DC76]">
                    {Number(location.lat).toFixed(4)}, {Number(location.lng).toFixed(4)}
                  </span>
                ) : null}
              </div>
            </div>

            {(onQuickAddSurplus || onSwitchToIntelligence) ? (
              <div className="flex flex-wrap gap-2.5 pt-1">
                {onQuickAddSurplus ? (
                  <button
                    type="button"
                    onClick={onQuickAddSurplus}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#B6DC76] px-4 py-2 text-xs font-semibold text-[#172F28] shadow-sm transition-all hover:bg-[#c5e58d] hover:-translate-y-0.5 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Dispatch New Surplus
                  </button>
                ) : null}
                {onSwitchToIntelligence ? (
                  <button
                    type="button"
                    onClick={onSwitchToIntelligence}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/8 px-4 py-2 text-xs font-semibold text-white transition-all hover:bg-white/15 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#B6DC76]" />
                    Open AI Assistant
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Right Live Telemetry Sub-Cards (100% Backend Derived) */}
          <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-white/12 bg-white/8 p-3.5 backdrop-blur-xs transition-colors hover:bg-white/12">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#F5F3EA]/70">
                Available Surplus
              </span>
              <div className="mt-1 text-2xl font-bold text-[#B6DC76]">
                {animActiveCount > 0 ? `${metrics.activeAvailableKg} kg` : "0 kg"}
              </div>
              <div className="mt-0.5 text-[11px] text-[#F5F3EA]/75">
                {metrics.activeDonationsCount} active batch{metrics.activeDonationsCount === 1 ? "" : "es"}
              </div>
            </div>

            <div className="rounded-2xl border border-white/12 bg-white/8 p-3.5 backdrop-blur-xs transition-colors hover:bg-white/12">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#F5F3EA]/70">
                Active Matching
              </span>
              <div className="mt-1 text-2xl font-bold text-white">
                {metrics.successfulMatchesCount}
              </div>
              <div className="mt-0.5 text-[11px] text-[#F5F3EA]/75">
                {matchRatePct !== null ? `${matchRatePct}% allocation conversion` : "No active offers"}
              </div>
            </div>

            <div className="col-span-2 sm:col-span-1 rounded-2xl border border-white/12 bg-white/8 p-3.5 backdrop-blur-xs transition-colors hover:bg-white/12">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#F5F3EA]/70">
                Logistics Status
              </span>
              <div className="mt-1 text-2xl font-bold text-[#49A078]">
                {metrics.pendingPickupsCount} queued
              </div>
              <div className="mt-0.5 text-[11px] text-[#F5F3EA]/75">
                {metrics.completedDeliveriesCount} completed drop-off{metrics.completedDeliveriesCount === 1 ? "" : "s"}
              </div>
            </div>
          </div>
        </div>
      </motion.div>

      {/* Six Asymmetric, Varied Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
        {/* Card 1: Food Successfully Rescued — Deep Evergreen Anchor Card */}
        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          onClick={() => setExpandedId(expandedId === "rescued" ? null : "rescued")}
          className="lg:col-span-4 text-left rounded-2xl border border-[#245443] bg-gradient-to-br from-[#172F28] to-[#245443] p-5 text-white shadow-sm transition-shadow hover:shadow-lg cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B6DC76]">
                Food Successfully Rescued
              </span>
              <div className="mt-2 text-3xl font-bold tracking-tight text-white">
                {animRescuedKg} kg
              </div>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#B6DC76]/20 ring-1 ring-[#B6DC76]/40">
              <CheckCircle2 className="h-5 w-5 text-[#B6DC76]" />
            </span>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[#F5F3EA]/80">
              <span>Confirmed recovery ratio</span>
              <span className="font-semibold text-[#B6DC76]">{rescueRatioPct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-[#B6DC76] transition-all duration-500"
                style={{ width: `${rescueRatioPct}%` }}
              />
            </div>
          </div>
          {expandedId === "rescued" ? (
            <p className="mt-3 border-t border-white/15 pt-2.5 text-[11px] text-[#F5F3EA]/80 leading-relaxed">
              Verified weight completed across closed dispatches and confirmed NGO deliveries.
            </p>
          ) : null}
        </motion.button>

        {/* Card 2: Total Surplus Listed — Warm Ivory Editorial Surface */}
        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          onClick={() => setExpandedId(expandedId === "total" ? null : "total")}
          className="lg:col-span-4 text-left rounded-2xl border border-[#DFDAC8] bg-[#FAF8F2] p-5 shadow-2xs transition-all hover:border-[#49A078] hover:shadow-md cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#52635B]">
                Total Surplus Listed
              </span>
              <div className="mt-2 text-3xl font-bold tracking-tight text-[#172F28]">
                {animTotalKg} kg
              </div>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#245443]/10 text-[#245443]">
              <Package className="h-5 w-5" />
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#52635B]">
            <span>
              {metrics.totalBatches} registered batch{metrics.totalBatches === 1 ? "" : "es"}
            </span>
            {realTrend ? (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                  realTrend.positive
                    ? "bg-[#EAF4D9] text-[#245443]"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                <TrendingUp className="h-3 w-3" />
                {realTrend.label}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[#49A078] font-medium">
                Live ledger {expandedId === "total" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </span>
            )}
          </div>
          {expandedId === "total" ? (
            <p className="mt-3 border-t border-[#E3DFD0] pt-2.5 text-[11px] text-[#52635B] leading-relaxed">
              Total surplus volume declared through your Business dashboard across all food categories.
            </p>
          ) : null}
        </motion.button>

        {/* Card 3: Active Donations — Crisp White Card with Lime Top Accent */}
        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          onClick={() => setExpandedId(expandedId === "active" ? null : "active")}
          className="lg:col-span-4 text-left rounded-2xl border border-[#DFDAC8] border-t-4 border-t-[#B6DC76] bg-white p-5 shadow-2xs transition-all hover:border-[#245443]/60 hover:shadow-md cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#52635B]">
                Active Donations
              </span>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-bold tracking-tight text-[#172F28]">
                  {animActiveCount}
                </span>
                <span className="text-xs font-semibold text-[#49A078]">
                  ({metrics.activeAvailableKg} kg open)
                </span>
              </div>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#B6DC76]/25 text-[#172F28]">
              <Boxes className="h-5 w-5" />
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] text-[#52635B]">
            <span>Eligible for live NGO matching</span>
            {expandedId === "active" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </div>
          {expandedId === "active" ? (
            <p className="mt-3 border-t border-[#E3DFD0] pt-2.5 text-[11px] text-[#52635B] leading-relaxed">
              Batches currently in listed, analyzed, matched, or partially allocated states with unallocated kg remaining.
            </p>
          ) : null}
        </motion.button>

        {/* Card 4: Successful Matches — Soft Sage Surface */}
        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          onClick={() => setExpandedId(expandedId === "matches" ? null : "matches")}
          className="lg:col-span-4 text-left rounded-2xl border border-[#CFE0D5] bg-gradient-to-br from-white to-[#EEF5F0] p-4.5 shadow-2xs transition-all hover:border-[#49A078] hover:shadow-md cursor-pointer"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#49A078]/15 text-[#245443]">
                <HeartHandshake className="h-5 w-5" />
              </span>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#52635B]">
                  Successful Matches
                </div>
                <div className="text-2xl font-bold text-[#172F28]">{animMatches}</div>
              </div>
            </div>
            {matchRatePct !== null ? (
              <span className="rounded-lg bg-[#245443] px-2.5 py-1 text-[11px] font-semibold text-[#B6DC76]">
                {matchRatePct}% accepted
              </span>
            ) : null}
          </div>
          {expandedId === "matches" ? (
            <p className="mt-3 border-t border-[#CFE0D5] pt-2 text-[11px] text-[#52635B]">
              Verified recipient allocations confirmed or currently advancing through logistics.
            </p>
          ) : null}
        </motion.button>

        {/* Card 5: Pending Pickups — Dynamic Amber/Ivory Surface */}
        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          onClick={() => setExpandedId(expandedId === "pickups" ? null : "pickups")}
          className={`lg:col-span-4 text-left rounded-2xl border p-4.5 shadow-2xs transition-all hover:shadow-md cursor-pointer ${
            metrics.pendingPickupsCount > 0
              ? "border-amber-300 bg-gradient-to-br from-white to-amber-50/70"
              : "border-[#DFDAC8] bg-white"
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                  metrics.pendingPickupsCount > 0
                    ? "bg-amber-100 text-amber-800 sc-urgency-pulse"
                    : "bg-[#FAF8F2] text-[#245443]"
                }`}
              >
                <Clock className="h-5 w-5" />
              </span>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#52635B]">
                  Pending Pickups
                </div>
                <div className="text-2xl font-bold text-[#172F28]">{animPendingPickups}</div>
              </div>
            </div>
            <span className="text-[11px] font-medium text-[#52635B]">
              {metrics.pendingPickupsCount > 0 ? "Dispatch queued" : "All collected"}
            </span>
          </div>
          {expandedId === "pickups" ? (
            <p className="mt-3 border-t border-[#E3DFD0] pt-2 text-[11px] text-[#52635B]">
              Funded or confirmed dispatches awaiting courier arrival and OTP collection verification.
            </p>
          ) : null}
        </motion.button>

        {/* Card 6: Completed Deliveries — Elevated Ivory/White Card */}
        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          onClick={() => setExpandedId(expandedId === "completed" ? null : "completed")}
          className="lg:col-span-4 text-left rounded-2xl border border-[#DFDAC8] bg-gradient-to-br from-white to-[#F5F3EA] p-4.5 shadow-2xs transition-all hover:border-[#245443]/60 hover:shadow-md cursor-pointer"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#172F28] text-[#B6DC76]">
                <Truck className="h-5 w-5" />
              </span>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#52635B]">
                  Completed Deliveries
                </div>
                <div className="text-2xl font-bold text-[#172F28]">{animCompletedDeliveries}</div>
              </div>
            </div>
            <span className="rounded-lg border border-[#DFDAC8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#245443]">
              Handover verified
            </span>
          </div>
          {expandedId === "completed" ? (
            <p className="mt-3 border-t border-[#E3DFD0] pt-2 text-[11px] text-[#52635B]">
              Completed cold-chain or ambient deliveries with verified recipient sign-off.
            </p>
          ) : null}
        </motion.button>
      </div>
    </section>
  );
}
