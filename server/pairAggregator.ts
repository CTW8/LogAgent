import { randomUUID } from 'node:crypto'
import path from 'node:path'
import type { StreamEnvelope } from './types'

// ============================================================================
// Types
// ============================================================================

type PairStepType =
  | 'system_init'
  | 'thought_title'
  | 'assistant_delta'
  | 'subagent_start'
  | 'subagent_stop'
  | 'streaming'
  | 'tool_call'
  | 'tool_result'
  | 'compact_boundary'
  | 'result'
  | 'note'

export type PairStep = {
  id: string
  type: PairStepType
  title: string
  summary?: string
  details?: string
  raw?: unknown
  groupId?: string
  status?: 'pending' | 'running' | 'success' | 'error'
  createdAt: string
}

export type PairMetrics = {
  durationMs?: number
  costUsd?: number
  tokensIn?: number
  tokensOut?: number
  modelUsage?: string
  permissionDenials?: string
  model?: string
  uuid?: string
}

export type UIConversationPair = {
  pairId: string
  sessionId: string
  user: {
    uuid?: string
    text: string
    createdAt: string
    replayed?: boolean
  }
  agent: {
    lead?: string
    responseMarkdown: string
    steps: PairStep[]
    metrics: PairMetrics
    mode?: 'default' | 'plan' | 'acceptEdits' | 'bypassPermissions'
    rawMessages: unknown[]
  }
  createdAt: string
  updatedAt: string
  status: 'idle' | 'running' | 'complete' | 'error' | 'aborted'
  orphan?: boolean
}

export type PairEvent =
  | { event: 'pair_created'; data: UIConversationPair }
  | {
      event: 'pair_patch'
      data: {
        pairId: string
        sessionId: string
        updatedAt: string
        user?: UIConversationPair['user']
        agent?: Partial<UIConversationPair['agent']>
      }
    }
  | {
      event: 'pair_finished'
      data: {
        pairId: string
        sessionId: string
        updatedAt: string
        status: 'complete' | 'error' | 'aborted'
        agent?: Partial<UIConversationPair['agent']>
      }
    }

type AggregationState = {
  currentPair: UIConversationPair | null
  pendingSteps: PairStep[]
  pendingMeta: Partial<PairMetrics>
  pendingMode: UIConversationPair['agent']['mode'] | null
  streamState: {
    stepId: string | null
    thoughtStepId: string | null
    charCount: number
    buffer: string
  }
}

// ============================================================================
// Utilities
// ============================================================================

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const asString = (value: unknown, fallback = '') =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : fallback

const extractText = (content: unknown): string => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((item) => {
      if (!isRecord(item)) return ''
      if (item.type === 'text' && typeof item.text === 'string') return item.text
      return ''
    })
    .filter(Boolean)
    .join('\n')
}

const truncate = (value: string, max = 90): string =>
  value.length > max ? `${value.slice(0, max - 1)}…` : value

const safeBasename = (value: string): string => {
  if (!value) return 'file'
  return path.basename(value)
}

const inferToolTitle = (name: string, input: Record<string, unknown>): { title: string; summary?: string } => {
  const lower = name.toLowerCase()
  const description = asString(input.description, '')
  const command = asString(input.command ?? input.cmd ?? input.shell_command, '')
  const filePath = asString(input.path ?? input.file_path ?? input.file, '')
  const pattern = asString(input.pattern ?? input.glob ?? input.query, '')

  if (lower.includes('bash') || lower.includes('shell')) {
    const title = `Shell ${truncate(description || command || 'command')}`
    return { title, summary: command || description }
  }
  if (lower.includes('read')) {
    return { title: `Read ${safeBasename(filePath || 'file')}`, summary: filePath || undefined }
  }
  if (lower.includes('write')) {
    return { title: `Write ${safeBasename(filePath || 'file')}`, summary: filePath || undefined }
  }
  if (lower.includes('edit')) {
    return { title: `Edit ${safeBasename(filePath || 'file')}`, summary: filePath || undefined }
  }
  if (lower.includes('glob')) {
    return { title: `Glob ${pattern || '*'}`, summary: pattern || undefined }
  }
  if (lower.includes('grep')) {
    return { title: `Grep ${pattern || ''}`.trim(), summary: pattern || undefined }
  }
  if (lower.includes('web')) {
    const url = asString(input.url ?? input.link ?? input.query, '')
    let host = 'web'
    if (url) {
      try {
        host = new URL(url).host || host
      } catch {
        host = truncate(url, 40)
      }
    }
    if (lower.includes('search')) {
      return { title: `Web Search ${truncate(url || '', 60)}`.trim(), summary: url || undefined }
    }
    if (lower.includes('fetch')) {
      return { title: `Web Fetch ${host}`, summary: url || undefined }
    }
    return { title: `Web ${host}`, summary: url || undefined }
  }

  return { title: `Tool ${name}`, summary: description || undefined }
}

