"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { PackageCheck, Truck } from "lucide-react";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  StatusIndicator,
} from "@/components/ui/primitives";
import { DeliveryIntelligenceWorkspace } from "@/components/intelligence/DeliveryIntelligenceWorkspace";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useDeliveryWorkspace } from "@/components/delivery/DeliveryWorkspaceContext";

export default function DeliveryMyDeliveriesPage() {
  const {
    deliveries,
    loading,
    refreshing,
    errorMsg,
    busyId,
    refresh,
    unassignDispatch,
    updateStep,
    openConfirmDelivery,
  } = useDeliveryWorkspace();

  const [tab, setTab] = useState<"active" | "custody">("active");

  const activeDeliveries = useMemo(
    () =>
      deliveries.filter(
        (d) =>
          Boolean(d.partner_id) &&
          !["delivered", "cancelled"].includes(d.status)
      ),
    [deliveries]
  );

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="In Progress"
        title="My Deliveries"
        description="Advance pickup status from collection to transit, record chain-of-custody OTPs and temperatures, and confirm final drop-off."
        icon={Truck}
        imageSrc="/media/couriers-loading.jpg"
        imageAlt="Active delivery custody and handover progression"
        badgeText={`${activeDeliveries.length} active route${
          activeDeliveries.length === 1 ? "" : "s"
        }`}
        actions={
          <Link href="/dashboard/delivery/routes">
            <Button className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]">
              Open Route Map
            </Button>
          </Link>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      <div className="flex flex-wrap gap-2 rounded-2xl border border-[#DFDAC8] bg-[#FAF8F2] p-1.5 w-fit">
        {(
          [
            { id: "active", label: `Active Dispatches (${activeDeliveries.length})` },
            { id: "custody", label: "Custody, Temp & Recovery Tools" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-9 rounded-xl px-4 text-xs font-semibold cursor-pointer ${
              tab === t.id
                ? "bg-[#172F28] text-[#B6DC76]"
                : "text-[#245443] hover:bg-white/80"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "custody" ? (
        <DeliveryIntelligenceWorkspace
          deliveries={deliveries}
          onRefreshParent={() => refresh({ silent: true })}
        />
      ) : loading && deliveries.length === 0 ? (
        <DashboardSkeleton />
      ) : activeDeliveries.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={Truck}
            title="No Active Claimed Deliveries"
            description="Claim an open dispatch from Available Pickups to begin managing pickups and drop-offs."
            action={
              <Link href="/dashboard/delivery/available">
                <Button size="sm">View Available Pickups</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {activeDeliveries.map((deliv) => (
            <Card
              key={deliv.id}
              className="flex flex-col justify-between gap-4 border-[#DFDAC8] bg-white"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-[#172F28] truncate">
                      {deliv.inventory_title}
                    </h2>
                    <p className="text-xs text-[#52635B] mt-0.5">
                      {deliv.business_name} → {deliv.organization_name}
                    </p>
                  </div>
                  <StatusIndicator
                    label={deliv.status.replace(/_/g, " ")}
                    tone={deliv.status === "failed" ? "danger" : "info"}
                  />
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
                    <span className="text-[#52635B] block">Delivery Fee</span>
                    <strong className="text-[#245443]">
                      ${deliv.estimated_cost_usd.toFixed(2)}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-[#E3DFD0] pt-3">
                {deliv.status === "ready_for_dispatch" ||
                deliv.status === "pickup_scheduled" ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyId === deliv.id}
                    onClick={() => void updateStep(deliv, "collected")}
                  >
                    Mark Collected
                  </Button>
                ) : null}

                {deliv.status === "pickup_scheduled" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId === deliv.id}
                    onClick={() => void unassignDispatch(deliv)}
                  >
                    Release Pickup
                  </Button>
                ) : null}

                {deliv.status === "collected" ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyId === deliv.id}
                    onClick={() => void updateStep(deliv, "in_transit")}
                  >
                    Start Transit
                  </Button>
                ) : null}

                {deliv.status === "collected" ||
                deliv.status === "in_transit" ? (
                  <Button
                    size="sm"
                    disabled={busyId === deliv.id}
                    onClick={() => openConfirmDelivery(deliv)}
                  >
                    <PackageCheck className="h-4 w-4" />
                    Confirm Delivery
                  </Button>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}
    </BusinessPageTransition>
  );
}

