"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  Boxes,
  Building2,
  CheckCircle2,
  Clock,
  Compass,
  CreditCard,
  GitBranch,
  HeartHandshake,
  Leaf,
  MapPin,
  Package,
  Play,
  ShieldCheck,
  Sparkles,
  ThermometerSnowflake,
  Truck,
  X,
} from "lucide-react";
import { BusinessAmbientBackdrop } from "@/components/business/BusinessAmbientBackdrop";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { Button, Card, ProgressBar, StatusIndicator } from "@/components/ui/primitives";
import {
  TOUR_AI_STANDARD_STEPS,
  TOUR_DELIVERY_STAGES,
  TOUR_DEMO_INVENTORY,
  TOUR_DEMO_RECIPIENT,
  TOUR_FALLBACK_STEPS,
  TOUR_ILLUSTRATIVE_IMPACT,
  TOUR_SECTIONS,
  TOUR_SPONSOR_SAMPLE,
} from "@/lib/tour-demo-data";

export function SurplusTourExperience() {
  const prefersReduced = useReducedMotion();
  const [stepIndex, setStepIndex] = useState(0); // 0..7 corresponding to Sections 1..8
  const [sampleLotOpen, setSampleLotOpen] = useState(false);
  const [acceptedSampleIds, setAcceptedSampleIds] = useState<string[]>([]);
  const [fallbackPreview, setFallbackPreview] = useState(false);
  const [deliveryStageIdx, setDeliveryStageIdx] = useState(2);
  const [simulatedSponsorUsd, setSimulatedSponsorUsd] = useState<number>(
    TOUR_SPONSOR_SAMPLE.currentFundedUsd
  );

  const currentSection = TOUR_SECTIONS[stepIndex];
  const progressPct = Math.round(((stepIndex + 1) / TOUR_SECTIONS.length) * 100);

  const goNext = () => setStepIndex((prev) => Math.min(TOUR_SECTIONS.length - 1, prev + 1));
  const goPrev = () => setStepIndex((prev) => Math.max(0, prev - 1));
  const skipToEnd = () => setStepIndex(TOUR_SECTIONS.length - 1);

  return (
    <div className="relative min-h-screen flex flex-col bg-[#F5F3EA] text-[#172F28]">
      <BusinessAmbientBackdrop />

      {/* Tour Top Navigation & Progress Header */}
      <header className="sticky top-0 z-30 border-b border-[#245443]/35 bg-[#172F28] text-white shadow-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="flex items-center gap-2.5 shrink-0">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#245443] ring-1 ring-[#B6DC76]/45">
                <Leaf className="h-5 w-5 text-[#B6DC76]" />
              </span>
              <span className="hidden sm:block text-sm font-bold text-white">
                SurplusConnect AI
              </span>
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B6DC76]/40 bg-[#B6DC76]/15 px-3 py-0.5 text-[11px] font-semibold text-[#B6DC76]">
              <Compass className="h-3.5 w-3.5" />
              Surplus Tour · Step {stepIndex + 1} of {TOUR_SECTIONS.length}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={skipToEnd}
              className="hidden sm:inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-medium text-[#F5F3EA]/80 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              Skip Tour
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/8 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
            >
              <X className="h-3.5 w-3.5" />
              Exit Tour
            </Link>
          </div>
        </div>

        {/* Continuous Progress Bar */}
        <div className="h-1 w-full bg-white/10">
          <div
            className="h-full bg-[#B6DC76] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 space-y-6">
        {/* Clickable Section Jump Pills */}
        <nav
          aria-label="Tour Sections"
          className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#DFDAC8] bg-white/90 p-2 shadow-2xs"
        >
          {TOUR_SECTIONS.map((sec, idx) => {
            const active = idx === stepIndex;
            const visited = idx < stepIndex;
            return (
              <button
                key={sec.key}
                type="button"
                onClick={() => setStepIndex(idx)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? "bg-[#172F28] text-[#B6DC76] shadow-xs"
                    : visited
                    ? "bg-[#EAF4D9] text-[#245443] hover:bg-[#dfeec7]"
                    : "text-[#52635B] hover:bg-[#FAF8F2] hover:text-[#172F28]"
                }`}
              >
                <span>{sec.id}.</span>
                <span>{sec.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Clear Public Tour Isolation Notice */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#CFE0D5] bg-[#EAF4D9]/55 px-4 py-2 text-xs text-[#245443]">
          <span className="font-medium">
            Public Guided Preview — No account required. Sample items shown here use isolated demonstration fixtures, never live customer records.
          </span>
          <span className="font-semibold text-[#172F28]">{currentSection.label}</span>
        </div>

        {/* Section Content Card */}
        <motion.div
          key={currentSection.key}
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
        >
          {/* SECTION 1 – INTRODUCTION */}
          {stepIndex === 0 ? (
            <Card className="overflow-hidden border-[#DFDAC8] bg-white p-0 shadow-md">
              <div className="grid lg:grid-cols-12">
                <div className="lg:col-span-6 bg-gradient-to-br from-[#172F28] via-[#1C3B31] to-[#245443] p-6 sm:p-9 text-white flex flex-col justify-between gap-6">
                  <div className="space-y-4">
                    <span className="inline-flex items-center gap-2 rounded-full bg-[#B6DC76]/20 px-3 py-1 text-xs font-semibold text-[#B6DC76]">
                      <Sparkles className="h-3.5 w-3.5" />
                      Interactive Platform Walkthrough
                    </span>
                    <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
                      See How SurplusConnect AI Works
                    </h1>
                    <p className="text-sm sm:text-base text-[#F5F3EA]/85 leading-relaxed">
                      Explore how businesses, community organizations and delivery partners work together to reduce food waste.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <Button
                      size="lg"
                      onClick={goNext}
                      className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]"
                    >
                      <Play className="h-4 w-4" />
                      Start Tour
                    </Button>
                    <Button
                      size="lg"
                      variant="outline"
                      onClick={skipToEnd}
                      className="border-white/25 bg-white/10 text-white hover:bg-white/20"
                    >
                      Skip Tour
                    </Button>
                  </div>
                </div>

                <div className="lg:col-span-6 p-6 sm:p-8 bg-[#FAF8F2] space-y-5 flex flex-col justify-center">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#245443]">
                    End-to-End Redistribution Cycle (Illustrative)
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      {
                        icon: Building2,
                        title: "1. Business Lists Food",
                        detail: "Add surplus food, photos & expiry details",
                      },
                      {
                        icon: Sparkles,
                        title: "2. AI Matches Safely",
                        detail: "Checks safety, storage & radius fit",
                      },
                      {
                        icon: HeartHandshake,
                        title: "3. NGOs Receive",
                        detail: "Confirm quantities & delivery funding",
                      },
                      {
                        icon: Truck,
                        title: "4. Couriers Deliver",
                        detail: "Track route & sign handover receipt",
                      },
                    ].map((node, i) => {
                      const Icon = node.icon;
                      return (
                        <motion.div
                          key={node.title}
                          initial={prefersReduced ? false : { opacity: 0, scale: 0.96 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ delay: i * 0.08 }}
                          className="rounded-2xl border border-[#DFDAC8] bg-white p-4 space-y-2 shadow-2xs"
                        >
                          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF4D9] text-[#245443]">
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="text-sm font-semibold text-[#172F28]">
                            {node.title}
                          </div>
                          <p className="text-xs text-[#52635B]">{node.detail}</p>
                        </motion.div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </Card>
          ) : null}

          {/* SECTION 2 – BUSINESS / DONOR */}
          {stepIndex === 1 ? (
            <Card className="border-[#DFDAC8] bg-white p-6 sm:p-8 space-y-6">
              <div className="grid gap-8 lg:grid-cols-12 items-start">
                <div className="lg:col-span-6 space-y-4">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF4D9] px-3 py-1 text-xs font-semibold text-[#245443]">
                    <Building2 className="h-3.5 w-3.5" />
                    For Restaurants, Bakeries &amp; Stores
                  </span>
                  <h2 className="text-2xl font-bold text-[#172F28]">
                    Turn Unsold Inventory into Community Meals
                  </h2>
                  <p className="text-sm text-[#52635B]">
                    Businesses manage surplus inventory from pickup setup through final proof of delivery.
                  </p>
                  <ul className="space-y-2.5 text-sm text-[#172F28]">
                    {[
                      "Register a business with PIN-code & map verification",
                      "Add surplus inventory with quantity & storage requirements",
                      "Upload food images or capture directly with your camera",
                      "Enter accurate expiry hours and condition notes",
                      "Verify food safety checks automatically before matching",
                      "Discover nearby verified recipient organizations on the map",
                      "Track every donation, pickup, and completed delivery",
                    ].map((pt) => (
                      <li key={pt} className="flex items-start gap-2.5">
                        <CheckCircle2 className="h-4 w-4 text-[#49A078] shrink-0 mt-0.5" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Interactive Sample Inventory Card */}
                <div className="lg:col-span-6 space-y-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#52635B]">
                    Interactive Sample Inventory Card (Click to Inspect)
                  </div>
                  <div className="rounded-2xl border border-[#49A078]/60 bg-[#FAF8F2] p-5 space-y-4 shadow-sm">
                    <div className="flex items-start gap-4">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={TOUR_DEMO_INVENTORY.image}
                        alt={TOUR_DEMO_INVENTORY.title}
                        className="h-20 w-24 shrink-0 rounded-xl border border-[#DFDAC8] object-cover"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <StatusIndicator label="Demo Sample" tone="info" />
                          <StatusIndicator
                            label={TOUR_DEMO_INVENTORY.expiryLabel}
                            tone="warning"
                          />
                        </div>
                        <h3 className="text-base font-bold text-[#172F28]">
                          {TOUR_DEMO_INVENTORY.title}
                        </h3>
                        <p className="text-xs text-[#52635B]">
                          {TOUR_DEMO_INVENTORY.businessName} •{" "}
                          {TOUR_DEMO_INVENTORY.locationLabel}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-white p-3 text-xs border border-[#E3DFD0]">
                      <div>
                        <span className="text-[#52635B] block">Quantity</span>
                        <strong className="text-[#172F28]">
                          {TOUR_DEMO_INVENTORY.quantityKg} kg
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#52635B] block">Category</span>
                        <strong className="text-[#172F28]">
                          {TOUR_DEMO_INVENTORY.category}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#52635B] block">Storage</span>
                        <strong className="text-[#172F28]">Refrigerated</strong>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#245443]">
                        <ShieldCheck className="h-4 w-4 text-[#49A078]" />
                        {TOUR_DEMO_INVENTORY.safetyStatus}
                      </span>
                      <Button
                        size="sm"
                        onClick={() => setSampleLotOpen(true)}
                      >
                        Inspect Sample Details
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          ) : null}

          {/* SECTION 3 – RECIPIENT ORGANIZATION */}
          {stepIndex === 2 ? (
            <Card className="border-[#DFDAC8] bg-white p-6 sm:p-8 space-y-6">
              <div className="grid gap-8 lg:grid-cols-12 items-start">
                <div className="lg:col-span-5 space-y-4">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF4D9] px-3 py-1 text-xs font-semibold text-[#245443]">
                    <HeartHandshake className="h-3.5 w-3.5" />
                    For NGOs, Shelters &amp; Community Kitchens
                  </span>
                  <h2 className="text-2xl font-bold text-[#172F28]">
                    Receive Right-Sized Food That Fits Your Kitchen
                  </h2>
                  <ul className="space-y-2.5 text-sm text-[#172F28]">
                    {[
                      "Register an organization & set daily receiving capacity",
                      "Declare ambient, refrigerated, or frozen storage capabilities",
                      "Search nearby available surplus & discover local donors",
                      "Submit direct quantity requests tailored to beneficiary needs",
                      "Accept matched donations & choose delivery funding support",
                      "Schedule collections and confirm arrival condition",
                    ].map((pt) => (
                      <li key={pt} className="flex items-start gap-2.5">
                        <CheckCircle2 className="h-4 w-4 text-[#49A078] shrink-0 mt-0.5" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Attractive Interactive Recipient Dashboard Preview */}
                <div className="lg:col-span-7 rounded-2xl border border-[#DFDAC8] bg-[#FAF8F2] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3DFD0] pb-3">
                    <div>
                      <div className="text-sm font-bold text-[#172F28]">
                        {TOUR_DEMO_RECIPIENT.organizationName}
                      </div>
                      <div className="text-xs text-[#52635B]">
                        {TOUR_DEMO_RECIPIENT.locationLabel} • Facilities:{" "}
                        {TOUR_DEMO_RECIPIENT.storageFacilities.join(", ")}
                      </div>
                    </div>
                    <StatusIndicator label="Interactive Preview" tone="info" />
                  </div>

                  <ProgressBar
                    value={
                      TOUR_DEMO_RECIPIENT.dailyCapacityKg -
                      TOUR_DEMO_RECIPIENT.openCapacityKg
                    }
                    max={TOUR_DEMO_RECIPIENT.dailyCapacityKg}
                    label="Available Receiving Capacity"
                    sublabel={`${TOUR_DEMO_RECIPIENT.openCapacityKg} kg open of ${TOUR_DEMO_RECIPIENT.dailyCapacityKg} kg/day`}
                  />

                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-[#172F28]">
                      Sample Matched Offers (Try Clicking Accept):
                    </div>
                    {TOUR_DEMO_RECIPIENT.sampleOffers.map((offer) => {
                      const accepted = acceptedSampleIds.includes(offer.id);
                      return (
                        <div
                          key={offer.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DFDAC8] bg-white p-3.5 text-xs"
                        >
                          <div>
                            <div className="font-semibold text-[#172F28]">
                              {offer.title} ({offer.kg} kg)
                            </div>
                            <div className="text-[#52635B]">
                              {offer.donor} • {offer.distanceKm} km away •{" "}
                              {offer.storage} • Match Score {offer.matchScore}/100
                            </div>
                          </div>
                          {accepted ? (
                            <StatusIndicator
                              label="Accepted in Preview"
                              tone="success"
                            />
                          ) : (
                            <Button
                              size="sm"
                              onClick={() =>
                                setAcceptedSampleIds((prev) => [...prev, offer.id])
                              }
                            >
                              Preview Accept
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </Card>
          ) : null}

          {/* SECTION 4 – AI MATCHING & INTELLIGENT FALLBACK */}
          {stepIndex === 3 ? (
            <Card className="border-[#DFDAC8] bg-white p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 max-w-2xl">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF4D9] px-3 py-1 text-xs font-semibold text-[#245443]">
                    <Sparkles className="h-3.5 w-3.5" />
                    AI Matching &amp; Intelligent Fallback
                  </span>
                  <h2 className="text-2xl font-bold text-[#172F28]">
                    How Smart Matching Finds the Best Recipients Safely
                  </h2>
                </div>

                <div className="flex rounded-xl border border-[#DFDAC8] bg-[#FAF8F2] p-1">
                  <button
                    type="button"
                    onClick={() => setFallbackPreview(false)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      !fallbackPreview
                        ? "bg-[#172F28] text-[#B6DC76]"
                        : "text-[#52635B]"
                    }`}
                  >
                    Standard Matching
                  </button>
                  <button
                    type="button"
                    onClick={() => setFallbackPreview(true)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      fallbackPreview
                        ? "bg-[#172F28] text-[#B6DC76]"
                        : "text-[#52635B]"
                    }`}
                  >
                    Intelligent Fallback
                  </button>
                </div>
              </div>

              {!fallbackPreview ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {TOUR_AI_STANDARD_STEPS.map((label, i) => (
                    <div
                      key={label}
                      className="rounded-2xl border border-[#DFDAC8] bg-[#FAF8F2] p-4 space-y-2"
                    >
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#172F28] text-xs font-bold text-[#B6DC76]">
                        {i + 1}
                      </span>
                      <p className="text-xs font-medium text-[#172F28] leading-relaxed">
                        {label}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-amber-300 bg-amber-50/75 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
                    <ShieldCheck className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      <strong>Food Safety Rules Always Come First:</strong> When no nearby organization matches within the primary radius, Fallback Matching expands distance and splits lots across compatible organizations — it <strong>never delays time-sensitive food</strong> waiting for a future match.
                    </span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {TOUR_FALLBACK_STEPS.map((st, idx) => (
                      <div
                        key={st.radius}
                        className="rounded-2xl border border-[#49A078]/45 bg-[#FAF8F2] p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <GitBranch className="h-4 w-4 text-[#245443]" />
                          <span className="text-[10px] font-bold uppercase text-[#49A078]">
                            Step {idx + 1}
                          </span>
                        </div>
                        <div className="text-sm font-bold text-[#172F28]">
                          {st.radius}
                        </div>
                        <p className="text-xs text-[#52635B]">{st.status}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          ) : null}

          {/* SECTION 5 – DELIVERY PARTNERS */}
          {stepIndex === 4 ? (
            <Card className="border-[#DFDAC8] bg-white p-6 sm:p-8 space-y-6">
              <div className="grid gap-8 lg:grid-cols-12 items-center">
                <div className="lg:col-span-6 space-y-4">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF4D9] px-3 py-1 text-xs font-semibold text-[#245443]">
                    <Truck className="h-3.5 w-3.5" />
                    Verified Courier Logistics
                  </span>
                  <h2 className="text-2xl font-bold text-[#172F28]">
                    Coordinated Cold-Chain Pickups &amp; Handovers
                  </h2>
                  <p className="text-sm text-[#52635B]">
                    Verified delivery partners claim open jobs compatible with their vehicle capacity and cold storage, follow live route maps, record temperatures, and capture recipient handover proof.
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    {TOUR_DELIVERY_STAGES.map((st, idx) => (
                      <button
                        key={st.step}
                        type="button"
                        onClick={() => setDeliveryStageIdx(idx)}
                        className={`rounded-xl border p-3 text-left text-xs transition-all cursor-pointer ${
                          idx <= deliveryStageIdx
                            ? "border-[#245443] bg-[#EAF4D9]/65 text-[#172F28]"
                            : "border-[#DFDAC8] bg-[#FAF8F2] text-[#52635B]"
                        }`}
                      >
                        <div className="font-bold">
                          {idx + 1}. {st.step}
                        </div>
                        <div className="mt-0.5 text-[11px] opacity-85">
                          {st.detail}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-6 space-y-4">
                  <div className="relative overflow-hidden rounded-2xl border border-[#245443]/35 bg-gradient-to-br from-[#172F28] to-[#245443] p-5 text-white space-y-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#B6DC76]">
                        Illustrative Delivery Route
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5">
                        <ThermometerSnowflake className="h-3.5 w-3.5 text-[#B6DC76]" />
                        3.2°C Cold-Chain OK
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="rounded-xl bg-white/10 px-3 py-2">
                        <div className="text-[10px] text-[#B6DC76]">Pickup</div>
                        <div className="font-semibold">GreenHarvest (Mylapore)</div>
                      </div>
                      <div className="flex-1 h-1.5 rounded-full bg-white/15 overflow-hidden">
                        <div
                          className="h-full bg-[#B6DC76] transition-all duration-300"
                          style={{
                            width: `${((deliveryStageIdx + 1) / 4) * 100}%`,
                          }}
                        />
                      </div>
                      <div className="rounded-xl bg-white/10 px-3 py-2 text-right">
                        <div className="text-[10px] text-[#B6DC76]">Drop-off</div>
                        <div className="font-semibold">HopeKitchen (Adyar)</div>
                      </div>
                    </div>
                    <p className="text-xs text-[#F5F3EA]/80">
                      Current Stage:{" "}
                      <strong className="text-[#B6DC76]">
                        {TOUR_DELIVERY_STAGES[deliveryStageIdx].step}
                      </strong>{" "}
                      — {TOUR_DELIVERY_STAGES[deliveryStageIdx].detail}
                    </p>
                  </div>
                </div>
              </div>
            </Card>
          ) : null}

          {/* SECTION 6 – SPONSORS */}
          {stepIndex === 5 ? (
            <Card className="border-[#DFDAC8] bg-white p-6 sm:p-8 space-y-6">
              <div className="grid gap-8 lg:grid-cols-12 items-center">
                <div className="lg:col-span-6 space-y-4">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF4D9] px-3 py-1 text-xs font-semibold text-[#245443]">
                    <Award className="h-3.5 w-3.5" />
                    Logistics Sponsorship
                  </span>
                  <h2 className="text-2xl font-bold text-[#172F28]">
                    Fund Transportation So Food Moves Without Delay
                  </h2>
                  <p className="text-sm text-[#52635B]">
                    Sponsors fund delivery transport fees via PayPal Sandbox Orders API when charities cannot self-fund logistics. Payouts release to verified couriers only after confirmed drop-off.
                  </p>
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                    {TOUR_SPONSOR_SAMPLE.disclaimer}
                  </div>
                </div>

                <div className="lg:col-span-6 rounded-2xl border border-[#DFDAC8] bg-[#FAF8F2] p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <StatusIndicator label="Sample Campaign Preview" tone="info" />
                    <span className="text-xs font-semibold text-[#245443]">
                      Est. {TOUR_SPONSOR_SAMPLE.mealsFundedEst} meals
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-[#172F28]">
                    {TOUR_SPONSOR_SAMPLE.campaignTitle}
                  </h3>
                  <p className="text-xs text-[#52635B]">
                    {TOUR_SPONSOR_SAMPLE.routeLabel}
                  </p>
                  <ProgressBar
                    value={simulatedSponsorUsd}
                    max={TOUR_SPONSOR_SAMPLE.targetUsd}
                    label={`$${simulatedSponsorUsd.toFixed(2)} of $${TOUR_SPONSOR_SAMPLE.targetUsd.toFixed(2)} funded`}
                    sublabel={
                      simulatedSponsorUsd >= TOUR_SPONSOR_SAMPLE.targetUsd
                        ? "Sample goal reached!"
                        : `$${(
                            TOUR_SPONSOR_SAMPLE.targetUsd - simulatedSponsorUsd
                          ).toFixed(2)} remaining gap`
                    }
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={simulatedSponsorUsd >= TOUR_SPONSOR_SAMPLE.targetUsd}
                      onClick={() => setSimulatedSponsorUsd(TOUR_SPONSOR_SAMPLE.targetUsd)}
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      Simulate Closing Funding Gap (Preview Only)
                    </Button>
                    {simulatedSponsorUsd > TOUR_SPONSOR_SAMPLE.currentFundedUsd ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setSimulatedSponsorUsd(TOUR_SPONSOR_SAMPLE.currentFundedUsd)
                        }
                      >
                        Reset Sample
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            </Card>
          ) : null}

          {/* SECTION 7 – IMPACT */}
          {stepIndex === 6 ? (
            <Card className="border-[#DFDAC8] bg-[#172F28] text-white p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B6DC76]/20 px-3 py-1 text-xs font-semibold text-[#B6DC76]">
                    <BarChart3 className="h-3.5 w-3.5" />
                    {TOUR_ILLUSTRATIVE_IMPACT.badge}
                  </span>
                  <h2 className="mt-2 text-2xl font-bold text-white">
                    Verified Impact Measurement
                  </h2>
                  <p className="text-sm text-[#F5F3EA]/80">
                    The platform distinguishes funded routes, dispatched weights, and recipient-confirmed deliveries before reporting impact.
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  {
                    label: "Food Redistributed",
                    value: `${TOUR_ILLUSTRATIVE_IMPACT.foodRedistributedKg} kg`,
                  },
                  {
                    label: "Donations Completed",
                    value: String(TOUR_ILLUSTRATIVE_IMPACT.donationsCompleted),
                  },
                  {
                    label: "Organizations Supported",
                    value: String(TOUR_ILLUSTRATIVE_IMPACT.organizationsSupported),
                  },
                  {
                    label: "Deliveries Confirmed",
                    value: String(TOUR_ILLUSTRATIVE_IMPACT.deliveriesCompleted),
                  },
                  {
                    label: "Est. Waste Emissions Avoided",
                    value: `${TOUR_ILLUSTRATIVE_IMPACT.co2eAvoidedKg} kg CO2e`,
                  },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="rounded-2xl border border-white/15 bg-[#245443]/55 p-4 space-y-1"
                  >
                    <div className="text-[11px] font-medium text-[#B6DC76]">
                      {m.label}
                    </div>
                    <div className="text-2xl font-bold text-white">{m.value}</div>
                    <div className="text-[10px] text-[#F5F3EA]/70">
                      Illustrative sample figure
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}

          {/* SECTION 8 – GET STARTED */}
          {stepIndex === 7 ? (
            <Card className="overflow-hidden border-[#DFDAC8] bg-gradient-to-br from-[#172F28] via-[#1C3B31] to-[#245443] text-white p-8 sm:p-12 text-center space-y-6 shadow-lg">
              <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#B6DC76] text-[#172F28]">
                <Leaf className="h-7 w-7" />
              </span>
              <div className="space-y-2 max-w-xl mx-auto">
                <h2 className="text-3xl sm:text-4xl font-bold text-white">
                  Ready to make surplus food count?
                </h2>
                <p className="text-sm sm:text-base text-[#F5F3EA]/85">
                  Create a Business Donor, Recipient Organization, Delivery Partner, or Sponsor account in minutes with PIN-code location verification.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <Link href="/register">
                  <Button
                    size="lg"
                    className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]"
                  >
                    Create an Account
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link href="/login">
                  <Button
                    size="lg"
                    variant="outline"
                    className="border-white/25 bg-white/10 text-white hover:bg-white/20"
                  >
                    Login
                  </Button>
                </Link>
                <Button
                  size="lg"
                  variant="ghost"
                  onClick={() => setStepIndex(0)}
                  className="text-[#F5F3EA] hover:bg-white/10"
                >
                  Restart Tour
                </Button>
              </div>
            </Card>
          ) : null}
        </motion.div>

        {/* Bottom Tour Step Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <Button
            variant="outline"
            disabled={stepIndex === 0}
            onClick={goPrev}
          >
            <ArrowLeft className="h-4 w-4" />
            Previous
          </Button>

          <div className="flex items-center gap-2">
            {stepIndex < TOUR_SECTIONS.length - 1 ? (
              <Button onClick={goNext}>
                Next Section
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Link href="/">
                <Button variant="outline">Back to Home</Button>
              </Link>
            )}
          </div>
        </div>
      </main>

      {/* Sample Inventory Inspection Modal for Section 2 */}
      <ModalDialog
        open={sampleLotOpen}
        onClose={() => setSampleLotOpen(false)}
        title={TOUR_DEMO_INVENTORY.title}
        subtitle={`${TOUR_DEMO_INVENTORY.businessName} • Illustrative Demo Item`}
      >
        <div className="space-y-4 text-xs">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={TOUR_DEMO_INVENTORY.image}
            alt={TOUR_DEMO_INVENTORY.title}
            className="h-44 w-full rounded-xl object-cover border border-[#DFDAC8]"
          />
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#FAF8F2] p-3">
            <div>
              <span className="text-[#52635B] block">Quantity</span>
              <strong className="text-[#172F28]">
                {TOUR_DEMO_INVENTORY.quantityKg} kg ({TOUR_DEMO_INVENTORY.servingsEstimate} servings est.)
              </strong>
            </div>
            <div>
              <span className="text-[#52635B] block">Packaging</span>
              <strong className="text-[#172F28]">
                {TOUR_DEMO_INVENTORY.packaging}
              </strong>
            </div>
            <div>
              <span className="text-[#52635B] block">Storage</span>
              <strong className="text-[#172F28]">
                {TOUR_DEMO_INVENTORY.storageRequirement}
              </strong>
            </div>
            <div>
              <span className="text-[#52635B] block">Safety Status</span>
              <strong className="text-[#245443]">
                {TOUR_DEMO_INVENTORY.safetyStatus}
              </strong>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold text-[#172F28] flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-[#49A078]" />
              Safety &amp; Handling Checks
            </div>
            <ul className="list-disc pl-5 space-y-1 text-[#52635B]">
              {TOUR_DEMO_INVENTORY.safetyNotes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between border-t border-[#E3DFD0] pt-3">
            <span className="inline-flex items-center gap-1 text-[#52635B]">
              <MapPin className="h-3.5 w-3.5 text-[#49A078]" />
              {TOUR_DEMO_INVENTORY.locationLabel}
            </span>
            <Button size="sm" onClick={() => setSampleLotOpen(false)}>
              Close Sample
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}

