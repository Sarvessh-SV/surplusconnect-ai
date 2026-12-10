"use client";

import React from "react";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { DeliveryWorkspaceProvider } from "@/components/delivery/DeliveryWorkspaceContext";
import { DeliveryShell } from "@/components/delivery/DeliveryShell";

export default function DeliveryDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <RoleGuard allowedRoles={["delivery_partner", "admin"]}>
      <DeliveryWorkspaceProvider>
        <DeliveryShell>{children}</DeliveryShell>
      </DeliveryWorkspaceProvider>
    </RoleGuard>
  );
}

