"use client";

import React, { useEffect, useState } from "react";
import {
  SlidersHorizontal,
  Snowflake,
  TrendingUp,
  Warehouse,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { FoodCategory } from "@/lib/types";
import {
  Button,
  Card,
  DashboardSkeleton,
  ProgressBar,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/ToastProvider";
import { DemandForecastChart } from "@/components/charts/ImpactCharts";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useOrganizationWorkspace } from "@/components/organization/OrganizationWorkspaceContext";

export default function OrganizationCapacityPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const {
    myForecast,
    regional7d,
    evalCategory,
    setEvalCategory,
    loading,
    refreshing,
    errorMsg,
    refresh,
  } = useOrganizationWorkspace();

  const [dailyCap, setDailyCap] = useState("150");
  const [urgencyBias, setUrgencyBias] = useState("0.85");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (myForecast?.daily_capacity_kg) {
      setDailyCap(String(myForecast.daily_capacity_kg));
    }
  }, [myForecast?.daily_capacity_kg]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.submitDemandSignal({
        category: evalCategory,
        daily_capacity_kg: Number(dailyCap),
        urgency_bias: Number(urgencyBias),
      });
      notify({
        tone: "success",
        title: "Storage capacity updated",
        message: `Receiving limit set to ${dailyCap} kg/day.`,
      });
      await refresh({ silent: true });
    } catch (err) {
      notify({
        tone: "error",
        title: "Update failed",
        message:
          err instanceof ApiError ? err.message : "Unable to update capacity.",
      });
    } finally {
      setSaving(false);
    }
  };

  const storageCaps = user?.storage_capabilities || ["ambient"];

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Facility Limits"
        title="Storage & Capacity"
        description="Maintain accurate daily receiving capacity and cold/ambient storage availability so matched donations fit your kitchen."
        icon={SlidersHorizontal}
        imageSrc="/media/warehouse-shelves.jpg"
        imageAlt="Organized food storage shelves and cold-chain capacity"
        badgeText={
          myForecast
            ? `${myForecast.remaining_capacity_kg} / ${myForecast.daily_capacity_kg} kg open`
            : "Capacity configured"
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {loading && !myForecast ? (
        <DashboardSkeleton />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5 border-[#DFDAC8] bg-white space-y-5">
            <div>
              <h2 className="sc-section-title">Daily Storage Utilization</h2>
              <p className="text-xs text-[#52635B]">
                Adjusting capacity updates live match limits immediately.
              </p>
            </div>

            {myForecast ? (
              <ProgressBar
                value={
                  myForecast.daily_capacity_kg -
                  myForecast.remaining_capacity_kg
                }
                max={myForecast.daily_capacity_kg}
                label="Allocated vs Daily Receiving Capacity"
                sublabel={`${myForecast.remaining_capacity_kg} kg open of ${myForecast.daily_capacity_kg} kg`}
              />
            ) : null}

            <div className="space-y-2 rounded-2xl border border-[#DFDAC8] bg-[#FAF8F2] p-3.5 text-xs">
              <div className="font-semibold text-[#172F28] flex items-center gap-2">
                <Snowflake className="h-4 w-4 text-[#49A078]" />
                <span>Registered Storage Facilities</span>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {storageCaps.map((cap) => (
                  <span
                    key={cap}
                    className="rounded-lg bg-[#EAF4D9] px-2.5 py-1 text-[11px] font-semibold capitalize text-[#245443]"
                  >
                    {cap.replace("_", " ")}
                  </span>
                ))}
              </div>
            </div>

            <form onSubmit={handleSave} className="space-y-3 border-t border-[#E3DFD0] pt-4">
              <div>
                <label
                  htmlFor="cap-eval-cat"
                  className="block text-xs font-semibold text-[#172F28] mb-1"
                >
                  Primary Intake Category
                </label>
                <select
                  id="cap-eval-cat"
                  value={evalCategory}
                  onChange={(e) => setEvalCategory(e.target.value as FoodCategory)}
                  className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3 text-xs font-medium text-[#172F28]"
                >
                  <option value="prepared_meals">Prepared Meals</option>
                  <option value="produce">Produce</option>
                  <option value="bakery">Bakery</option>
                  <option value="dairy">Dairy</option>
                  <option value="frozen_goods">Frozen Goods</option>
                  <option value="groceries">Groceries</option>
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="cap-daily-kg"
                    className="block text-xs font-semibold text-[#172F28] mb-1"
                  >
                    Daily Capacity (kg)
                  </label>
                  <input
                    id="cap-daily-kg"
                    type="number"
                    min={10}
                    max={20000}
                    required
                    value={dailyCap}
                    onChange={(e) => setDailyCap(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="cap-urg-bias"
                    className="block text-xs font-semibold text-[#172F28] mb-1"
                  >
                    Need Priority (0.1–1.0)
                  </label>
                  <input
                    id="cap-urg-bias"
                    type="number"
                    step="0.05"
                    min={0.1}
                    max={1.0}
                    required
                    value={urgencyBias}
                    onChange={(e) => setUrgencyBias(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3 text-sm"
                  />
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={saving}>
                <Warehouse className="h-4 w-4" />
                {saving ? "Saving Capacity..." : "Save Capacity Settings"}
              </Button>
            </form>
          </Card>

          <Card className="lg:col-span-7 border-[#DFDAC8] bg-white space-y-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-[#49A078]" />
              <div>
                <h2 className="sc-section-title">7-Day Regional Demand Forecast</h2>
                <p className="text-xs text-[#52635B]">
                  Projected receiving needs across verified organizations in your category.
                </p>
              </div>
            </div>
            <DemandForecastChart data={regional7d} />
          </Card>
        </div>
      )}
    </BusinessPageTransition>
  );
}

