"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, CircleDot } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { NotificationRecord } from "@/lib/types";
import { Button } from "@/components/ui/primitives";

export function NotificationBell() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.listNotifications();
      setItems(res.items || []);
      setUnreadCount(res.unread_count || 0);
    } catch {
      // Ignore silent polling errors while re-authenticating or restarting
    }
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    void refresh();
    const id = setInterval(() => void refresh(), 25000);

    let es: EventSource | null = null;
    if (typeof window !== "undefined" && typeof EventSource !== "undefined") {
      try {
        es = new EventSource(api.getEventStreamUrl());
        es.addEventListener("domain_event", (ev) => {
          void refresh();
          try {
            const detail = JSON.parse((ev as MessageEvent).data);
            window.dispatchEvent(new CustomEvent("sc:domain-event", { detail }));
          } catch {
            // Ignore malformed SSE frame
          }
        });
      } catch {
        // Fallback cleanly to interval polling if EventSource unavailable
      }
    }

    return () => {
      clearInterval(id);
      if (es) es.close();
    };
  }, [authLoading, user, refresh]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const handleOpenItem = async (item: NotificationRecord) => {
    if (!item.read) {
      try {
        await api.markNotificationRead(item.id);
        setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // Ignore read update error
      }
    }
    setOpen(false);
    if (item.link_path) {
      router.push(item.link_path);
    }
  };

  const handleMarkAll = async () => {
    try {
      await api.markAllNotificationsRead();
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {
      // Ignore error
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void refresh();
        }}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        aria-expanded={open}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-white text-forest hover:bg-mint-soft/70 transition-colors cursor-pointer"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 ? (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="region"
          aria-label="Notification center"
          className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-border-subtle bg-white shadow-xl z-40 overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
            <div>
              <h3 className="text-xs font-bold text-forest">Notifications</h3>
              <p className="text-[11px] text-ink-muted">
                {unreadCount} unread update{unreadCount === 1 ? "" : "s"}
              </p>
            </div>
            {unreadCount > 0 ? (
              <Button size="sm" variant="ghost" onClick={handleMarkAll}>
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </Button>
            ) : null}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-border-subtle">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-ink-muted">
                No notifications yet. Activity on requests, matches, deliveries, and payments appears here.
              </div>
            ) : (
              items.slice(0, 15).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleOpenItem(item)}
                  className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors cursor-pointer ${
                    item.read ? "bg-white hover:bg-canvas/70" : "bg-mint-soft/35 hover:bg-mint-soft/60"
                  }`}
                >
                  <CircleDot
                    className={`h-3.5 w-3.5 shrink-0 mt-1 ${
                      item.read ? "text-ink-muted/40" : "text-emerald"
                    }`}
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-semibold text-forest truncate">{item.title}</div>
                    <p className="text-[11px] text-ink-muted leading-snug line-clamp-2">
                      {item.message}
                    </p>
                    <div className="text-[10px] text-ink-muted/80">
                      {new Date(item.created_at).toLocaleString()}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

