import { query, type Options, type Query, type SDKMessage, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import { randomUUID } from 'node:crypto'
import type { SessionStore } from './store'
import type { ServerMessage, StoredSession, StreamEnvelope } from './types'

export type SessionConfig = {
  options: Options
}

export type SessionConfigPatch = {
  permissionMode?: Options['permissionMode']
  model?: string | null
  maxThinkingTokens?: number | null
  includePartialMessages?: boolean
  allowDangerouslySkipPermissions?: boolean
  cwd?: string | null
}

export type SessionConfigUpdate = {
  applied: string[]
  deferred: string[]
}

type SessionState = {
  session: StoredSession
  query: Query | null
  queue: AsyncQueue<SDKUserMessage> | null
  streamActive: boolean
  options: Options
}

type Subscriber = (envelope: StreamEnvelope) => void

export class SessionManager {
  private states = new Map<string, SessionState>()
  private subscribers = new Map<string, Set<Subscriber>>()

  constructor(private readonly store: SessionStore, private readonly config: SessionConfig) {}

  async init(): Promise<void> {
    await this.store.load()
    for (const session of this.store.listSummaries()) {
      const stored = this.store.getSession(session.id)
      if (stored) {
        this.states.set(session.id, {
          session: stored,
          query: null,
          queue: null,
          streamActive: false,
          options: { ...this.config.options },
        })
      }
    }
  }

  listSessions() {
    return this.store.listSummaries()
  }

  getSession(sessionId: string): StoredSession | undefined {
    return this.store.getSession(sessionId)
  }

  createSession(title: string): StoredSession {
    const now = new Date().toISOString()
    const session: StoredSession = {
      id: randomUUID(),
      title,
      createdAt: now,
      updatedAt: now,
      eventCount: 0,
      events: [],
    }
    this.store.createSession(session)
    this.states.set(session.id, {
      session,
      query: null,
      queue: null,
      streamActive: false,
      options: { ...this.config.options },
    })
    return session
  }

  renameSession(sessionId: string, title: string): StoredSession {
    const session = this.store.renameSession(sessionId, title)
    if (!session) {
      throw new Error('Session not found')
    }
    const state = this.states.get(sessionId)
    if (state) {
      state.session = session
    }
    return session
  }

  deleteSession(sessionId: string): boolean {
    const state = this.states.get(sessionId)
    if (state?.query) {
      void state.query.interrupt()
    }
    if (state?.queue) {
      state.queue.close()
    }
    this.states.delete(sessionId)
    this.subscribers.delete(sessionId)
    return this.store.deleteSession(sessionId)
  }

  async sendMessage(sessionId: string, text: string, clientMessageId?: string): Promise<void> {
    const state = this.states.get(sessionId)
    if (!state) {
      throw new Error('Session not found')
    }

    this.ensureQuery(state)

    if (!state.queue) {
      throw new Error('Query not initialized')
    }
    this.emitUserMessage(state, text, clientMessageId)
    state.queue.push(this.buildUserMessage(text, state.session.sdkSessionId, clientMessageId))
  }

  async ensureStreaming(sessionId: string): Promise<void> {
    const state = this.states.get(sessionId)
    if (!state) {
      throw new Error('Session not found')
    }
    this.ensureQuery(state)
  }

  async interrupt(sessionId: string): Promise<void> {
    const state = this.states.get(sessionId)
    if (!state) {
      throw new Error('Session not found')
    }
    if (state.query) {
      await state.query.interrupt()
    }
  }

  async updateConfig(sessionId: string, patch: SessionConfigPatch): Promise<SessionConfigUpdate> {
    const state = this.states.get(sessionId)
    if (!state) {
      throw new Error('Session not found')
    }

    const applied: string[] = []
    const deferred: string[] = []

    if (patch.permissionMode) {
      state.options.permissionMode = patch.permissionMode
      if (state.query) {
        await state.query.setPermissionMode(patch.permissionMode)
        applied.push('permissionMode')
      } else {
        deferred.push('permissionMode')
      }
    }

    if (patch.model !== undefined) {
      state.options.model = patch.model ?? undefined
      if (state.query) {
        await state.query.setModel(patch.model ?? undefined)
        applied.push('model')
      } else {
        deferred.push('model')
      }
    }

    if (patch.maxThinkingTokens !== undefined) {
      const value = patch.maxThinkingTokens === null ? undefined : patch.maxThinkingTokens
      state.options.maxThinkingTokens = value
      if (state.query) {
        await state.query.setMaxThinkingTokens(patch.maxThinkingTokens ?? null)
        applied.push('maxThinkingTokens')
      } else {
        deferred.push('maxThinkingTokens')
      }
    }

    if (patch.includePartialMessages !== undefined) {
      state.options.includePartialMessages = patch.includePartialMessages
      if (state.query) {
        deferred.push('includePartialMessages')
      } else {
        applied.push('includePartialMessages')
      }
    }

    if (patch.allowDangerouslySkipPermissions !== undefined) {
      state.options.allowDangerouslySkipPermissions = patch.allowDangerouslySkipPermissions
      applied.push('allowDangerouslySkipPermissions')
    }

    if (patch.cwd !== undefined) {
      const value = patch.cwd === null ? undefined : patch.cwd
      state.options.cwd = value
      if (state.query) {
        deferred.push('cwd')
      } else {
        applied.push('cwd')
      }
    }

    return { applied, deferred }
  }

  subscribe(sessionId: string, handler: Subscriber): () => void {
    const set = this.subscribers.get(sessionId) ?? new Set<Subscriber>()
    set.add(handler)
    this.subscribers.set(sessionId, set)

    return () => {
      const current = this.subscribers.get(sessionId)
      if (!current) return
      current.delete(handler)
      if (current.size === 0) {
        this.subscribers.delete(sessionId)
      }
    }
  }

  private ensureQuery(state: SessionState): void {
    if (state.query && state.queue) return
    const queue = new AsyncQueue<SDKUserMessage>()
    const options: Options = { ...state.options }
    if (options.persistSession !== false && state.session.sdkSessionId) {
      options.resume = state.session.sdkSessionId
    }
    state.queue = queue
    state.query = query({ prompt: queue, options })
    this.startStreamLoop(state)
  }

  private startStreamLoop(state: SessionState): void {
    if (state.streamActive || !state.query) return
    state.streamActive = true

    const stream = async () => {
      try {
        for await (const message of state.query!) {
          this.handleSdkMessage(state, message)
        }
      } catch (error) {
        this.emitServerMessage(state.session.id, 'error', 'SDK stream error', {
          message: error instanceof Error ? error.message : String(error),
        })
      } finally {
        state.streamActive = false
        state.query = null
        state.queue = null
      }
    }

    void stream()
  }

  private handleSdkMessage(state: SessionState, message: SDKMessage): void {
    const sessionId = state.session.id

    if (state.options.persistSession !== false && 'session_id' in message) {
      const sdkSessionId = String((message as { session_id?: string }).session_id ?? '')
      if (sdkSessionId && sdkSessionId !== state.session.sdkSessionId) {
        state.session.sdkSessionId = sdkSessionId
        this.store.setSdkSessionId(sessionId, sdkSessionId)
      }
    }

    const envelope = this.buildEnvelope(sessionId, message)
    this.store.appendEvent(sessionId, envelope)
    this.emit(sessionId, envelope)
  }

  private buildEnvelope(sessionId: string, message: SDKMessage | ServerMessage): StreamEnvelope {
    return {
      id: this.getMessageId(message),
      sessionId,
      at: new Date().toISOString(),
      message,
    }
  }

  private getMessageId(message: SDKMessage | ServerMessage): string {
    if (typeof message === 'object' && message && 'uuid' in message) {
      const uuid = (message as { uuid?: string }).uuid
      if (uuid) return uuid
    }
    return randomUUID()
  }

  private emitServerMessage(
    sessionId: string,
    subtype: ServerMessage['subtype'],
    message: string,
    details?: Record<string, unknown>,
  ): void {
    const payload: ServerMessage = {
      type: 'server',
      subtype,
      message,
      details,
      uuid: randomUUID(),
      session_id: sessionId,
    }
    const envelope = this.buildEnvelope(sessionId, payload)
    this.store.appendEvent(sessionId, envelope)
    this.emit(sessionId, envelope)
  }

  private emit(sessionId: string, envelope: StreamEnvelope): void {
    const listeners = this.subscribers.get(sessionId)
    if (!listeners) return
    for (const handler of listeners) {
      handler(envelope)
    }
  }

  private emitUserMessage(state: SessionState, text: string, clientMessageId?: string): void {
    const message = this.buildUserMessage(text, state.session.sdkSessionId, clientMessageId)
    const envelope = this.buildEnvelope(state.session.id, message)
    this.store.appendEvent(state.session.id, envelope)
    this.emit(state.session.id, envelope)
  }

  private buildUserMessage(text: string, sessionId?: string, clientMessageId?: string): SDKUserMessage {
    const uuid = clientMessageId && clientMessageId.trim() ? clientMessageId.trim() : randomUUID()
    return {
      type: 'user',
      session_id: sessionId ?? '',
      message: {
        role: 'user',
        content: [{ type: 'text', text }],
      },
      parent_tool_use_id: null,
      uuid,
      isSynthetic: true,
    }
  }
}

class AsyncQueue<T> implements AsyncIterableIterator<T> {
  private items: T[] = []
  private waiters: Array<(result: IteratorResult<T>) => void> = []
  private closed = false

  push(item: T): void {
    if (this.closed) return
    const waiter = this.waiters.shift()
    if (waiter) {
      waiter({ value: item, done: false })
      return
    }
    this.items.push(item)
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    while (this.waiters.length > 0) {
      const waiter = this.waiters.shift()
      if (waiter) {
        waiter({ value: undefined as T, done: true })
      }
    }
  }

  [Symbol.asyncIterator](): AsyncIterableIterator<T> {
    return this
  }

  next(): Promise<IteratorResult<T>> {
    if (this.items.length > 0) {
      const value = this.items.shift() as T
      return Promise.resolve({ value, done: false })
    }
    if (this.closed) {
      return Promise.resolve({ value: undefined as T, done: true })
    }
    return new Promise((resolve) => {
      this.waiters.push(resolve)
    })
  }
}
