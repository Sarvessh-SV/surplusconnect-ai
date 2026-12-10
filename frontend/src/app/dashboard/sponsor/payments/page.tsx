"use client";

import React, { useMemo, useState } from "react";
import { Receipt, Search } from "lucide-react";
import type { TransactionRecord } from "@/lib/types";
import {
  Card,
  DashboardSkeleton,
  EmptyState,
  StatusIndicator,
  type StatusTone,
} from "@/components/ui/primitives";
import { DataTable, type DataColumn } from "@/components/ui/DataTable";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useSponsorWorkspace } from "@/components/sponsor/SponsorWorkspaceContext";

function getTxnTone(status: string): StatusTone {
  const s = status.toUpperCase();
  if (s === "COMPLETED" || s === "SUCCESS") return "success";
  if (s === "FAILED" || s === "DENIED" || s === "CANCELLED" || s === "ERROR") {
    return "danger";
  }
  return "warning";
}

function getTxnLabel(status: string): string {
  const s = status.toUpperCase();
  if (s === "COMPLETED" || s === "SUCCESS") return "Completed";
  if (s === "FAILED" || s === "DENIED" || s === "CANCELLED" || s === "ERROR") {
    return "Failed";
  }
  return "Pending";
}

export default function SponsorPaymentHistoryPage() {
  const { transactions, loading, refreshing, errorMsg, refresh } =
    useSponsorWorkspace();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions
      .filter((t) => {
        if (
          q &&
          !(t.payer_name || "").toLowerCase().includes(q) &&
          !(t.paypal_order_id || "").toLowerCase().includes(q) &&
          !t.type.toLowerCase().includes(q)
        ) {
          return false;
        }
        if (statusFilter !== "all") {
          const label = getTxnLabel(t.status).toLowerCase();
          if (label !== statusFilter) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
  }, [transactions, searchQuery, statusFilter]);

  const columns: DataColumn<TransactionRecord>[] = [
    {
      key: "payer",
      header: "Contribution",
      render: (t) => (
        <div>
          <div className="font-semibold text-forest">
            {t.payer_name || "Sponsor Contribution"}
          </div>
          <div className="text-xs text-ink-muted capitalize">
            {t.type.replace(/_/g, " ")}
            {t.paypal_order_id ? ` • Order ${t.paypal_order_id}` : ""}
          </div>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      render: (t) => (
        <span className="font-semibold text-forest">
          ${t.amount_usd.toFixed(2)} {t.currency}
        </span>
      ),
    },
    {
      key: "method",
      header: "Method",
      render: (t) => (
        <span className="text-xs text-ink-muted capitalize">
          {t.payment_mode.replace(/_/g, " ")}
        </span>
      ),
    },
    {
      key: "date",
      header: "Date",
      render: (t) => (
        <span className="text-xs text-ink-muted">
          {new Date(t.created_at).toLocaleString()}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      render: (t) => (
        <StatusIndicator
          label={getTxnLabel(t.status)}
          tone={getTxnTone(t.status)}
        />
      ),
    },
  ];

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="PayPal Ledger"
        title="Payment History"
        description="Transparent record of every PayPal Sandbox order, capture confirmation, and settlement receipt."
        icon={Receipt}
        imageSrc="/media/warehouse-shelves.jpg"
        imageAlt="Verified PayPal Sandbox contribution ledger"
        badgeText={`${transactions.length} recorded transaction${
          transactions.length === 1 ? "" : "s"
        }`}
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#68756D]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by order ID or contribution..."
            className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white pl-9 pr-3 text-xs text-[#172F28]"
          />
        </div>
        <select
          aria-label="Filter payment status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-10 rounded-xl border border-[#DFDAC8] bg-white px-3 text-xs font-medium text-[#172F28]"
        >
          <option value="all">All Statuses</option>
          <option value="completed">Completed</option>
          <option value="pending">Pending</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      {loading && transactions.length === 0 ? (
        <DashboardSkeleton />
      ) : (
        <Card className="border-[#DFDAC8] bg-white">
          <DataTable
            rows={rows}
            columns={columns}
            keyExtractor={(t) => t.id}
            caption="Sponsor payment transaction history"
            emptyState={
              <EmptyState
                icon={Receipt}
                title="No Payments Recorded"
                description="Completed and cancelled PayPal Sandbox checkouts will appear here with order references."
              />
            }
          />
        </Card>
      )}
    </BusinessPageTransition>
  );
}

