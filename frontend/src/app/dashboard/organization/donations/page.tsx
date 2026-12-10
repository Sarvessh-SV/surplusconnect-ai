"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import {
  FileText,
  HeartHandshake,
  MapPin,
  PackageCheck,
} from "lucide-react";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  StatusIndicator,
} from "@/components/ui/primitives";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useOrganizationWorkspace } from "@/components/organization/OrganizationWorkspaceContext";

export default function OrganizationMyDonationsPage() {
  const {
    acceptedDonations,
    deliveries,
    loading,
    refreshing,
    errorMsg,
    refresh,
    openPassport,
  } = useOrganizationWorkspace();

  const deliveryByAllocId = useMemo(() => {
    const map: Record<string, (typeof deliveries)[number]> = {};
    for (const d of deliveries) map[d.allocation_id] = d;
    return map;
  }, [deliveries]);

  const totalKg = useMemo(
    () =>
      Math.round(
        acceptedDonations.reduce((sum, a) => sum + (a.allocated_kg || 0), 0) *
          10
      ) / 10,
    [acceptedDonations]
  );

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Confirmed Intake"
        title="My Donations"
        description="Track every surplus food batch allocated to your organization, its storage type, and its current delivery status."
        icon={HeartHandshake}
        imageSrc="/media/grocery-produce.jpg"
        imageAlt="Accepted food donations ready for community distribution"
        badgeText={`${acceptedDonations.length} active • ${totalKg} kg`}
        actions={
          <Link href="/dashboard/organization/deliveries">
            <Button className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]">
              Track Deliveries
            </Button>
          </Link>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {loading && acceptedDonations.length === 0 ? (
        <DashboardSkeleton />
      ) : acceptedDonations.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={PackageCheck}
            title="No Accepted Donations Yet"
            description="Accepted surplus offers and approved requests will appear here with safety passports and delivery tracking."
            action={
              <Link href="/dashboard/organization/requests">
                <Button size="sm">View Incoming Requests</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {acceptedDonations.map((alloc) => {
            const deliv = deliveryByAllocId[alloc.id];
            const statusText = deliv
              ? deliv.status.replace(/_/g, " ")
              : alloc.status.replace(/_/g, " ");
            return (
              <Card
                key={alloc.id}
                className="flex flex-col justify-between gap-3 border-[#DFDAC8] bg-white hover:border-[#49A078] transition-all"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-[#172F28] truncate">
                        {alloc.inventory_title}
                      </h2>
                      <p className="text-xs text-[#52635B]">
                        Donor: <strong>{alloc.business_name}</strong>
                      </p>
                    </div>
                    <StatusIndicator
                      label={statusText}
                      tone={
                        statusText === "delivered" || statusText === "confirmed"
                          ? "success"
                          : "info"
                      }
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#FAF8F2] p-3 text-xs border border-[#E3DFD0]">
                    <div>
                      <span className="text-[#52635B] block">Quantity</span>
                      <strong className="text-[#172F28]">
                        {alloc.allocated_kg} kg
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#52635B] block">Storage</span>
                      <strong className="text-[#172F28] capitalize">
                        {alloc.storage_requirement.replace("_", " ")}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#52635B] block">Distance</span>
                      <strong className="inline-flex items-center gap-1 text-[#172F28]">
                        <MapPin className="h-3 w-3 text-[#49A078]" />
                        {alloc.distance_km} km
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3DFD0] pt-3">
                  <span className="text-[11px] text-[#52635B]">
                    Courier: {deliv?.partner_name || "Awaiting assignment"}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => openPassport(alloc.inventory_id)}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Safety Passport
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </BusinessPageTransition>
  );
}

