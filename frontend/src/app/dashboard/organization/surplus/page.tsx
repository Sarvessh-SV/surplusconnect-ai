"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  MapPin,
  Package,
  Search,
  Send,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { IndianPincodeLookupResult, InventoryLot } from "@/lib/types";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  StatusIndicator,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/ToastProvider";
import { getExpirySummary } from "@/components/inventory/InventoryCard";
import {
  LogisticsMap,
  type MapMarkerNode,
  type MapRouteSegment,
} from "@/components/maps/LogisticsMap";
import { hasValidCoordinates } from "@/components/maps/polyline";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useOrganizationWorkspace } from "@/components/organization/OrganizationWorkspaceContext";

const RADIUS_OPTIONS = [5, 10, 25, 50] as const;

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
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

export default function OrganizationFindSurplusPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const {
    allocations,
    myRequests,
    nearbyLots: initialLots,
    loading,
    refreshing,
    errorMsg,
    refresh,
    openRequestModal,
  } = useOrganizationWorkspace();

  const [lots, setLots] = useState<InventoryLot[]>(initialLots);
  const [browseSearch, setBrowseSearch] = useState("");
  const [browseCategory, setBrowseCategory] = useState("all");
  const [browseStorage, setBrowseStorage] = useState("all");
  const [radiusKm, setRadiusKm] = useState<number>(25);

  const [pinInput, setPinInput] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  const [pinResult, setPinResult] = useState<IndianPincodeLookupResult | null>(
    null
  );
  const [searchOrigin, setSearchOrigin] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [withdrawBusyId, setWithdrawBusyId] = useState<string | null>(null);

  useEffect(() => {
    setLots(initialLots);
  }, [initialLots]);

  const fetchFilteredLots = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.listInventory(false, {
        availableOnly: true,
        category: browseCategory,
        storageRequirement: browseStorage,
        search: browseSearch.trim() || undefined,
      });
      setLots(res.items || []);
    } catch {
      // Keep current list on transient error
    }
  }, [user, browseCategory, browseStorage, browseSearch]);

  useEffect(() => {
    const t = setTimeout(() => void fetchFilteredLots(), 200);
    return () => clearTimeout(t);
  }, [fetchFilteredLots]);

  const activeOrigin = useMemo(() => {
    if (searchOrigin && hasValidCoordinates(searchOrigin)) return searchOrigin;
    if (user?.location && hasValidCoordinates(user.location)) {
      return { lat: user.location.lat, lng: user.location.lng };
    }
    return null;
  }, [searchOrigin, user?.location]);

  const handlePinLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.replace(/\D/g, "");
    if (!/^\d{6}$/.test(clean)) {
      notify({
        tone: "warning",
        title: "Invalid PIN",
        message: "Enter a 6-digit Indian PIN code.",
      });
      return;
    }
    setPinBusy(true);
    try {
      const res = await api.lookupPincode(clean);
      setPinResult(res);
      if (res.coordinates && hasValidCoordinates(res.coordinates)) {
        setSearchOrigin({
          lat: res.coordinates.lat,
          lng: res.coordinates.lng,
        });
      }
      if (!res.available) {
        notify({
          tone: "warning",
          title: "PIN not found",
          message: res.reason || "Check PIN digits and try again.",
        });
      }
    } catch (err) {
      notify({
        tone: "error",
        title: "Lookup failed",
        message:
          err instanceof ApiError ? err.message : "Unable to look up PIN.",
      });
    } finally {
      setPinBusy(false);
    }
  };

  const lotsWithDistance = useMemo(() => {
    return lots
      .map((lot) => {
        const dist =
          activeOrigin && hasValidCoordinates(lot.pickup_location)
            ? Number(
                haversineKm(
                  activeOrigin.lat,
                  activeOrigin.lng,
                  lot.pickup_location.lat,
                  lot.pickup_location.lng
                ).toFixed(1)
              )
            : null;
        return { lot, dist };
      })
      .filter((item) => {
        if (radiusKm > 0 && item.dist !== null && activeOrigin) {
          return item.dist <= radiusKm;
        }
        return true;
      })
      .sort((a, b) => (a.dist ?? 9999) - (b.dist ?? 9999));
  }, [lots, activeOrigin, radiusKm]);

  const mapMarkers: MapMarkerNode[] = useMemo(() => {
    const list: MapMarkerNode[] = [];
    if (activeOrigin) {
      list.push({
        id: user?.id || "org-origin",
        label: user?.organization_name || "Search Center",
        sublabel: pinResult?.detected_address || user?.location?.city || "Your Area",
        kind: "organization",
        matchStatus: "matched",
        location: {
          lat: activeOrigin.lat,
          lng: activeOrigin.lng,
          address: pinResult?.detected_address || user?.location?.address || "",
          city: pinResult?.district || user?.location?.city || "",
        },
      });
    }
    const seen = new Set<string>();
    for (const { lot, dist } of lotsWithDistance) {
      if (seen.has(lot.business_id) || !hasValidCoordinates(lot.pickup_location)) {
        continue;
      }
      seen.add(lot.business_id);
      list.push({
        id: lot.business_id,
        label: lot.business_name,
        sublabel: `${lot.remaining_kg ?? lot.quantity_kg} kg • ${lot.title}`,
        quantityLabel: `${lot.remaining_kg ?? lot.quantity_kg} kg`,
        distanceKm: dist,
        matchStatus: "unmatched",
        kind: "donor",
        location: lot.pickup_location,
      });
    }
    return list;
  }, [activeOrigin, lotsWithDistance, pinResult, user]);

  const mapRoutes: MapRouteSegment[] = useMemo(
    () =>
      allocations.map((a) => ({
        id: a.id,
        label: `${a.business_name} → ${a.organization_name}`,
        donorId: a.business_id,
        recipientId: user?.id || a.organization_id,
        routeType: ["accepted", "confirmed", "in_delivery", "delivered"].includes(
          a.status
        )
          ? "confirmed"
          : "suggested",
        distanceKm: a.route?.distance_km ?? a.distance_km,
        durationMinutes: a.route?.duration_minutes ?? null,
        encodedPolyline: a.route?.encoded_polyline,
        points:
          a.route?.polyline_points && a.route.polyline_points.length >= 2
            ? a.route.polyline_points
            : [
                { lat: a.pickup_location.lat, lng: a.pickup_location.lng },
                { lat: a.dropoff_location.lat, lng: a.dropoff_location.lng },
              ],
      })),
    [allocations, user?.id]
  );

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Surplus Discovery"
        title="Find Surplus"
        description="Search available food batches from nearby donors using your PIN code, storage capabilities, and search radius."
        icon={MapPin}
        imageSrc="/media/fresh-vegetables.jpg"
        imageAlt="Fresh local produce available for verified community organizations"
        badgeText={`${lotsWithDistance.length} batch${
          lotsWithDistance.length === 1 ? "" : "es"
        } within ${radiusKm} km`}
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {/* PIN Code Search, Radius & Filters */}
      <Card className="border-[#DFDAC8] bg-white space-y-4">
        <div className="grid gap-3 lg:grid-cols-12 items-end">
          <form onSubmit={handlePinLookup} className="lg:col-span-4 space-y-1.5">
            <label
              htmlFor="org-pin-search"
              className="block text-xs font-semibold text-[#172F28]"
            >
              Search by Indian PIN Code
            </label>
            <div className="flex gap-2">
              <input
                id="org-pin-search"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="6-digit PIN (e.g., 600028)"
                value={pinInput}
                onChange={(e) =>
                  setPinInput(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                className="min-h-10 flex-1 rounded-xl border border-[#DFDAC8] bg-[#FAF8F2] px-3 text-xs font-mono text-[#172F28]"
              />
              <Button type="submit" size="sm" disabled={pinBusy}>
                {pinBusy ? "Finding..." : "Pin Area"}
              </Button>
            </div>
          </form>

          <div className="lg:col-span-3 space-y-1.5">
            <label
              htmlFor="org-surplus-search"
              className="block text-xs font-semibold text-[#172F28]"
            >
              Keyword Search
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#68756D]" />
              <input
                id="org-surplus-search"
                type="search"
                placeholder="Search item or business..."
                value={browseSearch}
                onChange={(e) => setBrowseSearch(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-[#FAF8F2] pl-8 pr-3 text-xs text-[#172F28]"
              />
            </div>
          </div>

          <div className="lg:col-span-2 space-y-1.5">
            <label
              htmlFor="org-cat-filter"
              className="block text-xs font-semibold text-[#172F28]"
            >
              Food Category
            </label>
            <select
              id="org-cat-filter"
              value={browseCategory}
              onChange={(e) => setBrowseCategory(e.target.value)}
              className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-2.5 text-xs text-[#172F28]"
            >
              <option value="all">All Categories</option>
              <option value="bakery">Bakery</option>
              <option value="produce">Produce</option>
              <option value="dairy">Dairy</option>
              <option value="prepared_meals">Prepared Meals</option>
              <option value="groceries">Groceries</option>
              <option value="frozen_goods">Frozen Goods</option>
            </select>
          </div>

          <div className="lg:col-span-3 space-y-1.5">
            <span className="block text-xs font-semibold text-[#172F28]">
              Search Radius &amp; Storage
            </span>
            <div className="flex flex-wrap gap-1.5 items-center">
              {RADIUS_OPTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRadiusKm(r)}
                  className={`rounded-lg px-2.5 py-2 text-xs font-semibold cursor-pointer ${
                    radiusKm === r
                      ? "bg-[#172F28] text-[#B6DC76]"
                      : "border border-[#DFDAC8] bg-[#FAF8F2] text-[#245443]"
                  }`}
                >
                  {r} km
                </button>
              ))}
              <select
                aria-label="Filter by storage type"
                value={browseStorage}
                onChange={(e) => setBrowseStorage(e.target.value)}
                className="min-h-9 rounded-lg border border-[#DFDAC8] bg-white px-2 text-xs text-[#172F28]"
              >
                <option value="all">Any Storage</option>
                <option value="ambient">Ambient</option>
                <option value="dry_bulk">Dry Bulk</option>
                <option value="refrigerated">Refrigerated</option>
                <option value="frozen">Frozen</option>
              </select>
            </div>
          </div>
        </div>

        {pinResult?.available ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#CFE0D5] bg-[#EAF4D9]/45 px-3 py-2 text-xs text-[#172F28]">
            <span>
              Pinned Area: <strong>{pinResult.detected_address}</strong>
            </span>
            {searchOrigin ? (
              <button
                type="button"
                onClick={() => {
                  setSearchOrigin(null);
                  setPinResult(null);
                  setPinInput("");
                }}
                className="font-semibold text-[#245443] hover:underline cursor-pointer"
              >
                Reset to Saved Location
              </button>
            ) : null}
          </div>
        ) : null}
      </Card>

      {loading && lots.length === 0 ? (
        <DashboardSkeleton />
      ) : (
        <>
          <LogisticsMap
            center={activeOrigin || undefined}
            markers={mapMarkers}
            routes={mapRoutes}
            onLocationUpdated={() => refresh({ silent: true })}
          />

          <div className="space-y-3">
            <h2 className="sc-section-title">
              Available Surplus Lots ({lotsWithDistance.length})
            </h2>

            {lotsWithDistance.length === 0 ? (
              <Card className="border-[#DFDAC8] bg-white">
                <EmptyState
                  icon={Package}
                  title="No Surplus Found in This Radius"
                  description="Try increasing your search radius to 50 km or clearing category/storage filters."
                  action={
                    radiusKm < 50 ? (
                      <Button size="sm" onClick={() => setRadiusKm(50)}>
                        Expand to 50 km
                      </Button>
                    ) : undefined
                  }
                />
              </Card>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {lotsWithDistance.map(({ lot, dist }) => {
                  const availKg = lot.remaining_kg ?? lot.quantity_kg;
                  const exp = getExpirySummary(lot.expires_at);
                  const alreadyPending = myRequests.some(
                    (r) =>
                      r.inventory_id === lot.id &&
                      r.status === "pending_business_review"
                  );

                  return (
                    <Card
                      key={lot.id}
                      className="flex flex-col justify-between gap-3 border-[#DFDAC8] bg-white hover:border-[#49A078] transition-all"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-[#172F28] truncate">
                              {lot.title}
                            </h3>
                            <p className="text-xs text-[#52635B] truncate">
                              {lot.business_name}
                              {dist !== null ? ` • ${dist} km away` : ""}
                            </p>
                          </div>
                          <StatusIndicator label={exp.label} tone={exp.tone} />
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#FAF8F2] p-2.5 text-xs">
                          <div>
                            <span className="text-[#52635B] block">Available</span>
                            <strong className="text-[#172F28]">{availKg} kg</strong>
                          </div>
                          <div>
                            <span className="text-[#52635B] block">Storage</span>
                            <strong className="text-[#172F28] capitalize">
                              {lot.storage_requirement.replace("_", " ")}
                            </strong>
                          </div>
                        </div>

                        <div className="text-[11px] text-[#52635B] capitalize">
                          {lot.category.replace("_", " ")} •{" "}
                          {lot.pickup_location?.city || "Verified Donor"}
                        </div>
                      </div>

                      <div className="flex items-center justify-end border-t border-[#E3DFD0] pt-3">
                        {alreadyPending ? (
                          <StatusIndicator label="Request Pending" tone="warning" />
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openRequestModal(lot)}
                          >
                            <Send className="h-3.5 w-3.5" />
                            Request Surplus
                          </Button>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>

          {myRequests.length > 0 ? (
            <Card className="border-[#DFDAC8] bg-white space-y-3">
              <div>
                <h2 className="sc-section-title">My Submitted Requests</h2>
                <p className="text-xs text-[#52635B]">
                  Track direct surplus requests awaiting business donor review.
                </p>
              </div>
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {myRequests.map((reqItem) => (
                  <div
                    key={reqItem.id}
                    className="rounded-2xl border border-[#DFDAC8] bg-[#FAF8F2] p-3.5 text-xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-[#172F28] truncate">
                        {reqItem.inventory_title}
                      </span>
                      <StatusIndicator
                        label={reqItem.status.replace(/_/g, " ")}
                        tone={
                          reqItem.status === "approved"
                            ? "success"
                            : reqItem.status === "pending_business_review"
                            ? "warning"
                            : "danger"
                        }
                      />
                    </div>
                    <div className="text-[#52635B]">
                      {reqItem.business_name} • {reqItem.requested_kg} kg
                    </div>
                    {reqItem.status === "pending_business_review" ? (
                      <div className="flex justify-end pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={withdrawBusyId === reqItem.id}
                          onClick={async () => {
                            setWithdrawBusyId(reqItem.id);
                            try {
                              await api.cancelSurplusRequest(reqItem.id);
                              notify({
                                tone: "info",
                                title: "Request withdrawn",
                                message: `Cancelled request for ${reqItem.inventory_title}.`,
                              });
                              await refresh({ silent: true });
                            } catch (err) {
                              notify({
                                tone: "error",
                                title: "Could not withdraw",
                                message:
                                  err instanceof Error
                                    ? err.message
                                    : "Please try again.",
                              });
                            } finally {
                              setWithdrawBusyId(null);
                            }
                          }}
                        >
                          Withdraw Request
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </>
      )}
    </BusinessPageTransition>
  );
}

