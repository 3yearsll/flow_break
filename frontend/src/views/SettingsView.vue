<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { listen } from "@tauri-apps/api/event";
import {
  BarChart3,
  Bell,
  Coffee,
  ChevronDown,
  FolderOpen,
  Gauge,
  Image,
  Minus,
  Monitor,
  Palette,
  Pause,
  Play,
  Plus,
  Settings,
  Timer,
  Volume2,
  Waves,
  X,
} from "lucide-vue-next";
import appIcon from "../../src-tauri/icons/128x128.png";
import { normalizeSettings } from "../core/settings";
import type { FlowBreakSettings, PermissionStatusSummary, RewardModePreference, TimerSnapshot, UiThemePreference } from "../core/types";

type MainSection = "dashboard" | "flow" | "settings";

const props = defineProps<{
  settings: FlowBreakSettings;
  snapshot: TimerSnapshot;
  statusLabel: string;
  formattedRemaining: string;
  permissionStatus: PermissionStatusSummary;
}>();

const emit = defineEmits<{
  save: [settings: FlowBreakSettings];
  start: [];
  pause: [];
  resume: [];
  cancel: [];
  startBreakNow: [];
  completeBreak: [];
  choosePhotoDirectory: [];
}>();

const activeSection = ref<MainSection>("dashboard");
const focusOverlayVisible = ref(false);
const draft = reactive<FlowBreakSettings>({ ...props.settings });
let autosaveHandle: number | undefined;
let unwatchDraft: (() => void) | null = null;
let unlistenMainSection: (() => void) | null = null;
const rewardModes: Array<{ value: RewardModePreference; label: string; description: string }> = [
  { value: "zen", label: "Coffee", description: "Paper and quiet brew animation" },
  { value: "memory", label: "Darkroom", description: "Local photo developing reveal" },
  { value: "random", label: "Random", description: "Let FlowBreak choose each break" },
];
const themeOptions: Array<{ value: UiThemePreference; label: string }> = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "night", label: "Night" },
];

watch(
  () => props.settings,
  (settings) => {
    Object.assign(draft, settings);
  },
);

watch(
  () => props.snapshot.status,
  (status) => {
    if (status === "idle" || status === "locked" || status === "unlocked") {
      focusOverlayVisible.value = false;
    }
  },
);

onMounted(async () => {
  unwatchDraft = watch(
    draft,
    () => {
      scheduleAutosave();
    },
    { deep: true },
  );

  try {
    unlistenMainSection = await listen<{ section: MainSection }>("flowbreak:main-section", (event) => {
      if (event.payload.section === "dashboard" || event.payload.section === "flow" || event.payload.section === "settings") {
        activeSection.value = event.payload.section;
      }
    });
  } catch {
    // Browser preview does not expose the Tauri event bridge.
  }
});

onBeforeUnmount(() => {
  if (autosaveHandle) {
    flushAutosave();
  }

  unwatchDraft?.();
  unlistenMainSection?.();
});

const headerCopy = computed(() => {
  switch (activeSection.value) {
    case "flow":
      return {
        title: "Flow",
        subtitle: "Start a focus session and shape how the next rest interruption feels.",
      };
    case "settings":
      return {
        title: "Settings",
        subtitle: "Tune quiet system behavior, local memories, and visual ambience.",
      };
    default:
      return {
        title: "Dashboard",
        subtitle: "A calm snapshot of your current focus rhythm.",
      };
  }
});

