import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { SessionSummary, StoredSession, StreamEnvelope } from './types'

const DEFAULT_MAX_EVENTS = 500

export class SessionStore {
  private data: { sessions: StoredSession[] } = { sessions: [] }
  private writeTimer: NodeJS.Timeout | null = null
  private readonly maxEvents: number

  constructor(private readonly filePath: string, maxEvents = DEFAULT_MAX_EVENTS) {
    this.maxEvents = maxEvents
  }

  async load(): Promise<void> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf-8')
      const parsed = JSON.parse(raw) as { sessions?: StoredSession[] }
      this.data.sessions = (parsed.sessions ?? []).map((session) => ({
        ...session,
        events: session.events ?? [],
        eventCount: session.eventCount ?? session.events?.length ?? 0,
        updatedAt: session.updatedAt ?? session.createdAt ?? new Date().toISOString(),
      }))
    } catch (error) {
      const err = error as NodeJS.ErrnoException
      if (err.code !== 'ENOENT') {
        throw err
      }
      this.data.sessions = []
    }
  }

  listSummaries(): SessionSummary[] {
    return this.data.sessions.map(({ events, ...summary }) => summary)
  }

  getSession(sessionId: string): StoredSession | undefined {
    return this.data.sessions.find((session) => session.id === sessionId)
  }

  renameSession(sessionId: string, title: string): StoredSession | null {
    const session = this.getSession(sessionId)
    if (!session) return null
    session.title = title
    session.updatedAt = new Date().toISOString()
    this.updateSession(session)
    return session
  }

  deleteSession(sessionId: string): boolean {
    const index = this.data.sessions.findIndex((session) => session.id === sessionId)
    if (index === -1) return false
    this.data.sessions.splice(index, 1)
    this.scheduleSave()
    return true
  }

  createSession(session: StoredSession): StoredSession {
    this.data.sessions.unshift(session)
    this.scheduleSave()
    return session
  }

  updateSession(session: StoredSession): void {
    const index = this.data.sessions.findIndex((item) => item.id === session.id)
    if (index === -1) {
      this.data.sessions.unshift(session)
    } else {
      this.data.sessions[index] = session
    }
    this.scheduleSave()
  }

  appendEvent(sessionId: string, envelope: StreamEnvelope): void {
    const session = this.getSession(sessionId)
    if (!session) return

    session.events.push(envelope)
    if (session.events.length > this.maxEvents) {
      session.events = session.events.slice(-this.maxEvents)
    }
    session.eventCount = session.events.length
    session.updatedAt = envelope.at
    this.updateSession(session)
  }

  setSdkSessionId(sessionId: string, sdkSessionId: string): void {
    const session = this.getSession(sessionId)
    if (!session) return
    session.sdkSessionId = sdkSessionId
    this.updateSession(session)
  }

  private scheduleSave(): void {
    if (this.writeTimer) return
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null
      void this.save()
    }, 250)
  }

  private async save(): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true })
    const payload = JSON.stringify(this.data, null, 2)
    await fs.writeFile(this.filePath, payload, 'utf-8')
  }
}

export const getDefaultStorePath = (): string =>
  path.resolve(process.cwd(), 'server', 'data', 'sessions.json')
