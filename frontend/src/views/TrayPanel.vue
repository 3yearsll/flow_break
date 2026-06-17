<script setup lang="ts">
import { computed } from "vue";
import { Coffee, Pause, Play, Power, Settings2 } from "lucide-vue-next";
import type { FlowBreakSettings, PermissionStatusSummary, TimerSnapshot } from "../core/types";

const props = defineProps<{
  snapshot: TimerSnapshot;
  settings: FlowBreakSettings;
  statusLabel: string;
  formattedRemaining: string;
  permissionStatus: PermissionStatusSummary;
}>();

const emit = defineEmits<{
  start: [];
  pause: [];
  resume: [];
  startBreakNow: [];
  openSettings: [];
  quit: [];
}>();

const displayTime = computed(() => (props.snapshot.status === "idle" ? "--:--" : props.formattedRemaining));
const progressPercent = computed(() => `${Math.round(props.snapshot.progress * 100)}%`);
const statusPill = computed(() => {
  switch (props.snapshot.status) {
    case "focusing":
      return "Flowing";
    case "paused":
      return "Paused";
    case "pre-lock":
      return "Preparing";
    case "locked":
      return "Break";
    case "unlocked":
      return "Unlocked";
    default:
      return "Ready";
  }
});

const primaryAction = computed(() => {
  switch (props.snapshot.status) {
    case "idle":
    case "unlocked":
      return {
        label: "Start",
        action: () => emit("start"),
        icon: Play,
        disabled: false,
      };
    case "paused":
      return {
        label: "Resume",
        action: () => emit("resume"),
        icon: Play,
        disabled: false,
      };
    case "locked":
      return {
        label: "In Break",
        action: () => undefined,
        icon: Coffee,
        disabled: true,
      };
    default:
      return {
        label: "Pause",
        action: () => emit("pause"),
        icon: Pause,
        disabled: false,
      };
  }
});
</script>

<template>
  <main class="panel-shell" aria-label="FlowBreak tray popover">
    <section class="panel-card">
      <header class="panel-topbar">
        <div class="panel-brand">
          <span>FlowBreak</span>
        </div>
        <div class="panel-window-actions">
          <button class="icon-button" type="button" aria-label="Open settings" @click="$emit('openSettings')">
            <Settings2 :size="18" :stroke-width="1.6" aria-hidden="true" />
          </button>
          <button class="icon-button quiet-icon" type="button" aria-label="Quit FlowBreak" @click="$emit('quit')">
            <Power :size="16" :stroke-width="1.7" aria-hidden="true" />
          </button>
        </div>
      </header>

      <section class="panel-timer" aria-live="polite">
        <div class="panel-glow" />
        <div class="status-pill">
          <span class="status-dot" :class="`status-dot--${snapshot.status}`" />
          <span>{{ statusPill }}</span>
        </div>
        <div class="time-readout">{{ displayTime }}</div>
        <p class="panel-subtitle">{{ statusLabel }}</p>
      </section>

      <section class="progress-track panel-progress" aria-label="Session progress">
        <span :style="{ width: progressPercent }" />
      </section>

      <section class="panel-actions" aria-label="Flow controls">
        <button
          class="glass-action glass-action--secondary"
          type="button"
          :disabled="primaryAction.disabled"
          @click="primaryAction.action"
        >
          <component :is="primaryAction.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ primaryAction.label }}</span>
        </button>

        <button
          class="glass-action glass-action--primary"
          type="button"
          :disabled="snapshot.status === 'locked'"
          @click="$emit('startBreakNow')"
        >
          <Coffee :size="16" :stroke-width="1.8" aria-hidden="true" />
          <span>Break Now</span>
        </button>
      </section>

      <footer class="panel-meta" aria-label="Current rhythm">
        <span>{{ settings.workDurationMinutes }}m focus</span>
        <span>{{ settings.breakDurationMinutes }}m break</span>
        <span>{{ settings.rewardMode }}</span>
        <span>{{ permissionStatus.photoLibrary }}</span>
      </footer>
    </section>
  </main>
</template>
