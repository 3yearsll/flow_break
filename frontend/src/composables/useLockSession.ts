import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { listen } from "@tauri-apps/api/event";
import { playTransitionChime } from "../core/chime";
import { defaultSettings, normalizeSettings } from "../core/settings";
import {
  clearBreakStartClaim,
  clearCachedBreakState,
  readBreakSession,
  readCachedSettings,
  readTimerRuntime,
  writeBreakSession,
  writeTimerRuntime,
} from "../core/storage";
import { createTimerRuntime, finishBreak, startFocus } from "../core/timerMachine";
import type { BreakSession, FlowBreakSettings } from "../core/types";
import {
  broadcastBreakFinished,
  broadcastBreakFinishedAndStartFocus,
  broadcastEmergencyUnlock,
  closeLockWindow,
  exitLockPresentation,
} from "./useNativeBridge";

function isActiveBreakSession(session: BreakSession | null, nowMs = Date.now()): boolean {
  return Boolean(session && session.endsAt > nowMs);
}

export function useLockSession() {
  const now = ref(Date.now());
  const settings = ref<FlowBreakSettings>(normalizeSettings(readCachedSettings() ?? defaultSettings));
  const session = ref<BreakSession | null>(readStoredBreakSession());
  const completedChimeSessionId = ref<string | null>(null);
  let timerHandle: number | undefined;
  let unlistenBreakSessionUpdated: (() => void) | null = null;

  const remainingMs = computed(() => Math.max(0, (session.value?.endsAt ?? now.value) - now.value));
  const breakComplete = computed(() => Boolean(session.value) && remainingMs.value <= 0);
  const progress = computed(() => {
    if (!session.value) {
      return 0;
    }

    return Math.min(1, Math.max(0, (now.value - session.value.startedAt) / session.value.durationMs));
  });

  async function emergencyUnlock(): Promise<void> {
    persistBreakEnd(false);
    await exitLockPresentation().catch(() => undefined);
    await broadcastEmergencyUnlock();
    await closeLockWindow().catch(() => undefined);
  }

  async function endCompletedBreak(): Promise<void> {
    if (!breakComplete.value) {
      return;
    }

    persistBreakEnd(false);
    await broadcastBreakFinished();
    await exitLockPresentation().catch(() => undefined);
    await closeLockWindow().catch(() => undefined);
  }

  async function startNextFocusAfterBreak(): Promise<void> {
    if (!breakComplete.value) {
      return;
    }

    const nextFocusEndsAt = persistBreakEnd(true);
    playFocusStartChime(nextFocusEndsAt);
    await broadcastBreakFinishedAndStartFocus();
    await exitLockPresentation().catch(() => undefined);
    await closeLockWindow().catch(() => undefined);
  }

  function persistBreakEnd(startNextFocus: boolean): number | null {
    settings.value = normalizeSettings(readCachedSettings() ?? settings.value);

    const currentRuntime = readTimerRuntime() ?? createTimerRuntime();
    const clearedRuntime = finishBreak(currentRuntime);
    const nextRuntime = startNextFocus ? startFocus(clearedRuntime, settings.value) : clearedRuntime;

    clearBreakStartClaim();
    writeTimerRuntime(nextRuntime);
    writeBreakSession(null);
    session.value = null;

    return nextRuntime.focusEndsAt;
  }

  function refreshSessionFromStorage(): void {
    settings.value = normalizeSettings(readCachedSettings() ?? settings.value);

    const storedSession = readStoredBreakSession();
    if (storedSession && isActiveBreakSession(storedSession, now.value)) {
      session.value = storedSession;
      if (completedChimeSessionId.value !== storedSession.id) {
        completedChimeSessionId.value = null;
      }
      return;
    }

    if (storedSession && completedChimeSessionId.value !== storedSession.id) {
      session.value = storedSession;
      completedChimeSessionId.value = storedSession.id;
      playChime(storedSession.id);
      return;
    }

    if (storedSession && completedChimeSessionId.value === storedSession.id) {
      session.value = storedSession;
      return;
    }

    if (session.value) {
      clearCachedBreakState();
      session.value = null;
      if (window.location.hash.startsWith("#/lock")) {
        window.location.hash = "#/";
      }
    }
  }

  onMounted(async () => {
    refreshSessionFromStorage();

    try {
      unlistenBreakSessionUpdated = await listen<BreakSession | null>("flowbreak:break-session-updated", (event) => {
        settings.value = normalizeSettings(readCachedSettings() ?? settings.value);
        session.value = event.payload;
        completedChimeSessionId.value = null;
        now.value = Date.now();
      });
    } catch {
      // Browser preview does not expose the Tauri event bridge.
    }

    timerHandle = window.setInterval(() => {
      refreshSessionFromStorage();
      now.value = Date.now();
    }, 250);
  });

  onBeforeUnmount(() => {
    if (timerHandle) {
      window.clearInterval(timerHandle);
    }

    unlistenBreakSessionUpdated?.();
  });
  function playChime(sessionId: string): void {
    if (settings.value.soundEnabled) {
      playTransitionChime("break-complete", sessionId);
    }
  }

  function playFocusStartChime(dedupeKey: string | number | null): void {
    if (settings.value.soundEnabled) {
      playTransitionChime("focus-start", dedupeKey);
    }
  }

  return {
    settings,
    session,
    remainingMs,
    breakComplete,
    progress,
    emergencyUnlock,
    endCompletedBreak,
    startNextFocusAfterBreak,
  };
}

function readStoredBreakSession(): BreakSession | null {
  return readBreakSession() ?? readTimerRuntime()?.breakSession ?? null;
}
