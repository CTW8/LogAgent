<script setup lang="ts">
import { computed, ref } from 'vue'
import type { PairStep, UIConversationPair } from '../../types/ui'
import { formatClock, formatDuration } from '../../utils/format'
import ResponseMarkdown from './ResponseMarkdown.vue'

type AssistantBubbleProps = {
  pair: UIConversationPair
  debug: boolean
}

const props = defineProps<AssistantBubbleProps>()

const stepsOpen = ref(false)

type StepGroup = {
  id: string
  kind: 'thought' | 'single'
  header: PairStep
  items: PairStep[]
}

const responseMarkdown = computed(() => props.pair.agent.responseMarkdown.trim())
const splitLead = (markdown: string) => {
  const normalized = markdown.trimStart()
  const lines = normalized.split(/\r?\n/)
  const firstLine = lines.find((line) => line.trim().length > 0) ?? ''
  if (!firstLine) return { lead: '', rest: normalized }
  const index = normalized.indexOf(firstLine)
  const rest = normalized.slice(index + firstLine.length).replace(/^\s*\n/, '').trimStart()
  const hasMore = rest.trim().length > 0
  const isHeading = firstLine.trim().startsWith('#')
  if (!hasMore || firstLine.trim().length > 140 || isHeading) {
    return { lead: '', rest: normalized }
  }
  return { lead: firstLine.trim(), rest }
}

const derivedLead = computed(() => splitLead(responseMarkdown.value).lead)
const leadText = computed(() => props.pair.agent.lead?.trim() || derivedLead.value)
const responseBody = computed(() => {
  if (props.pair.agent.lead?.trim()) return responseMarkdown.value
  return splitLead(responseMarkdown.value).rest
})
const showResponse = computed(() => responseBody.value && props.pair.status !== 'running')

const steps = computed(() => props.pair.agent.steps.slice())
const orderedSteps = computed(() => steps.value)

// ✅ 可见 steps：只隐藏 assistant_delta
const visibleSteps = computed(() => {
  return orderedSteps.value.filter((step) => step.type !== 'assistant_delta')
})

const modelLabel = computed(() => props.pair.agent.metrics.model || 'auto')
const modeLabel = computed(() => (props.pair.agent.mode ? props.pair.agent.mode.toUpperCase() : ''))
const statusLabel = computed(() => {
  if (props.pair.status === 'error') return 'ERROR'
  if (props.pair.status === 'complete') return 'COMPLETE'
  if (props.pair.status === 'running') return 'RUNNING'
  if (props.pair.status === 'aborted') return 'ABORTED'
  return 'IDLE'
})
const durationLabel = computed(() => {
  const duration = props.pair.agent.metrics.durationMs
  if (typeof duration === 'number' && Number.isFinite(duration)) {
    const minutes = Math.floor(duration / 60000)
    const seconds = Math.floor((duration % 60000) / 1000)
    return `${minutes}m ${seconds}s`
  }
  return formatDuration(props.pair.createdAt, props.pair.updatedAt)
})

const placeholderText = computed(() => {
  if (props.pair.status === 'running') return 'Awaiting response...'
  if (props.pair.status === 'error') return 'An error occurred'
  if (props.pair.status === 'aborted') return 'Request aborted'
  return 'No response'
})

const metaChips = computed(() => {
  const meta = props.pair.agent.metrics
  const chips: Array<{ label: string; value: string }> = []
  if (typeof meta.costUsd === 'number') chips.push({ label: 'Cost', value: `$${meta.costUsd.toFixed(6)}` })
  if (typeof meta.tokensIn === 'number' || typeof meta.tokensOut === 'number') {
    chips.push({
      label: 'Tokens',
      value: `in=${meta.tokensIn ?? 0} out=${meta.tokensOut ?? 0}`,
    })
  }
  if (meta.modelUsage) chips.push({ label: 'Model usage', value: meta.modelUsage })
  if (meta.permissionDenials) chips.push({ label: 'Permissions', value: meta.permissionDenials })
  if (meta.uuid) chips.push({ label: 'UUID', value: meta.uuid })
  return chips
})

