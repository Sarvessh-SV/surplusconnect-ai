"use client";

import React from "react";
import Link from "next/link";
import {
  Bell,
  DollarSign,
  History,
  LayoutDashboard,
  Navigation,
  PackagePlus,
  Truck,
  UserCog,
} from "lucide-react";
import {
  UnifiedDashboardShell,
  type UnifiedNavGroup,
} from "@/components/layout/UnifiedDashboardShell";
import { useDeliveryWorkspace } from "./DeliveryWorkspaceContext";

export const DELIVERY_NAV_GROUPS: UnifiedNavGroup[] = [
  {
    heading: "Main Menu",
    items: [
      {
        label: "Overview",
        shortLabel: "Overview",
        href: "/dashboard/delivery",
        icon: LayoutDashboard,
      },
      {
        label: "Available Pickups",
        shortLabel: "Pickups",
        href: "/dashboard/delivery/available",
        icon: PackagePlus,
        badgeKey: "availablePickupsCount",
        badgeTone: "lime",
      },
      {
        label: "My Deliveries",
        shortLabel: "Active",
        href: "/dashboard/delivery/active",
        icon: Truck,
        badgeKey: "myActiveCount",
        badgeTone: "emerald",
      },
      {
        label: "Route & Navigation",
        shortLabel: "Routes",
        href: "/dashboard/delivery/routes",
        icon: Navigation,
      },
    ],
  },
  {
    heading: "Logistics & Account",
    items: [
      {
        label: "Delivery History",
        shortLabel: "History",
        href: "/dashboard/delivery/history",
        icon: History,
      },
      {
        label: "Reimbursements",
        shortLabel: "Payouts",
        href: "/dashboard/delivery/reimbursements",
        icon: DollarSign,
      },
      {
        label: "Profile & Vehicle Details",
        shortLabel: "Profile",
        href: "/dashboard/delivery/profile",
        icon: UserCog,
      },
    ],
  },
  {
    heading: "Updates",
    items: [
      {
        label: "Activity & Notifications",
        shortLabel: "Updates",
        href: "/dashboard/delivery/activity",
        icon: Bell,
        badgeKey: "unreadNotificationsCount",
        badgeTone: "lime",
      },
    ],
  },
];

export function DeliveryShell({ children }: { children: React.ReactNode }) {
  const { sidebarCounts } = useDeliveryWorkspace();

  return (
    <UnifiedDashboardShell
      portalSubtitle="Delivery Portal"
      accountTypeLabel="Delivery Partner"
      rootLabel="Delivery"
      rootHref="/dashboard/delivery"
      groups={DELIVERY_NAV_GROUPS}
      badgeCounts={sidebarCounts}
      settingsHref="/dashboard/delivery/profile"
      mobileBottomHrefs={[
        "/dashboard/delivery",
        "/dashboard/delivery/available",
        "/dashboard/delivery/active",
        "/dashboard/delivery/routes",
      ]}
      headerActions={
        <Link
          href="/dashboard/delivery/available"
          className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#245443] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:bg-[#172F28]"
        >
          <PackagePlus className="h-3.5 w-3.5 text-[#B6DC76]" />
          Available Pickups
        </Link>
      }
      footerSubtitle="Cold-chain custody verification & route optimization active"
    >
      {children}
    </UnifiedDashboardShell>
  );
}

