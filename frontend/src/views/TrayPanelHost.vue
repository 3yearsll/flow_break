<script setup lang="ts">
import TrayPanel from "./TrayPanel.vue";
import { useFlowBreakController } from "../composables/useFlowBreakController";

const controller = useFlowBreakController();
</script>

<template>
  <TrayPanel
    :snapshot="controller.snapshot.value"
    :settings="controller.settings.value"
    :status-label="controller.statusLabel.value"
    :formatted-remaining="controller.formattedRemaining.value"
    :permission-status="controller.permissionStatus.value"
    @start="controller.start"
    @pause="controller.pause"
    @resume="controller.resume"
    @start-break-now="controller.startBreakNow"
    @open-settings="controller.openSettings"
    @quit="controller.quit"
  />
</template>
