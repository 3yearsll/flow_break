export type TimerStatus =
  | "idle"
  | "focusing"
  | "paused"
  | "pre-lock"
  | "locked"
  | "unlocked";

export type RewardModePreference = "random" | "zen" | "memory";
export type SelectedRewardMode = "zen" | "memory";
export type UiThemePreference = "system" | "light" | "night";

export interface FlowBreakSettings {
  workDurationMinutes: number;
  breakDurationMinutes: number;
  reminderLeadMinutes: number;
  rewardMode: RewardModePreference;
  photoDirectory: string | null;
  soundEnabled: boolean;
  uiTheme: UiThemePreference;
  ambientBackdropEnabled: boolean;
}

export interface TimerSnapshot {
  status: TimerStatus;
  now: number;
  remainingMs: number;
  totalMs: number;
  progress: number;
  preLockNotified: boolean;
}

export interface BreakSession {
  id: string;
  startedAt: number;
  endsAt: number;
  durationMs: number;
  rewardMode: SelectedRewardMode;
  imagePath: string | null;
  imageUrl: string | null;
  fallbackReason: string | null;
}

export interface PhotoAsset {
  path: string;
  fileName: string;
}

export interface PermissionStatusSummary {
  notifications: "unknown" | "granted" | "denied";
  photoLibrary: "not-selected" | "ready" | "unavailable";
}

export interface TrayCommandPayload {
  command:
    | "start"
    | "pause"
    | "resume"
    | "start-break-now"
    | "open-settings"
    | "quit";
}
