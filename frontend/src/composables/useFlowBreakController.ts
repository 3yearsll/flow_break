import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { playTransitionChime } from "../core/chime";
import { defaultSettings, normalizeSettings } from "../core/settings";
import { pickRandomPhoto, selectRewardMode } from "../core/rewardMode";
import {
  clearBreakStartClaim,
  clearCachedBreakState,
  readBreakStartClaim,
  readCachedSettings,
  readTimerRuntime,
  writeBreakSession,
  writeBreakStartClaim,
  writeCachedSettings,
  writeTimerRuntime,
  type BreakStartClaim,
} from "../core/storage";
import {
  cancelFocus,
  createTimerRuntime,
  finishBreak,
  formatRemainingTime,
  getTimerSnapshot,
  markPreLockNotified,
  pauseFocus,
  resumeFocus,
  shouldEnterPreLock,
  startBreak,
  startFocus,
  type TimerRuntime,
} from "../core/timerMachine";
import type { BreakSession, FlowBreakSettings, PermissionStatusSummary, TimerSnapshot, TrayCommandPayload } from "../core/types";
import {
  broadcastBreakSessionUpdated,
  closeLockWindow,
  choosePhotoDirectory,
  enterLockPresentation,
  exitLockPresentation,
  loadNativeSettings,
  notifyPreLock,
  openSettingsWindow,
  quitApp,
  saveNativeSettings,
  scanPhotoDirectory,
  setTrayTitle,
  showLockWindow,
  toAssetUrl,
} from "./useNativeBridge";
import { applyAppearanceSettings, watchSystemAppearance } from "./useAppearance";

export interface FlowBreakController {
  settings: typeof settings;
  runtime: typeof runtime;
  snapshot: typeof snapshot;
  breakSession: typeof breakSession;
  permissionStatus: typeof permissionStatus;
  formattedRemaining: typeof formattedRemaining;
  statusLabel: typeof statusLabel;
  start: () => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  cancel: () => Promise<void>;
  startBreakNow: () => Promise<void>;
  completeBreak: () => Promise<void>;
  openSettings: () => Promise<void>;
  quit: () => Promise<void>;
  saveSettings: (nextSettings: FlowBreakSettings) => Promise<void>;
  chooseAndSavePhotoDirectory: () => Promise<void>;
}

const settings = ref<FlowBreakSettings>(normalizeSettings(readCachedSettings() ?? defaultSettings));
const runtime = ref<TimerRuntime>(readTimerRuntime() ?? createTimerRuntime());
const now = ref(Date.now());
const permissionStatus = ref<PermissionStatusSummary>({
  notifications: "unknown",
  photoLibrary: settings.value.photoDirectory ? "ready" : "not-selected",
});

let timerHandle: number | undefined;
let lastTrayTitle: string | null = null;

const BREAK_START_CLAIM_TTL_MS = 120_000;
const PENDING_MEMORY_FALLBACK = "Preparing your photo library...";
const EMPTY_MEMORY_FALLBACK = "No readable image was found. Showing the built-in darkroom plate.";

const snapshot = computed<TimerSnapshot>(() => getTimerSnapshot(runtime.value, settings.value, now.value));
const breakSession = computed<BreakSession | null>(() => runtime.value.breakSession);
const formattedRemaining = computed(() => formatRemainingTime(snapshot.value.remainingMs));
const statusLabel = computed(() => {
  switch (snapshot.value.status) {
    case "focusing":
      return "Focusing";
    case "paused":
      return "Paused";
    case "pre-lock":
      return "Prepare";
    case "locked":
      return "Break";
    case "unlocked":
      return "Unlocked";
    default:
      return "Idle";
  }
});

function isActiveBreakSession(session: BreakSession | null, nowMs = Date.now()): session is BreakSession {
  return Boolean(session && session.endsAt > nowMs);
}

function claimBreakStart(sourceRuntime: TimerRuntime): BreakStartClaim | null {
  const claimedAt = Date.now();
  const existingClaim = readBreakStartClaim();

  if (existingClaim && claimedAt - existingClaim.claimedAt < BREAK_START_CLAIM_TTL_MS) {
    return null;
  }

  const claim: BreakStartClaim = {
    id: createClaimId(),
    claimedAt,
    sourceStatus: sourceRuntime.status,
    sourceFocusEndsAt: sourceRuntime.focusEndsAt,
  };

  writeBreakStartClaim(claim);

  return readBreakStartClaim()?.id === claim.id ? claim : null;
}

