"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { Award, CheckCircle2, CreditCard } from "lucide-react";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  ProgressBar,
  StatusIndicator,
} from "@/components/ui/primitives";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useSponsorWorkspace } from "@/components/sponsor/SponsorWorkspaceContext";

export default function SponsorMyContributionsPage() {
  const {
    campaigns,
    transactions,
    loading,
    refreshing,
    errorMsg,
    refresh,
    openPayPalModal,
  } = useSponsorWorkspace();

  const contributedIds = useMemo(() => {
    const s = new Set<string>();
    for (const t of transactions) {
      if (t.campaign_id && ["COMPLETED", "SUCCESS"].includes(t.status.toUpperCase())) {
        s.add(t.campaign_id);
      }
    }
    return s;
  }, [transactions]);

  const fundedOrSupported = useMemo(
    () =>
      campaigns.filter(
        (c) => c.funded_amount_usd > 0 || contributedIds.has(c.id)
      ),
    [campaigns, contributedIds]
  );

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Portfolio"
        title="My Contributions"
        description="Track campaigns receiving active sponsorship, completion percentages, and supported food weights."
        icon={Award}
        imageSrc="/media/grocery-produce.jpg"
        imageAlt="Community food deliveries funded by sponsor contributions"
        badgeText={`${fundedOrSupported.length} supported route${
          fundedOrSupported.length === 1 ? "" : "s"
        }`}
        actions={
          <Link href="/dashboard/sponsor/sponsorships">
            <Button className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]">
              Support Another Route
            </Button>
          </Link>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {loading && campaigns.length === 0 ? (
        <DashboardSkeleton />
      ) : fundedOrSupported.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={CheckCircle2}
            title="No Contributions Yet"
            description="Your supported food rescue campaigns will appear here after your first PayPal contribution."
            action={
              <Link href="/dashboard/sponsor/sponsorships">
                <Button size="sm">View Available Sponsorships</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {fundedOrSupported.map((camp) => {
            const isFunded = camp.status === "funded";
            return (
              <Card
                key={camp.id}
                className="flex flex-col justify-between gap-4 border-[#DFDAC8] bg-white"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <StatusIndicator
                      label={isFunded ? "Fully Funded" : "Partially Funded"}
                      tone={isFunded ? "success" : "info"}
                    />
                    <span className="text-xs font-medium text-[#52635B]">
                      {camp.allocated_kg} kg • {camp.distance_km} km
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-[#172F28]">
                    {camp.title}
                  </h2>
                  <p className="text-xs text-[#52635B]">
                    Supporting <strong>{camp.organization_name}</strong> (from{" "}
                    {camp.business_name})
                  </p>
                  <ProgressBar
                    value={camp.funded_amount_usd}
                    max={camp.required_amount_usd}
                    label={`$${camp.funded_amount_usd.toFixed(
                      2
                    )} of $${camp.required_amount_usd.toFixed(2)}`}
                    sublabel={
                      isFunded
                        ? "Dispatched / cleared"
                        : `$${Math.max(
                            0,
                            camp.required_amount_usd - camp.funded_amount_usd
                          ).toFixed(2)} remaining`
                    }
                  />
                </div>
                {!isFunded ? (
                  <div className="flex justify-end border-t border-[#E3DFD0] pt-3">
                    <Button size="sm" onClick={() => openPayPalModal(camp)}>
                      <CreditCard className="h-4 w-4" />
                      Add Support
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

