"use client";

import React, { useMemo } from "react";
import {
  Bot,
  Boxes,
  Building2,
  HeartHandshake,
  LayoutDashboard,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import type { UserRole } from "@/lib/types";
import {
  UnifiedDashboardShell,
  type UnifiedNavGroup,
  type UnifiedNavItem,
} from "@/components/layout/UnifiedDashboardShell";

interface RoleTaggedNavItem extends UnifiedNavItem {
  roles: UserRole[];
}

const ALL_NAV_ITEMS: RoleTaggedNavItem[] = [
  {
    label: "Business Portal",
    shortLabel: "Business",
    href: "/dashboard/business",
    roles: ["business", "admin"],
    icon: LayoutDashboard,
  },
  {
    label: "Inventory Manager",
    shortLabel: "Inventory",
    href: "/dashboard/business/inventory",
    roles: ["business", "admin"],
    icon: Boxes,
  },
  {
    label: "Recipient Portal",
    shortLabel: "Recipients",
    href: "/dashboard/organization",
    roles: ["organization", "admin"],
    icon: Building2,
  },
  {
    label: "Delivery Portal",
    shortLabel: "Deliveries",
    href: "/dashboard/delivery",
    roles: ["delivery_partner", "admin"],
    icon: Truck,
  },
  {
    label: "Sponsor Portal",
    shortLabel: "Funding",
    href: "/dashboard/sponsor",
    roles: ["sponsor", "admin"],
    icon: HeartHandshake,
  },
  {
    label: "Platform Governance",
    shortLabel: "Admin",
    href: "/dashboard/admin",
    roles: ["admin"],
    icon: ShieldCheck,
  },
  {
    label: "AI Assistant",
    shortLabel: "AI Agent",
    href: "/dashboard/agent",
    roles: ["business", "organization", "delivery_partner", "sponsor", "admin"],
    icon: Bot,
  },
];

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user } = useAuth();

  const groups: UnifiedNavGroup[] = useMemo(() => {
    const visible = user
      ? ALL_NAV_ITEMS.filter((i) => i.roles.includes(user.role))
      : ALL_NAV_ITEMS;
    return [
      {
        heading: "Workspace",
        items: visible,
      },
    ];
  }, [user]);

  const roleLabel = user ? user.role.replace(/_/g, " ") : "Governance";
  const rootHref = user?.role === "admin" ? "/dashboard/admin" : "/dashboard";

  return (
    <UnifiedDashboardShell
      portalSubtitle={user?.role === "admin" ? "Governance Portal" : "Workspace"}
      accountTypeLabel={roleLabel}
      rootLabel={user?.role === "admin" ? "Admin" : "Workspace"}
      rootHref={rootHref}
      groups={groups}
      headerActions={actions}
      footerSubtitle="Platform governance, audit logging & safety rules active"
    >
      <div className="space-y-6">
        <div className="flex flex-col gap-3 border-b border-[#E3DFD0] pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#172F28]">
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-1 text-sm text-[#52635B]">{subtitle}</p>
            ) : null}
          </div>
          {actions ? (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {actions}
            </div>
          ) : null}
        </div>
        {children}
      </div>
    </UnifiedDashboardShell>
  );
}
