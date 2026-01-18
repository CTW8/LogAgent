<script setup lang="ts">
import type { UIMessage } from '../../types/ui'

type StepsTimelineProps = {
  items: UIMessage[]
  open: boolean
}

const props = defineProps<StepsTimelineProps>()
</script>

<template>
  <details :open="props.open" class="rounded-xl border border-white/10 bg-panel px-4 py-3">
    <summary class="flex cursor-pointer items-center justify-between text-[11px] uppercase tracking-[0.2em] text-muted">
      <span>Steps</span>
      <span>{{ props.items.length }}</span>
    </summary>
    <div class="mt-3 space-y-2">
      <div
        v-for="item in props.items"
        :key="item.id"
        class="flex items-center justify-between rounded-lg border border-white/5 bg-black/20 px-3 py-2 text-xs text-muted"
      >
        <span>{{ item.title }}</span>
        <span>{{ item.at }}</span>
      </div>
    </div>
  </details>
</template>
