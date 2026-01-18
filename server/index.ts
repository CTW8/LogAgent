import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { promises as fs } from 'node:fs'
import express from 'express'
import cors from 'cors'
import { WebSocket, WebSocketServer } from 'ws'
import { SessionManager, type SessionConfigPatch } from './sessionManager'
import { SessionStore, getDefaultStorePath } from './store'
import { buildQueryOptions, loadConfig } from './config'
import { PairAggregator, buildPairsFromEvents } from './pairAggregator'

const app = express()
const port = Number(process.env.PORT ?? 8787)

app.use(cors())
app.use(express.json({ limit: '1mb' }))

const { config } = await loadConfig()

const store = new SessionStore(getDefaultStorePath(), config.maxEvents ?? 500)

const sessionManager = new SessionManager(store, {
  options: buildQueryOptions(config),
})

await sessionManager.init()

app.get('/api/health', (_req, res) => {
  res.json({ ok: true })
})

const expandHome = (value: string) => {
  if (!value) return value
  if (value === '~') return os.homedir()
  if (value.startsWith('~/')) return path.join(os.homedir(), value.slice(2))
  return value
}

const listDirectories = async (root: string) => {
  try {
    const entries = await fs.readdir(root, { withFileTypes: true })
    return entries
      .filter((entry) => entry.isDirectory())
      .slice(0, 200)
      .map((entry) => ({
        name: entry.name,
        path: path.join(root, entry.name),
      }))
  } catch {
    return []
  }
}

app.get('/api/projects', async (req, res) => {
  const raw = typeof req.query.path === 'string' ? req.query.path.trim() : ''
  const base = raw ? expandHome(raw) : os.homedir()
  const root = path.resolve(base)
  const entries = await listDirectories(root)
  res.json({ root, entries })
})

app.get('/api/sessions', (_req, res) => {
  res.json({ sessions: sessionManager.listSessions() })
})

app.post('/api/sessions', (req, res) => {
  const title = typeof req.body?.title === 'string' && req.body.title.trim()
    ? req.body.title.trim()
    : 'New session'
  const session = sessionManager.createSession(title)
  res.status(201).json({ session })
})

app.get('/api/sessions/:id', (req, res) => {
  const session = sessionManager.getSession(req.params.id)
  if (!session) {
    res.status(404).json({ error: 'Session not found' })
    return
  }
  res.json({ session, events: session.events })
})

app.get('/api/sessions/:id/pairs', (req, res) => {
  const session = sessionManager.getSession(req.params.id)
  if (!session) {
    res.status(404).json({ error: 'Session not found' })
    return
  }
  const pairs = buildPairsFromEvents(session.id, session.events)
  res.json({ pairs })
})

app.patch('/api/sessions/:id', (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : ''
  if (!title) {
    res.status(400).json({ error: 'Title is required' })
    return
  }

  try {
    const session = sessionManager.renameSession(req.params.id, title)
    res.json({ session })
  } catch (error) {
    res.status(404).json({ error: error instanceof Error ? error.message : 'Session error' })
  }
})

app.delete('/api/sessions/:id', (req, res) => {
  const ok = sessionManager.deleteSession(req.params.id)
  if (!ok) {
    res.status(404).json({ error: 'Session not found' })
    return
  }
  res.json({ ok: true })
})

