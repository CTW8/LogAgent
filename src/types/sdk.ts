export type StreamEnvelope = {
  id: string
  sessionId: string
  at: string
  message: SDKMessage | ServerMessage
}

export type ServerMessage = {
  type: 'server'
  subtype: 'info' | 'error'
  message: string
  uuid?: string
  session_id?: string
  [key: string]: unknown
}

export type SDKUserMessage = {
  type: 'user'
  message: { role: string; content: unknown }
  uuid?: string
  session_id: string
  isReplay?: boolean
  isSynthetic?: boolean
  tool_use_result?: unknown
  [key: string]: unknown
}

export type SDKAssistantMessage = {
  type: 'assistant'
  message: { role: string; content: unknown; model?: string }
  uuid: string
  session_id: string
  error?: string
  [key: string]: unknown
}

export type SDKStreamEvent = {
  type: 'stream_event'
  event: Record<string, unknown>
  uuid: string
  session_id: string
  [key: string]: unknown
}

export type SDKSystemMessage = {
  type: 'system'
  subtype: string
  uuid: string
  session_id: string
  [key: string]: unknown
}

export type SDKResultMessage = {
  type: 'result'
  subtype: string
  uuid: string
  session_id: string
  [key: string]: unknown
}

export type SDKMessage =
  | SDKUserMessage
  | SDKAssistantMessage
  | SDKStreamEvent
  | SDKSystemMessage
  | SDKResultMessage
