"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Truck, UserCog } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Button, Card } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/ToastProvider";
import {
  PincodeLocationSelector,
  type StructuredLocationValue,
} from "@/components/maps/PincodeLocationSelector";
import {
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";

export default function DeliveryProfilePage() {
  const { user, refreshUser } = useAuth();
  const { notify } = useToast();

  const [vehType, setVehType] = useState("refrigerated_van");
  const [vehCap, setVehCap] = useState("450");
  const [coldCert, setColdCert] = useState(false);
  const [refrigAvail, setRefrigAvail] = useState(false);
  const [tempMon, setTempMon] = useState(false);
  const [availStatus, setAvailStatus] = useState("available");
  const [payoutEmail, setPayoutEmail] = useState("");
  const [savingVehicle, setSavingVehicle] = useState(false);

  const [locVal, setLocVal] = useState<StructuredLocationValue>({
    pinCode: "",
    state: "",
    city: "",
    locality: "",
    address: "",
    lat: "",
    lng: "",
  });
  const [savingLocation, setSavingLocation] = useState(false);

  useEffect(() => {
    if (!user) return;
    setVehType(user.vehicle_type || "refrigerated_van");
    setVehCap(String(user.vehicle_capacity_kg || 450));
    setColdCert(Boolean(user.cold_chain_certified));
    setRefrigAvail(
      Boolean(user.refrigeration_available ?? user.cold_chain_certified)
    );
    setTempMon(Boolean(user.temperature_monitoring_available));
    setAvailStatus(user.availability_status || "available");
    setPayoutEmail(user.paypal_payout_email || user.email || "");
    setLocVal({
      pinCode: user.location?.pin_code || "",
      state: user.location?.state || "",
      city: user.location?.city || "",
      locality: user.location?.locality || "",
      address: user.location?.address || "",
      lat: user.location?.lat ? String(user.location.lat) : "",
      lng: user.location?.lng ? String(user.location.lng) : "",
    });
  }, [user]);

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingVehicle(true);
    try {
      await api.updateVehicleProfile({
        vehicle_type: vehType,
        vehicle_capacity_kg: Number(vehCap),
        refrigeration_available: refrigAvail,
        cold_chain_certified: coldCert,
        temperature_monitoring_available: tempMon,
        availability_status: availStatus,
        paypal_payout_email: payoutEmail.trim() || undefined,
      });
      await refreshUser();
      notify({
        tone: "success",
        title: "Vehicle details saved",
        message: "Updated vehicle capacity, cold-chain certification & status.",
      });
    } catch (err) {
      notify({
        tone: "error",
        title: "Save failed",
        message:
          err instanceof ApiError
            ? err.message
            : "Unable to save vehicle details.",
      });
    } finally {
      setSavingVehicle(false);
    }
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const latNum = Number(locVal.lat);
    const lngNum = Number(locVal.lng);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum) || Math.abs(latNum) < 0.0001) {
      notify({
        tone: "warning",
        title: "Coordinates required",
        message: "Enter your PIN code or click on the map to place your pin.",
      });
      return;
    }
    setSavingLocation(true);
    try {
      await api.updateLocation({
        lat: latNum,
        lng: lngNum,
        address: locVal.address.trim() || locVal.city.trim(),
        city: locVal.city.trim(),
        pin_code: locVal.pinCode.trim() || undefined,
        state: locVal.state.trim() || undefined,
        locality: locVal.locality.trim() || undefined,
      });
      await refreshUser();
      notify({
        tone: "success",
        title: "Base location updated",
        message: `Synced operating coordinates to ${locVal.city}.`,
      });
    } catch (err) {
      notify({
        tone: "error",
        title: "Location update failed",
        message:
          err instanceof ApiError ? err.message : "Could not update location.",
      });
    } finally {
      setSavingLocation(false);
    }
  };

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Courier Settings"
        title="Profile & Vehicle Details"
        description="Keep your vehicle capacity, cold-chain hardware, PayPal payout email, and operating base location current."
        icon={UserCog}
        imageSrc="/media/fresh-vegetables.jpg"
        imageAlt="Delivery partner vehicle and cold-chain setup"
        badgeText={user?.verified ? "Verified Partner" : "Awaiting Verification"}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5 border-[#DFDAC8] bg-white space-y-4">
          <div className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-[#245443]" />
            <h2 className="sc-section-title">Vehicle &amp; Cold-Chain Specs</h2>
          </div>

          <form onSubmit={handleSaveVehicle} className="space-y-3.5 text-xs">
            <div>
              <label className="block font-semibold text-[#172F28] mb-1">
                Vehicle Type
              </label>
              <select
                value={vehType}
                onChange={(e) => setVehType(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3 text-sm text-[#172F28]"
              >
                <option value="refrigerated_van">Refrigerated Van</option>
                <option value="insulated_box_truck">Insulated Box Truck</option>
                <option value="cargo_van">Standard Cargo Van</option>
                <option value="electric_cargo_bike">Electric Cargo Bike</option>
                <option value="sedan_courier">Courier Vehicle</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#172F28] mb-1">
                  Capacity (kg)
                </label>
                <input
                  type="number"
                  min={10}
                  max={15000}
                  required
                  value={vehCap}
                  onChange={(e) => setVehCap(e.target.value)}
                  className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#172F28] mb-1">
                  Availability
                </label>
                <select
                  value={availStatus}
                  onChange={(e) => setAvailStatus(e.target.value)}
                  className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3 text-sm"
                >
                  <option value="available">Available</option>
                  <option value="busy">On Route / Busy</option>
                  <option value="offline">Offline</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#172F28] mb-1">
                PayPal Payout Email
              </label>
              <input
                type="email"
                value={payoutEmail}
                onChange={(e) => setPayoutEmail(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3 text-sm"
              />
            </div>

            <div className="space-y-2 rounded-xl border border-[#DFDAC8] bg-[#FAF8F2] p-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={refrigAvail}
                  onChange={(e) => setRefrigAvail(e.target.checked)}
                  className="accent-[#245443]"
                />
                <span>Active Refrigeration Onboard</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={coldCert}
                  onChange={(e) => setColdCert(e.target.checked)}
                  className="accent-[#245443]"
                />
                <span>Cold-Chain Safety Certified</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tempMon}
                  onChange={(e) => setTempMon(e.target.checked)}
                  className="accent-[#245443]"
                />
                <span>Digital Temperature Logging Capable</span>
              </label>
            </div>

            <Button type="submit" className="w-full" disabled={savingVehicle}>
              <CheckCircle2 className="h-4 w-4" />
              {savingVehicle ? "Saving..." : "Save Vehicle Details"}
            </Button>
          </form>
        </Card>

        <Card className="lg:col-span-7 border-[#DFDAC8] bg-white space-y-4">
          <form onSubmit={handleSaveLocation} className="space-y-4">
            <PincodeLocationSelector
              value={locVal}
              onChange={setLocVal}
              required={false}
              title="Delivery Base Location (PIN & Map)"
              subtitle="Update your starting hub using Indian PIN code search and interactive map adjustment."
            />
            <div className="flex justify-end">
              <Button type="submit" disabled={savingLocation}>
                {savingLocation ? "Updating Location..." : "Save Base Location"}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </BusinessPageTransition>
  );
}

