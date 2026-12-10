"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Bot, CheckCircle2, MapPin, Send, Sparkles } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import {
  Button,
  Card,
  EmptyState,
  StatusIndicator,
} from "@/components/ui/primitives";
import {
  BusinessErrorBanner,
  BusinessPageHero,
  BusinessPageTransition,
} from "@/components/business/BusinessPageComponents";
import { useOrganizationWorkspace } from "@/components/organization/OrganizationWorkspaceContext";

const ORG_SUGGESTIONS = [
  "Find suitable surplus for our organization",
  "Suggest nearby donors with available food",
  "Summarize my pending donation offers",
  "Explain urgent surplus availability",
];

export default function OrganizationAiAssistantPage() {
  const { allocations, errorMsg, refreshing, refresh } =
    useOrganizationWorkspace();
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [chatHistory, setChatHistory] = useState<
    Array<{ id: string; question: string; answer: string }>
  >([]);
  const [compatList, setCompatList] = useState<Array<Record<string, unknown>>>(
    []
  );
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getOrganizationCompatibility()
      .then((res) => setCompatList(res.items || []))
      .catch(() => setCompatList([]));
  }, []);

  const submitQuestion = async (prompt: string) => {
    const clean = prompt.trim();
    if (!clean) return;
    setAsking(true);
    setLocalError(null);
    try {
      const res = await api.chatAgent(clean);
      setChatHistory((prev) => [
        {
          id: `${Date.now()}`,
          question: clean,
          answer: res.response_text || res.answer || "Analysis ready.",
        },
        ...prev,
      ]);
      setQuestion("");
    } catch (err) {
      setLocalError(
        err instanceof ApiError ? err.message : "Unable to reach AI Assistant."
      );
    } finally {
      setAsking(false);
    }
  };

  return (
    <BusinessPageTransition>
      <BusinessPageHero
        eyebrow="Intelligent Help"
        title="AI Assistant"
        description="Ask plain questions to find suitable surplus, discover nearby donors, understand why matches fit your kitchen, and see compatible options."
        icon={Sparkles}
        imageSrc="/media/prepared-meals.jpg"
        imageAlt="AI surplus matching and donor recommendations"
        actions={
          <Link href="/dashboard/organization/surplus">
            <Button className="bg-[#B6DC76] text-[#172F28] hover:bg-[#c5e58d]">
              <MapPin className="h-4 w-4" />
              Find Surplus Map
            </Button>
          </Link>
        }
      />

      <BusinessErrorBanner
        message={localError || errorMsg}
        onRetry={() => refresh()}
        retrying={refreshing}
      />

      <Card className="border-[#DFDAC8] bg-white space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#172F28] text-[#B6DC76]">
            <Bot className="h-5 w-5" />
          </span>
          <div>
            <h2 className="sc-section-title">Ask for Surplus Recommendations</h2>
            <p className="text-xs text-[#52635B]">
              Responses are verified live against available donor listings, storage requirements, and your capacity.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(question);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about available refrigerated surplus, donor distances, or urgent batches..."
            className="min-h-11 flex-1 rounded-xl border border-[#DFDAC8] bg-[#FAF8F2] px-4 text-sm text-[#172F28]"
          />
          <Button type="submit" size="lg" disabled={asking || !question.trim()}>
            <Send className="h-4 w-4" />
            {asking ? "Checking..." : "Ask AI"}
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[#52635B]">Try asking:</span>
          {ORG_SUGGESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={asking}
              onClick={() => void submitQuestion(q)}
              className="rounded-full border border-[#DFDAC8] bg-[#FAF8F2] px-3 py-1.5 text-xs font-medium text-[#245443] hover:border-[#49A078] hover:bg-[#EAF4D9]/70 transition-colors cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>

        {chatHistory.length > 0 ? (
          <div className="space-y-3 pt-1">
            {chatHistory.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-[#CFE0D5] bg-[#EAF4D9]/35 p-4 space-y-2"
              >
                <div className="text-xs font-semibold text-[#245443]">
                  You asked: &ldquo;{item.question}&rdquo;
                </div>
                <p className="text-sm text-[#172F28] whitespace-pre-line leading-relaxed">
                  {item.answer}
                </p>
              </div>
            ))}
          </div>
        ) : null}
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6 border-[#DFDAC8] bg-white space-y-3">
          <h2 className="sc-section-title">Food Compatibility Assessment</h2>
          {compatList.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="No Active Lots Checked Yet"
              description="Update your dietary and storage profile under Community Demand & Stock to see per-lot compatibility checks."
            />
          ) : (
            <div className="space-y-2.5">
              {compatList.slice(0, 6).map((c, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-[#DFDAC8] bg-[#FAF8F2] p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-[#172F28] truncate">
                      {String(c.title || "Surplus Batch")}
                    </strong>
                    <StatusIndicator
                      label={c.compatible ? "Compatible" : "Check Fit"}
                      tone={c.compatible ? "success" : "warning"}
                    />
                  </div>
                  <p className="text-[#52635B]">
                    {String(
                      c.reason ||
                        (Array.isArray(c.reasons) ? c.reasons.join("; ") : "") ||
                        "Evaluated against storage & safety rules."
                    )}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-6 border-[#DFDAC8] bg-white space-y-3">
          <h2 className="sc-section-title">Why Matches Were Selected</h2>
          {allocations.length === 0 ? (
            <EmptyState
              icon={Sparkles}
              title="No Match Explanations Yet"
              description="Matching criteria and proximity explanations appear once surplus batches are matched to your organization."
            />
          ) : (
            <div className="space-y-2.5">
              {allocations.slice(0, 5).map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-[#DFDAC8] bg-[#FAF8F2] p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-[#172F28] truncate">
                      {a.inventory_title} ({a.allocated_kg} kg)
                    </strong>
                    <span className="rounded-lg bg-[#172F28] px-2 py-0.5 text-[10px] font-semibold text-[#B6DC76]">
                      Score {a.match_score}/100
                    </span>
                  </div>
                  <p className="text-[#52635B]">{a.match_rationale}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </BusinessPageTransition>
  );
}

