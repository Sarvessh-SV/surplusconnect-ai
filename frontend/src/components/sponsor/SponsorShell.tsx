"use client";

import React from "react";
import Link from "next/link";
import {
  Award,
  BarChart3,
  Bell,
  HeartHandshake,
  LayoutDashboard,
  Receipt,
  Sparkles,
  UserCog,
} from "lucide-react";
import {
  UnifiedDashboardShell,
  type UnifiedNavGroup,
} from "@/components/layout/UnifiedDashboardShell";
import { useSponsorWorkspace } from "./SponsorWorkspaceContext";

export const SPONSOR_NAV_GROUPS: UnifiedNavGroup[] = [
  {
    heading: "Main Menu",
    items: [
      {
        label: "Overview",
        shortLabel: "Overview",
        href: "/dashboard/sponsor",
        icon: LayoutDashboard,
      },
      {
        label: "Available Sponsorships",
        shortLabel: "Sponsor",
        href: "/dashboard/sponsor/sponsorships",
        icon: HeartHandshake,
        badgeKey: "openCampaignsCount",
        badgeTone: "lime",
      },
      {
        label: "Funding Requests",
        shortLabel: "Requests",
        href: "/dashboard/sponsor/requests",
        icon: Sparkles,
        badgeKey: "urgentRequestsCount",
        badgeTone: "amber",
      },
      {
        label: "My Contributions",
        shortLabel: "Funded",
        href: "/dashboard/sponsor/contributions",
        icon: Award,
      },
    ],
  },
  {
    heading: "Finance & Impact",
    items: [
      {
        label: "Payment History",
        shortLabel: "Payments",
        href: "/dashboard/sponsor/payments",
        icon: Receipt,
      },
      {
        label: "Impact & Reports",
        shortLabel: "Impact",
        href: "/dashboard/sponsor/impact",
        icon: BarChart3,
      },
      {
        label: "Profile",
        shortLabel: "Profile",
        href: "/dashboard/sponsor/profile",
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
        href: "/dashboard/sponsor/activity",
        icon: Bell,
        badgeKey: "unreadNotificationsCount",
        badgeTone: "lime",
      },
    ],
  },
];

export function SponsorShell({ children }: { children: React.ReactNode }) {
  const { sidebarCounts } = useSponsorWorkspace();

  return (
    <UnifiedDashboardShell
      portalSubtitle="Sponsor Portal"
      accountTypeLabel="Impact Sponsor"
      rootLabel="Sponsor"
      rootHref="/dashboard/sponsor"
      groups={SPONSOR_NAV_GROUPS}
      badgeCounts={sidebarCounts}
      settingsHref="/dashboard/sponsor/profile"
      mobileBottomHrefs={[
        "/dashboard/sponsor",
        "/dashboard/sponsor/sponsorships",
        "/dashboard/sponsor/contributions",
        "/dashboard/sponsor/impact",
      ]}
      headerActions={
        <Link
          href="/dashboard/sponsor/sponsorships"
          className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#245443] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:bg-[#172F28]"
        >
          <HeartHandshake className="h-3.5 w-3.5 text-[#B6DC76]" />
          Fund Rescue
        </Link>
      }
      footerSubtitle="PayPal Sandbox sponsorship checkout & impact ledger active"
    >
      {children}
    </UnifiedDashboardShell>
  );
}

