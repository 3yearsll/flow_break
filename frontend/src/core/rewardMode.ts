import type { FlowBreakSettings, PhotoAsset, SelectedRewardMode } from "./types";

export function selectRewardMode(settings: FlowBreakSettings, availablePhotos: number): SelectedRewardMode {
  if (settings.rewardMode === "zen") {
    return "zen";
  }

  if (settings.rewardMode === "memory") {
    return "memory";
  }

  if (availablePhotos <= 0) {
    return "zen";
  }

  return Math.random() >= 0.5 ? "memory" : "zen";
}

export function pickRandomPhoto(photos: PhotoAsset[]): PhotoAsset | null {
  if (photos.length === 0) {
    return null;
  }

  return photos[Math.floor(Math.random() * photos.length)] ?? null;
}
