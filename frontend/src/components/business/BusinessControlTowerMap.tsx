"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Crosshair,
  HeartHandshake,
  LocateFixed,
  MapPin,
  Navigation,
  Route,
  Search,
  Store,
  Warehouse,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type {
  AllocationRecord,
  GeoPoint,
  IndianPincodeLookupResult,
  InventoryLot,
  NearbyRecipientItem,
  NetworkMapData,
  RoadRouteResult,
} from "@/lib/types";
import { decodeEncodedPolyline, hasValidCoordinates } from "@/components/maps/polyline";
import { Button, Card, EmptyState, Skeleton, StatusIndicator } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/ToastProvider";
import type {
  BusinessMapMarker,
  BusinessRoadSegment,
} from "./BusinessLeafletCanvas";

const DynamicBusinessLeaflet = dynamic(() => import("./BusinessLeafletCanvas"), {
  ssr: false,
  loading: () => (
    <Skeleton className="h-[380px] sm:h-[430px] lg:h-[470px] w-full rounded-2xl" />
  ),
});

type FilterMode = "all" | "donors" | "recipients" | "matched" | "pending";
const RADIUS_OPTIONS = [5, 10, 25, 50] as const;

const INDIA_CENTER: [number, number] = [20.5937, 78.9629];

function isOutsideIndiaBounds(loc?: Partial<GeoPoint> | null): boolean {
  if (!loc || !hasValidCoordinates(loc)) return false;
  const lat = Number(loc.lat);
  const lng = Number(loc.lng);
  return !(lat >= 6.0 && lat <= 37.8 && lng >= 68.0 && lng <= 97.6);
}

