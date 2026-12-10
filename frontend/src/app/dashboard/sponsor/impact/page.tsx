"use client";

import React from "react";
import { BarChart3 } from "lucide-react";
import { SponsorIntelligenceWorkspace } from "@/components/intelligence/SponsorIntelligenceWorkspace";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useSponsorWorkspace } from "@/components/sponsor/SponsorWorkspaceContext";

export default function SponsorImpactAndReportsPage() {
  const { errorMsg, refreshing, refresh, openPayPalModal } =
    useSponsorWorkspace();

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Verified Outcomes"
        title="Impact & Reports"
        description="Track verified impact from funded → allocated → delivered → recipient confirmed, manage recurring pledges, and download CSV/JSON reports."
        icon={BarChart3}
        imageSrc="/media/fresh-vegetables.jpg"
        imageAlt="Verified social and sustainability impact reporting"
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      <SponsorIntelligenceWorkspace onSelectCampaignForPayPal={openPayPalModal} />
    </BusinessPageTransition>
  );
}

