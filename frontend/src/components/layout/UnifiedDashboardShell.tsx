"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Leaf,
  LogOut,
  MapPin,
  Menu,
  Settings,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { BusinessAmbientBackdrop } from "@/components/business/BusinessAmbientBackdrop";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { LocationPickerModal } from "@/components/maps/LocationPickerModal";

export interface UnifiedNavItem {
  label: string;
  shortLabel: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeKey?: string;
  badgeTone?: "lime" | "amber" | "emerald";
}

export interface UnifiedNavGroup {
  heading: string;
  items: UnifiedNavItem[];
}

export function UnifiedDashboardShell({
  portalSubtitle,
  accountTypeLabel,
  rootLabel,
  rootHref,
  groups,
  badgeCounts = {},
  mobileBottomHrefs,
  headerActions,
  settingsHref,
  footerSubtitle = "Real-time food safety validation & logistics active",
  children,
}: {
  portalSubtitle: string;
  accountTypeLabel: string;
  rootLabel: string;
  rootHref: string;
  groups: UnifiedNavGroup[];
  badgeCounts?: Record<string, number>;
  mobileBottomHrefs?: string[];
  headerActions?: React.ReactNode;
  settingsHref?: string;
  footerSubtitle?: string;
  children: React.ReactNode;
}) {
  const { user, logout, refreshUser } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const prefersReduced = useReducedMotion();

  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const drawerRef = useRef<HTMLDialogElement | null>(null);
  const drawerTitleId = useId();

  useEffect(() => {
    const dlg = drawerRef.current;
    if (!dlg) return;
    if (drawerOpen && !dlg.open) dlg.showModal();
    else if (!drawerOpen && dlg.open) dlg.close();
  }, [drawerOpen]);

  const flatItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  const currentNav = useMemo(() => {
    const exact = flatItems.find((item) => item.href === pathname);
    if (exact) return exact;
    const prefix = flatItems.find(
      (item) => item.href !== rootHref && pathname?.startsWith(item.href)
    );
    return prefix || flatItems[0];
  }, [flatItems, pathname, rootHref]);

  const mobileBottomItems = useMemo(() => {
    if (mobileBottomHrefs && mobileBottomHrefs.length > 0) {
      const picked = mobileBottomHrefs
        .map((href) => flatItems.find((i) => i.href === href))
        .filter((i): i is UnifiedNavItem => Boolean(i));
      if (picked.length > 0) return picked.slice(0, 4);
    }
    return flatItems.slice(0, 4);
  }, [flatItems, mobileBottomHrefs]);

  const handleSignOut = () => {
    setDrawerOpen(false);
    logout();
    router.push("/");
  };

  const initials = useMemo(() => {
    const raw = (user?.organization_name || user?.full_name || "SC").trim();
    const parts = raw.split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
    }
    return raw.slice(0, 2).toUpperCase();
  }, [user?.organization_name, user?.full_name]);

  const getBadgeStyle = (tone?: "lime" | "amber" | "emerald") => {
    if (tone === "amber") {
      return "bg-amber-400/20 text-amber-200 border border-amber-300/35";
    }
    if (tone === "emerald") {
      return "bg-[#49A078]/25 text-[#CCF0DF] border border-[#49A078]/45";
    }
    return "bg-[#B6DC76] text-[#172F28] font-bold";
  };

  const handleSettingsClick = () => {
    if (settingsHref) {
      setDrawerOpen(false);
      router.push(settingsHref);
    } else {
      setDrawerOpen(false);
      setSettingsModalOpen(true);
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col lg:flex-row bg-[#F5F3EA] text-[#172F28]">
      <BusinessAmbientBackdrop />

      {/* Standardized Deep Evergreen (#172F28) Left Navigation Sidebar */}
      <aside
        className={`relative z-20 hidden lg:flex lg:flex-col shrink-0 border-r border-[#245443]/45 bg-gradient-to-b from-[#172F28] via-[#152B24] to-[#0F201B] text-[#F5F3EA] transition-[width] duration-300 ease-out shadow-xl ${
          collapsed ? "lg:w-[82px]" : "lg:w-72"
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-44 opacity-40"
          style={{
            background:
              "radial-gradient(ellipse 80% 70% at 30% 0%, rgba(182, 220, 118, 0.18), transparent 75%)",
          }}
        />

        {/* Standardized Logo Header */}
        <div className="relative z-10 flex h-16 items-center justify-between border-b border-white/10 px-4">
          <Link
            href={rootHref}
            className={`flex items-center gap-3 overflow-hidden ${
              collapsed ? "justify-center w-full" : ""
            }`}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#245443] to-[#172F28] ring-1 ring-[#B6DC76]/45 shadow-sm">
              <Leaf className="h-5 w-5 text-[#B6DC76]" />
            </span>
            {!collapsed ? (
              <div className="min-w-0">
                <div className="truncate text-sm font-bold tracking-tight text-white">
                  SurplusConnect AI
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-widest text-[#B6DC76]/85">
                  {portalSubtitle}
                </div>
              </div>
            ) : null}
          </Link>

          {!collapsed ? (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="rounded-lg p-1.5 text-[#F5F3EA]/65 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Grouped Menu Items */}
        <nav
          aria-label={`${portalSubtitle} Navigation`}
          className="relative z-10 flex-1 overflow-y-auto px-3 py-4 space-y-5"
        >
          {collapsed ? (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="mb-1 flex w-full items-center justify-center rounded-xl border border-white/10 bg-white/5 p-2 text-[#B6DC76] hover:bg-white/12 transition-colors cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : null}

          {groups.map((group) => (
            <div key={group.heading} className="space-y-1.5">
              {!collapsed ? (
                <div className="px-3 pb-0.5 text-[10px] font-semibold uppercase tracking-widest text-[#8CB39F]">
                  {group.heading}
                </div>
              ) : (
                <div className="mx-3 border-t border-white/10 my-1" />
              )}

              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  const count = item.badgeKey ? badgeCounts[item.badgeKey] || 0 : 0;

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={
                        collapsed
                          ? `${item.label}${count > 0 ? ` (${count})` : ""}`
                          : undefined
                      }
                      className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all duration-150 ${
                        collapsed ? "justify-center px-2" : ""
                      } ${
                        active
                          ? "text-white font-semibold"
                          : "text-[#F5F3EA]/76 hover:bg-white/7 hover:text-white"
                      }`}
                    >
                      {active ? (
                        prefersReduced ? (
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 rounded-xl bg-[#245443] ring-1 ring-[#B6DC76]/40 shadow-sm"
                          />
                        ) : (
                          <motion.span
                            layoutId="unified-sidebar-active-pill"
                            transition={{
                              type: "spring",
                              stiffness: 360,
                              damping: 32,
                            }}
                            aria-hidden="true"
                            className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#245443] to-[#2C6450] ring-1 ring-[#B6DC76]/40 shadow-sm"
                          />
                        )
                      ) : null}

                      {active ? (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#B6DC76]"
                        />
                      ) : null}

                      <Icon
                        className={`relative z-10 h-4 w-4 shrink-0 transition-transform duration-150 ${
                          active
                            ? "text-[#B6DC76]"
                            : "text-[#49A078] group-hover:text-[#B6DC76] group-hover:scale-105"
                        }`}
                      />

                      {!collapsed ? (
                        <span className="relative z-10 flex-1 truncate">
                          {item.label}
                        </span>
                      ) : null}

                      {count > 0 ? (
                        collapsed ? (
                          <span
                            aria-label={`${count} updates`}
                            className="relative z-10 -ml-2 -mt-4 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#B6DC76] px-1 text-[9px] font-bold text-[#172F28]"
                          >
                            {count > 99 ? "99+" : count}
                          </span>
                        ) : (
                          <span
                            className={`relative z-10 inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${getBadgeStyle(
                              item.badgeTone
                            )}`}
                          >
                            {count > 99 ? "99+" : count}
                          </span>
                        )
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Profile, Settings & Logout */}
        <div className="relative z-10 border-t border-white/10 p-3.5 space-y-2 bg-[#0F201B]/65">
          {user ? (
            collapsed ? (
              <div
                title={`${user.full_name} • ${user.organization_name} (${accountTypeLabel})`}
                className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-[#245443] text-xs font-bold text-[#B6DC76]"
              >
                {initials}
              </div>
            ) : (
              <div className="rounded-2xl border border-white/12 bg-[#245443]/45 p-3 space-y-1.5">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#B6DC76] text-xs font-bold text-[#172F28] shadow-xs">
                    {initials}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-white">
                      {user.organization_name}
                    </div>
                    <div className="truncate text-[10px] text-[#F5F3EA]/75">
                      {user.full_name}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-1.5 text-[10px]">
                  <span className="inline-flex items-center gap-1 font-medium text-[#B6DC76]/95 truncate">
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                    <span className="truncate">{accountTypeLabel}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#F5F3EA]/70 truncate">
                    <MapPin className="h-3 w-3 shrink-0 text-[#49A078]" />
                    <span className="truncate">{user.location?.city || "India"}</span>
                  </span>
                </div>
              </div>
            )
          ) : null}

          <div className={`grid gap-1.5 ${collapsed ? "grid-cols-1" : "grid-cols-2"}`}>
            <button
              type="button"
              onClick={handleSettingsClick}
              title="Settings"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-2.5 py-2 text-xs font-medium text-[#F5F3EA]/90 hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5 text-[#49A078]" />
              {!collapsed ? <span>Settings</span> : null}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign Out"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/6 px-2.5 py-2 text-xs font-semibold text-[#F5F3EA] hover:bg-white/14 transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5 text-[#B6DC76]" />
              {!collapsed ? <span>Logout</span> : null}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area on Standardized Warm Ivory Canvas */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Header Bar with Breadcrumb & Notifications */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#E3DFD0] bg-[#F5F3EA]/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#D8D3C2] bg-white text-[#172F28] shadow-2xs cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>

            <Link
              href={rootHref}
              className="flex items-center gap-2 lg:hidden min-w-0"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#172F28] text-[#B6DC76]">
                <Leaf className="h-4 w-4" />
              </span>
              <span className="text-sm font-bold text-[#172F28] truncate">
                {currentNav?.label || rootLabel}
              </span>
            </Link>

            <nav
              aria-label="Breadcrumb"
              className="hidden lg:flex items-center gap-2 text-xs min-w-0"
            >
              <Link
                href={rootHref}
                className="font-medium text-[#52635B] hover:text-[#172F28] transition-colors"
              >
                {rootLabel}
              </Link>
              <span className="text-[#52635B]/50">/</span>
              <span className="font-semibold text-[#172F28] truncate">
                {currentNav?.label || rootLabel}
              </span>
              <span className="ml-2 hidden xl:inline-flex items-center gap-1.5 rounded-full border border-[#49A078]/30 bg-white/85 px-2.5 py-0.5 text-[11px] font-semibold text-[#245443]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#49A078] motion-safe:animate-ping" />
                Live Network
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {headerActions}
            {user ? (
              <div className="flex items-center gap-2.5">
                <NotificationBell />
                <div className="hidden sm:block text-right">
                  <div className="text-xs font-semibold text-[#172F28]">
                    {user.full_name}
                  </div>
                  <div className="text-[11px] text-[#52635B]">
                    {accountTypeLabel}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 overflow-x-clip px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-10">
          {children}
        </main>

        <footer className="hidden lg:block border-t border-[#E3DFD0] bg-[#FAF8F2]/80">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-8 py-3.5 text-xs text-[#52635B]">
            <span>
              <strong className="text-[#172F28]">SurplusConnect AI</strong> —{" "}
              {portalSubtitle}
            </span>
            <span>{footerSubtitle}</span>
          </div>
        </footer>
      </div>

      {/* Standardized Responsive Mobile Navigation Drawer */}
      <dialog
        ref={drawerRef}
        aria-labelledby={drawerTitleId}
        className="sc-drawer bg-[#172F28] text-[#F5F3EA]"
      >
        <div className="flex h-full flex-col justify-between bg-gradient-to-b from-[#172F28] to-[#0F201B] p-4 text-[#F5F3EA]">
          <div className="space-y-4 overflow-y-auto pr-1">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#245443] text-[#B6DC76]">
                  <Leaf className="h-4 w-4" />
                </span>
                <div>
                  <span id={drawerTitleId} className="block text-sm font-bold text-white">
                    SurplusConnect AI
                  </span>
                  <span className="block text-[10px] text-[#B6DC76]/85 uppercase tracking-wider">
                    {portalSubtitle}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1 text-[#F5F3EA]/70 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {groups.map((group) => (
              <div key={group.heading} className="space-y-1.5">
                <div className="px-2 text-[10px] font-semibold uppercase tracking-widest text-[#8CB39F]">
                  {group.heading}
                </div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  const count = item.badgeKey ? badgeCounts[item.badgeKey] || 0 : 0;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setDrawerOpen(false)}
                      className={`flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium ${
                        active
                          ? "bg-[#245443] text-white ring-1 ring-[#B6DC76]/40"
                          : "text-[#F5F3EA]/80 hover:bg-white/10"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? "text-[#B6DC76]" : "text-[#49A078]"
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {count > 0 ? (
                        <span
                          className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${getBadgeStyle(
                            item.badgeTone
                          )}`}
                        >
                          {count}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="border-t border-white/10 pt-3 space-y-2.5">
            {user ? (
              <div className="rounded-xl border border-white/10 bg-[#245443]/40 px-3 py-2 text-xs">
                <div className="font-semibold text-white truncate">
                  {user.organization_name}
                </div>
                <div className="text-[11px] text-[#B6DC76]/85">
                  {user.full_name} • {accountTypeLabel}
                </div>
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleSettingsClick}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Settings className="h-4 w-4 text-[#49A078]" />
                Settings
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                <LogOut className="h-4 w-4 text-[#B6DC76]" />
                Logout
              </button>
            </div>
          </div>
        </div>
      </dialog>

      {/* Mobile Bottom Quick Bar + More Drawer Trigger */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed bottom-0 inset-x-0 z-30 flex lg:hidden border-t border-[#D8D3C2] bg-[#FAF8F2]/95 backdrop-blur-md"
      >
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          const count = item.badgeKey ? badgeCounts[item.badgeKey] || 0 : 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex-1 flex flex-col items-center justify-center py-2 text-[10px] font-semibold ${
                active ? "text-[#172F28]" : "text-[#52635B]"
              }`}
            >
              <Icon className={`h-4 w-4 mb-0.5 ${active ? "text-[#245443]" : ""}`} />
              <span className="truncate max-w-[68px]">{item.shortLabel}</span>
              {count > 0 ? (
                <span className="absolute top-1.5 right-3 h-2 w-2 rounded-full bg-[#245443]" />
              ) : null}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex-1 flex flex-col items-center justify-center py-2 text-[10px] font-semibold text-[#52635B] cursor-pointer"
        >
          <Menu className="h-4 w-4 mb-0.5" />
          <span>More</span>
        </button>
      </nav>

      {/* Account & Location Settings Quick Dialog (when route doesn't have dedicated settings page) */}
      <ModalDialog
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        title="Account & Location Settings"
        subtitle={`${user?.organization_name || ""} • ${accountTypeLabel}`}
      >
        {user ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#DFDAC8] bg-[#FAF8F2] p-3.5">
              <div>
                <span className="text-[#52635B] block">Contact Person</span>
                <strong className="text-[#172F28]">{user.full_name}</strong>
              </div>
              <div>
                <span className="text-[#52635B] block">Email</span>
                <strong className="text-[#172F28] break-all">{user.email}</strong>
              </div>
              <div>
                <span className="text-[#52635B] block">Verification Status</span>
                <strong className="text-[#245443]">
                  {user.verified ? "Verified Partner" : "Pending Verification"}
                </strong>
              </div>
              <div>
                <span className="text-[#52635B] block">City / Region</span>
                <strong className="text-[#172F28]">
                  {user.location?.city || "Not set"}
                </strong>
              </div>
            </div>

            <div className="rounded-xl border border-[#DFDAC8] bg-white p-3.5 space-y-2">
              <div className="font-semibold text-[#172F28]">
                Registered Operating Address
              </div>
              <p className="text-[#52635B]">
                {user.location?.address || "No street address set"}
                {user.location?.pin_code ? ` • PIN ${user.location.pin_code}` : ""}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSettingsModalOpen(false);
                  setLocationPickerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#172F28] px-3.5 py-2 font-semibold text-[#B6DC76] hover:bg-[#245443] cursor-pointer"
              >
                <MapPin className="h-3.5 w-3.5" />
                Update Location on Map
              </button>
            </div>
          </div>
        ) : null}
      </ModalDialog>

      <LocationPickerModal
        open={locationPickerOpen}
        onClose={() => setLocationPickerOpen(false)}
        initialLocation={user?.location}
        persistToAccount={true}
        onSaved={async () => {
          await refreshUser();
        }}
      />
    </div>
  );
}

