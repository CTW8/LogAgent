<script setup lang="ts">
type UserBubbleProps = {
  text: string
  replayed?: boolean
}

const props = defineProps<UserBubbleProps>()
</script>

<template>
  <div class="w-full max-w-bubble rounded-2xl border border-white/10 bg-panel px-4 py-3 text-sm text-gray-100">
    <div class="mb-3 flex items-center gap-3">
      <div class="flex h-8 w-8 items-center justify-center rounded-full bg-slate-500/20 text-xs font-semibold text-slate-200">
        U
      </div>
      <div class="text-[11px] uppercase tracking-[0.2em] text-muted">User</div>
      <div
        v-if="props.replayed"
        class="inline-flex rounded-full border border-amber-400/40 px-2 py-0.5 text-[10px] uppercase tracking-[0.18em] text-amber-300"
      >
        Replayed
      </div>
    </div>
    <div>{{ props.text }}</div>
  </div>
</template>
