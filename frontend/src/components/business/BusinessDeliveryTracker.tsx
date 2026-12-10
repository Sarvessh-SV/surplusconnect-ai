"use client";

import React from "react";
import {
  CheckCircle2,
  FileText,
  Navigation,
  ThermometerSnowflake,
  Truck,
} from "lucide-react";
import type { DeliveryRecord } from "@/lib/types";
import { Button, Card, EmptyState, StatusIndicator, type StatusTone } from "@/components/ui/primitives";

const STAGES: Array<{ key: string; label: string }> = [
  { key: "pending_funding", label: "Funding / Gate" },
  { key: "ready_for_dispatch", label: "Ready" },
  { key: "pickup_scheduled", label: "Scheduled" },
  { key: "collected", label: "Collected" },
  { key: "in_transit", label: "In Transit" },
  { key: "delivered", label: "Delivered" },
];

function getStageIndex(status: string): number {
  const idx = STAGES.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : 0;
}

function getDeliveryTone(status: string): StatusTone {
  if (status === "delivered") return "success";
  if (status === "failed" || status === "quarantined" || status === "cancelled") return "danger";
  if (status === "collected" || status === "in_transit") return "info";
  return "warning";
}

export function BusinessDeliveryTracker({
  deliveries,
  onOpenPassport,
}: {
  deliveries: DeliveryRecord[];
  onOpenPassport?: (lotId: string) => void;
}) {
  return (
    <Card className="space-y-4 border-[#DFE6DC] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EAF4D9] text-[#344B3C]">
            <Truck className="h-4 w-4" />
          </span>
          <div>
            <h2 className="sc-section-title">Live Delivery &amp; Cold-Chain Logistics</h2>
            <p className="text-xs text-[#68756D]">
              Step-by-step pickup, transit route distance, courier assignment, and verified handover progress.
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold text-[#344B3C]">
          {deliveries.length} tracked dispatch{deliveries.length === 1 ? "" : "es"}
        </span>
      </div>

      {deliveries.length === 0 ? (
        <EmptyState
          icon={Navigation}
          title="No Dispatches Queued Yet"
          description="Once a recipient accepts an allocation or you approve an incoming request, live delivery progress will appear here."
        />
      ) : (
        <div className="space-y-3">
          {deliveries.slice(0, 6).map((deliv) => {
            const isFailed =
              deliv.status === "failed" ||
              deliv.status === "quarantined" ||
              deliv.status === "cancelled";
            const stageIdx = getStageIndex(deliv.status);
            return (
              <div
                key={deliv.id}
                className="rounded-2xl border border-[#DFE6DC] bg-[#F8FAF5] p-3.5 space-y-3 transition-all hover:border-[#344B3C]/40"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#202923] truncate">
                        {deliv.inventory_title}
                      </span>
                      <StatusIndicator
                        label={deliv.status.replace(/_/g, " ")}
                        tone={getDeliveryTone(deliv.status)}
                      />
                    </div>
                    <div className="text-xs text-[#68756D]">
                      <strong>{deliv.allocated_kg} kg</strong> → {deliv.organization_name}
                      {deliv.partner_name ? ` • Courier: ${deliv.partner_name}` : " • Unclaimed"}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {deliv.route?.distance_km ? (
                      <span className="rounded-lg border border-[#DFE6DC] bg-white px-2.5 py-1 text-[11px] font-medium text-[#344B3C]">
                        {deliv.route.distance_km.toFixed(1)} km
                        {deliv.route.duration_minutes ? ` (~${deliv.route.duration_minutes} min)` : ""}
                      </span>
                    ) : null}
                    {deliv.temperature_verified_c !== undefined &&
                    deliv.temperature_verified_c !== null ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#EAF4D9] px-2.5 py-1 text-[11px] font-semibold text-[#344B3C]">
                        <ThermometerSnowflake className="h-3.5 w-3.5" />
                        {deliv.temperature_verified_c}°C
                      </span>
                    ) : null}
                    {onOpenPassport ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => onOpenPassport(deliv.inventory_id)}
                        title="Open Food Safety Passport"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Passport
                      </Button>
                    ) : null}
                  </div>
                </div>

                {/* Animated Multi-Stage Delivery Progress Indicator */}
                {isFailed ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    Status: <strong className="capitalize">{deliv.status}</strong>
                    {deliv.delivery_notes ? ` — ${deliv.delivery_notes}` : ""}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {STAGES.map((st, idx) => {
                      const completed = idx <= stageIdx;
                      const current = idx === stageIdx && deliv.status !== "delivered";
                      return (
                        <div key={st.key} className="space-y-1">
                          <div
                            className={`h-1.5 rounded-full transition-all duration-300 ${
                              completed
                                ? current
                                  ? "bg-[#A3D65C] motion-safe:animate-pulse"
                                  : "bg-[#344B3C]"
                                : "bg-[#DFE6DC]"
                            }`}
                          />
                          <div
                            className={`text-[10px] truncate flex items-center gap-1 ${
                              completed ? "font-semibold text-[#202923]" : "text-[#68756D]"
                            }`}
                          >
                            {idx < stageIdx || deliv.status === "delivered" ? (
                              <CheckCircle2 className="h-2.5 w-2.5 text-[#344B3C] shrink-0" />
                            ) : null}
                            <span>{st.label}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

