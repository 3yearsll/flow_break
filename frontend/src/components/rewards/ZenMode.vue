<script setup lang="ts">
import lottie, { type AnimationItem } from "lottie-web";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import coffeeLoveAnimation from "../../assets/Coffee love.json";

const props = defineProps<{
  progress: number;
  durationMs: number;
  soundEnabled: boolean;
  remainingLabel: string;
}>();

const lottieContainer = ref<HTMLDivElement | null>(null);
const lottieLoadFailed = ref(false);
let audioContext: AudioContext | null = null;
let noiseSource: AudioBufferSourceNode | null = null;
let coffeeAnimation: AnimationItem | null = null;
let removeLottieListeners: Array<() => void> = [];

const phase = computed(() => {
  if (props.progress < 0.2) {
    return "Grind";
  }
  if (props.progress < 0.42) {
    return "Bloom";
  }
  if (props.progress < 0.82) {
    return "Pour";
  }
  return "Drip";
});

const visualStyle = computed<Record<string, string>>(() => {
  const progress = Math.max(0, Math.min(1, props.progress));
  return {
    "--progress": progress.toString(),
    "--steam-opacity": (0.28 + progress * 0.52).toString(),
    "--drip-opacity": progress > 0.72 ? "1" : "0.36",
    "--pour-opacity": progress > 0.28 && progress < 0.86 ? "1" : "0",
    "--brew-fill": `${Math.min(100, Math.max(8, progress * 100))}%`,
  };
});

watch(
  () => props.soundEnabled,
  (enabled) => {
    if (enabled) {
      startQuietNoise();
      return;
    }

    stopQuietNoise();
  },
);

onMounted(() => {
  loadCoffeeAnimation();

  if (props.soundEnabled) {
    startQuietNoise();
  }
});

onBeforeUnmount(() => {
  destroyCoffeeAnimation();
  stopQuietNoise();
});

function loadCoffeeAnimation(): void {
  if (!lottieContainer.value) {
    lottieLoadFailed.value = true;
    return;
  }

  try {
    coffeeAnimation = lottie.loadAnimation({
      container: lottieContainer.value,
      renderer: "svg",
      loop: true,
      autoplay: true,
      animationData: coffeeLoveAnimation,
      rendererSettings: {
        preserveAspectRatio: "xMidYMid meet",
        progressiveLoad: true,
      },
    });

    coffeeAnimation.setSubframe(true);
    coffeeAnimation.setSpeed(1);
    removeLottieListeners = [
      coffeeAnimation.addEventListener("data_failed", handleLottieFailure),
      coffeeAnimation.addEventListener("error", handleLottieFailure),
    ];
  } catch {
    handleLottieFailure();
  }
}

function handleLottieFailure(): void {
  lottieLoadFailed.value = true;
  destroyCoffeeAnimation();
}

function destroyCoffeeAnimation(): void {
  for (const removeListener of removeLottieListeners) {
    removeListener();
  }
  removeLottieListeners = [];
  coffeeAnimation?.destroy();
  coffeeAnimation = null;
}

function startQuietNoise(): void {
  if (audioContext || typeof window === "undefined") {
    return;
  }

  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      return;
    }

    audioContext = new AudioContextClass();
    const bufferSize = audioContext.sampleRate * 2;
    const buffer = audioContext.createBuffer(1, bufferSize, audioContext.sampleRate);
    const data = buffer.getChannelData(0);

    for (let index = 0; index < bufferSize; index += 1) {
      data[index] = (Math.random() * 2 - 1) * 0.035;
    }

    const source = audioContext.createBufferSource();
    const gain = audioContext.createGain();
    gain.gain.value = 0.015;
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    gain.connect(audioContext.destination);
    source.start();
    noiseSource = source;
  } catch {
    stopQuietNoise();
  }
}

function stopQuietNoise(): void {
  noiseSource?.stop();
  noiseSource?.disconnect();
  noiseSource = null;
  void audioContext?.close();
  audioContext = null;
}
</script>

<template>
  <section class="zen-mode paper-texture" :style="visualStyle" aria-label="Zen break mode">
    <main class="zen-stage">
      <div class="coffee-focus" aria-hidden="true">
        <span class="coffee-ring coffee-ring--outer" />
        <span class="coffee-ring coffee-ring--inner" />
        <div ref="lottieContainer" class="coffee-lottie" :class="{ 'coffee-lottie--hidden': lottieLoadFailed }" />
        <svg
          v-if="lottieLoadFailed"
          class="coffee-illustration"
          fill="none"
          stroke="currentColor"
          stroke-linecap="round"
          stroke-linejoin="round"
          viewBox="0 0 120 120"
        >
          <path class="coffee-steam coffee-steam--left" d="M49 14c0 10-9 10-9 20s9 10 9 20" />
          <path class="coffee-steam coffee-steam--right" d="M70 10c0 10-9 10-9 20s9 10 9 20" />
          <path class="coffee-dripper" d="M25 49h70L73 93H47L25 49Z" />
          <path class="coffee-filter" d="M32 49h56" />
          <path class="coffee-stand" d="M20 48h80" />
          <path class="coffee-base" d="M48 94h24" />
          <path class="coffee-pour" d="M60 32c8 12-7 15 0 28" />
          <path class="coffee-drip coffee-drip--one" d="M60 96v8" />
          <path class="coffee-drip coffee-drip--two" d="M55 100v4" />
          <path class="coffee-cup" d="M43 105h34l-4 8H47l-4-8Z" />
          <path class="coffee-cup-line" d="M48 108h24" />
        </svg>
      </div>

      <h1>Breathe in... breathe out.</h1>
      <div class="zen-timer" aria-label="Break remaining time">{{ remainingLabel }} REMAINING</div>
      <p class="zen-phase">{{ phase }}</p>
    </main>

    <span class="sr-only">Duration {{ Math.round(durationMs / 1000) }} seconds, sound {{ soundEnabled ? "on" : "off" }}</span>
  </section>
</template>