const progressPercent = computed(() => Math.round(props.snapshot.progress * 100));
const focusProgress = computed(() => {
  if (props.snapshot.status === "idle" || props.snapshot.status === "unlocked") {
    return 0;
  }

  if (props.snapshot.status === "locked") {
    return 1;
  }

  return props.snapshot.progress;
});
const focusElapsedMs = computed(() => {
  if (props.snapshot.status === "focusing" || props.snapshot.status === "paused" || props.snapshot.status === "pre-lock") {
    return Math.max(0, props.snapshot.totalMs - props.snapshot.remainingMs);
  }

  return 0;
});
const focusHoursLabel = computed(() => (focusElapsedMs.value / 3_600_000).toFixed(2));
const focusTargetLabel = computed(() => (props.settings.workDurationMinutes / 60).toFixed(1));
const ringStyle = computed(() => ({
  background: `conic-gradient(rgba(88,96,90,0.72) ${focusProgress.value * 360}deg, rgba(88,96,90,0.1) 0deg)`,
}));
const primaryLabel = computed(() => {
  switch (props.snapshot.status) {
    case "focusing":
    case "pre-lock":
      return "Pause";
    case "paused":
      return "Resume";
    case "locked":
      return props.snapshot.remainingMs <= 0 ? "End Break" : "In Break";
    default:
      return "Start Focus";
  }
});
const primaryDisabled = computed(() => props.snapshot.status === "locked" && props.snapshot.remainingMs > 0);
const focusPlayerVisible = computed(() => props.snapshot.status === "focusing" || props.snapshot.status === "paused" || props.snapshot.status === "pre-lock");
const focusPlayerStatus = computed(() => (props.snapshot.status === "paused" ? "Paused" : "Focusing"));
const focusPlayerControlLabel = computed(() => (props.snapshot.status === "paused" ? "Resume focus" : "Pause focus"));
const breakNowIcon = computed(() => (draft.rewardMode === "memory" ? Image : Coffee));
const photoDirectoryLabel = computed(() => {
  if (!draft.photoDirectory) {
    return "No folder selected";
  }

  return draft.photoDirectory.split(/[\\/]/).filter(Boolean).at(-1) ?? draft.photoDirectory;
});
const photoDirectoryDetail = computed(() => draft.photoDirectory ?? "Choose a local folder for darkroom memories.");
const photoStatusLabel = computed(() => {
  switch (props.permissionStatus.photoLibrary) {
    case "ready":
      return "Ready";
    case "unavailable":
      return "Unavailable";
    default:
      return "Not selected";
  }
});

function saveDraft(): void {
  emit("save", normalizeSettings(draft));
}

function flushAutosave(): void {
  if (autosaveHandle) {
    window.clearTimeout(autosaveHandle);
    autosaveHandle = undefined;
  }

  saveDraft();
}

function scheduleAutosave(): void {
  if (autosaveHandle) {
    window.clearTimeout(autosaveHandle);
  }

  autosaveHandle = window.setTimeout(() => {
    autosaveHandle = undefined;
    saveDraft();
  }, 180);
}

function startFromFlow(): void {
  flushAutosave();
  if (props.snapshot.status === "idle" || props.snapshot.status === "unlocked") {
    focusOverlayVisible.value = true;
  }
  performPrimaryAction();
}

function startBreakNowFromDashboard(): void {
  flushAutosave();
  focusOverlayVisible.value = false;
  emit("startBreakNow");
}

function cancelFocusFromPlayer(): void {
  focusOverlayVisible.value = false;
  emit("cancel");
}

function toggleFocusFromPlayer(): void {
  if (props.snapshot.status === "paused") {
    emit("resume");
    return;
  }

  if (props.snapshot.status === "focusing" || props.snapshot.status === "pre-lock") {
    emit("pause");
  }
}

function performPrimaryAction(): void {
  switch (props.snapshot.status) {
    case "focusing":
    case "pre-lock":
      emit("pause");
      return;
    case "paused":
      focusOverlayVisible.value = true;
      emit("resume");
      return;
    case "locked":
      if (props.snapshot.remainingMs <= 0) {
        focusOverlayVisible.value = false;
        emit("completeBreak");
      }
      return;
    default:
      emit("start");
  }
}

function setRewardMode(mode: RewardModePreference): void {
  draft.rewardMode = mode;
}

function setUiTheme(theme: UiThemePreference): void {
  draft.uiTheme = theme;
}

