<script setup lang="ts">
import type { UIMessage } from '../../types/ui'

type MessageRowProps = {
  message: UIMessage
  debug: boolean
  onReveal?: (message: UIMessage) => void
  onCopy?: (message: UIMessage) => void
  onPin?: (message: UIMessage) => void
  onExpand?: (message: UIMessage) => void
}

const props = defineProps<MessageRowProps>()
</script>

<template>
  <div class="group flex flex-col gap-2">
    <div class="flex items-start justify-between gap-4">
      <div class="text-xs uppercase tracking-[0.2em] text-muted">
        {{ props.message.title }}
      </div>
      <div
        class="flex items-center gap-3 text-[11px] uppercase tracking-[0.18em] text-muted"
        :class="props.debug ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'"
      >
        <span>{{ props.message.at }}</span>
        <span>{{ props.message.id }}</span>
      </div>
    </div>
    <div class="flex items-center gap-2">
      <div class="flex-1">
        <slot />
      </div>
      <div
        class="flex items-center gap-2 text-[11px] text-muted"
        :class="props.debug ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'"
      >
        <button type="button" class="hover:text-gray-200" @click="props.onCopy?.(props.message)">
          Copy
        </button>
        <button type="button" class="hover:text-gray-200" @click="props.onPin?.(props.message)">
          Pin
        </button>
        <button type="button" class="hover:text-gray-200" @click="props.onExpand?.(props.message)">
          Expand
        </button>
        <button type="button" class="hover:text-gray-200" @click="props.onReveal?.(props.message)">
          Reveal
        </button>
      </div>
    </div>
  </div>
</template>
