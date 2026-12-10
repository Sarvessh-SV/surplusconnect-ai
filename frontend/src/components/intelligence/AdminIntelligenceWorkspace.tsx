"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Award,
  CheckCircle2,
  Leaf,
  RefreshCw,
  Scale,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { Button, Card, EmptyState, Skeleton, StatusIndicator } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/ToastProvider";

export function AdminIntelligenceWorkspace({
  onRefreshParent,
}: {
  onRefreshParent?: () => void | Promise<void>;
}) {
  const { notify } = useToast();
  const [subTab, setSubTab] = useState<"anomalies" | "health" | "emergency" | "incidents" | "reconciliation" | "environment">("anomalies");
  const [loading, setLoading] = useState(true);

  const [anomalies, setAnomalies] = useState<Array<Record<string, unknown>>>([]);
  const [networkHealth, setNetworkHealth] = useState<Record<string, unknown> | null>(null);
  const [orgReliability, setOrgReliability] = useState<Array<Record<string, unknown>>>([]);
  const [emgSuggestions, setEmgSuggestions] = useState<Array<Record<string, unknown>>>([]);
  const [incidents, setIncidents] = useState<{
    safety_incidents: Array<Record<string, unknown>>;
    delivery_incidents: Array<Record<string, unknown>>;
  }>({ safety_incidents: [], delivery_incidents: [] });
  const [reconciliation, setReconciliation] = useState<Record<string, unknown> | null>(null);
  const [environment, setEnvironment] = useState<Record<string, unknown> | null>(null);

  // Filters & forms
  const [healthCity, setHealthCity] = useState("");
  const [healthCat, setHealthCat] = useState("all");
  const [scanBusy, setScanBusy] = useState(false);

  // Safety incident create form
  const [incLotId, setIncLotId] = useState("");
  const [incType, setIncType] = useState("suspected_spoilage");
  const [incDesc, setIncDesc] = useState("");
  const [incQuarantine, setIncQuarantine] = useState(true);
  const [incBusy, setIncBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [anRes, nhRes, relRes, emRes, incRes, recRes, envRes] = await Promise.all([
        api.listAnomalies(),
        api.getAdminNetworkHealth({ city: healthCity || undefined, category: healthCat }),
        api.getAdminOrgReliability(),
        api.getEmergencyAllocationSuggestions(),
        api.listSafetyIncidents(),
        api.getFinancialReconciliation(),
        api.getEnvironmentalImpact(),
      ]);
      setAnomalies(anRes.items || []);
      setNetworkHealth(nhRes);
      setOrgReliability(relRes.items || []);
      setEmgSuggestions(emRes.items || []);
      setIncidents(incRes);
      setReconciliation(recRes);
      setEnvironment(envRes);
    } catch {
      // handled cleanly
    } finally {
      setLoading(false);
    }
  }, [healthCity, healthCat]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleScanAnomalies = async () => {
    setScanBusy(true);
    try {
      const res = await api.scanAnomalies();
      setAnomalies(res.items || []);
      notify({
        tone: res.newly_flagged > 0 ? "warning" : "success",
        title: "Anomaly scan complete",
        message: `${res.newly_flagged} new review case(s) flagged.`,
      });
    } catch (err) {
      notify({ tone: "error", title: "Scan failed", message: err instanceof ApiError ? err.message : "Try again." });
    } finally {
      setScanBusy(false);
    }
  };

  const handleAnomalyDecision = async (caseId: string, decision: "dismissed" | "action_taken") => {
    try {
      await api.decideAnomaly(caseId, {
        decision,
        reviewer_notes: decision === "dismissed" ? "Verified acceptable by admin." : "Reviewed and escalated.",
      });
      notify({ tone: "success", title: "Case updated", message: `Anomaly marked ${decision.replace("_", " ")}.` });
      await loadAll();
    } catch (err) {
      notify({ tone: "error", title: "Update failed", message: err instanceof ApiError ? err.message : "Try again." });
    }
  };

  const handleCommitEmergency = async (reqId: string, orgId: string, invId: string, kg: number) => {
    try {
      await api.commitEmergencyAllocation({
        emergency_request_id: reqId,
        organization_id: orgId,
        inventory_id: invId,
        allocated_kg: kg,
        funding_mode: "sponsor_funded",
        notes: "Authorized via Admin Emergency Allocation.",
      });
      notify({ tone: "success", title: "Emergency allocation committed", message: `Allocated ${kg} kg and opened dispatch workflow.` });
      await loadAll();
      if (onRefreshParent) await onRefreshParent();
    } catch (err) {
      notify({ tone: "error", title: "Allocation failed", message: err instanceof ApiError ? err.message : "Try again." });
    }
  };

  const handleCreateSafetyIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    setIncBusy(true);
    try {
      await api.createSafetyIncident({
        lot_id: incLotId.trim(),
        incident_type: incType,
        severity: "high",
        description: incDesc.trim(),
        quarantine_lot: incQuarantine,
      });
      notify({
        tone: "warning",
        title: incQuarantine ? "Incident logged & lot quarantined" : "Safety incident logged",
        message: `Affected batch ${incLotId} updated.`,
      });
      setIncLotId("");
      setIncDesc("");
      await loadAll();
      if (onRefreshParent) await onRefreshParent();
    } catch (err) {
      notify({ tone: "error", title: "Incident creation failed", message: err instanceof ApiError ? err.message : "Verify lot ID." });
    } finally {
      setIncBusy(false);
    }
  };

  const zones = (networkHealth?.zones as Array<Record<string, unknown>>) || [];
  const bottlenecks = (networkHealth?.delivery_bottlenecks as Array<Record<string, unknown>>) || [];
  const reconSummary = (reconciliation?.summary as Record<string, number>) || {};
  const reconDiscrepancies = (reconciliation?.discrepancies as Array<Record<string, unknown>>) || [];
  const envPhysical = (environment?.physical_outcomes as Record<string, number>) || {};
  const envEstimated = (environment?.estimated_impacts as Record<string, number>) || {};
  const envMethod = (environment?.methodology as Record<string, string>) || {};

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-white p-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "anomalies", label: "AI Anomaly Center" },
            { id: "health", label: "Network Health & Trust" },
            { id: "emergency", label: "Emergency Allocation" },
            { id: "incidents", label: "Safety Incident Center" },
            { id: "reconciliation", label: "Financial Reconciliation" },
            { id: "environment", label: "Environmental Analytics" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`min-h-9 rounded-xl px-3 text-xs font-semibold transition-colors cursor-pointer ${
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

      {loading && !networkHealth ? (
        <Skeleton className="h-56 w-full" />
      ) : subTab === "anomalies" ? (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="sc-section-title flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-emerald" />
                AI Anomaly Detection Review Center
              </h2>
              <p className="text-xs text-ink-muted">
                Flags duplicate listings, over-allocations, repeated failures, and PayPal discrepancies for human review — never auto-penalizes users.
              </p>
            </div>
            <Button size="sm" disabled={scanBusy} onClick={() => void handleScanAnomalies()}>
              <Activity className="h-3.5 w-3.5" />
              {scanBusy ? "Scanning..." : "Run Anomaly Scan"}
            </Button>
          </div>
          {anomalies.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="No Active Anomaly Cases" description="Run an anomaly scan to verify inventory, deliveries, and payment integrity." />
          ) : (
            <div className="space-y-2.5">
              {anomalies.map((c) => (
                <div key={String(c.id)} className="rounded-xl border border-border-subtle bg-canvas/70 p-3.5 text-xs space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-forest capitalize">{String(c.anomaly_type).replace(/_/g, " ")}</div>
                      <p className="text-ink-muted mt-0.5">{String(c.evidence)}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StatusIndicator label={String(c.severity)} tone={c.severity === "critical" || c.severity === "high" ? "danger" : "warning"} />
                      <StatusIndicator label={String(c.status).replace("_", " ")} tone={c.status === "open" ? "warning" : "success"} />
                    </div>
                  </div>
                  {c.status === "open" ? (
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => void handleAnomalyDecision(String(c.id), "dismissed")}>
                        Dismiss
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => void handleAnomalyDecision(String(c.id), "action_taken")}>
                        Mark Resolved
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : subTab === "health" ? (
        <div className="space-y-4">
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="sc-section-title">Network Health &amp; Supply-Demand Balancer</h2>
                <p className="text-xs text-ink-muted">Confidence: {String(networkHealth?.confidence || "preliminary_baseline")}</p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <input
                  type="text"
                  placeholder="Filter area/city..."
                  value={healthCity}
                  onChange={(e) => setHealthCity(e.target.value)}
                  className="min-h-9 rounded-xl border border-border-subtle bg-white px-3"
                />
                <select value={healthCat} onChange={(e) => setHealthCat(e.target.value)} className="min-h-9 rounded-xl border border-border-subtle bg-white px-2.5">
                  <option value="all">All Categories</option>
                  <option value="prepared_meals">Prepared Meals</option>
                  <option value="produce">Produce</option>
                  <option value="bakery">Bakery</option>
                  <option value="dairy">Dairy</option>
                </select>
              </div>
            </div>

            {bottlenecks.length > 0 ? (
              <div className="rounded-xl border border-amber-300 bg-amber-bg/40 p-3 text-xs space-y-1">
                <div className="font-semibold text-amber-safe">Operational Bottlenecks</div>
                {bottlenecks.map((b, i) => (
                  <div key={i} className="text-forest">
                    {String(b.area)} ({String(b.category)}): {String(b.reason)}
                  </div>
                ))}
              </div>
            ) : null}

            <div className="grid gap-3 md:grid-cols-2">
              {zones.map((z, idx) => (
                <div key={idx} className="rounded-xl border border-border-subtle bg-canvas/70 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-forest capitalize">{String(z.area)} • {String(z.category).replace("_", " ")}</span>
                    <StatusIndicator
                      label={String(z.signal).replace("_", " ")}
                      tone={z.signal === "insufficient_supply" ? "danger" : z.signal === "excess_surplus" ? "warning" : "success"}
                    />
                  </div>
                  <div className="text-ink-muted">
                    Supply {String(z.active_supply_kg)} kg • Demand {String(Number(z.declared_demand_kg) + Number(z.emergency_demand_kg))} kg • Couriers {String(z.available_couriers)} ({String(z.delivery_capacity_kg)} kg)
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="space-y-3">
            <h3 className="sc-section-title flex items-center gap-1.5">
              <Award className="h-4 w-4 text-emerald" />
              Organization Verification &amp; Operational Reliability
            </h3>
            <div className="grid gap-2.5 md:grid-cols-2">
              {orgReliability.map((o) => (
                <div key={String(o.organization_id)} className="rounded-xl border border-border-subtle bg-canvas/70 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-forest">{String(o.organization_name)}</span>
                    <StatusIndicator label={o.verified ? "Verified" : "Unverified"} tone={o.verified ? "success" : "warning"} />
                  </div>
                  <div className="text-ink-muted">
                    Confirmations: {String(o.receipt_confirmations)}/{String(o.completed_deliveries)} • Record Completeness: {String(o.record_completeness_pct)}% • Disputes: {String(o.verified_disputes)}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : subTab === "emergency" ? (
        <Card className="space-y-4">
          <div>
            <h2 className="sc-section-title">Smart Emergency Allocation</h2>
            <p className="text-xs text-ink-muted">
              Matches open urgent community requests with verified surplus and courier availability. Requires administrator authorization to commit.
            </p>
          </div>
          {emgSuggestions.length === 0 ? (
            <EmptyState icon={AlertTriangle} title="No Open Emergency Requests" description="Urgent organization food requests appear here with recommended donor batches." />
          ) : (
            <div className="space-y-3">
              {emgSuggestions.map((entry) => {
                const er = entry.emergency_request as Record<string, unknown>;
                const cands = (entry.candidates as Array<Record<string, unknown>>) || [];
                return (
                  <div key={String(er.id)} className="rounded-2xl border border-border-subtle bg-canvas/70 p-4 text-xs space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <strong className="text-forest text-sm">{String(er.organization_name)}</strong>
                        <span className="block text-ink-muted">
                          Needs {String(er.required_kg)} kg of {String(er.category).replace("_", " ")} ({String(er.beneficiaries_count)} beneficiaries)
                        </span>
                      </div>
                      <StatusIndicator label={String(er.urgency)} tone="danger" />
                    </div>
                    {cands.length === 0 ? (
                      <div className="text-ink-muted italic">No safe compatible surplus inventory currently matches this category/storage.</div>
                    ) : (
                      <div className="space-y-2">
                        {cands.map((cand) => (
                          <div key={String(cand.inventory_id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-border-subtle px-3 py-2">
                            <div>
                              <span className="font-semibold text-forest">{String(cand.inventory_title)}</span>
                              <span className="block text-[11px] text-ink-muted">{String(cand.rationale)}</span>
                            </div>
                            <Button
                              size="sm"
                              onClick={() =>
                                void handleCommitEmergency(
                                  String(er.id),
                                  String(er.organization_id),
                                  String(cand.inventory_id),
                                  Number(cand.recommended_kg)
                                )
                              }
                            >
                              Authorize {String(cand.recommended_kg)} kg
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      ) : subTab === "incidents" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5 space-y-3">
            <h2 className="sc-section-title flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-danger" />
              Log Incident &amp; Quarantine Lot
            </h2>
            <form onSubmit={handleCreateSafetyIncident} className="space-y-3 text-xs">
              <input
                type="text"
                required
                placeholder="Inventory Lot ID (e.g., lot-xxxx)"
                value={incLotId}
                onChange={(e) => setIncLotId(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
              />
              <select
                value={incType}
                onChange={(e) => setIncType(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
              >
                <option value="suspected_spoilage">Suspected Spoilage</option>
                <option value="temperature_violation">Temperature Violation</option>
                <option value="failed_handover">Failed Food Handover</option>
                <option value="quality_complaint">Quality Complaint</option>
                <option value="contamination">Contamination</option>
                <option value="recall">Supplier Recall</option>
              </select>
              <textarea
                rows={3}
                required
                minLength={5}
                placeholder="Incident description & evidence..."
                value={incDesc}
                onChange={(e) => setIncDesc(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-white px-3 py-2 text-sm"
              />
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={incQuarantine} onChange={(e) => setIncQuarantine(e.target.checked)} />
                <span>Immediately quarantine affected lot &amp; block allocation</span>
              </label>
              <Button type="submit" variant="danger" disabled={incBusy}>
                {incBusy ? "Processing..." : "Create Safety Incident"}
              </Button>
            </form>
          </Card>

          <Card className="lg:col-span-7 space-y-3">
            <h3 className="sc-section-title">Active Food Safety &amp; Delivery Incidents</h3>
            {incidents.safety_incidents.length === 0 && incidents.delivery_incidents.length === 0 ? (
              <EmptyState icon={CheckCircle2} title="No Safety Incidents" description="Cold-chain alerts, recalls, and delivery failure cases appear here." />
            ) : (
              <div className="space-y-2.5">
                {incidents.safety_incidents.map((s) => (
                  <div key={String(s.id)} className="rounded-xl border border-border-subtle bg-canvas/70 p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-forest capitalize">{String(s.incident_type).replace(/_/g, " ")} ({String(s.lot_id)})</span>
                      <StatusIndicator label={s.quarantined ? "Quarantined" : String(s.status)} tone={s.quarantined ? "danger" : "warning"} />
                    </div>
                    <p className="text-ink-muted">{String(s.description)}</p>
                    {s.status !== "resolved" && s.status !== "closed" ? (
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void api
                              .resolveSafetyIncident(String(s.id), {
                                status: "resolved",
                                resolution_notes: "Resolved after administrator inspection.",
                                release_quarantine: false,
                              })
                              .then(loadAll)
                          }
                        >
                          Resolve Incident
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : subTab === "reconciliation" ? (
        <Card className="space-y-4">
          <div className="flex items-center gap-2">
            <Scale className="h-5 w-5 text-emerald" />
            <div>
              <h2 className="sc-section-title">Financial Reconciliation Intelligence</h2>
              <p className="text-xs text-ink-muted">Compares PayPal captures, campaigns, and delivery payouts transparently without modifying ledger history.</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Sponsor Contributions</span>
              <strong className="text-lg text-forest">${Number(reconSummary.total_sponsor_contributions_usd ?? 0).toFixed(2)}</strong>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Partner Payouts</span>
              <strong className="text-lg text-forest">${Number(reconSummary.total_partner_payouts_usd ?? 0).toFixed(2)}</strong>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Unpaid Eligible Routes</span>
              <strong className="text-lg text-amber-safe">{String(reconSummary.unpaid_eligible_deliveries ?? 0)}</strong>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Flagged Discrepancies</span>
              <strong className={`text-lg ${reconDiscrepancies.length > 0 ? "text-danger" : "text-emerald"}`}>
                {reconDiscrepancies.length}
              </strong>
            </div>
          </div>
          {reconDiscrepancies.length > 0 ? (
            <div className="space-y-2">
              {reconDiscrepancies.map((d, i) => (
                <div key={i} className="rounded-xl border border-red-200 bg-danger-bg/50 px-3 py-2 text-xs text-danger">
                  <strong>{String(d.type)}:</strong> {String(d.detail)}
                </div>
              ))}
            </div>
          ) : null}
        </Card>
      ) : (
        <Card className="space-y-4">
          <div className="flex items-center gap-2">
            <Leaf className="h-5 w-5 text-emerald" />
            <div>
              <h2 className="sc-section-title">Environmental Impact Analytics</h2>
              <p className="text-xs text-ink-muted">{envMethod.distinction || ""}</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Physical Listed</span>
              <strong className="text-lg text-forest">{String(envPhysical.total_listed_kg ?? 0)} kg</strong>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Physical Delivered</span>
              <strong className="text-lg text-emerald">{String(envPhysical.physically_delivered_kg ?? 0)} kg</strong>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Recipient Confirmed</span>
              <strong className="text-lg text-emerald">{String(envPhysical.recipient_confirmed_kg ?? 0)} kg</strong>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Est. CO2e Avoided</span>
              <strong className="text-lg text-forest">{String(envEstimated.estimated_co2e_avoided_kg ?? 0)} kg</strong>
            </div>
          </div>
          <div className="rounded-xl border border-border-subtle bg-white p-3 text-xs text-ink-muted">
            <strong>Methodology:</strong> {envMethod.source_basis || "2.5 kg CO2e/kg EPA WARM baseline"}
          </div>
        </Card>
      )}
    </div>
  );
}

