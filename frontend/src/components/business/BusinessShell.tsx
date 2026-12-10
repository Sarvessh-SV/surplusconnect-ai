"use client";

import React from "react";
import {
  Bell,
  Boxes,
  Clock,
  HeartHandshake,
  History,
  LayoutDashboard,
  MapPin,
  Plus,
  Sparkles,
  Truck,
} from "lucide-react";
import {
  UnifiedDashboardShell,
  type UnifiedNavGroup,
} from "@/components/layout/UnifiedDashboardShell";
import { useBusinessWorkspace } from "./BusinessWorkspaceContext";

export const BUSINESS_NAV_GROUPS: UnifiedNavGroup[] = [
  {
    heading: "Main Menu",
    items: [
      {
        label: "Overview",
        shortLabel: "Overview",
        href: "/dashboard/business",
        icon: LayoutDashboard,
      },
      {
        label: "My Inventory",
        shortLabel: "Inventory",
        href: "/dashboard/business/inventory",
        icon: Boxes,
      },
      {
        label: "Find Recipients",
        shortLabel: "Recipients",
        href: "/dashboard/business/recipients",
        icon: MapPin,
      },
      {
        label: "AI Assistant",
        shortLabel: "AI Help",
        href: "/dashboard/business/assistant",
        icon: Sparkles,
      },
    ],
  },
  {
    heading: "Donation Management",
    items: [
      {
        label: "Expiry Alerts",
        shortLabel: "Expiry",
        href: "/dashboard/business/expiry",
        icon: Clock,
        badgeKey: "urgentExpiryCount",
        badgeTone: "amber",
      },
      {
        label: "Delivery Tracking",
        shortLabel: "Deliveries",
        href: "/dashboard/business/deliveries",
        icon: Truck,
        badgeKey: "activeDeliveriesCount",
        badgeTone: "emerald",
      },
      {
        label: "Recipient Requests",
        shortLabel: "Requests",
        href: "/dashboard/business/requests",
        icon: HeartHandshake,
        badgeKey: "pendingRequestsCount",
        badgeTone: "lime",
      },
      {
        label: "Donation History",
        shortLabel: "History",
        href: "/dashboard/business/history",
        icon: History,
      },
    ],
  },
  {
    heading: "Updates",
    items: [
      {
        label: "Activity & Notifications",
        shortLabel: "Updates",
        href: "/dashboard/business/activity",
        icon: Bell,
        badgeKey: "unreadNotificationsCount",
        badgeTone: "lime",
      },
    ],
  },
];

export function BusinessShell({ children }: { children: React.ReactNode }) {
  const { sidebarCounts, openAddSurplus } = useBusinessWorkspace();

  return (
    <UnifiedDashboardShell
      portalSubtitle="Business Portal"
      accountTypeLabel="Business Donor"
      rootLabel="Business"
      rootHref="/dashboard/business"
      groups={BUSINESS_NAV_GROUPS}
      badgeCounts={sidebarCounts}
      mobileBottomHrefs={[
        "/dashboard/business",
        "/dashboard/business/inventory",
        "/dashboard/business/recipients",
        "/dashboard/business/requests",
      ]}
      headerActions={
        <button
          type="button"
          onClick={() => openAddSurplus()}
          className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#245443] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:bg-[#172F28] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5 text-[#B6DC76]" />
          Add Surplus
        </button>
      }
      footerSubtitle="Real-time safety gates & India logistics active"
    >
      {children}
    </UnifiedDashboardShell>
  );
}
