"use client";

import React from "react";

export function BusinessAmbientBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Layered Warm Ivory to Pale Cream ambient base */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 80% 55% at 15% 0%, rgba(182, 220, 118, 0.16), transparent 62%), radial-gradient(ellipse 65% 50% at 92% 14%, rgba(73, 160, 120, 0.13), transparent 58%), radial-gradient(ellipse 70% 60% at 60% 100%, rgba(36, 84, 67, 0.08), transparent 60%)",
        }}
      />

      {/* Slowly drifting organic gradient blobs */}
      <div
        className="sc-biz-mesh absolute -top-28 -left-24 h-[420px] w-[420px] rounded-full blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(182,220,118,0.22) 0%, rgba(73,160,120,0.06) 60%, transparent 100%)",
        }}
      />
      <div
        className="sc-ambient-orb absolute top-1/3 -right-24 h-[380px] w-[380px] rounded-full blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(73,160,120,0.16) 0%, rgba(23,47,40,0.03) 65%, transparent 100%)",
        }}
      />

      {/* Subtle architectural contour routes & organic floating nodes */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.22]"
        preserveAspectRatio="none"
        viewBox="0 0 1440 900"
        fill="none"
      >
        <path
          d="M-60 220 C 240 160, 480 280, 780 190 S 1220 120, 1500 210"
          stroke="#49A078"
          strokeWidth="1.25"
          strokeDasharray="6 10"
        />
        <path
          d="M-40 580 C 310 510, 560 650, 910 540 S 1280 480, 1490 560"
          stroke="#245443"
          strokeWidth="1"
          className="sc-trail-animate"
        />
        <circle cx="280" cy="195" r="4" fill="#B6DC76" className="sc-ambient-particle" />
        <circle cx="940" cy="165" r="3.5" fill="#49A078" className="sc-ambient-particle" />
        <circle cx="1180" cy="510" r="4" fill="#B6DC76" className="sc-ambient-particle" />
      </svg>
    </div>
  );
}

