<script setup lang="ts">
import { Dialog, DialogPanel, TransitionChild, TransitionRoot } from '@headlessui/vue'
import type { UIConversationPair } from '../../types/ui'

type InspectorDrawerProps = {
  open: boolean
  pair: UIConversationPair | null
}

const props = defineProps<InspectorDrawerProps>()
const emit = defineEmits<{
  (event: 'close'): void
  (event: 'copy-json', pair: UIConversationPair): void
  (event: 'copy-uuid', pair: UIConversationPair): void
  (event: 'download'): void
}>()
</script>

<template>
  <TransitionRoot :show="props.open" as="template">
    <Dialog class="relative z-40" @close="emit('close')">
      <TransitionChild
        as="template"
        enter="ease-out duration-200"
        enter-from="opacity-0"
        enter-to="opacity-100"
        leave="ease-in duration-150"
        leave-from="opacity-100"
        leave-to="opacity-0"
      >
        <div class="fixed inset-0 bg-black/40" />
      </TransitionChild>
      <div class="fixed inset-y-0 right-0 flex w-full max-w-md">
        <TransitionChild
          as="template"
          enter="ease-out duration-200"
          enter-from="translate-x-full"
          enter-to="translate-x-0"
          leave="ease-in duration-150"
          leave-from="translate-x-0"
          leave-to="translate-x-full"
        >
          <DialogPanel class="h-full w-full border-l border-white/10 bg-[#0f0f12] p-5">
            <div class="flex items-center justify-between">
              <div class="text-xs uppercase tracking-[0.2em] text-muted">Inspector</div>
              <button class="text-xs text-muted" type="button" @click="emit('close')">Close</button>
            </div>

            <div v-if="props.pair" class="mt-4 space-y-4 text-xs text-muted">
              <div class="rounded-lg border border-white/10 bg-black/30 p-3">
                <div class="text-[10px] uppercase tracking-[0.2em] text-muted">Meta</div>
                <div class="mt-2 space-y-1 text-sm text-gray-200">
                  <div>Pair: {{ props.pair.pairId }}</div>
                  <div>Session: {{ props.pair.sessionId }}</div>
                  <div>Status: {{ props.pair.status }}</div>
                  <div>User UUID: {{ props.pair.user.uuid || 'n/a' }}</div>
                  <div>Updated: {{ props.pair.updatedAt }}</div>
                  <div>Model: {{ props.pair.agent.metrics.model || 'auto' }}</div>
                  <div>Cost: {{ props.pair.agent.metrics.costUsd ?? '--' }}</div>
                  <div>
                    Tokens:
                    {{
                      props.pair.agent.metrics.tokensIn !== undefined ||
                      props.pair.agent.metrics.tokensOut !== undefined
                        ? `in=${props.pair.agent.metrics.tokensIn ?? 0} out=${props.pair.agent.metrics.tokensOut ?? 0}`
                        : '--'
                    }}
                  </div>
                </div>
              </div>

              <div class="flex flex-wrap gap-2">
                <button
                  class="rounded-full border border-white/10 px-3 py-1 text-[11px] uppercase tracking-[0.2em]"
                  type="button"
                  @click="emit('copy-uuid', props.pair)"
                >
                  Copy UUID
                </button>
                <button
                  class="rounded-full border border-white/10 px-3 py-1 text-[11px] uppercase tracking-[0.2em]"
                  type="button"
                  @click="emit('copy-json', props.pair)"
                >
                  Copy JSON
                </button>
                <button
                  class="rounded-full border border-white/10 px-3 py-1 text-[11px] uppercase tracking-[0.2em]"
                  type="button"
                  @click="emit('download')"
                >
                  Download JSONL
                </button>
              </div>

              <div class="rounded-lg border border-white/10 bg-black/30 p-3">
                <div class="text-[10px] uppercase tracking-[0.2em] text-muted">Raw</div>
                <pre class="mt-2 max-h-[360px] overflow-auto text-[11px] text-gray-200">
{{ JSON.stringify(props.pair.agent.rawMessages, null, 2) }}
                </pre>
              </div>
            </div>
            <div v-else class="mt-6 text-sm text-muted">Select a pair to inspect.</div>
          </DialogPanel>
        </TransitionChild>
      </div>
    </Dialog>
  </TransitionRoot>
</template>
