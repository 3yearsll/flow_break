<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Aperture, Beaker, ChevronUp, FlaskConical } from "lucide-vue-next";
import { loadPhotoDataUrl } from "../../composables/useNativeBridge";

const props = defineProps<{
  progress: number;
  imagePath: string | null;
  imageUrl: string | null;
  fallbackReason: string | null;
  remainingLabel: string;
}>();

const fallbackDataUrl = ref<string | null>(null);
const imageLoadFailed = ref(false);
const fallbackLoadAttempted = ref(false);

const displayImageUrl = computed(() => fallbackDataUrl.value ?? (imageLoadFailed.value ? null : props.imageUrl));
const imageStyle = computed(() => ({
  filter: `brightness(${0.08 + props.progress * 0.98}) contrast(${0.62 + props.progress * 0.58}) saturate(${0.08 + props.progress * 0.92}) sepia(${0.38 * (1 - props.progress)}) grayscale(${0.82 * (1 - props.progress)})`,
}));

const fallbackStyle = computed(() => ({
  filter: `brightness(${0.08 + props.progress * 0.96}) contrast(${0.62 + props.progress * 0.56}) saturate(${0.08 + props.progress * 0.92}) sepia(${0.38 * (1 - props.progress)}) grayscale(${0.82 * (1 - props.progress)})`,
}));

const maskStyle = computed(() => ({
  opacity: Math.max(0, 1 - props.progress),
}));

const frameStyle = computed<Record<string, string>>(() => ({
  "--memory-progress": Math.max(0, Math.min(1, props.progress)).toString(),
  "--memory-photo-opacity": (0.08 + Math.max(0, Math.min(1, props.progress)) * 0.92).toString(),
  "--memory-photo-scale": (1.045 - Math.max(0, Math.min(1, props.progress)) * 0.025).toString(),
  "--memory-tree-opacity": (0.2 + Math.max(0, Math.min(1, props.progress)) * 0.55).toString(),
  "--memory-vignette-opacity": (0.94 - Math.max(0, Math.min(1, props.progress)) * 0.34).toString(),
  "--memory-grain-opacity": ((1 - Math.max(0, Math.min(1, props.progress))) * 0.42).toString(),
}));

watch(
  () => [props.imagePath, props.imageUrl],
  () => {
    fallbackDataUrl.value = null;
    imageLoadFailed.value = false;
    fallbackLoadAttempted.value = false;

    if (props.imagePath && !props.imageUrl) {
      void loadFallbackImage();
    }
  },
  { immediate: true },
);

async function handleImageError(): Promise<void> {
  imageLoadFailed.value = true;
  await loadFallbackImage();
}

async function loadFallbackImage(): Promise<void> {
  if (!props.imagePath || fallbackLoadAttempted.value) {
    return;
  }

  fallbackLoadAttempted.value = true;

  try {
    fallbackDataUrl.value = await loadPhotoDataUrl(props.imagePath);
    imageLoadFailed.value = false;
  } catch {
    fallbackDataUrl.value = null;
    imageLoadFailed.value = true;
  }
}
</script>

<template>
  <section class="memory-mode" :style="frameStyle" aria-label="Memory break mode">
    <header class="memory-header" aria-hidden="true">
      <div class="memory-darkroom-tools">
        <span class="memory-safelight">
          <span class="memory-safelight-bulb" />
        </span>
        <span class="memory-tray-stack">
          <span />
          <span />
        </span>
        <Beaker :size="19" :stroke-width="1.45" />
        <FlaskConical :size="20" :stroke-width="1.45" />
      </div>
    </header>

    <main class="memory-stage">
      <div class="memory-frame">
        <img v-if="displayImageUrl" class="memory-photo memory-photo--image" :src="displayImageUrl" :style="imageStyle" alt="" @error="handleImageError" />
        <div v-else class="memory-photo memory-photo--fallback" :style="fallbackStyle" aria-hidden="true">
          <span class="memory-tree memory-tree--one" />
          <span class="memory-tree memory-tree--two" />
          <span class="memory-tree memory-tree--three" />
          <span class="memory-tree memory-tree--four" />
          <span class="memory-horizon" />
        </div>
        <p v-if="!displayImageUrl" class="memory-fallback-note">{{ fallbackReason || "Choose a photo library in settings." }}</p>

        <div class="memory-mask" :style="maskStyle" />
        <div class="memory-vignette" aria-hidden="true" />
        <div class="memory-grain" aria-hidden="true" />
        <span class="memory-corner memory-corner--tl" aria-hidden="true" />
        <span class="memory-corner memory-corner--tr" aria-hidden="true" />
        <span class="memory-corner memory-corner--bl" aria-hidden="true" />
        <span class="memory-corner memory-corner--br" aria-hidden="true" />
      </div>
    </main>

    <footer class="memory-footer">
      <div class="memory-timer" aria-label="Break remaining time">{{ remainingLabel }}</div>
      <div class="memory-caption">
        <Aperture :size="16" :stroke-width="1.5" aria-hidden="true" />
        <span>Developing a memory...</span>
      </div>
      <div class="memory-return-hint" aria-hidden="true">
        <ChevronUp :size="20" :stroke-width="1.5" />
        <span>Hold edge control to return</span>
      </div>
    </footer>
  </section>
</template>
