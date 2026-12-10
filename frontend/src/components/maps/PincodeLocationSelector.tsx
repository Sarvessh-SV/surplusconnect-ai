"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertCircle,
  CheckCircle2,
  Crosshair,
  Loader2,
  Lock,
  MapPin,
  Search,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type {
  GeocodeCandidate,
  IndianPincodeLookupResult,
  IndianPostOffice,
} from "@/lib/types";
import { Button, Skeleton } from "@/components/ui/primitives";
import { hasValidCoordinates } from "./polyline";

const DynamicLocationPickerCanvas = dynamic(
  () => import("./LeafletLocationPickerCanvas"),
  {
    ssr: false,
    loading: () => <Skeleton className="h-64 w-full rounded-2xl" />,
  }
);

export interface StructuredLocationValue {
  pinCode: string;
  state: string;
  city: string;
  locality: string;
  address: string;
  lat: string;
  lng: string;
}

export function PincodeLocationSelector({
  value,
  onChange,
  required = true,
  title = "Operating Location & PIN Code Lookup",
  subtitle = "Enter your 6-digit Indian PIN code to load post office localities, then verify your exact pin on the map.",
}: {
  value: StructuredLocationValue;
  onChange: (next: StructuredLocationValue) => void;
  required?: boolean;
  title?: string;
  subtitle?: string;
}) {
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinInfo, setPinInfo] = useState<IndianPincodeLookupResult | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchBusy, setSearchBusy] = useState(false);
  const [candidates, setCandidates] = useState<GeocodeCandidate[]>([]);
  const [mapNotice, setMapNotice] = useState<string | null>(null);

  const lastLookedUpPinRef = useRef<string>("");
  const valueRef = useRef(value);
  valueRef.current = value;

  const performPinLookup = async (rawPin: string) => {
    const clean = rawPin.replace(/\D/g, "").slice(0, 6);
    if (!/^\d{6}$/.test(clean)) {
      setPinError("Enter a valid 6-digit Indian PIN code (e.g., 600028).");
      return;
    }

    lastLookedUpPinRef.current = clean;
    setPinBusy(true);
    setPinError(null);
    setMapNotice(null);

    try {
      const res = await api.lookupPincode(clean);
      setPinInfo(res);

      if (!res.valid_pincode) {
        setPinError("Indian PIN codes must contain exactly 6 digits.");
        return;
      }
      if (!res.available) {
        setPinError(
          res.reason ||
            "No locality found for this PIN code. Enter city/state manually and place your pin on the map."
        );
        return;
      }

      const firstPostOffice = res.post_offices[0];
      const nextLocality = firstPostOffice?.name || res.locality || "";
      const nextDistrict = res.district || firstPostOffice?.district || "";
      const nextState = res.state || firstPostOffice?.state || "";

      const currentVal = valueRef.current;
      const shouldReplaceAddress =
        !currentVal.address.trim() ||
        currentVal.address.trim() === currentVal.locality.trim() ||
        currentVal.address.includes(lastLookedUpPinRef.current);

      const nextAddr = shouldReplaceAddress
        ? [nextLocality, nextDistrict].filter(Boolean).join(", ")
        : currentVal.address;

      const coordsValid =
        res.coordinates &&
        hasValidCoordinates({
          lat: res.coordinates.lat,
          lng: res.coordinates.lng,
        });

      onChange({
        ...currentVal,
        pinCode: clean,
        state: nextState || currentVal.state,
        city: nextDistrict || currentVal.city,
        locality: nextLocality,
        address: nextAddr,
        lat: coordsValid ? String(Number(res.coordinates!.lat.toFixed(6))) : currentVal.lat,
        lng: coordsValid ? String(Number(res.coordinates!.lng.toFixed(6))) : currentVal.lng,
      });

      if (coordsValid) {
        setMapNotice(
          "Approximate PIN coordinates pinned on map. Select your exact locality or drag the pin to adjust."
        );
      } else {
        setMapNotice(
          res.geocode_warning ||
            "Locality details loaded. Search your street or click on the map to set coordinates."
        );
      }
    } catch (err) {
      setPinError(
        err instanceof ApiError
          ? err.message
          : "PIN lookup service is temporarily unavailable. Enter details manually or search on the map."
      );
    } finally {
      setPinBusy(false);
    }
  };

  useEffect(() => {
    const clean = value.pinCode.replace(/\D/g, "");
    if (clean.length === 6 && clean !== lastLookedUpPinRef.current) {
      const timer = setTimeout(() => {
        void performPinLookup(clean);
      }, 280);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.pinCode]);

  const handleSelectLocality = async (office: IndianPostOffice) => {
    const nextDistrict = office.district || value.city;
    const nextState = office.state || value.state;
    const nextAddr =
      !value.address.trim() ||
      pinInfo?.post_offices.some((p) => value.address.startsWith(p.name))
        ? `${office.name}, ${nextDistrict}`
        : value.address;

    let updated: StructuredLocationValue = {
      ...value,
      locality: office.name,
      city: nextDistrict,
      state: nextState,
      address: nextAddr,
    };
    onChange(updated);

    try {
      const q = `${office.name}, ${nextDistrict}, ${nextState}, ${value.pinCode}, India`;
      const geo = await api.geocodeAddress(q, "in");
      if (geo.available && geo.items && geo.items.length > 0) {
        const best = geo.items[0];
        updated = {
          ...updated,
          lat: String(Number(best.lat.toFixed(6))),
          lng: String(Number(best.lng.toFixed(6))),
        };
        onChange(updated);
        setMapNotice(`Map centered near ${office.name}. Drag marker if needed.`);
      }
    } catch {
      // Keep current coordinates if locality geocode times out
    }
  };

  const handlePreciseSearch = async () => {
    const cleaned = searchQuery.trim();
    if (cleaned.length < 3) {
      setMapNotice("Enter at least 3 characters (street, landmark, or area) to search.");
      return;
    }
    setSearchBusy(true);
    setMapNotice(null);
    try {
      const enrichedQuery =
        value.city && !cleaned.toLowerCase().includes(value.city.toLowerCase())
          ? `${cleaned}, ${value.city}${value.pinCode ? `, ${value.pinCode}` : ""}`
          : cleaned;
      const res = await api.geocodeAddress(enrichedQuery, "in");
      setCandidates(res.items || []);
      if (!res.items || res.items.length === 0) {
        setMapNotice(
          res.reason ||
            "No exact match found. Click anywhere on the map or drag the marker."
        );
      }
    } catch {
      setMapNotice(
        "Address search unavailable right now. Click directly on the map to pin your spot."
      );
    } finally {
      setSearchBusy(false);
    }
  };

  const handleApplyCandidate = (cand: GeocodeCandidate) => {
    onChange({
      ...value,
      lat: String(Number(cand.lat.toFixed(6))),
      lng: String(Number(cand.lng.toFixed(6))),
      address: value.address.trim() ? value.address : cand.address,
      city: cand.city || value.city,
    });
    setCandidates([]);
    setMapNotice("Exact address coordinates updated from search result.");
  };

  const handleUseGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setMapNotice("Browser GPS is unavailable. Search your street or click on the map.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange({
          ...value,
          lat: String(Number(pos.coords.latitude.toFixed(6))),
          lng: String(Number(pos.coords.longitude.toFixed(6))),
        });
        setMapNotice("Pinned using your current GPS location. Drag the marker to fine-tune.");
      },
      () => {
        setMapNotice("GPS permission declined. Search your area or click directly on the map.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const parsedLat = value.lat.trim() ? Number(value.lat) : null;
  const parsedLng = value.lng.trim() ? Number(value.lng) : null;
  const coordsReady =
    parsedLat !== null &&
    parsedLng !== null &&
    hasValidCoordinates({ lat: parsedLat, lng: parsedLng });

  return (
    <div className="space-y-4 rounded-2xl border border-[#DFDAC8] bg-[#FAF8F2]/80 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E3DFD0] pb-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-[#172F28]">
            <MapPin className="h-4 w-4 text-[#49A078]" />
            <span>{title}</span>
          </div>
          <p className="mt-0.5 text-xs text-[#52635B]">{subtitle}</p>
        </div>
        {coordsReady ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B6DC76]/35 px-2.5 py-1 text-[11px] font-semibold text-[#172F28]">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#245443]" />
            Coordinates Ready
          </span>
        ) : null}
      </div>

      {/* Row 1: 6-digit Indian PIN Code + State + City/District */}
      <div className="grid gap-3.5 sm:grid-cols-12">
        <div className="sm:col-span-4">
          <label
            htmlFor="loc-pincode"
            className="block text-xs font-semibold text-[#172F28] mb-1.5"
          >
            PIN Code (6 digits){required ? " *" : ""}
          </label>
          <div className="flex gap-1.5">
            <input
              id="loc-pincode"
              name="pin_code"
              type="text"
              inputMode="numeric"
              maxLength={6}
              required={required}
              placeholder="e.g., 600028"
              value={value.pinCode}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
                setPinError(null);
                onChange({ ...value, pinCode: digits });
              }}
              className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3 text-sm font-mono tracking-wider text-[#172F28]"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pinBusy}
              onClick={() => void performPinLookup(value.pinCode)}
            >
              {pinBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
        </div>

        <div className="sm:col-span-4">
          <label
            htmlFor="loc-state"
            className="block text-xs font-semibold text-[#172F28] mb-1.5"
          >
            State{required ? " *" : ""}
          </label>
          <input
            id="loc-state"
            name="state"
            type="text"
            required={required}
            placeholder="Auto-filled from PIN"
            value={value.state}
            onChange={(e) => onChange({ ...value, state: e.target.value })}
            className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3 text-sm text-[#172F28]"
          />
        </div>

        <div className="sm:col-span-4">
          <label
            htmlFor="loc-city"
            className="block text-xs font-semibold text-[#172F28] mb-1.5"
          >
            City / District{required ? " *" : ""}
          </label>
          <input
            id="loc-city"
            name="city"
            type="text"
            required={required}
            autoComplete="address-level2"
            placeholder="Auto-filled from PIN"
            value={value.city}
            onChange={(e) => onChange({ ...value, city: e.target.value })}
            className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3 text-sm text-[#172F28]"
          />
        </div>
      </div>

      {pinError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{pinError}</span>
        </div>
      ) : null}

      {/* Locality / Post Office Options when PIN resolves multiple localities */}
      {pinInfo?.available && pinInfo.post_offices.length > 0 ? (
        <div className="space-y-2 rounded-xl border border-[#CFE0D5] bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#172F28]">
              Select Post Office / Locality for PIN {pinInfo.pin_code}
            </span>
            <span className="text-[11px] text-[#52635B]">
              {pinInfo.post_offices.length} area
              {pinInfo.post_offices.length === 1 ? "" : "s"} found
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {pinInfo.post_offices.map((po) => {
              const selected = value.locality === po.name;
              return (
                <button
                  key={`${po.name}-${po.branch_type}`}
                  type="button"
                  onClick={() => void handleSelectLocality(po)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    selected
                      ? "border-[#172F28] bg-[#172F28] text-[#B6DC76]"
                      : "border-[#DFDAC8] bg-[#FAF8F2] text-[#245443] hover:border-[#49A078]"
                  }`}
                >
                  {po.name}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Row 2: Area / Locality + Street Address */}
      <div className="grid gap-3.5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="loc-locality"
            className="block text-xs font-semibold text-[#172F28] mb-1.5"
          >
            Area / Locality{required ? " *" : ""}
          </label>
          <input
            id="loc-locality"
            name="locality"
            type="text"
            required={required}
            placeholder="e.g., Mylapore, Adyar, Indiranagar"
            value={value.locality}
            onChange={(e) => onChange({ ...value, locality: e.target.value })}
            className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3 text-sm text-[#172F28]"
          />
        </div>

        <div>
          <label
            htmlFor="loc-street"
            className="block text-xs font-semibold text-[#172F28] mb-1.5"
          >
            Street Address{required ? " *" : ""}
          </label>
          <input
            id="loc-street"
            name="address"
            type="text"
            required={required}
            minLength={3}
            autoComplete="street-address"
            placeholder="Building number, street name, landmark"
            value={value.address}
            onChange={(e) => onChange({ ...value, address: e.target.value })}
            className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3 text-sm text-[#172F28]"
          />
        </div>
      </div>

      {/* Precise Address Search & Interactive Map Picker */}
      <div className="space-y-2.5 pt-1">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#68756D]" />
            <input
              type="text"
              aria-label="Search precise street or landmark on map"
              placeholder="Search street or landmark to narrow map pin..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handlePreciseSearch();
                }
              }}
              className="min-h-9 w-full rounded-xl border border-[#DFDAC8] bg-white pl-9 pr-3 text-xs text-[#172F28]"
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={searchBusy}
            onClick={() => void handlePreciseSearch()}
          >
            {searchBusy ? "Searching..." : "Locate on Map"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={handleUseGps}
          >
            <Crosshair className="h-3.5 w-3.5" />
            Use My GPS
          </Button>
        </div>

        {candidates.length > 0 ? (
          <div className="max-h-36 overflow-y-auto rounded-xl border border-[#CFE0D5] bg-white divide-y divide-[#E3DFD0]">
            {candidates.map((cand, idx) => (
              <button
                key={`${cand.lat}-${cand.lng}-${idx}`}
                type="button"
                onClick={() => handleApplyCandidate(cand)}
                className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs hover:bg-[#EAF4D9]/50 cursor-pointer"
              >
                <MapPin className="h-3.5 w-3.5 text-[#49A078] shrink-0 mt-0.5" />
                <span className="text-[#172F28]">{cand.display_name}</span>
              </button>
            ))}
          </div>
        ) : null}

        <DynamicLocationPickerCanvas
          lat={coordsReady ? parsedLat : null}
          lng={coordsReady ? parsedLng : null}
          onCoordinateChange={(newLat, newLng) => {
            onChange({
              ...value,
              lat: String(newLat),
              lng: String(newLng),
            });
            setMapNotice(
              "Exact pin position updated. Drag marker or click anywhere to fine-tune."
            );
          }}
        />

        {mapNotice ? (
          <p className="text-[11px] font-medium text-[#245443]">{mapNotice}</p>
        ) : (
          <p className="text-[11px] text-[#52635B]">
            Click anywhere on the map or drag the Evergreen pin to mark your exact entrance.
          </p>
        )}

        {/* Read-only auto-populated Latitude & Longitude + Confirmation */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="loc-lat"
              className="flex items-center gap-1 text-[11px] font-semibold text-[#52635B] mb-1"
            >
              <Lock className="h-3 w-3 text-[#49A078]" />
              Latitude (Auto-synced from map)
            </label>
            <input
              id="loc-lat"
              name="lat"
              type="text"
              readOnly
              value={value.lat}
              placeholder="Set via PIN lookup or map pin"
              className="min-h-9 w-full rounded-xl border border-[#DFDAC8] bg-white/70 px-3 text-xs font-mono text-[#172F28] cursor-not-allowed"
            />
          </div>
          <div>
            <label
              htmlFor="loc-lng"
              className="flex items-center gap-1 text-[11px] font-semibold text-[#52635B] mb-1"
            >
              <Lock className="h-3 w-3 text-[#49A078]" />
              Longitude (Auto-synced from map)
            </label>
            <input
              id="loc-lng"
              name="lng"
              type="text"
              readOnly
              value={value.lng}
              placeholder="Set via PIN lookup or map pin"
              className="min-h-9 w-full rounded-xl border border-[#DFDAC8] bg-white/70 px-3 text-xs font-mono text-[#172F28] cursor-not-allowed"
            />
          </div>
        </div>

        {value.address && value.city ? (
          <div className="rounded-xl border border-[#CFE0D5] bg-white px-3 py-2 text-xs text-[#172F28]">
            <strong className="text-[#245443]">Confirmed Address: </strong>
            {[value.address, value.locality, value.city, value.state, value.pinCode]
              .filter(Boolean)
              .join(", ")}
          </div>
        ) : null}
      </div>
    </div>
  );
}

