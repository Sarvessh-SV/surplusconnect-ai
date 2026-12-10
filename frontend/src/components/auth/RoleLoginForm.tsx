"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Eye,
  EyeOff,
  HandCoins,
  HeartHandshake,
  Leaf,
  Lock,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { ApiError } from "@/lib/api";
import { useAuth, ROLE_DASHBOARD_PATH } from "@/lib/auth-context";
import type { RolePortalMeta, RoleSlug } from "@/lib/roles";
import { BusinessAmbientBackdrop } from "@/components/business/BusinessAmbientBackdrop";
import { Button, Card } from "@/components/ui/primitives";

const ROLE_ICONS: Record<RoleSlug, React.ComponentType<{ className?: string }>> = {
  business: Building2,
  organization: HeartHandshake,
  delivery: Truck,
  sponsor: HandCoins,
  admin: ShieldCheck,
};

export function RoleLoginForm({ portal }: { portal: RolePortalMeta }) {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const Icon = ROLE_ICONS[portal.slug];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const user = await login(email.trim(), password, portal.role);
      router.push(ROLE_DASHBOARD_PATH[user.role]);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Unable to sign in. Please verify your credentials and try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col bg-[#F5F3EA] text-[#172F28]">
      <BusinessAmbientBackdrop />

      <header className="relative z-10 border-b border-[#245443]/40 bg-[#172F28] text-white shadow-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#245443] ring-1 ring-[#B6DC76]/45">
              <Leaf className="h-5 w-5 text-[#B6DC76]" />
            </span>
            <div>
              <span className="block text-sm font-bold tracking-tight text-white">
                SurplusConnect AI
              </span>
              <span className="block text-[10px] font-medium uppercase tracking-widest text-[#B6DC76]/85">
                {portal.title}
              </span>
            </div>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B6DC76] hover:text-white transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home</span>
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
        <Card className="overflow-hidden border-[#DFDAC8] bg-white p-0 shadow-md">
          <div className="bg-gradient-to-br from-[#172F28] via-[#1C3B31] to-[#245443] px-6 py-5 text-white">
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#B6DC76]/20 text-[#B6DC76] ring-1 ring-[#B6DC76]/40">
                <Icon className="h-5 w-5" />
              </span>
              <span className="rounded-full border border-white/15 bg-white/10 px-3 py-0.5 text-[11px] font-semibold text-[#B6DC76]">
                {portal.title}
              </span>
            </div>
            <h1 className="mt-3 text-xl font-bold tracking-tight text-white">
              Sign in as {portal.shortTitle}
            </h1>
            <p className="mt-1 text-xs text-[#F5F3EA]/80 leading-relaxed">
              {portal.portalSubtitle}
            </p>
          </div>

          <div className="p-6 sm:p-7 space-y-5">
            {errorMsg ? (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
              >
                {errorMsg}
              </div>
            ) : null}

            <form onSubmit={handleSubmit} method="POST" className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-bold text-[#172F28] mb-1.5"
                >
                  Email Address
                </label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="name@organization.org"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white px-3.5 text-sm text-[#172F28]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-bold text-[#172F28]"
                  >
                    Password
                  </label>
                  <Link
                    href={`/forgot-password?role=${portal.slug}`}
                    className="text-xs font-semibold text-[#245443] hover:text-[#172F28] transition-colors"
                  >
                    Forgot Password?
                  </Link>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-[#DFDAC8] bg-white py-2.5 pl-3.5 pr-11 text-sm text-[#172F28]"
                  />
                  <button
                    type="button"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-[#52635B] hover:text-[#172F28] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                className="w-full bg-[#172F28] text-white hover:bg-[#245443]"
                size="lg"
                disabled={submitting}
              >
                <Lock className="h-4 w-4 text-[#B6DC76]" />
                {submitting ? "Verifying credentials..." : "Sign In"}
              </Button>
            </form>

            <div className="border-t border-[#E3DFD0] pt-4 text-center space-y-3">
              {portal.allowRegistration && portal.registerPath ? (
                <p className="text-xs text-[#52635B]">
                  New to SurplusConnect AI?{" "}
                  <Link
                    href={portal.registerPath}
                    className="font-bold text-[#245443] hover:text-[#172F28] transition-colors"
                  >
                    Create Account
                  </Link>
                </p>
              ) : (
                <p className="text-xs text-[#52635B] leading-relaxed">
                  Administrator accounts are strictly provisioned by an authorized
                  platform administrator and cannot be self-registered.
                </p>
              )}
              <div>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#245443] hover:text-[#172F28] transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>All Sign-In Portals</span>
                </Link>
              </div>
            </div>
          </div>
        </Card>
      </main>
    </div>
  );
}
