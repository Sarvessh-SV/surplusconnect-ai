"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  CheckCircle2,
  MapPin,
  Navigation,
  Package,
  Route,
  Truck,
} from "lucide-react";
import {
  decodeEncodedPolyline,
  hasValidCoordinates,
} from "@/components/maps/polyline";
import type {
  BusinessMapMarker,
  BusinessRoadSegment,
} from "@/components/business/BusinessLeafletCanvas";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  Skeleton,
} from "@/components/ui/primitives";
import { BusinessDeliveryTracker } from "@/components/business/BusinessDeliveryTracker";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useBusinessWorkspace } from "@/components/business/BusinessWorkspaceContext";

const DynamicDeliveryMap = dynamic(
  () => import("@/components/business/BusinessLeafletCanvas"),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[340px] w-full rounded-2xl" />,
  }
);

export default function BusinessDeliveriesPage() {
  const {
    deliveries,
    loading,
    refreshing,
    errorMsg,
    refresh,
    openPassport,
  } = useBusinessWorkspace();

  const [statusTab, setStatusTab] = useState<
    "all" | "pickups" | "in_transit" | "delivered" | "attention"
  >("all");
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);

  const stats = useMemo(() => {
    const pickups = deliveries.filter((d) =>
      ["ready_for_dispatch", "pickup_scheduled", "pending_funding"].includes(
        d.status
      )
    ).length;
    const transit = deliveries.filter((d) =>
      ["collected", "in_transit"].includes(d.status)
    ).length;
    const delivered = deliveries.filter((d) => d.status === "delivered").length;
    const distances = deliveries
      .map((d) => d.route?.distance_km)
      .filter((n): n is number => typeof n === "number" && n > 0);
    const avgKm =
      distances.length > 0
        ? (distances.reduce((a, b) => a + b, 0) / distances.length).toFixed(1)
        : null;
    return { pickups, transit, delivered, avgKm };
  }, [deliveries]);

  const filteredDeliveries = useMemo(() => {
    if (statusTab === "all") return deliveries;
    if (statusTab === "pickups") {
      return deliveries.filter((d) =>
        ["ready_for_dispatch", "pickup_scheduled", "pending_funding"].includes(
          d.status
        )
      );
    }
    if (statusTab === "in_transit") {
      return deliveries.filter((d) =>
        ["collected", "in_transit"].includes(d.status)
      );
    }
    if (statusTab === "delivered") {
      return deliveries.filter((d) => d.status === "delivered");
    }
    return deliveries.filter((d) =>
      ["failed", "quarantined", "cancelled"].includes(d.status)
    );
  }, [deliveries, statusTab]);

  const { mapMarkers, mapRoutes, mapCenter } = useMemo(() => {
    const markersMap = new Map<string, BusinessMapMarker>();
    const routes: BusinessRoadSegment[] = [];

    for (const deliv of filteredDeliveries) {
      const hasOrig = hasValidCoordinates(deliv.pickup_location);
      const hasDest = hasValidCoordinates(deliv.dropoff_location);

      const pickupKey = `pickup-${deliv.business_name}`;
      if (hasOrig && !markersMap.has(pickupKey)) {
        markersMap.set(pickupKey, {
          id: pickupKey,
          label: deliv.business_name,
          sublabel:
            deliv.pickup_location.address ||
            deliv.pickup_location.city ||
            "Pickup point",
          kind: "donor",
          roleLabel: "Your Business",
          matchStatus: "matched",
          location: deliv.pickup_location,
        });
      }

      const dropKey = `org-${deliv.organization_id}`;
      if (hasDest && !markersMap.has(dropKey)) {
        markersMap.set(dropKey, {
          id: dropKey,
          label: deliv.organization_name,
          sublabel:
            deliv.dropoff_location.address ||
            deliv.dropoff_location.city ||
            "Dropoff point",
          kind: "organization",
          roleLabel: "Recipient",
          quantityLabel: `${deliv.allocated_kg} kg`,
          distanceKm: deliv.route?.distance_km ?? null,
          matchStatus:
            deliv.status === "delivered" ? "matched" : "pending",
          location: deliv.dropoff_location,
        });
      }

      if (hasOrig && hasDest) {
        let roadPoints: Array<[number, number]> = [];
        if (
          deliv.route?.polyline_points &&
          deliv.route.polyline_points.length >= 2
        ) {
          roadPoints = deliv.route.polyline_points.map((p) => [
            Number(p.lat),
            Number(p.lng),
          ]);
        } else if (deliv.route?.encoded_polyline) {
          roadPoints = decodeEncodedPolyline(deliv.route.encoded_polyline);
        }
        if (roadPoints.length < 2) {
          roadPoints = [
            [
              Number(deliv.pickup_location.lat),
              Number(deliv.pickup_location.lng),
            ],
            [
              Number(deliv.dropoff_location.lat),
              Number(deliv.dropoff_location.lng),
            ],
          ];
        }
        routes.push({
          id: `route-${deliv.id}`,
          label: `${deliv.inventory_title} (${deliv.allocated_kg} kg)`,
          donorMarkerId: pickupKey,
          recipientMarkerId: dropKey,
          routeType: deliv.status === "delivered" ? "confirmed" : "suggested",
          roadPoints,
          distanceKm: deliv.route?.distance_km ?? null,
          durationMinutes: deliv.route?.duration_minutes ?? null,
        });
      }
    }

    const markerList = Array.from(markersMap.values());
    const center: [number, number] =
      markerList.length > 0
        ? [markerList[0].location.lat, markerList[0].location.lng]
        : [20.5937, 78.9629];

    return { mapMarkers: markerList, mapRoutes: routes, mapCenter: center };
  }, [filteredDeliveries]);

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Pickup & Transport"
        title="Delivery Tracking"
        description="Follow every scheduled pickup, courier assignment, transit route, and confirmed drop-off in real time."
        icon={Truck}
        imageSrc="/media/couriers-loading.jpg"
        imageAlt="Couriers loading food boxes for scheduled delivery"
        badgeText={`${stats.transit + stats.pickups} active dispatch${
          stats.transit + stats.pickups === 1 ? "" : "es"
        }`}
        actions={
          <Link href="/dashboard/business/recipients">
            <Button
              variant="outline"
              className="border-white/25 bg-white/10 text-white hover:bg-white/20"
            >
              <MapPin className="h-4 w-4 text-[#B6DC76]" />
              Find Recipients
            </Button>
          </Link>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {/* Quick Delivery Stats */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card className="border-[#DFDAC8] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#52635B]">
            Upcoming Pickups
          </div>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="text-2xl font-bold text-[#172F28]">
              {stats.pickups}
            </span>
            <Package className="h-5 w-5 text-[#49A078]" />
          </div>
        </Card>
        <Card className="border-[#DFDAC8] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#52635B]">
            In Transit Now
          </div>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="text-2xl font-bold text-[#172F28]">
              {stats.transit}
            </span>
            <Truck className="h-5 w-5 text-[#245443]" />
          </div>
        </Card>
        <Card className="border-[#DFDAC8] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#52635B]">
            Completed Drop-offs
          </div>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="text-2xl font-bold text-[#172F28]">
              {stats.delivered}
            </span>
            <CheckCircle2 className="h-5 w-5 text-[#49A078]" />
          </div>
        </Card>
        <Card className="border-[#DFDAC8] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#52635B]">
            Avg Route Distance
          </div>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="text-2xl font-bold text-[#172F28]">
              {stats.avgKm ? `${stats.avgKm} km` : "—"}
            </span>
            <Route className="h-5 w-5 text-[#245443]" />
          </div>
        </Card>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "all", label: `All (${deliveries.length})` },
            { id: "pickups", label: `Upcoming Pickups (${stats.pickups})` },
            { id: "in_transit", label: `In Transit (${stats.transit})` },
            { id: "delivered", label: `Delivered (${stats.delivered})` },
            { id: "attention", label: "Attention Needed" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusTab(tab.id)}
            className={`min-h-9 rounded-xl border px-3.5 text-xs font-semibold transition-all cursor-pointer ${
              statusTab === tab.id
                ? "border-[#172F28] bg-[#172F28] text-[#B6DC76]"
                : "border-[#DFDAC8] bg-white text-[#245443] hover:border-[#49A078]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading && deliveries.length === 0 ? (
        <DashboardSkeleton />
      ) : deliveries.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={Navigation}
            title="No Deliveries Active Yet"
            description="Once a recipient confirms a match or you approve a request, pickup scheduling, courier details, and route maps will appear here."
            action={
              <Link href="/dashboard/business/requests">
                <Button size="sm">Check Recipient Requests</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Live Route Map for Filtered Deliveries */}
          {mapMarkers.length > 0 ? (
            <Card className="border-[#DFDAC8] bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="sc-section-title">Active Route Map</h2>
                  <p className="text-xs text-[#52635B]">
                    Live pickup and recipient drop-off locations with verified transport routes.
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#245443]">
                  {mapRoutes.length} route{mapRoutes.length === 1 ? "" : "s"} plotted
                </span>
              </div>
              <DynamicDeliveryMap
                center={mapCenter}
                defaultZoom={11}
                markers={mapMarkers}
                routes={mapRoutes}
                selectedMarkerId={selectedMarkerId}
                onSelectMarker={(m) => setSelectedMarkerId(m.id)}
                fitTrigger={filteredDeliveries.length}
                searchRadiusKm={0}
                heightClass="h-[320px] sm:h-[360px]"
              />
            </Card>
          ) : null}

          <BusinessDeliveryTracker
            deliveries={filteredDeliveries}
            onOpenPassport={(lotId) => openPassport(lotId)}
          />
        </div>
      )}
    </BusinessPageTransition>
  );
}

