"use client";

import React from "react";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { SponsorWorkspaceProvider } from "@/components/sponsor/SponsorWorkspaceContext";
import { SponsorShell } from "@/components/sponsor/SponsorShell";

export default function SponsorDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <RoleGuard allowedRoles={["sponsor", "admin"]}>
      <SponsorWorkspaceProvider>
        <SponsorShell>{children}</SponsorShell>
      </SponsorWorkspaceProvider>
    </RoleGuard>
  );
}

