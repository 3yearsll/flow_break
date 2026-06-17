import type { FlowBreakSettings, RewardModePreference, UiThemePreference } from "./types";

const MIN_WORK_MINUTES = 1;
const MAX_WORK_MINUTES = 240;
const MIN_BREAK_MINUTES = 1;
const MAX_BREAK_MINUTES = 60;
const MIN_REMINDER_MINUTES = 0;

export const defaultSettings: FlowBreakSettings = {
  workDurationMinutes: 60,
  breakDurationMinutes: 5,
  reminderLeadMinutes: 3,
  rewardMode: "random",
  photoDirectory: null,
  soundEnabled: true,
  uiTheme: "system",
  ambientBackdropEnabled: true,
};

export function normalizeSettings(input: Partial<FlowBreakSettings> | null | undefined): FlowBreakSettings {
  const merged = {
    ...defaultSettings,
    ...(input ?? {}),
  };

  const workDurationMinutes = clampInteger(
    merged.workDurationMinutes,
    MIN_WORK_MINUTES,
    MAX_WORK_MINUTES,
    defaultSettings.workDurationMinutes,
  );
  const breakDurationMinutes = clampInteger(
    merged.breakDurationMinutes,
    MIN_BREAK_MINUTES,
    MAX_BREAK_MINUTES,
    defaultSettings.breakDurationMinutes,
  );
  const reminderLeadMinutes = clampInteger(
    merged.reminderLeadMinutes,
    MIN_REMINDER_MINUTES,
    Math.max(0, workDurationMinutes - 1),
    Math.min(defaultSettings.reminderLeadMinutes, Math.max(0, workDurationMinutes - 1)),
  );

  return {
    workDurationMinutes,
    breakDurationMinutes,
    reminderLeadMinutes,
    rewardMode: normalizeRewardMode(merged.rewardMode),
    photoDirectory: normalizeNullableString(merged.photoDirectory),
    soundEnabled: Boolean(merged.soundEnabled),
    uiTheme: normalizeUiTheme(merged.uiTheme),
    ambientBackdropEnabled: Boolean(merged.ambientBackdropEnabled),
  };
}

export function durationMinutesToMs(minutes: number): number {
  return Math.max(0, Math.round(minutes * 60_000));
}

function clampInteger(value: unknown, min: number, max: number, fallback: number): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, Math.round(numeric)));
}

function normalizeRewardMode(value: unknown): RewardModePreference {
  return value === "zen" || value === "memory" || value === "random" ? value : defaultSettings.rewardMode;
}

function normalizeUiTheme(value: unknown): UiThemePreference {
  if (value === "system" || value === "light" || value === "night") {
    return value;
  }

  return value === "dark" ? "night" : defaultSettings.uiTheme;
}

function normalizeNullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}
