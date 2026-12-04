"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { usePathname } from "next/navigation";
import {
  fetchReminders,
  getToken,
  ReminderItem,
  updateReminder,
} from "@/lib/api";
import { ensureUtcIso, formatLocalDateTime } from "@/lib/datetime";

const FIRED_STORAGE_KEY = "dp_fired_reminders_v1";

function getFiredSet(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(FIRED_STORAGE_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function markFired(key: string) {
  if (typeof window === "undefined") return;
  try {
    const set = getFiredSet();
    set.add(key);
    // Keep last 100 entries so localStorage stays tiny
    const arr = Array.from(set).slice(-100);
    localStorage.setItem(FIRED_STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // ignore storage errors
  }
}

function playGentleChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.15, now + i * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.38);
    });
  } catch {
    // autoplay blocked before user interaction
  }
}

export default function ReminderNotifier() {
  const pathname = usePathname();
  const [activeAlert, setActiveAlert] = useState<ReminderItem | null>(null);
  const [snoozing, setSnoozing] = useState(false);
  const remindersRef = useRef<ReminderItem[]>([]);

  const syncReminders = useCallback(async () => {
    if (pathname === "/login") return;
    const token = getToken();
    if (!token) return;
    try {
      const data = await fetchReminders(true);
      remindersRef.current = data;
    } catch {
      // silent background poll
    }
  }, [pathname]);

  // Initial load + 60s background refresh + instant refresh on local changes
  useEffect(() => {
    if (pathname === "/login") return;
    syncReminders();
    const refreshTimer = setInterval(syncReminders, 60_000);
    const onUpdated = () => syncReminders();
    window.addEventListener("reminders:updated", onUpdated);
    return () => {
      clearInterval(refreshTimer);
      window.removeEventListener("reminders:updated", onUpdated);
    };
  }, [pathname, syncReminders]);

  // Check every 5s whether any active reminder just reached its exact due time
  useEffect(() => {
    if (pathname === "/login") return;

    const checkDue = () => {
      const now = Date.now();
      const fired = getFiredSet();

      for (const rem of remindersRef.current) {
        if (!rem.is_active) continue;
        const dueMs = new Date(ensureUtcIso(rem.due_time)).getTime();
        if (Number.isNaN(dueMs)) continue;

        const diff = now - dueMs;
        // Fire only when due time has arrived (0 <= diff < 5 minutes)
        if (diff >= 0 && diff < 5 * 60_000) {
          const fireKey = `${rem.id}:${rem.due_time}`;
          if (fired.has(fireKey)) continue;

          markFired(fireKey);
          setActiveAlert(rem);
          playGentleChime();

          if (
            typeof window !== "undefined" &&
            "Notification" in window &&
            Notification.permission === "granted"
          ) {
            new Notification(`⏰ ${rem.title}`, {
              body: rem.description || "Reminder is due now!",
              tag: fireKey,
              requireInteraction: true,
            });
          }
          break;
        }
      }
    };

    const tick = setInterval(checkDue, 5_000);
    return () => clearInterval(tick);
  }, [pathname]);

  const handleSnooze10m = async () => {
    if (!activeAlert) return;
    setSnoozing(true);
    try {
      const nextDue = new Date(Date.now() + 10 * 60_000).toISOString();
      await updateReminder(activeAlert.id, { due_time: nextDue, is_active: true });
      window.dispatchEvent(new Event("reminders:updated"));
      setActiveAlert(null);
    } catch {
      setActiveAlert(null);
    } finally {
      setSnoozing(false);
    }
  };

  if (!activeAlert || pathname === "/login") return null;

  const { formatted } = formatLocalDateTime(activeAlert.due_time);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
      <div className="bg-zinc-900 border-2 border-indigo-500 rounded-3xl w-full max-w-md p-6 sm:p-8 space-y-5 shadow-[0_0_50px_rgba(99,102,241,0.35)] text-center">
        <div className="w-16 h-16 rounded-2xl bg-indigo-600/20 border border-indigo-500/50 flex items-center justify-center text-4xl mx-auto animate-bounce">
          ⏰
        </div>

        <div className="space-y-2">
          <span className="text-[11px] font-bold uppercase tracking-widest text-indigo-400">
            Reminder Due Now
          </span>
          <h2 className="text-2xl font-extrabold text-zinc-100 break-words">
            {activeAlert.title}
          </h2>
          {activeAlert.description && (
            <p className="text-sm text-zinc-400 leading-relaxed">
              {activeAlert.description}
            </p>
          )}
          <p className="text-xs text-zinc-500 pt-1">{formatted}</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            onClick={handleSnooze10m}
            disabled={snoozing}
            className="flex-1 py-3 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-sm font-semibold text-zinc-200 transition disabled:opacity-50"
          >
            {snoozing ? "Snoozing…" : "😴 Snooze 10m"}
          </button>
          <button
            onClick={() => setActiveAlert(null)}
            className="flex-1 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold text-white transition shadow-lg shadow-indigo-600/30"
          >
            ✓ Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
