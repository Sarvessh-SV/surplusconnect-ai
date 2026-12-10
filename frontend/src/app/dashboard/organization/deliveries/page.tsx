"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardCheck,
  Navigation,
  Truck,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { DeliveryRecord } from "@/lib/types";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
} from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { useToast } from "@/components/ui/ToastProvider";
import {
  LogisticsMap,
  type MapMarkerNode,
  type MapRouteSegment,
} from "@/components/maps/LogisticsMap";
import { BusinessDeliveryTracker } from "@/components/business/BusinessDeliveryTracker";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useOrganizationWorkspace } from "@/components/organization/OrganizationWorkspaceContext";

export default function OrganizationDeliveryTrackingPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const {
    deliveries,
    loading,
    refreshing,
    errorMsg,
    refresh,
    openPassport,
  } = useOrganizationWorkspace();

  const [receiptTarget, setReceiptTarget] = useState<DeliveryRecord | null>(
    null
  );
  const [recKg, setRecKg] = useState("");
  const [recCond, setRecCond] = useState<
    "intact" | "partial_damage" | "temperature_concern" | "short_quantity"
  >("intact");
  const [recSignatory, setRecSignatory] = useState("");
  const [recNotes, setRecNotes] = useState("");
  const [recBusy, setRecBusy] = useState(false);

  const unconfirmedDeliveries = useMemo(
    () =>
      deliveries.filter(
        (d) =>
          ["collected", "in_transit", "delivered"].includes(d.status) &&
          !(d as unknown as Record<string, unknown>)
            .recipient_receipt_confirmed
      ),
    [deliveries]
  );

  const mapMarkers: MapMarkerNode[] = useMemo(() => {
    const list: MapMarkerNode[] = [];
    if (user?.location) {
      list.push({
        id: user.id,
        label: user.organization_name,
        sublabel: "Receiving Facility",
        kind: "organization",
        matchStatus: "matched",
        location: user.location,
      });
    }
    const seen = new Set<string>();
    for (const d of deliveries) {
      if (seen.has(d.business_name)) continue;
      seen.add(d.business_name);
      list.push({
        id: `donor-${d.business_name}`,
        label: d.business_name,
        sublabel: `${d.allocated_kg} kg • ${d.status.replace(/_/g, " ")}`,
        quantityLabel: `${d.allocated_kg} kg`,
        distanceKm: d.route?.distance_km ?? null,
        matchStatus: d.status === "delivered" ? "matched" : "pending",
        kind: "donor",
        location: d.pickup_location,
      });
    }
    return list;
  }, [deliveries, user]);

  const mapRoutes: MapRouteSegment[] = useMemo(
    () =>
      deliveries.map((d) => ({
        id: d.id,
        label: `${d.business_name} → ${d.organization_name}`,
        donorId: `donor-${d.business_name}`,
        recipientId: user?.id || d.organization_id,
        routeType: d.status === "delivered" ? "confirmed" : "suggested",
        distanceKm: d.route?.distance_km ?? null,
        durationMinutes: d.route?.duration_minutes ?? null,
        encodedPolyline: d.route?.encoded_polyline,
        points:
          d.route?.polyline_points && d.route.polyline_points.length >= 2
            ? d.route.polyline_points
            : [
                { lat: d.pickup_location.lat, lng: d.pickup_location.lng },
                { lat: d.dropoff_location.lat, lng: d.dropoff_location.lng },
              ],
      })),
    [deliveries, user?.id]
  );

  const handleConfirmReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptTarget) return;
    setRecBusy(true);
    try {
      await api.recipientConfirmDelivery(receiptTarget.id, {
        received_kg: Number(recKg),
        condition: recCond,
        signatory_name: recSignatory.trim(),
        notes: recNotes.trim() || undefined,
      });
      notify({
        tone: recCond === "intact" ? "success" : "warning",
        title: "Receipt confirmed",
        message: `Logged receipt of ${recKg} kg for ${receiptTarget.inventory_title}.`,
      });
      setReceiptTarget(null);
      await refresh({ silent: true });
    } catch (err) {
      notify({
        tone: "error",
        title: "Confirmation failed",
        message:
          err instanceof ApiError ? err.message : "Unable to confirm receipt.",
      });
    } finally {
      setRecBusy(false);
    }
  };

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Incoming Logistics"
        title="Delivery Tracking"
        description="Monitor live route maps, courier details, cold-chain temperature readings, and confirm handover receipt upon arrival."
        icon={Truck}
        imageSrc="/media/couriers-loading.jpg"
        imageAlt="Live food delivery vehicle and dispatch tracking"
        badgeText={`${deliveries.length} tracked deliver${
          deliveries.length === 1 ? "y" : "ies"
        }`}
        actions={
          <Link href="/dashboard/organization/schedule">
            <Button className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]">
              Collection Schedule
            </Button>
          </Link>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {unconfirmedDeliveries.length > 0 ? (
        <Card className="border-[#49A078]/60 bg-[#EAF4D9]/45 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#172F28]">
            <ClipboardCheck className="h-4 w-4 text-[#245443]" />
            <span>
              Deliveries Ready for Handover Confirmation (
              {unconfirmedDeliveries.length})
            </span>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {unconfirmedDeliveries.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#DFDAC8] bg-white px-4 py-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#172F28] truncate">
                    {d.inventory_title} ({d.allocated_kg} kg)
                  </div>
                  <div className="text-[#52635B] truncate">
                    From {d.business_name} • Status:{" "}
                    {d.status.replace(/_/g, " ")}
                  </div>
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    setReceiptTarget(d);
                    setRecKg(String(d.allocated_kg));
                    setRecCond("intact");
                    setRecSignatory(user?.full_name || "");
                    setRecNotes("");
                  }}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Confirm Receipt
                </Button>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {loading && deliveries.length === 0 ? (
        <DashboardSkeleton />
      ) : deliveries.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={Navigation}
            title="No Active Deliveries Yet"
            description="When your organization accepts a surplus allocation or has an approved request dispatched, live route tracking will appear here."
            action={
              <Link href="/dashboard/organization/requests">
                <Button size="sm">View Incoming Requests</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="space-y-6">
          <LogisticsMap
            center={
              user?.location
                ? { lat: user.location.lat, lng: user.location.lng }
                : undefined
            }
            markers={mapMarkers}
            routes={mapRoutes}
            onLocationUpdated={() => refresh({ silent: true })}
          />

          <BusinessDeliveryTracker
            deliveries={deliveries}
            onOpenPassport={(lotId) => openPassport(lotId)}
          />
        </div>
      )}

      <ModalDialog
        open={Boolean(receiptTarget)}
        onClose={() => setReceiptTarget(null)}
        title="Confirm Food Handover Receipt"
        subtitle={
          receiptTarget
            ? `${receiptTarget.inventory_title} (${receiptTarget.allocated_kg} kg)`
            : undefined
        }
      >
        <form onSubmit={handleConfirmReceipt} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-forest mb-1">
                Received Weight (kg)
              </label>
              <input
                type="number"
                step="0.5"
                min={0.1}
                required
                value={recKg}
                onChange={(e) => setRecKg(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-forest mb-1">
                Condition on Arrival
              </label>
              <select
                value={recCond}
                onChange={(e) => setRecCond(e.target.value as typeof recCond)}
                className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
              >
                <option value="intact">Intact &amp; Safe</option>
                <option value="partial_damage">Partial Damage</option>
                <option value="temperature_concern">Temperature Concern</option>
                <option value="short_quantity">Short Quantity</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-forest mb-1">
              Signatory Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={recSignatory}
              onChange={(e) => setRecSignatory(e.target.value)}
              className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-forest mb-1">
              Handover Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={recNotes}
              onChange={(e) => setRecNotes(e.target.value)}
              className="w-full rounded-xl border border-border-subtle bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReceiptTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={recBusy}>
              {recBusy ? "Confirming..." : "Confirm Handover"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </BusinessPageTransition>
  );
}