function isCurrentBreakStartClaim(claim: BreakStartClaim): boolean {
  return readBreakStartClaim()?.id === claim.id;
}

function clearBreakStartClaimIfCurrent(claim: BreakStartClaim): void {
  if (isCurrentBreakStartClaim(claim)) {
    clearBreakStartClaim();
  }
}

function matchesBreakStartSource(currentRuntime: TimerRuntime, claim: BreakStartClaim): boolean {
  return (
    currentRuntime.status === claim.sourceStatus &&
    currentRuntime.focusEndsAt === claim.sourceFocusEndsAt &&
    !currentRuntime.breakSession
  );
}

function createClaimId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useFlowBreakController(options: { listenForTrayCommands?: boolean } = {}): FlowBreakController {
  const listenForTrayCommands = options.listenForTrayCommands ?? true;
  const unlisteners: Array<() => void> = [];
  let unwatchSystemAppearance: (() => void) | null = null;

  async function hydrate(): Promise<void> {
    try {
      settings.value = normalizeSettings(await loadNativeSettings());
      writeCachedSettings(settings.value);
      permissionStatus.value.photoLibrary = settings.value.photoDirectory ? "ready" : "not-selected";
    } catch {
      settings.value = normalizeSettings(readCachedSettings() ?? defaultSettings);
    }

    const storedRuntime = readTimerRuntime();
    runtime.value =
      storedRuntime?.status === "locked" && !isActiveBreakSession(storedRuntime.breakSession)
        ? createTimerRuntime()
        : storedRuntime ?? runtime.value;

    if (storedRuntime?.status === "locked" && !isActiveBreakSession(storedRuntime.breakSession)) {
      clearCachedBreakState();
    }

    if (runtime.value.status === "locked" && isActiveBreakSession(runtime.value.breakSession)) {
      await presentBreakSession();
    }

    await syncTrayTitle();
  }

  async function start(): Promise<void> {
    syncCachedRuntime();
    syncCachedSettings();
    runtime.value = startFocus(runtime.value, settings.value);
    playFocusStartChime(runtime.value.focusEndsAt);
    persistRuntime();
    await syncTrayTitle();
  }

  async function pause(): Promise<void> {
    syncCachedRuntime();
    runtime.value = pauseFocus(runtime.value);
    persistRuntime();
    await syncTrayTitle();
  }

  async function resume(): Promise<void> {
    syncCachedRuntime();
    runtime.value = resumeFocus(runtime.value);
    persistRuntime();
    await syncTrayTitle();
  }

  async function cancel(): Promise<void> {
    syncCachedRuntime();
    runtime.value = cancelFocus(runtime.value);
    persistRuntime();
    await syncTrayTitle();
  }

  async function startBreakNow(): Promise<void> {
    syncCachedRuntime();
    syncCachedSettings();
    runtime.value = cancelFocus(runtime.value);
    persistRuntime();
    await beginBreak();
  }

  async function openSettings(): Promise<void> {
    await openSettingsWindow();
  }

  async function quit(): Promise<void> {
    await exitLockPresentation().catch(() => undefined);
    await quitApp().catch(() => undefined);
  }

  async function saveSettings(nextSettings: FlowBreakSettings): Promise<void> {
    settings.value = normalizeSettings(nextSettings);
    writeCachedSettings(settings.value);
    permissionStatus.value.photoLibrary = settings.value.photoDirectory ? "ready" : "not-selected";
    await saveNativeSettings(settings.value).catch(() => undefined);
    await syncTrayTitle();
  }

  async function chooseAndSavePhotoDirectory(): Promise<void> {
    const directory = await choosePhotoDirectory();

    if (!directory) {
      return;
    }

    await saveSettings({
      ...settings.value,
      photoDirectory: directory,
    });
  }

  async function tick(): Promise<void> {
    now.value = Date.now();
    syncCachedRuntime();
    syncCachedSettings();

    if (shouldEnterPreLock(snapshot.value, settings.value)) {
      runtime.value = markPreLockNotified(runtime.value);
      persistRuntime();
      permissionStatus.value.notifications = await notifyPreLock().catch(() => "denied");
    }

    if ((snapshot.value.status === "focusing" || snapshot.value.status === "pre-lock") && snapshot.value.remainingMs <= 0) {
      await beginBreak({ chimeKey: runtime.value.focusEndsAt ?? snapshot.value.now });
      return;
    }

    await syncTrayTitle();
  }

  async function beginBreak(options: { chimeKey?: string | number } = {}): Promise<void> {
    syncCachedRuntime();
    syncCachedSettings();

    const claim = claimBreakStart(runtime.value);
    if (!claim) {
      await syncTrayTitle();
      return;
    }

    try {
      if (options.chimeKey !== undefined) {
        playChime("focus-complete", options.chimeKey);
      }

      if (!isCurrentBreakStartClaim(claim)) {
        return;
      }

      syncCachedRuntime();
      syncCachedSettings();

      if (!matchesBreakStartSource(runtime.value, claim)) {
        return;
      }

      const assumedPhotoCount = settings.value.rewardMode === "random" && settings.value.photoDirectory ? 1 : 0;
      const rewardMode = selectRewardMode(settings.value, assumedPhotoCount);
      const fallbackReason = rewardMode === "memory" ? PENDING_MEMORY_FALLBACK : null;

      runtime.value = startBreak(
        runtime.value,
        settings.value,
        rewardMode,
        null,
        null,
        fallbackReason,
      );

      const breakSessionId = runtime.value.breakSession?.id ?? null;
      persistRuntime();
      await presentBreakSession();
      await syncTrayTitle();

      if (rewardMode === "memory" && breakSessionId) {
        void resolveMemoryPhotoForBreak(breakSessionId);
      }
    } finally {
      clearBreakStartClaimIfCurrent(claim);
    }
  }

  async function resolveMemoryPhotoForBreak(breakSessionId: string): Promise<void> {
    const photos = await scanPhotoDirectory(settings.value.photoDirectory).catch(() => {
      permissionStatus.value.photoLibrary = "unavailable";
      return [];
    });

    syncCachedRuntime();

    const currentSession = runtime.value.breakSession;
    if (runtime.value.status !== "locked" || !currentSession || currentSession.id !== breakSessionId || currentSession.rewardMode !== "memory") {
      return;
    }

    const photo = pickRandomPhoto(photos);
    runtime.value = {
      ...runtime.value,
      breakSession: {
        ...currentSession,
        imagePath: photo?.path ?? null,
        imageUrl: toAssetUrl(photo?.path ?? null),
        fallbackReason: photo ? null : EMPTY_MEMORY_FALLBACK,
      },
    };

    persistRuntime();
    await broadcastBreakSessionUpdated(runtime.value.breakSession).catch(() => undefined);
  }

  async function presentBreakSession(): Promise<void> {
    await broadcastBreakSessionUpdated(runtime.value.breakSession).catch(() => undefined);
    await enterLockPresentation().catch(() => undefined);
    const lockWindowOpened = await showLockWindow()
      .then(() => true)
      .catch(() => false);

    if (!lockWindowOpened && window.location.hash !== "#/lock") {
      window.location.hash = "#/lock";
    }
  }

  async function endBreak(): Promise<void> {
    runtime.value = finishBreak(runtime.value);
    persistRuntime();
    await broadcastBreakSessionUpdated(null).catch(() => undefined);
    await exitLockPresentation().catch(() => undefined);
    await closeLockWindow().catch(() => undefined);
    await syncTrayTitle();
  }

  async function finishBreakToIdle(): Promise<void> {
    syncCachedRuntime();

    const hadBreak = runtime.value.status === "locked" || Boolean(runtime.value.breakSession);
    if (!hadBreak) {
      await syncTrayTitle();
      return;
    }

    runtime.value = finishBreak(runtime.value);

    persistRuntime();
    await broadcastBreakSessionUpdated(null).catch(() => undefined);
    await exitLockPresentation().catch(() => undefined);
    await closeLockWindow().catch(() => undefined);
    await syncTrayTitle();
  }

  async function finishBreakAndStartNextFocus(): Promise<void> {
    syncCachedRuntime();
    syncCachedSettings();

    if (runtime.value.status !== "focusing" && runtime.value.status !== "paused" && runtime.value.status !== "pre-lock") {
      runtime.value = finishBreak(runtime.value);
      runtime.value = startFocus(runtime.value, settings.value);
      playFocusStartChime(runtime.value.focusEndsAt);
    }

    persistRuntime();
    await broadcastBreakSessionUpdated(null).catch(() => undefined);
    await exitLockPresentation().catch(() => undefined);
    await closeLockWindow().catch(() => undefined);
    await syncTrayTitle();
  }

  async function handleTrayCommand(payload: TrayCommandPayload): Promise<void> {
    switch (payload.command) {
      case "start":
        await start();
        return;
      case "pause":
        await pause();
        return;
      case "resume":
        await resume();
        return;
      case "start-break-now":
        await startBreakNow();
        return;
      case "open-settings":
        await openSettings();
        return;
      case "quit":
        await quit();
        return;
    }
  }

  async function syncTrayTitle(): Promise<void> {
    const title =
      snapshot.value.status === "idle"
        ? "FlowBreak"
        : snapshot.value.status === "locked"
          ? "Break"
        : snapshot.value.status === "paused"
            ? "Paused"
            : "Focusing";

    if (title === lastTrayTitle) {
      return;
    }

    await setTrayTitle(title).catch(() => undefined);
    lastTrayTitle = title;
  }

  function persistRuntime(): void {
    clearBreakStartClaim();
    writeTimerRuntime(runtime.value);
    writeBreakSession(runtime.value.breakSession);
  }

  function syncCachedRuntime(): void {
    const cachedRuntime = readTimerRuntime();

    if (!cachedRuntime) {
      return;
    }

    if (JSON.stringify(cachedRuntime) !== JSON.stringify(runtime.value)) {
      runtime.value = cachedRuntime;
    }
  }

  function syncCachedSettings(): void {
    const cachedSettings = normalizeSettings(readCachedSettings() ?? settings.value);

    if (JSON.stringify(cachedSettings) !== JSON.stringify(settings.value)) {
      settings.value = cachedSettings;
      permissionStatus.value.photoLibrary = settings.value.photoDirectory ? "ready" : "not-selected";
    }
  }

  function clearFocusState(): void {
    syncCachedRuntime();

    if (runtime.value.status !== "focusing" && runtime.value.status !== "paused" && runtime.value.status !== "pre-lock") {
      return;
    }

    runtime.value = cancelFocus(runtime.value);
    persistRuntime();
    void syncTrayTitle();
  }

  function playChime(kind: "focus-complete", dedupeKey: string | number): void {
    if (settings.value.soundEnabled) {
      playTransitionChime(kind, dedupeKey);
    }
  }

  function playFocusStartChime(dedupeKey: string | number | null): void {
    if (settings.value.soundEnabled) {
      playTransitionChime("focus-start", dedupeKey);
    }
  }

  onMounted(async () => {
    await hydrate();
    unwatchSystemAppearance = watchSystemAppearance(() => {
      void applyAppearanceSettings(settings.value);
    });

    try {
      if (listenForTrayCommands) {
        unlisteners.push(
          await listen<TrayCommandPayload>("flowbreak:tray-command", (event) => {
            void handleTrayCommand(event.payload);
          }),
        );
      }

      unlisteners.push(
        await listen("flowbreak:break-finished", () => {
          void finishBreakToIdle();
        }),
      );
      unlisteners.push(
        await listen("flowbreak:break-finished-and-start-focus", () => {
          void finishBreakAndStartNextFocus();
        }),
      );
      unlisteners.push(
        await listen("flowbreak:emergency-unlock", () => {
          void endBreak();
        }),
      );
      unlisteners.push(
        await listen("flowbreak:clear-focus-state", () => {
          clearFocusState();
        }),
      );
    } catch {
      // Browser preview does not expose the Tauri event bridge.
    }

    window.addEventListener("flowbreak:focus-state-cleared", clearFocusState);

    timerHandle = window.setInterval(() => {
      void tick();
    }, 1_000);
  });

  onBeforeUnmount(() => {
    if (timerHandle) {
      window.clearInterval(timerHandle);
    }

    unwatchSystemAppearance?.();
    window.removeEventListener("flowbreak:focus-state-cleared", clearFocusState);

    for (const unlisten of unlisteners) {
      unlisten();
    }
  });

  watch(
    settings,
    (currentSettings) => {
      void applyAppearanceSettings(currentSettings);
    },
    { deep: true, immediate: true },
  );

  try {
    void getCurrentWindow().listen("tauri://close-requested", () => {
      void exitLockPresentation();
    });
  } catch {
    // Browser preview does not expose Tauri window metadata.
  }

  return {
    settings,
    runtime,
    snapshot,
    breakSession,
    permissionStatus,
    formattedRemaining,
    statusLabel,
    start,
    pause,
    resume,
    cancel,
    startBreakNow,
    completeBreak: finishBreakToIdle,
    openSettings,
    quit,
    saveSettings,
    chooseAndSavePhotoDirectory,
  };
}

export function getBreakProgress(session: BreakSession | null, at = Date.now()): number {
  if (!session) {
    return 0;
  }

  return Math.min(1, Math.max(0, (at - session.startedAt) / session.durationMs));
}
