"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import {
  Circle,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import { renderToStaticMarkup } from "react-dom/server";
import { Clock, Crosshair, HeartHandshake, Store, Warehouse } from "lucide-react";
import type { GeoPoint } from "@/lib/types";
import { hasValidCoordinates } from "@/components/maps/polyline";

export type BusinessMarkerKind =
  | "donor"
  | "organization"
  | "fallback_org"
  | "hub"
  | "pin_preview";

export type BusinessMatchStatus = "matched" | "pending" | "unmatched";

export interface BusinessMapMarker {
  id: string;
  label: string;
  sublabel: string;
  kind: BusinessMarkerKind;
  roleLabel: "Your Business" | "Business Donor" | "Recipient" | "Storage Hub" | "Detected PIN Pin";
  orgType?: string;
  quantityLabel?: string;
  storageCapabilities?: string[];
  distanceKm?: number | null;
  matchStatus: BusinessMatchStatus;
  location: GeoPoint;
}

export interface BusinessRoadSegment {
  id: string;
  label: string;
  donorMarkerId?: string;
  recipientMarkerId?: string;
  routeType: "confirmed" | "suggested";
  roadPoints: Array<[number, number]>;
  distanceKm?: number | null;
  durationMinutes?: number | null;
}

interface BusinessLeafletCanvasProps {
  center: [number, number];
  defaultZoom?: number;
  markers: BusinessMapMarker[];
  routes: BusinessRoadSegment[];
  selectedMarkerId: string | null;
  onSelectMarker: (marker: BusinessMapMarker) => void;
  fitTrigger: number;
  searchRadiusKm: number;
  radiusAnchor?: { lat: number; lng: number } | null;
  fallbackRadiusKm?: number;
  draggablePinCoords?: { lat: number; lng: number } | null;
  onPinPositionChange?: (lat: number, lng: number) => void;
  pinAdjustMode?: boolean;
  heightClass?: string;
}

let leafletConfigured = false;
function ensureLeafletDefaults() {
  if (leafletConfigured) return;
  leafletConfigured = true;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: "/leaflet/marker-icon-2x.png",
    iconUrl: "/leaflet/marker-icon.png",
    shadowUrl: "/leaflet/marker-shadow.png",
  });
}

function buildMarkerIcon(
  kind: BusinessMarkerKind,
  matchStatus: BusinessMatchStatus,
  selected: boolean
): L.DivIcon {
  const isPending =
    kind === "fallback_org" || (kind === "organization" && matchStatus === "pending");
  const bg =
    kind === "pin_preview"
      ? "#172F28"
      : kind === "donor"
      ? "#172F28"
      : kind === "hub"
      ? "#245443"
      : isPending
      ? "#D97706"
      : matchStatus === "matched"
      ? "#49A078"
      : "#245443";

  const pulseColor =
    kind === "donor" || kind === "pin_preview"
      ? "rgba(182, 220, 118, 0.55)"
      : isPending
      ? "rgba(217, 119, 6, 0.45)"
      : "rgba(73, 160, 120, 0.45)";

  const showPulse = selected || kind === "donor" || kind === "pin_preview" || matchStatus === "matched" || isPending;
  const border = kind === "pin_preview" || kind === "donor" ? "#B6DC76" : "#ffffff";
  const ring = selected
    ? "0 0 0 5px rgba(182, 220, 118, 0.48), 0 8px 18px rgba(23, 47, 40, 0.34)"
    : "0 4px 10px rgba(23, 47, 40, 0.24)";

  const iconEl =
    kind === "pin_preview" ? (
      <Crosshair size={16} strokeWidth={2.2} color="#B6DC76" />
    ) : kind === "donor" ? (
      <Store size={16} strokeWidth={2.2} color="#B6DC76" />
    ) : kind === "hub" ? (
      <Warehouse size={16} strokeWidth={2.2} color="#ffffff" />
    ) : isPending ? (
      <Clock size={16} strokeWidth={2.2} color="#ffffff" />
    ) : (
      <HeartHandshake size={16} strokeWidth={2.2} color="#ffffff" />
    );

  const svgHtml = renderToStaticMarkup(iconEl);
  const size = selected || kind === "pin_preview" || kind === "donor" ? 40 : 34;

  return L.divIcon({
    className: "sc-div-marker",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2 + 2)],
    tooltipAnchor: [0, -(size / 2)],
    html: `<div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;">${
      showPulse
        ? `<span class="sc-marker-pulse" style="position:absolute;inset:-4px;border-radius:9999px;background:${pulseColor};pointer-events:none;"></span>`
        : ""
    }<div style="position:relative;width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:2.5px solid ${border};box-shadow:${ring};display:flex;align-items:center;justify-content:center;transition:transform 180ms ease;">${svgHtml}</div></div>`,
  });
}

