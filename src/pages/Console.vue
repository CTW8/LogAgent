<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Listbox, ListboxButton, ListboxOption, ListboxOptions, Switch } from '@headlessui/vue'
import { DynamicScroller, DynamicScrollerItem } from 'vue-virtual-scroller'
import RailNav from '../components/layout/RailNav.vue'
import SessionDrawer from '../components/layout/SessionDrawer.vue'
import ProjectPicker from '../components/layout/ProjectPicker.vue'
import InspectorDrawer from '../components/layout/InspectorDrawer.vue'
import PairRow from '../components/chat/PairRow.vue'
import { useSessionStore } from '../stores/sessionStore'
import { useUiStore } from '../stores/uiStore'
import { formatDuration } from '../utils/format'
import { fetchProjects, interruptSession, updateSessionConfig } from '../api/sessionApi'
import type { ProjectEntry, UIConversationPair } from '../types/ui'

const sessionStore = useSessionStore()
const uiStore = useUiStore()

const composer = ref('')
const sending = ref(false)
const projectEntries = ref<ProjectEntry[]>([])
const projectRoot = ref('')
const projectLoading = ref(false)

const permissionOptions = [
  { label: 'Default', value: 'default' },
  { label: 'Plan', value: 'plan' },
  { label: 'Accept Edits', value: 'acceptEdits' },
  { label: 'Bypass', value: 'bypassPermissions' },
]
const modelOptions = [
  { label: 'Auto', value: null },
  { label: 'claude-sonnet-4-5-20250929', value: 'claude-sonnet-4-5-20250929' },
  { label: 'claude-opus-4-20250514', value: 'claude-opus-4-20250514' },
]

type PermissionOption = (typeof permissionOptions)[number]
type ModelOption = (typeof modelOptions)[number]

const selectedModel = ref<ModelOption>(modelOptions[0]!)
const selectedPermission = ref<PermissionOption>(permissionOptions[0]!)
const includePartial = ref(true)
const thinkingTokens = ref<number | null>(null)
const configReady = ref(false)

const pairs = computed<UIConversationPair[]>(() => sessionStore.activePairs)
const isRunning = computed(() => pairs.value.some((pair) => pair.status === 'running'))

const duration = computed(() => {
  const session = sessionStore.activeSession
  if (!session) return '--'
  return formatDuration(session.createdAt, session.updatedAt)
})

const statusLabel = computed(() => sessionStore.connectionStatus)
const runLabel = computed(() => (isRunning.value ? 'Running' : 'Idle'))

const sendMessage = async () => {
  if (!composer.value.trim() || sending.value) return
  sending.value = true
  try {
    await sessionStore.sendMessage(composer.value)
    composer.value = ''
  } finally {
    sending.value = false
  }
}

const handleRename = async (id: string) => {
  const session = sessionStore.sessions.find((item) => item.id === id)
  const current = session?.title ?? 'New session'
  const next = window.prompt('Rename session', current)
  if (!next || next.trim() === current) return
  await sessionStore.rename(id, next.trim())
}

const handleDelete = async (id: string) => {
  const session = sessionStore.sessions.find((item) => item.id === id)
  const label = session?.title ?? 'this session'
  if (!window.confirm(`Delete session "${label}"?`)) return
  await sessionStore.remove(id)
}

const openInspector = (pair: UIConversationPair) => {
  uiStore.openInspector(pair)
}

const copyJson = async (pair: UIConversationPair) => {
  try {
    await navigator.clipboard.writeText(JSON.stringify(pair.agent.rawMessages, null, 2))
  } catch {
    // no-op
  }
}

const copyUuid = async (pair: UIConversationPair) => {
  try {
    await navigator.clipboard.writeText(pair.pairId)
  } catch {
    // no-op
  }
}

