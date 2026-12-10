"use client";

import React from "react";
import { Boxes } from "lucide-react";
import { OrganizationIntelligenceWorkspace } from "@/components/intelligence/OrganizationIntelligenceWorkspace";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useOrganizationWorkspace } from "@/components/organization/OrganizationWorkspaceContext";

export default function OrganizationCommunityDemandPage() {
  const { deliveries, errorMsg, refreshing, refresh } =
    useOrganizationWorkspace();

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Needs & Stock Control"
        title="Community Demand & Stock"
        description="Manage beneficiary requirements, dietary compatibility, urgent requests, received stock expiry alerts, and meals distributed."
        icon={Boxes}
        imageSrc="/media/produce-market.jpg"
        imageAlt="Community food requirements and stock storage"
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      <OrganizationIntelligenceWorkspace
        deliveries={deliveries}
        onRefreshParent={() => refresh({ silent: true })}
      />
    </BusinessPageTransition>
  );
}

