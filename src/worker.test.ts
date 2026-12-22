import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { asPaste } from './paste'
import { pluginKey, visibleTerminals, workspaceSelector } from './targets'
import * as main from './worker'

const oneTerminal = {
  'workspace.readContext': {
    workspaceId: 'repo::/w',
    branch: 'main',
    displayName: 'w',
    terminals: [{ id: 't1', title: 'Claude' }]
  },
  'terminal.sendText': { accepted: true },
  'terminal.focus': { focused: true }
}

test('seeds once; deleted prompts stay deleted', async () => {
  const worker = await mountWorker(main)
  const seeded = await worker.request('prompts.list')
  assert.equal(seeded.length, 4)
  for (const { id } of seeded) await worker.request('prompts.delete', { id })
  assert.deepEqual(await worker.request('prompts.list'), [])
  await worker.deactivate()
})

test('editing keeps the id and place', async () => {
  const worker = await mountWorker(main)
  const saved = await worker.request('prompts.save', { title: ' A ', text: 'one' })
  const edited = await worker.request('prompts.save', { id: saved.id, title: 'B', text: 'two' })
  assert.deepEqual(edited, { ...saved, title: 'B', text: 'two' })
  await assert.rejects(worker.request('prompts.save', { title: '', text: 'x' }))
  await worker.deactivate()
})

test('pastes into the only terminal without Enter, then focuses it', async () => {
  const host = mockHost({ results: oneTerminal })
  const worker = await mountWorker(main, { host })
  const { id } = await worker.request('prompts.save', { title: 'A', text: 'a\nb' })
  const result = await worker.request('prompts.insert', { id })
  assert.deepEqual(result, { status: 'inserted', title: 'Claude' })
  assert.equal(host.callsOf('terminal.sendText').length, 1)
  assert.ok(JSON.stringify(host.callsOf('terminal.sendText')).includes('[200~a\\rb'))
  assert.ok(!JSON.stringify(host.callsOf('terminal.sendText')).includes('enter'))
  assert.equal(host.callsOf('terminal.focus').length, 1)
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('types nothing when the workspace has no terminal', async () => {
  const context = { ...oneTerminal['workspace.readContext'], terminals: [] }
  const host = mockHost({ results: { ...oneTerminal, 'workspace.readContext': context } })
  const worker = await mountWorker(main, { host })
  const { id } = await worker.request('prompts.save', { title: 'A', text: 'a' })
  assert.deepEqual(await worker.request('prompts.insert', { id }), { status: 'no-terminal' })
  assert.equal(host.callsOf('terminal.sendText').length, 0)
  await worker.deactivate()
})

test('a prompt cannot break out of the paste', () => {
  assert.equal(asPaste('a\u001b[201~\r\nb\u0003\tc'), '\u001b[200~a[201~\rb\tc\u001b[201~')
})

test('visible terminals: active tab of each group, focused pane first', () => {
  const pane = (handle: string, extra = {}) => ({ type: 'terminal', handle, title: handle, connected: true, ...extra })
  const group = (activeTabId: string, tabs: unknown[]) => ({ type: 'group', activeTabId, tabs })
  const split = { type: 'split', first: pane('a'), second: pane('b', { active: true }) }
  const layout = {
    root: {
      type: 'split',
      children: [
        group('1', [{ tabId: '1', panes: split }, { tabId: '2', panes: pane('hidden') }]),
        group('3', [{ tabId: '3', panes: pane('dead', { connected: false }) }])
      ]
    }
  }
  assert.deepEqual(visibleTerminals([layout]).map(({ id }) => id), ['b', 'a'])
})

test('a workspace id that is already a selector is left alone', () => {
  assert.equal(workspaceSelector('identity:wt2:local:x'), 'identity:wt2:local:x')
  assert.equal(workspaceSelector('folder:x'), 'folder:x')
  assert.equal(workspaceSelector('repo::/w'), 'id:repo::/w')
})

test('finds its own key whoever published the installed copy', () => {
  const plugin = (key: string, status = 'running') => ({ pluginKey: key, status })
  const other = plugin('acme.notes')
  assert.equal(pluginKey([other, plugin('peshkov-m-d.prompt-shelf')]), 'peshkov-m-d.prompt-shelf')
  assert.equal(
    pluginKey([plugin('local.prompt-shelf', 'disabled'), plugin('peshkov-m-d.prompt-shelf')]),
    'peshkov-m-d.prompt-shelf'
  )
  assert.equal(pluginKey([other]), undefined)
})
