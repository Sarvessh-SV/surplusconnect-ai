"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Award,
  KeyRound,
  RefreshCw,
  Route,
  ThermometerSnowflake,
  Truck,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { DeliveryRecord } from "@/lib/types";
import { Button, Card, EmptyState, Skeleton, StatusIndicator } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/ToastProvider";

export function DeliveryIntelligenceWorkspace({
  deliveries,
  onRefreshParent,
}: {
  deliveries: DeliveryRecord[];
  onRefreshParent?: () => void | Promise<void>;
}) {
  const { user, refreshUser } = useAuth();
  const { notify } = useToast();
  const [subTab, setSubTab] = useState<"queue" | "route" | "custody" | "vehicle" | "performance">("queue");
  const [loading, setLoading] = useState(true);

  const [jobQueue, setJobQueue] = useState<Array<Record<string, unknown>>>([]);
  const [performance, setPerformance] = useState<Record<string, number>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [routePlan, setRoutePlan] = useState<Record<string, unknown> | null>(null);
  const [routingBusy, setRoutingBusy] = useState(false);

  // Custody & Temperature
  const [activeDelivId, setActiveDelivId] = useState<string>(deliveries[0]?.id || "");
  const [custodyData, setCustodyData] = useState<Record<string, unknown> | null>(null);
  const [otpInput, setOtpInput] = useState("");
  const [collectedKg, setCollectedKg] = useState("");
  const [tempReading, setTempReading] = useState("3.4");
  const [tempLogs, setTempLogs] = useState<Array<Record<string, unknown>>>([]);
  const [failReason, setFailReason] = useState("");
  const [failCat, setFailCat] = useState("vehicle_or_access");

  // Vehicle profile
  const [vehType, setVehType] = useState(user?.vehicle_type || "refrigerated_van");
  const [vehCap, setVehCap] = useState(String(user?.vehicle_capacity_kg || 350));
  const [coldCert, setColdCert] = useState(Boolean(user?.cold_chain_certified));
  const [refrigAvail, setRefrigAvail] = useState(Boolean(user?.refrigeration_available ?? user?.cold_chain_certified));
  const [tempMon, setTempMon] = useState(Boolean(user?.temperature_monitoring_available));
  const [availStatus, setAvailStatus] = useState(user?.availability_status || "available");
  const [vehBusy, setVehBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [jq, perf] = await Promise.all([api.getDeliveryJobQueue(), api.getDriverPerformance()]);
      setJobQueue((jq.items as Array<Record<string, unknown>>) || []);
      setPerformance(perf || {});
      if (!activeDelivId && deliveries[0]) {
        setActiveDelivId(deliveries[0].id);
        setCollectedKg(String(deliveries[0].allocated_kg));
      }
    } catch {
      // ignore transient
    } finally {
      setLoading(false);
    }
  }, [activeDelivId, deliveries]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!activeDelivId) return;
    void api.getDeliveryCustody(activeDelivId).then(setCustodyData).catch(() => setCustodyData(null));
    void api.listColdChainTemperatures(activeDelivId).then((r) => setTempLogs(r.items || [])).catch(() => setTempLogs([]));
    const matched = deliveries.find((d) => d.id === activeDelivId);
    if (matched) setCollectedKg(String(matched.allocated_kg));
  }, [activeDelivId, deliveries]);

  const handleMultiStop = async () => {
    if (selectedIds.length === 0) return;
    setRoutingBusy(true);
    try {
      const res = await api.optimizeMultiStopRoute({ delivery_ids: selectedIds, travel_mode: "DRIVE" });
      setRoutePlan(res);
    } catch (err) {
      notify({ tone: "error", title: "Route planner failed", message: err instanceof ApiError ? err.message : "Try again." });
    } finally {
      setRoutingBusy(false);
    }
  };

  const handleVerifyPickup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDelivId) return;
    try {
      await api.verifyCustodyPickup(activeDelivId, {
        otp_code: otpInput.trim(),
        collected_kg: Number(collectedKg),
      });
      notify({ tone: "success", title: "Pickup custody verified", message: "Chain of custody timestamp & quantity locked." });
      setOtpInput("");
      await loadAll();
      if (onRefreshParent) await onRefreshParent();
    } catch (err) {
      notify({ tone: "error", title: "OTP verification failed", message: err instanceof ApiError ? err.message : "Invalid code." });
    }
  };

  const handleLogTemp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDelivId) return;
    try {
      const res = await api.logColdChainTemperature(activeDelivId, {
        temperature_c: Number(tempReading),
        source: "manual",
      });
      if (res.violation_incident) {
        notify({ tone: "error", title: "Cold-Chain Violation Alert", message: "Temperature excursion logged and escalated to Admin." });
      } else {
        notify({ tone: "success", title: "Temperature logged", message: `${tempReading}°C within policy threshold.` });
      }
      const listRes = await api.listColdChainTemperatures(activeDelivId);
      setTempLogs(listRes.items || []);
    } catch (err) {
      notify({ tone: "error", title: "Temperature log failed", message: err instanceof ApiError ? err.message : "Try again." });
    }
  };

  const handleReportFail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDelivId) return;
    try {
      await api.reportDeliveryFailure(activeDelivId, {
        reason: failReason.trim(),
        category: failCat,
        current_temperature_c: Number(tempReading),
      });
      notify({ tone: "warning", title: "Delivery failure recorded", message: "Recovery recommendations generated for operations team." });
      setFailReason("");
      await loadAll();
      if (onRefreshParent) await onRefreshParent();
    } catch (err) {
      notify({ tone: "error", title: "Report failed", message: err instanceof ApiError ? err.message : "Try again." });
    }
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setVehBusy(true);
    try {
      await api.updateVehicleProfile({
        vehicle_type: vehType,
        vehicle_capacity_kg: Number(vehCap),
        cold_chain_certified: coldCert,
        refrigeration_available: refrigAvail,
        temperature_monitoring_available: tempMon,
        availability_status: availStatus,
      });
      await refreshUser();
      notify({ tone: "success", title: "Vehicle profile updated", message: "Job compatibility & capacity rules updated." });
      await loadAll();
    } catch (err) {
      notify({ tone: "error", title: "Update failed", message: err instanceof ApiError ? err.message : "Try again." });
    } finally {
      setVehBusy(false);
    }
  };

  const routeStops = (routePlan?.stops as Array<Record<string, unknown>>) || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-white p-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "queue", label: "AI Job Prioritization" },
            { id: "route", label: "Multi-Stop Planner" },
            { id: "custody", label: "Custody, Temp & Recovery" },
            { id: "vehicle", label: "Vehicle Profile" },
            { id: "performance", label: "Driver Performance" },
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

      {loading && jobQueue.length === 0 ? (
        <Skeleton className="h-56 w-full" />
      ) : subTab === "queue" ? (
        <Card className="space-y-4">
          <div>
            <h2 className="sc-section-title">AI Prioritized Job Queue</h2>
            <p className="text-xs text-ink-muted">
              Ranked by spoilage urgency, safe delivery window, distance, and strict vehicle/cold-chain compatibility.
            </p>
          </div>
          {jobQueue.length === 0 ? (
            <EmptyState icon={Truck} title="No Dispatch Jobs Available" description="Open funded deliveries and active routes appear here ranked automatically." />
          ) : (
            <div className="space-y-2.5">
              {jobQueue.map((j) => {
                const eligible = Boolean(j.feasible);
                const reasons = (j.reasons as string[]) || [];
                return (
                  <div key={String(j.delivery_id)} className="rounded-xl border border-border-subtle bg-canvas/70 p-3.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-forest">
                        {String(j.inventory_title)} ({String(j.allocated_kg)} kg • {String(j.storage_requirement).replace("_", " ")})
                      </span>
                      <StatusIndicator
                        label={eligible ? `Priority ${j.priority_score}` : "Vehicle Incompatible / Blocked"}
                        tone={eligible ? "success" : "danger"}
                      />
                    </div>
                    <div className="text-ink-muted">
                      {String(j.business_name)} → {String(j.organization_name)} • {String(j.hours_until_expiry)}h shelf life
                    </div>
                    <div className="text-[11px] text-ink-muted">{reasons.join(" • ")}</div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      ) : subTab === "route" ? (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="sc-section-title">Smart Multi-Stop Route Planner</h2>
              <p className="text-xs text-ink-muted">
                Select deliveries to compute an optimal pickup-before-dropoff sequence respecting vehicle capacity.
              </p>
            </div>
            <Button size="sm" disabled={selectedIds.length === 0 || routingBusy} onClick={() => void handleMultiStop()}>
              <Route className="h-3.5 w-3.5" />
              {routingBusy ? "Optimizing..." : `Optimize (${selectedIds.length})`}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {deliveries.filter((d) => !["delivered", "cancelled", "quarantined"].includes(d.status)).map((d) => {
              const checked = selectedIds.includes(d.id);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() =>
                    setSelectedIds((prev) => (prev.includes(d.id) ? prev.filter((i) => i !== d.id) : [...prev, d.id]))
                  }
                  className={`rounded-xl border px-3 py-1.5 text-xs cursor-pointer ${
                    checked ? "border-forest bg-mint-soft text-forest font-semibold" : "border-border-subtle text-ink-muted"
                  }`}
                >
                  {d.inventory_title} ({d.allocated_kg} kg)
                </button>
              );
            })}
          </div>
          {routePlan ? (
            routePlan.feasible === false ? (
              <div className="rounded-xl border border-red-200 bg-danger-bg px-3 py-2 text-xs text-danger">
                {String(routePlan.error)}
              </div>
            ) : (
              <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3 text-xs">
                <div className="font-semibold text-forest">
                  Total Distance: {String(routePlan.total_distance_km)} km · Est. Duration: {String(routePlan.total_estimated_minutes)} min
                </div>
                {routeStops.map((s) => (
                  <div key={String(s.sequence)} className="flex items-center justify-between rounded-lg bg-white px-3 py-2 border border-border-subtle">
                    <span>
                      <strong>#{String(s.sequence)} {String(s.action).toUpperCase()}</strong>: {String(s.stop_name)} ({String(s.item)})
                    </span>
                    <span className="text-ink-muted">
                      {String(s.leg_distance_km)} km • Load after: {String(s.load_after_stop_kg)} kg
                    </span>
                  </div>
                ))}
              </div>
            )
          ) : null}
        </Card>
      ) : subTab === "custody" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="sc-section-title flex items-center gap-1.5">
                <KeyRound className="h-4 w-4 text-emerald" />
                Digital Chain of Custody
              </h3>
              <select
                value={activeDelivId}
                onChange={(e) => setActiveDelivId(e.target.value)}
                className="min-h-9 rounded-xl border border-border-subtle bg-white px-2.5 text-xs"
              >
                {deliveries.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.inventory_title} ({d.status})
                  </option>
                ))}
              </select>
            </div>
            {custodyData ? (
              <div className="rounded-xl border border-border-subtle bg-canvas p-3 text-xs space-y-1">
                <div>Pickup OTP: <strong className="font-mono text-forest">{String(custodyData.pickup_otp)}</strong></div>
                <div className="text-[11px] text-ink-muted font-mono">{String(custodyData.qr_payload)}</div>
              </div>
            ) : null}
            <form onSubmit={handleVerifyPickup} className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Enter Pickup OTP"
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  className="min-h-10 rounded-xl border border-border-subtle bg-white px-3 text-sm"
                />
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  required
                  placeholder="Collected kg"
                  value={collectedKg}
                  onChange={(e) => setCollectedKg(e.target.value)}
                  className="min-h-10 rounded-xl border border-border-subtle bg-white px-3 text-sm"
                />
              </div>
              <Button type="submit" size="sm" disabled={!activeDelivId}>
                Verify Pickup Handover
              </Button>
            </form>

            <div className="border-t border-border-subtle pt-3 space-y-2">
              <div className="font-semibold text-xs text-danger flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" />
                Report Delivery Failure / Incident
              </div>
              <form onSubmit={handleReportFail} className="space-y-2 text-xs">
                <select
                  value={failCat}
                  onChange={(e) => setFailCat(e.target.value)}
                  className="min-h-9 w-full rounded-xl border border-border-subtle bg-white px-2.5"
                >
                  <option value="vehicle_or_access">Vehicle or Access Issue</option>
                  <option value="recipient_unavailable">Recipient Unavailable</option>
                  <option value="spoilage_or_temp">Spoilage / Temperature Excursion</option>
                  <option value="damaged_goods">Damaged Goods</option>
                </select>
                <input
                  type="text"
                  required
                  minLength={4}
                  placeholder="Describe failure reason..."
                  value={failReason}
                  onChange={(e) => setFailReason(e.target.value)}
                  className="min-h-9 w-full rounded-xl border border-border-subtle bg-white px-3"
                />
                <Button type="submit" size="sm" variant="danger" disabled={!activeDelivId}>
                  Report Failure &amp; Trigger Recovery
                </Button>
              </form>
            </div>
          </Card>

          <Card className="lg:col-span-6 space-y-4">
            <h3 className="sc-section-title flex items-center gap-1.5">
              <ThermometerSnowflake className="h-4 w-4 text-emerald" />
              Cold-Chain Temperature Readings
            </h3>
            <form onSubmit={handleLogTemp} className="flex gap-2 text-xs">
              <input
                type="number"
                step="0.1"
                min="-40"
                max="50"
                required
                value={tempReading}
                onChange={(e) => setTempReading(e.target.value)}
                className="min-h-10 flex-1 rounded-xl border border-border-subtle bg-white px-3 text-sm"
              />
              <Button type="submit" size="sm" disabled={!activeDelivId}>
                Log °C
              </Button>
            </form>
            {tempLogs.length === 0 ? (
              <p className="text-xs text-ink-muted">No temperature readings logged for this delivery yet.</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {tempLogs.map((t) => (
                  <div key={String(t.id)} className="flex items-center justify-between rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs">
                    <span>
                      <strong>{String(t.temperature_c)}°C</strong> ({String(t.source)})
                    </span>
                    <StatusIndicator
                      label={t.in_range ? "In Range" : "Violation"}
                      tone={t.in_range ? "success" : "danger"}
                    />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : subTab === "vehicle" ? (
        <Card className="space-y-4">
          <h2 className="sc-section-title">Vehicle &amp; Cold-Chain Capability Profile</h2>
          <form onSubmit={handleSaveVehicle} className="grid gap-3 sm:grid-cols-2 text-xs">
            <div>
              <label className="block font-semibold text-forest mb-1">Vehicle Type</label>
              <input
                type="text"
                value={vehType}
                onChange={(e) => setVehType(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-forest mb-1">Payload Capacity (kg)</label>
              <input
                type="number"
                min="10"
                value={vehCap}
                onChange={(e) => setVehCap(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-forest mb-1">Driver Availability</label>
              <select
                value={availStatus}
                onChange={(e) => setAvailStatus(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
              >
                <option value="available">Available</option>
                <option value="on_route">On Route</option>
                <option value="offline">Offline</option>
              </select>
            </div>
            <div className="flex flex-col justify-center gap-2 pt-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={refrigAvail} onChange={(e) => setRefrigAvail(e.target.checked)} />
                <span>Refrigeration Available</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={coldCert} onChange={(e) => setColdCert(e.target.checked)} />
                <span>Cold-Chain Certified</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={tempMon} onChange={(e) => setTempMon(e.target.checked)} />
                <span>Temperature Monitoring Equipped</span>
              </label>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={vehBusy}>{vehBusy ? "Saving..." : "Update Vehicle Profile"}</Button>
            </div>
          </form>
        </Card>
      ) : (
        <Card className="space-y-4">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-emerald" />
            <h2 className="sc-section-title">Driver Performance Intelligence</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Completed</span>
              <strong className="text-lg text-forest">{String(performance.completed_deliveries ?? 0)}</strong>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">On-Time Rate</span>
              <strong className="text-lg text-emerald">{String(performance.on_time_rate_pct ?? 0)}%</strong>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Cold-Chain Compliance</span>
              <strong className="text-lg text-forest">{String(performance.cold_chain_compliance_pct ?? 100)}%</strong>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <span className="text-ink-muted block">Verified Handovers</span>
              <strong className="text-lg text-forest">{String(performance.verified_handovers ?? 0)}</strong>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