const downloadTranscript = () => {
  const items = sessionStore.activePairs.flatMap((pair) =>
    pair.agent.rawMessages.map((message) => JSON.stringify(message)),
  )
  const blob = new Blob([items.join('\n')], { type: 'application/jsonl' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `session-${sessionStore.activeSessionId || 'unknown'}.jsonl`
  link.click()
  URL.revokeObjectURL(url)
}

const applyConfigPatch = async (patch: Record<string, unknown>) => {
  if (!sessionStore.activeSessionId) return
  try {
    await updateSessionConfig(sessionStore.activeSessionId, patch)
  } catch {
    // no-op
  }
}

const applyInterrupt = async () => {
  if (!sessionStore.activeSessionId || !isRunning.value) return
  try {
    await interruptSession(sessionStore.activeSessionId)
  } catch {
    // no-op
  }
}

watch(
  [selectedPermission, selectedModel, includePartial, thinkingTokens, () => sessionStore.activeSessionId],
  ([permission, model, partial, thinking, sessionId]) => {
    if (!sessionId) return
    if (!configReady.value) {
      configReady.value = true
      return
    }
    applyConfigPatch({
      permissionMode: permission.value,
      model: model.value,
      includePartialMessages: partial,
      maxThinkingTokens:
        thinking === null || !Number.isFinite(thinking) ? null : Math.max(0, Math.floor(thinking)),
      allowDangerouslySkipPermissions: permission.value === 'bypassPermissions',
    })
  },
  { deep: true },
)

watch(
  () => [uiStore.workspacePath, sessionStore.activeSessionId],
  ([path, sessionId]) => {
    if (!sessionId || !path) return
    applyConfigPatch({ cwd: path })
  },
  { immediate: true },
)

watch(
  () => sessionStore.activeSessionId,
  () => {
    configReady.value = false
  },
)

const loadProjects = async () => {
  projectLoading.value = true
  try {
    const data = await fetchProjects(projectRoot.value || undefined)
    projectEntries.value = data.entries
    projectRoot.value = data.root
  } catch {
    projectEntries.value = uiStore.recentProjects
    projectRoot.value = ''
  } finally {
    projectLoading.value = false
  }
}

const openProjectPicker = async () => {
  uiStore.openProjectPicker()
  await loadProjects()
}

const selectProject = async (path: string) => {
  uiStore.setWorkspace(path)
  uiStore.closeProjectPicker()
  if (sessionStore.activeSessionId) {
    await applyConfigPatch({ cwd: path })
  }
}

onMounted(async () => {
  document.documentElement.dataset.theme = uiStore.theme
  await sessionStore.init()
})
</script>

<template>
  <div class="flex min-h-screen bg-base text-gray-200">
    <RailNav
      :debug="uiStore.debug"
      @open="uiStore.toggleDrawer(true)"
      @project="openProjectPicker"
      @toggle-debug="uiStore.toggleDebug"
    />

    <SessionDrawer
      :open="uiStore.drawerOpen"
      :sessions="sessionStore.sessions"
      :active-id="sessionStore.activeSessionId"
      :workspace-name="uiStore.workspaceName"
      :workspace-path="uiStore.workspacePath || '~'"
      @close="uiStore.toggleDrawer(false)"
      @new="sessionStore.createNewSession"
      @select="sessionStore.setActiveSession"
      @rename="handleRename"
      @delete="handleDelete"
    />

    <ProjectPicker
      :open="uiStore.projectPickerOpen"
      :entries="projectEntries.length ? projectEntries : uiStore.recentProjects"
      :root="projectRoot"
      :current-path="uiStore.workspacePath"
      :loading="projectLoading"
      @close="uiStore.closeProjectPicker"
      @select="selectProject"
    />

    <InspectorDrawer
      :open="uiStore.inspectorOpen"
      :pair="uiStore.inspectorPair"
      @close="uiStore.closeInspector"
      @copy-json="copyJson"
      @copy-uuid="copyUuid"
      @download="downloadTranscript"
    />

    <main class="flex min-h-screen flex-1 flex-col">
      <div class="sticky top-0 z-20 border-b border-white/10 bg-base/90 backdrop-blur">
        <div class="mx-auto flex w-full max-w-thread items-center gap-4 px-6 py-3">
          <div class="flex-1">
            <div class="flex items-center gap-3 rounded-xl border border-white/10 bg-panel px-3 py-2">
              <span class="h-3 w-3 rounded-full border border-muted"></span>
              <input
                type="text"
                placeholder="Search project / Search sessions"
                class="flex-1 bg-transparent text-sm text-gray-200 placeholder:text-muted focus:outline-none"
              />
              <span class="rounded-md border border-white/10 px-2 py-0.5 text-[10px] text-muted">
                Cmd+K
              </span>
            </div>
          </div>
          <div class="flex items-center gap-3">
            <Switch
              v-model="uiStore.debug"
              class="relative inline-flex h-6 w-11 items-center rounded-full border border-white/10 bg-panel transition"
            >
              <span
                class="inline-block h-4 w-4 transform rounded-full bg-muted transition"
                :class="uiStore.debug ? 'translate-x-6 bg-emerald-400' : 'translate-x-1'"
              />
            </Switch>
            <button class="rounded-full border border-white/10 px-3 py-1 text-xs uppercase tracking-[0.2em] text-muted">
              Debug
            </button>
          </div>
        </div>
      </div>

      <section class="flex flex-1 justify-center">
        <div class="w-full max-w-thread px-6 pb-40 pt-8">
          <div class="flex items-start justify-between gap-8">
            <div>
              <div v-if="uiStore.projectName" class="text-xs uppercase tracking-[0.18em] text-muted">
                {{ uiStore.projectName }}
              </div>
              <h1 class="text-lg font-semibold text-gray-100">
                {{ sessionStore.activeSession?.title ?? 'Exploring current project architecture' }}
              </h1>
              <p class="mt-2 text-sm text-muted">
                Session {{ sessionStore.activeSession?.id ?? 'n/a' }}
              </p>
            </div>
            <div class="flex items-center gap-3">
              <span class="rounded-full border border-white/10 px-3 py-1 text-xs text-muted">
                {{ duration }}
              </span>
              <span
                class="rounded-full border border-white/10 px-3 py-1 text-[10px] uppercase tracking-[0.2em]"
                :class="statusLabel === 'connected' ? 'text-emerald-300' : 'text-muted'"
              >
                {{ statusLabel }}
              </span>
              <span
                class="rounded-full border border-white/10 px-3 py-1 text-[10px] uppercase tracking-[0.2em]"
                :class="isRunning ? 'text-amber-300' : 'text-muted'"
              >
                {{ runLabel }}
              </span>
            </div>
          </div>

          <div class="mt-8">
            <DynamicScroller
              :items="pairs"
              key-field="pairId"
              class="flex flex-col gap-6"
              :min-item-size="160"
            >
              <template #default="{ item, active }">
                <DynamicScrollerItem :item="item" :active="active">
                  <PairRow
                    :pair="item"
                    :debug="uiStore.debug"
                    @reveal="openInspector"
                    @copy="copyJson"
                    @expand="openInspector"
                    @pin="openInspector"
                  />
                </DynamicScrollerItem>
              </template>
            </DynamicScroller>
          </div>
        </div>
      </section>

      <form class="sticky bottom-0 z-10 bg-gradient-to-t from-base via-base/80 to-transparent" @submit.prevent="sendMessage">
        <div class="mx-auto w-full max-w-thread px-6 pb-8 pt-4">
          <div class="glass-panel rounded-2xl px-4 py-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex flex-wrap items-center gap-2">
                <Listbox v-model="selectedPermission">
                  <div class="relative">
                    <ListboxButton class="rounded-full border border-white/10 bg-panelStrong px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-muted">
                      {{ selectedPermission.label }}
                    </ListboxButton>
                    <ListboxOptions class="absolute left-0 mt-2 w-40 rounded-xl border border-white/10 bg-panel p-2 text-xs text-gray-100 shadow-soft">
                      <ListboxOption
                        v-for="mode in permissionOptions"
                        :key="mode.value"
                        :value="mode"
                        class="cursor-pointer rounded-lg px-2 py-1 hover:bg-white/5"
                      >
                        {{ mode.label }}
                      </ListboxOption>
                    </ListboxOptions>
                  </div>
                </Listbox>

                <Listbox v-model="selectedModel">
                  <div class="relative">
                    <ListboxButton class="rounded-full border border-white/10 bg-panelStrong px-3 py-1 text-[11px] text-muted">
                      {{ selectedModel.label }}
                    </ListboxButton>
                    <ListboxOptions class="absolute left-0 mt-2 w-56 rounded-xl border border-white/10 bg-panel p-2 text-xs text-gray-100 shadow-soft">
                      <ListboxOption
                        v-for="model in modelOptions"
                        :key="model.value ?? model.label"
                        :value="model"
                        class="cursor-pointer rounded-lg px-2 py-1 hover:bg-white/5"
                      >
                        {{ model.label }}
                      </ListboxOption>
                    </ListboxOptions>
                  </div>
                </Listbox>
              </div>

            </div>

            <div class="mt-3">
              <textarea
                v-model="composer"
                rows="3"
                placeholder="Ask anything... / Help me..."
                class="w-full resize-none rounded-xl border border-white/10 bg-input px-4 py-3 text-sm text-gray-100 placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-emerald-400/60"
              ></textarea>
            </div>

            <div class="mt-3 flex items-center justify-between">
              <div class="text-xs text-muted">
                {{ statusLabel === 'connected' ? runLabel : statusLabel === 'connecting' ? 'Connecting' : 'Offline' }}
              </div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="rounded-full border border-white/10 px-3 py-1 text-xs text-muted disabled:opacity-40"
                  :disabled="!isRunning"
                  @click="applyInterrupt"
                >
                  Interrupt
                </button>
                <button
                  type="submit"
                  class="rounded-full bg-emerald-500 px-4 py-2 text-xs font-semibold text-black transition hover:translate-y-[-1px] hover:shadow-soft"
                  :disabled="sending"
                >
                  Send
                </button>
              </div>
            </div>

            <details v-if="uiStore.debug" class="mt-3 text-xs text-muted">
              <summary class="cursor-pointer uppercase tracking-[0.2em] text-muted/80">Debug options</summary>
              <div class="mt-2 flex flex-wrap items-center gap-2">
                <div class="flex items-center gap-2 rounded-full border border-white/10 bg-panelStrong px-3 py-1 text-[11px] text-muted">
                  <span>Thinking</span>
                  <input
                    v-model.number="thinkingTokens"
                    type="number"
                    min="0"
                    placeholder="auto"
                    class="w-14 bg-transparent text-right text-[11px] text-gray-100 placeholder:text-muted focus:outline-none"
                  />
                </div>
                <div class="flex items-center gap-2 rounded-full border border-white/10 bg-panelStrong px-3 py-1 text-[11px] text-muted">
                  <span>Streaming</span>
                  <Switch
                    v-model="includePartial"
                    class="relative inline-flex h-4 w-8 items-center rounded-full border border-white/10 bg-panel transition"
                  >
                    <span
                      class="inline-block h-3 w-3 transform rounded-full bg-muted transition"
                      :class="includePartial ? 'translate-x-4 bg-emerald-400' : 'translate-x-1'"
                    />
                  </Switch>
                </div>
              </div>
            </details>
          </div>
        </div>
      </form>
    </main>
  </div>
</template>
