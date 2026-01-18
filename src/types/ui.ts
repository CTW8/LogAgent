export type SessionMeta = {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  eventCount: number
  sdkSessionId?: string
}

export type ProjectEntry = {
  name: string
  path: string
}

export type PairStepType =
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

export type UIMessageKind =
  | 'user'
  | 'user_replay'
  | 'assistant'
  | 'stream'
  | 'system_init'
  | 'compact_boundary'
  | 'result'
  | 'system'
  | 'server'
  | 'unknown'

export type UIMessage = {
  id: string
  sessionId: string
  at: string
  kind: UIMessageKind
  role: 'user' | 'assistant' | 'system'
  title: string
  text?: string
  meta?: Record<string, string>
  raw?: unknown
}

export type RenderGroup =
  | { id: string; type: 'message'; message: UIMessage }
  | { id: string; type: 'stream'; message: UIMessage; buffer: string }

export type InspectorPayload = {
  pair: UIConversationPair | null
}
