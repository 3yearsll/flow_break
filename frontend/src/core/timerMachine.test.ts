import { describe, expect, it } from "vitest";
import { defaultSettings } from "./settings";
import {
  cancelFocus,
  createTimerRuntime,
  finishBreak,
  formatRemainingTime,
  getTimerSnapshot,
  markPreLockNotified,
  pauseFocus,
  resumeFocus,
  startBreak,
  startFocus,
} from "./timerMachine";

describe("timerMachine", () => {
  it("does not show an extra second when the snapshot clock is slightly behind start", () => {
    const settings = { ...defaultSettings, workDurationMinutes: 1 };
    const started = startFocus(createTimerRuntime(), settings, 1_000);
    const snapshot = getTimerSnapshot(started, settings, 999);

    expect(snapshot.remainingMs).toBe(60_000);
    expect(formatRemainingTime(snapshot.remainingMs)).toBe("1:00");
  });

  it("starts, pauses, and resumes a focus session using timestamps", () => {
    const started = startFocus(createTimerRuntime(), defaultSettings, 1_000);
    const paused = pauseFocus(started, 61_000);
    const pausedSnapshot = getTimerSnapshot(paused, defaultSettings, 61_000);

    expect(pausedSnapshot.status).toBe("paused");
    expect(pausedSnapshot.remainingMs).toBe(59 * 60_000);

    const resumed = resumeFocus(paused, 121_000);
    const resumedSnapshot = getTimerSnapshot(resumed, defaultSettings, 181_000);

    expect(resumedSnapshot.status).toBe("focusing");
    expect(resumedSnapshot.remainingMs).toBe(58 * 60_000);
  });

  it("marks pre-lock once and creates a break session", () => {
    const focusing = startFocus(createTimerRuntime(), defaultSettings, 0);
    const preLock = markPreLockNotified(focusing);
    const locked = startBreak(preLock, defaultSettings, "zen", null, null, null, 60 * 60_000);

    expect(preLock.status).toBe("pre-lock");
    expect(preLock.preLockNotified).toBe(true);
    expect(locked.status).toBe("locked");
    expect(locked.breakSession?.durationMs).toBe(5 * 60_000);
  });

  it("finishes a break back to idle", () => {
    const locked = startBreak(createTimerRuntime(), defaultSettings, "zen", null, null, null, 0);
    const idle = finishBreak(locked);

    expect(idle.status).toBe("idle");
    expect(idle.breakSession).toBeNull();
  });

  it("cancels an active focus session without creating a break", () => {
    const focusing = startFocus(createTimerRuntime(), defaultSettings, 1_000);
    const idle = cancelFocus(focusing);

    expect(idle.status).toBe("idle");
    expect(idle.focusEndsAt).toBeNull();
    expect(idle.breakSession).toBeNull();
  });
});
