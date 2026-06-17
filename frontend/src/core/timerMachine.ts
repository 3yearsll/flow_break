import { durationMinutesToMs } from "./settings";
import type { BreakSession, FlowBreakSettings, SelectedRewardMode, TimerSnapshot, TimerStatus } from "./types";

export interface TimerRuntime {
  status: TimerStatus;
  focusEndsAt: number | null;
  pausedRemainingMs: number | null;
  breakSession: BreakSession | null;
  preLockNotified: boolean;
}

export function createTimerRuntime(): TimerRuntime {
  return {
    status: "idle",
    focusEndsAt: null,
    pausedRemainingMs: null,
    breakSession: null,
    preLockNotified: false,
  };
}

export function startFocus(runtime: TimerRuntime, settings: FlowBreakSettings, now = Date.now()): TimerRuntime {
  return {
    ...runtime,
    status: "focusing",
    focusEndsAt: now + durationMinutesToMs(settings.workDurationMinutes),
    pausedRemainingMs: null,
    breakSession: null,
    preLockNotified: false,
  };
}

export function pauseFocus(runtime: TimerRuntime, now = Date.now()): TimerRuntime {
  if (runtime.status !== "focusing" && runtime.status !== "pre-lock") {
    return runtime;
  }

  return {
    ...runtime,
    status: "paused",
    pausedRemainingMs: Math.max(0, (runtime.focusEndsAt ?? now) - now),
  };
}

export function resumeFocus(runtime: TimerRuntime, now = Date.now()): TimerRuntime {
  if (runtime.status !== "paused") {
    return runtime;
  }

  return {
    ...runtime,
    status: "focusing",
    focusEndsAt: now + (runtime.pausedRemainingMs ?? 0),
    pausedRemainingMs: null,
  };
}

export function cancelFocus(runtime: TimerRuntime): TimerRuntime {
  if (runtime.status !== "focusing" && runtime.status !== "paused" && runtime.status !== "pre-lock") {
    return runtime;
  }

  return {
    ...runtime,
    status: "idle",
    focusEndsAt: null,
    pausedRemainingMs: null,
    breakSession: null,
    preLockNotified: false,
  };
}

export function markPreLockNotified(runtime: TimerRuntime): TimerRuntime {
  if (runtime.status !== "focusing" && runtime.status !== "pre-lock") {
    return runtime;
  }

  return {
    ...runtime,
    status: "pre-lock",
    preLockNotified: true,
  };
}

export function startBreak(
  runtime: TimerRuntime,
  settings: FlowBreakSettings,
  rewardMode: SelectedRewardMode,
  imagePath: string | null,
  imageUrl: string | null,
  fallbackReason: string | null,
  now = Date.now(),
): TimerRuntime {
  const durationMs = durationMinutesToMs(settings.breakDurationMinutes);

  return {
    ...runtime,
    status: "locked",
    focusEndsAt: null,
    pausedRemainingMs: null,
    breakSession: {
      id: crypto.randomUUID(),
      startedAt: now,
      endsAt: now + durationMs,
      durationMs,
      rewardMode,
      imagePath,
      imageUrl,
      fallbackReason,
    },
    preLockNotified: false,
  };
}

export function finishBreak(runtime: TimerRuntime): TimerRuntime {
  return {
    ...runtime,
    status: "idle",
    focusEndsAt: null,
    pausedRemainingMs: null,
    breakSession: null,
    preLockNotified: false,
  };
}

export function getTimerSnapshot(runtime: TimerRuntime, settings: FlowBreakSettings, now = Date.now()): TimerSnapshot {
  const totalFocusMs = durationMinutesToMs(settings.workDurationMinutes);
  const totalBreakMs = durationMinutesToMs(settings.breakDurationMinutes);

  if (runtime.status === "locked" && runtime.breakSession) {
    const remainingMs = clampRemaining(runtime.breakSession.endsAt - now, totalBreakMs);
    return {
      status: "locked",
      now,
      remainingMs,
      totalMs: totalBreakMs,
      progress: toProgress(totalBreakMs - remainingMs, totalBreakMs),
      preLockNotified: runtime.preLockNotified,
    };
  }

  if (runtime.status === "paused") {
    const remainingMs = clampRemaining(runtime.pausedRemainingMs ?? totalFocusMs, totalFocusMs);
    return {
      status: "paused",
      now,
      remainingMs,
      totalMs: totalFocusMs,
      progress: toProgress(totalFocusMs - remainingMs, totalFocusMs),
      preLockNotified: runtime.preLockNotified,
    };
  }

  if ((runtime.status === "focusing" || runtime.status === "pre-lock") && runtime.focusEndsAt) {
    const remainingMs = clampRemaining(runtime.focusEndsAt - now, totalFocusMs);
    return {
      status: runtime.status,
      now,
      remainingMs,
      totalMs: totalFocusMs,
      progress: toProgress(totalFocusMs - remainingMs, totalFocusMs),
      preLockNotified: runtime.preLockNotified,
    };
  }

  return {
    status: runtime.status,
    now,
    remainingMs: 0,
    totalMs: runtime.status === "locked" ? totalBreakMs : totalFocusMs,
    progress: 0,
    preLockNotified: runtime.preLockNotified,
  };
}

export function shouldEnterPreLock(snapshot: TimerSnapshot, settings: FlowBreakSettings): boolean {
  return (
    snapshot.status === "focusing" &&
    !snapshot.preLockNotified &&
    snapshot.remainingMs > 0 &&
    snapshot.remainingMs <= durationMinutesToMs(settings.reminderLeadMinutes)
  );
}

export function formatRemainingTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1_000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function toProgress(elapsedMs: number, totalMs: number): number {
  if (totalMs <= 0) {
    return 1;
  }

  return Math.min(1, Math.max(0, elapsedMs / totalMs));
}

function clampRemaining(ms: number, totalMs: number): number {
  return Math.min(totalMs, Math.max(0, ms));
}
