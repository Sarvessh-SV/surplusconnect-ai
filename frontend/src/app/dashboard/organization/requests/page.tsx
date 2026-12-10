"use client";

import React, { useState } from "react";
import Link from "next/link";
import { GitBranch, Inbox, MapPin } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { AllocationRecord } from "@/lib/types";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  StatusIndicator,
} from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useOrganizationWorkspace } from "@/components/organization/OrganizationWorkspaceContext";

export default function OrganizationIncomingRequestsPage() {
  const { notify } = useToast();
  const { incomingRequests, loading, refreshing, errorMsg, refresh } =
    useOrganizationWorkspace();

  const [fundingSelection, setFundingSelection] = useState<
    Record<string, { mode: string; selfShare: number }>
  >({});
  const [declineTarget, setDeclineTarget] = useState<AllocationRecord | null>(
    null
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleAccept = async (alloc: AllocationRecord) => {
    setBusyId(alloc.id);
    const chosen = fundingSelection[alloc.id] || {
      mode: alloc.funding_plan?.recommended_mode || "sponsor_funded",
      selfShare: alloc.funding_plan?.self_funded_share_pct ?? 40,
    };

    try {
      await api.respondAllocation(alloc.id, {
        action: "accept",
        funding_mode: chosen.mode,
        self_funded_share_pct: chosen.selfShare,
        notes: `Accepted with ${chosen.mode.replace("_", " ")} funding.`,
      });
      notify({
        tone: "success",
        title: "Donation accepted",
        message: `${alloc.allocated_kg} kg from ${alloc.business_name} confirmed for collection.`,
      });
      await refresh({ silent: true });
    } catch (err) {
      notify({
        tone: "error",
        title: "Action failed",
        message:
          err instanceof ApiError ? err.message : "Please try again shortly.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDecline = async () => {
    if (!declineTarget) return;
    setBusyId(declineTarget.id);
    try {
      await api.respondAllocation(declineTarget.id, {
        action: "decline",
        notes: "Capacity unavailable for this window.",
      });
      notify({
        tone: "info",
        title: "Offer declined",
        message: `${declineTarget.inventory_title} was declined and returned to matching.`,
      });
      setDeclineTarget(null);
      await refresh({ silent: true });
    } catch (err) {
      notify({
        tone: "error",
        title: "Decline failed",
        message: err instanceof ApiError ? err.message : "Please try again.",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Matched Offers"
        title="Incoming Requests"
        description="Review surplus food matched to your organization, pick your preferred delivery funding option, and accept or decline."
        icon={Inbox}
        imageSrc="/media/volunteers-packing.jpg"
        imageAlt="Volunteers sorting and accepting surplus donations"
        badgeText={`${incomingRequests.length} awaiting response`}
        actions={
          <Link href="/dashboard/organization/surplus">
            <Button className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]">
              <MapPin className="h-4 w-4" />
              Find Surplus
            </Button>
          </Link>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {loading && incomingRequests.length === 0 ? (
        <DashboardSkeleton />
      ) : incomingRequests.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={Inbox}
            title="No Pending Donation Offers"
            description="Matched food allocations sent to your organization will appear here ready for confirmation."
            action={
              <Link href="/dashboard/organization/surplus">
                <Button size="sm">Browse Available Surplus</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {incomingRequests.map((alloc) => {
            const chosen = fundingSelection[alloc.id] || {
              mode: alloc.funding_plan?.recommended_mode || "sponsor_funded",
              selfShare: alloc.funding_plan?.self_funded_share_pct ?? 40,
            };
            const needsSafetyApproval =
              alloc.status === "awaiting_safety_approval";
            const cost = alloc.cost_breakdown?.total_estimated_cost_usd ?? 25.0;

            return (
              <Card
                key={alloc.id}
                className="flex flex-col justify-between gap-4 border-[#DFDAC8] bg-white"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-[#172F28] truncate">
                        {alloc.inventory_title}
                      </h2>
                      <p className="text-xs text-[#52635B]">
                        From <strong>{alloc.business_name}</strong> •{" "}
                        {alloc.distance_km} km away
                      </p>
                    </div>
                    <StatusIndicator
                      label={
                        needsSafetyApproval
                          ? "Safety Review Pending"
                          : alloc.is_fallback_match
                          ? "Expanded Match"
                          : "Ready to Accept"
                      }
                      tone={
                        needsSafetyApproval
                          ? "danger"
                          : alloc.is_fallback_match
                          ? "warning"
                          : "success"
                      }
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#FAF8F2] p-3 text-xs border border-[#E3DFD0]">
                    <div>
                      <span className="text-[#52635B] block">Quantity</span>
                      <span className="font-semibold text-[#172F28]">
                        {alloc.allocated_kg} kg
                      </span>
                    </div>
                    <div>
                      <span className="text-[#52635B] block">Storage</span>
                      <span className="font-semibold text-[#172F28] capitalize">
                        {alloc.storage_requirement.replace("_", " ")}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#52635B] block">Delivery Est.</span>
                      <span className="font-semibold text-[#172F28]">
                        ${cost.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {alloc.is_fallback_match ? (
                    <div className="flex items-center gap-2 text-xs text-amber-safe">
                      <GitBranch className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Matched via expanded {alloc.fallback_radius_km} km search.
                      </span>
                    </div>
                  ) : null}

                  {needsSafetyApproval ? (
                    <div className="rounded-xl border border-red-200 bg-danger-bg/70 px-3 py-2 text-xs text-danger">
                      Awaiting administrator safety verification before confirmation is enabled.
                    </div>
                  ) : (
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`fund-${alloc.id}`}
                          className="block text-[11px] font-semibold text-[#172F28] mb-1"
                        >
                          Delivery Funding
                        </label>
                        <select
                          id={`fund-${alloc.id}`}
                          value={chosen.mode}
                          onChange={(e) =>
                            setFundingSelection((prev) => ({
                              ...prev,
                              [alloc.id]: { ...chosen, mode: e.target.value },
                            }))
                          }
                          className="min-h-9 w-full rounded-xl border border-[#DFDAC8] bg-white px-3 text-xs font-medium text-[#172F28]"
                        >
                          <option value="sponsor_funded">
                            Request Sponsor Funding
                          </option>
                          <option value="shared_funding">
                            Share Cost with Sponsor
                          </option>
                          <option value="self_funded">
                            Self-Funded Delivery
                          </option>
                        </select>
                      </div>
                      {chosen.mode === "shared_funding" ? (
                        <div>
                          <label
                            htmlFor={`share-${alloc.id}`}
                            className="block text-[11px] font-semibold text-[#172F28] mb-1"
                          >
                            Your Share (%)
                          </label>
                          <input
                            id={`share-${alloc.id}`}
                            type="number"
                            min={10}
                            max={90}
                            value={chosen.selfShare}
                            onChange={(e) =>
                              setFundingSelection((prev) => ({
                                ...prev,
                                [alloc.id]: {
                                  ...chosen,
                                  selfShare: Number(e.target.value),
                                },
                              }))
                            }
                            className="min-h-9 w-full rounded-xl border border-[#DFDAC8] bg-white px-3 text-xs"
                          />
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-[#E3DFD0] pt-3">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId === alloc.id}
                    onClick={() => setDeclineTarget(alloc)}
                  >
                    Decline
                  </Button>
                  <Button
                    size="sm"
                    disabled={busyId === alloc.id || needsSafetyApproval}
                    onClick={() => void handleAccept(alloc)}
                  >
                    {busyId === alloc.id ? "Confirming..." : "Accept Donation"}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(declineTarget)}
        onClose={() => setDeclineTarget(null)}
        onConfirm={handleConfirmDecline}
        busy={Boolean(busyId)}
        title="Decline Donation Offer?"
        description={`Declining "${declineTarget?.inventory_title || ""}" returns this quantity for rematching to nearby organizations.`}
        confirmLabel="Decline Offer"
      />
    </BusinessPageTransition>
  );
}

