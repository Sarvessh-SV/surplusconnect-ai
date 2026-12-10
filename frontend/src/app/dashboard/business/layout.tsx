"use client";

import React from "react";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { BusinessWorkspaceProvider } from "@/components/business/BusinessWorkspaceContext";
import { BusinessShell } from "@/components/business/BusinessShell";

export default function BusinessDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <RoleGuard allowedRoles={["business", "admin"]}>
      <BusinessWorkspaceProvider>
        <BusinessShell>{children}</BusinessShell>
      </BusinessWorkspaceProvider>
    </RoleGuard>
  );
}