function createClusterIcon(cluster: { getChildCount: () => number }) {
  const count = cluster.getChildCount();
  const dim = count > 20 ? 44 : 38;
  return L.divIcon({
    html: `<div class="sc-cluster-badge" style="width:${dim}px;height:${dim}px;background:#344B3C;color:#fff;border:2px solid #A3D65C;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;box-shadow:0 4px 12px rgba(32,41,35,0.28);">${count}</div>`,
    className: "sc-div-marker",
    iconSize: L.point(dim, dim, true),
  });
}

function MapLifecycleController({
  markers,
  routes,
  center,
  defaultZoom,
  fitTrigger,
  pinAdjustMode,
  onPinPositionChange,
}: {
  markers: BusinessMapMarker[];
  routes: BusinessRoadSegment[];
  center: [number, number];
  defaultZoom: number;
  fitTrigger: number;
  pinAdjustMode?: boolean;
  onPinPositionChange?: (lat: number, lng: number) => void;
}) {
  const map = useMap();

  useMapEvents({
    click(e) {
      if (pinAdjustMode && onPinPositionChange) {
        onPinPositionChange(
          Number(e.latlng.lat.toFixed(6)),
          Number(e.latlng.lng.toFixed(6))
        );
      }
    },
  });

  // Ensure Leaflet always recalculates tile coverage cleanly after container resize or layout transitions
  useEffect(() => {
    const container = map.getContainer();
    const timer = setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 120);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && container) {
      observer = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      observer.observe(container);
    }

    return () => {
      clearTimeout(timer);
      observer?.disconnect();
    };
  }, [map]);

  useEffect(() => {
    const pts: Array<[number, number]> = [];
    for (const m of markers) {
      if (hasValidCoordinates(m.location)) {
        pts.push([Number(m.location.lat), Number(m.location.lng)]);
      }
    }
    for (const r of routes) {
      for (const p of r.roadPoints) pts.push(p);
    }

    if (pts.length >= 2) {
      const bounds = L.latLngBounds(pts);
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 14, animate: true });
    } else if (pts.length === 1) {
      map.setView(pts[0], 13, { animate: true });
    } else {
      map.setView(center, defaultZoom, { animate: true });
    }
  }, [map, markers, routes, center, defaultZoom, fitTrigger]);

  return null;
}

