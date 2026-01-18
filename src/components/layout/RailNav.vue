<script setup lang="ts">
type RailNavProps = {
  debug: boolean
}

const props = defineProps<RailNavProps>()
const emit = defineEmits<{
  (event: 'open'): void
  (event: 'project'): void
  (event: 'settings'): void
  (event: 'help'): void
  (event: 'toggle-debug'): void
}>()
</script>

<template>
  <nav class="sticky top-0 flex h-screen w-14 flex-col items-center gap-4 border-r border-white/10 bg-[#111111] py-4">
    <button
      type="button"
      class="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-panel"
      @click="emit('open')"
    >
      <span class="h-4 w-4 rounded bg-accent"></span>
    </button>

    <div class="flex flex-1 flex-col gap-2">
      <button
        type="button"
        class="flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-white/5 hover:text-gray-200"
        @click="emit('open')"
      >
        <span class="h-4 w-4 rounded border border-current"></span>
      </button>
      <button
        type="button"
        class="flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-white/5 hover:text-gray-200"
        @click="emit('project')"
      >
        <span class="text-lg">+</span>
      </button>
      <button
        type="button"
        class="flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-white/5 hover:text-gray-200"
        @click="emit('help')"
      >
        <span class="text-xs">?</span>
      </button>
    </div>

    <div class="flex flex-col gap-2 pb-2">
      <button
        type="button"
        class="flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-white/5 hover:text-gray-200"
        @click="emit('toggle-debug')"
      >
        <span
          class="h-4 w-4 rounded-full border border-current"
          :class="props.debug ? 'bg-emerald-500/40' : ''"
        ></span>
      </button>
      <button
        type="button"
        class="flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-white/5 hover:text-gray-200"
        @click="emit('settings')"
      >
        <span class="text-xs">...</span>
      </button>
    </div>
  </nav>
</template>
