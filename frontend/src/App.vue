<script setup lang="ts">
import { computed, ref } from "vue";
import { getCurrentWindow } from "@tauri-apps/api/window";
import TrayPanelHost from "./views/TrayPanelHost.vue";
import SettingsHost from "./views/SettingsHost.vue";
import LockScreen from "./views/LockScreen.vue";
import { clearCachedBreakState, readBreakSession, readTimerRuntime } from "./core/storage";

const currentWindowLabel = getCurrentWindowLabel();
const route = ref(window.location.hash || "#/");
window.addEventListener("hashchange", () => {
  route.value = window.location.hash || "#/";
});

function getCurrentWindowLabel(): string | null {
  try {
    return getCurrentWindow().label;
  } catch {
    return null;
  }
}

function hasActiveBreakSession(): boolean {
  const session = readBreakSession() ?? readTimerRuntime()?.breakSession ?? null;
  if (!session) {
    return false;
  }

  if (session.endsAt > Date.now()) {
    return true;
  }

  clearCachedBreakState();
  return false;
}

const activeView = computed(() => {
  if (route.value.startsWith("#/settings")) {
    return "settings";
  }

  if (route.value.startsWith("#/lock")) {
    if (hasActiveBreakSession() || currentWindowLabel === "lock") {
      return "lock";
    }

    window.location.hash = "#/";
  }

  return "tray";
});
</script>

<template>
  <LockScreen v-if="activeView === 'lock'" />

  <SettingsHost v-else-if="activeView === 'settings'" />

  <TrayPanelHost v-else />
</template>
