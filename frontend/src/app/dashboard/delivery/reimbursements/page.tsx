"use client";

import React, { useMemo } from "react";
import { CheckCircle2, DollarSign, Receipt } from "lucide-react";
import type { DeliveryRecord } from "@/lib/types";
import {
  Card,
  DashboardSkeleton,
  EmptyState,
  StatusIndicator,
} from "@/components/ui/primitives";
import { KpiCard } from "@/components/ui/KpiCard";
import { DataTable, type DataColumn } from "@/components/ui/DataTable";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useDeliveryWorkspace } from "@/components/delivery/DeliveryWorkspaceContext";

export default function DeliveryReimbursementsPage() {
  const { deliveries, loading, refreshing, errorMsg, refresh } =
    useDeliveryWorkspace();

  const myDeliveries = useMemo(
    () => deliveries.filter((d) => Boolean(d.partner_id)),
    [deliveries]
  );

  const summary = useMemo(() => {
    const completed = myDeliveries.filter((d) => d.status === "delivered");
    const eligibleUsd = completed
      .filter((d) => d.payout_eligible)
      .reduce((s, d) => s + (d.estimated_cost_usd || 0), 0);
    const settledUsd = completed
      .filter((d) => ["paid", "completed", "settled"].includes((d.payout_status || "").toLowerCase()))
      .reduce((s, d) => s + (d.estimated_cost_usd || 0), 0);
    return {
      completedCount: completed.length,
      eligibleUsd,
      settledUsd,
    };
  }, [myDeliveries]);

  const columns: DataColumn<DeliveryRecord>[] = [
    {
      key: "route",
      header: "Delivery Batch",
      render: (d) => (
        <div>
          <div className="font-semibold text-forest">{d.inventory_title}</div>
          <div className="text-xs text-ink-muted">
            {d.business_name} → {d.organization_name}
          </div>
        </div>
      ),
    },
    {
      key: "fee",
      header: "Estimated Fee",
      render: (d) => (
        <span className="font-semibold text-forest">
          ${d.estimated_cost_usd.toFixed(2)} USD
        </span>
      ),
    },
    {
      key: "eligible",
      header: "Payout Eligibility",
      render: (d) => (
        <StatusIndicator
          label={d.payout_eligible ? "Eligible" : "Pending Proof"}
          tone={d.payout_eligible ? "success" : "warning"}
        />
      ),
    },
    {
      key: "payout",
      header: "Settlement Status",
      align: "right",
      render: (d) => (
        <StatusIndicator
          label={(d.payout_status || "unpaid").replace(/_/g, " ")}
          tone={
            ["paid", "completed", "settled"].includes(
              (d.payout_status || "").toLowerCase()
            )
              ? "success"
              : "info"
          }
        />
      ),
    },
  ];

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Transport Settlement"
        title="Reimbursements"
        description="Track transport fee estimates, payout eligibility after verified delivery handovers, and PayPal Sandbox disbursement status."
        icon={DollarSign}
        imageSrc="/media/couriers-loading.jpg"
        imageAlt="Verified delivery fee reimbursements"
        badgeText={`$${summary.eligibleUsd.toFixed(2)} eligible`}
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {loading && deliveries.length === 0 ? (
        <DashboardSkeleton />
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-3">
            <KpiCard
              label="Verified Handovers"
              value={summary.completedCount}
              helper="Completed deliveries"
              icon={CheckCircle2}
              tone="emerald"
            />
            <KpiCard
              label="Payout Eligible"
              value={`$${summary.eligibleUsd.toFixed(2)}`}
              helper="Ready for admin release"
              icon={DollarSign}
              tone="forest"
            />
            <KpiCard
              label="Settled Disbursements"
              value={`$${summary.settledUsd.toFixed(2)}`}
              helper="Completed PayPal payouts"
              icon={Receipt}
              tone="emerald"
            />
          </section>

          <Card className="border-[#DFDAC8] bg-white">
            <DataTable
              rows={myDeliveries}
              columns={columns}
              keyExtractor={(d) => d.id}
              caption="Delivery reimbursement and payout ledger"
              emptyState={
                <EmptyState
                  icon={Receipt}
                  title="No Reimbursements Logged Yet"
                  description="Claim and complete deliveries with recipient confirmation to unlock PayPal Sandbox reimbursement payouts."
                />
              }
            />
          </Card>
        </>
      )}
    </BusinessPageTransition>
  );
}

