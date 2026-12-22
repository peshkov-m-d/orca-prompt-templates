import type { Prompt, Target } from './protocol'

const STATUS_MS = 4_000

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id)
  if (!found) throw new Error(`#${id} is missing from panel.html`)
  return found as T
}

const search = element<HTMLInputElement>('search')
const editor = element<HTMLFormElement>('editor')
const titleInput = element<HTMLInputElement>('title')
const textInput = element<HTMLTextAreaElement>('text')
const chooser = element('chooser')
const list = element('list')
const empty = element('empty')
const status = element('status')

let prompts: Prompt[] = []
let editingId: string | undefined
let statusTimer: ReturnType<typeof setTimeout> | undefined
/** Whether the pointer of the current drag is over this panel. */
let dragInside = true

function say(message: string, isError = false): void {
  clearTimeout(statusTimer)
  status.textContent = message
  status.classList.toggle('error', isError)
  statusTimer = setTimeout(() => (status.textContent = ''), STATUS_MS)
}

/** Runs an action from an event handler and shows its failure in the panel. */
function run(action: () => Promise<void>): void {
  action().catch((error: unknown) => {
    console.error(error)
    say(error instanceof Error ? error.message : String(error), true)
  })
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const node = document.createElement('button')
  node.type = 'button'
  node.textContent = label
  node.addEventListener('click', onClick)
  return node
}

async function insert(prompt: Prompt, terminalId?: string): Promise<void> {
  chooser.hidden = true
  const result = await orca.plugin.request('prompts.insert', {
    id: prompt.id,
    ...(terminalId ? { terminalId } : {})
  })
  if (result.status === 'choose') return choose(prompt, result.targets)
  if (result.status === 'no-terminal') {
    await orca.plugin.request('prompts.copy', { id: prompt.id })
    return say('Это чат: текст скопирован, вставьте ⌘V или перетащите карточку в поле ввода')
  }
  say(result.title ? `Вставлено: ${result.title}` : 'Вставлено')
}

function choose(prompt: Prompt, targets: Target[]): void {
  const label = document.createElement('div')
  label.textContent = `Куда вставить «${prompt.title}»?`
  chooser.replaceChildren(
    label,
    ...targets.map((target) => button(target.title, () => run(() => insert(prompt, target.id)))),
    button('Отмена', () => (chooser.hidden = true))
  )
  chooser.hidden = false
  chooser.scrollIntoView({ block: 'nearest' })
}

function edit(prompt?: Prompt): void {
  editingId = prompt?.id
  titleInput.value = prompt?.title ?? ''
  textInput.value = prompt?.text ?? ''
  editor.hidden = false
  editor.scrollIntoView({ block: 'nearest' })
  titleInput.focus()
}

async function refresh(): Promise<void> {
  prompts = await orca.plugin.request('prompts.list')
  render()
}

/** The first press arms the button; no confirm(), which would block the frame. */
function deleteButton(prompt: Prompt): HTMLButtonElement {
  const node = button('Удалить', () => {
    if (node.dataset.armed) {
      run(async () => {
        await orca.plugin.request('prompts.delete', { id: prompt.id })
        await refresh()
      })
      return
    }
    node.dataset.armed = 'true'
    node.textContent = 'Точно удалить?'
  })
  return node
}

const isInViewport = (x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x <= window.innerWidth && y <= window.innerHeight

function makeDraggable(node: HTMLElement, prompt: Prompt): void {
  node.draggable = true
  node.addEventListener('dragstart', (event) => {
    if (!event.dataTransfer) return
    dragInside = true
    event.dataTransfer.effectAllowed = 'copy'
    event.dataTransfer.setData('text/plain', prompt.text)
    node.classList.add('dragging')
  })
  node.addEventListener('dragend', (event) => {
    node.classList.remove('dragging')
    // A chat's input takes the text itself ('copy'). A terminal ignores dropped text, so a
    // drop outside this panel that nobody took is typed in by the worker.
    const outside = !dragInside || !isInViewport(event.clientX, event.clientY)
    if (event.dataTransfer?.dropEffect === 'none' && outside) run(() => insert(prompt))
  })
}

function card(prompt: Prompt): HTMLLIElement {
  const node = document.createElement('li')
  const main = button('', () => run(() => insert(prompt)))
  main.className = 'insert'
  main.title = 'Клик: вставить. Или перетащите в сессию.'
  const name = document.createElement('span')
  name.className = 'name'
  name.textContent = prompt.title
  const preview = document.createElement('span')
  preview.className = 'preview'
  preview.textContent = prompt.text
  main.append(name, preview)
  const actions = document.createElement('div')
  actions.className = 'actions'
  actions.append(
    button('Копировать', () =>
      run(async () => {
        await orca.plugin.request('prompts.copy', { id: prompt.id })
        say('Скопировано')
      })
    ),
    button('Изменить', () => edit(prompt)),
    deleteButton(prompt)
  )
  node.append(main, actions)
  makeDraggable(node, prompt)
  return node
}

function render(): void {
  const query = search.value.trim().toLocaleLowerCase()
  const shown = prompts.filter((prompt) =>
    `${prompt.title}\n${prompt.text}`.toLocaleLowerCase().includes(query)
  )
  list.replaceChildren(...shown.map(card))
  empty.hidden = shown.length > 0
  empty.textContent = query ? 'Ничего не найдено' : 'Пока пусто. Нажмите «Новый».'
}

document.addEventListener('dragover', () => (dragInside = true))
document.addEventListener('dragleave', (event) => {
  if (event.relatedTarget === null) dragInside = false
})
search.addEventListener('input', render)
element('add').addEventListener('click', () => edit())
element('cancel').addEventListener('click', () => (editor.hidden = true))
editor.addEventListener('submit', (event) => {
  event.preventDefault()
  run(async () => {
    await orca.plugin.request('prompts.save', {
      ...(editingId ? { id: editingId } : {}),
      title: titleInput.value,
      text: textInput.value
    })
    editor.hidden = true
    await refresh()
    say('Сохранено')
  })
})

run(refresh)
