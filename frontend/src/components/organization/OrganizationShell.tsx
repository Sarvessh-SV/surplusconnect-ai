"use client";

import React from "react";
import {
  Bell,
  Boxes,
  CalendarClock,
  HeartHandshake,
  History,
  Inbox,
  LayoutDashboard,
  MapPin,
  SlidersHorizontal,
  Sparkles,
  Truck,
} from "lucide-react";
import {
  UnifiedDashboardShell,
  type UnifiedNavGroup,
} from "@/components/layout/UnifiedDashboardShell";
import { useOrganizationWorkspace } from "./OrganizationWorkspaceContext";

export const ORGANIZATION_NAV_GROUPS: UnifiedNavGroup[] = [
  {
    heading: "Main Menu",
    items: [
      {
        label: "Overview",
        shortLabel: "Overview",
        href: "/dashboard/organization",
        icon: LayoutDashboard,
      },
      {
        label: "Find Surplus",
        shortLabel: "Surplus",
        href: "/dashboard/organization/surplus",
        icon: MapPin,
      },
      {
        label: "Incoming Requests",
        shortLabel: "Requests",
        href: "/dashboard/organization/requests",
        icon: Inbox,
        badgeKey: "incomingRequestsCount",
        badgeTone: "amber",
      },
      {
        label: "My Donations",
        shortLabel: "Donations",
        href: "/dashboard/organization/donations",
        icon: HeartHandshake,
      },
    ],
  },
  {
    heading: "Organization Management",
    items: [
      {
        label: "Storage & Capacity",
        shortLabel: "Capacity",
        href: "/dashboard/organization/capacity",
        icon: SlidersHorizontal,
      },
      {
        label: "Collection Schedule",
        shortLabel: "Schedule",
        href: "/dashboard/organization/schedule",
        icon: CalendarClock,
        badgeKey: "upcomingPickupsCount",
        badgeTone: "emerald",
      },
      {
        label: "Delivery Tracking",
        shortLabel: "Deliveries",
        href: "/dashboard/organization/deliveries",
        icon: Truck,
        badgeKey: "activeDeliveriesCount",
        badgeTone: "emerald",
      },
      {
        label: "Donation History",
        shortLabel: "History",
        href: "/dashboard/organization/history",
        icon: History,
      },
    ],
  },
  {
    heading: "Community",
    items: [
      {
        label: "Community Demand & Stock",
        shortLabel: "Demand",
        href: "/dashboard/organization/demand",
        icon: Boxes,
      },
      {
        label: "AI Assistant",
        shortLabel: "AI Help",
        href: "/dashboard/organization/assistant",
        icon: Sparkles,
      },
    ],
  },
  {
    heading: "Updates",
    items: [
      {
        label: "Activity & Notifications",
        shortLabel: "Updates",
        href: "/dashboard/organization/activity",
        icon: Bell,
        badgeKey: "unreadNotificationsCount",
        badgeTone: "lime",
      },
    ],
  },
];

export function OrganizationShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const { sidebarCounts, openCapacityModal } = useOrganizationWorkspace();

  return (
    <UnifiedDashboardShell
      portalSubtitle="Recipient Portal"
      accountTypeLabel="Recipient Organization"
      rootLabel="Organization"
      rootHref="/dashboard/organization"
      groups={ORGANIZATION_NAV_GROUPS}
      badgeCounts={sidebarCounts}
      settingsHref="/dashboard/organization/capacity"
      mobileBottomHrefs={[
        "/dashboard/organization",
        "/dashboard/organization/surplus",
        "/dashboard/organization/requests",
        "/dashboard/organization/deliveries",
      ]}
      headerActions={
        <button
          type="button"
          onClick={openCapacityModal}
          className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#245443] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:bg-[#172F28] cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#B6DC76]" />
          Update Capacity
        </button>
      }
      footerSubtitle="Recipient demand matching & cold-chain intake active"
    >
      {children}
    </UnifiedDashboardShell>
  );
}

