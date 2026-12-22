import { execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import type { OrcaWorkerApi } from 'orca/worker'
import { asPaste } from './paste'
import type { InsertResult, Prompt, Target } from './protocol'
import { SEEDS } from './seeds'
import { pluginKey, visibleTerminals, workspaceSelector } from './targets'

const PREFIX = 'prompt:'
const SEEDED = 'seeded'
const MAX_TITLE = 120
const MAX_TEXT = 20_000
const CLI_TIMEOUT_MS = 8_000

function fail(code: string, message: string): never {
  throw Object.assign(new Error(message), { code })
}

/** The CLI inside the Orca app that runs this worker, so versions always match. */
function orcaCli(): string {
  const app = /^(.*?\.app)\//.exec(process.execPath)?.[1]
  if (app) return `${app}/Contents/Resources/bin/orca`
  // On Linux a bare `orca` is usually the GNOME screen reader.
  return process.platform === 'linux' ? 'orca-ide' : 'orca'
}

function runOrca(args: string[], cwd?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const options = { cwd, timeout: CLI_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }
    execFile(orcaCli(), args, options, (error, stdout) => (error ? reject(error) : resolve(stdout)))
  })
}

function copyToClipboard(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // Without a UTF-8 locale pbcopy garbles non-ASCII text.
    const child = spawn('/usr/bin/pbcopy', { env: { ...process.env, LC_ALL: 'en_US.UTF-8' } })
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`pbcopy: ${code}`))))
    child.stdin.on('error', reject)
    child.stdin.end(text)
  })
}

async function readPrompt(orca: OrcaWorkerApi, id: string): Promise<Prompt> {
  const value = await orca.storage.get(PREFIX + id)
  if (!value) fail('invalid_params', 'Prompt not found')
  return value as unknown as Prompt
}

async function savePrompt(
  orca: OrcaWorkerApi,
  input: { id?: string; title: string; text: string }
): Promise<Prompt> {
  const title = input.title.trim()
  if (!title || !input.text.trim()) fail('invalid_params', 'A title and text are required')
  if (title.length > MAX_TITLE || input.text.length > MAX_TEXT) {
    fail('invalid_params', `At most ${MAX_TITLE} characters in the title and ${MAX_TEXT} in the text`)
  }
  const before = input.id ? await readPrompt(orca, input.id) : null
  const prompt: Prompt = {
    id: before?.id ?? randomUUID(),
    title,
    text: input.text,
    createdAt: before?.createdAt ?? Date.now()
  }
  await orca.storage.set(PREFIX + prompt.id, prompt)
  return prompt
}

async function listPrompts(orca: OrcaWorkerApi): Promise<Prompt[]> {
  if (!(await orca.storage.get(SEEDED))) {
    // Marked first: a second panel opening now must not seed twice.
    await orca.storage.set(SEEDED, true)
    const now = Date.now()
    for (const [index, seed] of SEEDS.entries()) {
      const prompt: Prompt = { ...seed, id: randomUUID(), createdAt: now + index }
      await orca.storage.set(PREFIX + prompt.id, prompt)
    }
  }
  const keys = (await orca.storage.keys()).filter((key) => key.startsWith(PREFIX))
  const prompts = await Promise.all(keys.map((key) => orca.storage.get(key)))
  return prompts
    .filter((value) => value !== null)
    .map((value) => value as unknown as Prompt)
    .sort((a, b) => a.createdAt - b.createdAt)
}

/** The terminal Orca itself treats as active in the workspace at `cwd`. */
async function focusedTerminal(cwd: string): Promise<string | undefined> {
  const answer = JSON.parse(await runOrca(['terminal', 'show', '--json'], cwd)) as {
    result?: { terminal?: { handle?: string } }
  }
  return answer.result?.terminal?.handle
}

/** The terminal in front of the person; several only when Orca cannot tell which that is. */
async function findTargets(orca: OrcaWorkerApi): Promise<Target[]> {
  const context = await orca.host.call('workspace.readContext')
  if (!context || context.terminals.length === 0) return []
  const all = context.terminals.map(({ id, title }) => ({ id, title: title ?? 'Terminal' }))
  if (all.length === 1 || !context.workspaceId) return all
  try {
    const selector = workspaceSelector(context.workspaceId)
    const args = ['terminal', 'list', '--worktree', selector, '--include-visual-layouts', '--json']
    const answer = JSON.parse(await runOrca(args)) as {
      result?: { visualLayouts?: { worktreePath?: string }[] }
    }
    const layouts = answer.result?.visualLayouts ?? []
    const known = new Set(all.map((target) => target.id))
    const visible = visibleTerminals(layouts).filter(({ id }) => known.has(id))
    if (visible.length === 0) orca.log(`no visible terminal found for ${selector}`)
    const path = layouts[0]?.worktreePath
    if (visible.length > 1 && path) {
      const focused = await focusedTerminal(path)
      const match = visible.find(({ id }) => id === focused)
      if (match) return [match]
    }
    return visible.length > 0 ? visible : all
  } catch (error) {
    orca.log(`layout lookup failed, offering every terminal: ${String(error)}`)
    return all
  }
}

async function insertPrompt(
  orca: OrcaWorkerApi,
  input: { id: string; terminalId?: string }
): Promise<InsertResult> {
  const prompt = await readPrompt(orca, input.id)
  const targets = input.terminalId
    ? [{ id: input.terminalId, title: '' }]
    : await findTargets(orca)
  const [target] = targets
  if (!target) return { status: 'no-terminal' }
  if (targets.length > 1) return { status: 'choose', targets }
  const { accepted } = await orca.host.call('terminal.sendText', {
    terminalId: target.id,
    text: asPaste(prompt.text)
  })
  if (!accepted) fail('action_failed', 'The terminal did not accept the text')
  // Leaves the caret in the session, ready for Enter. The text is already there if this fails.
  await orca.host
    .call('terminal.focus', { terminalId: target.id })
    .catch((error: unknown) => orca.log(`focus failed: ${String(error)}`))
  return { status: 'inserted', title: target.title }
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('prompts.list', () => listPrompts(orca))
  orca.panels.handle('prompts.save', (input) => savePrompt(orca, input))
  orca.panels.handle('prompts.delete', async ({ id }) => {
    await orca.storage.delete(PREFIX + id)
    return null
  })
  orca.panels.handle('prompts.copy', async ({ id }) => {
    await copyToClipboard((await readPrompt(orca, id)).text)
    return null
  })
  orca.panels.handle('prompts.targets', () => findTargets(orca))
  orca.panels.handle('prompts.insert', (input) => insertPrompt(orca, input))
  orca.commands.register('open', async () => {
    const answer = JSON.parse(await runOrca(['plugin', 'list', '--json'])) as {
      result?: { plugins?: { pluginKey: string; status: string }[] }
    }
    const key = pluginKey(answer.result?.plugins ?? [])
    if (!key) fail('action_failed', 'Prompt Shelf is not in the plugin list')
    await runOrca(['plugin', 'open', key, '--panel', 'prompts'])
  })
}
