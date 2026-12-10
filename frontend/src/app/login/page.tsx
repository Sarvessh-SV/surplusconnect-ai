"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Leaf } from "lucide-react";
import { useAuth, ROLE_DASHBOARD_PATH } from "@/lib/auth-context";
import { ROLE_PORTALS } from "@/lib/roles";
import { BusinessAmbientBackdrop } from "@/components/business/BusinessAmbientBackdrop";
import { Button, Card } from "@/components/ui/primitives";

export default function LoginIndexPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) {
      router.replace(ROLE_DASHBOARD_PATH[user.role]);
    }
  }, [loading, user, router]);

  return (
    <div className="relative min-h-screen flex flex-col bg-[#F5F3EA] text-[#172F28]">
      <BusinessAmbientBackdrop />

      <header className="relative z-10 border-b border-[#245443]/40 bg-[#172F28] text-white shadow-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#245443] ring-1 ring-[#B6DC76]/45">
              <Leaf className="h-5 w-5 text-[#B6DC76]" />
            </span>
            <span className="text-base font-bold text-white">
              SurplusConnect AI
            </span>
          </Link>
          <Link href="/register">
            <Button
              size="sm"
              className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]"
            >
              Get Started
            </Button>
          </Link>
        </div>
      </header>

      <div className="relative z-10 mx-auto max-w-3xl w-full flex-1 px-4 py-12 sm:px-6">
        <Card className="border-[#DFDAC8] bg-white p-6 sm:p-8 space-y-5 shadow-md">
          <div>
            <span className="inline-flex rounded-full bg-[#EAF4D9] px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#245443]">
              Unified Sign In
            </span>
            <h1 className="mt-2 sc-page-title text-[#172F28]">
              Choose Your Sign-In Portal
            </h1>
            <p className="mt-1 text-sm text-[#52635B]">
              Select your organization role to open your dedicated workspace.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {ROLE_PORTALS.map((portal) => (
              <Link
                key={portal.slug}
                href={portal.loginPath}
                className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-[#DFDAC8] bg-[#FAF8F2] px-4 py-3.5 hover:border-[#49A078] hover:bg-white transition-all"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#172F28] truncate">
                    {portal.title}
                  </div>
                  <div className="text-xs text-[#52635B] mt-0.5 line-clamp-2">
                    {portal.description}
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-[#49A078] shrink-0" />
              </Link>
            ))}
          </div>

          <div className="pt-2">
            <Link href="/">
              <Button variant="outline" size="sm">
                Back to Home
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
