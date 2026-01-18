<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Dialog, DialogPanel, TransitionChild, TransitionRoot } from '@headlessui/vue'
import type { ProjectEntry } from '../../types/ui'

type ProjectPickerProps = {
  open: boolean
  entries: ProjectEntry[]
  root: string
  currentPath: string
  loading?: boolean
}

const props = defineProps<ProjectPickerProps>()
const emit = defineEmits<{
  (event: 'close'): void
  (event: 'select', path: string): void
}>()

const query = ref('')

watch(
  () => props.open,
  (open) => {
    if (open) {
      query.value = ''
    }
  },
)

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return props.entries
  return props.entries.filter((entry) => entry.path.toLowerCase().includes(q))
})

const canUseTypedPath = computed(() => {
  const q = query.value.trim()
  return q.length > 2 && (q.includes('/') || q.startsWith('~'))
})

const selectPath = (path: string) => {
  emit('select', path)
}
</script>

<template>
  <TransitionRoot :show="props.open" as="template">
    <Dialog class="relative z-50" @close="emit('close')">
      <TransitionChild
        as="template"
        enter="ease-out duration-200"
        enter-from="opacity-0"
        enter-to="opacity-100"
        leave="ease-in duration-150"
        leave-from="opacity-100"
        leave-to="opacity-0"
      >
        <div class="fixed inset-0 bg-black/50" />
      </TransitionChild>

      <div class="fixed inset-0 flex items-center justify-center px-4">
        <TransitionChild
          as="template"
          enter="ease-out duration-200"
          enter-from="opacity-0 scale-95"
          enter-to="opacity-100 scale-100"
          leave="ease-in duration-150"
          leave-from="opacity-100 scale-100"
          leave-to="opacity-0 scale-95"
        >
          <DialogPanel class="w-full max-w-lg rounded-2xl border border-white/10 bg-panel p-4 shadow-soft">
            <div class="flex items-center justify-between">
              <div class="text-sm font-medium text-gray-100">Open project</div>
              <button class="text-xs text-muted" type="button" @click="emit('close')">✕</button>
            </div>

            <div class="mt-4 flex items-center gap-2 rounded-xl border border-white/10 bg-panelStrong px-3 py-2">
              <span class="text-xs text-muted">🔍</span>
              <input
                v-model="query"
                type="text"
                placeholder="Search folders"
                class="w-full bg-transparent text-sm text-gray-100 placeholder:text-muted focus:outline-none"
              />
            </div>

            <div class="mt-3 text-xs text-muted">Root: {{ props.root || '~' }}</div>

            <div class="mt-3 max-h-64 space-y-1 overflow-auto">
              <div v-if="props.loading" class="px-3 py-2 text-xs text-muted">Loading folders...</div>
              <button
                v-for="entry in filtered"
                :key="entry.path"
                type="button"
                class="flex w-full items-center gap-2 rounded-lg border border-transparent px-3 py-2 text-left text-sm text-gray-100 transition hover:border-white/10 hover:bg-white/5"
                @click="selectPath(entry.path)"
              >
                <span class="text-xs">📁</span>
                <span class="truncate">{{ entry.path }}</span>
              </button>
            </div>

            <button
              v-if="canUseTypedPath"
              type="button"
              class="mt-3 w-full rounded-xl border border-white/10 bg-panelStrong px-3 py-2 text-sm text-gray-100"
              @click="selectPath(query)"
            >
              Use path: {{ query }}
            </button>

            <div v-if="props.currentPath" class="mt-4 text-xs text-muted">
              Current: {{ props.currentPath }}
            </div>
          </DialogPanel>
        </TransitionChild>
      </div>
    </Dialog>
  </TransitionRoot>
</template>
