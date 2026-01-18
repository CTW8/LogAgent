import type { StreamEnvelope } from '../types/sdk'
import type { ProjectEntry, SessionMeta, UIConversationPair } from '../types/ui'

export const apiBase = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

export const buildApiUrl = (path: string): string => {
  if (!apiBase) return path
  return `${apiBase.replace(/\/$/, '')}${path}`
}

const requestJson = async <T,>(path: string, options?: RequestInit): Promise<T> => {
  const response = await fetch(buildApiUrl(path), {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
  })
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`)
  }
  return (await response.json()) as T
}

export const fetchSessions = async (): Promise<SessionMeta[]> => {
  const data = await requestJson<{ sessions: SessionMeta[] }>('/api/sessions')
  return data.sessions
}

export const createSession = async (title: string): Promise<SessionMeta> => {
  const data = await requestJson<{ session: SessionMeta }>('/api/sessions', {
    method: 'POST',
    body: JSON.stringify({ title }),
  })
  return data.session
}

export const fetchSession = async (sessionId: string): Promise<{ session: SessionMeta; events: StreamEnvelope[] }> =>
  requestJson(`/api/sessions/${sessionId}`)

export const fetchPairs = async (sessionId: string): Promise<UIConversationPair[]> => {
  const data = await requestJson<{ pairs: UIConversationPair[] }>(`/api/sessions/${sessionId}/pairs`)
  return data.pairs
}

export const renameSession = async (sessionId: string, title: string): Promise<SessionMeta> => {
  const data = await requestJson<{ session: SessionMeta }>(`/api/sessions/${sessionId}`, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
  })
  return data.session
}

export const deleteSession = async (sessionId: string): Promise<void> => {
  await requestJson<{ ok: boolean }>(`/api/sessions/${sessionId}`, { method: 'DELETE' })
}

export const sendInput = async (sessionId: string, text: string, clientMessageId?: string): Promise<void> => {
  await requestJson<{ ok: boolean }>(`/api/sessions/${sessionId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ text, clientMessageId }),
  })
}

export type SessionConfigPatch = {
  permissionMode?: string
  model?: string | null
  maxThinkingTokens?: number | null
  includePartialMessages?: boolean
  allowDangerouslySkipPermissions?: boolean
  cwd?: string | null
}

export const updateSessionConfig = async (
  sessionId: string,
  patch: SessionConfigPatch,
): Promise<{ ok: boolean; update: { applied: string[]; deferred: string[] } }> =>
  requestJson(`/api/sessions/${sessionId}/config`, {
    method: 'POST',
    body: JSON.stringify(patch),
  })

export const interruptSession = async (sessionId: string): Promise<void> => {
  await requestJson<{ ok: boolean }>(`/api/sessions/${sessionId}/interrupt`, {
    method: 'POST',
  })
}

export const fetchProjects = async (path?: string): Promise<{ root: string; entries: ProjectEntry[] }> => {
  const query = path ? `?path=${encodeURIComponent(path)}` : ''
  return requestJson(`/api/projects${query}`)
}
