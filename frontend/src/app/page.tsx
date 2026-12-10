"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  Compass,
  Cpu,
  CreditCard,
  GitFork,
  HandCoins,
  HeartHandshake,
  Leaf,
  LogOut,
  MapPin,
  Menu,
  Package,
  PackagePlus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Truck,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth, ROLE_DASHBOARD_PATH } from "@/lib/auth-context";
import { ROLE_PORTALS, type RoleSlug } from "@/lib/roles";
import type { ImpactAnalyticsResponse } from "@/lib/types";
import { Button, Card } from "@/components/ui/primitives";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";
import { CategoryBreakdownChart } from "@/components/charts/ImpactCharts";
import { AmbientHeroBackdrop } from "@/components/landing/AmbientHeroBackdrop";
import { RedistributionWorkflowViz } from "@/components/landing/RedistributionWorkflowViz";

const ROLE_ICONS: Record<RoleSlug, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  business: Building2,
  organization: HeartHandshake,
  delivery: Truck,
  sponsor: HandCoins,
  admin: ShieldCheck,
};

const NAV_LINKS = [
  { label: "Home", href: "#home" },
  { label: "The Problem", href: "#problem" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "Features", href: "#features" },
  { label: "Impact", href: "#impact" },
];

const HOW_IT_WORKS_STAGES = [
  {
    step: "01",
    title: "List surplus",
    description:
      "Businesses publish surplus lots with category, weight, expiry window, and storage requirements.",
    image: "/media/bakery-trays.jpg",
    alt: "Artisan bread and bakery trays ready for surplus listing",
    icon: PackagePlus,
  },
  {
    step: "02",
    title: "Intelligent matching",
    description:
      "The coordination engine evaluates recipient need, storage compatibility, distance, and shelf life.",
    image: "/media/prepared-meals.jpg",
    alt: "Prepared meal portions sorted in containers",
    icon: Cpu,
  },
  {
    step: "03",
    title: "Coordinate delivery",
    description:
      "Verified partners claim routes, monitor cold-chain temperatures, and record recipient sign-off.",
    image: "/media/couriers-loading.jpg",
    alt: "Couriers inspecting checklist and loading boxes into transport van",
    icon: Truck,
  },
  {
    step: "04",
    title: "Create impact",
    description:
      "Wholesome food and essential goods reach local organizations while preventing avoidable waste.",
    image: "/media/community-meals.jpg",
    alt: "Community kitchen distributing warm meals into takeaway boxes",
    icon: HeartHandshake,
  },
];

const PLATFORM_FEATURES = [
  {
    title: "Intelligent surplus matching",
    meta: "Need · Distance · Storage",
    description:
      "Evaluates eligible recipient organizations dynamically across distance, capacity, demand priority, and temperature requirements.",
    icon: Sparkles,
  },
  {
    title: "Food safety validation",
    meta: "Automated expiry gate",
    description:
      "Enforces shelf-life rules, flags urgent under-6-hour batches for review, and blocks expired inventory before matching.",
    icon: ShieldCheck,
  },
  {
    title: "Split resource allocation",
    meta: "Concurrent multi-org lots",
    description:
      "Distributes larger surplus lots across multiple verified recipients concurrently while keeping remaining quantities exact.",
    icon: GitFork,
  },
  {
    title: "Automated rematching",
    meta: "10–75 km radius expansion",
    description:
      "Expands discovery radius progressively when local matches are unavailable or when declined allocations release stock.",
    icon: RefreshCw,
  },
  {
    title: "Delivery tracking",
    meta: "OSRM routing & POD",
    description:
      "Combines OpenStreetMap visualization, OSRM road geometry, verified driver claiming, temperature logs, and delivery confirmation.",
    icon: MapPin,
  },
  {
    title: "Logistics funding",
    meta: "PayPal Sandbox ready",
    description:
      "Enables sponsors to fund transport routes transparently via PayPal Sandbox orders with controlled partner disbursement.",
    icon: CreditCard,
  },
  {
    title: "Impact monitoring",
    meta: "Verified database ledger",
    description:
      "Aggregates redirected surplus weight, meal equivalents, active recipient coverage, and completed delivery records.",
    icon: BarChart3,
  },
];

