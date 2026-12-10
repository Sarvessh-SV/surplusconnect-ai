"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { renderToStaticMarkup } from "react-dom/server";
import { MapPin } from "lucide-react";

interface LeafletLocationPickerCanvasProps {
  lat: number | null;
  lng: number | null;
  onCoordinateChange: (lat: number, lng: number) => void;
  heightClass?: string;
}

const INDIA_CENTER: [number, number] = [20.5937, 78.9629];

const PIN_ICON = L.divIcon({
  className: "sc-div-marker",
  iconSize: [38, 38],
  iconAnchor: [19, 36],
  html: `<div style="width:38px;height:38px;border-radius:9999px;background:#172F28;border:2.5px solid #ffffff;box-shadow:0 6px 16px rgba(23,47,40,0.34);display:flex;align-items:center;justify-content:center;">${renderToStaticMarkup(
    <MapPin size={19} color="#B6DC76" strokeWidth={2.3} />
  )}</div>`,
});

function MapInteractionBridge({
  lat,
  lng,
  onCoordinateChange,
  containerRef,
}: {
  lat: number | null;
  lng: number | null;
  onCoordinateChange: (lat: number, lng: number) => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const map = useMap();

  useMapEvents({
    click(e) {
      onCoordinateChange(
        Number(e.latlng.lat.toFixed(6)),
        Number(e.latlng.lng.toFixed(6))
      );
    },
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [map, containerRef]);

  useEffect(() => {
    const t = setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 120);
    return () => clearTimeout(t);
  }, [map]);

  useEffect(() => {
    if (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
      map.setView([lat, lng], Math.max(map.getZoom(), 13), { animate: true });
    }
  }, [map, lat, lng]);

  return null;
}

export default function LeafletLocationPickerCanvas({
  lat,
  lng,
  onCoordinateChange,
  heightClass = "h-64",
}: LeafletLocationPickerCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hasCoords =
    lat !== null &&
    lng !== null &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001);

  const initialCenter: [number, number] = hasCoords
    ? [lat as number, lng as number]
    : INDIA_CENTER;

  return (
    <div
      ref={containerRef}
      className={`${heightClass} w-full overflow-hidden rounded-2xl border border-[#DFDAC8] shadow-2xs`}
    >
      <MapContainer
        center={initialCenter}
        zoom={hasCoords ? 14 : 5}
        scrollWheelZoom={true}
        className="h-full w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapInteractionBridge
          lat={hasCoords ? lat : null}
          lng={hasCoords ? lng : null}
          onCoordinateChange={onCoordinateChange}
          containerRef={containerRef}
        />
        {hasCoords ? (
          <Marker
            position={[lat as number, lng as number]}
            draggable={true}
            icon={PIN_ICON}
            eventHandlers={{
              dragend(e) {
                const pos = (e.target as L.Marker).getLatLng();
                onCoordinateChange(
                  Number(pos.lat.toFixed(6)),
                  Number(pos.lng.toFixed(6))
                );
              },
            }}
          />
        ) : null}
      </MapContainer>
    </div>
  );
}
