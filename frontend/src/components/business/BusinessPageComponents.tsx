"use client";

import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/primitives";

export function BusinessPageTransition({
  children,
  className = "space-y-6",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: "easeOut" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function BusinessPageHero({
  eyebrow,
  title,
  description,
  icon: Icon,
  imageSrc,
  imageAlt,
  badgeText,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  imageSrc: string;
  imageAlt: string;
  badgeText?: string;
  actions?: React.ReactNode;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <section
      aria-label={title}
      className="group relative overflow-hidden rounded-3xl border border-[#245443]/35 bg-gradient-to-br from-[#172F28] via-[#1C3B31] to-[#245443] text-white shadow-md"
    >
      {/* Background Photo on Right + Evergreen Fade Scrim */}
      <div className="pointer-events-none absolute inset-y-0 right-0 w-full md:w-3/5 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageSrc}
          alt={imageAlt}
          className={`h-full w-full object-cover opacity-35 md:opacity-45 transition-transform duration-700 ${
            prefersReduced ? "" : "group-hover:scale-105"
          }`}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, #172F28 0%, rgba(23,47,40,0.92) 32%, rgba(28,59,49,0.58) 68%, rgba(23,47,40,0.45) 100%)",
          }}
        />
      </div>

      {/* Subtle Ambient Accent & Organic Contour */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-12 -top-16 h-56 w-56 rounded-full blur-3xl opacity-45"
        style={{
          background:
            "radial-gradient(circle, rgba(182,220,118,0.28) 0%, transparent 72%)",
        }}
      />

      <div className="relative z-10 flex flex-col gap-5 p-6 sm:p-7 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#B6DC76]/20 text-[#B6DC76] ring-1 ring-[#B6DC76]/40">
              <Icon className="h-4.5 w-4.5" />
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-widest text-[#B6DC76]">
              {eyebrow}
            </span>
            {badgeText ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#F5F3EA] backdrop-blur-xs">
                <span className="h-1.5 w-1.5 rounded-full bg-[#B6DC76]" />
                {badgeText}
              </span>
            ) : null}
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              {title}
            </h1>
            <p className="mt-1.5 text-sm text-[#F5F3EA]/82 leading-relaxed">
              {description}
            </p>
          </div>
        </div>

        {actions ? (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {actions}
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function BusinessErrorBanner({
  message,
  onRetry,
  retrying,
}: {
  message: string | null;
  onRetry: () => void | Promise<void>;
  retrying?: boolean;
}) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-danger-bg px-4 py-3 text-sm text-danger"
    >
      <div className="flex items-center gap-2.5">
        <AlertTriangle className="h-5 w-5 shrink-0" />
        <span>{message}</span>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={retrying}
        onClick={() => void onRetry()}
      >
        <RefreshCw className={`h-3.5 w-3.5 ${retrying ? "animate-spin" : ""}`} />
        Retry
      </Button>
    </div>
  );
}

