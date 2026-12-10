"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MapPin, PackagePlus, ShieldAlert, Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  StatusIndicator,
} from "@/components/ui/primitives";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useDeliveryWorkspace } from "@/components/delivery/DeliveryWorkspaceContext";

export default function DeliveryAvailablePickupsPage() {
  const {
    deliveries,
    partnerVerified,
    loading,
    refreshing,
    errorMsg,
    busyId,
    refresh,
    claimDispatch,
  } = useDeliveryWorkspace();

  const [priorityReasons, setPriorityReasons] = useState<
    Record<string, { score: number; reason: string; compatible: boolean }>
  >({});

  useEffect(() => {
    api
      .getDeliveryJobQueue()
      .then((res) => {
        const map: Record<
          string,
          { score: number; reason: string; compatible: boolean }
        > = {};
        for (const item of (res.items as Array<Record<string, unknown>>) || []) {
          const id = String(item.delivery_id || item.id || "");
          if (!id) continue;
          map[id] = {
            score: Number(item.priority_score ?? 0),
            reason: String(
              item.priority_reason ||
                (Array.isArray(item.reasons) ? item.reasons.join(" • ") : "") ||
                "Prioritized by expiry urgency and route proximity."
            ),
            compatible: item.vehicle_compatible !== false,
          };
        }
        setPriorityReasons(map);
      })
      .catch(() => {});
  }, [deliveries]);

  const availablePickups = useMemo(
    () =>
      deliveries.filter(
        (d) => !d.partner_id && d.status === "ready_for_dispatch"
      ),
    [deliveries]
  );

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Open Dispatch Queue"
        title="Available Pickups"
        description="Claim verified surplus pickups compatible with your vehicle capacity and cold-chain configuration."
        icon={PackagePlus}
        imageSrc="/media/couriers-loading.jpg"
        imageAlt="Open food rescue pickup queue"
        badgeText={`${availablePickups.length} unclaimed pickup${
          availablePickups.length === 1 ? "" : "s"
        }`}
        actions={
          <Link href="/dashboard/delivery/active">
            <Button className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]">
              My Claimed Deliveries
            </Button>
          </Link>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {!partnerVerified ? (
        <Card className="border-amber-300 bg-amber-50 flex items-start gap-3 text-xs text-amber-900">
          <ShieldAlert className="h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <strong>Verification Required:</strong> Open dispatches become visible and claimable once an administrator verifies your delivery partner account.
          </div>
        </Card>
      ) : null}

      {loading && deliveries.length === 0 ? (
        <DashboardSkeleton />
      ) : availablePickups.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={PackagePlus}
            title="No Unclaimed Pickups Right Now"
            description="When donors and organizations finalize funded surplus allocations, claimable pickup jobs will appear here automatically."
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {availablePickups.map((deliv) => {
            const prio = priorityReasons[deliv.id];
            return (
              <Card
                key={deliv.id}
                className="flex flex-col justify-between gap-4 border-[#DFDAC8] bg-white hover:border-[#49A078] transition-all"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-[#172F28] truncate">
                        {deliv.inventory_title}
                      </h2>
                      <p className="text-xs text-[#52635B] mt-0.5">
                        {deliv.business_name} →{" "}
                        <strong>{deliv.organization_name}</strong>
                      </p>
                    </div>
                    <StatusIndicator label="Ready to Claim" tone="warning" />
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#FAF8F2] p-3 text-xs border border-[#E3DFD0]">
                    <div>
                      <span className="text-[#52635B] block">Weight</span>
                      <strong className="text-[#172F28]">
                        {deliv.allocated_kg} kg
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#52635B] block">Storage</span>
                      <strong className="text-[#172F28] capitalize">
                        {deliv.storage_requirement.replace("_", " ")}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#52635B] block">Fee Est.</span>
                      <strong className="text-[#245443]">
                        ${deliv.estimated_cost_usd.toFixed(2)}
                      </strong>
                    </div>
                  </div>

                  {prio ? (
                    <div className="flex items-start gap-2 rounded-xl bg-[#EAF4D9]/55 px-3 py-2 text-xs text-[#245443]">
                      <Sparkles className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{prio.reason}</span>
                    </div>
                  ) : null}

                  <div className="flex items-center gap-1.5 text-[11px] text-[#52635B]">
                    <MapPin className="h-3.5 w-3.5 text-[#49A078]" />
                    <span className="truncate">
                      Pickup: {deliv.pickup_location?.address || deliv.pickup_location?.city}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[#E3DFD0] pt-3">
                  <span className="text-[11px] text-[#52635B]">
                    {deliv.route?.distance_km
                      ? `${deliv.route.distance_km.toFixed(1)} km route`
                      : "Standard local route"}
                  </span>
                  <Button
                    size="sm"
                    disabled={busyId === deliv.id || prio?.compatible === false}
                    onClick={() => void claimDispatch(deliv)}
                  >
                    {busyId === deliv.id
                      ? "Claiming..."
                      : prio?.compatible === false
                      ? "Vehicle Incompatible"
                      : "Claim Pickup"}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </BusinessPageTransition>
  );
}

