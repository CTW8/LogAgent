<script setup lang="ts">
import type { UIMessage } from '../../types/ui'

type SystemInitCardProps = {
  message: UIMessage
}

const props = defineProps<SystemInitCardProps>()
</script>

<template>
  <details class="rounded-xl border border-white/10 bg-panel px-4 py-3">
    <summary class="flex cursor-pointer items-center justify-between text-[11px] uppercase tracking-[0.2em] text-muted">
      <span>System init</span>
      <span>{{ props.message.at }}</span>
    </summary>
    <div class="mt-3 grid gap-2 text-xs text-muted">
      <div>Model: {{ props.message.meta?.model ?? 'unknown' }}</div>
      <div>Permission: {{ props.message.meta?.permission ?? 'default' }}</div>
    </div>
  </details>
</template>