const formatToolDetails = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return undefined
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return undefined
  }
}

const extractThoughtTitle = (value: string): string => {
  const cleaned = value.replace(/^\s*#+\s+/gm, '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return ''
  const match = cleaned.match(/(.+?[.!?。！？]|.+?)(\s|$)/)
  const sentence = (match?.[1] ?? cleaned).trim()
  if (!sentence) return ''
  const truncated = truncate(sentence, 60)
  return truncated.replace(/^[#\s]+/, '').trim()
}

const extractToolSteps = (content: unknown, at: string): PairStep[] => {
  if (!Array.isArray(content)) return []
  const steps: PairStep[] = []

  for (const item of content) {
    if (!isRecord(item)) continue
    const itemType = asString(item.type, '')

    if (itemType.includes('tool_use')) {
      const name = asString(item.name, 'tool')
      const toolUseId = asString(item.id ?? item.tool_use_id, '')
      const input = isRecord(item.input) ? (item.input as Record<string, unknown>) : {}
      const { title, summary } = inferToolTitle(name, input)
      steps.push({
        id: randomUUID(),
        type: 'tool_call',
        title,
        summary,
        details: formatToolDetails(item.input),
        raw: item,
        groupId: toolUseId || undefined,
        status: 'running',
        createdAt: at,
      })
    }

    if (itemType.includes('tool_result')) {
      const toolUseId = asString(item.tool_use_id ?? item.id, 'tool_result')
      const details = formatToolDetails(item.content ?? item.output ?? item.result)
      steps.push({
        id: randomUUID(),
        type: 'tool_result',
        title: `Tool result · ${toolUseId}`,
        details,
        raw: item,
        groupId: toolUseId || undefined,
        status: 'success',
        createdAt: at,
      })
    }
  }

  return steps
}

const formatDuration = (startIso: string, endIso: string): string | undefined => {
  const start = new Date(startIso).getTime()
  const end = new Date(endIso).getTime()
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return undefined
  const diff = end - start
  const minutes = Math.floor(diff / 60000)
  const seconds = Math.floor((diff % 60000) / 1000)
  return `${minutes}m ${seconds}s`
}

const durationMs = (startIso: string, endIso: string): number | undefined => {
  const start = new Date(startIso).getTime()
  const end = new Date(endIso).getTime()
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return undefined
  return end - start
}

// ============================================================================
// PairAggregator
// ============================================================================

export class PairAggregator {
  private states = new Map<string, AggregationState>()

  // --------------------------------------------------------------------------
  // State management
  // --------------------------------------------------------------------------

  private getState(sessionId: string): AggregationState {
    const existing = this.states.get(sessionId)
    if (existing) return existing

    const next: AggregationState = {
      currentPair: null,
      pendingSteps: [],
      pendingMeta: {},
      pendingMode: null,
      streamState: {
        stepId: null,
        thoughtStepId: null,
        charCount: 0,
        buffer: '',
      },
    }
    this.states.set(sessionId, next)
    return next
  }

  private getLastOpenPair(sessionId: string): UIConversationPair | null {
    const state = this.states.get(sessionId)
    if (!state) return null

    const pair = state.currentPair
    if (!pair) return null

    // ✅ 修改：running 状态才算"open"，用于判断是否需要 abort
    if (pair.status !== 'running') return null

    return pair
  }
  
  // --------------------------------------------------------------------------
  // Pair creation (ONLY from user messages)
  // --------------------------------------------------------------------------
  private createPairFromUser(
    sessionId: string,
    text: string,
    at: string,
    uuid?: string,
    replayed?: boolean,
  ): UIConversationPair {
    // GUARD: This function should ONLY be called from user message handling
    // We don't enforce runtime check for performance, but this is the contract
    return {
      pairId: uuid || randomUUID(),
      sessionId,
      user: {
        uuid,
        text,
        createdAt: at,
        replayed,
      },
      agent: {
        responseMarkdown: '',
        steps: [],
        metrics: {},
        rawMessages: [],
      },
      createdAt: at,
      updatedAt: at,
      status: 'running',
    }
  }

  private mergeToolSteps(pair: UIConversationPair, steps: PairStep[]): PairStep[] {
    if (!steps.length) return []
    const appended: PairStep[] = []

    for (const step of steps) {
      if (step.groupId && (step.type === 'tool_result' || step.type === 'tool_call')) {
        const existing = pair.agent.steps.find(
          (item) =>
            item.groupId === step.groupId && (item.type === 'tool_call' || item.type === 'tool_result'),
        )
        if (existing) {
          if (step.type === 'tool_call') {
            if (existing.type === 'tool_result') {
              existing.type = 'tool_call'
            }
            existing.title = step.title || existing.title
            existing.summary = step.summary ?? existing.summary
            if (step.details) {
              existing.details = step.details
            }
            existing.status = step.status ?? existing.status ?? 'running'
          } else {
            existing.status = step.status ?? 'success'
            if (step.details && existing.details) {
              existing.details = `Input:\n${existing.details}\n\nOutput:\n${step.details}`
            } else if (step.details) {
              existing.details = step.details
            }
          }
          existing.raw = step.raw ?? existing.raw
          appended.push(existing)
          continue
        }
      }
      pair.agent.steps.push(step)
      appended.push(step)
    }

    return appended
  }

  private bufferPending(state: AggregationState, message: Record<string, unknown>, at: string): void {
    const type = asString(message.type, 'unknown')

    if (type === 'stream_event' || type === 'assistant' || type === 'result') {
      return
    }

    if (type === 'system') {
      const subtype = asString(message.subtype, 'system')
      if (subtype === 'init') {
        const model = asString(message.model, 'unknown')
        const permission = asString(message.permissionMode, 'default')
        const tools = Array.isArray(message.tools) ? message.tools.length : 0
        state.pendingSteps.push({
          id: randomUUID(),
          type: 'system_init',
          title: `system init · model=${model} · permission=${permission} · tools=${tools}`,
          raw: message,
          createdAt: at,
        })
        if (model) {
          state.pendingMeta.model = model
        }
        state.pendingMode = permission as UIConversationPair['agent']['mode']
        return
      }
      if (subtype === 'compact_boundary') {
        const compact = isRecord(message.compact_metadata) ? message.compact_metadata : {}
        const trigger = asString(compact.trigger, 'auto')
        const preTokens = asString(compact.pre_tokens, '')
        state.pendingSteps.push({
          id: randomUUID(),
          type: 'compact_boundary',
          title: `compact boundary · trigger=${trigger}${preTokens ? ` · pre_tokens=${preTokens}` : ''}`,
          raw: message,
          createdAt: at,
        })
        return
      }
    }

    if (type === 'tool_progress') {
      state.pendingSteps.push({
        id: randomUUID(),
        type: 'tool_call',
        title: `tool progress · ${asString(message.tool_name, 'tool')}`,
        raw: message,
        createdAt: at,
      })
    }
  }

  // --------------------------------------------------------------------------
  // Message handlers
  // --------------------------------------------------------------------------

  private handleUser(
    sessionId: string,
    message: Record<string, unknown>,
    at: string,
  ): PairEvent[] {
    const state = this.getState(sessionId)
    const events: PairEvent[] = []

    // Extract user input
    const content = isRecord(message.message) ? message.message.content : message.message
    const text = extractText(content)
    const uuid = asString((message as any).uuid, '') || asString((message as any).message?.uuid, '')
    const replayed = Boolean((message as any).isReplay)
    const isSynthetic = Boolean((message as any).isSynthetic)
    const parentToolUseId = asString((message as any).parent_tool_use_id, '')
    const toolSteps = extractToolSteps(content, at)
    const toolResultPayload = (message as any).tool_use_result

    if (parentToolUseId && !isSynthetic) {
      const pair = state.currentPair
      const details = toolResultPayload ? formatToolDetails(toolResultPayload) : text || undefined
      const step: PairStep = {
        id: randomUUID(),
        type: 'tool_result',
        title: `Tool result · ${parentToolUseId}`,
        details,
        raw: message,
        groupId: parentToolUseId,
        status: 'success',
        createdAt: at,
      }
      if (pair) {
        const appended = this.mergeToolSteps(pair, [step])
        pair.agent.rawMessages.push(message)
        pair.updatedAt = at
        events.push({
          event: 'pair_patch',
          data: {
            pairId: pair.pairId,
            sessionId,
            updatedAt: at,
            agent: { steps: appended },
          },
        })
      } else {
        state.pendingSteps.push(step)
      }
      return events
    }

    const shouldCreatePair = isSynthetic || replayed || text.trim().length > 0

    if (!shouldCreatePair) {
      const pair = state.currentPair
      if (pair) {
        if (toolSteps.length > 0) {
          const appended = this.mergeToolSteps(pair, toolSteps)
          pair.agent.rawMessages.push(message)
          pair.updatedAt = at
          events.push({
            event: 'pair_patch',
            data: {
              pairId: pair.pairId,
              sessionId,
              updatedAt: at,
              agent: { steps: appended },
            },
          })
        } else {
          const step: PairStep = {
            id: randomUUID(),
            type: 'note',
            title: 'user message (internal)',
            raw: message,
            createdAt: at,
          }
          pair.agent.steps.push(step)
          pair.agent.rawMessages.push(message)
          pair.updatedAt = at
          events.push({
            event: 'pair_patch',
            data: {
              pairId: pair.pairId,
              sessionId,
              updatedAt: at,
              agent: { steps: [step] },
            },
          })
        }
      } else {
        if (toolSteps.length > 0) {
          state.pendingSteps.push(...toolSteps)
        } else {
          state.pendingSteps.push({
            id: randomUUID(),
            type: 'note',
            title: 'user message (internal)',
            raw: message,
            createdAt: at,
          })
        }
      }
      return events
    }

    // ✅ 关闭上一轮：只有 running 状态才需要 abort
    // 如果是 complete/error，说明已经正常结束，不需要 abort
    const prevPair = this.getLastOpenPair(sessionId)
    if (prevPair && prevPair.status === 'running') {
      prevPair.status = 'aborted'
      events.push({
        event: 'pair_finished',
        data: {
          pairId: prevPair.pairId,
          sessionId,
          updatedAt: at,
          status: 'aborted',
        },
      })
    }

    // Create new pair
    const pair = this.createPairFromUser(sessionId, text || ' ', at, uuid || undefined, replayed)

    // Attach pending steps (if any)
    if (state.pendingSteps.length > 0) {
      pair.agent.steps.push(...state.pendingSteps)
      state.pendingSteps = []
    }
    if (Object.keys(state.pendingMeta).length > 0) {
      pair.agent.metrics = { ...pair.agent.metrics, ...state.pendingMeta }
      state.pendingMeta = {}
    }
    if (state.pendingMode) {
      pair.agent.mode = state.pendingMode
      state.pendingMode = null
    }
    if (toolSteps.length > 0) {
      this.mergeToolSteps(pair, toolSteps)
    }

    pair.agent.rawMessages.push(message)
    state.currentPair = pair
    state.streamState = { stepId: null, thoughtStepId: null, charCount: 0, buffer: '' }

    events.push({ event: 'pair_created', data: pair })
    return events
  }

  private handleAssistant(
    pair: UIConversationPair,
    message: Record<string, unknown>,
    at: string,
  ): PairEvent[] {
    const events: PairEvent[] = []
    const appendedSteps: PairStep[] = []

    // Extract final answer text
    const content = isRecord(message.message) ? message.message.content : message.message
    const text = extractText(content)
    if (text) {
      pair.agent.responseMarkdown = text // Overwrite (calibrate streaming output)
      const hasThought = pair.agent.steps.some((step) => step.type === 'thought_title')
      if (!hasThought) {
        const title = extractThoughtTitle(text)
        if (title) {
          const thoughtStep: PairStep = {
            id: randomUUID(),
            type: 'thought_title',
            title,
            status: 'success',
            createdAt: at,
          }
          pair.agent.steps.push(thoughtStep)
          appendedSteps.push(thoughtStep)
        }
      }
    }

    // Extract tool steps from content
    const toolSteps = extractToolSteps(content, at)
    if (toolSteps.length > 0) {
      appendedSteps.push(...this.mergeToolSteps(pair, toolSteps))
    }

    // Extract model metadata
    const model = asString((message as any).message?.model, '')
    if (model) {
      pair.agent.metrics.model = model
    }

    pair.updatedAt = at
    events.push({
      event: 'pair_patch',
      data: {
        pairId: pair.pairId,
        sessionId: pair.sessionId,
        updatedAt: at,
        agent: {
          responseMarkdown: pair.agent.responseMarkdown,
          steps: appendedSteps.length > 0 ? appendedSteps : undefined,
          metrics: model ? { model } : undefined,
        },
      },
    })

    return events
  }

  private handleStreamEvent(
    pair: UIConversationPair,
    state: AggregationState,
    message: Record<string, unknown>,
    at: string,
  ): PairEvent[] {
    const events: PairEvent[] = []
    const event = isRecord(message.event) ? message.event : null
    if (!event) return events

    const eventType = asString(event.type, '')
    const appendedSteps: PairStep[] = []

    // 1. Handle text delta
    if (eventType === 'content_block_delta') {
      const delta = isRecord(event.delta) ? event.delta : null
      if (delta && delta.type === 'text_delta' && typeof delta.text === 'string') {
        const deltaText = delta.text
        state.streamState.charCount += deltaText.length
        state.streamState.buffer += deltaText

        if (!state.streamState.thoughtStepId) {
          const title = extractThoughtTitle(state.streamState.buffer)
          if (title) {
            const thoughtStep: PairStep = {
              id: randomUUID(),
              type: 'thought_title',
              title,
              status: 'running',
              createdAt: at,
            }
            pair.agent.steps.push(thoughtStep)
            state.streamState.thoughtStepId = thoughtStep.id
            appendedSteps.push(thoughtStep)
          }
        } else {
          const title = extractThoughtTitle(state.streamState.buffer)
          const existing = pair.agent.steps.find((step) => step.id === state.streamState.thoughtStepId)
          if (existing && title && existing.title !== title) {
            existing.title = title
            appendedSteps.push(existing)
          }
        }

        // Update or create streaming step
        let step = pair.agent.steps.find((s) => s.id === state.streamState.stepId)
        if (!step) {
          step = {
            id: randomUUID(),
            type: 'streaming',
            title: 'streaming · 0 chars',
            details: '',
            createdAt: at,
          }
          pair.agent.steps.push(step)
          state.streamState.stepId = step.id
        }
        step.title = `streaming · ${state.streamState.charCount} chars`
        step.details = state.streamState.buffer
        appendedSteps.push(step)
      }
    }

    // Also handle content_block_start with text
    if (eventType === 'content_block_start') {
      const block = isRecord(event.content_block) ? event.content_block : null
      if (block && block.type === 'text' && typeof block.text === 'string') {
        const deltaText = block.text
        state.streamState.charCount += deltaText.length
        state.streamState.buffer += deltaText

        if (!state.streamState.thoughtStepId) {
          const title = extractThoughtTitle(state.streamState.buffer)
          if (title) {
            const thoughtStep: PairStep = {
              id: randomUUID(),
              type: 'thought_title',
              title,
              status: 'running',
              createdAt: at,
            }
            pair.agent.steps.push(thoughtStep)
            state.streamState.thoughtStepId = thoughtStep.id
            appendedSteps.push(thoughtStep)
          }
        } else {
          const title = extractThoughtTitle(state.streamState.buffer)
          const existing = pair.agent.steps.find((step) => step.id === state.streamState.thoughtStepId)
          if (existing && title && existing.title !== title) {
            existing.title = title
            appendedSteps.push(existing)
          }
        }

        let step = pair.agent.steps.find((s) => s.id === state.streamState.stepId)
        if (!step) {
          step = {
            id: randomUUID(),
            type: 'streaming',
            title: 'streaming · 0 chars',
            details: '',
            createdAt: at,
          }
          pair.agent.steps.push(step)
          state.streamState.stepId = step.id
        }
        step.title = `streaming · ${state.streamState.charCount} chars`
        step.details = state.streamState.buffer
        appendedSteps.push(step)
      }
    }

    // 2. Handle tool_use from content_block_start
    if (eventType === 'content_block_start') {
      const block = isRecord(event.content_block) ? event.content_block : null
      if (block) {
        const blockType = asString(block.type, '')

        if (blockType.includes('tool_use')) {
          const name = asString(block.name, 'tool')
          const toolUseId = asString(block.id ?? block.tool_use_id, '')
          const input = isRecord(block.input) ? (block.input as Record<string, unknown>) : {}
          const { title, summary } = inferToolTitle(name, input)
          const step: PairStep = {
            id: randomUUID(),
            type: 'tool_call',
            title,
            summary,
            details: formatToolDetails(block.input),
            raw: event,
            groupId: toolUseId || undefined,
            status: 'running',
            createdAt: at,
          }
          const merged = this.mergeToolSteps(pair, [step])
          if (merged.length) {
            appendedSteps.push(...merged)
          }
        }

        if (blockType.includes('tool_result')) {
          const toolUseId = asString(block.tool_use_id ?? block.id, 'tool_result')
          const details = formatToolDetails(block.content ?? block.output ?? block.result)
          const step: PairStep = {
            id: randomUUID(),
            type: 'tool_result',
            title: `Tool result · ${toolUseId}`,
            details,
            raw: event,
            groupId: toolUseId || undefined,
            status: 'success',
            createdAt: at,
          }
          const merged = this.mergeToolSteps(pair, [step])
          if (merged.length) {
            appendedSteps.push(...merged)
          }
        }
      }
    }

    pair.updatedAt = at
    events.push({
      event: 'pair_patch',
      data: {
        pairId: pair.pairId,
        sessionId: pair.sessionId,
        updatedAt: at,
        agent: {
          responseMarkdown: pair.agent.responseMarkdown,
          steps: appendedSteps.length > 0 ? appendedSteps : undefined,
        },
      },
    })

    return events
  }

  private handleSystem(
    pair: UIConversationPair,
    message: Record<string, unknown>,
    at: string,
  ): PairEvent[] {
    const events: PairEvent[] = []
    const subtype = asString(message.subtype, 'system')
    let step: PairStep

    if (subtype === 'init') {
      const model = asString(message.model, 'unknown')
      const permission = asString(message.permissionMode, 'default')
      const tools = Array.isArray(message.tools) ? message.tools.length : 0
      step = {
        id: randomUUID(),
        type: 'system_init',
        title: `system init · model=${model} · permission=${permission} · tools=${tools}`,
        raw: message,
        createdAt: at,
      }
      pair.agent.mode = permission as UIConversationPair['agent']['mode']
      if (model) {
        pair.agent.metrics.model = model
      }
    } else if (subtype === 'compact_boundary') {
      const compact = isRecord(message.compact_metadata) ? message.compact_metadata : {}
      const trigger = asString(compact.trigger, 'auto')
      const preTokens = asString(compact.pre_tokens, '')
      step = {
        id: randomUUID(),
        type: 'compact_boundary',
        title: `compact boundary · trigger=${trigger}${preTokens ? ` · pre_tokens=${preTokens}` : ''}`,
        raw: message,
        createdAt: at,
      }
    } else {
      step = {
        id: randomUUID(),
        type: 'note',
        title: `system · ${subtype}`,
        raw: message,
        createdAt: at,
      }
    }

    pair.agent.steps.push(step)
    pair.updatedAt = at

    events.push({
      event: 'pair_patch',
      data: {
        pairId: pair.pairId,
        sessionId: pair.sessionId,
        updatedAt: at,
        agent: {
          steps: [step],
          mode: step.type === 'system_init' ? pair.agent.mode : undefined,
          metrics:
            step.type === 'system_init' && pair.agent.metrics.model ? { model: pair.agent.metrics.model } : undefined,
        },
      },
    })

    return events
  }

  private handleResult(
    pair: UIConversationPair,
    state: AggregationState,
    message: Record<string, unknown>,
    at: string,
  ): PairEvent[] {
    const events: PairEvent[] = []

    const subtype = asString(message.subtype, 'success')
    const isError = Boolean(message.is_error) || subtype.startsWith('error')

    const resultPayload = (message as { result?: unknown; message?: unknown }).result ?? message.message
    const resultText = typeof resultPayload === 'string' ? resultPayload : extractText(resultPayload)
    if (resultText && (!isError || !pair.agent.responseMarkdown)) {
      pair.agent.responseMarkdown = resultText
    }

    // Extract metadata
    const cost = asString(message.total_cost_usd, '')
    const usage = isRecord(message.usage)
      ? `in=${asString(message.usage.input_tokens, '0')} out=${asString(message.usage.output_tokens, '0')}`
      : undefined
    const duration = formatDuration(pair.createdAt, at)

    const costValue = cost ? Number(cost) : undefined
    const metrics: PairMetrics = {
      costUsd: Number.isFinite(costValue) ? costValue : undefined,
      tokensIn: isRecord(message.usage) ? Number(message.usage.input_tokens ?? 0) : undefined,
      tokensOut: isRecord(message.usage) ? Number(message.usage.output_tokens ?? 0) : undefined,
      durationMs: durationMs(pair.createdAt, at),
      modelUsage: message.modelUsage ? JSON.stringify(message.modelUsage) : undefined,
      permissionDenials: Array.isArray(message.permission_denials)
        ? JSON.stringify(message.permission_denials)
        : undefined,
      uuid: asString(message.uuid, ''),
    }

    // Create result step
    const statusLabel = isError ? 'error' : subtype
    const summaryParts = [
      `result · status=${statusLabel}`,
      cost ? `cost=${cost}` : '',
      usage ? `tokens=${usage}` : '',
      duration ? `duration=${duration}` : '',
    ].filter(Boolean)

    const step: PairStep = {
      id: randomUUID(),
      type: 'result',
      title: summaryParts.join(' · '),
      details: isError && resultText ? resultText : undefined,
      raw: message,
      createdAt: at,
    }

    pair.agent.metrics = { ...pair.agent.metrics, ...metrics }
    pair.agent.steps.push(step)
    pair.status = isError ? 'error' : 'complete'
    pair.updatedAt = at

    events.push({
      event: 'pair_finished',
      data: {
        pairId: pair.pairId,
        sessionId: pair.sessionId,
        updatedAt: at,
        status: pair.status,
        agent: {
          responseMarkdown: resultText ? pair.agent.responseMarkdown : undefined,
          metrics: pair.agent.metrics,
          steps: [step],
        },
      },
    })

    // Critical fix: Do NOT clear currentPair here
    // Let subsequent messages still belong to this pair
    // Only clear when next user message arrives

    return events
  }

  // --------------------------------------------------------------------------
  // Main entry point
  // --------------------------------------------------------------------------

  handleEnvelope(envelope: StreamEnvelope, state?: AggregationState): PairEvent[] {
    const { sessionId, at, message } = envelope
    const currentState = state ?? this.getState(sessionId)
    const msg = isRecord(message) ? message : {}
    const type = asString(msg.type, 'unknown')

    // ========================================================================
    // GUARD 1: ONLY user messages can create pairs
    // ========================================================================
    if (type === 'user') {
      return this.handleUser(sessionId, msg, at)
    }

    // ========================================================================
    // GUARD 2: All non-user messages MUST belong to a pair
    // ========================================================================
    const pair = this.getLastOpenPair(sessionId)
    if (!pair) {
      this.bufferPending(currentState, msg, at)
      return []
    }
    pair.agent.rawMessages.push(message)

    const events: PairEvent[] = []

    switch (type) {
      case 'assistant':
        events.push(...this.handleAssistant(pair, msg, at))
        break

      case 'stream_event':
        events.push(...this.handleStreamEvent(pair, currentState, msg, at))
        break

      case 'system':
        events.push(...this.handleSystem(pair, msg, at))
        break

      case 'result':
        events.push(...this.handleResult(pair, currentState, msg, at))
        break

      case 'tool_progress': {
        const step: PairStep = {
          id: randomUUID(),
          type: 'tool_call',
          title: `tool progress · ${asString(msg.tool_name, 'tool')}`,
          raw: message,
          createdAt: at,
        }
        pair.agent.steps.push(step)
        pair.updatedAt = at
        events.push({
          event: 'pair_patch',
          data: {
            pairId: pair.pairId,
            sessionId,
            updatedAt: at,
            agent: { steps: [step] },
          },
        })
        break
      }

      default: {
        console.warn('[pairAggregator] unknown message type:', type)
        const step: PairStep = {
          id: randomUUID(),
          type: 'note',
          title: `${type} · ${asString(msg.subtype, '')}`,
          raw: message,
          createdAt: at,
        }
        pair.agent.steps.push(step)
        pair.updatedAt = at
        events.push({
          event: 'pair_patch',
          data: {
            pairId: pair.pairId,
            sessionId,
            updatedAt: at,
            agent: { steps: [step] },
          },
        })
        break
      }
    }
    
    return events
  }

  // --------------------------------------------------------------------------
  // Batch seeding (for loading sessions)
  // --------------------------------------------------------------------------

  seed(sessionId: string, events: StreamEnvelope[]): UIConversationPair[] {
    const pairs: UIConversationPair[] = []
    const state = this.getState(sessionId)

    for (const envelope of events) {
      const results = this.handleEnvelope(envelope, state)

      for (const result of results) {
        if (result.event === 'pair_created') {
          pairs.push(result.data)
        }

        if (result.event === 'pair_patch') {
          const idx = pairs.findIndex((p) => p.pairId === result.data.pairId)
          if (idx !== -1) {
            const patch = result.data
            pairs[idx]!.updatedAt = patch.updatedAt

            if (patch.user) {
              pairs[idx]!.user = { ...pairs[idx]!.user, ...patch.user }
            }

            if (patch.agent) {
              const agent = pairs[idx]!.agent
              if (patch.agent.responseMarkdown !== undefined) {
                agent.responseMarkdown = patch.agent.responseMarkdown
              }
              if (patch.agent.lead !== undefined) {
                agent.lead = patch.agent.lead
              }
              if (patch.agent.mode !== undefined) {
                agent.mode = patch.agent.mode
              }
              if (patch.agent.steps) {
                // Append only new steps (avoid duplicates)
                for (const step of patch.agent.steps) {
                  if (!agent.steps.find((s) => s.id === step.id)) {
                    agent.steps.push(step)
                  }
                }
              }
              if (patch.agent.metrics) {
                agent.metrics = { ...agent.metrics, ...patch.agent.metrics }
              }
            }
          }
        }

        if (result.event === 'pair_finished') {
          const idx = pairs.findIndex((p) => p.pairId === result.data.pairId)
          if (idx !== -1) {
            pairs[idx]!.status = result.data.status
            pairs[idx]!.updatedAt = result.data.updatedAt
            if (result.data.agent) {
              const agent = pairs[idx]!.agent
              if (result.data.agent.metrics) {
                agent.metrics = { ...agent.metrics, ...result.data.agent.metrics }
              }
              if (result.data.agent.steps) {
                for (const step of result.data.agent.steps) {
                  if (!agent.steps.find((s) => s.id === step.id)) {
                    agent.steps.push(step)
                  }
                }
              }
            }
          }
        }
      }
    }

    return pairs
  }
}

// ============================================================================
// Exports
// ============================================================================

export const buildPairsFromEvents = (sessionId: string, events: StreamEnvelope[]) => {
  const aggregator = new PairAggregator()
  return aggregator.seed(sessionId, events)
}
