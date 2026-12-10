"use client";

import React from "react";
import Link from "next/link";
import { MapPin, Plus, Sparkles } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { Button, DashboardSkeleton } from "@/components/ui/primitives";
import { BusinessControlTowerMap } from "@/components/business/BusinessControlTowerMap";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useBusinessWorkspace } from "@/components/business/BusinessWorkspaceContext";

export default function BusinessFindRecipientsPage() {
  const { user } = useAuth();
  const {
    lots,
    allocations,
    loading,
    refreshing,
    errorMsg,
    refresh,
    openAddSurplus,
  } = useBusinessWorkspace();

  const cityLabel = user?.location?.city || "Location verification pending";

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Location & Organization Search"
        title="Find Recipients"
        description="Enter any 6-digit Indian PIN code, adjust your pickup pin on the map, pick a search radius, and discover verified community kitchens and NGOs."
        icon={MapPin}
        imageSrc="/media/community-meals.jpg"
        imageAlt="Community meal preparation and surplus food partners"
        badgeText={cityLabel}
        actions={
          <>
            <Link href="/dashboard/business/assistant">
              <Button
                variant="outline"
                className="border-white/25 bg-white/10 text-white hover:bg-white/20"
              >
                <Sparkles className="h-4 w-4 text-[#B6DC76]" />
                Ask AI Assistant
              </Button>
            </Link>
            <Button
              onClick={() => openAddSurplus()}
              className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]"
            >
              <Plus className="h-4 w-4" />
              Add Surplus
            </Button>
          </>
        }
      />

      <BusinessErrorBanner
        message={errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      {loading && lots.length === 0 ? (
        <DashboardSkeleton />
      ) : (
        <BusinessControlTowerMap
          lots={lots}
          allocations={allocations}
          onLocationUpdated={() => refresh({ silent: true })}
        />
      )}
    </BusinessPageTransition>
  );
}