app.post('/api/sessions/:id/messages', async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : ''
  const clientMessageId =
    typeof req.body?.clientMessageId === 'string' && req.body.clientMessageId.trim()
      ? req.body.clientMessageId.trim()
      : undefined
  if (!text) {
    res.status(400).json({ error: 'Message text is required' })
    return
  }

  try {
    await sessionManager.sendMessage(req.params.id, text, clientMessageId)
    res.json({ ok: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Session error'
    const status = message === 'Session not found' ? 404 : 500
    res.status(status).json({ error: message })
  }
})

app.post('/api/sessions/:id/interrupt', async (req, res) => {
  try {
    await sessionManager.interrupt(req.params.id)
    res.json({ ok: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Interrupt error'
    const status = message === 'Session not found' ? 404 : 500
    res.status(status).json({ error: message })
  }
})

app.post('/api/sessions/:id/config', async (req, res) => {
  const patch: Record<string, unknown> = typeof req.body === 'object' && req.body ? req.body : {}
  const configPatch: SessionConfigPatch = {}

  if (typeof patch.permissionMode === 'string') {
    configPatch.permissionMode = patch.permissionMode as SessionConfigPatch['permissionMode']
    if (patch.permissionMode === 'bypassPermissions' && typeof patch.allowDangerouslySkipPermissions !== 'boolean') {
      configPatch.allowDangerouslySkipPermissions = true
    }
  }

  if (patch.model === null) {
    configPatch.model = null
  } else if (typeof patch.model === 'string') {
    const modelValue = patch.model.trim()
    configPatch.model = modelValue && modelValue !== 'auto' ? modelValue : null
  }

  if (patch.maxThinkingTokens === null) {
    configPatch.maxThinkingTokens = null
  } else if (typeof patch.maxThinkingTokens === 'number') {
    configPatch.maxThinkingTokens = Number.isFinite(patch.maxThinkingTokens) ? patch.maxThinkingTokens : null
  }

  if (typeof patch.includePartialMessages === 'boolean') {
    configPatch.includePartialMessages = patch.includePartialMessages
  }

  if (typeof patch.allowDangerouslySkipPermissions === 'boolean') {
    configPatch.allowDangerouslySkipPermissions = patch.allowDangerouslySkipPermissions
  }

  if (patch.cwd === null) {
    configPatch.cwd = null
  } else if (typeof patch.cwd === 'string') {
    const next = patch.cwd.trim()
    if (next) {
      configPatch.cwd = expandHome(next)
    }
  }

  try {
    const update = await sessionManager.updateConfig(req.params.id, configPatch)
    res.json({ ok: true, update })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Config error'
    const status = message === 'Session not found' ? 404 : 500
    res.status(status).json({ error: message })
  }
})

app.get('/api/sessions/:id/stream', async (req, res) => {
  const sessionId = req.params.id
  const session = sessionManager.getSession(sessionId)
  if (!session) {
    res.status(404).end()
    return
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  })
  res.flushHeaders?.()

  const sendSse = (event: string, data: unknown, id?: string) => {
    if (id) {
      res.write(`id: ${id}\n`)
    }
    res.write(`event: ${event}\n`)
    res.write(`data: ${JSON.stringify(data)}\n\n`)
  }

  const parseLastEvent = (value: string | undefined) => {
    if (!value) return null
    const [envelopeId, subIndexRaw] = value.split(':')
    if (!envelopeId) return null
    const subIndex = Number.parseInt(subIndexRaw ?? '', 10)
    return {
      envelopeId,
      subIndex: Number.isFinite(subIndex) ? subIndex : -1,
    }
  }

  const aggregator = new PairAggregator()
  const lastEvent = parseLastEvent(typeof req.headers['last-event-id'] === 'string' ? req.headers['last-event-id'] : undefined)
  const lastIndex = lastEvent ? session.events.findIndex((item) => item.id === lastEvent.envelopeId) : -1
  const lastSubIndex = lastEvent?.subIndex ?? -1

  sendSse('ready', { sessionId, at: new Date().toISOString() }, 'ready:0')

  session.events.forEach((envelope, index) => {
    const results = aggregator.handleEnvelope(envelope)
    results.forEach((result, resultIndex) => {
      if (index < lastIndex) return
      if (index === lastIndex && resultIndex <= lastSubIndex) return
      sendSse(result.event, result.data, `${envelope.id}:${resultIndex}`)
    })
  })

  try {
    await sessionManager.ensureStreaming(sessionId)
  } catch (error) {
    sendSse('server_error', {
      sessionId,
      message: error instanceof Error ? error.message : 'Stream error',
    })
  }

  const unsubscribe = sessionManager.subscribe(sessionId, (envelope) => {
    const results = aggregator.handleEnvelope(envelope)
    results.forEach((result, resultIndex) => {
      sendSse(result.event, result.data, `${envelope.id}:${resultIndex}`)
    })
  })
  const keepAlive = setInterval(() => {
    res.write('event: ping\n')
    res.write('data: {}\n\n')
  }, 25000)

  req.on('close', () => {
    clearInterval(keepAlive)
    unsubscribe()
  })
})

const server = http.createServer(app)
const wss = new WebSocketServer({ server, path: '/api/ws' })

const parseSessionId = (url: string | undefined, host: string | undefined) => {
  if (!url) return ''
  const base = host ? `http://${host}` : 'http://localhost'
  const parsed = new URL(url, base)
  return parsed.searchParams.get('sessionId') ?? ''
}

const sendWs = (ws: WebSocket, payload: unknown) => {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload))
  }
}

wss.on('connection', async (ws, req) => {
  const sessionId = parseSessionId(req.url, req.headers.host)
  const session = sessionId ? sessionManager.getSession(sessionId) : undefined

  if (!session) {
    sendWs(ws, {
      event: 'server_error',
      data: {
        sessionId: sessionId || 'unknown',
        message: 'Session not found',
      },
    })
    ws.close(1008, 'Session not found')
    return
  }

  sendWs(ws, {
    event: 'ready',
    data: { sessionId, at: new Date().toISOString() },
  })

  const wsAggregator = new PairAggregator()
  session.events.forEach((envelope) => {
    const results = wsAggregator.handleEnvelope(envelope)
    results.forEach((result, resultIndex) => {
      sendWs(ws, { event: result.event, data: result.data, id: `${envelope.id}:${resultIndex}` })
    })
  })

  try {
    await sessionManager.ensureStreaming(sessionId)
  } catch (error) {
    sendWs(ws, {
      event: 'server_error',
      data: { sessionId, message: error instanceof Error ? error.message : 'Stream error' },
    })
  }

  const unsubscribe = sessionManager.subscribe(sessionId, (envelope) => {
    const results = wsAggregator.handleEnvelope(envelope)
    results.forEach((result, resultIndex) => {
      sendWs(ws, { event: result.event, data: result.data, id: `${envelope.id}:${resultIndex}` })
    })
  })
  const keepAlive = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.ping()
    }
  }, 25000)

  ws.on('message', async (data) => {
    let payload: unknown
    try {
      payload = JSON.parse(data.toString())
    } catch {
      sendWs(ws, {
        event: 'server_error',
        data: { sessionId, message: 'Invalid JSON payload' },
      })
      return
    }

    if (
      typeof payload === 'object' &&
      payload !== null &&
      'type' in payload &&
      (payload as { type: unknown }).type === 'message' &&
      typeof (payload as { text?: unknown }).text === 'string'
    ) {
      try {
        const { text, clientMessageId } = payload as { text: string; clientMessageId?: string }
        await sessionManager.sendMessage(sessionId, text, clientMessageId)
      } catch (error) {
        sendWs(ws, {
          event: 'server_error',
          data: { sessionId, message: error instanceof Error ? error.message : 'Send failed' },
        })
      }
      return
    }

    sendWs(ws, {
      event: 'server_error',
      data: { sessionId, message: 'Unsupported WS message' },
    })
  })

  ws.on('close', () => {
    clearInterval(keepAlive)
    unsubscribe()
  })
})

server.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`)
})
