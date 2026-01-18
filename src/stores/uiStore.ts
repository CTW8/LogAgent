import { defineStore } from 'pinia'
import type { UIConversationPair } from '../types/ui'

type ThemeMode = 'dark' | 'light'
type ProjectEntry = { name: string; path: string }

const readLocal = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

const writeLocal = (key: string, value: unknown) => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // no-op
  }
}

const basename = (value: string) => {
  const normalized = value.replace(/\\/g, '/').replace(/\/+$/, '')
  const parts = normalized.split('/')
  return parts[parts.length - 1] || normalized
}

const storedPath = readLocal<string>('workspacePath', '')
const storedName = readLocal<string>('projectName', '') || (storedPath ? basename(storedPath) : '')

export const useUiStore = defineStore('ui', {
  state: () => ({
    debug: false,
    drawerOpen: false,
    inspectorOpen: false,
    inspectorPair: null as UIConversationPair | null,
    theme: 'dark' as ThemeMode,
    projectPickerOpen: false,
    workspaceName: 'LogAgent',
    workspacePath: storedPath,
    projectName: storedName,
    recentProjects: readLocal<ProjectEntry[]>('recentProjects', []),
  }),
  actions: {
    toggleDebug() {
      this.debug = !this.debug
      this.inspectorOpen = this.debug
    },
    toggleDrawer(open?: boolean) {
      this.drawerOpen = typeof open === 'boolean' ? open : !this.drawerOpen
    },
    openInspector(pair: UIConversationPair) {
      this.inspectorPair = pair
      this.inspectorOpen = true
    },
    closeInspector() {
      this.inspectorOpen = false
      this.inspectorPair = null
    },
    toggleTheme() {
      this.theme = this.theme === 'dark' ? 'light' : 'dark'
      document.documentElement.dataset.theme = this.theme
    },
    openProjectPicker() {
      this.projectPickerOpen = true
    },
    closeProjectPicker() {
      this.projectPickerOpen = false
    },
    setWorkspace(path: string) {
      const trimmed = path.trim()
      if (!trimmed) return
      const name = basename(trimmed)
      this.workspacePath = trimmed
      this.projectName = name
      const next: ProjectEntry[] = [{ name, path: trimmed }]
      for (const entry of this.recentProjects) {
        if (entry.path === trimmed) continue
        next.push(entry)
        if (next.length >= 12) break
      }
      this.recentProjects = next
      writeLocal('workspacePath', this.workspacePath)
      writeLocal('projectName', this.projectName)
      writeLocal('recentProjects', this.recentProjects)
    },
  },
})
