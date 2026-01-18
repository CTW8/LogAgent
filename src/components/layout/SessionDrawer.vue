<script setup lang="ts">
import { Dialog, DialogPanel, TransitionChild, TransitionRoot, Menu, MenuButton, MenuItems, MenuItem } from '@headlessui/vue'
import type { SessionMeta } from '../../types/ui'

type SessionDrawerProps = {
  open: boolean
  sessions: SessionMeta[]
  activeId: string
  workspaceName?: string
  workspacePath?: string
}

const props = defineProps<SessionDrawerProps>()
const emit = defineEmits<{
  (event: 'close'): void
  (event: 'new'): void
  (event: 'select', id: string): void
  (event: 'rename', id: string): void
  (event: 'delete', id: string): void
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
        <div class="fixed inset-0 bg-black/50" />
      </TransitionChild>

      <div class="fixed inset-0 flex">
        <TransitionChild
          as="template"
          enter="ease-out duration-200"
          enter-from="-translate-x-full"
          enter-to="translate-x-0"
          leave="ease-in duration-150"
          leave-from="translate-x-0"
          leave-to="-translate-x-full"
        >
          <DialogPanel class="w-72 border-r border-white/10 bg-[#0f0f10] px-4 py-5">
            <div class="space-y-1">
              <div class="text-sm font-medium text-gray-100">{{ props.workspaceName ?? 'LogAgent' }}</div>
              <div class="text-xs text-muted">{{ props.workspacePath ?? '~/Documents' }}</div>
            </div>
            <button
              class="mt-4 w-full rounded-xl border border-white/10 bg-panelStrong px-3 py-2 text-sm text-gray-100"
              type="button"
              @click="emit('new')"
            >
              + New session
            </button>
            <div class="mt-4 border-t border-white/10 pt-3">
              <div class="space-y-1">
              <div
                v-for="session in props.sessions"
                :key="session.id"
                class="group relative flex items-start gap-2 rounded-lg px-2 py-2 transition hover:bg-white/5"
                :class="session.id === props.activeId ? 'bg-white/10' : ''"
              >
                <span
                  class="mt-2 h-1.5 w-1.5 rounded-full"
                  :class="session.id === props.activeId ? 'bg-emerald-300' : 'bg-white/20'"
                ></span>
                <span
                  class="absolute left-0 top-2 h-5 w-[2px] rounded-full bg-emerald-300/80"
                  :class="session.id === props.activeId ? 'opacity-100' : 'opacity-0'"
                ></span>
                <button class="w-full text-left text-sm" type="button" @click="emit('select', session.id)">
                  {{ session.title }}
                </button>
                <Menu as="div" class="relative ml-auto">
                  <MenuButton
                    class="rounded-md border border-white/10 px-1.5 text-xs text-muted opacity-0 transition group-hover:opacity-100"
                  >
                    ⋯
                  </MenuButton>
                  <MenuItems
                    class="absolute right-0 mt-2 w-32 rounded-lg border border-white/10 bg-panel p-1 text-xs text-gray-100 shadow-soft"
                  >
                    <MenuItem v-slot="{ active }">
                      <button
                        type="button"
                        class="w-full rounded-md px-2 py-1 text-left"
                        :class="active ? 'bg-white/5' : ''"
                        @click="emit('rename', session.id)"
                      >
                        Rename
                      </button>
                    </MenuItem>
                    <MenuItem v-slot="{ active }">
                      <button
                        type="button"
                        class="w-full rounded-md px-2 py-1 text-left text-red-300"
                        :class="active ? 'bg-white/5' : ''"
                        @click="emit('delete', session.id)"
                      >
                        Delete
                      </button>
                    </MenuItem>
                  </MenuItems>
                </Menu>
              </div>
              </div>
            </div>
          </DialogPanel>
        </TransitionChild>
      </div>
    </Dialog>
  </TransitionRoot>
</template>
