"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Navigation, Route } from "lucide-react";
import type { DeliveryRecord } from "@/lib/types";
import {
  Card,
  DashboardSkeleton,
  EmptyState,
  StatusIndicator,
} from "@/components/ui/primitives";
import {
  LogisticsMap,
  type MapMarkerNode,
  type MapRouteSegment,
} from "@/components/maps/LogisticsMap";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useDeliveryWorkspace } from "@/components/delivery/DeliveryWorkspaceContext";

export default function DeliveryRoutesPage() {
  const { deliveries, loading, refreshing, errorMsg, refresh } =
    useDeliveryWorkspace();

  const [selectedDelivery, setSelectedDelivery] =
    useState<DeliveryRecord | null>(null);

  useEffect(() => {
    if (!selectedDelivery && deliveries.length > 0) {
      setSelectedDelivery(deliveries[0]);
    }
  }, [deliveries, selectedDelivery]);

  const target = selectedDelivery || deliveries[0] || null;

  const markers: MapMarkerNode[] = useMemo(() => {
    if (!target) return [];
    return [
      {
        id: `${target.id}-pickup`,
        label: target.business_name,
        sublabel: `${target.allocated_kg} kg pickup`,
        quantityLabel: `${target.allocated_kg} kg`,
        matchStatus: "matched",
        kind: "donor",
        location: target.pickup_location,
      },
      {
        id: `${target.id}-drop`,
        label: target.organization_name,
        sublabel: `${target.allocated_kg} kg drop-off`,
        quantityLabel: `${target.allocated_kg} kg`,
        distanceKm: target.route?.distance_km ?? null,
        matchStatus: target.status === "delivered" ? "matched" : "pending",
        kind: "organization",
        location: target.dropoff_location,
      },
    ];
  }, [target]);

  const routes: MapRouteSegment[] = useMemo(() => {
    if (!target) return [];
    return [
      {
        id: target.id,
        label: `${target.inventory_title}: ${target.business_name} → ${target.organization_name}`,
        donorId: `${target.id}-pickup`,
        recipientId: `${target.id}-drop`,
        routeType: target.status === "delivered" ? "confirmed" : "suggested",
        distanceKm: target.route?.distance_km ?? null,
        durationMinutes: target.route?.duration_minutes ?? null,
        routeSource: target.route?.route_source ?? null,
        encodedPolyline: target.route?.encoded_polyline,
        points:
          target.route?.polyline_points &&
          target.route.polyline_points.length >= 2
            ? target.route.polyline_points
            : [
                {
                  lat: target.pickup_location.lat,
                  lng: target.pickup_location.lng,
                },
                {
                  lat: target.dropoff_location.lat,
                  lng: target.dropoff_location.lng,
                },
              ],
      },
    ];
  }, [target]);

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Navigation & Dispatch Paths"
        title="Route & Navigation"
        description="Inspect genuine road-following routes, distance estimates, and pickup/drop-off markers for your deliveries."
        icon={Navigation}
        imageSrc="/media/grocery-produce.jpg"
        imageAlt="Road logistics navigation for surplus food rescues"
        badgeText={
          target?.route?.distance_km
            ? `${target.route.distance_km.toFixed(1)} km selected`
            : "Interactive route view"
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {loading && deliveries.length === 0 ? (
        <DashboardSkeleton />
      ) : deliveries.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={Route}
            title="No Routes to Display"
            description="Claim a delivery assignment to preview its road route, estimated duration, and drop-off coordinates."
          />
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-4 border-[#DFDAC8] bg-white space-y-3">
            <h2 className="sc-section-title">Select Route ({deliveries.length})</h2>
            <div className="space-y-2 max-h-[440px] overflow-y-auto pr-1">
              {deliveries.map((d) => {
                const isSel = target?.id === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelectedDelivery(d)}
                    className={`w-full rounded-xl border p-3 text-left text-xs transition-all cursor-pointer ${
                      isSel
                        ? "border-[#172F28] bg-[#EAF4D9]/60 ring-1 ring-[#49A078]"
                        : "border-[#DFDAC8] bg-[#FAF8F2] hover:border-[#49A078]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <strong className="text-[#172F28] truncate">
                        {d.inventory_title}
                      </strong>
                      <StatusIndicator
                        label={d.status.replace(/_/g, " ")}
                        tone={d.status === "delivered" ? "success" : "info"}
                      />
                    </div>
                    <div className="mt-1 text-[#52635B] truncate">
                      {d.business_name} → {d.organization_name}
                    </div>
                    <div className="mt-1 text-[11px] font-medium text-[#245443]">
                      {d.route?.distance_km
                        ? `${d.route.distance_km.toFixed(1)} km`
                        : "Distance pending"}{" "}
                      {d.route?.duration_minutes
                        ? `• ~${d.route.duration_minutes} min`
                        : ""}
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          <div className="lg:col-span-8">
            <LogisticsMap
              center={
                target
                  ? {
                      lat: target.pickup_location.lat,
                      lng: target.pickup_location.lng,
                    }
                  : undefined
              }
              markers={markers}
              routes={routes}
              onLocationUpdated={() => refresh({ silent: true })}
            />
          </div>
        </div>
      )}
    </BusinessPageTransition>
  );
}

