"use client";

import React, { useMemo, useState } from "react";
import { CreditCard, HeartHandshake } from "lucide-react";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  ProgressBar,
  StatusIndicator,
} from "@/components/ui/primitives";
import { SearchFilterBar } from "@/components/ui/SearchFilterBar";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useSponsorWorkspace } from "@/components/sponsor/SponsorWorkspaceContext";

export default function SponsorAvailableSponsorshipsPage() {
  const {
    campaigns,
    loading,
    refreshing,
    errorMsg,
    refresh,
    openPayPalModal,
  } = useSponsorWorkspace();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("open");

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (
        q &&
        !c.title.toLowerCase().includes(q) &&
        !c.organization_name.toLowerCase().includes(q) &&
        !c.business_name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [campaigns, searchQuery, statusFilter]);

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Funding Catalog"
        title="Available Sponsorships"
        description="Contribute toward verified delivery routes and bridge logistics funding gaps securely via PayPal Sandbox."
        icon={HeartHandshake}
        imageSrc="/media/community-meals.jpg"
        imageAlt="Food rescue delivery campaigns ready for sponsorship"
        badgeText={`${campaigns.filter((c) => c.status === "open").length} open campaign${
          campaigns.filter((c) => c.status === "open").length === 1 ? "" : "s"
        }`}
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      <SearchFilterBar
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search campaigns by food item, business, or charity..."
        filters={[
          {
            id: "camp-status",
            label: "Campaign Status",
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { label: "Open Campaigns", value: "open" },
              { label: "Funded Campaigns", value: "funded" },
              { label: "All Campaigns", value: "all" },
            ],
          },
        ]}
      />

      {loading && campaigns.length === 0 ? (
        <DashboardSkeleton />
      ) : filtered.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={HeartHandshake}
            title="No Campaigns Match This View"
            description="Open delivery funding requests appear here as organizations accept surplus donations."
            action={
              statusFilter !== "all" ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setStatusFilter("all")}
                >
                  Show All Campaigns
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((camp) => {
            const gap = Math.max(
              0,
              Number(
                (camp.required_amount_usd - camp.funded_amount_usd).toFixed(2)
              )
            );
            const isFunded = camp.status === "funded";

            return (
              <Card
                key={camp.id}
                className="flex flex-col justify-between gap-4 border-[#DFDAC8] bg-white hover:border-[#49A078] transition-all"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <StatusIndicator
                      label={
                        isFunded
                          ? "Funded"
                          : camp.is_fallback_match
                          ? "Expanded Urgent"
                          : "Open"
                      }
                      tone={
                        isFunded
                          ? "success"
                          : camp.is_fallback_match
                          ? "warning"
                          : "info"
                      }
                    />
                    <span className="text-xs font-medium text-[#52635B]">
                      {camp.allocated_kg} kg • {camp.distance_km} km
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-[#172F28]">
                    {camp.title}
                  </h2>
                  <p className="text-xs text-[#52635B]">
                    {camp.business_name} →{" "}
                    <strong className="text-[#172F28]">
                      {camp.organization_name}
                    </strong>
                  </p>
                  <ProgressBar
                    value={camp.funded_amount_usd}
                    max={camp.required_amount_usd}
                    label={`$${camp.funded_amount_usd.toFixed(
                      2
                    )} of $${camp.required_amount_usd.toFixed(2)}`}
                    sublabel={
                      isFunded ? "100% funded" : `$${gap.toFixed(2)} needed`
                    }
                  />
                </div>

                {!isFunded ? (
                  <div className="flex justify-end border-t border-[#E3DFD0] pt-3">
                    <Button size="sm" onClick={() => openPayPalModal(camp)}>
                      <CreditCard className="h-4 w-4" />
                      Fund via PayPal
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

