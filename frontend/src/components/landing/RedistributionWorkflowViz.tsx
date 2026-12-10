"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { motion, useReducedMotion } from "framer-motion";
import { Cpu, Truck } from "lucide-react";

type PhaseIndex = 0 | 1 | 2 | 3;

const STAGES = ["List", "Match", "Split", "Deliver"] as const;
const DELIVERY_STEPS = ["Allocated", "Picked up", "Delivered"] as const;

/**
 * Editorial SaaS product preview demonstrating SurplusConnect AI's live 4-stage
 * coordination pipeline without excessive pills, neon glows, or visual clutter.
 */
export function RedistributionWorkflowViz() {
  const prefersReducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<PhaseIndex>(0);
  const [deliveryStepIdx, setDeliveryStepIdx] = useState<number>(0);

  useEffect(() => {
    if (prefersReducedMotion) {
      setPhase(3);
      setDeliveryStepIdx(2);
      return;
    }

    const cycleMs = 2400;
    const timer = setInterval(() => {
      setPhase((prev) => {
        const next = ((prev + 1) % 4) as PhaseIndex;
        if (next === 0 || next === 1) setDeliveryStepIdx(0);
        if (next === 2) setDeliveryStepIdx(0);
        if (next === 3) setDeliveryStepIdx(1);
        return next;
      });
    }, cycleMs);

    return () => clearInterval(timer);
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (prefersReducedMotion || phase !== 3) return;
    const t = setTimeout(() => {
      setDeliveryStepIdx(2);
    }, 1100);
    return () => clearTimeout(t);
  }, [phase, prefersReducedMotion]);

  const activeDeliveryLabel =
    phase < 2
      ? "Scheduled"
      : DELIVERY_STEPS[Math.min(deliveryStepIdx, DELIVERY_STEPS.length - 1)];

  const trackProgressPct =
    phase < 2 ? 0 : phase === 2 ? 14 : deliveryStepIdx === 1 ? 52 : 100;

  return (
    <div
      aria-label="Illustrative SurplusConnect AI redistribution ecosystem visualization"
      className="relative mx-auto w-full max-w-[540px]"
    >
      {/* Structured Dark Forest Product Workspace Panel */}
      <div className="rounded-2xl border border-white/12 bg-[#1A221D]/90 backdrop-blur-md shadow-[0_24px_60px_-20px_rgba(0,0,0,0.55)] overflow-hidden">
        {/* Subtle Product Header Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-[#E8EEEA]">Coordination pipeline</span>
            <span className="text-[#68756D]">·</span>
            <span className="font-normal text-[#8E9D94]">Illustrative</span>
          </div>

          {/* Clean Tab Indicators (no pill clutter) */}
          <div className="flex items-center gap-4 text-xs">
            {STAGES.map((label, idx) => {
              const active = phase === idx;
              return (
                <span
                  key={label}
                  className={`relative py-0.5 transition-colors duration-200 ${
                    active
                      ? "font-medium text-[#A3D65C]"
                      : "font-normal text-[#8E9D94]"
                  }`}
                >
                  {label}
                  {active ? (
                    <span className="absolute inset-x-0 -bottom-[15px] h-[2px] bg-[#A3D65C]" />
                  ) : null}
                </span>
              );
            })}
          </div>
        </div>

        <div className="p-5 space-y-4">
          {/* A. Business Donor Inventory Row */}
          <div
            className={`rounded-xl border px-4 py-3.5 transition-colors duration-300 ${
              phase === 0
                ? "border-[#A3D65C]/45 bg-[#232F28]"
                : "border-white/10 bg-[#202A24]"
            }`}
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-white/10">
                  <Image
                    src="/media/prepared-meals.jpg"
                    alt="Prepared meal trays surplus inventory"
                    fill
                    sizes="44px"
                    className="object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-white truncate">
                    Prepared meals batch
                  </div>
                  <div className="mt-0.5 text-xs font-normal text-[#8E9D94] truncate">
                    Business donor · Ambient &amp; sealed
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="text-sm font-semibold tabular-nums text-white">
                  30 kg
                </div>
                <div className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-normal text-[#A3D65C]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#A3D65C]" />
                  Safety verified
                </div>
              </div>
            </div>
          </div>

          {/* B. AI Matching Engine Focal Node */}
          <div className="relative pl-5">
            <div
              aria-hidden="true"
              className="absolute left-2 -top-4 bottom-4 w-px bg-white/12"
            />
            <div
              className={`rounded-xl border px-4 py-3.5 transition-all duration-300 ${
                phase === 1
                  ? "border-[#A3D65C]/60 bg-[#28372E]"
                  : "border-white/10 bg-[#222D27]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                      phase === 1
                        ? "border-[#A3D65C]/50 bg-[#344B3C] text-[#A3D65C]"
                        : "border-white/10 bg-[#1B241F] text-[#98A89F]"
                    }`}
                  >
                    <Cpu className="h-4 w-4" strokeWidth={1.6} />
                  </span>
                  <div>
                    <div className="text-[13px] font-medium text-white">
                      AI matching evaluation
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-normal text-[#8E9D94]">
                      <span className={phase >= 1 ? "text-[#DCE6DF]" : ""}>Need</span>
                      <span>·</span>
                      <span className={phase >= 1 ? "text-[#DCE6DF]" : ""}>Distance</span>
                      <span>·</span>
                      <span className={phase >= 1 ? "text-[#DCE6DF]" : ""}>Food safety</span>
                    </div>
                  </div>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                    phase === 1 ? "text-[#A3D65C]" : "text-[#8E9D94]"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      phase === 1 ? "bg-[#A3D65C]" : "bg-white/25"
                    }`}
                  />
                  {phase === 0 ? "Queued" : phase === 1 ? "Scoring" : "Matched"}
                </span>
              </div>
            </div>
          </div>

          {/* Subtle Split Connector SVG */}
          <div className="relative h-6 w-full px-6" aria-hidden="true">
            <svg viewBox="0 0 380 24" fill="none" className="h-full w-full" preserveAspectRatio="none">
              <path d="M190 0 C190 12, 92 8, 92 24" stroke="rgba(255,255,255,0.12)" strokeWidth="1.25" />
              <path d="M190 0 C190 12, 288 8, 288 24" stroke="rgba(255,255,255,0.12)" strokeWidth="1.25" />
              {phase >= 2 && (
                <>
                  <motion.path
                    d="M190 0 C190 12, 92 8, 92 24"
                    stroke="#A3D65C"
                    strokeOpacity="0.75"
                    strokeWidth="1.5"
                    initial={prefersReducedMotion ? false : { pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.45 }}
                  />
                  <motion.path
                    d="M190 0 C190 12, 288 8, 288 24"
                    stroke="#A3D65C"
                    strokeOpacity="0.75"
                    strokeWidth="1.5"
                    initial={prefersReducedMotion ? false : { pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.45, delay: 0.08 }}
                  />
                </>
              )}
            </svg>
          </div>

          {/* C. Recipient Split Allocation Destinations (20 kg + 10 kg) */}
          <div className="grid grid-cols-2 gap-3">
            {[
              { name: "Community Kitchen A", role: "Primary allocation", qty: "20 kg", fill: "67%" },
              { name: "Youth Shelter B", role: "Split allocation", qty: "10 kg", fill: "33%" },
            ].map((org) => {
              const active = phase >= 2;
              return (
                <div
                  key={org.name}
                  className={`rounded-xl border p-3.5 transition-colors duration-300 ${
                    active
                      ? "border-white/16 bg-[#243129]"
                      : "border-white/8 bg-[#1E2722]"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[13px] font-medium text-white truncate">
                      {org.name}
                    </span>
                    <span
                      className={`text-xs font-semibold tabular-nums shrink-0 ${
                        active ? "text-[#A3D65C]" : "text-[#8E9D94]"
                      }`}
                    >
                      {org.qty}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] font-normal text-[#8E9D94]">
                    {org.role}
                  </div>
                  <div className="mt-3 h-1 w-full rounded-full bg-white/10 overflow-hidden">
                    <motion.div
                      animate={{ width: active ? org.fill : "0%" }}
                      transition={{ duration: prefersReducedMotion ? 0 : 0.55 }}
                      className="h-full rounded-full bg-[#A3D65C]"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* D. Restrained Delivery Route Timeline */}
          <div className="rounded-xl border border-white/10 bg-[#202A24] px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Truck className="h-4 w-4 text-[#9FB0A5] shrink-0" strokeWidth={1.6} />
                <span className="text-[13px] font-medium text-white truncate">
                  Route dispatch
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-xs font-medium shrink-0">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    activeDeliveryLabel === "Delivered"
                      ? "bg-[#A3D65C]"
                      : activeDeliveryLabel === "Picked up"
                      ? "bg-amber-300"
                      : "bg-white/30"
                  }`}
                />
                <span
                  className={
                    activeDeliveryLabel === "Delivered"
                      ? "text-[#A3D65C]"
                      : activeDeliveryLabel === "Picked up"
                      ? "text-amber-200"
                      : "text-[#8E9D94]"
                  }
                >
                  {activeDeliveryLabel}
                </span>
              </div>
            </div>

            <div className="relative mt-3.5 h-3 flex items-center">
              <div className="h-[2px] w-full rounded-full bg-white/12 overflow-hidden">
                <motion.div
                  animate={{ width: `${trackProgressPct}%` }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.65, ease: "easeInOut" }}
                  className="h-full bg-[#A3D65C]"
                />
              </div>

              <motion.span
                animate={{ left: `calc(${Math.min(Math.max(trackProgressPct, 2), 98)}% - 5px)` }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.65, ease: "easeInOut" }}
                className="absolute h-2.5 w-2.5 rounded-full border border-[#202923] bg-[#A3D65C]"
              />
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px] font-normal text-[#8E9D94]">
              <span className={phase >= 2 ? "text-[#DCE6DF]" : ""}>Allocated</span>
              <span className={phase === 3 && deliveryStepIdx >= 1 ? "text-[#DCE6DF]" : ""}>
                Picked up
              </span>
              <span className={phase === 3 && deliveryStepIdx === 2 ? "font-medium text-[#A3D65C]" : ""}>
                Delivered
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
