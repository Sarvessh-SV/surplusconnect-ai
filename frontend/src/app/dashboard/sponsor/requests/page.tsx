"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CreditCard, Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import type { FundingCampaign } from "@/lib/types";
import {
  Button,
  Card,
  EmptyState,
  ProgressBar,
  Skeleton,
  StatusIndicator,
} from "@/components/ui/primitives";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useSponsorWorkspace } from "@/components/sponsor/SponsorWorkspaceContext";

export default function SponsorFundingRequestsPage() {
  const {
    campaigns,
    errorMsg,
    refreshing,
    refresh,
    openPayPalModal,
  } = useSponsorWorkspace();

  const [objective, setObjective] = useState("all");
  const [recs, setRecs] = useState<Array<Record<string, unknown>>>([]);
  const [recLoading, setRecLoading] = useState(true);

  const loadRecommendations = useCallback(async () => {
    setRecLoading(true);
    try {
      const res = await api.getSponsorRecommendations({
        objective: objective === "all" ? undefined : objective,
      });
      setRecs(res.items || []);
    } catch {
      setRecs([]);
    } finally {
      setRecLoading(false);
    }
  }, [objective]);

  useEffect(() => {
    void loadRecommendations();
  }, [loadRecommendations]);

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Priority Matching"
        title="Funding Requests"
        description="Smart recommendations highlighting urgent food rescue gaps, transportation costs, and community priorities."
        icon={Sparkles}
        imageSrc="/media/volunteers-packing.jpg"
        imageAlt="Urgent community food delivery funding priorities"
        badgeText={`${recs.length} priority request${
          recs.length === 1 ? "" : "s"
        }`}
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      <div className="flex flex-wrap gap-2">
        {[
          { id: "all", label: "All Objectives" },
          { id: "food_redistribution", label: "Food Redistribution" },
          { id: "urgent_requirements", label: "Urgent Requirements" },
          { id: "transportation", label: "Transport & Cold Chain" },
        ].map((obj) => (
          <button
            key={obj.id}
            type="button"
            onClick={() => setObjective(obj.id)}
            className={`min-h-9 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
              objective === obj.id
                ? "border-[#172F28] bg-[#172F28] text-[#B6DC76]"
                : "border-[#DFDAC8] bg-white text-[#245443] hover:border-[#49A078]"
            }`}
          >
            {obj.label}
          </button>
        ))}
      </div>

      {recLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : recs.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={Sparkles}
            title="No Open Funding Gaps"
            description="All prioritized campaigns under this objective are currently funded."
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {recs.map((rec, idx) => {
            const campId = String(rec.campaign_id || rec.id || "");
            const matchedCampaign: FundingCampaign | undefined =
              campaigns.find((c) => c.id === campId);
            const targetUsd = Number(rec.required_amount_usd ?? 0);
            const fundedUsd = Number(rec.funded_amount_usd ?? 0);
            const gapUsd = Number(
              rec.remaining_gap_usd ?? Math.max(0, targetUsd - fundedUsd)
            );

            return (
              <Card
                key={campId || idx}
                className="flex flex-col justify-between gap-4 border-[#DFDAC8] bg-white"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-[#172F28] truncate">
                        {String(rec.title || "Priority Rescue Route")}
                      </h2>
                      <p className="text-xs text-[#52635B]">
                        {String(rec.organization_name || "Verified Charity")} •{" "}
                        {String(rec.allocated_kg ?? 0)} kg
                      </p>
                    </div>
                    <StatusIndicator
                      label={`Score ${String(rec.recommendation_score ?? "Top")}`}
                      tone="info"
                    />
                  </div>

                  <p className="rounded-xl border border-[#E3DFD0] bg-[#FAF8F2] px-3 py-2 text-xs text-[#52635B] leading-relaxed">
                    {String(
                      rec.recommendation_reason ||
                        (Array.isArray(rec.reasons)
                          ? rec.reasons.join(" • ")
                          : "") ||
                        "Urgent transport gap requiring sponsor support."
                    )}
                  </p>

                  <ProgressBar
                    value={fundedUsd}
                    max={Math.max(1, targetUsd)}
                    label={`$${fundedUsd.toFixed(2)} raised of $${targetUsd.toFixed(2)}`}
                    sublabel={`$${gapUsd.toFixed(2)} needed`}
                  />
                </div>

                {matchedCampaign && matchedCampaign.status === "open" ? (
                  <div className="flex justify-end border-t border-[#E3DFD0] pt-3">
                    <Button
                      size="sm"
                      onClick={() => openPayPalModal(matchedCampaign)}
                    >
                      <CreditCard className="h-4 w-4" />
                      Fund Request via PayPal
                    </Button>
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}
    </BusinessPageTransition>
  );
}

