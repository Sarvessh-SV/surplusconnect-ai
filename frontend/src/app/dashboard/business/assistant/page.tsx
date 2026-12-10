"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  Clock,
  MapPin,
  Package,
  Play,
  Send,
  ShieldAlert,
  Sparkles,
  Warehouse,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { AllocationRecord, OrganizationDemandForecast } from "@/lib/types";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  StatusIndicator,
} from "@/components/ui/primitives";
import { KpiCard } from "@/components/ui/KpiCard";
import { WorkflowStepper } from "@/components/ui/WorkflowStepper";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { AiDecisionExplanationCard } from "@/components/agent/AiResponseCard";
import { FallbackMatcherCard } from "@/components/agent/FallbackMatcherCard";
import { BusinessIntelligenceWorkspace } from "@/components/intelligence/BusinessIntelligenceWorkspace";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useBusinessWorkspace } from "@/components/business/BusinessWorkspaceContext";

const SUGGESTED_QUESTIONS = [
  "Find recipients for my surplus",
  "Show urgent inventory",
  "Analyze pending donations",
  "Find nearby organizations",
];

export default function BusinessAiAssistantPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const {
    lots,
    allocations,
    runs,
    approvals,
    loading,
    refreshing,
    errorMsg,
    refresh,
  } = useBusinessWorkspace();

  const [modeTab, setModeTab] = useState<"assistant" | "insights">("assistant");
  const [orgForecasts, setOrgForecasts] = useState<OrganizationDemandForecast[]>(
    []
  );
  const [selectedLotId, setSelectedLotId] = useState<string>("");
  const [question, setQuestion] = useState("");
  const [chatHistory, setChatHistory] = useState<
    Array<{
      id: string;
      question: string;
      answer: string;
      tool_calls: Array<{ name: string; args: Record<string, unknown> }>;
    }>
  >([]);
  const [asking, setAsking] = useState(false);
  const [coordinating, setCoordinating] = useState(false);
  const [detailAlloc, setDetailAlloc] = useState<AllocationRecord | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedLotId && (runs[0]?.inventory_id || lots[0]?.id)) {
      setSelectedLotId(runs[0]?.inventory_id || lots[0]?.id || "");
    }
  }, [lots, runs, selectedLotId]);

  useEffect(() => {
    if (!user) return;
    api
      .getDemandIntelligence("prepared_meals")
      .then((res) => setOrgForecasts(res.organizations || []))
      .catch(() => setOrgForecasts([]));
  }, [user]);

  const submitQuestion = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean) return;
    setLocalError(null);
    setAsking(true);
    try {
      const res = await api.chatAgent(clean);
      const replyText =
        res.response_text || res.answer || "Summary ready.";
      const normalizedTools = (res.tool_calls || []).map((tc) => ({
        name: tc.tool || tc.name || "platform_tool",
        args: tc.arguments || tc.args || {},
      }));
      setChatHistory((prev) => [
        {
          id: `${Date.now()}`,
          question: clean,
          answer: replyText,
          tool_calls: normalizedTools,
        },
        ...prev,
      ]);
      setQuestion("");
      await refresh({ silent: true });
    } catch (err) {
      setLocalError(
        err instanceof ApiError
          ? err.message
          : "Unable to reach the AI Assistant right now."
      );
    } finally {
      setAsking(false);
    }
  };

  const handleCoordinateBatch = async () => {
    if (!selectedLotId) return;
    setLocalError(null);
    setCoordinating(true);
    try {
      await api.coordinateAgent({
        inventory_id: selectedLotId,
        primary_radius_km: 10,
        max_fallback_radius_km: 75,
      });
      notify({
        tone: "success",
        title: "Matching completed",
        message: "Recipient eligibility, distance, and food safety checks finished.",
      });
      await refresh({ silent: true });
    } catch (err) {
      setLocalError(
        err instanceof ApiError
          ? err.message
          : "Unable to run recipient matching right now."
      );
    } finally {
      setCoordinating(false);
    }
  };

  const activeLot = useMemo(
    () => lots.find((l) => l.id === selectedLotId) || lots[0] || null,
    [lots, selectedLotId]
  );

  const activeRun = useMemo(
    () =>
      (activeLot
        ? runs.find((r) => r.inventory_id === activeLot.id)
        : runs[0]) || null,
    [runs, activeLot]
  );

  const activeAllocations = useMemo(() => {
    const targetLotId = activeLot?.id || activeRun?.inventory_id;
    return targetLotId
      ? allocations.filter((a) => a.inventory_id === targetLotId)
      : allocations.slice(0, 6);
  }, [allocations, activeLot, activeRun]);

  const capacityByOrgId = useMemo(() => {
    const map: Record<string, OrganizationDemandForecast> = {};
    for (const org of orgForecasts) {
      map[org.organization_id] = org;
    }
    return map;
  }, [orgForecasts]);

  const aiStats = useMemo(() => {
    const analyzed = lots.filter((l) => Boolean(l.analysis)).length;
    const matched = allocations.filter((a) => a.status !== "declined").length;
    const awaitingApproval = approvals.filter(
      (a) => a.status === "pending"
    ).length;
    const safetyAlerts = lots.filter(
      (l) =>
        l.analysis?.requires_safety_approval ||
        l.status === "awaiting_approval" ||
        l.status === "blocked_unsafe"
    ).length;
    return { analyzed, matched, awaitingApproval, safetyAlerts };
  }, [lots, allocations, approvals]);

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Intelligent Help"
        title="AI Assistant"
        description="Ask plain-language questions about your surplus, run recipient matching with clear explanations, and use smart planning and photo tools."
        icon={Sparkles}
        imageSrc="/media/prepared-meals.jpg"
        imageAlt="Prepared surplus meals checked for smart redistribution"
        badgeText={coordinating || asking ? "Scanning live data..." : "Connected to live backend"}
        actions={
          lots.length > 0 ? (
            <Button
              disabled={coordinating || !selectedLotId}
              onClick={() => void handleCoordinateBatch()}
              className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]"
            >
              <Play
                className={`h-4 w-4 ${coordinating ? "animate-spin" : ""}`}
              />
              {coordinating ? "Matching..." : "Find Best Matches"}
            </Button>
          ) : undefined
        }
      />

      <BusinessErrorBanner
        message={localError || errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {/* Mode Switcher */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-[#DFDAC8] bg-[#FAF8F2] p-1.5 w-fit shadow-2xs">
        {(
          [
            { id: "assistant", label: "Chat & Match Explainer" },
            { id: "insights", label: "Surplus Predictor, Scanner & Waste" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setModeTab(tab.id)}
            className={`min-h-9 rounded-xl px-4 text-xs font-semibold transition-all cursor-pointer ${
              modeTab === tab.id
                ? "bg-[#172F28] text-[#B6DC76] shadow-xs"
                : "text-[#245443] hover:bg-white/80"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {modeTab === "insights" ? (
        <BusinessIntelligenceWorkspace
          onRefreshParent={() => refresh({ silent: true })}
        />
      ) : loading && lots.length === 0 ? (
        <DashboardSkeleton />
      ) : (
        <>
          {/* AI Chat Interface */}
          <Card className="border-[#DFDAC8] bg-white space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#172F28] text-[#B6DC76]">
                  <Bot className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="sc-section-title">Ask About Your Surplus</h2>
                  <p className="text-xs text-[#52635B]">
                    Get instant answers checked against your live inventory, nearby NGOs, and food safety rules.
                  </p>
                </div>
              </div>
              {asking ? (
                <span className="inline-flex items-center gap-2 rounded-full bg-[#EAF4D9] px-3 py-1 text-xs font-semibold text-[#245443]">
                  <span className="h-2 w-2 rounded-full bg-[#49A078] motion-safe:animate-ping" />
                  Checking live records...
                </span>
              ) : null}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitQuestion(question);
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <input
                type="text"
                aria-label="Ask the AI assistant a question"
                placeholder="Example: Which items expire soonest, or who can receive 20 kg of bakery?"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                className="min-h-11 flex-1 rounded-xl border border-[#DFDAC8] bg-[#FAF8F2] px-4 text-sm text-[#172F28] placeholder:text-[#68756D]"
              />
              <Button
                type="submit"
                size="lg"
                disabled={asking || !question.trim()}
              >
                <Send className="h-4 w-4" />
                {asking ? "Analyzing..." : "Ask AI"}
              </Button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#52635B]">
                Suggested:
              </span>
              {SUGGESTED_QUESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  disabled={asking}
                  onClick={() => void submitQuestion(suggestion)}
                  className="rounded-full border border-[#DFDAC8] bg-[#FAF8F2] px-3 py-1.5 text-xs font-medium text-[#245443] hover:border-[#49A078] hover:bg-[#EAF4D9]/70 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>

            {chatHistory.length > 0 ? (
              <div className="space-y-3 pt-1">
                {chatHistory.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-[#CFE0D5] bg-[#EAF4D9]/35 p-4 space-y-2.5"
                  >
                    <div className="text-xs font-semibold text-[#245443]">
                      You asked: &ldquo;{item.question}&rdquo;
                    </div>
                    <p className="text-sm text-[#172F28] whitespace-pre-line leading-relaxed">
                      {item.answer}
                    </p>
                    {item.tool_calls.length > 0 ? (
                      <details className="rounded-xl border border-[#DFDAC8] bg-white px-3 py-2 text-xs text-[#52635B]">
                        <summary className="cursor-pointer font-medium text-[#245443]">
                          Data sources checked ({item.tool_calls.length})
                        </summary>
                        <ul className="mt-2 space-y-1 pl-4 list-disc">
                          {item.tool_calls.map((tc, idx) => (
                            <li key={idx} className="font-mono text-[11px]">
                              {tc.name}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </Card>

          {/* Compact Matching Stats */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Items Checked"
              value={aiStats.analyzed}
              helper={`${lots.length} total batch${lots.length === 1 ? "" : "es"}`}
              icon={Package}
              tone="forest"
            />
            <KpiCard
              label="Recipient Matches"
              value={aiStats.matched}
              helper="Eligible community matches"
              icon={CheckCircle2}
              tone="emerald"
            />
            <KpiCard
              label="Pending Reviews"
              value={aiStats.awaitingApproval}
              helper="Safety approvals waiting"
              icon={Clock}
              tone={aiStats.awaitingApproval > 0 ? "amber" : "forest"}
            />
            <KpiCard
              label="Safety Checks"
              value={aiStats.safetyAlerts}
              helper="Storage or expiry flags"
              icon={ShieldAlert}
              tone={aiStats.safetyAlerts > 0 ? "danger" : "emerald"}
            />
          </section>

          {/* Batch Matching Runner & Live Progress */}
          <Card className="border-[#DFDAC8] bg-white space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="sc-section-title">
                  Batch Matching &amp; Safety Trace
                </h2>
                <p className="text-xs text-[#52635B]">
                  Pick a surplus batch to see each AI verification step, distance expansion, and why organizations were selected.
                </p>
              </div>
              {lots.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Select surplus batch"
                    value={selectedLotId}
                    onChange={(e) => setSelectedLotId(e.target.value)}
                    className="min-h-10 rounded-xl border border-[#DFDAC8] bg-[#FAF8F2] px-3 text-xs font-medium text-[#172F28] max-w-xs"
                  >
                    {lots.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title} ({l.remaining_kg ?? l.quantity_kg} kg)
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    disabled={coordinating || !selectedLotId}
                    onClick={() => void handleCoordinateBatch()}
                  >
                    <Play
                      className={`h-3.5 w-3.5 ${coordinating ? "animate-spin" : ""}`}
                    />
                    {coordinating ? "Matching..." : "Run Matching"}
                  </Button>
                </div>
              ) : null}
            </div>

            {coordinating ? (
              <div className="rounded-2xl border border-[#49A078]/40 bg-[#EAF4D9]/55 p-4 flex items-center gap-3 text-xs font-semibold text-[#172F28]">
                <span className="h-3 w-3 rounded-full bg-[#49A078] motion-safe:animate-ping" />
                <span>
                  Running live food-safety checks, radius expansion, and NGO capacity matching...
                </span>
              </div>
            ) : null}

            <WorkflowStepper run={activeRun} />
          </Card>

          {/* Recommended Organizations */}
          <section className="space-y-3">
            <div>
              <h2 className="sc-section-title">Recommended Recipients</h2>
              <p className="text-xs text-[#52635B]">
                Organizations matched by distance, storage fit, daily need, and safety rules.
              </p>
            </div>

            {activeAllocations.length === 0 ? (
              <Card className="border-[#DFDAC8] bg-white">
                <EmptyState
                  icon={Warehouse}
                  title="No Recipient Matches Yet"
                  description="Select a surplus batch above and click Run Matching to generate eligible nearby recommendations."
                />
              </Card>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {activeAllocations.map((alloc) => {
                  const orgCap = capacityByOrgId[alloc.organization_id];
                  const safetyCleared =
                    alloc.status !== "awaiting_safety_approval";
                  return (
                    <Card
                      key={alloc.id}
                      className="flex flex-col justify-between gap-4 border-[#DFDAC8] bg-white hover:border-[#49A078] transition-all"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="sc-card-title truncate">
                              {alloc.organization_name}
                            </h3>
                            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-[#52635B]">
                              <MapPin className="h-3.5 w-3.5 text-[#49A078] shrink-0" />
                              {alloc.distance_km} km away
                            </p>
                          </div>
                          <StatusIndicator
                            label={safetyCleared ? "Safety Passed" : "Review Needed"}
                            tone={safetyCleared ? "success" : "warning"}
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#FAF8F2] p-3 text-xs">
                          <div>
                            <span className="text-[#52635B] block">Amount</span>
                            <span className="font-semibold text-[#172F28]">
                              {alloc.allocated_kg} kg
                            </span>
                          </div>
                          <div>
                            <span className="text-[#52635B] block">Capacity</span>
                            <span className="font-semibold text-[#172F28]">
                              {orgCap
                                ? `${orgCap.remaining_capacity_kg} kg`
                                : "Verified"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[#52635B] block">Score</span>
                            <span className="font-semibold text-[#245443]">
                              {alloc.match_score}/100
                            </span>
                          </div>
                        </div>

                        <p className="text-xs text-[#52635B] leading-relaxed line-clamp-2">
                          {alloc.match_rationale ||
                            `Matched on ${alloc.storage_requirement.replace(
                              "_",
                              " "
                            )} fit and ${alloc.distance_km} km proximity.`}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-[#E3DFD0] pt-3">
                        <StatusIndicator
                          label={alloc.status.replace(/_/g, " ")}
                          tone={
                            alloc.status === "declined" ? "danger" : "success"
                          }
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setDetailAlloc(alloc)}
                        >
                          Why Selected
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          {/* Explanations & Fallback Radius */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <AiDecisionExplanationCard
                run={activeRun}
                recipientCount={activeAllocations.length}
              />
            </div>
            <div className="lg:col-span-6">
              <FallbackMatcherCard
                lot={activeLot}
                allocations={activeAllocations}
                run={activeRun}
              />
            </div>
          </div>
        </>
      )}

      <ModalDialog
        open={Boolean(detailAlloc)}
        onClose={() => setDetailAlloc(null)}
        title={detailAlloc?.organization_name || "Match Details"}
        subtitle={
          detailAlloc
            ? `${detailAlloc.inventory_title} • ${detailAlloc.allocated_kg} kg`
            : undefined
        }
      >
        {detailAlloc ? (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-canvas p-4 text-xs">
              <div>
                <span className="text-ink-muted block">Distance</span>
                <strong className="text-forest">{detailAlloc.distance_km} km</strong>
              </div>
              <div>
                <span className="text-ink-muted block">Storage Fit</span>
                <strong className="text-forest capitalize">
                  {detailAlloc.storage_requirement.replace("_", " ")}
                </strong>
              </div>
              <div>
                <span className="text-ink-muted block">Match Score</span>
                <strong className="text-forest">{detailAlloc.match_score}/100</strong>
              </div>
              <div>
                <span className="text-ink-muted block">Courier</span>
                <strong className="text-forest">
                  {detailAlloc.recommended_partner?.partner_name || "Assigned on dispatch"}
                </strong>
              </div>
            </div>
            <div className="space-y-1">
              <div className="text-xs font-semibold text-forest">
                Why This Organization Was Matched
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">
                {detailAlloc.match_rationale}
              </p>
            </div>
            {detailAlloc.score_breakdown ? (
              <details className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink-muted">
                <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-forest">
                  <span>Score Breakdown</span>
                  <ChevronDown className="h-4 w-4" />
                </summary>
                <div className="mt-2">
                  Proximity {detailAlloc.score_breakdown.proximity_score} • Urgency{" "}
                  {detailAlloc.score_breakdown.urgency_score} • Demand Fit{" "}
                  {detailAlloc.score_breakdown.demand_fit_score} • Capacity{" "}
                  {detailAlloc.score_breakdown.capacity_fit_score}
                </div>
              </details>
            ) : null}
          </div>
        ) : null}
      </ModalDialog>
    </BusinessPageTransition>
  );
}

