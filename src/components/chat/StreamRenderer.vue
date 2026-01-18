<script setup lang="ts">
type StreamRendererProps = {
  buffer: string
}

const props = defineProps<StreamRendererProps>()
</script>

<template>
  <div class="rounded-xl border border-white/10 bg-panel px-4 py-3">
    <div class="mb-2 flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-muted">
      <span class="h-2 w-2 animate-pulse rounded-full bg-accent"></span>
      Streaming
    </div>
    <div class="text-sm leading-6 text-gray-200">
      {{ props.buffer }}
    </div>
  </div>
</template>
