require('dotenv').config()
const express = require('express'), bcrypt = require('bcrypt'), jwt = require('jsonwebtoken'), path = require('path')
const db = require('./db')
const SECRET = process.env.JWT_SECRET
if (!SECRET) throw new Error('Set JWT_SECRET in the .env file')
const app = express()
app.use(express.json(), express.static(path.join(__dirname, '..', 'public')))

const all = (q, ...a) => db.prepare(q).all(...a)
const one = (q, ...a) => db.prepare(q).get(...a)
const run = (q, ...a) => db.prepare(q).run(...a)
const fail = (status, message) => { throw Object.assign(new Error(message), { status }) }
const text = (v, max = 120) => { const s = String(v ?? '').trim(); return s && s.length <= max ? s : fail(400, `Text must be 1 to ${max} characters`) }
const session = u => ({ token: jwt.sign({ id: u.id }, SECRET, { expiresIn: '7d' }), user: { id: u.id, name: u.name } })

app.post('/api/auth/register', (req, res) => {
  const name = text(req.body.name), email = text(req.body.email).toLowerCase(), pass = String(req.body.password || '')
  if (!/^\S+@\S+\.\S+$/.test(email) || pass.length < 8) fail(400, 'Use a valid email and at least 8 password characters')
  if (one('SELECT 1 FROM users WHERE email=?', email)) fail(400, 'Email already registered')
  const id = run('INSERT INTO users(name,email,password_hash) VALUES(?,?,?)', name, email, bcrypt.hashSync(pass, 10)).lastInsertRowid
  res.status(201).json(session({ id, name }))
})
app.post('/api/auth/login', (req, res) => {
  const u = one('SELECT * FROM users WHERE email=?', String(req.body.email || '').trim().toLowerCase())
  if (!u || !bcrypt.compareSync(String(req.body.password || ''), u.password_hash)) fail(401, 'Wrong email or password')
  res.json(session(u))
})
app.use('/api', (req, res, next) => {
  try { req.uid = jwt.verify((req.headers.authorization || '').split(' ')[1], SECRET).id; next() }
  catch { res.status(401).json({ error: 'Please log in' }) }
})

// Every board route goes through this membership check
function access(req, boardId, ownerOnly) {
  const m = one('SELECT role FROM board_members WHERE board_id=? AND user_id=?', boardId, req.uid)
  if (!m) fail(404, 'Not found')
  if (ownerOnly && m.role !== 'owner') fail(403, 'Only the board owner can do that')
  return m.role
}
const find = (table, id) => one(`SELECT * FROM ${table} WHERE id=?`, id) || fail(404, 'Not found')
const ids = (table, col, id) => all(`SELECT id FROM ${table} WHERE ${col}=? ORDER BY position`, id).map(r => r.id)
const renumber = (table, list) => list.forEach((id, i) => run(`UPDATE ${table} SET position=? WHERE id=?`, i, id))

app.get('/api/boards', (req, res) => res.json(all('SELECT b.*, (SELECT COUNT(*) FROM tasks WHERE board_id=b.id) AS taskCount FROM boards b JOIN board_members m ON m.board_id=b.id WHERE m.user_id=?', req.uid)))
app.post('/api/boards', (req, res) => {
  const name = text(req.body.name)
  const id = db.transaction(() => {
    const id = run('INSERT INTO boards(name,description,owner_id) VALUES(?,?,?)', name, String(req.body.description || ''), req.uid).lastInsertRowid
    run("INSERT INTO board_members(board_id,user_id,role) VALUES(?,?,'owner')", id, req.uid)
    ;['To do', 'In progress', 'Done'].forEach((n, i) => run('INSERT INTO columns(board_id,name,position) VALUES(?,?,?)', id, n, i))
    return id
  })()
  res.status(201).json({ id })
})
app.get('/api/boards/:id', (req, res) => {
  const role = access(req, req.params.id), id = req.params.id
  res.json({ ...find('boards', id), role,
    columns: all('SELECT * FROM columns WHERE board_id=? ORDER BY position', id),
    tasks: all('SELECT * FROM tasks WHERE board_id=? ORDER BY position', id),
    members: all('SELECT u.id,u.name,u.email,m.role FROM users u JOIN board_members m ON m.user_id=u.id WHERE m.board_id=?', id) })
})
app.put('/api/boards/:id', (req, res) => { access(req, req.params.id, true); run('UPDATE boards SET name=? WHERE id=?', text(req.body.name), req.params.id); res.json({}) })
app.delete('/api/boards/:id', (req, res) => { access(req, req.params.id, true); run('DELETE FROM boards WHERE id=?', req.params.id); res.json({}) })
app.post('/api/boards/:id/members', (req, res) => {
  access(req, req.params.id, true)
  const u = one('SELECT id FROM users WHERE email=?', text(req.body.email).toLowerCase()) || fail(404, 'No user has that email')
  run("INSERT OR IGNORE INTO board_members(board_id,user_id,role) VALUES(?,?,'member')", req.params.id, u.id)
  res.status(201).json({})
})
app.delete('/api/boards/:id/members/:userId', (req, res) => {
  access(req, req.params.id, true)
  db.transaction(() => {
    run('UPDATE tasks SET assignee_id=NULL WHERE board_id=? AND assignee_id=?', req.params.id, req.params.userId)
    run("DELETE FROM board_members WHERE board_id=? AND user_id=? AND role='member'", req.params.id, req.params.userId)
  })()
  res.json({})
})

