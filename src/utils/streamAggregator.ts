import type { RenderGroup, UIMessage } from '../types/ui'

const extractStreamText = (message: UIMessage): string => {
  const raw = message.raw as Record<string, unknown> | undefined
  if (!raw || typeof raw !== 'object') return ''
  const event = raw.event as Record<string, unknown> | undefined
  if (!event || typeof event !== 'object') return ''

  const eventType = event.type as string | undefined
  if (eventType === 'content_block_delta') {
    const delta = event.delta as Record<string, unknown> | undefined
    if (delta?.type === 'text_delta' && typeof delta.text === 'string') return delta.text
  }
  if (eventType === 'content_block_start') {
    const block = event.content_block as Record<string, unknown> | undefined
    if (block?.type === 'text' && typeof block.text === 'string') return block.text
  }
  return ''
}

export const buildRenderGroups = (messages: UIMessage[]): RenderGroup[] => {
  const groups: RenderGroup[] = []
  let streamBuffer = ''
  let streamMessage: UIMessage | null = null

  const flushStream = () => {
    if (!streamMessage || !streamBuffer.trim()) {
      streamBuffer = ''
      streamMessage = null
      return
    }
    groups.push({
      id: `${streamMessage.id}-stream`,
      type: 'stream',
      message: streamMessage,
      buffer: streamBuffer.trim(),
    })
    streamBuffer = ''
    streamMessage = null
  }

  for (const message of messages) {
    if (message.kind === 'stream') {
      streamMessage = streamMessage ?? message
      streamBuffer += extractStreamText(message)
      continue
    }
    flushStream()
    groups.push({ id: message.id, type: 'message', message })
  }

  flushStream()
  return groups
}
