"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarClock,
  CreditCard,
  Download,
  HeartHandshake,
  RefreshCw,
  Sparkles,
  Users,
} from "lucide-react";
import { api, ApiError, getStoredToken } from "@/lib/api";
import type { FundingCampaign } from "@/lib/types";
import {
  Button,
  Card,
  EmptyState,
  ProgressBar,
  Skeleton,
  StatusIndicator,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/ToastProvider";

export function SponsorIntelligenceWorkspace({
  onSelectCampaignForPayPal,
}: {
  onSelectCampaignForPayPal: (campaign: FundingCampaign) => void;
}) {
  const { notify } = useToast();
  const [subTab, setSubTab] = useState<"recommendations" | "impact" | "recurring">("recommendations");
  const [loading, setLoading] = useState(true);

  const [objective, setObjective] = useState("all");
  const [recs, setRecs] = useState<Array<Record<string, unknown>>>([]);
  const [impactData, setImpactData] = useState<Record<string, unknown> | null>(null);
  const [recurringData, setRecurringData] = useState<{
    capability: Record<string, unknown>;
    items: Array<Record<string, unknown>>;
  }>({ capability: {}, items: [] });

  // Recurring form
  const [recAmt, setRecAmt] = useState("50");
  const [recFreq, setRecFreq] = useState("monthly");
  const [recObj, setRecObj] = useState("food_redistribution");
  const [recAuth, setRecAuth] = useState(false);
  const [recBusy, setRecBusy] = useState(false);

  // Report date range
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [recRes, impRes, recurRes] = await Promise.all([
        api.getSponsorRecommendations({ objective: objective === "all" ? undefined : objective }),
        api.getSponsorImpactTracker({ start_date: startDate || undefined, end_date: endDate || undefined }),
        api.listRecurringSponsorships(),
      ]);
      setRecs(recRes.items || []);
      setImpactData(impRes);
      setRecurringData({ capability: recurRes.capability || {}, items: recurRes.items || [] });
    } catch {
      // handled cleanly
    } finally {
      setLoading(false);
    }
  }, [objective, startDate, endDate]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecBusy(true);
    try {
      await api.createRecurringSponsorship({
        amount_usd: Number(recAmt),
        frequency: recFreq,
        objective: recObj,
        start_date: new Date().toISOString(),
        authorization_confirmed: recAuth,
      });
      notify({ tone: "success", title: "Recurring pledge scheduled", message: "Authorization recorded; PayPal billing plan status displayed." });
      setRecAuth(false);
      await loadAll();
    } catch (err) {
      notify({ tone: "error", title: "Unable to create plan", message: err instanceof ApiError ? err.message : "Verify authorization checkbox." });
    } finally {
      setRecBusy(false);
    }
  };

  const handleDownloadReport = async (format: "csv" | "json") => {
    try {
      const token = getStoredToken();
      const url = api.getSponsorReportUrl(format, { start_date: startDate || undefined, end_date: endDate || undefined });
      const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : undefined });
      const blob = await res.blob();
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = dlUrl;
      a.download = `surplusconnect_impact_report.${format}`;
      a.click();
      URL.revokeObjectURL(dlUrl);
    } catch {
      notify({ tone: "error", title: "Report export failed", message: "Please try again." });
    }
  };

  const metrics = (impactData?.metrics as Record<string, number>) || {};
  const breakdown = (impactData?.campaigns as Array<Record<string, unknown>>) || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-white p-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "recommendations", label: "Impact Objectives & AI Recommendations" },
            { id: "impact", label: "Verified Impact Tracker & Reports" },
            { id: "recurring", label: "Recurring Plans" },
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

      {loading && !impactData ? (
        <Skeleton className="h-56 w-full" />
      ) : subTab === "recommendations" ? (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="sc-section-title flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-emerald" />
                AI Funding Recommendations
              </h2>
              <p className="text-xs text-ink-muted">
                Ranked by expiry urgency, community shortage, transport readiness, and collaborative funding progress.
              </p>
            </div>
            <select
              aria-label="Filter impact objective"
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              className="min-h-9 rounded-xl border border-border-subtle bg-white px-3 text-xs font-medium text-forest"
            >
              <option value="all">All Impact Objectives</option>
              <option value="urgent_requirements">Urgent Food Requirements</option>
              <option value="food_redistribution">Maximize Food Volume</option>
              <option value="transportation_costs">Long-Distance Transportation</option>
              <option value="support_organization">Specific Organization Support</option>
            </select>
          </div>

          {recs.length === 0 ? (
            <EmptyState icon={HeartHandshake} title="No Open Recommendations" description="Open delivery campaigns awaiting funding appear here ranked by impact." />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {recs.map((item) => {
                const camp = item.campaign as FundingCampaign;
                const reasons = (item.reasons as string[]) || [];
                const contribs = (item.collaborative_contributors as Array<Record<string, unknown>>) || [];
                return (
                  <div key={camp.id} className="flex flex-col justify-between gap-3 rounded-2xl border border-border-subtle bg-canvas/70 p-4 text-xs">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-semibold text-forest text-sm">{camp.title}</div>
                        <StatusIndicator label={`Match ${item.recommendation_score}`} tone="success" />
                      </div>
                      <ProgressBar
                        value={camp.funded_amount_usd}
                        max={camp.required_amount_usd}
                        label={`$${camp.funded_amount_usd.toFixed(2)} of $${camp.required_amount_usd.toFixed(2)}`}
                        sublabel={`Gap $${Number(item.remaining_gap_usd).toFixed(2)}`}
                      />
                      <ul className="list-disc pl-4 space-y-0.5 text-ink-muted">
                        {reasons.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                      {contribs.length > 0 ? (
                        <div className="inline-flex items-center gap-1 text-[11px] text-forest">
                          <Users className="h-3 w-3 text-emerald" />
                          <span>
                            Collaborative ({contribs.length} contributor{contribs.length > 1 ? "s" : ""})
                          </span>
                        </div>
                      ) : null}
                    </div>
                    <div className="flex justify-end border-t border-border-subtle pt-2.5">
                      <Button size="sm" onClick={() => onSelectCampaignForPayPal(camp)}>
                        <CreditCard className="h-3.5 w-3.5" />
                        Contribute via PayPal
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      ) : subTab === "impact" ? (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="sc-section-title">Verified Multi-Stage Impact Tracker &amp; Reports</h2>
              <p className="text-xs text-ink-muted">
                {String(impactData?.methodology || "")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="min-h-9 rounded-xl border border-border-subtle bg-white px-2" />
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="min-h-9 rounded-xl border border-border-subtle bg-white px-2" />
              <Button size="sm" variant="outline" onClick={() => void handleDownloadReport("csv")}>
                <Download className="h-3.5 w-3.5" />
                CSV Report
              </Button>
              <Button size="sm" variant="outline" onClick={() => void handleDownloadReport("json")}>
                <Download className="h-3.5 w-3.5" />
                JSON
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">1. Funded Food</span>
              <strong className="text-lg text-forest">{metrics.food_funded_kg ?? 0} kg</strong>
              <span className="block text-[11px] text-ink-muted">${(metrics.total_contribution_usd ?? 0).toFixed(2)} USD</span>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">2. Allocated Food</span>
              <strong className="text-lg text-forest">{metrics.food_allocated_kg ?? 0} kg</strong>
              <span className="block text-[11px] text-ink-muted">{metrics.campaigns_supported ?? 0} campaign(s)</span>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">3. Delivered Physical</span>
              <strong className="text-lg text-emerald">{metrics.food_delivered_kg ?? 0} kg</strong>
              <span className="block text-[11px] text-ink-muted">{metrics.deliveries_completed ?? 0} route(s)</span>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">4. Recipient Confirmed</span>
              <strong className="text-lg text-emerald">{metrics.recipient_confirmed_kg ?? 0} kg</strong>
              <span className="block text-[11px] text-ink-muted">{metrics.verified_meals_equivalent ?? 0} verified meals</span>
            </div>
          </div>

          {breakdown.length > 0 ? (
            <div className="space-y-2">
              {breakdown.map((c) => (
                <div key={String(c.campaign_id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-white px-3.5 py-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-forest">{String(c.title)}</span>
                    <span className="text-ink-muted block">{String(c.allocated_kg)} kg • Delivery: {String(c.delivery_status).replace("_", " ")}</span>
                  </div>
                  <StatusIndicator
                    label={String(c.lifecycle_stage).replace("_", " ")}
                    tone={c.recipient_confirmed ? "success" : c.lifecycle_stage === "delivered" ? "info" : "warning"}
                  />
                </div>
              ))}
            </div>
          ) : null}
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5 space-y-3">
            <h2 className="sc-section-title flex items-center gap-1.5">
              <CalendarClock className="h-4 w-4 text-emerald" />
              Optional Recurring Sponsorship Plan
            </h2>
            <p className="text-xs text-ink-muted">
              {String(recurringData.capability.note || "")}
            </p>
            <form onSubmit={handleCreateRecurring} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-forest mb-1">Amount (USD)</label>
                  <input type="number" min="2" step="1" required value={recAmt} onChange={(e) => setRecAmt(e.target.value)} className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm" />
                </div>
                <div>
                  <label className="block font-semibold text-forest mb-1">Frequency</label>
                  <select value={recFreq} onChange={(e) => setRecFreq(e.target.value)} className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm">
                    <option value="weekly">Weekly</option>
                    <option value="biweekly">Biweekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-forest mb-1">Impact Objective</label>
                <select value={recObj} onChange={(e) => setRecObj(e.target.value)} className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm">
                  <option value="food_redistribution">Food Redistribution</option>
                  <option value="urgent_requirements">Urgent Food Requirements</option>
                  <option value="transportation_costs">Transportation Logistics</option>
                </select>
              </div>
              <label className="flex items-start gap-2 rounded-xl border border-border-subtle bg-canvas p-2.5 cursor-pointer">
                <input type="checkbox" checked={recAuth} onChange={(e) => setRecAuth(e.target.checked)} className="mt-0.5" />
                <span>I explicitly authorize scheduling this recurring pledge plan (no automatic off-session charge occurs without PayPal Billing Plan confirmation).</span>
              </label>
              <Button type="submit" disabled={recBusy}>{recBusy ? "Saving..." : "Save Recurring Pledge Plan"}</Button>
            </form>
          </Card>

          <Card className="lg:col-span-7 space-y-3">
            <h3 className="sc-section-title">Active &amp; Paused Pledge Plans</h3>
            {recurringData.items.length === 0 ? (
              <EmptyState icon={CalendarClock} title="No Recurring Plans" description="Create an authorized recurring sponsorship plan on the left." />
            ) : (
              <div className="space-y-2.5">
                {recurringData.items.map((pl) => (
                  <div key={String(pl.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas/70 p-3 text-xs">
                    <div>
                      <div className="font-semibold text-forest capitalize">
                        ${Number(pl.amount_usd).toFixed(2)} / {String(pl.frequency)} • {String(pl.objective).replace("_", " ")}
                      </div>
                      <div className="text-ink-muted">{String(pl.payment_status).replace(/_/g, " ")}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusIndicator label={String(pl.status)} tone={pl.status === "active" ? "success" : "warning"} />
                      {pl.status === "active" ? (
                        <Button size="sm" variant="outline" onClick={() => void api.updateRecurringSponsorship(String(pl.id), "cancelled").then(loadAll)}>
                          Cancel Plan
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

