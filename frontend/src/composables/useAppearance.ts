import { Effect, EffectState, getCurrentWindow, type Theme } from "@tauri-apps/api/window";
import type { FlowBreakSettings, UiThemePreference } from "../core/types";

export type EffectiveUiTheme = "light" | "night";

const darkModeQuery =
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

export function getEffectiveUiTheme(theme: UiThemePreference): EffectiveUiTheme {
  if (theme === "system") {
    return darkModeQuery?.matches ? "night" : "light";
  }

  return theme;
}

export async function applyAppearanceSettings(settings: FlowBreakSettings): Promise<void> {
  const effectiveTheme = getEffectiveUiTheme(settings.uiTheme);
  document.documentElement.dataset.flowbreakTheme = effectiveTheme;
  document.documentElement.dataset.flowbreakAmbient = settings.ambientBackdropEnabled ? "on" : "off";
  document.documentElement.classList.toggle("flowbreak-theme-night", effectiveTheme === "night");
  document.documentElement.classList.toggle("flowbreak-theme-light", effectiveTheme === "light");
  document.documentElement.classList.toggle("flowbreak-ambient-on", settings.ambientBackdropEnabled);
  document.documentElement.classList.toggle("flowbreak-ambient-off", !settings.ambientBackdropEnabled);

  try {
    const currentWindow = getCurrentWindow();
    const nativeTheme: Theme | null = settings.uiTheme === "system" ? null : settings.uiTheme === "night" ? "dark" : "light";
    await currentWindow.setTheme(nativeTheme).catch(() => undefined);

    if (settings.ambientBackdropEnabled) {
      await currentWindow
        .setEffects({
          effects: [Effect.UnderWindowBackground],
          state: EffectState.Active,
          radius: 24,
        })
        .catch(() => undefined);
      return;
    }

    await currentWindow.clearEffects().catch(() => undefined);
  } catch {
    // Browser preview does not expose Tauri window effects.
  }
}

export function watchSystemAppearance(onChange: () => void): () => void {
  if (!darkModeQuery) {
    return () => undefined;
  }

  darkModeQuery.addEventListener("change", onChange);
  return () => darkModeQuery.removeEventListener("change", onChange);
}
