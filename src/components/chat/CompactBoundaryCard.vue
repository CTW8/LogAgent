<script setup lang="ts">
import type { UIMessage } from '../../types/ui'

type CompactBoundaryCardProps = {
  message: UIMessage
}

const props = defineProps<CompactBoundaryCardProps>()
</script>

<template>
  <div class="rounded-xl border border-white/10 bg-panel px-4 py-3 text-xs text-muted">
    <div class="flex items-center justify-between text-[11px] uppercase tracking-[0.2em] text-muted">
      <span>Compact boundary</span>
      <span>{{ props.message.at }}</span>
    </div>
    <div class="mt-2">Context compaction boundary reached.</div>
  </div>
</template>