function adjustNumberSetting(
  key: "workDurationMinutes" | "breakDurationMinutes" | "reminderLeadMinutes",
  delta: number,
): void {
  const limits = {
    workDurationMinutes: [1, 240],
    breakDurationMinutes: [1, 60],
    reminderLeadMinutes: [0, Math.max(0, draft.workDurationMinutes - 1)],
  } as const;
  const [min, max] = limits[key];
  draft[key] = Math.min(max, Math.max(min, Math.round(Number(draft[key] || 0) + delta)));
}
</script>

<template>
  <main class="settings-shell" aria-label="FlowBreak main window">
    <section class="settings-window">
      <aside class="settings-sidebar" aria-label="Main navigation">
        <header class="settings-sidebar-profile">
          <div class="settings-avatar" aria-hidden="true">
            <img :src="appIcon" alt="" />
          </div>
          <div>
            <h2>FlowBreak</h2>
            <p>Productivity</p>
          </div>
        </header>

        <nav class="settings-nav">
          <button
            class="settings-nav-item"
            :class="{ active: activeSection === 'dashboard' }"
            type="button"
            @click="activeSection = 'dashboard'"
          >
            <BarChart3 :size="20" :stroke-width="1.7" aria-hidden="true" />
            <span>Dashboard</span>
          </button>
          <button
            class="settings-nav-item"
            :class="{ active: activeSection === 'flow' }"
            type="button"
            @click="activeSection = 'flow'"
          >
            <Waves :size="20" :stroke-width="1.7" aria-hidden="true" />
            <span>Flow</span>
          </button>
          <button
            class="settings-nav-item"
            :class="{ active: activeSection === 'settings' }"
            type="button"
            @click="activeSection = 'settings'"
          >
            <Settings :size="20" :stroke-width="1.8" aria-hidden="true" />
            <span>Settings</span>
          </button>
        </nav>
      </aside>

      <div class="settings-content">
        <header class="settings-header">
          <div>
            <h1>{{ headerCopy.title }}</h1>
            <p>{{ headerCopy.subtitle }}</p>
          </div>
        </header>

        <nav class="mobile-section-tabs" aria-label="Main navigation">
          <button :class="{ active: activeSection === 'dashboard' }" type="button" @click="activeSection = 'dashboard'">
            Dashboard
          </button>
          <button :class="{ active: activeSection === 'flow' }" type="button" @click="activeSection = 'flow'">Flow</button>
          <button :class="{ active: activeSection === 'settings' }" type="button" @click="activeSection = 'settings'">
            Settings
          </button>
        </nav>

        <div class="settings-scroll">
          <section v-if="activeSection === 'dashboard'" class="dashboard-view">
            <article class="glass-card dashboard-hero-card">
              <div class="dashboard-hero-copy">
                <p class="section-kicker">Current Focus</p>
                <h2>{{ focusHoursLabel }}h</h2>
                <p>Target {{ focusTargetLabel }}h this session. Status: {{ statusLabel }}.</p>
                <div class="dashboard-actions">
                  <button class="dashboard-primary" type="button" :disabled="primaryDisabled" @click="performPrimaryAction">
                    <Pause
                      v-if="snapshot.status === 'focusing' || snapshot.status === 'pre-lock'"
                      :size="17"
                      :stroke-width="1.9"
                      aria-hidden="true"
                    />
                    <Play v-else :size="17" :stroke-width="1.9" aria-hidden="true" />
                    <span>{{ primaryLabel }}</span>
                  </button>
                  <button class="dashboard-secondary" type="button" :disabled="snapshot.status === 'locked'" @click="startBreakNowFromDashboard">
                    <component :is="breakNowIcon" :size="17" :stroke-width="1.8" aria-hidden="true" />
                    <span>Break Now</span>
                  </button>
                </div>
              </div>

              <div class="focus-ring" :style="ringStyle" aria-label="Focus progress">
                <div>
                  <strong>{{ progressPercent }}%</strong>
                  <span>{{ formattedRemaining }}</span>
                </div>
              </div>
            </article>

            <div class="dashboard-grid">
              <article class="glass-card metric-card">
                <Gauge :size="22" :stroke-width="1.7" aria-hidden="true" />
                <span>Work</span>
                <strong>{{ settings.workDurationMinutes }}m</strong>
              </article>
              <article class="glass-card metric-card">
                <Coffee :size="22" :stroke-width="1.7" aria-hidden="true" />
                <span>Break</span>
                <strong>{{ settings.breakDurationMinutes }}m</strong>
              </article>
              <article class="glass-card metric-card">
                <Bell :size="22" :stroke-width="1.7" aria-hidden="true" />
                <span>Reminder</span>
                <strong>{{ settings.reminderLeadMinutes }}m</strong>
              </article>
            </div>
          </section>

          <section v-else-if="activeSection === 'flow'" class="settings-section flow-view">
            <h2>Focus Timing</h2>
            <div class="timing-grid">
              <article class="glass-card deep-work-card">
                <div class="card-heading">
                  <div>
                    <h3>Deep Work Session</h3>
                    <p>Duration before requiring a break.</p>
                  </div>
                  <Timer :size="22" :stroke-width="1.6" aria-hidden="true" />
                </div>
                <label class="large-number-field">
                  <input v-model.number="draft.workDurationMinutes" type="number" min="1" max="240" />
                  <span>minutes</span>
                </label>
              </article>

              <div class="stacked-cards">
                <article class="glass-card compact-card">
                  <div class="compact-card-title">
                    <h3>Rest Time</h3>
                    <Coffee :size="16" :stroke-width="1.7" aria-hidden="true" />
                  </div>
                  <div class="stepper-row">
                    <span class="stepper-value">{{ draft.breakDurationMinutes }} <small>min</small></span>
                    <div class="stepper-buttons">
                      <button type="button" aria-label="Decrease break duration" @click="adjustNumberSetting('breakDurationMinutes', -1)">
                        <Minus :size="14" :stroke-width="2" aria-hidden="true" />
                      </button>
                      <button type="button" aria-label="Increase break duration" @click="adjustNumberSetting('breakDurationMinutes', 1)">
                        <Plus :size="14" :stroke-width="2" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>

                <article class="glass-card compact-card">
                  <div class="compact-card-title">
                    <h3>Reminder Lead</h3>
                    <Bell :size="16" :stroke-width="1.7" aria-hidden="true" />
                  </div>
                  <div class="stepper-row">
                    <span class="stepper-value">{{ draft.reminderLeadMinutes }} <small>min</small></span>
                    <div class="stepper-buttons">
                      <button type="button" aria-label="Decrease reminder lead" @click="adjustNumberSetting('reminderLeadMinutes', -1)">
                        <Minus :size="14" :stroke-width="2" aria-hidden="true" />
                      </button>
                      <button type="button" aria-label="Increase reminder lead" @click="adjustNumberSetting('reminderLeadMinutes', 1)">
                        <Plus :size="14" :stroke-width="2" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              </div>
            </div>

            <section class="break-style-section">
              <h2>Break Style</h2>
              <div class="break-style-toggle" role="radiogroup" aria-label="Break style">
                <button
                  v-for="mode in rewardModes"
                  :key="mode.value"
                  type="button"
                  role="radio"
                  :aria-checked="draft.rewardMode === mode.value"
                  :class="{ active: draft.rewardMode === mode.value }"
                  @click="setRewardMode(mode.value)"
                >
                  <span>{{ mode.label }}</span>
                  <small>{{ mode.description }}</small>
                </button>
              </div>
            </section>

            <footer class="flow-footer">
              <button class="dashboard-primary" type="button" :disabled="primaryDisabled" @click="startFromFlow">
                <Pause
                  v-if="snapshot.status === 'focusing' || snapshot.status === 'pre-lock'"
                  :size="17"
                  :stroke-width="1.9"
                  aria-hidden="true"
                />
                <Play v-else :size="17" :stroke-width="1.9" aria-hidden="true" />
                <span>{{ primaryLabel }}</span>
              </button>
            </footer>
          </section>

          <section v-else class="settings-section">
            <h2>Environment</h2>
            <div class="settings-list">
              <article class="settings-row">
                <div class="row-leading">
                  <Image :size="20" :stroke-width="1.7" aria-hidden="true" />
                </div>
                <div class="row-copy">
                  <h3>Memory Library</h3>
                  <p class="path-label" :title="photoDirectoryDetail">{{ photoDirectoryLabel }}</p>
                  <small>{{ photoStatusLabel }}</small>
                </div>
                <button class="folder-button" type="button" @click="$emit('choosePhotoDirectory')">
                  <FolderOpen :size="16" :stroke-width="1.8" aria-hidden="true" />
                  <span>Choose</span>
                </button>
              </article>

              <article class="settings-row">
                <div class="row-leading">
                  <Volume2 :size="20" :stroke-width="1.7" aria-hidden="true" />
                </div>
                <div class="row-copy">
                  <h3>Soft Chimes</h3>
                  <p>Play a subtle transition sound and quiet break ambience.</p>
                </div>
                <input v-model="draft.soundEnabled" class="glass-toggle" type="checkbox" aria-label="Toggle sound" />
              </article>

              <article class="settings-row">
                <div class="row-leading row-leading--primary">
                  <Palette :size="20" :stroke-width="1.7" aria-hidden="true" />
                </div>
                <div class="row-copy">
                  <h3>UI Theme</h3>
                  <p>Match macOS system settings or force light/night.</p>
                </div>
                <div class="segmented-control" role="radiogroup" aria-label="UI theme">
                  <button
                    v-for="theme in themeOptions"
                    :key="theme.value"
                    type="button"
                    role="radio"
                    :aria-checked="draft.uiTheme === theme.value"
                    :class="{ active: draft.uiTheme === theme.value }"
                    @click="setUiTheme(theme.value)"
                  >
                    {{ theme.label }}
                  </button>
                </div>
              </article>

              <article class="settings-row">
                <div class="row-leading">
                  <Monitor :size="20" :stroke-width="1.7" aria-hidden="true" />
                </div>
                <div class="row-copy">
                  <h3>Ambient Backdrop</h3>
                  <p>Allow desktop wallpaper to blur through app windows.</p>
                </div>
                <input v-model="draft.ambientBackdropEnabled" class="glass-toggle" type="checkbox" aria-label="Toggle ambient backdrop" />
              </article>
            </div>
          </section>
        </div>
      </div>

      <div
        v-if="focusPlayerVisible"
        class="focus-player-bar"
      >
        <button class="focus-player-toggle" type="button" :aria-label="focusPlayerControlLabel" @click="toggleFocusFromPlayer">
          <Play v-if="snapshot.status === 'paused'" :size="17" :stroke-width="2" aria-hidden="true" />
          <Waves v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button class="focus-player-main" type="button" aria-label="Open focus timer" @click="focusOverlayVisible = true">
          <span class="focus-player-copy">
            <strong>{{ focusPlayerStatus }}</strong>
            <small>{{ formattedRemaining }} remaining</small>
          </span>
          <span class="focus-player-track" aria-hidden="true">
            <span :style="{ width: `${progressPercent}%` }" />
          </span>
        </button>
        <button class="focus-player-cancel" type="button" aria-label="Cancel focus" @click="cancelFocusFromPlayer">
          <X :size="17" :stroke-width="2" aria-hidden="true" />
        </button>
      </div>

      <section
        class="focus-liquid-overlay"
        :class="{ 'focus-liquid-overlay--visible': focusOverlayVisible }"
        aria-label="Focus timer"
      >
        <div class="liquid-glass-bg" aria-hidden="true" />
        <button class="focus-hide-button" type="button" aria-label="Hide focus timer" @click="focusOverlayVisible = false">
          <ChevronDown :size="18" :stroke-width="1.8" aria-hidden="true" />
          <span>Hide</span>
        </button>

        <div class="liquid-timer-card">
          <p>Focusing</p>
          <h2>{{ formattedRemaining }}</h2>
          <div class="liquid-progress" aria-label="Focus progress">
            <span :style="{ width: `${progressPercent}%` }" />
          </div>
          <small>{{ progressPercent }}% complete · {{ settings.workDurationMinutes }} minute session</small>
        </div>
      </section>
    </section>
  </main>
</template>
