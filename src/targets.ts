import type { Target } from './protocol'

type Pane = {
  type: string
  handle?: string
  title?: string | null
  connected?: boolean
  active?: boolean
  [key: string]: unknown
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** Every node of a layout tree, whatever keys its splits keep their children under. */
function nodes(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!isRecord(value)) return []
  return [value, ...Object.values(value).flatMap(nodes)]
}

/**
 * Terminals a person can see now: the panes of each tab group's active tab, focused pane first.
 * `layout` is one entry of `orca terminal list --include-visual-layouts`.
 */
export function visibleTerminals(layout: unknown): Target[] {
  const groups = nodes(layout).filter((node) => node.type === 'group' && Array.isArray(node.tabs))
  return groups.flatMap((group) => {
    const tab = (group.tabs as unknown[])
      .filter(isRecord)
      .find((candidate) => candidate.tabId === group.activeTabId)
    const panes = nodes(tab?.panes).filter(
      (node): node is Pane =>
        node.type === 'terminal' && typeof node.handle === 'string' && node.connected !== false
    )
    return [...panes]
      .sort((a, b) => Number(b.active === true) - Number(a.active === true))
      .map((pane) => ({ id: pane.handle as string, title: pane.title || String(tab?.title ?? 'Terminal') }))
  })
}

/** `readContext` may name a workspace by an id that is already a CLI selector. */
export const workspaceSelector = (id: string): string =>
  /^(identity|folder):/.test(id) ? id : `id:${id}`

type InstalledPlugin = { pluginKey: string; status: string }

/** This plugin's key in `orca plugin list`: the publisher part depends on where it came from. */
export const pluginKey = (plugins: readonly InstalledPlugin[]): string | undefined =>
  plugins.find(({ pluginKey: key, status }) => status === 'running' && key.endsWith('.prompt-shelf'))
    ?.pluginKey