app.post('/api/boards/:id/columns', (req, res) => {
  access(req, req.params.id)
  run('INSERT INTO columns(board_id,name,position) VALUES(?,?,?)', req.params.id, text(req.body.name), ids('columns', 'board_id', req.params.id).length)
  res.status(201).json({})
})
app.put('/api/columns/:id', (req, res) => {
  const c = find('columns', req.params.id); access(req, c.board_id)
  db.transaction(() => {
    if (req.body.name !== undefined) run('UPDATE columns SET name=? WHERE id=?', text(req.body.name), c.id)
    if (Number.isInteger(req.body.position)) {
      const list = ids('columns', 'board_id', c.board_id).filter(i => i !== c.id)
      list.splice(Math.max(0, req.body.position), 0, c.id); renumber('columns', list)
    }
  })()
  res.json({})
})
app.delete('/api/columns/:id', (req, res) => {
  const c = find('columns', req.params.id); access(req, c.board_id, true)
  if (ids('tasks', 'column_id', c.id).length) fail(400, 'Move or delete the tasks in this column first')
  run('DELETE FROM columns WHERE id=?', c.id); renumber('columns', ids('columns', 'board_id', c.board_id)); res.json({})
})

function fields(body, boardId) {
  const priority = ['low', 'medium', 'high'].includes(body.priority) ? body.priority : 'medium'
  const assignee = Number(body.assignee_id) || null
  if (assignee && !one('SELECT 1 FROM board_members WHERE board_id=? AND user_id=?', boardId, assignee)) fail(400, 'Assignee must be a board member')
  return [text(body.title), String(body.description || '').slice(0, 2000), priority, body.due_date || null, body.due_time || null, assignee]
}
app.post('/api/columns/:id/tasks', (req, res) => {
  const c = find('columns', req.params.id); access(req, c.board_id)
  run('INSERT INTO tasks(title,description,priority,due_date,due_time,assignee_id,board_id,column_id,created_by,position) VALUES(?,?,?,?,?,?,?,?,?,?)',
    ...fields(req.body, c.board_id), c.board_id, c.id, req.uid, ids('tasks', 'column_id', c.id).length)
  res.status(201).json({})
})
app.get('/api/boards/:id/tasks', (req, res) => {
  access(req, req.params.id)
  const { q = '', priority = '', assignee = '' } = req.query
  res.json(all("SELECT * FROM tasks WHERE board_id=? AND (title||' '||description) LIKE ? AND (?='' OR priority=?) AND (?='' OR assignee_id=?) ORDER BY position", req.params.id, `%${q}%`, priority, priority, assignee, assignee))
})
const task = req => { const t = find('tasks', req.params.id); access(req, t.board_id); return t }
app.get('/api/tasks/:id', (req, res) => res.json({ ...task(req), comments: all('SELECT c.*,u.name FROM comments c JOIN users u ON u.id=c.user_id WHERE task_id=? ORDER BY c.id', req.params.id) }))
app.put('/api/tasks/:id', (req, res) => {
  const t = task(req)
  run('UPDATE tasks SET title=?,description=?,priority=?,due_date=?,due_time=?,assignee_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?', ...fields({ ...t, ...req.body }, t.board_id), t.id)
  res.json({})
})
// Integer positions 0..n, renumbered inside one transaction
app.patch('/api/tasks/:id/move', (req, res) => {
  const t = task(req), c = find('columns', req.body.columnId)
  if (c.board_id !== t.board_id) fail(400, 'Column is on another board')
  db.transaction(() => {
    renumber('tasks', ids('tasks', 'column_id', t.column_id).filter(i => i !== t.id))
    const list = ids('tasks', 'column_id', c.id).filter(i => i !== t.id)
    list.splice(Math.max(0, Number(req.body.position) || 0), 0, t.id)
    run('UPDATE tasks SET column_id=? WHERE id=?', c.id, t.id); renumber('tasks', list)
  })()
  res.json({})
})
app.delete('/api/tasks/:id', (req, res) => { const t = task(req); run('DELETE FROM tasks WHERE id=?', t.id); renumber('tasks', ids('tasks', 'column_id', t.column_id)); res.json({}) })
app.post('/api/tasks/:id/comments', (req, res) => { const t = task(req); run('INSERT INTO comments(task_id,user_id,content) VALUES(?,?,?)', t.id, req.uid, text(req.body.content, 1000)); res.status(201).json({}) })
app.delete('/api/comments/:id', (req, res) => {
  const c = find('comments', req.params.id); access(req, find('tasks', c.task_id).board_id)
  if (c.user_id !== req.uid) fail(403, 'You can only delete your own comments')
  run('DELETE FROM comments WHERE id=?', c.id); res.json({})
})
app.use((err, req, res, next) => { if (!err.status) console.error(err); res.status(err.status || 500).json({ error: err.status ? err.message : 'Server error' }) })
app.listen(process.env.PORT || 3000, () => console.log(`http://localhost:${process.env.PORT || 3000}`))
