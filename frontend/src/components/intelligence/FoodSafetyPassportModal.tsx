"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, ShieldAlert, ShieldCheck, Thermometer, Truck } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { FoodSafetyPassport } from "@/lib/types";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { Skeleton, StatusIndicator } from "@/components/ui/primitives";

export function FoodSafetyPassportModal({
  lotId,
  open,
  onClose,
}: {
  lotId: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const [passport, setPassport] = useState<FoodSafetyPassport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !lotId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getFoodSafetyPassport(lotId)
      .then((res) => {
        if (!cancelled) setPassport(res.passport);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "Unable to load Food Safety Passport.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, lotId]);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={passport ? `Food Safety Passport · ${passport.passport_id}` : "Food Safety Passport"}
      subtitle={passport ? `${passport.title} (${passport.initial_quantity_kg} kg • ${passport.storage_requirement.replace("_", " ")})` : "Immutable lot traceability timeline"}
    >
      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-danger-bg px-4 py-3 text-xs text-danger">
          {error}
        </div>
      ) : passport ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas p-3 text-xs">
            <div>
              <span className="text-ink-muted block">Origin Business</span>
              <strong className="text-forest">{passport.business_name}</strong>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusIndicator
                label={passport.quarantined ? "Quarantined" : passport.current_status.replace(/_/g, " ")}
                tone={passport.quarantined ? "danger" : "success"}
              />
              <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-white px-2.5 py-0.5 text-[11px] font-medium text-forest">
                <Thermometer className="h-3 w-3 text-emerald" />
                {passport.temperature_readings_count} temp log(s)
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-white px-2.5 py-0.5 text-[11px] font-medium text-forest">
                <Truck className="h-3 w-3 text-emerald" />
                {passport.custody_events_count} custody scan(s)
              </span>
            </div>
          </div>

          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {passport.timeline.map((step, i) => (
              <div
                key={`${step.stage}-${i}`}
                className="flex items-start gap-3 rounded-xl border border-border-subtle bg-white p-3 text-xs"
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                    step.verified ? "bg-mint-soft text-emerald" : "bg-amber-bg text-amber-safe"
                  }`}
                >
                  {step.stage.includes("incident") || step.stage.includes("quarantine") ? (
                    <ShieldAlert className="h-3.5 w-3.5 text-danger" />
                  ) : step.verified ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-semibold text-forest">{step.title}</span>
                    <span className="text-[11px] text-ink-muted">
                      {step.timestamp ? new Date(step.timestamp).toLocaleString() : ""}
                    </span>
                  </div>
                  <div className="text-[11px] text-ink-muted mt-0.5">
                    <strong className="text-forest">{step.actor}</strong>
                    {step.detail ? ` — ${step.detail}` : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </ModalDialog>
  );
}

