"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Package,
  RefreshCw,
  ShieldCheck,
  Utensils,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { DeliveryRecord, FoodCategory } from "@/lib/types";
import {
  Button,
  Card,
  EmptyState,
  Skeleton,
  StatusIndicator,
} from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { FoodSafetyPassportModal } from "@/components/intelligence/FoodSafetyPassportModal";

export function OrganizationIntelligenceWorkspace({
  deliveries,
  onRefreshParent,
}: {
  deliveries: DeliveryRecord[];
  onRefreshParent?: () => void | Promise<void>;
}) {
  const { notify } = useToast();
  const [subTab, setSubTab] = useState<"demand" | "compatibility" | "emergency" | "stock">("demand");
  const [loading, setLoading] = useState(true);

  const [demandPlan, setDemandPlan] = useState<Record<string, unknown> | null>(null);
  const [compatList, setCompatList] = useState<Array<Record<string, unknown>>>([]);
  const [emergReqs, setEmergReqs] = useState<Array<Record<string, unknown>>>([]);
  const [stockData, setStockData] = useState<{ summary: Record<string, number>; items: Array<Record<string, unknown>> }>({
    summary: {},
    items: [],
  });

  // Demand Profile form
  const [beneficiaries, setBeneficiaries] = useState("120");
  const [dailyMeals, setDailyMeals] = useState("240");
  const [reqCats, setReqCats] = useState<FoodCategory[]>(["prepared_meals", "produce"]);
  const [currStockKg, setCurrStockKg] = useState("25");
  const [storCapKg, setStorCapKg] = useState("180");
  const [dietaryText, setDietaryText] = useState("");
  const [prefRadius, setPrefRadius] = useState("15");
  const [prepText, setPrepText] = useState("Commercial kitchen, Refrigerated intake");
  const [savingProfile, setSavingProfile] = useState(false);

  // Emergency request form
  const [emgCat, setEmgCat] = useState<FoodCategory>("prepared_meals");
  const [emgKg, setEmgKg] = useState("45");
  const [emgBeneficiaries, setEmgBeneficiaries] = useState("90");
  const [emgPref, setEmgPref] = useState<"delivery" | "collection" | "either">("delivery");
  const [emgNotes, setEmgNotes] = useState("");
  const [emgBusy, setEmgBusy] = useState(false);

  // Distribution modal
  const [distStock, setDistStock] = useState<Record<string, unknown> | null>(null);
  const [distKg, setDistKg] = useState("10");
  const [distPeople, setDistPeople] = useState("25");
  const [distNotes, setDistNotes] = useState("");
  const [distBusy, setDistBusy] = useState(false);

  // Receipt confirmation modal
  const [receiptDelivery, setReceiptDelivery] = useState<DeliveryRecord | null>(null);
  const [recKg, setRecKg] = useState("");
  const [recCond, setRecCond] = useState<"intact" | "partial_damage" | "temperature_concern" | "short_quantity">("intact");
  const [recSignatory, setRecSignatory] = useState("");
  const [recNotes, setRecNotes] = useState("");
  const [recBusy, setRecBusy] = useState(false);

  // Passport
  const [passportLotId, setPassportLotId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dp, cmp, emg, stk] = await Promise.all([
        api.getOrganizationDemandPlan(),
        api.getOrganizationCompatibility(),
        api.listEmergencyRequests(),
        api.getOrganizationStock(),
      ]);
      setDemandPlan(dp);
      const p = dp.profile as Record<string, unknown> | null;
      if (p) {
        setBeneficiaries(String(p.beneficiaries_count ?? 120));
        setDailyMeals(String(p.daily_meal_requirements ?? 240));
        if (Array.isArray(p.required_categories)) setReqCats(p.required_categories as FoodCategory[]);
        setCurrStockKg(String(p.current_stock_kg ?? 0));
        setStorCapKg(String(p.storage_capacity_kg ?? 180));
        if (Array.isArray(p.dietary_restrictions)) setDietaryText((p.dietary_restrictions as string[]).join(", "));
        setPrefRadius(String(p.preferred_collection_radius_km ?? 15));
        if (Array.isArray(p.preparation_facilities)) setPrepText((p.preparation_facilities as string[]).join(", "));
      }
      setCompatList(cmp.items || []);
      setEmergReqs(emg.items || []);
      setStockData({ summary: stk.summary || {}, items: stk.items || [] });
    } catch {
      // Handled per action
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await api.saveOrganizationDemandProfile({
        beneficiaries_count: Number(beneficiaries),
        daily_meal_requirements: Number(dailyMeals),
        required_categories: reqCats,
        current_stock_kg: Number(currStockKg),
        storage_capacity_kg: Number(storCapKg),
        dietary_restrictions: dietaryText.split(",").map((s) => s.trim()).filter(Boolean),
        preferred_collection_radius_km: Number(prefRadius),
        preparation_facilities: prepText.split(",").map((s) => s.trim()).filter(Boolean),
      });
      setDemandPlan(res);
      notify({ tone: "success", title: "Demand profile saved", message: "Community demand & matching criteria updated." });
      await loadAll();
      if (onRefreshParent) await onRefreshParent();
    } catch (err) {
      notify({ tone: "error", title: "Save failed", message: err instanceof ApiError ? err.message : "Check inputs." });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateEmergency = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmgBusy(true);
    try {
      const reqBy = new Date(Date.now() + 18 * 3600 * 1000).toISOString();
      await api.createEmergencyRequest({
        category: emgCat,
        required_kg: Number(emgKg),
        beneficiaries_count: Number(emgBeneficiaries),
        urgency: "critical",
        required_by: reqBy,
        fulfillment_preference: emgPref,
        additional_requirements: emgNotes.trim() || undefined,
      });
      notify({ tone: "success", title: "Emergency request broadcast", message: "Notified local donors and administrators." });
      setEmgNotes("");
      await loadAll();
    } catch (err) {
      notify({ tone: "error", title: "Request failed", message: err instanceof ApiError ? err.message : "Unable to submit." });
    } finally {
      setEmgBusy(false);
    }
  };

  const handleDistribute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!distStock) return;
    setDistBusy(true);
    try {
      await api.distributeOrganizationStock(String(distStock.id), {
        distributed_kg: Number(distKg),
        beneficiaries_served: Number(distPeople),
        notes: distNotes.trim() || undefined,
      });
      notify({ tone: "success", title: "Distribution logged", message: `Recorded ${distKg} kg served without double counting.` });
      setDistStock(null);
      await loadAll();
    } catch (err) {
      notify({ tone: "error", title: "Distribution blocked", message: err instanceof ApiError ? err.message : "Exceeds remaining stock." });
    } finally {
      setDistBusy(false);
    }
  };

  const handleConfirmReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptDelivery) return;
    setRecBusy(true);
    try {
      await api.recipientConfirmDelivery(receiptDelivery.id, {
        received_kg: Number(recKg),
        condition: recCond,
        signatory_name: recSignatory.trim(),
        notes: recNotes.trim() || undefined,
      });
      notify({
        tone: recCond === "intact" ? "success" : "warning",
        title: "Receipt verification recorded",
        message: "Inventory stock and verified sponsor metrics updated.",
      });
      setReceiptDelivery(null);
      await loadAll();
      if (onRefreshParent) await onRefreshParent();
    } catch (err) {
      notify({ tone: "error", title: "Confirmation failed", message: err instanceof ApiError ? err.message : "Try again." });
    } finally {
      setRecBusy(false);
    }
  };

  const unconfirmedDeliveries = deliveries.filter(
    (d) => ["collected", "in_transit", "delivered"].includes(d.status) && !(d as unknown as Record<string, unknown>).recipient_receipt_confirmed
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-white p-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "demand", label: "AI Demand Planner" },
            { id: "compatibility", label: "Food Compatibility" },
            { id: "emergency", label: "Emergency Requests" },
            { id: "stock", label: "Stock, Expiry & Receipt" },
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

      {loading && !demandPlan ? (
        <Skeleton className="h-64 w-full" />
      ) : subTab === "demand" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="sc-section-title">Community Demand Summary</h2>
              <StatusIndicator
                label={demandPlan?.preliminary ? "Preliminary" : "Verified History"}
                tone={demandPlan?.preliminary ? "warning" : "success"}
              />
            </div>
            <p className="text-xs text-ink-muted">{String(demandPlan?.data_basis_note || "")}</p>

            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                <span className="text-ink-muted block">Daily Need</span>
                <strong className="text-base text-forest">{String(demandPlan?.current_demand_kg ?? 0)} kg</strong>
              </div>
              <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                <span className="text-ink-muted block">In Stock</span>
                <strong className="text-base text-emerald">{String(demandPlan?.available_stock_kg ?? 0)} kg</strong>
              </div>
              <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                <span className="text-ink-muted block">Shortage</span>
                <strong className="text-base text-amber-safe">{String(demandPlan?.projected_shortage_kg ?? 0)} kg</strong>
              </div>
            </div>

            <div className="rounded-xl border border-border-subtle bg-mint-soft/40 p-3 text-xs text-forest">
              {String(demandPlan?.recommended_surplus_requirements || "")}
            </div>
          </Card>

          <Card className="lg:col-span-7 space-y-4">
            <h3 className="sc-section-title">Maintain Demand Profile</h3>
            <form onSubmit={handleSaveProfile} className="space-y-3 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-semibold text-forest mb-1">Beneficiaries Served</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={beneficiaries}
                    onChange={(e) => setBeneficiaries(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-forest mb-1">Daily Meal Requirement</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={dailyMeals}
                    onChange={(e) => setDailyMeals(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-semibold text-forest mb-1">Current Stock (kg)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    required
                    value={currStockKg}
                    onChange={(e) => setCurrStockKg(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-forest mb-1">Storage Cap (kg)</label>
                  <input
                    type="number"
                    min="5"
                    step="1"
                    required
                    value={storCapKg}
                    onChange={(e) => setStorCapKg(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-forest mb-1">Preferred Radius (km)</label>
                  <input
                    type="number"
                    min="1"
                    max="150"
                    required
                    value={prefRadius}
                    onChange={(e) => setPrefRadius(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                  />
                </div>
              </div>
              <div>
                <span className="block font-semibold text-forest mb-1.5">Required Food Categories</span>
                <div className="flex flex-wrap gap-1.5">
                  {(["prepared_meals", "produce", "bakery", "dairy", "groceries", "frozen_goods"] as FoodCategory[]).map((cat) => {
                    const active = reqCats.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() =>
                          setReqCats((prev) => (prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]))
                        }
                        className={`rounded-xl border px-3 py-1.5 capitalize cursor-pointer ${
                          active ? "border-forest bg-mint-soft text-forest font-semibold" : "border-border-subtle text-ink-muted"
                        }`}
                      >
                        {cat.replace("_", " ")}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-semibold text-forest mb-1">Dietary Restrictions (comma-separated)</label>
                  <input
                    type="text"
                    placeholder="e.g., peanuts, pork, dairy"
                    value={dietaryText}
                    onChange={(e) => setDietaryText(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-forest mb-1">Preparation Facilities</label>
                  <input
                    type="text"
                    placeholder="e.g., Commercial kitchen, Cold intake"
                    value={prepText}
                    onChange={(e) => setPrepText(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                  />
                </div>
              </div>
              <Button type="submit" disabled={savingProfile}>
                {savingProfile ? "Saving Profile..." : "Save Demand Profile"}
              </Button>
            </form>
          </Card>
        </div>
      ) : subTab === "compatibility" ? (
        <Card className="space-y-4">
          <div>
            <h2 className="sc-section-title">Smart Meal &amp; Food Compatibility Check</h2>
            <p className="text-xs text-ink-muted">
              Evaluates every open lot against dietary restrictions, cold-chain capabilities, receiving capacity, and independent safety rules.
            </p>
          </div>
          {compatList.length === 0 ? (
            <EmptyState icon={Utensils} title="No Active Surplus Lots" description="Available lots will be checked automatically against your profile." />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {compatList.map((item) => {
                const ok = Boolean(item.compatible);
                const reasons = (item.reasons as string[]) || [];
                const blockers = (item.blockers as string[]) || [];
                return (
                  <div
                    key={String(item.lot_id)}
                    className="rounded-2xl border border-border-subtle bg-canvas/70 p-4 text-xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-forest text-sm">{String(item.title)}</div>
                        <div className="text-ink-muted capitalize">
                          {String(item.category).replace("_", " ")} • {String(item.remaining_kg)} kg • {String(item.storage_requirement).replace("_", " ")}
                        </div>
                      </div>
                      <StatusIndicator label={String(item.suitability_label)} tone={ok ? "success" : "danger"} />
                    </div>
                    {blockers.length > 0 ? (
                      <div className="rounded-xl bg-danger-bg/60 px-3 py-2 text-danger">
                        {blockers.join(" ")}
                      </div>
                    ) : null}
                    <ul className="list-disc pl-4 space-y-0.5 text-ink-muted">
                      {reasons.map((r, idx) => (
                        <li key={idx}>{r}</li>
                      ))}
                    </ul>
                    <div className="pt-1 flex justify-end">
                      <Button size="sm" variant="outline" onClick={() => setPassportLotId(String(item.lot_id))}>
                        <FileText className="h-3.5 w-3.5" />
                        Passport
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      ) : subTab === "emergency" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5 space-y-3">
            <h2 className="sc-section-title">Post Emergency Food Request</h2>
            <p className="text-xs text-ink-muted">
              Urgent requests receive boosted matching priority and alert administrators &amp; donors immediately.
            </p>
            <form onSubmit={handleCreateEmergency} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-forest mb-1">Food Category</label>
                <select
                  value={emgCat}
                  onChange={(e) => setEmgCat(e.target.value as FoodCategory)}
                  className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                >
                  <option value="prepared_meals">Prepared Meals</option>
                  <option value="produce">Produce</option>
                  <option value="bakery">Bakery</option>
                  <option value="dairy">Dairy</option>
                  <option value="groceries">Groceries</option>
                  <option value="frozen_goods">Frozen Goods</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-forest mb-1">Required (kg)</label>
                  <input
                    type="number"
                    min="1"
                    step="0.5"
                    required
                    value={emgKg}
                    onChange={(e) => setEmgKg(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-forest mb-1">Beneficiaries</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={emgBeneficiaries}
                    onChange={(e) => setEmgBeneficiaries(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-forest mb-1">Fulfillment Preference</label>
                <select
                  value={emgPref}
                  onChange={(e) => setEmgPref(e.target.value as typeof emgPref)}
                  className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
                >
                  <option value="delivery">Delivery Required</option>
                  <option value="collection">Self Collection</option>
                  <option value="either">Either</option>
                </select>
              </div>
              <textarea
                rows={2}
                placeholder="Additional dietary or receiving instructions..."
                value={emgNotes}
                onChange={(e) => setEmgNotes(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-white px-3 py-2 text-sm"
              />
              <Button type="submit" disabled={emgBusy} className="w-full">
                {emgBusy ? "Broadcasting..." : "Submit Urgent Request"}
              </Button>
            </form>
          </Card>

          <Card className="lg:col-span-7 space-y-3">
            <h3 className="sc-section-title">Emergency Request Tracker</h3>
            {emergReqs.length === 0 ? (
              <EmptyState icon={AlertTriangle} title="No Emergency Requests" description="Urgent requests you submit appear here." />
            ) : (
              <div className="space-y-2.5">
                {emergReqs.map((er) => (
                  <div key={String(er.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas/70 p-3 text-xs">
                    <div>
                      <div className="font-semibold text-forest capitalize">
                        {String(er.category).replace("_", " ")} • {String(er.required_kg)} kg ({String(er.beneficiaries_count)} beneficiaries)
                      </div>
                      <div className="text-ink-muted">
                        Preference: {String(er.fulfillment_preference)} • Required by {new Date(String(er.required_by)).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusIndicator
                        label={String(er.status)}
                        tone={er.status === "matched" ? "success" : er.status === "open" ? "warning" : "neutral"}
                      />
                      {er.status === "open" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void api.cancelEmergencyRequest(String(er.id)).then(loadAll)}
                        >
                          Cancel
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          {unconfirmedDeliveries.length > 0 ? (
            <Card className="space-y-3 border-emerald/40 bg-mint-soft/20">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-emerald" />
                <h3 className="sc-card-title">Confirm Received Deliveries</h3>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {unconfirmedDeliveries.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-white p-3 text-xs">
                    <div>
                      <div className="font-semibold text-forest">{d.inventory_title}</div>
                      <div className="text-ink-muted">{d.allocated_kg} kg from {d.business_name} ({d.status.replace("_", " ")})</div>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => {
                        setReceiptDelivery(d);
                        setRecKg(String(d.allocated_kg));
                        setRecCond("intact");
                        setRecSignatory("");
                        setRecNotes("");
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Confirm Receipt
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}

          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="sc-section-title">Food Stock Expiry &amp; Beneficiary Distribution</h2>
                <p className="text-xs text-ink-muted">
                  Received stock auto-syncs upon confirmed delivery; distributed kg are deducted without double counting or collecting beneficiary PII.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <StatusIndicator label={`Remaining: ${stockData.summary.total_available_remaining_kg ?? 0} kg`} tone="success" />
                <StatusIndicator label={`Distributed: ${stockData.summary.total_distributed_kg ?? 0} kg`} tone="info" />
              </div>
            </div>

            {stockData.items.length === 0 ? (
              <EmptyState icon={Boxes} title="No Received Stock Yet" description="Confirmed surplus deliveries are added here automatically for expiry and meal tracking." />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {stockData.items.map((stk) => {
                  const rem = Number(stk.remaining_kg ?? 0);
                  const alert = String(stk.expiry_alert || "normal");
                  return (
                    <div key={String(stk.id)} className="rounded-2xl border border-border-subtle bg-canvas/70 p-4 text-xs space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-forest text-sm">{String(stk.title)}</div>
                          <div className="text-ink-muted">
                            Received {String(stk.received_kg)} kg • Distributed {String(stk.distributed_kg)} kg •{" "}
                            <strong className="text-forest">{rem} kg left</strong>
                          </div>
                        </div>
                        <StatusIndicator
                          label={alert.replace("_", " ")}
                          tone={alert === "expired" || alert === "urgent_24h" ? "danger" : alert === "soon_72h" ? "warning" : "success"}
                        />
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <Button size="sm" variant="outline" onClick={() => setPassportLotId(String(stk.lot_id))}>
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Passport
                        </Button>
                        {rem > 0.1 ? (
                          <Button
                            size="sm"
                            onClick={() => {
                              setDistStock(stk);
                              setDistKg(String(Math.min(rem, 10)));
                              setDistPeople("20");
                              setDistNotes("");
                            }}
                          >
                            <Package className="h-3.5 w-3.5" />
                            Log Distribution
                          </Button>
                        ) : (
                          <StatusIndicator label="Fully Distributed" tone="success" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Distribution Modal */}
      <ModalDialog open={Boolean(distStock)} onClose={() => setDistStock(null)} title="Record Beneficiary Distribution">
        <form onSubmit={handleDistribute} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-forest mb-1">Distributed (kg)</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                required
                value={distKg}
                onChange={(e) => setDistKg(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-border-subtle px-3 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-forest mb-1">Beneficiaries Served (count only)</label>
              <input
                type="number"
                min="1"
                required
                value={distPeople}
                onChange={(e) => setDistPeople(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-border-subtle px-3 text-sm"
              />
            </div>
          </div>
          <textarea
            rows={2}
            placeholder="Program or meal service notes (do not enter personal beneficiary data)"
            value={distNotes}
            onChange={(e) => setDistNotes(e.target.value)}
            className="w-full rounded-xl border border-border-subtle px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDistStock(null)}>Cancel</Button>
            <Button type="submit" disabled={distBusy}>{distBusy ? "Saving..." : "Log Distribution"}</Button>
          </div>
        </form>
      </ModalDialog>

      {/* Independent Receipt Confirmation Modal */}
      <ModalDialog open={Boolean(receiptDelivery)} onClose={() => setReceiptDelivery(null)} title="Verify Delivery Receipt">
        <form onSubmit={handleConfirmReceipt} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-forest mb-1">Received Quantity (kg)</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                required
                value={recKg}
                onChange={(e) => setRecKg(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-border-subtle px-3 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-forest mb-1">Condition Assessment</label>
              <select
                value={recCond}
                onChange={(e) => setRecCond(e.target.value as typeof recCond)}
                className="min-h-10 w-full rounded-xl border border-border-subtle px-3 text-sm"
              >
                <option value="intact">Intact &amp; Safe</option>
                <option value="short_quantity">Short Quantity</option>
                <option value="partial_damage">Partial Damage</option>
                <option value="temperature_concern">Temperature Concern</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold text-forest mb-1">Receiving Staff Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={recSignatory}
              onChange={(e) => setRecSignatory(e.target.value)}
              className="min-h-10 w-full rounded-xl border border-border-subtle px-3 text-sm"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Inspection notes..."
            value={recNotes}
            onChange={(e) => setRecNotes(e.target.value)}
            className="w-full rounded-xl border border-border-subtle px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReceiptDelivery(null)}>Cancel</Button>
            <Button type="submit" disabled={recBusy}>{recBusy ? "Confirming..." : "Confirm Delivery Receipt"}</Button>
          </div>
        </form>
      </ModalDialog>

      <FoodSafetyPassportModal
        lotId={passportLotId}
        open={Boolean(passportLotId)}
        onClose={() => setPassportLotId(null)}
      />
    </div>
  );
}

