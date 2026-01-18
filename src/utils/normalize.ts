import type { SDKMessage, StreamEnvelope } from '../types/sdk'
import type { UIMessage } from '../types/ui'
import { formatClock } from './format'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const asString = (value: unknown, fallback = '') =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : fallback

const extractText = (content: unknown) => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((item) => {
      if (!isRecord(item)) return ''
      if (item.type === 'text' && typeof item.text === 'string') return item.text
      if (item.type === 'thinking' && typeof item.thinking === 'string') return item.thinking
      return ''
    })
    .filter(Boolean)
    .join('\n')
}

export const normalizeEnvelope = (envelope: StreamEnvelope): UIMessage => {
  const raw = envelope.message as SDKMessage
  const type = isRecord(raw) ? asString(raw.type, 'unknown') : 'unknown'
  const base: Omit<UIMessage, 'kind' | 'role' | 'title'> = {
    id: envelope.id,
    sessionId: envelope.sessionId,
    at: formatClock(envelope.at),
    raw,
  }

  if (type === 'user') {
    const isReplay = Boolean((raw as { isReplay?: boolean }).isReplay)
    return {
      ...base,
      kind: isReplay ? 'user_replay' : 'user',
      role: 'user',
      title: isReplay ? 'User replay' : 'User',
      text: extractText((raw as { message?: { content?: unknown } }).message?.content),
    }
  }

  if (type === 'assistant') {
    return {
      ...base,
      kind: 'assistant',
      role: 'assistant',
      title: 'Assistant',
      text: extractText((raw as { message?: { content?: unknown } }).message?.content),
    }
  }

  if (type === 'stream_event') {
    const event = (raw as { event?: Record<string, unknown> }).event ?? {}
    const eventType = asString(event.type, 'stream_event')
    return {
      ...base,
      kind: 'stream',
      role: 'assistant',
      title: `Stream: ${eventType}`,
      text: asString(eventType, 'stream'),
    }
  }

  if (type === 'system') {
    const subtype = asString((raw as { subtype?: string }).subtype, 'system')
    const initMeta: Record<string, unknown> = isRecord(raw) ? raw : {}
    if (subtype === 'init') {
      return {
        ...base,
        kind: 'system_init',
        role: 'system',
        title: 'System init',
        meta: {
          model: asString(initMeta.model, 'unknown'),
          permission: asString(initMeta.permissionMode, 'default'),
        },
      }
    }
    if (subtype === 'compact_boundary') {
      return {
        ...base,
        kind: 'compact_boundary',
        role: 'system',
        title: 'Compact boundary',
      }
    }
    return {
      ...base,
      kind: 'system',
      role: 'system',
      title: `System: ${subtype}`,
    }
  }

  if (type === 'result') {
    const result = raw as Record<string, unknown>
    return {
      ...base,
      kind: 'result',
      role: 'system',
      title: 'Result',
      meta: {
        status: asString(result.subtype, 'success'),
        turns: asString(result.num_turns, '0'),
        cost: asString(result.total_cost_usd, '0'),
      },
      text: typeof result.result === 'string' ? result.result : undefined,
    }
  }

  if (type === 'server') {
    const server = raw as Record<string, unknown>
    return {
      ...base,
      kind: 'server',
      role: 'system',
      title: asString(server.subtype, 'server'),
      text: asString(server.message, ''),
    }
  }

  return {
    ...base,
    kind: 'unknown',
    role: 'system',
    title: 'Unknown',
  }
}
