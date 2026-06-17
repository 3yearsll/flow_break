import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import { normalizeSettings } from "../core/settings";
import type { BreakSession, FlowBreakSettings, PhotoAsset } from "../core/types";

export async function loadNativeSettings(): Promise<FlowBreakSettings> {
  const settings = await invoke<Partial<FlowBreakSettings> | null>("load_settings");
  return normalizeSettings(settings);
}

export async function saveNativeSettings(settings: FlowBreakSettings): Promise<void> {
  await invoke("save_settings", { settings });
}

export async function setTrayTitle(title: string): Promise<void> {
  await invoke("set_tray_title", { title });
}

export async function showPanelWindow(): Promise<void> {
  await invoke("show_panel_window");
}

export async function openSettingsWindow(): Promise<void> {
  await invoke("open_settings_window");
}

export async function showLockWindow(): Promise<void> {
  await invoke("show_lock_window");
}

export async function closeLockWindow(): Promise<void> {
  await invoke("close_lock_window");
}

export async function quitApp(): Promise<void> {
  await invoke("quit_app");
}

export async function enterLockPresentation(): Promise<void> {
  await invoke("enter_lock_presentation");
}

export async function exitLockPresentation(): Promise<void> {
  await invoke("exit_lock_presentation");
}

export async function choosePhotoDirectory(): Promise<string | null> {
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Choose Memory Mode Photo Library",
  });

  return typeof selected === "string" ? selected : null;
}

export async function scanPhotoDirectory(directory: string | null): Promise<PhotoAsset[]> {
  if (!directory) {
    return [];
  }

  return invoke<PhotoAsset[]>("scan_photo_directory", { directory });
}

export async function loadPhotoDataUrl(path: string): Promise<string> {
  return invoke<string>("load_photo_data_url", { path });
}

export function toAssetUrl(path: string | null): string | null {
  return path ? convertFileSrc(path) : null;
}

export async function notifyPreLock(): Promise<"granted" | "denied"> {
  let granted = await isPermissionGranted();

  if (!granted) {
    const permission = await requestPermission();
    granted = permission === "granted";
  }

  if (!granted) {
    return "denied";
  }

  sendNotification({
    title: "FlowBreak",
    body: "准备给大脑和身体放个假吧",
  });

  return "granted";
}

export async function broadcastBreakFinished(): Promise<void> {
  await emit("flowbreak:break-finished");
}

export async function broadcastBreakFinishedAndStartFocus(): Promise<void> {
  await emit("flowbreak:break-finished-and-start-focus");
}

export async function broadcastEmergencyUnlock(): Promise<void> {
  await emit("flowbreak:emergency-unlock");
}

export async function broadcastBreakSessionUpdated(session: BreakSession | null): Promise<void> {
  await emit("flowbreak:break-session-updated", session);
}
