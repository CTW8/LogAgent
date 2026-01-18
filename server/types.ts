export type ServerMessage = {
  type: 'server'
  subtype: 'info' | 'error'
  message: string
  details?: Record<string, unknown>
  uuid: string
  session_id: string
}

export type StreamEnvelope = {
  id: string
  sessionId: string
  at: string
  message: unknown
}

export type SessionSummary = {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  eventCount: number
  sdkSessionId?: string
}

export type StoredSession = SessionSummary & {
  events: StreamEnvelope[]
}
