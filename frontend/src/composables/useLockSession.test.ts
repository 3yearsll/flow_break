import { createRenderer, defineComponent } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BreakSession } from "../core/types";

const nativeBridgeMocks = vi.hoisted(() => ({
  broadcastBreakFinished: vi.fn(() => Promise.resolve()),
  broadcastBreakFinishedAndStartFocus: vi.fn(() => Promise.resolve()),
  broadcastEmergencyUnlock: vi.fn(() => Promise.resolve()),
  closeLockWindow: vi.fn(() => Promise.resolve()),
  exitLockPresentation: vi.fn(() => Promise.resolve()),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));

vi.mock("../core/chime", () => ({
  playTransitionChime: vi.fn(),
}));

vi.mock("./useNativeBridge", () => nativeBridgeMocks);

describe("useLockSession", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const mock of Object.values(nativeBridgeMocks)) {
      mock.mockClear();
    }
  });

  it("keeps an expired break session complete until the user chooses the next action", async () => {
    const storage = installLocalStorage();
    vi.spyOn(Date, "now").mockReturnValue(2_000);

    const session: BreakSession = {
      id: "break-1",
      startedAt: 0,
      endsAt: 1_000,
      durationMs: 1_000,
      rewardMode: "zen",
      imagePath: null,
      imageUrl: null,
      fallbackReason: null,
    };

    storage.set("flowbreak.breakSession", JSON.stringify(session));
    storage.set(
      "flowbreak.timerRuntime",
      JSON.stringify({
        status: "locked",
        focusEndsAt: null,
        pausedRemainingMs: null,
        breakSession: session,
        preLockNotified: false,
      }),
    );

    const { useLockSession } = await import("./useLockSession");
    type LockSession = ReturnType<typeof useLockSession>;
    const lockSession: { value: LockSession | null } = { value: null };
    const unmount = mountComposable(() => {
      lockSession.value = useLockSession();
    });

    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(lockSession.value?.breakComplete.value).toBe(true);
    expect(JSON.parse(storage.get("flowbreak.timerRuntime") ?? "{}")).toMatchObject({
      status: "locked",
      breakSession: {
        id: "break-1",
      },
    });
    expect(JSON.parse(storage.get("flowbreak.breakSession") ?? "{}")).toMatchObject({ id: "break-1" });
    expect(nativeBridgeMocks.broadcastBreakFinished).not.toHaveBeenCalled();
    expect(nativeBridgeMocks.exitLockPresentation).not.toHaveBeenCalled();
    expect(nativeBridgeMocks.closeLockWindow).not.toHaveBeenCalled();

    unmount();
  });
});

function mountComposable(setupComposable: () => void): () => void {
  const renderer = createRenderer<Record<string, unknown>, Record<string, unknown>>({
    patchProp() {},
    insert() {},
    remove() {},
    createElement: () => ({}),
    createText: () => ({}),
    createComment: () => ({}),
    setText() {},
    setElementText() {},
    parentNode: () => null,
    nextSibling: () => null,
  });

  const app = renderer.createApp(
    defineComponent({
      setup() {
        setupComposable();
        return () => null;
      },
    }),
  );

  app.mount({});
  return () => app.unmount();
}

function installLocalStorage(): Map<string, string> {
  const storage = new Map<string, string>();

  vi.stubGlobal("localStorage", {
    getItem: vi.fn((key: string) => storage.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      storage.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      storage.delete(key);
    }),
    clear: vi.fn(() => {
      storage.clear();
    }),
  });

  vi.stubGlobal("window", {
    location: {
      hash: "#/lock",
    },
    setInterval: vi.fn(),
    clearInterval: vi.fn(),
  });

  return storage;
}
