"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Camera,
  Clock,
  FileText,
  Layers,
  Play,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { FoodCategory } from "@/lib/types";
import {
  Button,
  Card,
  EmptyState,
  Skeleton,
  StatusIndicator,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/ToastProvider";
import { FoodSafetyPassportModal } from "@/components/intelligence/FoodSafetyPassportModal";

export function BusinessIntelligenceWorkspace({
  onRefreshParent,
}: {
  onRefreshParent?: () => void | Promise<void>;
}) {
  const { notify } = useToast();
  const [subTab, setSubTab] = useState<"predictions" | "recommendations" | "scanner" | "waste">("predictions");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [predictions, setPredictions] = useState<Record<string, unknown> | null>(null);
  const [recommendations, setRecommendations] = useState<Array<Record<string, unknown>>>([]);
  const [waste, setWaste] = useState<Record<string, unknown> | null>(null);
  const [planner, setPlanner] = useState<Record<string, unknown> | null>(null);

  // Sales telemetry form
  const [salesCat, setSalesCat] = useState<FoodCategory>("bakery");
  const [salesDow, setSalesDow] = useState("6");
  const [producedKg, setProducedKg] = useState("60");
  const [soldKg, setSoldKg] = useState("42");
  const [salesBusy, setSalesBusy] = useState(false);

  // Waste date filters
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Camera scanner
  const [scanResult, setScanResult] = useState<Record<string, unknown> | null>(null);
  const [scanning, setScanning] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftCat, setDraftCat] = useState<FoodCategory>("produce");
  const [draftStor, setDraftStor] = useState<"ambient" | "dry_bulk" | "refrigerated" | "frozen">("refrigerated");
  const [draftQty, setDraftQty] = useState("15");
  const [draftNotes, setDraftNotes] = useState("");

  // Passport
  const [passportLotId, setPassportLotId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pRes, rRes, wRes, rpRes] = await Promise.all([
        api.getBusinessPredictions(),
        api.getBusinessRecommendations(),
        api.getBusinessWasteAnalytics({
          start_date: startDate || undefined,
          end_date: endDate || undefined,
        }),
        api.getBusinessRecoveryPlanner(),
      ]);
      setPredictions(pRes);
      setRecommendations(rRes.items || []);
      setWaste(wRes);
      setPlanner(rpRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to load surplus intelligence.");
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleLogSales = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalesBusy(true);
    try {
      await api.logBusinessSalesRecord({
        category: salesCat,
        day_of_week: Number(salesDow),
        produced_kg: Number(producedKg),
        sold_kg: Number(soldKg),
      });
      notify({
        tone: "success",
        title: "Sales observation saved",
        message: "Surplus predictions updated with new daily turnover record.",
      });
      await loadAll();
    } catch (err) {
      notify({
        tone: "error",
        title: "Could not save sales record",
        message: err instanceof ApiError ? err.message : "Check numeric values.",
      });
    } finally {
      setSalesBusy(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanning(true);
    setScanResult(null);
    try {
      const res = await api.scanSurplusImage(file);
      setScanResult(res);
      const sug = res.suggestion as Record<string, unknown> | undefined;
      if (sug) {
        setDraftTitle(String(sug.title || ""));
        setDraftCat((String(sug.category || "produce") as FoodCategory));
        setDraftStor((String(sug.suggested_storage || "refrigerated") as "ambient" | "dry_bulk" | "refrigerated" | "frozen"));
        setDraftQty(String(sug.estimated_quantity_kg || 15));
        setDraftNotes(String(sug.condition_notes || ""));
      }
    } catch (err) {
      notify({
        tone: "error",
        title: "Image scan failed",
        message: err instanceof ApiError ? err.message : "Upload failed.",
      });
    } finally {
      setScanning(false);
    }
  };

  const handlePublishScanned = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishBusy(true);
    try {
      const expiry = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      await api.createInventory({
        title: draftTitle.trim(),
        description: draftNotes.trim() || "Verified manually after camera inspection.",
        category: draftCat,
        quantity_kg: Number(draftQty),
        storage_requirement: draftStor,
        expires_at: expiry,
        auto_coordinate: true,
      });
      notify({
        tone: "success",
        title: "Surplus lot published",
        message: `${draftTitle} validated against food-safety rules and matched.`,
      });
      setScanResult(null);
      setDraftTitle("");
      await loadAll();
      if (onRefreshParent) await onRefreshParent();
    } catch (err) {
      notify({
        tone: "error",
        title: "Publish blocked",
        message: err instanceof ApiError ? err.message : "Lot failed safety validation.",
      });
    } finally {
      setPublishBusy(false);
    }
  };

  const handleExecutePlanner = async (lotId: string) => {
    try {
      await api.coordinateAgent({ inventory_id: lotId, primary_radius_km: 10, max_fallback_radius_km: 75 });
      notify({ tone: "success", title: "Recovery plan launched", message: "Matching engine coordinated eligible recipients." });
      await loadAll();
      if (onRefreshParent) await onRefreshParent();
    } catch (err) {
      notify({ tone: "error", title: "Coordination failed", message: err instanceof ApiError ? err.message : "Try again." });
    }
  };

  const predList = (predictions?.predictions as Array<Record<string, unknown>>) || [];
  const patterns = (predictions?.recurring_patterns as Array<Record<string, unknown>>) || [];
  const plannerItems = (planner?.plans as Array<Record<string, unknown>>) || [];
  const wastedCats = (waste?.frequently_wasted_categories as Array<Record<string, unknown>>) || [];
  const wasteRecs = (waste?.recommendations as string[]) || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-white p-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "predictions", label: "Surplus Predictor & Planner" },
            { id: "recommendations", label: "Markdown vs. Donation" },
            { id: "scanner", label: "Camera Scanner" },
            { id: "waste", label: "Waste Analytics" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`min-h-9 rounded-xl px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                subTab === t.id ? "bg-forest text-white" : "text-forest hover:bg-mint-soft/70"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <Button size="sm" variant="ghost" onClick={() => void loadAll()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {error ? (
        <Card className="border-red-200 bg-danger-bg/50 text-xs text-danger">{error}</Card>
      ) : null}

      {loading && !predictions ? (
        <Skeleton className="h-64 w-full" />
      ) : subTab === "predictions" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="sc-section-title">AI Surplus Predictor</h2>
                <p className="text-xs text-ink-muted">{String(predictions?.message || "")}</p>
              </div>
              <StatusIndicator
                label={`Confidence: ${String(predictions?.confidence || "limited")}`}
                tone={predictions?.confidence === "high" ? "success" : predictions?.confidence === "medium" ? "info" : "warning"}
              />
            </div>

            {patterns.length > 0 ? (
              <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-bg/40 p-3 text-xs">
                <div className="font-semibold text-amber-safe">Recurring Surplus Patterns Detected</div>
                {patterns.map((pt, idx) => (
                  <div key={idx} className="text-forest">
                    {String(pt.recommendation)}
                  </div>
                ))}
              </div>
            ) : null}

            {predList.length === 0 ? (
              <EmptyState
                icon={TrendingUp}
                title="Insufficient Historical Data"
                description="Log daily production vs. sold quantities on the right or list batches to generate surplus predictions."
              />
            ) : (
              <div className="space-y-2.5">
                {predList.slice(0, 6).map((pr, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-border-subtle bg-canvas/70 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-forest capitalize">
                        {String(pr.day_name)} • {String(pr.category).replace("_", " ")}
                      </span>
                      <StatusIndicator
                        label={`~${pr.predicted_surplus_kg} kg (${pr.confidence})`}
                        tone={pr.confidence === "high" ? "success" : "warning"}
                      />
                    </div>
                    <div className="text-ink-muted">{String(pr.recommended_action)}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="border-t border-border-subtle pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="sc-card-title flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-emerald" />
                  Automated Recovery Planner
                </h3>
                <span className="text-[11px] text-ink-muted">
                  Avg response: {String(planner?.avg_observed_response_hours ?? 2.5)}h
                </span>
              </div>
              {plannerItems.length === 0 ? (
                <p className="text-xs text-ink-muted">No open uncompleted lots requiring schedule planning.</p>
              ) : (
                <div className="space-y-2">
                  {plannerItems.slice(0, 4).map((pl) => (
                    <div
                      key={String(pl.lot_id)}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-white p-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-forest truncate">{String(pl.title)}</div>
                        <div className="text-[11px] text-ink-muted">{String(pl.guidance)}</div>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => void handleExecutePlanner(String(pl.lot_id))}>
                        <Play className="h-3 w-3" />
                        Coordinate Now
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          <Card className="lg:col-span-5 space-y-4">
            <div>
              <h3 className="sc-section-title">Log Daily Production &amp; Sales</h3>
              <p className="text-xs text-ink-muted">
                Provide real unsold quantities so predictions become evidence-backed rather than baseline estimates.
              </p>
            </div>
            <form onSubmit={handleLogSales} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-forest mb-1">Food Category</label>
                <select
                  value={salesCat}
                  onChange={(e) => setSalesCat(e.target.value as FoodCategory)}
                  className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                >
                  <option value="bakery">Bakery</option>
                  <option value="produce">Produce</option>
                  <option value="prepared_meals">Prepared Meals</option>
                  <option value="dairy">Dairy</option>
                  <option value="groceries">Groceries</option>
                  <option value="frozen_goods">Frozen Goods</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-forest mb-1">Day of Week</label>
                <select
                  value={salesDow}
                  onChange={(e) => setSalesDow(e.target.value)}
                  className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                >
                  {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d, i) => (
                    <option key={d} value={String(i)}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-forest mb-1">Produced (kg)</label>
                  <input
                    type="number"
                    min="1"
                    step="0.5"
                    required
                    value={producedKg}
                    onChange={(e) => setProducedKg(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-forest mb-1">Sold (kg)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    required
                    value={soldKg}
                    onChange={(e) => setSoldKg(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                  />
                </div>
              </div>
              <Button type="submit" disabled={salesBusy} className="w-full">
                {salesBusy ? "Saving..." : "Record Sales Observation"}
              </Button>
            </form>
          </Card>
        </div>
      ) : subTab === "recommendations" ? (
        <Card className="space-y-4">
          <div>
            <h2 className="sc-section-title">Smart Markdown vs. Donation Recommendations</h2>
            <p className="text-xs text-ink-muted">
              Evaluates shelf life, food-safety gates, nearby recipient capacity, and verified courier availability. Food safety rules can never be overridden.
            </p>
          </div>
          {recommendations.length === 0 ? (
            <EmptyState
              icon={Layers}
              title="No Active Batches"
              description="Add surplus inventory to receive safety-aware markdown vs. redistribution guidance."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {recommendations.map((rec) => {
                const blocked = Boolean(rec.food_safety_blocked_human_consumption);
                return (
                  <div
                    key={String(rec.lot_id)}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-border-subtle bg-canvas/70 p-4 text-xs"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-semibold text-forest text-sm">{String(rec.title)}</div>
                        <StatusIndicator
                          label={String(rec.urgency)}
                          tone={blocked || rec.urgency === "critical" ? "danger" : rec.urgency === "high" ? "warning" : "info"}
                        />
                      </div>
                      <div className="rounded-xl bg-white border border-border-subtle px-3 py-2 font-semibold text-forest">
                        {String(rec.action_label)}
                      </div>
                      <p className="text-ink-muted leading-relaxed">{String(rec.reason)}</p>
                      <div className="flex flex-wrap gap-3 text-[11px] text-ink-muted">
                        <span>Recoverable: <strong className="text-forest">{String(rec.recoverable_kg)} kg</strong></span>
                        <span>Window: <strong className="text-forest">{String(rec.estimated_time_window_hours)}h</strong></span>
                        <span>Nearby Demand: <strong className="text-forest">{String(rec.nearby_compatible_demand_kg)} kg</strong></span>
                      </div>
                    </div>
                    <div className="flex justify-end border-t border-border-subtle pt-2.5">
                      <Button size="sm" variant="outline" onClick={() => setPassportLotId(String(rec.lot_id))}>
                        <FileText className="h-3.5 w-3.5" />
                        Food Safety Passport
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      ) : subTab === "scanner" ? (
        <Card className="space-y-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-mint-soft text-emerald">
              <Camera className="h-5 w-5" />
            </span>
            <div>
              <h2 className="sc-section-title">Surplus Camera Scanner</h2>
              <p className="text-xs text-ink-muted">
                Upload a photo of excess inventory. Requires Gemini Vision (`GEMINI_API_KEY`); unsafe or unconfigured scans are never simulated or auto-approved.
              </p>
            </div>
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border-subtle bg-canvas/60 px-6 py-8 text-xs hover:border-emerald">
            <Camera className="h-6 w-6 text-emerald" />
            <span className="font-semibold text-forest">
              {scanning ? "Analyzing image..." : "Select surplus photo (JPEG / PNG / WebP, max 5 MB)"}
            </span>
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleImageUpload} />
          </label>

          {scanResult && scanResult.available === false ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-bg/50 px-4 py-3 text-xs text-amber-safe">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <strong>Vision Scanner Unavailable:</strong> {String(scanResult.reason)}
              </div>
            </div>
          ) : null}

          {scanResult && scanResult.available === true ? (
            <form onSubmit={handlePublishScanned} className="space-y-3 rounded-2xl border border-border-subtle bg-white p-4 text-xs">
              <div className="font-semibold text-forest">
                Verify &amp; Correct Detected Inventory Details Before Publishing
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="Product title"
                  className="min-h-10 rounded-xl border border-border-subtle px-3 text-sm"
                />
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  required
                  value={draftQty}
                  onChange={(e) => setDraftQty(e.target.value)}
                  placeholder="Quantity (kg)"
                  className="min-h-10 rounded-xl border border-border-subtle px-3 text-sm"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  value={draftCat}
                  onChange={(e) => setDraftCat(e.target.value as FoodCategory)}
                  className="min-h-10 rounded-xl border border-border-subtle px-3 text-sm"
                >
                  <option value="bakery">Bakery</option>
                  <option value="produce">Produce</option>
                  <option value="prepared_meals">Prepared Meals</option>
                  <option value="dairy">Dairy</option>
                  <option value="groceries">Groceries</option>
                  <option value="frozen_goods">Frozen Goods</option>
                </select>
                <select
                  value={draftStor}
                  onChange={(e) => setDraftStor(e.target.value as typeof draftStor)}
                  className="min-h-10 rounded-xl border border-border-subtle px-3 text-sm"
                >
                  <option value="ambient">Ambient</option>
                  <option value="dry_bulk">Dry Bulk</option>
                  <option value="refrigerated">Refrigerated</option>
                  <option value="frozen">Frozen</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                placeholder="Condition & handling verification notes"
                className="w-full rounded-xl border border-border-subtle px-3 py-2 text-sm"
              />
              <Button type="submit" disabled={publishBusy}>
                {publishBusy ? "Validating & Publishing..." : "Verify Safety & Publish Lot"}
              </Button>
            </form>
          ) : null}
        </Card>
      ) : (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="sc-section-title">Waste Pattern Intelligence</h2>
              <p className="text-xs text-ink-muted">
                Track recovery rate, unrecovered volume, and recurring surplus categories across date ranges.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="date"
                aria-label="Start date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-h-9 rounded-xl border border-border-subtle bg-white px-2.5"
              />
              <input
                type="date"
                aria-label="End date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="min-h-9 rounded-xl border border-border-subtle bg-white px-2.5"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Total Listed</span>
              <strong className="text-lg text-forest">{String(waste?.total_listed_kg ?? 0)} kg</strong>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Recovered / Delivered</span>
              <strong className="text-lg text-emerald">{String(waste?.total_delivered_kg ?? 0)} kg</strong>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Unrecovered</span>
              <strong className="text-lg text-danger">{String(waste?.total_unrecovered_kg ?? 0)} kg</strong>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Recovery Rate</span>
              <strong className="text-lg text-forest">{String(waste?.recovery_rate_pct ?? 0)}%</strong>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-border-subtle bg-white p-3.5 text-xs">
              <div className="font-semibold text-forest">Category Recovery Breakdown</div>
              {wastedCats.length === 0 ? (
                <p className="text-ink-muted">No inventory in selected period.</p>
              ) : (
                wastedCats.map((c) => (
                  <div key={String(c.category)} className="flex items-center justify-between border-b border-border-subtle/50 pb-1.5 last:border-0">
                    <span className="capitalize font-medium text-forest">{String(c.category).replace("_", " ")}</span>
                    <span className="text-ink-muted">
                      Listed {String(c.listed_kg)} kg • Unrecovered {String(c.unrecovered_kg)} kg
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2 rounded-xl border border-border-subtle bg-white p-3.5 text-xs">
              <div className="font-semibold text-forest">Inventory Planning Recommendations</div>
              <ul className="list-disc pl-4 space-y-1 text-ink-muted">
                {wasteRecs.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}

      <FoodSafetyPassportModal
        lotId={passportLotId}
        open={Boolean(passportLotId)}
        onClose={() => setPassportLotId(null)}
      />
    </div>
  );
}

