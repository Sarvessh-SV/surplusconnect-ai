"use client";

import React from "react";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { OrganizationWorkspaceProvider } from "@/components/organization/OrganizationWorkspaceContext";
import { OrganizationShell } from "@/components/organization/OrganizationShell";

export default function OrganizationDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <RoleGuard allowedRoles={["organization", "admin"]}>
      <OrganizationWorkspaceProvider>
        <OrganizationShell>{children}</OrganizationShell>
      </OrganizationWorkspaceProvider>
    </RoleGuard>
  );
}

