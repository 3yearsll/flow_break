import type { BreakSession, FlowBreakSettings, TimerStatus } from "./types";
import type { TimerRuntime } from "./timerMachine";

const SETTINGS_KEY = "flowbreak.settings";
const BREAK_SESSION_KEY = "flowbreak.breakSession";
const TIMER_RUNTIME_KEY = "flowbreak.timerRuntime";
const BREAK_START_CLAIM_KEY = "flowbreak.breakStartClaim";

export interface BreakStartClaim {
  id: string;
  claimedAt: number;
  sourceStatus: TimerStatus;
  sourceFocusEndsAt: number | null;
}

export function writeCachedSettings(settings: FlowBreakSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function readCachedSettings(): Partial<FlowBreakSettings> | null {
  return readJson<Partial<FlowBreakSettings>>(SETTINGS_KEY);
}

export function writeBreakSession(session: BreakSession | null): void {
  if (!session) {
    localStorage.removeItem(BREAK_SESSION_KEY);
    return;
  }

  localStorage.setItem(BREAK_SESSION_KEY, JSON.stringify(session));
}

export function readBreakSession(): BreakSession | null {
  return readJson<BreakSession>(BREAK_SESSION_KEY);
}

export function writeTimerRuntime(runtime: TimerRuntime): void {
  localStorage.setItem(TIMER_RUNTIME_KEY, JSON.stringify(runtime));
}

export function readTimerRuntime(): TimerRuntime | null {
  return readJson<TimerRuntime>(TIMER_RUNTIME_KEY);
}

export function writeBreakStartClaim(claim: BreakStartClaim): void {
  localStorage.setItem(BREAK_START_CLAIM_KEY, JSON.stringify(claim));
}

export function readBreakStartClaim(): BreakStartClaim | null {
  return readJson<BreakStartClaim>(BREAK_START_CLAIM_KEY);
}

export function clearBreakStartClaim(): void {
  localStorage.removeItem(BREAK_START_CLAIM_KEY);
}

export function clearCachedBreakState(): void {
  localStorage.removeItem(BREAK_SESSION_KEY);
  localStorage.removeItem(TIMER_RUNTIME_KEY);
  localStorage.removeItem(BREAK_START_CLAIM_KEY);
}

function readJson<T>(key: string): T | null {
  const raw = localStorage.getItem(key);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    localStorage.removeItem(key);
    return null;
  }
}