const stepCount = computed(() => visibleSteps.value.length)
const hasSteps = computed(() => stepCount.value > 0)
const nestableTypes = new Set<PairStep['type']>([
  'tool_call',
  'tool_result',
  'subagent_start',
  'subagent_stop',
  'assistant_delta',
  'streaming',
])
const groupedSteps = computed<StepGroup[]>(() => {
  const groups: StepGroup[] = []
  let current: StepGroup | null = null
  const pending: PairStep[] = []
  const fallbackTitle = leadText.value || 'Execution steps'

  for (const step of visibleSteps.value) {
    if (step.type === 'thought_title') {
      const group: StepGroup = {
        id: step.id,
        kind: 'thought',
        header: step,
        items: [],
      }
      if (pending.length) {
        group.items.push(...pending.splice(0, pending.length))
      }
      groups.push(group)
      current = group
      continue
    }

    if (current && nestableTypes.has(step.type)) {
      current.items.push(step)
      continue
    }

    if (!current && nestableTypes.has(step.type)) {
      pending.push(step)
      continue
    }

    groups.push({
      id: step.id,
      kind: 'single',
      header: step,
      items: [],
    })
  }

  if (pending.length) {
    const header: PairStep = {
      id: `thought-${pending[0]?.id ?? 'pending'}`,
      type: 'thought_title',
      title: fallbackTitle,
      createdAt: pending[0]?.createdAt ?? new Date().toISOString(),
      status: 'running',
    }
    groups.push({
      id: header.id,
      kind: 'thought',
      header,
      items: pending,
    })
  }

  return groups
})
const stepIcon = (step: PairStep) => {
  switch (step.type) {
    case 'thought_title':
      return '🧠'
    case 'assistant_delta':
      return '⏳'
    case 'subagent_start':
      return '🧩'
    case 'subagent_stop':
      return '🧩'
    case 'tool_call':
      return '🛠️'
    case 'tool_result':
      return '📦'
    case 'system_init':
      return '⚙️'
    case 'compact_boundary':
      return '🧩'
    case 'result':
      return '✅'
    case 'streaming':
      return '⌛'
    default:
      return '•'
  }
}

const isLargeDetails = (step: PairStep) => (step.details ? step.details.length > 800 : false)
</script>

