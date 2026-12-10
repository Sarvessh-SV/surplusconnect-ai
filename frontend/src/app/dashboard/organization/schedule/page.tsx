"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { CalendarClock, Clock, MapPin, Truck } from "lucide-react";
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

export default function OrganizationCollectionSchedulePage() {
  const { deliveries, loading, refreshing, errorMsg, refresh } =
    useOrganizationWorkspace();

  const upcomingPickups = useMemo(
    () =>
      deliveries.filter((d) =>
        ["pending_funding", "ready_for_dispatch", "pickup_scheduled"].includes(
          d.status
        )
      ),
    [deliveries]
  );

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Receiving Calendar"
        title="Collection Schedule"
        description="View upcoming surplus food pickups, courier assignments, and expected route durations."
        icon={CalendarClock}
        imageSrc="/media/couriers-loading.jpg"
        imageAlt="Couriers preparing scheduled surplus food pickups"
        badgeText={`${upcomingPickups.length} upcoming pickup${
          upcomingPickups.length === 1 ? "" : "s"
        }`}
        actions={
          <Link href="/dashboard/organization/deliveries">
            <Button className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]">
              <Truck className="h-4 w-4" />
              Live Delivery Tracking
            </Button>
          </Link>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {loading && deliveries.length === 0 ? (
        <DashboardSkeleton />
      ) : upcomingPickups.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={CalendarClock}
            title="No Upcoming Collections Scheduled"
            description="Once you accept a surplus offer or a donor approves your request, scheduled pickups will show here."
            action={
              <Link href="/dashboard/organization/requests">
                <Button size="sm">Check Incoming Requests</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {upcomingPickups.map((d) => (
            <Card
              key={d.id}
              className="border-[#DFDAC8] bg-white space-y-3 hover:border-[#49A078] transition-all"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-[#172F28] truncate">
                    {d.inventory_title}
                  </h2>
                  <p className="text-xs text-[#52635B]">
                    From <strong>{d.business_name}</strong> • {d.allocated_kg} kg
                  </p>
                </div>
                <StatusIndicator
                  label={d.status.replace(/_/g, " ")}
                  tone={d.status === "pending_funding" ? "warning" : "info"}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-[#FAF8F2] p-3 text-xs border border-[#E3DFD0]">
                <div>
                  <span className="text-[#52635B] block">Assigned Courier</span>
                  <strong className="text-[#172F28]">
                    {d.partner_name || "Awaiting courier claim"}
                  </strong>
                </div>
                <div>
                  <span className="text-[#52635B] block">Estimated Transit</span>
                  <strong className="inline-flex items-center gap-1 text-[#172F28]">
                    <Clock className="h-3 w-3 text-[#49A078]" />
                    {d.route?.duration_minutes
                      ? `${d.route.duration_minutes} min`
                      : "Pending route"}
                  </strong>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#52635B] border-t border-[#E3DFD0] pt-2.5">
                <span className="inline-flex items-center gap-1 truncate">
                  <MapPin className="h-3 w-3 text-[#49A078]" />
                  {d.pickup_location?.city || d.pickup_location?.address}
                </span>
                <span>{new Date(d.created_at).toLocaleDateString()}</span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </BusinessPageTransition>
  );
}

