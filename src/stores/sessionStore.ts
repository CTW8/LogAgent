import { defineStore } from 'pinia'
import {
  buildApiUrl,
  createSession,
  deleteSession,
  fetchPairs,
  fetchSessions,
  renameSession,
  sendInput,
} from '../api/sessionApi'
import type { PairEvent, SessionMeta, UIConversationPair, PairStep } from '../types/ui'

type PairCreatedPayload = UIConversationPair
type PairPatchPayload = Extract<PairEvent, { event: 'pair_patch' }>['data']
type PairFinishedPayload = Extract<PairEvent, { event: 'pair_finished' }>['data']

type ConnectionStatus = 'connected' | 'connecting' | 'disconnected'

const createClientId = () => {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  return `client-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

const buildLocalPair = (sessionId: string, text: string, pairId: string): UIConversationPair => {
  const now = new Date().toISOString()
  return {
    pairId,
    sessionId,
    user: {
      uuid: pairId,
      text,
      createdAt: now,
    },
    agent: {
      responseMarkdown: '',
      steps: [],
      metrics: {},
      rawMessages: [],
    },
    createdAt: now,
    updatedAt: now,
    status: 'running',
  }
}

const buildLocalStep = (title: string, details?: string): PairStep => ({
  id: createClientId(),
  type: 'note',
  title,
  details,
  createdAt: new Date().toISOString(),
})

export const useSessionStore = defineStore('sessions', {
  state: () => ({
    sessions: [] as SessionMeta[],
    activeSessionId: '',
    pairsBySession: {} as Record<string, UIConversationPair[]>,
    connectionStatus: 'disconnected' as ConnectionStatus,
    eventSource: null as EventSource | null,
    pairIdIndex: new Map<string, Set<string>>(),
    pendingByPair: new Map<string, { patches: PairPatchPayload[]; finishes: PairFinishedPayload[] }>(),
  }),
  getters: {
    activeSession(state) {
      return state.sessions.find((session) => session.id === state.activeSessionId) ?? null
    },
    activePairs(state) {
      return state.pairsBySession[state.activeSessionId] ?? []
    },
  },
  actions: {
    async init() {
      const sessions = await fetchSessions()
      this.sessions = sessions
      if (!sessions.length) {
        const created = await createSession('New session')
        this.sessions = [created]
        await this.setActiveSession(created.id)
        return
      }
      const first = sessions[0]
      if (first) {
        await this.setActiveSession(first.id)
      }
    },
    async setActiveSession(sessionId: string) {
      this.activeSessionId = sessionId
      if (!this.pairsBySession[sessionId]) {
        const pairs = await fetchPairs(sessionId)
        this.pairsBySession[sessionId] = pairs
        this.pairIdIndex.set(sessionId, new Set(pairs.map((pair) => pair.pairId)))
      }
      this.connectSse(sessionId)
    },
    async createNewSession() {
      const created = await createSession('New session')
      this.sessions = [created, ...this.sessions]
      await this.setActiveSession(created.id)
    },
    async rename(sessionId: string, title: string) {
      const updated = await renameSession(sessionId, title)
      this.sessions = this.sessions.map((item) => (item.id === sessionId ? updated : item))
    },
    async remove(sessionId: string) {
      await deleteSession(sessionId)
      this.sessions = this.sessions.filter((item) => item.id !== sessionId)
      delete this.pairsBySession[sessionId]
      this.pairIdIndex.delete(sessionId)
      for (const key of this.pendingByPair.keys()) {
        if (key.startsWith(`${sessionId}:`)) {
          this.pendingByPair.delete(key)
        }
      }
      if (this.activeSessionId === sessionId) {
        const next = this.sessions[0]
        if (next) {
          await this.setActiveSession(next.id)
        } else {
          await this.createNewSession()
        }
      }
    },
    async sendMessage(text: string) {
      const trimmed = text.trim()
      if (!this.activeSessionId || !trimmed) return
      const sessionId = this.activeSessionId
      const pairId = createClientId()
      this.insertOptimisticPair(sessionId, trimmed, pairId)
      try {
        await sendInput(sessionId, trimmed, pairId)
      } catch (error) {
        this.markPairError(sessionId, pairId, error)
      }
    },
    insertOptimisticPair(sessionId: string, text: string, pairId: string) {
      const current = this.pairsBySession[sessionId] ?? []
      const ids = this.pairIdIndex.get(sessionId) ?? new Set<string>()
      if (ids.has(pairId)) return
      const pair = buildLocalPair(sessionId, text, pairId)
      const next = [...current, pair]
      this.pairsBySession[sessionId] = next
      ids.add(pairId)
      this.pairIdIndex.set(sessionId, ids)
      this.sessions = this.sessions.map((session) =>
        session.id === sessionId ? { ...session, updatedAt: pair.updatedAt, eventCount: next.length } : session,
      )
      this.applyPendingUpdates(sessionId, pairId)
    },
    markPairError(sessionId: string, pairId: string, error: unknown) {
      const current = this.pairsBySession[sessionId] ?? []
      const index = current.findIndex((pair) => pair.pairId === pairId)
      if (index === -1) return
      const existing = current[index]
      if (!existing) return
      const now = new Date().toISOString()
      const detail = error instanceof Error ? error.message : 'Send failed'
      const step = buildLocalStep('send failed', detail)
      const updatedPair: UIConversationPair = {
        ...existing,
        agent: {
          ...existing.agent,
          steps: [...existing.agent.steps, step],
        },
        status: 'error',
        updatedAt: now,
      }
      const next = current.slice()
      next[index] = updatedPair
      this.pairsBySession[sessionId] = next
      this.sessions = this.sessions.map((session) =>
        session.id === sessionId ? { ...session, updatedAt: now, eventCount: next.length } : session,
      )
    },
    applyPendingUpdates(sessionId: string, pairId: string) {
      const key = `${sessionId}:${pairId}`
      const pending = this.pendingByPair.get(key)
      if (!pending) return
      this.pendingByPair.delete(key)
      for (const patch of pending.patches) {
        this.handlePairPatch(patch)
      }
      for (const finish of pending.finishes) {
        this.handlePairFinished(finish)
      }
    },
    connectSse(sessionId: string) {
      if (this.eventSource) {
        this.eventSource.close()
      }
      this.connectionStatus = 'connecting'
      const source = new EventSource(buildApiUrl(`/api/sessions/${sessionId}/stream`))
      this.eventSource = source

      source.onopen = () => {
        this.connectionStatus = 'connected'
      }

      source.onerror = () => {
        this.connectionStatus = 'disconnected'
      }

      source.addEventListener('pair_created', (event) => {
        const data = JSON.parse(event.data) as PairCreatedPayload
        this.handlePairCreated(data)
      })
      source.addEventListener('pair_patch', (event) => {
        const data = JSON.parse(event.data) as PairPatchPayload
        this.handlePairPatch(data)
      })
      source.addEventListener('pair_finished', (event) => {
        const data = JSON.parse(event.data) as PairFinishedPayload
        this.handlePairFinished(data)
      })
    },
    handlePairCreated(pair: PairCreatedPayload) {
      const sessionId = pair.sessionId
      if (!pair.user || (!pair.user.text && !pair.user.uuid)) {
        console.warn('[pairs] drop invalid pair without user', pair.pairId)
        return
      }
      if (!pair.agent) {
        console.warn('[pairs] drop invalid pair without agent', pair.pairId)
        return
      }
      const current = this.pairsBySession[sessionId] ?? []
      const ids = this.pairIdIndex.get(sessionId) ?? new Set<string>()
      if (ids.has(pair.pairId)) {
        this.handlePairPatch({
          pairId: pair.pairId,
          sessionId,
          updatedAt: pair.updatedAt,
          user: pair.user,
          agent: pair.agent,
        })
        return
      }
      const next = [...current, pair]
      this.pairsBySession[sessionId] = next
      ids.add(pair.pairId)
      this.pairIdIndex.set(sessionId, ids)
      this.sessions = this.sessions.map((session) =>
        session.id === sessionId
          ? { ...session, updatedAt: pair.updatedAt, eventCount: next.length }
          : session,
      )
      this.applyPendingUpdates(sessionId, pair.pairId)
    },
    handlePairPatch(payload: PairPatchPayload) {
      const { pairId, sessionId, updatedAt, user, agent } = payload
      const current = this.pairsBySession[sessionId] ?? []
      const ids = this.pairIdIndex.get(sessionId) ?? new Set<string>()
      let next = current
      const index = current.findIndex((pair) => pair.pairId === pairId)
      if (index === -1) {
        const key = `${sessionId}:${pairId}`
        const pending = this.pendingByPair.get(key) ?? { patches: [], finishes: [] }
        pending.patches.push(payload)
        this.pendingByPair.set(key, pending)
        return
      } else {
        const existing = current[index]
        if (!existing) {
          return
        }
        const mergedSteps = agent?.steps ? this.mergeSteps(existing.agent.steps, agent.steps) : existing.agent.steps
        const mergedAgent = {
          ...existing.agent,
          ...agent,
          steps: mergedSteps,
          metrics: { ...existing.agent.metrics, ...(agent?.metrics ?? {}) },
          rawMessages: agent?.rawMessages
            ? [...existing.agent.rawMessages, ...agent.rawMessages]
            : existing.agent.rawMessages,
        }
        const updatedPair: UIConversationPair = {
          ...existing,
          user: user ? { ...existing.user, ...user } : existing.user,
          agent: mergedAgent,
          updatedAt,
        }
        next = current.slice()
        next[index] = updatedPair
      }
      this.pairsBySession[sessionId] = next
      ids.add(pairId)
      this.pairIdIndex.set(sessionId, ids)
      this.sessions = this.sessions.map((session) =>
        session.id === sessionId
          ? { ...session, updatedAt, eventCount: next.length }
          : session,
      )
    },
    handlePairFinished(payload: PairFinishedPayload) {
      const { pairId, sessionId, updatedAt, agent } = payload
      const current = this.pairsBySession[sessionId] ?? []
      const ids = this.pairIdIndex.get(sessionId) ?? new Set<string>()
      let next = current
      const index = current.findIndex((pair) => pair.pairId === pairId)
      if (index === -1) {
        const key = `${sessionId}:${pairId}`
        const pending = this.pendingByPair.get(key) ?? { patches: [], finishes: [] }
        pending.finishes.push(payload)
        this.pendingByPair.set(key, pending)
        return
      } else {
        const existing = current[index]
        if (!existing) {
          return
        }
        const mergedSteps = agent?.steps ? this.mergeSteps(existing.agent.steps, agent.steps) : existing.agent.steps
        const mergedAgent = {
          ...existing.agent,
          ...agent,
          steps: mergedSteps,
          metrics: { ...existing.agent.metrics, ...(agent?.metrics ?? {}) },
          rawMessages: agent?.rawMessages
            ? [...existing.agent.rawMessages, ...agent.rawMessages]
            : existing.agent.rawMessages,
        }
        const updatedPair: UIConversationPair = {
          ...existing,
          agent: mergedAgent,
          updatedAt,
          status: payload.status,
        }
        next = current.slice()
        next[index] = updatedPair
      }
      this.pairsBySession[sessionId] = next
      ids.add(pairId)
      this.pairIdIndex.set(sessionId, ids)
      this.sessions = this.sessions.map((session) =>
        session.id === sessionId
          ? { ...session, updatedAt, eventCount: next.length }
          : session,
      )
    },
    mergeSteps(existing: PairStep[], incoming: PairStep[]): PairStep[] {
      if (!incoming.length) return existing
      const next = existing.slice()
      const indexById = new Map<string, number>()
      next.forEach((step, idx) => {
        indexById.set(step.id, idx)
      })
      for (const step of incoming) {
        const index = indexById.get(step.id)
        if (index === undefined) {
          next.push(step)
          indexById.set(step.id, next.length - 1)
          continue
        }
        next[index] = { ...next[index], ...step }
      }
      return next
    },
  },
})