export default function LandingPage() {
  const { user, logout } = useAuth();
  const prefersReducedMotion = useReducedMotion();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [impact, setImpact] = useState<ImpactAnalyticsResponse | null>(null);
  const [impactLoading, setImpactLoading] = useState(true);
  const [allowVideoPlayback, setAllowVideoPlayback] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    api
      .impact()
      .then((data) => {
        if (active) setImpact(data);
      })
      .catch(() => {
        // Keep graceful empty state when backend is unreachable
      })
      .finally(() => {
        if (active) setImpactLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (prefersReducedMotion || typeof window === "undefined") {
      setAllowVideoPlayback(false);
      return;
    }
    const navConn = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    if (navConn?.saveData) {
      setAllowVideoPlayback(false);
      return;
    }

    const target = videoContainerRef.current;
    if (!target || typeof IntersectionObserver === "undefined") {
      setAllowVideoPlayback(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setAllowVideoPlayback(true);
          if (videoRef.current) {
            void videoRef.current.play().catch(() => {});
          }
        } else if (videoRef.current && !videoRef.current.paused) {
          videoRef.current.pause();
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [prefersReducedMotion]);

  const publicRoles = ROLE_PORTALS.filter((r) => r.slug !== "admin");
  const hasLiveMetrics = Boolean(
    impact &&
      (impact.live_metrics.rescued_kg > 0 ||
        impact.registered_organizations > 0 ||
        impact.live_metrics.completed_deliveries > 0)
  );

  return (
    <div id="home" className="min-h-screen flex flex-col bg-[#F8FAF5] text-[#202923]">
      {/* Dark Charcoal Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#202923]/92 backdrop-blur-md text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="#home" className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#344B3C] border border-white/12">
              <Leaf className="h-4 w-4 text-[#A3D65C]" strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <span className="block text-[15px] font-semibold tracking-tight text-white truncate">
                SurplusConnect AI
              </span>
              <span className="block text-[11px] font-normal text-[#96A69C] truncate">
                Intelligent Surplus Redistribution
              </span>
            </div>
          </Link>

          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-6">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="relative py-1 text-[13px] font-medium text-white/80 hover:text-[#A3D65C] transition-colors after:absolute after:bottom-0 after:left-0 after:h-[1.5px] after:w-0 after:bg-[#A3D65C] after:transition-all hover:after:w-full"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="hidden lg:flex items-center gap-2.5 shrink-0">
            {user ? (
              <>
                <Link href={ROLE_DASHBOARD_PATH[user.role]}>
                  <Button
                    size="sm"
                    className="bg-[#A3D65C] text-[#202923] hover:bg-[#EAF4D9] font-semibold"
                  >
                    Open Workspace <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </Button>
                </Link>
                <button
                  type="button"
                  onClick={logout}
                  aria-label="Sign out"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs font-medium text-white/90 hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.6} />
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/tour"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#A3D65C]/40 bg-[#A3D65C]/10 px-3.5 text-[13px] font-medium text-[#EAF4D9] hover:border-[#A3D65C]/75 hover:bg-[#A3D65C]/20 transition-colors"
                >
                  <Compass className="h-3.5 w-3.5 text-[#A3D65C]" strokeWidth={1.75} />
                  Take a Tour
                </Link>
                <Link
                  href="/login"
                  className="inline-flex min-h-9 items-center rounded-lg px-3.5 text-[13px] font-medium text-white/85 hover:text-white hover:bg-white/5 transition-colors"
                >
                  Sign In
                </Link>
                <a
                  href="#join"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#A3D65C] px-4 text-[13px] font-semibold text-[#202923] hover:bg-[#B4E070] transition-colors"
                >
                  Get Started
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </a>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileMenuOpen}
            className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-[#2A372F] text-white hover:border-[#A3D65C]/50 transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? (
              <X className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <Menu className="h-4 w-4" strokeWidth={1.75} />
            )}
          </button>
        </div>

        {mobileMenuOpen ? (
          <div className="lg:hidden border-t border-white/10 bg-[#202923] px-4 py-4 space-y-3">
            <nav aria-label="Mobile navigation" className="grid gap-1">
              {NAV_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-white/85 hover:bg-[#344B3C]/50 hover:text-[#A3D65C] transition-colors"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            <div className="flex flex-col gap-2 border-t border-white/10 pt-3">
              {user ? (
                <>
                  <Link
                    href={ROLE_DASHBOARD_PATH[user.role]}
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[#A3D65C] px-4 text-sm font-semibold text-[#202923]"
                  >
                    Open Workspace
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      logout();
                    }}
                    className="inline-flex min-h-10 items-center justify-center rounded-lg border border-white/20 px-4 text-sm font-medium text-white"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/tour"
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#A3D65C]/45 bg-[#A3D65C]/12 px-4 text-sm font-medium text-[#EAF4D9]"
                  >
                    <Compass className="h-4 w-4 text-[#A3D65C]" strokeWidth={1.75} />
                    Take a Tour
                  </Link>
                  <Link
                    href="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex min-h-10 items-center justify-center rounded-lg border border-white/20 px-4 text-sm font-medium text-white"
                  >
                    Sign In
                  </Link>
                  <a
                    href="#join"
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[#A3D65C] px-4 text-sm font-semibold text-[#202923]"
                  >
                    Get Started
                  </a>
                </>
              )}
            </div>
          </div>
        ) : null}
      </header>

      <main className="flex-1">
        {/* Hero Section — Charcoal Base + Restrained Ambient Layers */}
        <section className="relative overflow-hidden bg-[#202923] text-white">
          <AmbientHeroBackdrop />

          <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 sm:py-18 lg:grid-cols-12 lg:gap-12 lg:py-22">
            {/* Hero Left */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="min-w-0 lg:col-span-6 space-y-6"
            >
              <div className="flex items-center gap-2 text-xs font-medium tracking-[0.04em] text-[#9FB0A5]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#A3D65C] shrink-0" />
                <span>Food · Essentials · Inventory · Impact</span>
              </div>

              <h1 className="text-[2.25rem] font-semibold tracking-[-0.03em] text-white sm:text-[3.125rem] leading-[1.12]">
                <span className="text-[#A3D65C]">Make surplus useful.</span>{" "}
                Connect resources with communities.
              </h1>

              <p className="max-w-lg text-base font-normal text-[#B3C0B7] sm:text-[1.0625rem] leading-relaxed">
                Turn excess inventory into meaningful impact through intelligent
                matching and coordinated delivery.
              </p>

              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center pt-1">
                <a
                  href="#join"
                  className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#A3D65C] px-5 py-2.5 text-sm font-semibold text-[#202923] hover:bg-[#B4E070] transition-colors"
                >
                  <span>Get Started</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                </a>
                <Link
                  href="/tour"
                  className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-lg border border-[#A3D65C]/45 bg-[#A3D65C]/12 px-5 py-2.5 text-sm font-semibold text-[#EAF4D9] hover:border-[#A3D65C]/75 hover:bg-[#A3D65C]/20 transition-colors"
                >
                  <Compass className="h-4 w-4 text-[#A3D65C]" strokeWidth={1.75} />
                  <span>Take a Tour</span>
                </Link>
                <a
                  href="#how-it-works"
                  className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center rounded-lg border border-white/18 bg-white/[0.03] px-5 py-2.5 text-sm font-medium text-white hover:border-white/30 hover:bg-white/[0.07] transition-colors"
                >
                  Explore How It Works
                </a>
              </div>

              {/* Quiet Key Highlights */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-white/10 pt-5 text-xs">
                <div>
                  <div className="font-medium text-[#E8EEEA]">Safety validation</div>
                  <div className="text-[#8E9D94] mt-0.5 font-normal">
                    Shelf-life &amp; storage rules
                  </div>
                </div>
                <div>
                  <div className="font-medium text-[#E8EEEA]">Split allocation</div>
                  <div className="text-[#8E9D94] mt-0.5 font-normal">
                    Exact lot distribution
                  </div>
                </div>
                <div>
                  <div className="font-medium text-[#E8EEEA]">Tracked dispatch</div>
                  <div className="text-[#8E9D94] mt-0.5 font-normal">
                    Road routing &amp; PayPal support
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Hero Right — Refined Product Pipeline Visualization */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.06 }}
              className="min-w-0 lg:col-span-6"
            >
              <RedistributionWorkflowViz />
            </motion.div>
          </div>
        </section>

        {/* Section A — The Problem (Warm Light Background) */}
        <section
          id="problem"
          aria-labelledby="problem-heading"
          className="bg-[#F8FAF5] text-[#202923]"
        >
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-18">
            <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
              <div className="min-w-0 lg:col-span-5 space-y-5">
                <div className="text-xs font-medium text-[#344B3C]">The Challenge</div>
                <h2
                  id="problem-heading"
                  className="text-2xl font-semibold tracking-[-0.025em] text-[#202923] sm:text-4xl leading-[1.18]"
                >
                  Edible surplus sits idle while local organizations operate below capacity.
                </h2>
                <p className="text-sm sm:text-[15px] font-normal text-[#68756D] leading-relaxed">
                  Supermarkets, bakeries, restaurants, and distributors lose usable inventory every week due to tight expiry windows, fragmented recipient outreach, and missing transport funding.
                </p>
                <div className="space-y-3 pt-1">
                  {[
                    {
                      title: "Time-sensitive inventory losses",
                      body: "Perishable goods expire quickly when businesses lack instant visibility into verified nearby demand.",
                    },
                    {
                      title: "Disconnected logistics & storage",
                      body: "Chilled and frozen batches require matched cold-chain storage capacity and verified courier handoffs.",
                    },
                  ].map((pt) => (
                    <div
                      key={pt.title}
                      className="rounded-xl border border-[#DFE6DC] bg-white p-4"
                    >
                      <div className="text-sm font-medium text-[#202923]">{pt.title}</div>
                      <p className="mt-1 text-xs font-normal text-[#68756D] leading-relaxed">
                        {pt.body}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="min-w-0 lg:col-span-7 grid gap-4 sm:grid-cols-12">
                <div className="sm:col-span-7 relative h-72 sm:h-96 overflow-hidden rounded-2xl border border-[#DFE6DC] bg-[#202923]">
                  <Image
                    src="/media/grocery-produce.jpg"
                    alt="Fresh produce stocked on supermarket shelves"
                    fill
                    sizes="(max-width: 768px) 100vw, 45vw"
                    className="object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#202923]/85 via-[#202923]/15 to-transparent" />
                  <div className="absolute bottom-4 left-4 right-4 text-white">
                    <div className="text-[11px] font-medium text-[#A3D65C]">
                      Retail &amp; produce
                    </div>
                    <div className="mt-1 text-sm font-medium leading-snug">
                      High-quality perishables require rapid coordination before shelf-life closes.
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-5 grid gap-4">
                  <div className="relative h-44 sm:h-[184px] overflow-hidden rounded-2xl border border-[#DFE6DC] bg-[#202923]">
                    <Image
                      src="/media/bakery-trays.jpg"
                      alt="Fresh bakery bread loaves on kitchen counter"
                      fill
                      sizes="(max-width: 768px) 100vw, 28vw"
                      className="object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#202923]/80 via-transparent to-transparent" />
                    <div className="absolute bottom-3 left-3.5 right-3.5 text-white text-xs font-medium">
                      Daily commercial bakery batches
                    </div>
                  </div>

                  <div className="relative h-44 sm:h-[184px] overflow-hidden rounded-2xl border border-[#DFE6DC] bg-[#202923]">
                    <Image
                      src="/media/warehouse-shelves.jpg"
                      alt="Warehouse distribution staff inspecting boxed goods on storage shelves"
                      fill
                      sizes="(max-width: 768px) 100vw, 28vw"
                      className="object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#202923]/80 via-transparent to-transparent" />
                    <div className="absolute bottom-3 left-3.5 right-3.5 text-white text-xs font-medium">
                      Wholesale &amp; dry bulk storage
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section B — How It Works (Dark Forest/Charcoal) */}
        <section
          id="how-it-works"
          aria-labelledby="how-heading"
          className="relative overflow-hidden border-y border-white/10 bg-[#202923] text-white"
        >
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-18 space-y-10">
            <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
              <div className="min-w-0 lg:col-span-6 space-y-3">
                <div className="text-xs font-medium text-[#A3D65C]">How It Works</div>
                <h2
                  id="how-heading"
                  className="text-2xl font-semibold tracking-[-0.025em] text-white sm:text-4xl leading-[1.18]"
                >
                  Four coordinated stages from{" "}
                  <span className="text-[#A3D65C]">surplus batch</span> to community kitchen
                </h2>
                <p className="text-sm sm:text-[15px] font-normal text-[#B3C0B7] leading-relaxed">
                  Every lot progresses through automated safety verification, smart recipient sizing, and tracked delivery sign-off.
                </p>
              </div>

              <div
                ref={videoContainerRef}
                className="min-w-0 lg:col-span-6 relative overflow-hidden rounded-2xl border border-white/12 bg-[#161D19] aspect-video"
              >
                {allowVideoPlayback ? (
                  <video
                    ref={videoRef}
                    src="/media/food-bank-operations.webm#t=3"
                    poster="/media/volunteers-packing.jpg"
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      if (v.currentTime < 2.5 && v.duration > 4) {
                        v.currentTime = 3;
                      }
                    }}
                    aria-label="Community food bank packing and distribution footage"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Image
                    src="/media/volunteers-packing.jpg"
                    alt="Volunteers packing fresh food boxes for community redistribution"
                    fill
                    sizes="(max-width: 768px) 100vw, 48vw"
                    className="object-cover"
                  />
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#202923]/80 via-transparent to-transparent" />
                <div className="pointer-events-none absolute bottom-3.5 left-4 right-4 text-white">
                  <div className="text-[11px] font-medium text-[#A3D65C]">
                    Real-world redistribution
                  </div>
                  <div className="text-xs font-normal text-[#DCE6DF]">
                    Coordinated packing, cold-chain transit &amp; community intake
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {HOW_IT_WORKS_STAGES.map((stage) => {
                const Icon = stage.icon;
                return (
                  <div
                    key={stage.step}
                    className="flex flex-col overflow-hidden rounded-xl border border-white/12 bg-[#25312A] transition-colors hover:border-white/25"
                  >
                    <div className="relative h-36 w-full bg-[#1A221D]">
                      <Image
                        src={stage.image}
                        alt={stage.alt}
                        fill
                        sizes="(max-width: 640px) 100vw, 25vw"
                        className="object-cover"
                      />
                    </div>
                    <div className="p-5 flex-1 flex flex-col gap-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Icon className="h-4 w-4 text-[#A3D65C]" strokeWidth={1.6} />
                          <h3 className="text-[15px] font-semibold text-white">
                            {stage.title}
                          </h3>
                        </div>
                        <span className="font-mono text-xs font-medium text-[#8E9D94]">
                          {stage.step}
                        </span>
                      </div>
                      <p className="text-xs sm:text-[13px] font-normal text-[#B3C0B7] leading-relaxed">
                        {stage.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Section C — Platform Features (Warm Light Background) */}
        <section
          id="features"
          aria-labelledby="features-heading"
          className="bg-[#F8FAF5] text-[#202923]"
        >
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-18 space-y-10">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-medium text-[#344B3C]">Platform Capabilities</div>
              <h2
                id="features-heading"
                className="text-2xl font-semibold tracking-[-0.025em] text-[#202923] sm:text-4xl leading-[1.18]"
              >
                Built for safe, accountable surplus logistics
              </h2>
              <p className="text-sm sm:text-[15px] font-normal text-[#68756D]">
                Every capability shown below runs directly against authenticated platform APIs, geospatial routing, and database persistence controls.
              </p>
            </div>

            <div className="grid gap-5 lg:grid-cols-12">
              <Card className="min-w-0 lg:col-span-5 overflow-hidden p-0 flex flex-col">
                <div className="relative min-h-64 flex-1 w-full">
                  <Image
                    src="/media/produce-market.jpg"
                    alt="Fresh vegetables arranged in crates ready for matching"
                    fill
                    sizes="(max-width: 1024px) 100vw, 40vw"
                    className="object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#202923]/70 via-transparent to-transparent" />
                  <div className="absolute bottom-3.5 left-4 right-4 text-xs font-medium text-[#EAF4D9]">
                    Ambient · Refrigerated 0–4°C · Frozen -18°C
                  </div>
                </div>
                <div className="p-5 space-y-1.5 bg-white">
                  <h3 className="text-base font-semibold text-[#202923]">
                    Safety-first allocation &amp; radius expansion
                  </h3>
                  <p className="text-sm font-normal text-[#68756D] leading-relaxed">
                    Matches perishable categories to recipients with verified matching storage facilities, automatically expanding from 10 km up to 75 km when needed.
                  </p>
                </div>
              </Card>

              <div className="min-w-0 lg:col-span-7 grid gap-4 sm:grid-cols-2">
                {PLATFORM_FEATURES.map((feat, idx) => {
                  const Icon = feat.icon;
                  const isLast = idx === PLATFORM_FEATURES.length - 1;
                  return (
                    <Card
                      key={feat.title}
                      className={`p-5 transition-colors hover:border-[#344B3C]/60 ${
                        isLast
                          ? "sm:col-span-2 flex flex-col sm:flex-row sm:items-center gap-4"
                          : "space-y-2.5"
                      }`}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EAF4D9] text-[#344B3C]">
                        <Icon className="h-4 w-4" strokeWidth={1.6} />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h3 className="text-[15px] font-semibold text-[#202923]">
                            {feat.title}
                          </h3>
                          <span className="text-[11px] font-normal text-[#68756D]">
                            {feat.meta}
                          </span>
                        </div>
                        <p className="mt-1 text-xs sm:text-[13px] font-normal text-[#68756D] leading-relaxed">
                          {feat.description}
                        </p>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Section D — Impact (Dark Charcoal + Lime Highlights) */}
        <section
          id="impact"
          aria-labelledby="impact-heading"
          className="border-y border-white/10 bg-[#1B231E] text-white"
        >
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-18 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-[#A3D65C]">Measurable Impact</div>
                <h2
                  id="impact-heading"
                  className="mt-1.5 text-2xl font-semibold tracking-[-0.025em] text-white sm:text-3xl"
                >
                  Transparent redistribution outcomes
                </h2>
                <p className="mt-1 text-sm font-normal text-[#B3C0B7]">
                  {hasLiveMetrics
                    ? "Numbers below reflect live verified records queried from the platform backend."
                    : "Counters initialize dynamically as businesses list lots and deliveries confirm."}
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A3D65C]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#A3D65C]" />
                {hasLiveMetrics ? "Live database metrics" : "Awaiting verified activity"}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-white/10 bg-[#232D27] p-6 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-normal text-[#B3C0B7]">
                    Surplus resources redirected
                  </div>
                  <div className="mt-1.5 text-3xl font-semibold tabular-nums tracking-tight text-[#A3D65C]">
                    {impactLoading ? (
                      "..."
                    ) : (
                      <AnimatedCounter
                        value={impact?.live_metrics.rescued_kg ?? 0}
                        suffix=" kg"
                        decimals={impact && impact.live_metrics.rescued_kg % 1 !== 0 ? 1 : 0}
                      />
                    )}
                  </div>
                  <div className="mt-1 text-xs font-normal text-[#8E9D94]">
                    {impact && impact.live_metrics.meals_equivalent > 0
                      ? `Approx. ${impact.live_metrics.meals_equivalent.toLocaleString()} meal equivalents`
                      : "Measured from confirmed dropoffs"}
                  </div>
                </div>
                <Package className="h-5 w-5 text-[#A3D65C] shrink-0" strokeWidth={1.6} />
              </div>

              <div className="rounded-xl border border-white/10 bg-[#232D27] p-6 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-normal text-[#B3C0B7]">
                    Organizations supported
                  </div>
                  <div className="mt-1.5 text-3xl font-semibold tabular-nums tracking-tight text-white">
                    {impactLoading ? (
                      "..."
                    ) : (
                      <AnimatedCounter value={impact?.registered_organizations ?? 0} />
                    )}
                  </div>
                  <div className="mt-1 text-xs font-normal text-[#8E9D94]">
                    Verified community organizations
                  </div>
                </div>
                <HeartHandshake className="h-5 w-5 text-[#A3D65C] shrink-0" strokeWidth={1.6} />
              </div>

              <div className="rounded-xl border border-white/10 bg-[#232D27] p-6 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-normal text-[#B3C0B7]">
                    Successful deliveries
                  </div>
                  <div className="mt-1.5 text-3xl font-semibold tabular-nums tracking-tight text-white">
                    {impactLoading ? (
                      "..."
                    ) : (
                      <AnimatedCounter value={impact?.live_metrics.completed_deliveries ?? 0} />
                    )}
                  </div>
                  <div className="mt-1 text-xs font-normal text-[#8E9D94]">
                    Completed pickups with POD confirmation
                  </div>
                </div>
                <Truck className="h-5 w-5 text-[#A3D65C] shrink-0" strokeWidth={1.6} />
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-12 items-center">
              <div className="min-w-0 lg:col-span-8 rounded-xl border border-white/10 bg-[#232D27] p-5 sm:p-6">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[15px] font-semibold text-white">
                      Listed surplus volume by category
                    </h3>
                    <p className="text-xs font-normal text-[#8E9D94]">
                      Live distribution across registered food and grocery inventory batches
                    </p>
                  </div>
                  <CheckCircle2 className="h-4 w-4 text-[#A3D65C]" strokeWidth={1.6} />
                </div>
                <CategoryBreakdownChart
                  variant="dark"
                  data={impact?.category_breakdown || []}
                />
              </div>

              <div className="min-w-0 lg:col-span-4 relative h-72 overflow-hidden rounded-2xl border border-white/12 bg-[#202923]">
                <Image
                  src="/media/fresh-vegetables.jpg"
                  alt="Assorted fresh tomatoes, mushrooms, and vegetables rescued from surplus supply"
                  fill
                  sizes="(max-width: 1024px) 100vw, 33vw"
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#202923]/90 via-[#202923]/25 to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 text-white space-y-1">
                  <div className="text-[11px] font-medium text-[#A3D65C]">
                    Verified resource recovery
                  </div>
                  <p className="text-sm font-normal leading-snug text-[#EAF4D9]">
                    Supporting supermarkets, caterers, and recipient kitchens on one auditable ledger.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section E — Join the Network (Warm Light Background) */}
        <section
          id="join"
          aria-labelledby="join-heading"
          className="bg-[#F8FAF5] text-[#202923]"
        >
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-18">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-medium text-[#344B3C]">Role-Based Portals</div>
              <h2
                id="join-heading"
                className="text-2xl font-semibold tracking-[-0.025em] text-[#202923] sm:text-4xl leading-[1.18]"
              >
                Join the SurplusConnect AI Network
              </h2>
              <p className="text-sm sm:text-[15px] font-normal text-[#68756D]">
                Select your organization role to create an account or sign in to your dedicated operational workspace.
              </p>
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {publicRoles.map((portal) => {
                const Icon = ROLE_ICONS[portal.slug];
                return (
                  <Card
                    key={portal.slug}
                    className="flex flex-col justify-between gap-6 p-6 hover:border-[#344B3C]/65 transition-colors"
                  >
                    <div className="space-y-3.5">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EAF4D9] text-[#344B3C]">
                        <Icon className="h-5 w-5" strokeWidth={1.6} />
                      </span>
                      <div>
                        <h3 className="text-[15px] font-semibold text-[#202923]">
                          {portal.title}
                        </h3>
                        <p className="mt-1.5 text-sm font-normal text-[#68756D] leading-relaxed">
                          {portal.description}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-[#DFE6DC]">
                      <Link href={portal.registerPath || portal.loginPath} className="block">
                        <Button className="w-full justify-between" variant="primary" size="sm">
                          <span>Register Account</span>
                          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </Button>
                      </Link>
                      <Link href={portal.loginPath} className="block">
                        <Button className="w-full" variant="outline" size="sm">
                          Sign In
                        </Button>
                      </Link>
                    </div>
                  </Card>
                );
              })}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DFE6DC] bg-white px-5 py-3.5 text-xs text-[#68756D]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#344B3C] shrink-0" strokeWidth={1.6} />
                <span>
                  <span className="font-medium text-[#202923]">
                    Administrator Login – Restricted Access:
                  </span>{" "}
                  Platform governance accounts are provisioned by authorized administrators only.
                </span>
              </div>
              <Link
                href="/login/admin"
                className="inline-flex items-center gap-1.5 font-medium text-[#344B3C] hover:text-[#202923] transition-colors whitespace-nowrap"
              >
                <span>Administrator Sign In</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#DFE6DC] bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5 max-w-md">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#344B3C] text-white">
                  <Leaf className="h-4 w-4 text-[#A3D65C]" strokeWidth={1.75} />
                </span>
                <span className="text-sm font-semibold text-[#202923]">
                  SurplusConnect AI
                </span>
              </div>
              <p className="text-xs font-normal text-[#68756D] leading-relaxed">
                An intelligent surplus redistribution and resource coordination platform.
              </p>
            </div>

            <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-5 text-xs font-medium text-[#68756D]">
              <a href="#problem" className="hover:text-[#344B3C] transition-colors">
                The Problem
              </a>
              <a href="#how-it-works" className="hover:text-[#344B3C] transition-colors">
                How It Works
              </a>
              <a href="#features" className="hover:text-[#344B3C] transition-colors">
                Features
              </a>
              <Link href="/tour" className="hover:text-[#344B3C] transition-colors">
                Surplus Tour
              </Link>
              <Link href="/login" className="hover:text-[#344B3C] transition-colors">
                Sign In
              </Link>
              <Link href="/register" className="hover:text-[#344B3C] transition-colors">
                Get Started
              </Link>
            </nav>
          </div>

          <div className="mt-6 border-t border-[#DFE6DC] pt-4 flex flex-wrap items-center justify-between gap-2 text-xs font-normal text-[#68756D]">
            <span>© 2026 SurplusConnect AI. All rights reserved.</span>
            <span>Photography via Pexels · Redistribution footage courtesy USDA Food &amp; Nutrition Service (Public Domain)</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
