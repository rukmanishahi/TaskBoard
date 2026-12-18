const $ = s => document.querySelector(s)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const initials = n => esc(n.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase())
const state = { board: null, view: 'home', pick: null, q: '', priority: '', assignee: '', week: 0 }
const day = d => new Date(d + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const iso = d => d.toLocaleDateString('sv')
const toast = m => { $('#toast').textContent = m; setTimeout(() => $('#toast').textContent = '', 4000) }
const safe = fn => async (...a) => { try { await fn(...a) } catch (e) { toast(e.message) } }
const opt = (v, label, cur) => `<option value="${v}" ${String(v) === String(cur ?? '') ? 'selected' : ''}>${esc(label)}</option>`
const field = (label, name, type = 'text', value = '', extra = '') => `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`

function auth(register) {
  $('#view').innerHTML = `<form class="card auth" data-form="${register ? 'register' : 'login'}"><h1>${register ? 'Create account' : 'Welcome back'}</h1>
  ${register ? field('Name', 'name', 'text', '', 'required') : ''}${field('Email', 'email', 'email', '', 'required')}${field('Password', 'password', 'password', '', 'required minlength="8"')}
  <button>${register ? 'Register' : 'Log in'}</button><button type="button" class="ghost" data-do="${register ? 'login' : 'signup'}">${register ? 'I have an account' : 'Create an account'}</button></form>`
}
async function home() {
  state.view = 'home'
  document.body.classList.remove('pink')
  const boards = await api('/boards')
  $('#view').innerHTML = `<h1>Your <em>boards</em></h1><div class="grid">${boards.map((b, i) => `<button class="tile c${i % 3}" data-do="open" data-id="${b.id}"><b>${esc(b.name)}</b><span>${b.taskCount} tasks</span></button>`).join('') || '<p>No boards yet</p>'}</div>
  <form class="row" data-form="createBoard"><input name="name" placeholder="Board name" required><input name="description" placeholder="Description (optional)"><button>Create board</button></form>`
}
async function open(id = state.board?.id) {
  if (!id) return home()
  state.board = await api('/boards/' + id)
  if (state.view === 'home') state.view = 'board'
  render()
}
const svg = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`
const CAL = 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', CHAT = 'M4 20l1.5-4.5A8 8 0 1110 19z'
const who = m => m ? `<i>${initials(m.name)}</i>` : ''
function card(t) {
  const b = state.board, last = b.columns.at(-1).id === t.column_id
  const late = !last && t.due_date && new Date(`${t.due_date}T${t.due_time || '23:59'}`) < new Date()
  return `<article class="card ${late ? 'late' : ''}" draggable="true" data-task="${t.id}">
  <span class="tag ${t.priority}">${t.priority}</span><button class="round go" data-do="edit" data-id="${t.id}" aria-label="Open task">↗</button>
  <h3>${esc(t.title)}</h3><p>${esc(t.description)}</p>
  <footer><span>${t.due_date ? svg(CAL) + day(t.due_date) + (t.due_time ? ', ' + t.due_time : '') : ''}</span><button class="bare" data-do="edit" data-id="${t.id}" aria-label="Comments">${svg(CHAT)}</button>${who(b.members.find(m => m.id === t.assignee_id))}</footer>
  <label class="mobile">Move to<select data-move="${t.id}">${b.columns.map(c => opt(c.id, c.name, t.column_id)).join('')}</select></label></article>`
}
const shown = () => state.board.tasks.filter(t => (t.title + ' ' + t.description).toLowerCase().includes(state.q.toLowerCase()) && (!state.priority || t.priority === state.priority) && (!state.assignee || t.assignee_id == state.assignee))
function columns() {
  const b = state.board, list = shown(), total = b.tasks.length || 1
  return b.columns.map((c, i) => { const items = list.filter(t => t.column_id === c.id); return `<section class="column c${i % 3}" data-column="${c.id}">
  <div class="head"><small>0${i + 1}</small><h2>${esc(c.name)}</h2><span class="count">${items.length}</span>
  <button data-do="shift" data-id="${c.id}" data-to="${i - 1}" ${i ? '' : 'disabled'} aria-label="Move left">‹</button><button data-do="shift" data-id="${c.id}" data-to="${i + 1}" ${i < b.columns.length - 1 ? '' : 'disabled'} aria-label="Move right">›</button>
  <button data-do="renameColumn" data-id="${c.id}" aria-label="Rename column">⋯</button>${b.role === 'owner' ? `<button data-do="removeColumn" data-id="${c.id}" aria-label="Delete column">×</button>` : ''}</div>
  <div class="steps">${items.length} little steps<span><b style="width:${items.length / total * 100}%"></b></span></div>
  ${items.map(card).join('') || '<p class="empty">No tasks yet</p>'}
  <form class="quick" data-form="quick" data-id="${c.id}"><input name="title" placeholder="Add a little task…" maxlength="120" required><button aria-label="Add">+</button></form></section>` }).join('') +
  `<form class="column add" data-form="column"><span class="round">+</span><b>Add another column</b><input name="name" placeholder="Column name" required><button>Add</button></form>`
}
function week() {
  const start = new Date(); start.setDate(start.getDate() - (start.getDay() + 6) % 7 + state.week * 7)
  const days = [...Array(7)].map((_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return d })
  const lists = days.map(d => state.board.tasks.filter(t => t.due_date === iso(d)))
  const today = iso(new Date()), pick = state.pick || (days.some(d => iso(d) === today) ? today : iso(days[0]))
  const sel = days.findIndex(d => iso(d) === pick), list = lists[sel], sum = lists.flat().length, max = Math.max(3, ...lists.map(l => l.length))
  const short = d => d.toLocaleDateString('en-US', { weekday: 'short' }), x = i => 25 + i * 50, y = n => 110 - n / max * 90
  const first = list.find(t => t.due_time)
  return `<h1 class="light">A week in little <em>steps</em></h1>
  <div class="tiles"><div><small>DATE</small><span class="ico berry">${svg(CAL)}</span><b>${days[sel].getDate()}<br><small>${days[sel].toLocaleDateString('en-US', { month: 'short' })}</small></b></div>
  <div><small>TIME</small><span class="ico olive">${svg('M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2')}</span><b>${first ? first.due_time : 'All day'}</b></div></div>
  <div class="row"><h2 class="month">${days[sel].toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2><button class="round" data-do="step" data-to="-1" aria-label="Previous week">‹</button><button class="round" data-do="step" data-to="1" aria-label="Next week">›</button></div>
  <div class="days">${days.map((d, i) => `<button class="${i === sel ? 'on' : ''}" data-do="pick" data-id="${iso(d)}"><sup>${lists[i].length}</sup>${short(d).slice(0, 2).toUpperCase()}<b>${d.getDate()}</b></button>`).join('')}</div>
  <div class="panel"><div class="row"><h2 class="month">Audience <em>flow</em></h2><b class="total">${sum}<small>steps</small></b></div><small>━ due date rhythm &nbsp; ■ little tasks</small>
  <svg class="chart" viewBox="0 0 350 135">${lists.map((l, i) => `<rect x="${x(i) - 9}" y="${l.length ? y(l.length) : 104}" width="18" height="${l.length ? 110 - y(l.length) : 6}" rx="6" fill="${i === sel ? '#111' : '#fff9'}"/><text x="${x(i)}" y="128">${short(days[i])[0]}</text>`).join('')}
  <polyline points="${lists.map((l, i) => `${x(i)},${y(l.length)}`).join(' ')}"/>${lists.map((l, i) => `<circle cx="${x(i)}" cy="${y(l.length)}" r="4"/>`).join('')}</svg><b class="due">${sum} due this week</b></div>
  <div class="panel cream"><small>${days[sel].toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }).toUpperCase()}</small><div class="row"><h2 class="month">What’s on the day?</h2><button class="yellow" data-do="board">Board →</button></div>
  ${list.map(t => `<button class="item" data-do="edit" data-id="${t.id}">${esc(t.title)}<span>→</span></button>`).join('') || '<p>Nothing due</p>'}</div>`
}
function render() {
  document.body.classList.toggle('pink', state.view === 'week')
  const b = state.board, owner = b.role === 'owner'
  if (state.view === 'week') return void ($('#view').innerHTML = `<div class="narrow">${week()}</div>`)
  const [head, ...tail] = b.name.split(' '), end = tail.pop()
  $('#view').innerHTML = `<div class="hero"><h1>${esc([head, ...tail].join(' '))} ${end ? `<em>${esc(end)}</em>` : ''}</h1><button class="bare faces" data-do="people">${b.members.map(who).join('')}<span>${b.members.length} people ↗</span></button></div>
  <div class="row filters"><input id="q" placeholder="Find a little something…" value="${esc(state.q)}"><select data-filter="priority">${opt('', 'Any priority', state.priority)}${['low', 'medium', 'high'].map(p => opt(p, p, state.priority)).join('')}</select>
  <select data-filter="assignee">${opt('', 'Everyone', state.assignee)}${b.members.map(m => opt(m.id, m.name, state.assignee)).join('')}</select><button data-do="new">+&nbsp; New task</button></div><div class="board">${columns()}</div>
  ${owner ? '<div class="row manage"><button class="bare" data-do="renameBoard">Rename board</button><button class="bare" data-do="removeBoard">Delete board</button></div>' : ''}`
}
const show = html => { $('#modal').innerHTML = html + '<button class="ghost" data-do="close">Close</button>'; if (!$('#modal').open) $('#modal').showModal() }
async function edit(id) {
  const t = id ? await api('/tasks/' + id) : { priority: 'medium', comments: [] }, b = state.board
  show(`<form data-form="task" data-id="${id || ''}">${field('Title', 'title', 'text', t.title, 'required maxlength="120"')}<label>Description<textarea name="description">${esc(t.description)}</textarea></label>
  <label>Priority<select name="priority">${['low', 'medium', 'high'].map(p => opt(p, p, t.priority)).join('')}</select></label>${field('Date', 'due_date', 'date', t.due_date)}${field('Time', 'due_time', 'time', t.due_time)}
  <label>Assignee<select name="assignee_id">${opt('', 'Nobody', t.assignee_id)}${b.members.map(m => opt(m.id, m.name, t.assignee_id)).join('')}</select></label><button>Save</button>
  ${id ? `<button type="button" data-do="removeTask" data-id="${id}">Delete</button>` : ''}</form>` + (id ? `<h2>Comments</h2>${t.comments.map(c => `<p><b>${esc(c.name)}</b> <small>${new Date(c.created_at).toLocaleString('en-US')}</small><br>${esc(c.content)} ${c.user_id === JSON.parse(localStorage.user).id ? `<button data-do="removeComment" data-id="${c.id}" data-task="${id}">Delete</button>` : ''}</p>`).join('') || '<p>No comments yet</p>'}
  <form class="row" data-form="comment" data-id="${id}"><input name="content" placeholder="Write a comment" required><button>Post</button></form>` : ''))
}
function people() {
  const b = state.board; if (!b) return toast('Open a board first')
  show(`<h2>People</h2>${b.members.map(m => `<p><i>${initials(m.name)}</i> ${esc(m.name)} (${m.role}) ${b.role === 'owner' && m.role !== 'owner' ? `<button data-do="removeMember" data-id="${m.id}">Remove</button>` : ''}</p>`).join('')}
  ${b.role === 'owner' ? `<form class="row" data-form="member"><input name="email" type="email" placeholder="Email of a registered user" required><button>Add</button></form>` : ''}`)
}
const move = async (id, columnId, position) => { await api(`/tasks/${id}/move`, 'PATCH', { columnId, position }); await open() }

const actions = {
  login: () => auth(false), signup: () => auth(true), logout: () => { localStorage.clear(); location.reload() },
  home, open: d => { state.view = 'board'; return open(+d.id) }, close: () => $('#modal').close(),
  board: () => { state.view = 'board'; return open() }, week: () => { state.view = 'week'; return open() },
  step: d => { state.week += +d.to; state.pick = null; render() }, pick: d => { state.pick = d.id; render() }, edit: d => edit(d.id), new: () => state.board && state.view !== 'home' ? edit() : toast('Open a board first'), people,
  shift: async d => { await api('/columns/' + d.id, 'PUT', { position: +d.to }); await open() },
  renameColumn: async d => { const name = prompt('New column name'); if (name) { await api('/columns/' + d.id, 'PUT', { name }); await open() } },
  removeColumn: async d => { if (confirm('Delete this column?')) { await api('/columns/' + d.id, 'DELETE'); await open() } },
  renameBoard: async () => { const name = prompt('New board name', state.board.name); if (name) { await api('/boards/' + state.board.id, 'PUT', { name }); await open() } },
  removeBoard: async () => { if (confirm('Delete this board and all its tasks?')) { await api('/boards/' + state.board.id, 'DELETE'); state.board = null; await home() } },
  removeTask: async d => { if (confirm('Delete this task?')) { await api('/tasks/' + d.id, 'DELETE'); $('#modal').close(); await open() } },
  removeComment: async d => { await api('/comments/' + d.id, 'DELETE'); await edit(d.task) },
  removeMember: async d => { if (confirm('Remove this person?')) { await api(`/boards/${state.board.id}/members/${d.id}`, 'DELETE'); await open(); people() } }
}
const start = s => { localStorage.token = s.token; localStorage.user = JSON.stringify(s.user); document.body.classList.add('in'); return home().then(async () => { const [b] = await api('/boards'); if (b) { state.view = 'board'; await open(b.id) } }) }
const forms = {
  login: async v => start(await api('/auth/login', 'POST', v)), register: async v => start(await api('/auth/register', 'POST', v)),
  createBoard: async v => { await api('/boards', 'POST', v); await home() },
  quick: async (v, id) => { await api(`/columns/${id}/tasks`, 'POST', v); await open() },
  column: async v => { await api(`/boards/${state.board.id}/columns`, 'POST', v); await open() },
  task: async (v, id) => { await api(id ? '/tasks/' + id : `/columns/${state.board.columns[0].id}/tasks`, id ? 'PUT' : 'POST', v); $('#modal').close(); await open() },
  comment: async (v, id) => { await api(`/tasks/${id}/comments`, 'POST', v); await edit(id) },
  member: async v => { await api(`/boards/${state.board.id}/members`, 'POST', v); await open(); people() }
}
document.addEventListener('click', safe(async e => { const el = e.target.closest('[data-do]'); if (el) await actions[el.dataset.do](el.dataset) }))
document.addEventListener('submit', safe(async e => { e.preventDefault(); const f = e.target; await forms[f.dataset.form](Object.fromEntries(new FormData(f)), f.dataset.id) }))
document.addEventListener('change', safe(async e => {
  const { move: id, filter } = e.target.dataset
  if (id) await move(id, +e.target.value, state.board.tasks.filter(t => t.column_id == e.target.value).length)
  if (filter) { state[filter] = e.target.value; render() }
}))
document.addEventListener('input', e => { if (e.target.id === 'q') { state.q = e.target.value; $('.board').innerHTML = columns() } })

// Drag and drop: find the card above the pointer, then use its real position
let dragged
document.addEventListener('dragstart', e => { dragged = e.target.dataset.task; e.dataTransfer.setData('text', dragged) })
document.addEventListener('dragover', e => { const col = e.target.closest('[data-column]'); if (col) { e.preventDefault(); col.classList.add('over') } })
document.addEventListener('dragleave', e => e.target.closest('[data-column]')?.classList.remove('over'))
document.addEventListener('drop', safe(async e => {
  const col = e.target.closest('[data-column]'); if (!col || !dragged) return
  e.preventDefault()
  const above = [...col.querySelectorAll('[data-task]')].filter(c => c.dataset.task !== dragged && e.clientY > c.getBoundingClientRect().top + c.offsetHeight / 2)
  const rest = state.board.tasks.filter(t => t.column_id == col.dataset.column && t.id != dragged)
  const position = above.length ? rest.findIndex(t => t.id == above.at(-1).dataset.task) + 1 : 0
  await move(dragged, +col.dataset.column, position)
}))
safe(async () => { if (localStorage.token) { document.body.classList.add('in'); await home() } else auth(false) })()
