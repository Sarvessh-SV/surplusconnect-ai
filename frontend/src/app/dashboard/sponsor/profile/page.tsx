"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, UserCog } from "lucide-react";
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

export default function SponsorProfilePage() {
  const { user, refreshUser } = useAuth();
  const { notify } = useToast();

  const [locVal, setLocVal] = useState<StructuredLocationValue>({
    pinCode: "",
    state: "",
    city: "",
    locality: "",
    address: "",
    lat: "",
    lng: "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setLocVal({
      pinCode: user.location?.pin_code || "",
      state: user.location?.state || "",
      city: user.location?.city || "",
      locality: user.location?.locality || "",
      address: user.location?.address || "",
      lat:
        user.location?.lat && Math.abs(user.location.lat) > 0.0001
          ? String(user.location.lat)
          : "",
      lng:
        user.location?.lng && Math.abs(user.location.lng) > 0.0001
          ? String(user.location.lng)
          : "",
    });
  }, [user]);

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const latNum = Number(locVal.lat);
    const lngNum = Number(locVal.lng);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum) || Math.abs(latNum) < 0.0001) {
      notify({
        tone: "warning",
        title: "Pin required",
        message: "Use PIN lookup or click on the map to select office coordinates.",
      });
      return;
    }
    setSaving(true);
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
        title: "Sponsor location updated",
        message: `Updated regional office address to ${locVal.city}.`,
      });
    } catch (err) {
      notify({
        tone: "error",
        title: "Could not update location",
        message:
          err instanceof ApiError ? err.message : "Unable to update location.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Account Settings"
        title="Sponsor Profile"
        description="Review your sponsor account details, PayPal Sandbox verification, and optional corporate office location."
        icon={UserCog}
        imageSrc="/media/community-meals.jpg"
        imageAlt="Sponsor profile and corporate impact identity"
        badgeText="Impact Sponsor"
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5 border-[#DFDAC8] bg-white space-y-4">
          <h2 className="sc-section-title">Account Summary</h2>
          {user ? (
            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-[#DFDAC8] bg-[#FAF8F2] p-3.5 space-y-2">
                <div>
                  <span className="text-[#52635B] block">Sponsor Organization</span>
                  <strong className="text-sm text-[#172F28]">
                    {user.organization_name}
                  </strong>
                </div>
                <div>
                  <span className="text-[#52635B] block">Primary Contact</span>
                  <strong className="text-[#172F28]">{user.full_name}</strong>
                </div>
                <div>
                  <span className="text-[#52635B] block">Email</span>
                  <strong className="text-[#172F28] break-all">{user.email}</strong>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-[#CFE0D5] bg-[#EAF4D9]/60 px-3.5 py-2.5 font-semibold text-[#245443]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>PayPal Sandbox Contributions Enabled</span>
              </div>
            </div>
          ) : null}
        </Card>

        <Card className="lg:col-span-7 border-[#DFDAC8] bg-white">
          <form onSubmit={handleSaveLocation} className="space-y-4">
            <PincodeLocationSelector
              value={locVal}
              onChange={setLocVal}
              required={false}
              title="Operating Office Location (Optional)"
              subtitle="Optionally link your Indian PIN code and corporate office location for regional sponsorship matching."
            />
            <div className="flex justify-end">
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save Office Location"}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </BusinessPageTransition>
  );
}