<template>
  <div class="w-full max-w-bubble rounded-2xl border border-white/10 bg-panel px-4 py-4 text-sm text-gray-200">
    <div class="flex items-start justify-between">
      <div class="flex items-center gap-3">
        <div class="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-semibold text-emerald-300">
          A
        </div>
        <div>
          <div class="text-[11px] uppercase tracking-[0.2em] text-muted">Agent</div>
          <div class="mt-1 flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-muted">
            <span class="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-muted">
              {{ modelLabel }}
            </span>
            <span
              v-if="modeLabel"
              class="rounded-full border border-white/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.18em] text-muted"
            >
              {{ modeLabel }}
            </span>
            <span
              class="rounded-full border border-white/10 px-2 py-0.5 text-[10px]"
              :class="{
                'text-red-300': props.pair.status === 'error',
                'text-amber-300': props.pair.status === 'running' || props.pair.status === 'aborted',
                'text-emerald-300': props.pair.status === 'complete'
              }"
            >
              {{ statusLabel }}
            </span>
            <!-- ✅ 进度指示器：参考 OpenCode 设计 -->
            <span v-if="props.pair.status === 'running'" class="text-[10px] text-muted/60">
              · {{ durationLabel }}
            </span>
          </div>
        </div>
      </div>
      <div v-if="props.debug" class="text-[11px] uppercase tracking-[0.18em] text-muted">
        {{ formatClock(props.pair.updatedAt) }}
      </div>
    </div>

    <div v-if="leadText" class="mt-3 text-sm text-muted">{{ leadText }}</div>

    <button
      v-if="hasSteps"
      type="button"
      class="mt-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-panelStrong px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-muted"
      @click="stepsOpen = !stepsOpen"
    >
      <span>{{ stepsOpen ? 'Hide steps' : 'Show steps' }}</span>
      <span>· {{ durationLabel }}</span>
      <span>· {{ stepCount }}</span>
    </button>

    <div
      v-if="hasSteps && stepsOpen"
      class="mt-3 overflow-hidden rounded-xl border border-white/10 bg-panelStrong"
    >
      <div
        v-for="group in groupedSteps"
        :key="group.id"
        class="border-t border-white/10 px-3 py-2 text-xs text-muted first:border-t-0"
      >
        <details v-if="group.kind === 'thought'" class="text-xs text-muted" open>
          <summary class="flex cursor-pointer items-center justify-between gap-3 text-[11px] text-muted/90">
            <span class="flex items-center gap-2">
              <span>{{ stepIcon(group.header) }}</span>
              <span>{{ group.header.title }}</span>
            </span>
            <span class="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-muted/50">
              <span v-if="group.items.length">{{ group.items.length }} steps</span>
              <span>▾</span>
            </span>
          </summary>
          <div v-if="group.items.length" class="mt-2 space-y-2 border-l border-white/10 pl-3">
            <details
              v-for="step in group.items"
              :key="step.id"
              class="text-[11px] text-muted/80"
            >
              <summary class="flex cursor-pointer items-center justify-between gap-3">
                <span class="flex items-center gap-2">
                  <span>{{ stepIcon(step) }}</span>
                  <span>{{ step.title }}</span>
                </span>
                <span class="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-muted/50">
                  <span v-if="step.status">{{ step.status }}</span>
                  <span>▾</span>
                </span>
              </summary>
              <div v-if="step.summary" class="mt-1 text-[11px] text-muted/70">{{ step.summary }}</div>
              <details v-if="step.details && isLargeDetails(step)" class="mt-2">
                <summary class="cursor-pointer text-[10px] uppercase tracking-[0.18em] text-muted/60">Expand</summary>
                <pre class="mt-2 max-h-80 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-gray-200">
{{ step.details }}
                </pre>
              </details>
              <pre
                v-else-if="step.details"
                class="mt-2 max-h-80 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-gray-200"
              >
{{ step.details }}
              </pre>
              <pre v-else-if="props.debug && step.raw" class="mt-2 max-h-40 overflow-auto text-[11px] text-gray-200">
{{ JSON.stringify(step.raw, null, 2) }}
              </pre>
            </details>
          </div>
        </details>
        <details v-else class="text-xs text-muted">
          <summary class="flex cursor-pointer items-center justify-between gap-3 text-[11px] text-muted/80">
            <span class="flex items-center gap-2">
              <span>{{ stepIcon(group.header) }}</span>
              <span>{{ group.header.title }}</span>
            </span>
            <span class="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-muted/50">
              <span v-if="group.header.status">{{ group.header.status }}</span>
              <span>▾</span>
            </span>
          </summary>
          <div v-if="group.header.summary" class="mt-1 text-[11px] text-muted/70">{{ group.header.summary }}</div>
          <details v-if="group.header.details && isLargeDetails(group.header)" class="mt-2">
            <summary class="cursor-pointer text-[10px] uppercase tracking-[0.18em] text-muted/60">Expand</summary>
            <pre class="mt-2 max-h-80 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-gray-200">
{{ group.header.details }}
            </pre>
          </details>
          <pre
            v-else-if="group.header.details"
            class="mt-2 max-h-80 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-gray-200"
          >
{{ group.header.details }}
          </pre>
          <pre
            v-else-if="props.debug && group.header.raw"
            class="mt-2 max-h-40 overflow-auto text-[11px] text-gray-200"
          >
{{ JSON.stringify(group.header.raw, null, 2) }}
          </pre>
        </details>
      </div>
    </div>

    <div v-if="showResponse" class="mt-4 space-y-4 text-sm leading-7 text-gray-200">
      <div class="text-[11px] uppercase tracking-[0.2em] text-muted">Response</div>
      <ResponseMarkdown :markdown="responseBody" />
    </div>
    <div v-else-if="!leadText" class="mt-3 text-sm text-muted">{{ placeholderText }}</div>

    <div v-if="props.debug && metaChips.length" class="mt-3 flex flex-wrap gap-2 text-[11px] text-muted">
      <span
        v-for="chip in metaChips"
        :key="chip.label"
        class="rounded-full border border-white/10 px-2 py-0.5"
      >
        {{ chip.label }}: {{ chip.value }}
      </span>
    </div>
  </div>
</template>