export default function BusinessLeafletCanvas({
  center,
  defaultZoom = 5,
  markers,
  routes,
  selectedMarkerId,
  onSelectMarker,
  fitTrigger,
  searchRadiusKm,
  radiusAnchor,
  fallbackRadiusKm,
  draggablePinCoords,
  onPinPositionChange,
  pinAdjustMode = false,
  heightClass = "h-[380px] sm:h-[430px] lg:h-[470px]",
}: BusinessLeafletCanvasProps) {
  ensureLeafletDefaults();
  const [tileWarning, setTileWarning] = useState(false);
  const animatedDashRef = useRef(0);
  const [dashOffset, setDashOffset] = useState("0");

  // Smooth animated stroke dash progression for logistics route lines (respecting reduced-motion)
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    if (routes.length === 0) return;
    const id = window.setInterval(() => {
      animatedDashRef.current = (animatedDashRef.current + 2) % 28;
      setDashOffset(String(animatedDashRef.current));
    }, 180);
    return () => window.clearInterval(id);
  }, [routes.length]);

  const selectedMarker = useMemo(
    () => markers.find((m) => m.id === selectedMarkerId) || null,
    [markers, selectedMarkerId]
  );

  const circleCenter: [number, number] | null = useMemo(() => {
    if (radiusAnchor && hasValidCoordinates(radiusAnchor)) {
      return [radiusAnchor.lat, radiusAnchor.lng];
    }
    const anchor =
      markers.find((m) => m.kind === "pin_preview") ||
      markers.find((m) => m.kind === "donor");
    return anchor ? [anchor.location.lat, anchor.location.lng] : null;
  }, [radiusAnchor, markers]);

  return (
    <div
      className={`relative w-full ${heightClass} overflow-hidden rounded-2xl border border-[#DFE6DC] bg-[#EAF4D9]/30 ${
        pinAdjustMode ? "ring-2 ring-[#A3D65C]" : ""
      }`}
    >
      <MapContainer
        center={center}
        zoom={defaultZoom}
        scrollWheelZoom={true}
        className="h-full w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{
            tileerror: () => setTileWarning(true),
            tileload: () => setTileWarning(false),
          }}
        />

        <MapLifecycleController
          markers={markers}
          routes={routes}
          center={center}
          defaultZoom={defaultZoom}
          fitTrigger={fitTrigger}
          pinAdjustMode={pinAdjustMode}
          onPinPositionChange={onPinPositionChange}
        />

        {/* Dynamic Business Search Radius Circle */}
        {circleCenter ? (
          <Circle
            center={circleCenter}
            radius={searchRadiusKm * 1000}
            pathOptions={{
              color: "#245443",
              weight: 2,
              dashArray: "8 6",
              dashOffset,
              fillColor: "#B6DC76",
              fillOpacity: 0.12,
            }}
          />
        ) : null}

        {circleCenter && fallbackRadiusKm && fallbackRadiusKm > searchRadiusKm ? (
          <Circle
            center={circleCenter}
            radius={fallbackRadiusKm * 1000}
            pathOptions={{
              color: "#D97706",
              weight: 1.25,
              dashArray: "4 6",
              fillColor: "#FEF3C7",
              fillOpacity: 0.06,
            }}
          />
        ) : null}

        {/* Animated Real Logistics Route Polylines */}
        {routes.map((route) => {
          if (!route.roadPoints || route.roadPoints.length < 2) return null;
          const isHighlighted =
            selectedMarker &&
            (route.donorMarkerId === selectedMarker.id ||
              route.recipientMarkerId === selectedMarker.id);
          const isConfirmed = route.routeType === "confirmed";
          return (
            <Polyline
              key={route.id}
              positions={route.roadPoints}
              pathOptions={{
                color: isHighlighted ? "#202923" : isConfirmed ? "#344B3C" : "#6F9E42",
                weight: isHighlighted ? 5 : isConfirmed ? 4 : 3.25,
                opacity: selectedMarker && !isHighlighted ? 0.32 : 0.9,
                dashArray: isConfirmed ? "10 6" : "6 8",
                dashOffset,
              }}
            >
              <Tooltip sticky>
                <div className="space-y-0.5 text-xs">
                  <div className="font-semibold text-[#202923]">{route.label}</div>
                  <div className="text-[11px] text-[#68756D]">
                    {isConfirmed ? "Confirmed delivery route" : "Suggested road route"}
                    {route.distanceKm != null ? ` • ${route.distanceKm.toFixed(1)} km` : ""}
                    {route.durationMinutes != null ? ` • ~${route.durationMinutes} min` : ""}
                  </div>
                </div>
              </Tooltip>
            </Polyline>
          );
        })}

        {/* Clustered Markers (Donors, Recipients, Matched, Pending) */}
        <MarkerClusterGroup
          chunkedLoading
          iconCreateFunction={createClusterIcon}
          showCoverageOnHover={false}
          maxClusterRadius={44}
        >
          {markers
            .filter((m) => m.kind !== "pin_preview")
            .map((marker) => {
              const selected = marker.id === selectedMarkerId;
              return (
                <Marker
                  key={marker.id}
                  position={[marker.location.lat, marker.location.lng]}
                  icon={buildMarkerIcon(marker.kind, marker.matchStatus, selected)}
                  zIndexOffset={selected ? 500 : 120}
                  eventHandlers={{
                    click: () => onSelectMarker(marker),
                  }}
                >
                  <Tooltip direction="top" offset={[0, -18]}>
                    <span>{marker.label}</span>
                  </Tooltip>
                  <Popup>
                    <div className="min-w-48 max-w-64 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-[#202923] text-[13px] leading-snug">
                          {marker.label}
                        </span>
                        <span className="shrink-0 rounded-full bg-[#EAF4D9] px-2 py-0.5 text-[10px] font-semibold text-[#344B3C]">
                          {marker.roleLabel}
                        </span>
                      </div>
                      {marker.orgType ? (
                        <div className="text-[11px] capitalize text-[#68756D]">
                          Type: {marker.orgType.replace(/_/g, " ")}
                        </div>
                      ) : null}
                      <div className="text-[11px] text-[#68756D]">
                        {marker.location.address}
                        {marker.location.city ? `, ${marker.location.city}` : ""}
                      </div>
                      <div className="border-t border-[#DFE6DC] pt-1.5 space-y-0.5 text-[11px]">
                        {marker.quantityLabel ? (
                          <div className="flex justify-between gap-2">
                            <span className="text-[#68756D]">
                              {marker.kind === "donor" ? "Surplus" : "Capacity / Need"}
                            </span>
                            <span className="font-semibold text-[#344B3C]">
                              {marker.quantityLabel}
                            </span>
                          </div>
                        ) : null}
                        {marker.distanceKm != null ? (
                          <div className="flex justify-between gap-2">
                            <span className="text-[#68756D]">Distance</span>
                            <span className="font-semibold text-[#344B3C]">
                              {marker.distanceKm.toFixed(1)} km
                            </span>
                          </div>
                        ) : null}
                        <div className="flex justify-between gap-2">
                          <span className="text-[#68756D]">Status</span>
                          <span className="font-semibold capitalize text-[#344B3C]">
                            {marker.matchStatus === "unmatched"
                              ? "Available"
                              : marker.matchStatus}
                          </span>
                        </div>
                      </div>
                    </div>
                  </Popup>
                </Marker>
              );
            })}
        </MarkerClusterGroup>

        {/* Draggable Indian PIN / Manual Fine-Tune Pin (outside cluster so it's always directly draggable) */}
        {draggablePinCoords && hasValidCoordinates(draggablePinCoords) ? (
          <Marker
            position={[draggablePinCoords.lat, draggablePinCoords.lng]}
            draggable={true}
            icon={buildMarkerIcon("pin_preview", "unmatched", true)}
            zIndexOffset={900}
            eventHandlers={{
              dragend(e) {
                const pos = (e.target as L.Marker).getLatLng();
                if (onPinPositionChange) {
                  onPinPositionChange(
                    Number(pos.lat.toFixed(6)),
                    Number(pos.lng.toFixed(6))
                  );
                }
              },
            }}
          >
            <Tooltip permanent direction="top" offset={[0, -22]}>
              <span className="text-[11px] font-semibold">
                {pinAdjustMode ? "Drag pin to exact pickup entrance" : "PIN Lookup Position"}
              </span>
            </Tooltip>
          </Marker>
        ) : null}
      </MapContainer>

      {pinAdjustMode ? (
        <div className="pointer-events-none absolute top-3 left-3 z-[400] rounded-lg border border-[#A3D65C] bg-[#202923]/92 px-3 py-1.5 text-[11px] font-medium text-[#EAF4D9] shadow-sm">
          Click anywhere on the map or drag the green pin to adjust your pickup position
        </div>
      ) : null}

      {tileWarning ? (
        <div className="pointer-events-none absolute top-3 right-3 z-[400] rounded-lg border border-amber-300 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-amber-800 shadow-sm">
          OpenStreetMap tiles slow — marker coordinates remain exact.
        </div>
      ) : null}
    </div>
  );
}

