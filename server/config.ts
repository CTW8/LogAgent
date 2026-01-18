import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { Options, PermissionMode, SandboxSettings, SettingSource } from '@anthropic-ai/claude-agent-sdk'

type ClaudeConfig = {
  model: string
  permissionMode?: PermissionMode
  allowedTools?: string[]
  disallowedTools?: string[]
  tools?: Options['tools']
  systemPrompt?: Options['systemPrompt']
  settingSources?: SettingSource[]
  additionalDirectories?: string[]
  executable?: Options['executable']
  executableArgs?: string[]
  extraArgs?: Options['extraArgs']
  claudeCodePath?: string
  includePartialMessages?: boolean
  persistSession?: boolean
  maxThinkingTokens?: number
  maxTurns?: number
  maxBudgetUsd?: number
  fallbackModel?: string
  allowDangerouslySkipPermissions?: boolean
  permissionPromptToolName?: string
  sandbox?: SandboxSettings
  maxEvents?: number
  cwd?: string
}

const DEFAULT_CONFIG: ClaudeConfig = {
  model: 'sonnet',
  permissionMode: 'default',
  allowedTools: [],
  disallowedTools: [],
  settingSources: [],
  additionalDirectories: [],
  executable: 'node',
  executableArgs: [],
  extraArgs: {},
  claudeCodePath: '',
  includePartialMessages: true,
  persistSession: true,
  maxEvents: 500,
}

const resolveConfigPath = () =>
  process.env.CLAUDE_CONFIG_PATH ?? path.resolve(process.cwd(), 'server', 'claude.config.json')

export const loadConfig = async (): Promise<{ config: ClaudeConfig; configPath: string }> => {
  const configPath = resolveConfigPath()
  try {
    const raw = await fs.readFile(configPath, 'utf-8')
    const parsed = JSON.parse(raw) as Partial<ClaudeConfig>
    return { config: { ...DEFAULT_CONFIG, ...parsed }, configPath }
  } catch (error) {
    const err = error as NodeJS.ErrnoException
    if (err.code !== 'ENOENT') {
      throw err
    }
    return { config: DEFAULT_CONFIG, configPath }
  }
}

const isNonEmptyArray = <T,>(value: T[] | undefined): value is T[] => !!value?.length

const isNonEmptyRecord = (value: Record<string, string | null> | undefined) =>
  !!value && Object.keys(value).length > 0

export const buildQueryOptions = (config: ClaudeConfig): Options => ({
  model: config.model,
  permissionMode: config.permissionMode,
  allowedTools: isNonEmptyArray(config.allowedTools) ? config.allowedTools : undefined,
  disallowedTools: isNonEmptyArray(config.disallowedTools) ? config.disallowedTools : undefined,
  tools: config.tools,
  systemPrompt: config.systemPrompt,
  settingSources: isNonEmptyArray(config.settingSources) ? config.settingSources : undefined,
  additionalDirectories: isNonEmptyArray(config.additionalDirectories)
    ? config.additionalDirectories
    : undefined,
  executable: config.executable,
  executableArgs: isNonEmptyArray(config.executableArgs) ? config.executableArgs : undefined,
  extraArgs: isNonEmptyRecord(config.extraArgs) ? config.extraArgs : undefined,
  pathToClaudeCodeExecutable: config.claudeCodePath || undefined,
  includePartialMessages: config.includePartialMessages,
  persistSession: config.persistSession,
  maxThinkingTokens: config.maxThinkingTokens,
  maxTurns: config.maxTurns,
  maxBudgetUsd: config.maxBudgetUsd,
  fallbackModel: config.fallbackModel,
  allowDangerouslySkipPermissions: config.allowDangerouslySkipPermissions,
  permissionPromptToolName: config.permissionPromptToolName,
  sandbox: config.sandbox,
  env: { ...process.env },
  cwd: config.cwd,
})
