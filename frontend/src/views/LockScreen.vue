<script setup lang="ts">
import { computed } from "vue";
import EmergencyUnlock from "../components/EmergencyUnlock.vue";
import MemoryMode from "../components/rewards/MemoryMode.vue";
import ZenMode from "../components/rewards/ZenMode.vue";
import { formatRemainingTime } from "../core/timerMachine";
import { useLockSession } from "../composables/useLockSession";

const lockSession = useLockSession();

const formattedRemaining = computed(() => formatRemainingTime(lockSession.remainingMs.value));
const rewardMode = computed(() => lockSession.session.value?.rewardMode ?? null);
</script>

<template>
  <main class="lock-shell" :class="`lock-shell--${rewardMode ?? 'loading'}`">
    <ZenMode
      v-if="rewardMode === 'zen'"
      :progress="lockSession.progress.value"
      :duration-ms="lockSession.session.value?.durationMs ?? 0"
      :sound-enabled="lockSession.settings.value.soundEnabled"
      :remaining-label="formattedRemaining"
    />

    <MemoryMode
      v-else-if="rewardMode === 'memory'"
      :progress="lockSession.progress.value"
      :image-path="lockSession.session.value?.imagePath ?? null"
      :image-url="lockSession.session.value?.imageUrl ?? null"
      :fallback-reason="lockSession.session.value?.fallbackReason ?? null"
      :remaining-label="formattedRemaining"
    />

    <section v-else class="lock-loading-shell" aria-label="Loading break session" />

    <EmergencyUnlock
      :break-complete="lockSession.breakComplete.value"
      :hold-ms="5000"
      @continue="lockSession.startNextFocusAfterBreak"
      @end="lockSession.endCompletedBreak"
      @unlock="lockSession.emergencyUnlock"
    />
  </main>
</template>
