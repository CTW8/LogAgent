<script setup lang="ts">
import type { UIMessage } from '../../types/ui'

type ResultSummaryCardProps = {
  message: UIMessage
}

const props = defineProps<ResultSummaryCardProps>()
</script>

<template>
  <div class="rounded-xl border border-white/10 bg-panel px-4 py-3 text-xs text-muted">
    <div class="flex items-center justify-between text-[11px] uppercase tracking-[0.2em] text-muted">
      <span>Result</span>
      <span>{{ props.message.at }}</span>
    </div>
    <div class="mt-3 grid gap-1">
      <div>Status: {{ props.message.meta?.status ?? 'success' }}</div>
      <div>Turns: {{ props.message.meta?.turns ?? '0' }}</div>
      <div>Cost: {{ props.message.meta?.cost ?? '0' }}</div>
    </div>
    <div v-if="props.message.text" class="mt-3 text-sm text-gray-200">
      {{ props.message.text }}
    </div>
  </div>
</template>
