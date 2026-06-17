<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { Check, LockKeyholeOpen, Play } from "lucide-vue-next";

const props = withDefaults(
  defineProps<{
    breakComplete?: boolean;
    holdMs?: number;
  }>(),
  {
    breakComplete: false,
    holdMs: 5000,
  },
);

const emit = defineEmits<{
  continue: [];
  end: [];
  unlock: [];
}>();

const startedAt = ref<number | null>(null);
const elapsedMs = ref(0);
let frameHandle: number | null = null;

const progress = computed(() => Math.min(1, elapsedMs.value / props.holdMs));
const ariaLabel = computed(() => (props.breakComplete ? "End break" : "Emergency unlock, hold for five seconds"));
const label = computed(() => (props.breakComplete ? "End break" : "Emergency unlock"));
const ringStyle = computed(() => ({
  background: `conic-gradient(var(--unlock-progress-fill, rgba(255,255,255,0.85)) ${progress.value * 360}deg, var(--unlock-progress-track, rgba(255,255,255,0.12)) 0deg)`,
}));

function startHold(): void {
  if (props.breakComplete) {
    return;
  }

  startedAt.value = performance.now();
  tick();
}

function cancelHold(): void {
  startedAt.value = null;
  elapsedMs.value = 0;

  if (frameHandle) {
    cancelAnimationFrame(frameHandle);
    frameHandle = null;
  }
}

function tick(): void {
  if (startedAt.value === null) {
    return;
  }

  elapsedMs.value = performance.now() - startedAt.value;

  if (elapsedMs.value >= props.holdMs) {
    cancelHold();
    emit("unlock");
    return;
  }

  frameHandle = requestAnimationFrame(tick);
}

function endBreak(): void {
  if (props.breakComplete) {
    emit("end");
  }
}

function startNextFocus(): void {
  if (props.breakComplete) {
    emit("continue");
  }
}

onBeforeUnmount(cancelHold);
</script>

<template>
  <div v-if="breakComplete" class="emergency-unlock-stack" role="group" aria-label="Break complete actions">
    <button
      class="emergency-unlock emergency-unlock--complete emergency-unlock--stacked emergency-unlock--primary"
      type="button"
      aria-label="Start next focus"
      @click.prevent="startNextFocus"
    >
      <span class="unlock-ring" :style="ringStyle" />
      <Play :size="16" :stroke-width="2" aria-hidden="true" />
      <span class="unlock-label">Start next focus</span>
    </button>

    <button
      class="emergency-unlock emergency-unlock--complete emergency-unlock--stacked emergency-unlock--secondary"
      type="button"
      aria-label="End break"
      @click.prevent="endBreak"
    >
      <span class="unlock-ring" :style="ringStyle" />
      <Check :size="16" :stroke-width="2" aria-hidden="true" />
      <span class="unlock-label">End break</span>
    </button>
  </div>

  <button
    v-else
    class="emergency-unlock"
    type="button"
    :aria-label="ariaLabel"
    @pointerdown.prevent="startHold"
    @pointerup.prevent="cancelHold"
    @pointerleave.prevent="cancelHold"
    @pointercancel.prevent="cancelHold"
  >
    <span class="unlock-ring" :style="ringStyle" />
    <LockKeyholeOpen :size="16" :stroke-width="1.7" aria-hidden="true" />
    <span class="unlock-label">{{ label }}</span>
  </button>
</template>
