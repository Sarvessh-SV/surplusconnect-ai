"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Eye,
  EyeOff,
  HandCoins,
  HeartHandshake,
  Leaf,
  MapPin,
  ShieldAlert,
  Truck,
  UserPlus,
} from "lucide-react";
import { ApiError } from "@/lib/api";
import { useAuth, ROLE_DASHBOARD_PATH } from "@/lib/auth-context";
import { ROLE_PORTAL_BY_SLUG, type RoleSlug } from "@/lib/roles";
import type { StorageType, UserRole } from "@/lib/types";
import { BusinessAmbientBackdrop } from "@/components/business/BusinessAmbientBackdrop";
import {
  PincodeLocationSelector,
  type StructuredLocationValue,
} from "@/components/maps/PincodeLocationSelector";
import { Button, Card } from "@/components/ui/primitives";

type RegistrableSlug = "business" | "organization" | "delivery" | "sponsor";

const REGISTRABLE_ROLES: Array<{
  slug: RegistrableSlug;
  apiRole: Exclude<UserRole, "admin">;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { slug: "business", apiRole: "business", label: "Business / Donor", icon: Building2 },
  {
    slug: "organization",
    apiRole: "organization",
    label: "Recipient Organization",
    icon: HeartHandshake,
  },
  {
    slug: "delivery",
    apiRole: "delivery_partner",
    label: "Delivery Partner",
    icon: Truck,
  },
  { slug: "sponsor", apiRole: "sponsor", label: "Sponsor", icon: HandCoins },
];

const STORAGE_OPTIONS: Array<{ value: StorageType; label: string }> = [
  { value: "ambient", label: "Ambient / Shelf-Stable" },
  { value: "dry_bulk", label: "Dry Bulk Warehouse" },
  { value: "refrigerated", label: "Refrigerated (0°C to 4°C)" },
  { value: "frozen", label: "Frozen (-18°C)" },
];

