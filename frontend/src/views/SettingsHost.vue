<script setup lang="ts">
import SettingsView from "./SettingsView.vue";
import { useFlowBreakController } from "../composables/useFlowBreakController";

const controller = useFlowBreakController({ listenForTrayCommands: false });
</script>

<template>
  <SettingsView
    :settings="controller.settings.value"
    :snapshot="controller.snapshot.value"
    :status-label="controller.statusLabel.value"
    :formatted-remaining="controller.formattedRemaining.value"
    :permission-status="controller.permissionStatus.value"
    @save="controller.saveSettings"
    @start="controller.start"
    @pause="controller.pause"
    @resume="controller.resume"
    @cancel="controller.cancel"
    @start-break-now="controller.startBreakNow"
    @complete-break="controller.completeBreak"
    @choose-photo-directory="controller.chooseAndSavePhotoDirectory"
  />
</template>
