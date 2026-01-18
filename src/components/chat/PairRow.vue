<script setup lang="ts">
import type { UIConversationPair } from '../../types/ui'
import UserBubble from './UserBubble.vue'
import AssistantBubble from './AssistantBubble.vue'

type PairRowProps = {
  pair: UIConversationPair
  debug: boolean
  onReveal?: (pair: UIConversationPair) => void
  onCopy?: (pair: UIConversationPair) => void
  onPin?: (pair: UIConversationPair) => void
  onExpand?: (pair: UIConversationPair) => void
}

const props = defineProps<PairRowProps>()
</script>

<template>
  <div class="group flex flex-col gap-4">
    <!-- ✅ 只有非 orphan 且有文本内容才渲染 UserBubble -->
    <div v-if="!props.pair.orphan && props.pair.user.text.trim()" class="flex w-full justify-start">
      <UserBubble :text="props.pair.user.text" :replayed="props.pair.user.replayed" />
    </div>

    <!-- ✅ 永远渲染 AgentBubble -->
    <div class="flex w-full justify-start">
      <AssistantBubble :pair="props.pair" :debug="props.debug" />
    </div>

    <div
      class="flex items-center gap-2 text-[11px] text-muted"
      :class="props.debug ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'"
    >
      <button type="button" class="hover:text-gray-200" @click="props.onCopy?.(props.pair)">Copy</button>
      <button type="button" class="hover:text-gray-200" @click="props.onPin?.(props.pair)">Pin</button>
      <button type="button" class="hover:text-gray-200" @click="props.onExpand?.(props.pair)">Expand</button>
      <button type="button" class="hover:text-gray-200" @click="props.onReveal?.(props.pair)">Reveal</button>
    </div>
  </div>
</template>
