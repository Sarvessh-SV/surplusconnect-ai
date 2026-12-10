"use client";

import React from "react";

interface ParticleSpec {
  id: number;
  left: string;
  top: string;
  size: number;
  opacity: number;
  dur: string;
  delay: string;
  lime?: boolean;
  desktopOnly?: boolean;
}

const PARTICLES: ParticleSpec[] = [
  { id: 1, left: "9%", top: "20%", size: 3, opacity: 0.28, dur: "13s", delay: "0s", lime: true },
  { id: 2, left: "18%", top: "70%", size: 2.5, opacity: 0.2, dur: "15s", delay: "-3s" },
  { id: 3, left: "29%", top: "32%", size: 3.5, opacity: 0.24, dur: "14s", delay: "-5s", lime: true },
  { id: 4, left: "36%", top: "82%", size: 2.5, opacity: 0.18, dur: "16s", delay: "-2s", desktopOnly: true },
  { id: 5, left: "48%", top: "17%", size: 2.5, opacity: 0.24, dur: "12s", delay: "-4s" },
  { id: 6, left: "56%", top: "55%", size: 3, opacity: 0.26, dur: "14s", delay: "-1s", lime: true, desktopOnly: true },
  { id: 7, left: "65%", top: "25%", size: 2.5, opacity: 0.2, dur: "12.5s", delay: "-6s" },
  { id: 8, left: "74%", top: "76%", size: 3.5, opacity: 0.24, dur: "15s", delay: "-2.5s", lime: true },
  { id: 9, left: "84%", top: "16%", size: 2.5, opacity: 0.22, dur: "13s", delay: "-7s", desktopOnly: true },
  { id: 10, left: "90%", top: "48%", size: 3, opacity: 0.26, dur: "14s", delay: "-3.5s", lime: true },
  { id: 11, left: "42%", top: "42%", size: 2, opacity: 0.2, dur: "12s", delay: "-4.5s", desktopOnly: true },
];

const GLINTS = [
  { id: 1, left: "24%", top: "24%", dur: "8s", delay: "0.5s" },
  { id: 2, left: "61%", top: "36%", dur: "9.5s", delay: "2.4s" },
  { id: 3, left: "78%", top: "64%", dur: "8.5s", delay: "1.5s" },
];

/**
 * Restrained dark ambient atmospheric backdrop for the hero section:
 * deep charcoal base, soft shifting forest radial lighting, fine grid, and slow supply-chain curves.
 */
export function AmbientHeroBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Subtle shifting forest ambient glows */}
      <div
        className="sc-ambient-orb absolute -top-40 -left-24 h-[440px] w-[440px] rounded-full blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(52,75,60,0.52) 0%, rgba(52,75,60,0.14) 55%, rgba(32,41,35,0) 76%)",
        }}
      />
      <div
        className="sc-ambient-orb absolute top-10 right-[6%] h-[480px] w-[480px] rounded-full blur-3xl"
        style={{
          animationDelay: "-5s",
          background:
            "radial-gradient(circle, rgba(163,214,92,0.1) 0%, rgba(52,75,60,0.38) 46%, rgba(32,41,35,0) 74%)",
        }}
      />

      {/* Quiet architectural coordinate grid */}
      <div
        className="absolute inset-0 opacity-[0.09]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(234,244,217,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(234,244,217,0.14) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
          maskImage:
            "radial-gradient(ellipse 75% 65% at 62% 45%, black 30%, transparent 100%)",
        }}
      />

      {/* Restrained supply-chain light trails */}
      <svg
        viewBox="0 0 1440 720"
        fill="none"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full opacity-40"
      >
        <path
          d="M-80 510 C 260 390, 520 560, 860 360 C 1100 220, 1280 280, 1520 150"
          stroke="rgba(163,214,92,0.09)"
          strokeWidth="1"
        />
        <path
          d="M-80 510 C 260 390, 520 560, 860 360 C 1100 220, 1280 280, 1520 150"
          stroke="#A3D65C"
          strokeOpacity="0.28"
          strokeWidth="1.25"
          className="sc-trail-animate"
        />

        <path
          d="M-40 240 C 310 310, 590 120, 920 260 C 1160 365, 1320 240, 1500 300"
          stroke="rgba(234,244,217,0.06)"
          strokeWidth="1"
        />
        <path
          d="M-40 240 C 310 310, 590 120, 920 260 C 1160 365, 1320 240, 1500 300"
          stroke="#A3D65C"
          strokeOpacity="0.2"
          strokeWidth="1.15"
          className="sc-trail-animate"
          style={{ animationDelay: "-5.5s", animationDuration: "16s" }}
        />
      </svg>

      {/* Soft floating particles */}
      {PARTICLES.map((p) => (
        <span
          key={p.id}
          className={`sc-ambient-particle absolute rounded-full ${
            p.desktopOnly ? "hidden sm:block" : ""
          }`}
          style={
            {
              left: p.left,
              top: p.top,
              width: `${p.size}px`,
              height: `${p.size}px`,
              opacity: p.opacity,
              backgroundColor: p.lime ? "#A3D65C" : "#7C9784",
              boxShadow: p.lime ? "0 0 8px rgba(163,214,92,0.3)" : undefined,
              "--p-dur": p.dur,
              "--p-delay": p.delay,
            } as React.CSSProperties
          }
        />
      ))}

      {/* Occasional soft glints */}
      {GLINTS.map((g) => (
        <span
          key={g.id}
          className="sc-ambient-glint hidden md:block absolute h-1 w-1 rounded-full bg-[#EAF4D9]"
          style={
            {
              left: g.left,
              top: g.top,
              "--g-dur": g.dur,
              "--g-delay": g.delay,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