function RegisterContent() {
  const { register } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryRole = (searchParams.get("role") || "business") as
    | RoleSlug
    | "delivery_partner";

  const isAdminAttempt = queryRole === "admin";
  const normalizeSlug = (val: string): RegistrableSlug => {
    if (
      val === "organization" ||
      val === "delivery" ||
      val === "sponsor" ||
      val === "business"
    ) {
      return val;
    }
    if (val === "delivery_partner") return "delivery";
    return "business";
  };

  const [selectedSlug, setSelectedSlug] = useState<RegistrableSlug>(
    normalizeSlug(queryRole)
  );

  useEffect(() => {
    if (!isAdminAttempt) {
      setSelectedSlug(normalizeSlug(queryRole));
    }
  }, [queryRole, isAdminAttempt]);

  const activeMeta =
    REGISTRABLE_ROLES.find((r) => r.slug === selectedSlug) || REGISTRABLE_ROLES[0];
  const activePortal = ROLE_PORTAL_BY_SLUG[selectedSlug];

  // Shared identity fields
  const [orgName, setOrgName] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Structured PIN + Map Location
  const [sponsorHasLocation, setSponsorHasLocation] = useState(false);
  const [locationVal, setLocationVal] = useState<StructuredLocationValue>({
    pinCode: "",
    state: "",
    city: "",
    locality: "",
    address: "",
    lat: "",
    lng: "",
  });

  // Role-specific fields
  const [businessCategory, setBusinessCategory] = useState("restaurant");
  const [organizationType, setOrganizationType] = useState("food_bank");
  const [beneficiaryCapacityKg, setBeneficiaryCapacityKg] = useState("150");
  const [serviceArea, setServiceArea] = useState("");
  const [vehicleType, setVehicleType] = useState("refrigerated_van");
  const [vehicleCapacityKg, setVehicleCapacityKg] = useState("450");
  const [coldChainCertified, setColdChainCertified] = useState(false);
  const [payoutEmail, setPayoutEmail] = useState("");
  const [storageCaps, setStorageCaps] = useState<StorageType[]>([
    "ambient",
    "refrigerated",
  ]);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const toggleStorage = (st: StorageType) => {
    setStorageCaps((prev) =>
      prev.includes(st) ? prev.filter((s) => s !== st) : [...prev, st]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const needsPhysicalLocation =
        selectedSlug !== "sponsor" || sponsorHasLocation;

      const parsedLat = Number(locationVal.lat);
      const parsedLng = Number(locationVal.lng);
      const hasExplicitCoords =
        locationVal.lat.trim() !== "" &&
        locationVal.lng.trim() !== "" &&
        Number.isFinite(parsedLat) &&
        Number.isFinite(parsedLng) &&
        !(Math.abs(parsedLat) < 0.0001 && Math.abs(parsedLng) < 0.0001);

      if (needsPhysicalLocation) {
        if (!/^\d{6}$/.test(locationVal.pinCode.trim())) {
          setErrorMsg("Please enter a valid 6-digit Indian PIN code.");
          setSubmitting(false);
          return;
        }
        if (
          !locationVal.state.trim() ||
          !locationVal.city.trim() ||
          !locationVal.locality.trim() ||
          locationVal.address.trim().length < 3
        ) {
          setErrorMsg(
            "Please complete State, City / District, Area / Locality, and Street Address."
          );
          setSubmitting(false);
          return;
        }
        if (!hasExplicitCoords) {
          setErrorMsg(
            "Please look up your PIN code or click on the interactive map to confirm your coordinates."
          );
          setSubmitting(false);
          return;
        }
      }

      const combinedAddress = [
        locationVal.address.trim(),
        locationVal.locality.trim() &&
        !locationVal.address
          .toLowerCase()
          .includes(locationVal.locality.trim().toLowerCase())
          ? locationVal.locality.trim()
          : "",
      ]
        .filter(Boolean)
        .join(", ");

      const payload: Record<string, unknown> = {
        role: activeMeta.apiRole,
        organization_name: orgName.trim(),
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
        password,
        location: {
          lat: hasExplicitCoords ? parsedLat : 0,
          lng: hasExplicitCoords ? parsedLng : 0,
          address:
            combinedAddress ||
            (locationVal.city.trim()
              ? `${locationVal.city.trim()} Sponsor Office`
              : "Sponsor Partner Account"),
          city: locationVal.city.trim() || "India / Remote",
          pin_code: locationVal.pinCode.trim() || null,
          state: locationVal.state.trim() || null,
          locality: locationVal.locality.trim() || null,
        },
      };

      if (selectedSlug === "business") {
        payload.business_type = businessCategory;
        payload.storage_capabilities =
          storageCaps.length > 0 ? storageCaps : ["ambient"];
      } else if (selectedSlug === "organization") {
        payload.organization_type = organizationType;
        payload.daily_capacity_kg = Number(beneficiaryCapacityKg) || 120;
        payload.storage_capabilities =
          storageCaps.length > 0 ? storageCaps : ["ambient"];
      } else if (selectedSlug === "delivery") {
        payload.service_area =
          serviceArea.trim() ||
          [locationVal.locality.trim(), locationVal.city.trim()]
            .filter(Boolean)
            .join(", ");
        payload.vehicle_type = vehicleType;
        payload.vehicle_capacity_kg = Number(vehicleCapacityKg) || 350;
        payload.cold_chain_certified = coldChainCertified;
        payload.storage_capabilities =
          storageCaps.length > 0 ? storageCaps : ["ambient"];
        if (payoutEmail.trim()) {
          payload.paypal_payout_email = payoutEmail.trim();
        }
      } else if (selectedSlug === "sponsor") {
        payload.storage_capabilities = ["ambient"];
      }

      const user = await register(payload);
      router.push(ROLE_DASHBOARD_PATH[user.role]);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Registration could not be completed. Please review your details."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (isAdminAttempt) {
    return (
      <div className="relative min-h-screen flex flex-col bg-[#F5F3EA] text-[#172F28]">
        <BusinessAmbientBackdrop />
        <header className="relative z-10 border-b border-[#DFDAC8] bg-[#172F28] text-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#245443] ring-1 ring-[#B6DC76]/45">
                <Leaf className="h-5 w-5 text-[#B6DC76]" />
              </span>
              <span className="text-base font-bold text-white">
                SurplusConnect AI
              </span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B6DC76] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Home</span>
            </Link>
          </div>
        </header>

        <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 items-center px-4 py-12">
          <Card className="w-full border-[#DFDAC8] bg-white text-center p-8 space-y-4">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-800">
              <ShieldAlert className="h-6 w-6" />
            </span>
            <h1 className="text-xl font-bold text-[#172F28]">
              Administrator Self-Registration Disabled
            </h1>
            <p className="text-sm text-[#52635B] leading-relaxed">
              Administrator accounts have governance privileges and cannot be
              created via public registration.
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <Link href="/login/admin">
                <Button size="sm">Administrator Sign In</Button>
              </Link>
              <Link href="/">
                <Button variant="outline" size="sm">
                  Home
                </Button>
              </Link>
            </div>
          </Card>
        </main>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col bg-[#F5F3EA] text-[#172F28]">
      <BusinessAmbientBackdrop />

      {/* Consistent Deep Evergreen Top Navigation */}
      <header className="relative z-10 border-b border-[#245443]/40 bg-[#172F28] text-white shadow-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#245443] ring-1 ring-[#B6DC76]/45">
              <Leaf className="h-5 w-5 text-[#B6DC76]" />
            </span>
            <div>
              <span className="block text-sm font-bold tracking-tight text-white">
                SurplusConnect AI
              </span>
              <span className="block text-[10px] font-medium uppercase tracking-widest text-[#B6DC76]/85">
                Network Registration
              </span>
            </div>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-[#F5F3EA]/80 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Home</span>
            </Link>
            <Link href={activePortal.loginPath}>
              <Button
                size="sm"
                className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]"
              >
                Sign In
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
        <Card className="overflow-hidden border-[#DFDAC8] bg-white p-0 shadow-md">
          {/* Evergreen Header Banner inside Card */}
          <div className="relative overflow-hidden border-b border-[#245443]/25 bg-gradient-to-br from-[#172F28] via-[#1C3B31] to-[#245443] px-6 py-6 sm:px-8 text-white">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B6DC76]/20 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#B6DC76]">
                  Account Onboarding
                </span>
                <h1 className="text-2xl font-bold tracking-tight text-white">
                  Create Your {activeMeta.label} Account
                </h1>
                <p className="text-xs sm:text-sm text-[#F5F3EA]/80 max-w-2xl">
                  Join India&apos;s intelligent surplus food redistribution network with verified PIN-code location setup.
                </p>
              </div>
              <span className="hidden sm:flex h-12 w-12 items-center justify-center rounded-2xl bg-[#B6DC76]/15 text-[#B6DC76] ring-1 ring-[#B6DC76]/35">
                <activeMeta.icon className="h-6 w-6" />
              </span>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <fieldset className="space-y-2.5">
              <legend className="text-xs font-bold text-[#172F28] uppercase tracking-wider">
                Account Role
              </legend>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {REGISTRABLE_ROLES.map((r) => {
                  const Icon = r.icon;
                  const active = selectedSlug === r.slug;
                  return (
                    <button
                      key={r.slug}
                      type="button"
                      onClick={() => setSelectedSlug(r.slug)}
                      className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-all cursor-pointer ${
                        active
                          ? "border-[#172F28] bg-[#172F28] text-white shadow-sm ring-1 ring-[#B6DC76]/40"
                          : "border-[#DFDAC8] bg-[#FAF8F2] text-[#172F28] hover:border-[#49A078] hover:bg-white"
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? "text-[#B6DC76]" : "text-[#49A078]"
                        }`}
                      />
                      <span>{r.label}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {errorMsg ? (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
              >
                {errorMsg}
              </div>
            ) : null}

            <form onSubmit={handleSubmit} method="POST" className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-org"
                    className="block text-xs font-bold text-[#172F28] mb-1.5"
                  >
                    {selectedSlug === "business"
                      ? "Business Name"
                      : selectedSlug === "organization"
                      ? "Organization Name"
                      : selectedSlug === "delivery"
                      ? "Individual or Courier Name"
                      : "Sponsor / Organization Name"}
                  </label>
                  <input
                    id="reg-org"
                    name="organization_name"
                    type="text"
                    required
                    minLength={2}
                    autoComplete="organization"
                    placeholder={
                      selectedSlug === "business"
                        ? "e.g., GreenHarvest Bakery"
                        : selectedSlug === "organization"
                        ? "e.g., Hope Community Kitchen"
                        : selectedSlug === "delivery"
                        ? "e.g., SwiftCold Logistics"
                        : "e.g., Priya Foundation or Name"
                    }
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3.5 text-sm text-[#172F28]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-name"
                    className="block text-xs font-bold text-[#172F28] mb-1.5"
                  >
                    {selectedSlug === "sponsor"
                      ? "Primary Contact Name"
                      : "Contact Person"}
                  </label>
                  <input
                    id="reg-name"
                    name="full_name"
                    type="text"
                    required
                    minLength={2}
                    autoComplete="name"
                    placeholder="Full contact name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3.5 text-sm text-[#172F28]"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-email"
                    className="block text-xs font-bold text-[#172F28] mb-1.5"
                  >
                    {selectedSlug === "business" ? "Business Email" : "Email Address"}
                  </label>
                  <input
                    id="reg-email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="name@organization.org"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3.5 text-sm text-[#172F28]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-phone"
                    className="block text-xs font-bold text-[#172F28] mb-1.5"
                  >
                    Phone Number
                  </label>
                  <input
                    id="reg-phone"
                    name="phone"
                    type="tel"
                    required={selectedSlug !== "sponsor"}
                    autoComplete="tel"
                    placeholder="+91 98400 00000"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3.5 text-sm text-[#172F28]"
                  />
                </div>
              </div>

              {selectedSlug === "business" ? (
                <div>
                  <label
                    htmlFor="reg-biz-cat"
                    className="block text-xs font-bold text-[#172F28] mb-1.5"
                  >
                    Business Category
                  </label>
                  <select
                    id="reg-biz-cat"
                    name="business_type"
                    value={businessCategory}
                    onChange={(e) => setBusinessCategory(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3.5 text-sm text-[#172F28]"
                  >
                    <option value="restaurant">Restaurant</option>
                    <option value="bakery">Bakery &amp; Cafe</option>
                    <option value="supermarket">Supermarket</option>
                    <option value="grocery_store">Grocery Store</option>
                    <option value="retailer">Retailer</option>
                    <option value="caterer">Commercial Kitchen / Caterer</option>
                    <option value="wholesale_distributor">Wholesale Distributor</option>
                  </select>
                </div>
              ) : null}

              {selectedSlug === "organization" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="reg-org-type"
                      className="block text-xs font-bold text-[#172F28] mb-1.5"
                    >
                      Organization Type
                    </label>
                    <select
                      id="reg-org-type"
                      name="organization_type"
                      value={organizationType}
                      onChange={(e) => setOrganizationType(e.target.value)}
                      className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3.5 text-sm text-[#172F28]"
                    >
                      <option value="orphanage">Orphanage</option>
                      <option value="old_age_home">Old-Age Home</option>
                      <option value="ngo">NGO / Nonprofit Relief</option>
                      <option value="homeless_shelter">Homeless Shelter</option>
                      <option value="food_bank">Food Bank</option>
                      <option value="community_kitchen">Community Kitchen</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-cap"
                      className="block text-xs font-bold text-[#172F28] mb-1.5"
                    >
                      Daily Capacity (kg / day)
                    </label>
                    <input
                      id="reg-cap"
                      name="daily_capacity_kg"
                      type="number"
                      min={5}
                      max={20000}
                      required
                      value={beneficiaryCapacityKg}
                      onChange={(e) => setBeneficiaryCapacityKg(e.target.value)}
                      className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3.5 text-sm text-[#172F28]"
                    />
                  </div>
                </div>
              ) : null}

              {selectedSlug === "delivery" ? (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="reg-service-area"
                        className="block text-xs font-bold text-[#172F28] mb-1.5"
                      >
                        Service Area
                      </label>
                      <input
                        id="reg-service-area"
                        name="service_area"
                        type="text"
                        required
                        placeholder="e.g., Central & South Chennai"
                        value={serviceArea}
                        onChange={(e) => setServiceArea(e.target.value)}
                        className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3.5 text-sm text-[#172F28]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="reg-payout-email"
                        className="block text-xs font-bold text-[#172F28] mb-1.5"
                      >
                        PayPal Payout Email (Optional)
                      </label>
                      <input
                        id="reg-payout-email"
                        name="paypal_payout_email"
                        type="email"
                        placeholder="Defaults to account email"
                        value={payoutEmail}
                        onChange={(e) => setPayoutEmail(e.target.value)}
                        className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3.5 text-sm text-[#172F28]"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="reg-veh-type"
                        className="block text-xs font-bold text-[#172F28] mb-1.5"
                      >
                        Vehicle Type
                      </label>
                      <select
                        id="reg-veh-type"
                        name="vehicle_type"
                        value={vehicleType}
                        onChange={(e) => setVehicleType(e.target.value)}
                        className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3.5 text-sm text-[#172F28]"
                      >
                        <option value="refrigerated_van">Refrigerated Van</option>
                        <option value="insulated_box_truck">Insulated Box Truck</option>
                        <option value="cargo_van">Standard Cargo Van</option>
                        <option value="electric_cargo_bike">Electric Cargo Bike</option>
                        <option value="sedan_courier">Courier Vehicle</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="reg-veh-cap"
                        className="block text-xs font-bold text-[#172F28] mb-1.5"
                      >
                        Vehicle Capacity (kg)
                      </label>
                      <input
                        id="reg-veh-cap"
                        name="vehicle_capacity_kg"
                        type="number"
                        min={10}
                        max={10000}
                        required
                        value={vehicleCapacityKg}
                        onChange={(e) => setVehicleCapacityKg(e.target.value)}
                        className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3.5 text-sm text-[#172F28]"
                      />
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Location Section: Mandatory PIN+Map for Business/Org/Delivery, Optional toggle for Sponsor */}
              {selectedSlug === "sponsor" ? (
                <div className="space-y-3">
                  <label className="inline-flex items-center gap-2.5 rounded-xl border border-[#DFDAC8] bg-[#FAF8F2] px-4 py-3 text-xs font-semibold text-[#172F28] cursor-pointer w-full">
                    <input
                      type="checkbox"
                      checked={sponsorHasLocation}
                      onChange={(e) => setSponsorHasLocation(e.target.checked)}
                      className="accent-[#245443]"
                    />
                    <MapPin className="h-4 w-4 text-[#49A078] shrink-0" />
                    <span>
                      Include a physical office / operating location (optional for Sponsors)
                    </span>
                  </label>
                  {sponsorHasLocation ? (
                    <PincodeLocationSelector
                      value={locationVal}
                      onChange={setLocationVal}
                      required={false}
                      title="Sponsor Office Location (Optional)"
                      subtitle="Search your Indian PIN code and optionally pin your office on the map."
                    />
                  ) : null}
                </div>
              ) : (
                <PincodeLocationSelector
                  value={locationVal}
                  onChange={setLocationVal}
                  required={true}
                  title={
                    selectedSlug === "business"
                      ? "Business Pickup Location"
                      : selectedSlug === "organization"
                      ? "Organization Receiving Location"
                      : "Delivery Base Location"
                  }
                  subtitle="Enter your 6-digit Indian PIN code to fill state, city, and localities, then confirm your exact pin on the map."
                />
              )}

              {selectedSlug !== "sponsor" ? (
                <fieldset className="space-y-2.5">
                  <legend className="text-xs font-bold text-[#172F28]">
                    {selectedSlug === "organization"
                      ? "Available Storage Facilities"
                      : "Storage Capabilities"}
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {STORAGE_OPTIONS.map((opt) => {
                      const checked = storageCaps.includes(opt.value);
                      return (
                        <label
                          key={opt.value}
                          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                            checked
                              ? "border-[#245443] bg-[#EAF4D9] text-[#172F28]"
                              : "border-[#DFDAC8] bg-white text-[#52635B] hover:bg-[#FAF8F2]"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleStorage(opt.value)}
                            className="accent-[#245443]"
                          />
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                  {selectedSlug === "delivery" ? (
                    <label className="inline-flex items-center gap-2 pt-1 text-xs font-semibold text-[#172F28] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={coldChainCertified}
                        onChange={(e) => setColdChainCertified(e.target.checked)}
                        className="accent-[#245443]"
                      />
                      <span>
                        Vehicle is temperature-monitored / cold-chain certified
                      </span>
                    </label>
                  ) : null}
                </fieldset>
              ) : null}

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-bold text-[#172F28] mb-1.5"
                >
                  Password (minimum 8 characters)
                </label>
                <div className="relative">
                  <input
                    id="reg-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Create a strong password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white py-2.5 pl-3.5 pr-11 text-sm text-[#172F28]"
                  />
                  <button
                    type="button"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-[#52635B] hover:text-[#172F28] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                className="w-full bg-[#172F28] text-white hover:bg-[#245443]"
                size="lg"
                disabled={submitting}
              >
                <UserPlus className="h-4 w-4 text-[#B6DC76]" />
                {submitting
                  ? "Creating account..."
                  : `Create ${activeMeta.label} Account`}
              </Button>
            </form>

            <div className="border-t border-[#E3DFD0] pt-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <Link
                href={activePortal.loginPath}
                className="inline-flex min-h-9 items-center font-semibold text-[#245443] hover:text-[#172F28]"
              >
                Already registered as {activeMeta.label}? Sign In
              </Link>
              <Link
                href="/"
                className="inline-flex min-h-9 items-center font-semibold text-[#52635B] hover:text-[#172F28]"
              >
                Back to Home
              </Link>
            </div>
          </div>
        </Card>
      </main>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F5F3EA] text-sm font-medium text-[#172F28]">
          Loading registration form...
        </div>
      }
    >
      <RegisterContent />
    </Suspense>
  );
}