function haversineKmClient(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function BusinessControlTowerMap({
  lots,
  allocations,
  onLocationUpdated,
}: {
  lots: InventoryLot[];
  allocations: AllocationRecord[];
  onLocationUpdated?: () => void | Promise<void>;
}) {
  const { user, refreshUser } = useAuth();
  const { notify } = useToast();

  const [networkData, setNetworkData] = useState<NetworkMapData | null>(null);
  const [nearbyRecipients, setNearbyRecipients] = useState<NearbyRecipientItem[]>([]);
  const [skippedMissingCoords, setSkippedMissingCoords] = useState(0);
  const [nearbyLoading, setNearbyLoading] = useState(false);

  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [radiusKm, setRadiusKm] = useState<number>(25);
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);

  // Indian 6-digit PIN Code lookup + Manual pin adjustment state
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinResult, setPinResult] = useState<IndianPincodeLookupResult | null>(null);
  const [draftPinCoords, setDraftPinCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [draftStreet, setDraftStreet] = useState("");
  const [draftCity, setDraftCity] = useState("");
  const [pinAdjustMode, setPinAdjustMode] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);

  // Cache of genuine OSRM road route geometries
  const osrmCacheRef = useRef<Record<string, RoadRouteResult>>({});
  const [osrmMap, setOsrmMap] = useState<Record<string, RoadRouteResult>>({});

  // Anchor coordinates (resolved PIN draft takes visual precedence while inspecting before confirming, otherwise user's DB location)
  const activeOriginCoords = useMemo(() => {
    if (draftPinCoords && hasValidCoordinates(draftPinCoords)) return draftPinCoords;
    if (user?.location && hasValidCoordinates(user.location)) {
      return { lat: Number(user.location.lat), lng: Number(user.location.lng) };
    }
    return null;
  }, [draftPinCoords, user?.location]);

  // Fetch database-backed network markers & nearby recipients whenever origin or radius changes
  const fetchNetworkAndNearby = useCallback(async () => {
    if (!user) return;
    setNearbyLoading(true);
    try {
      const [netRes, nearbyRes] = await Promise.all([
        api.networkMap().catch(() => null),
        activeOriginCoords
          ? api
              .listNearbyRecipients({
                lat: activeOriginCoords.lat,
                lng: activeOriginCoords.lng,
                radiusKm,
              })
              .catch(() => null)
          : Promise.resolve(null),
      ]);
      if (netRes) setNetworkData(netRes);
      if (nearbyRes) {
        setNearbyRecipients(nearbyRes.items || []);
        setSkippedMissingCoords(nearbyRes.skipped_missing_coordinates_count || 0);
      }
    } finally {
      setNearbyLoading(false);
    }
  }, [user, activeOriginCoords, radiusKm]);

  useEffect(() => {
    void fetchNetworkAndNearby();
  }, [fetchNetworkAndNearby]);

  const handlePinLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      setPinError("Please enter an exact 6-digit Indian PIN code (e.g., 600028).");
      return;
    }
    setPinBusy(true);
    setPinError(null);
    try {
      const res = await api.lookupPincode(cleaned);
      setPinResult(res);
      if (!res.available || !res.valid_pincode) {
        setPinError(res.reason || `No India Post records found for PIN code ${cleaned}.`);
        setDraftPinCoords(null);
        return;
      }
      setDraftStreet(res.detected_address || `${res.locality || ""}, ${cleaned}`);
      setDraftCity(res.district || res.state || "");
      if (res.coordinates && hasValidCoordinates(res.coordinates)) {
        setDraftPinCoords({
          lat: Number(res.coordinates.lat),
          lng: Number(res.coordinates.lng),
        });
        setPinAdjustMode(true);
        setFitTrigger((c) => c + 1);
      } else {
        setPinAdjustMode(true);
      }
    } catch (err) {
      setPinError(
        err instanceof ApiError
          ? err.message
          : "Unable to query Indian PIN lookup right now."
      );
    } finally {
      setPinBusy(false);
    }
  };

  const handleUseLocation = async () => {
    const coords = draftPinCoords;
    if (!coords || !hasValidCoordinates(coords)) {
      notify({
        tone: "warning",
        title: "Drop pin on India map",
        message: "Click on the map to position your exact pickup entrance before saving.",
      });
      return;
    }
    const addr = draftStreet.trim() || pinResult?.detected_address || user?.location?.address || "";
    const city = draftCity.trim() || pinResult?.district || user?.location?.city || "";
    if (addr.length < 3 || city.length < 2) {
      notify({
        tone: "warning",
        title: "Complete address fields",
        message: "Confirm the street/locality and city name before saving.",
      });
      return;
    }
    setSavingLocation(true);
    try {
      await api.updateLocation({
        lat: coords.lat,
        lng: coords.lng,
        address: addr,
        city,
      });
      await refreshUser();
      setPinAdjustMode(false);
      notify({
        tone: "success",
        title: "Business pickup location updated",
        message: `${addr}, ${city} (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}) saved.`,
      });
      await fetchNetworkAndNearby();
      if (onLocationUpdated) await onLocationUpdated();
    } catch (err) {
      notify({
        tone: "error",
        title: "Could not save location",
        message: err instanceof ApiError ? err.message : "Check coordinate values.",
      });
    } finally {
      setSavingLocation(false);
    }
  };

  // Assemble all database-backed markers (current business + nearby radius recipients + active allocations)
  const allMarkers: BusinessMapMarker[] = useMemo(() => {
    const list: BusinessMapMarker[] = [];
    const seenIds = new Set<string>();

    // 1. Current Business Donor marker (always from real DB location if valid)
    if (user && hasValidCoordinates(user.location)) {
      const totalKg = lots
        .filter((l) => !["completed", "expired"].includes(l.status))
        .reduce((s, l) => s + (l.remaining_kg ?? l.quantity_kg), 0);
      const anyConfirmed = allocations.some((a) =>
        ["accepted", "confirmed", "in_delivery", "delivered"].includes(a.status)
      );
      const anyPending = allocations.some((a) =>
        ["proposed", "awaiting_safety_approval"].includes(a.status)
      );
      list.push({
        id: user.id,
        label: user.organization_name,
        sublabel: `${Math.round(totalKg)} kg active surplus`,
        kind: "donor",
        roleLabel: "Your Business",
        orgType: user.business_type || "business_donor",
        quantityLabel: `${Math.round(totalKg)} kg listed`,
        storageCapabilities: user.storage_capabilities,
        matchStatus: anyConfirmed ? "matched" : anyPending ? "pending" : "unmatched",
        location: user.location,
      });
      seenIds.add(user.id);
    }

    // 2. Real Nearby Recipients within selected radius (km) from backend
    for (const org of nearbyRecipients) {
      if (seenIds.has(org.id)) continue;
      seenIds.add(org.id);
      list.push({
        id: org.id,
        label: org.organization_name,
        sublabel: `${org.distance_km.toFixed(1)} km • ${org.daily_capacity_kg} kg cap.`,
        kind: org.match_status === "pending" ? "fallback_org" : "organization",
        roleLabel: "Recipient",
        orgType: org.organization_type,
        quantityLabel: `${org.daily_capacity_kg} kg daily capacity`,
        storageCapabilities: org.storage_capabilities,
        distanceKm: org.distance_km,
        matchStatus: org.match_status,
        location: org.location,
      });
    }

    // 3. Also include matched/allocated recipients from active lots if not already listed & within radius (or active match)
    for (const alloc of allocations) {
      if (!hasValidCoordinates(alloc.dropoff_location)) continue;
      const oid = alloc.organization_id;
      if (seenIds.has(oid)) continue;
      const dist = activeOriginCoords
        ? haversineKmClient(
            activeOriginCoords.lat,
            activeOriginCoords.lng,
            alloc.dropoff_location.lat,
            alloc.dropoff_location.lng
          )
        : alloc.distance_km;
      const confirmed = ["accepted", "confirmed", "in_delivery", "delivered"].includes(
        alloc.status
      );
      if (dist <= radiusKm || confirmed) {
        seenIds.add(oid);
        list.push({
          id: oid,
          label: alloc.organization_name,
          sublabel: `${alloc.allocated_kg} kg • ${dist.toFixed(1)} km`,
          kind: alloc.is_fallback_match ? "fallback_org" : "organization",
          roleLabel: "Recipient",
          orgType: alloc.organization_type || "ngo",
          quantityLabel: `${alloc.allocated_kg} kg allocated`,
          distanceKm: Number(dist.toFixed(1)),
          matchStatus: confirmed ? "matched" : "pending",
          location: alloc.dropoff_location,
        });
      }
    }

    return list;
  }, [user, lots, allocations, nearbyRecipients, activeOriginCoords, radiusKm]);

  // Apply filter pills cleanly
  const filteredMarkers = useMemo(() => {
    return allMarkers.filter((m) => {
      if (filterMode === "all") return true;
      if (filterMode === "donors") return m.kind === "donor";
      if (filterMode === "recipients") {
        return m.kind === "organization" || m.kind === "fallback_org";
      }
      if (filterMode === "matched") return m.matchStatus === "matched";
      if (filterMode === "pending") {
        return m.matchStatus === "pending" || m.kind === "fallback_org";
      }
      return true;
    });
  }, [allMarkers, filterMode]);

  useEffect(() => {
    if (
      selectedMarkerId &&
      !filteredMarkers.some((m) => m.id === selectedMarkerId)
    ) {
      setSelectedMarkerId(filteredMarkers[0]?.id || null);
    } else if (!selectedMarkerId && filteredMarkers.length > 0) {
      setSelectedMarkerId(filteredMarkers[0].id);
    }
  }, [filteredMarkers, selectedMarkerId]);

  const selectedMarker = useMemo(
    () =>
      filteredMarkers.find((m) => m.id === selectedMarkerId) ||
      filteredMarkers[0] ||
      null,
    [filteredMarkers, selectedMarkerId]
  );

  // Fetch OSRM road route geometries for active allocations
  useEffect(() => {
    let cancelled = false;
    const toFetch = allocations.filter((a) => {
      if (!hasValidCoordinates(a.pickup_location) || !hasValidCoordinates(a.dropoff_location)) {
        return false;
      }
      if (a.route?.encoded_polyline && decodeEncodedPolyline(a.route.encoded_polyline).length >= 2) {
        return false;
      }
      const key = `${a.pickup_location.lat.toFixed(5)},${a.pickup_location.lng.toFixed(5)}->${a.dropoff_location.lat.toFixed(5)},${a.dropoff_location.lng.toFixed(5)}`;
      return !osrmCacheRef.current[key];
    });
    if (toFetch.length === 0) return;

    (async () => {
      const updates: Record<string, RoadRouteResult> = {};
      await Promise.all(
        toFetch.slice(0, 8).map(async (a) => {
          const key = `${a.pickup_location.lat.toFixed(5)},${a.pickup_location.lng.toFixed(5)}->${a.dropoff_location.lat.toFixed(5)},${a.dropoff_location.lng.toFixed(5)}`;
          try {
            const res = await api.computeRoadRoute({
              origin_lat: a.pickup_location.lat,
              origin_lng: a.pickup_location.lng,
              dest_lat: a.dropoff_location.lat,
              dest_lng: a.dropoff_location.lng,
              profile: "driving",
            });
            osrmCacheRef.current[key] = res;
            updates[key] = res;
          } catch {
            // Skip failed OSRM lookup cleanly
          }
        })
      );
      if (!cancelled && Object.keys(updates).length > 0) {
        setOsrmMap((prev) => ({ ...prev, ...updates }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [allocations]);

  const resolvedRoutes: BusinessRoadSegment[] = useMemo(() => {
    const visibleIds = new Set(filteredMarkers.map((m) => m.id));
    const list: BusinessRoadSegment[] = [];
    for (const a of allocations) {
      if (!visibleIds.has(a.business_id) && !visibleIds.has(a.organization_id)) continue;
      if (!hasValidCoordinates(a.pickup_location) || !hasValidCoordinates(a.dropoff_location)) continue;

      const confirmed = ["accepted", "confirmed", "in_delivery", "delivered"].includes(a.status);
      let pts: Array<[number, number]> = [];
      let distKm = a.route?.distance_km ?? a.distance_km;
      let durMin = a.route?.duration_minutes ?? null;

      if (a.route?.encoded_polyline) {
        pts = decodeEncodedPolyline(a.route.encoded_polyline);
      } else {
        const key = `${a.pickup_location.lat.toFixed(5)},${a.pickup_location.lng.toFixed(5)}->${a.dropoff_location.lat.toFixed(5)},${a.dropoff_location.lng.toFixed(5)}`;
        const cached = osrmMap[key] || osrmCacheRef.current[key];
        if (cached?.available && cached.geometry.length >= 2) {
          pts = cached.geometry.map((p) => [p.lat, p.lng]);
          distKm = cached.distance_km ?? distKm;
          durMin = cached.duration_minutes ?? durMin;
        }
      }

      if (pts.length < 2) {
        pts = [
          [a.pickup_location.lat, a.pickup_location.lng],
          [a.dropoff_location.lat, a.dropoff_location.lng],
        ];
      }

      list.push({
        id: a.id,
        label: `${a.inventory_title} -> ${a.organization_name} (${a.allocated_kg} kg)`,
        donorMarkerId: a.business_id,
        recipientMarkerId: a.organization_id,
        routeType: confirmed ? "confirmed" : "suggested",
        roadPoints: pts,
        distanceKm: distKm,
        durationMinutes: durMin,
      });
    }
    return list;
  }, [allocations, filteredMarkers, osrmMap]);

  const mapCenter: [number, number] = useMemo(() => {
    if (draftPinCoords && hasValidCoordinates(draftPinCoords)) {
      return [draftPinCoords.lat, draftPinCoords.lng];
    }
    if (user?.location && hasValidCoordinates(user.location) && !isOutsideIndiaBounds(user.location)) {
      return [user.location.lat, user.location.lng];
    }
    if (filteredMarkers[0]) {
      return [filteredMarkers[0].location.lat, filteredMarkers[0].location.lng];
    }
    return INDIA_CENTER;
  }, [draftPinCoords, user?.location, filteredMarkers]);

  const defaultZoom = useMemo(() => {
    if (draftPinCoords) return 13;
    if (user?.location && hasValidCoordinates(user.location) && !isOutsideIndiaBounds(user.location)) {
      return 12;
    }
    return 5; // Clean India overview until Indian PIN or coordinates are set
  }, [draftPinCoords, user?.location]);

  const outsideIndiaCoords = isOutsideIndiaBounds(user?.location);
  const maxFallbackKm = lots.some((l) => l.fallback_activated)
    ? Math.max(...lots.map((l) => l.expanded_radius_km || 0), 25)
    : undefined;

  return (
    <Card className="p-0 overflow-hidden border-[#DFDAC8] bg-white shadow-md">
      {/* Deep Evergreen Map Control Banner */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-[#245443]/30 bg-gradient-to-r from-[#172F28] to-[#245443] px-5 py-4 text-white">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#B6DC76]/20 ring-1 ring-[#B6DC76]/40 text-[#B6DC76]">
            <Navigation className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold tracking-tight text-white">
              Indian Logistics &amp; Recipient Control Map
            </h2>
            <p className="text-xs text-[#F5F3EA]/80">
              Live 6-digit PIN lookup, pulsing recipient radius discovery, and animated OSRM delivery routes.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFitTrigger((n) => n + 1)}
            disabled={filteredMarkers.length === 0 && !draftPinCoords}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-40 cursor-pointer"
          >
            <LocateFixed className="h-3.5 w-3.5 text-[#B6DC76]" />
            Fit Bounds
          </button>
          <button
            type="button"
            onClick={() => {
              if (!draftPinCoords && activeOriginCoords) {
                setDraftPinCoords(activeOriginCoords);
                setDraftStreet(user?.location?.address || "");
                setDraftCity(user?.location?.city || "");
              }
              setPinAdjustMode((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              pinAdjustMode
                ? "bg-[#B6DC76] text-[#172F28]"
                : "border border-white/20 bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            {pinAdjustMode ? "Exit Pin Adjust" : "Adjust Pickup Pin"}
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-5 space-y-4">

      {/* Warning Banner when stored account coordinates look outside India (e.g., legacy SF placeholder) */}
      {outsideIndiaCoords && !draftPinCoords ? (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
            <span>
              Your profile&apos;s saved coordinates (
              {user?.location.lat.toFixed(4)}, {user?.location.lng.toFixed(4)}) are currently set
              outside India despite listing <strong>{user?.location.city}</strong>. Enter your
              6-digit Indian PIN code below to snap your pickup location accurately.
            </span>
          </div>
        </div>
      ) : null}

      {/* Mandatory Indian PIN Code Lookup & Radius Selector Bar */}
      <div className="rounded-2xl border border-[#DFE6DC] bg-[#F8FAF5] p-3.5 space-y-3">
        <div className="grid gap-3 lg:grid-cols-12 lg:items-end">
          <form onSubmit={handlePinLookup} className="lg:col-span-7 flex flex-col sm:flex-row gap-2">
            <div className="flex-1">
              <label
                htmlFor="biz-indian-pincode"
                className="block text-[11px] font-semibold uppercase tracking-wide text-[#344B3C] mb-1"
              >
                Indian PIN Code Location Search
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#68756D]" />
                <input
                  id="biz-indian-pincode"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Enter 6-digit PIN code (e.g., 600028, 560001, 110001)"
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value.replace(/\D/g, "").slice(0, 6));
                    setPinError(null);
                  }}
                  className="min-h-10 w-full rounded-xl border border-[#DFE6DC] bg-white pl-9 pr-3 text-sm text-[#202923] focus:border-[#344B3C] focus:outline-none"
                />
              </div>
            </div>
            <div className="flex items-end">
              <Button type="submit" size="md" disabled={pinBusy || pinInput.length !== 6}>
                {pinBusy ? "Resolving PIN..." : "Lookup PIN"}
              </Button>
            </div>
          </form>

          {/* Radius Selector: 5, 10, 25, 50 km */}
          <div className="lg:col-span-5">
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-[#344B3C] mb-1">
              Search Radius
            </span>
            <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-[#DFE6DC] bg-white p-1">
              {RADIUS_OPTIONS.map((km) => {
                const active = radiusKm === km;
                return (
                  <button
                    key={km}
                    type="button"
                    onClick={() => setRadiusKm(km)}
                    className={`min-h-8 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? "bg-[#344B3C] text-white"
                        : "text-[#68756D] hover:bg-[#EAF4D9] hover:text-[#202923]"
                    }`}
                  >
                    {km} km
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {pinError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
          >
            {pinError}
          </div>
        ) : null}

        {/* Resolved India Post Locality & Save/Adjust Controls */}
        {(pinResult?.valid_pincode || pinAdjustMode) ? (
          <div className="rounded-xl border border-[#A3D65C]/60 bg-white p-3.5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#202923]">
                  <MapPin className="h-4 w-4 text-[#344B3C]" />
                  <span>
                    {pinResult?.valid_pincode
                      ? `Resolved PIN ${pinResult.pin_code}: ${pinResult.locality}, ${pinResult.district}, ${pinResult.state}`
                      : "Manual Pickup Pin Adjustment"}
                  </span>
                </div>
                <p className="text-[11px] text-[#68756D]">
                  {pinResult?.geocode_warning
                    ? pinResult.geocode_warning
                    : "Postal PIN coordinates resolve to the local area centroid. Drag the green pin on the map to adjust your exact loading gate, then confirm."}
                </p>
              </div>
              {draftPinCoords ? (
                <span className="rounded-lg bg-[#EAF4D9] px-2.5 py-1 text-[11px] font-semibold text-[#344B3C]">
                  {draftPinCoords.lat.toFixed(5)}, {draftPinCoords.lng.toFixed(5)}
                </span>
              ) : null}
            </div>

            {pinResult?.post_offices && pinResult.post_offices.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {pinResult.post_offices.slice(0, 5).map((po) => (
                  <button
                    key={`${po.name}-${po.branch_type}`}
                    type="button"
                    onClick={() => {
                      setDraftStreet(`${po.name}, ${po.district}, ${po.state} ${pinResult.pin_code}`);
                      setDraftCity(po.district || po.state);
                    }}
                    className="rounded-lg border border-[#DFE6DC] bg-[#F8FAF5] px-2.5 py-1 text-[11px] text-[#344B3C] hover:bg-[#EAF4D9] transition-colors cursor-pointer"
                  >
                    {po.name} ({po.branch_type})
                  </button>
                ))}
              </div>
            ) : null}

            <div className="grid gap-2.5 sm:grid-cols-12 items-end">
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-medium text-[#68756D] mb-1">
                  Confirmed Pickup Address / Locality
                </label>
                <input
                  type="text"
                  value={draftStreet}
                  onChange={(e) => setDraftStreet(e.target.value)}
                  placeholder="Street / Shop No. / Postal Locality"
                  className="min-h-9 w-full rounded-xl border border-[#DFE6DC] bg-white px-3 text-xs text-[#202923]"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-[#68756D] mb-1">
                  District / City
                </label>
                <input
                  type="text"
                  value={draftCity}
                  onChange={(e) => setDraftCity(e.target.value)}
                  placeholder="Chennai / Bengaluru"
                  className="min-h-9 w-full rounded-xl border border-[#DFE6DC] bg-white px-3 text-xs text-[#202923]"
                />
              </div>
              <div className="sm:col-span-3 flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="w-full"
                  disabled={savingLocation || !draftPinCoords}
                  onClick={() => void handleUseLocation()}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {savingLocation ? "Saving..." : "Use This Location"}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Filter Pills + Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div role="group" aria-label="Map marker filters" className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all", label: "All locations" },
              { id: "donors", label: "Donors" },
              { id: "recipients", label: "Recipients" },
              { id: "matched", label: "Matched locations" },
              { id: "pending", label: "Pending matches" },
            ] as const
          ).map((opt) => {
            const active = filterMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilterMode(opt.id)}
                className={`min-h-8 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-[#344B3C] text-white"
                    : "border border-[#DFE6DC] bg-white text-[#68756D] hover:bg-[#EAF4D9] hover:text-[#202923]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#68756D]">
          <span className="inline-flex items-center gap-1">
            <Store className="h-3.5 w-3.5 text-[#344B3C]" /> Donor
          </span>
          <span className="inline-flex items-center gap-1">
            <HeartHandshake className="h-3.5 w-3.5 text-[#4B7A3B]" /> Matched / Recipient
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-amber-600" /> Pending / Fallback
          </span>
        </div>
      </div>

      {/* Interactive Split View: Map Canvas + Nearby Recipients Side List */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <DynamicBusinessLeaflet
            center={mapCenter}
            defaultZoom={defaultZoom}
            markers={filteredMarkers}
            routes={resolvedRoutes}
            selectedMarkerId={selectedMarker?.id || null}
            onSelectMarker={(m) => setSelectedMarkerId(m.id)}
            fitTrigger={fitTrigger}
            searchRadiusKm={radiusKm}
            radiusAnchor={activeOriginCoords}
            fallbackRadiusKm={maxFallbackKm}
            draggablePinCoords={draftPinCoords}
            pinAdjustMode={pinAdjustMode}
            onPinPositionChange={(newLat, newLng) => {
              setDraftPinCoords({ lat: newLat, lng: newLng });
              setPinAdjustMode(true);
            }}
          />
        </div>

        <div className="lg:col-span-4 flex flex-col gap-3">
          <div className="rounded-2xl border border-[#DFE6DC] bg-[#F8FAF5] p-3.5 flex-1 flex flex-col">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#DFE6DC]">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#344B3C]">
                  Eligible Nearby Recipients ({filteredMarkers.filter((m) => m.kind !== "donor").length})
                </h3>
                <p className="text-[11px] text-[#68756D]">
                  Within {radiusKm} km radius{nearbyLoading ? " (updating...)" : ""}
                </p>
              </div>
              {skippedMissingCoords > 0 ? (
                <span
                  title={`${skippedMissingCoords} recipient(s) lack verified coordinates`}
                  className="text-[11px] font-medium text-amber-700"
                >
                  {skippedMissingCoords} unmapped
                </span>
              ) : null}
            </div>

            <div className="mt-2.5 space-y-2 max-h-[340px] overflow-y-auto pr-1">
              {filteredMarkers.filter((m) => m.kind !== "donor").length === 0 ? (
                <EmptyState
                  icon={Warehouse}
                  title="No recipients in radius"
                  description={`Expand search radius beyond ${radiusKm} km or enter an Indian PIN code to explore nearby NGOs.`}
                />
              ) : (
                filteredMarkers
                  .filter((m) => m.kind !== "donor")
                  .map((rec) => {
                    const isSelected = selectedMarker?.id === rec.id;
                    return (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() => setSelectedMarkerId(rec.id)}
                        className={`w-full text-left rounded-xl border p-2.5 transition-all cursor-pointer ${
                          isSelected
                            ? "border-[#344B3C] bg-white shadow-xs ring-1 ring-[#A3D65C]"
                            : "border-[#DFE6DC] bg-white/80 hover:border-[#344B3C]/50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-[#202923] truncate">
                            {rec.label}
                          </span>
                          <StatusIndicator
                            label={
                              rec.matchStatus === "unmatched"
                                ? "Eligible"
                                : rec.matchStatus
                            }
                            tone={
                              rec.matchStatus === "matched"
                                ? "success"
                                : rec.matchStatus === "pending"
                                ? "warning"
                                : "info"
                            }
                          />
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-[#68756D]">
                          <span className="truncate">
                            {(rec.orgType || "NGO").replace(/_/g, " ")} • {rec.location.city}
                          </span>
                          {rec.distanceKm != null ? (
                            <span className="shrink-0 font-semibold text-[#344B3C]">
                              {rec.distanceKm.toFixed(1)} km
                            </span>
                          ) : null}
                        </div>
                        {rec.storageCapabilities && rec.storageCapabilities.length > 0 ? (
                          <div className="mt-1 text-[10px] text-[#68756D] capitalize">
                            Storage: {rec.storageCapabilities.join(", ").replace(/_/g, " ")}
                          </div>
                        ) : null}
                      </button>
                    );
                  })
              )}
            </div>

            {selectedMarker ? (
              <div className="mt-3 pt-3 border-t border-[#DFE6DC] space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#202923] truncate">
                    {selectedMarker.label}
                  </span>
                  {selectedMarker.distanceKm != null ? (
                    <span className="text-[11px] font-semibold text-[#344B3C]">
                      {selectedMarker.distanceKm.toFixed(1)} km away
                    </span>
                  ) : null}
                </div>
                <p className="text-[11px] text-[#68756D]">
                  {selectedMarker.location.address}
                  {selectedMarker.location.city ? `, ${selectedMarker.location.city}` : ""}
                </p>
                {resolvedRoutes.some(
                  (r) =>
                    r.donorMarkerId === selectedMarker.id ||
                    r.recipientMarkerId === selectedMarker.id
                ) ? (
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#344B3C]">
                    <Route className="h-3.5 w-3.5" />
                    Active route visible on map
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
      </div>
    </Card>
  );
}
