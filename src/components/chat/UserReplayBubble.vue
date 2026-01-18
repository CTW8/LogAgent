<script setup lang="ts">
type UserReplayBubbleProps = {
  text: string
}

const props = defineProps<UserReplayBubbleProps>()
</script>

<template>
  <div class="max-w-[720px] rounded-2xl border border-amber-400/30 bg-panel px-4 py-3 text-sm text-gray-100">
    <div class="mb-2 inline-flex rounded-full border border-amber-400/40 px-2 py-0.5 text-[10px] uppercase tracking-[0.18em] text-amber-300">
      Replayed
    </div>
    <div>{{ props.text }}</div>
  </div>
</template>
