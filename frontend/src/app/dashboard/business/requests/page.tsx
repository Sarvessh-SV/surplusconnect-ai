"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  HeartHandshake,
  MapPin,
  Search,
  XCircle,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { SurplusRequestRecord } from "@/lib/types";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  StatusIndicator,
} from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { useToast } from "@/components/ui/ToastProvider";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useBusinessWorkspace } from "@/components/business/BusinessWorkspaceContext";

export default function BusinessRecipientRequestsPage() {
  const { notify } = useToast();
  const { requests, loading, refreshing, errorMsg, refresh } =
    useBusinessWorkspace();

  const [filterTab, setFilterTab] = useState<
    "all" | "pending_business_review" | "approved" | "rejected"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [approveTarget, setApproveTarget] =
    useState<SurplusRequestRecord | null>(null);
  const [approveKgInput, setApproveKgInput] = useState("");
  const [rejectTarget, setRejectTarget] =
    useState<SurplusRequestRecord | null>(null);
  const [decisionBusyId, setDecisionBusyId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const pending = requests.filter(
      (r) => r.status === "pending_business_review"
    ).length;
    const approved = requests.filter((r) => r.status === "approved").length;
    const rejected = requests.filter(
      (r) => r.status === "rejected" || r.status === "expired"
    ).length;
    return { pending, approved, rejected };
  }, [requests]);

  const visibleRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (filterTab !== "all") {
        if (filterTab === "rejected") {
          if (r.status !== "rejected" && r.status !== "expired") return false;
        } else if (r.status !== filterTab) {
          return false;
        }
      }
      if (
        q &&
        !r.organization_name.toLowerCase().includes(q) &&
        !r.inventory_title.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [requests, filterTab, searchQuery]);

  const handleRequestDecision = async (
    reqItem: SurplusRequestRecord,
    decision: "approve" | "reject",
    approvedKg?: number
  ) => {
    setDecisionBusyId(reqItem.id);
    try {
      await api.decideSurplusRequest(reqItem.id, {
        decision,
        ...(decision === "approve" && typeof approvedKg === "number"
          ? { approved_kg: approvedKg }
          : {}),
        notes:
          decision === "approve"
            ? "Approved by donor business for surplus pickup."
            : "Declined by donor business.",
      });
      notify({
        tone: decision === "approve" ? "success" : "warning",
        title: decision === "approve" ? "Request approved" : "Request declined",
        message:
          decision === "approve"
            ? `${approvedKg ?? reqItem.requested_kg} kg confirmed for ${reqItem.organization_name}.`
            : `Declined ${reqItem.organization_name}'s request.`,
      });
      setRejectTarget(null);
      setApproveTarget(null);
      await refresh({ silent: true });
    } catch (err) {
      notify({
        tone: "error",
        title: "Decision failed",
        message:
          err instanceof ApiError ? err.message : "Unable to update request.",
      });
    } finally {
      setDecisionBusyId(null);
    }
  };

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Incoming Inquiries"
        title="Recipient Requests"
        description="Review requests submitted directly by verified charities and community kitchens. Approve full or partial quantities in one click."
        icon={HeartHandshake}
        imageSrc="/media/volunteers-packing.jpg"
        imageAlt="Volunteers packing donated food for community delivery"
        badgeText={`${counts.pending} waiting for your review`}
        actions={
          <Link href="/dashboard/business/deliveries">
            <Button
              variant="outline"
              className="border-white/25 bg-white/10 text-white hover:bg-white/20"
            >
              Track Approved Pickups
            </Button>
          </Link>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {/* Filters & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "all", label: `All (${requests.length})` },
              {
                id: "pending_business_review",
                label: `Pending Review (${counts.pending})`,
              },
              { id: "approved", label: `Approved (${counts.approved})` },
              { id: "rejected", label: `Declined (${counts.rejected})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`min-h-9 rounded-xl border px-3.5 text-xs font-semibold transition-all cursor-pointer ${
                filterTab === tab.id
                  ? "border-[#172F28] bg-[#172F28] text-[#B6DC76]"
                  : "border-[#DFDAC8] bg-white text-[#245443] hover:border-[#49A078]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#68756D]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by charity or food item..."
            className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white pl-9 pr-3 text-xs text-[#172F28]"
          />
        </div>
      </div>

      {loading && requests.length === 0 ? (
        <DashboardSkeleton />
      ) : visibleRequests.length === 0 ? (
        <Card className="border-[#DFDAC8] bg-white">
          <EmptyState
            icon={HeartHandshake}
            title="No Requests Matching Filter"
            description="When verified community organizations request items from your surplus inventory, they will appear here for approval."
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleRequests.map((reqItem) => {
            const isPending = reqItem.status === "pending_business_review";
            return (
              <Card
                key={reqItem.id}
                className={`flex flex-col justify-between gap-4 transition-all ${
                  isPending
                    ? "border-[#49A078]/60 bg-white shadow-sm"
                    : "border-[#DFDAC8] bg-white/95"
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-[#172F28] truncate">
                        {reqItem.organization_name}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#52635B] flex flex-wrap items-center gap-2">
                        <span className="font-medium text-[#245443]">
                          {reqItem.inventory_title}
                        </span>
                        <span>•</span>
                        <span>{reqItem.requested_kg} kg requested</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-[#49A078]" />
                          {reqItem.distance_km} km away
                        </span>
                      </p>
                    </div>
                    <StatusIndicator
                      label={reqItem.status.replace(/_/g, " ")}
                      tone={
                        isPending
                          ? "warning"
                          : reqItem.status === "approved"
                          ? "success"
                          : "danger"
                      }
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#FAF8F2] p-3 text-xs">
                    <div>
                      <span className="text-[#52635B] block">Urgency</span>
                      <strong className="capitalize text-[#172F28]">
                        {reqItem.urgency_level}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#52635B] block">Funding</span>
                      <strong className="capitalize text-[#172F28]">
                        {reqItem.funding_mode.replace("_", " ")}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#52635B] block">Requested</span>
                      <strong className="text-[#172F28]">
                        {new Date(reqItem.created_at).toLocaleDateString()}
                      </strong>
                    </div>
                  </div>

                  {reqItem.notes ? (
                    <p className="rounded-xl border border-[#E3DFD0] bg-[#FAF8F2]/60 px-3 py-2 text-xs text-[#52635B]">
                      {reqItem.notes}
                    </p>
                  ) : null}

                  {reqItem.approved_kg ? (
                    <div className="text-xs font-semibold text-[#245443]">
                      Approved quantity: {reqItem.approved_kg} kg
                    </div>
                  ) : null}
                </div>

                {isPending ? (
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E3DFD0] pt-3">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={decisionBusyId === reqItem.id}
                      onClick={() => setRejectTarget(reqItem)}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Decline
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={decisionBusyId === reqItem.id}
                      onClick={() => {
                        setApproveTarget(reqItem);
                        setApproveKgInput(String(reqItem.requested_kg));
                      }}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      Partial Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={decisionBusyId === reqItem.id}
                      onClick={() =>
                        void handleRequestDecision(reqItem, "approve")
                      }
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {decisionBusyId === reqItem.id
                        ? "Approving..."
                        : "Approve Full"}
                    </Button>
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        onConfirm={() =>
          rejectTarget
            ? handleRequestDecision(rejectTarget, "reject")
            : Promise.resolve()
        }
        busy={Boolean(rejectTarget && decisionBusyId === rejectTarget.id)}
        title="Decline Recipient Request?"
        description={`Decline ${rejectTarget?.organization_name || "this organization"}'s request for ${rejectTarget?.requested_kg || 0} kg of "${rejectTarget?.inventory_title || ""}"?`}
        confirmLabel="Decline Request"
        cancelLabel="Keep Pending"
      />

      <ModalDialog
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        title="Approve Custom Quantity"
        subtitle={
          approveTarget
            ? `Requested ${approveTarget.requested_kg} kg by ${approveTarget.organization_name}`
            : undefined
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!approveTarget) return;
            const qty = Number(approveKgInput);
            if (!Number.isFinite(qty) || qty <= 0) return;
            void handleRequestDecision(approveTarget, "approve", qty);
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-semibold text-forest mb-1">
              Approved Quantity (kg)
            </label>
            <input
              type="number"
              step="0.5"
              min="0.5"
              max={approveTarget?.requested_kg}
              required
              value={approveKgInput}
              onChange={(e) => setApproveKgInput(e.target.value)}
              className="min-h-10 w-full rounded-xl border border-border-subtle bg-white px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setApproveTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={Boolean(
                approveTarget && decisionBusyId === approveTarget.id
              )}
            >
              Approve Quantity
            </Button>
          </div>
        </form>
      </ModalDialog>
    </BusinessPageTransition>
  );
}

