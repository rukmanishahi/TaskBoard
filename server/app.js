require('dotenv').config()
const express = require('express'), bcrypt = require('bcrypt'), jwt = require('jsonwebtoken'), path = require('path')
const { all, one, run, tx, setup } = require('./db')
const SECRET = process.env.JWT_SECRET
const app = express()
app.use(express.json(), express.static(path.join(__dirname, '..', 'public')))
app.use('/api', async (req, res, next) => {
  if (!SECRET || !process.env.DATABASE_URL) return res.status(500).json({ error: 'Add DATABASE_URL and JWT_SECRET in Vercel, then redeploy' })
  await setup(); next()
})

const fail = (status, message) => { throw Object.assign(new Error(message), { status }) }
const text = (v, max = 120) => { const s = String(v ?? '').trim(); return s && s.length <= max ? s : fail(400, `Text must be 1 to ${max} characters`) }
const session = u => ({ token: jwt.sign({ id: u.id }, SECRET, { expiresIn: '7d' }), user: { id: u.id, name: u.name } })

app.post('/api/auth/register', async (req, res) => {
  const name = text(req.body.name), email = text(req.body.email).toLowerCase(), pass = String(req.body.password || '')
  if (!/^\S+@\S+\.\S+$/.test(email) || pass.length < 8) fail(400, 'Use a valid email and at least 8 password characters')
  if (await one('SELECT 1 FROM users WHERE email=?', email)) fail(400, 'Email already registered')
  const { id } = await one('INSERT INTO users(name,email,password_hash) VALUES(?,?,?) RETURNING id', name, email, bcrypt.hashSync(pass, 10))
  res.status(201).json(session({ id, name }))
})
app.post('/api/auth/login', async (req, res) => {
  const u = await one('SELECT * FROM users WHERE email=?', String(req.body.email || '').trim().toLowerCase())
  if (!u || !bcrypt.compareSync(String(req.body.password || ''), u.password_hash)) fail(401, 'Wrong email or password')
  res.json(session(u))
})
app.use('/api', (req, res, next) => {
  try { req.uid = jwt.verify((req.headers.authorization || '').split(' ')[1], SECRET).id; next() }
  catch { res.status(401).json({ error: 'Please log in' }) }
})

// Every board route goes through this membership check
async function access(req, boardId, ownerOnly) {
  const m = await one('SELECT role FROM board_members WHERE board_id=? AND user_id=?', boardId, req.uid)
  if (!m) fail(404, 'Not found')
  if (ownerOnly && m.role !== 'owner') fail(403, 'Only the board owner can do that')
  return m.role
}
const find = async (table, id) => await one(`SELECT * FROM ${table} WHERE id=?`, id) || fail(404, 'Not found')
const ids = async (table, col, id) => (await all(`SELECT id FROM ${table} WHERE ${col}=? ORDER BY position`, id)).map(r => r.id)
const renumber = async (table, list) => { for (const [i, id] of list.entries()) await run(`UPDATE ${table} SET position=? WHERE id=?`, i, id) }

app.get('/api/boards', async (req, res) => res.json(await all('SELECT b.*, (SELECT COUNT(*)::int FROM tasks WHERE board_id=b.id) AS "taskCount" FROM boards b JOIN board_members m ON m.board_id=b.id WHERE m.user_id=?', req.uid)))
app.post('/api/boards', async (req, res) => {
  const name = text(req.body.name)
  const id = await tx(async () => {
    const { id } = await one('INSERT INTO boards(name,description,owner_id) VALUES(?,?,?) RETURNING id', name, String(req.body.description || ''), req.uid)
    await run("INSERT INTO board_members(board_id,user_id,role) VALUES(?,?,'owner')", id, req.uid)
    for (const [i, n] of ['To do', 'In progress', 'Done'].entries()) await run('INSERT INTO columns(board_id,name,position) VALUES(?,?,?)', id, n, i)
    return id
  })
  res.status(201).json({ id })
})
app.get('/api/boards/:id', async (req, res) => {
  const role = await access(req, req.params.id), id = req.params.id
  res.json({ ...(await find('boards', id)), role,
    columns: await all('SELECT * FROM columns WHERE board_id=? ORDER BY position', id),
    tasks: await all('SELECT * FROM tasks WHERE board_id=? ORDER BY position', id),
    members: await all('SELECT u.id,u.name,u.email,m.role FROM users u JOIN board_members m ON m.user_id=u.id WHERE m.board_id=?', id) })
})
app.put('/api/boards/:id', async (req, res) => { await access(req, req.params.id, true); await run('UPDATE boards SET name=? WHERE id=?', text(req.body.name), req.params.id); res.json({}) })
app.delete('/api/boards/:id', async (req, res) => { await access(req, req.params.id, true); await run('DELETE FROM boards WHERE id=?', req.params.id); res.json({}) })
app.post('/api/boards/:id/members', async (req, res) => {
  await access(req, req.params.id, true)
  const u = await one('SELECT id FROM users WHERE email=?', text(req.body.email).toLowerCase()) || fail(404, 'No user has that email')
  await run("INSERT INTO board_members(board_id,user_id,role) VALUES(?,?,'member') ON CONFLICT DO NOTHING", req.params.id, u.id)
  res.status(201).json({})
})
app.delete('/api/boards/:id/members/:userId', async (req, res) => {
  await access(req, req.params.id, true)
  await tx(async () => {
    await run('UPDATE tasks SET assignee_id=NULL WHERE board_id=? AND assignee_id=?', req.params.id, req.params.userId)
    await run("DELETE FROM board_members WHERE board_id=? AND user_id=? AND role='member'", req.params.id, req.params.userId)
  })
  res.json({})
})

app.post('/api/boards/:id/columns', async (req, res) => {
  await access(req, req.params.id)
  await run('INSERT INTO columns(board_id,name,position) VALUES(?,?,?)', req.params.id, text(req.body.name), (await ids('columns', 'board_id', req.params.id)).length)
  res.status(201).json({})
})
app.put('/api/columns/:id', async (req, res) => {
  const c = await find('columns', req.params.id); await access(req, c.board_id)
  await tx(async () => {
    if (req.body.name !== undefined) await run('UPDATE columns SET name=? WHERE id=?', text(req.body.name), c.id)
    if (Number.isInteger(req.body.position)) {
      const list = (await ids('columns', 'board_id', c.board_id)).filter(i => i !== c.id)
      list.splice(Math.max(0, req.body.position), 0, c.id); await renumber('columns', list)
    }
  })
  res.json({})
})
app.delete('/api/columns/:id', async (req, res) => {
  const c = await find('columns', req.params.id); await access(req, c.board_id, true)
  if ((await ids('tasks', 'column_id', c.id)).length) fail(400, 'Move or delete the tasks in this column first')
  await run('DELETE FROM columns WHERE id=?', c.id); await renumber('columns', await ids('columns', 'board_id', c.board_id)); res.json({})
})

async function fields(body, boardId) {
  const priority = ['low', 'medium', 'high'].includes(body.priority) ? body.priority : 'medium'
  const assignee = Number(body.assignee_id) || null
  if (assignee && !await one('SELECT 1 FROM board_members WHERE board_id=? AND user_id=?', boardId, assignee)) fail(400, 'Assignee must be a board member')
  return [text(body.title), String(body.description || '').slice(0, 2000), priority, body.due_date || null, body.due_time || null, assignee]
}
app.post('/api/columns/:id/tasks', async (req, res) => {
  const c = await find('columns', req.params.id); await access(req, c.board_id)
  await run('INSERT INTO tasks(title,description,priority,due_date,due_time,assignee_id,board_id,column_id,created_by,position) VALUES(?,?,?,?,?,?,?,?,?,?)',
    ...await fields(req.body, c.board_id), c.board_id, c.id, req.uid, (await ids('tasks', 'column_id', c.id)).length)
  res.status(201).json({})
})
app.get('/api/boards/:id/tasks', async (req, res) => {
  await access(req, req.params.id)
  const { q = '', priority = '', assignee = '' } = req.query
  res.json(await all("SELECT * FROM tasks WHERE board_id=? AND (title||' '||description) ILIKE ? AND (?::text='' OR priority=?) AND (?::text='' OR assignee_id::text=?) ORDER BY position", req.params.id, `%${q}%`, priority, priority, assignee, assignee))
})
const task = async req => { const t = await find('tasks', req.params.id); await access(req, t.board_id); return t }
app.get('/api/tasks/:id', async (req, res) => res.json({ ...await task(req), comments: await all('SELECT c.*,u.name FROM comments c JOIN users u ON u.id=c.user_id WHERE task_id=? ORDER BY c.id', req.params.id) }))
app.put('/api/tasks/:id', async (req, res) => {
  const t = await task(req)
  await run('UPDATE tasks SET title=?,description=?,priority=?,due_date=?,due_time=?,assignee_id=?,updated_at=now() WHERE id=?', ...await fields({ ...t, ...req.body }, t.board_id), t.id)
  res.json({})
})
// Integer positions 0..n, renumbered inside one transaction
app.patch('/api/tasks/:id/move', async (req, res) => {
  const t = await task(req), c = await find('columns', req.body.columnId)
  if (c.board_id !== t.board_id) fail(400, 'Column is on another board')
  await tx(async () => {
    await renumber('tasks', (await ids('tasks', 'column_id', t.column_id)).filter(i => i !== t.id))
    const list = (await ids('tasks', 'column_id', c.id)).filter(i => i !== t.id)
    list.splice(Math.max(0, Number(req.body.position) || 0), 0, t.id)
    await run('UPDATE tasks SET column_id=? WHERE id=?', c.id, t.id); await renumber('tasks', list)
  })
  res.json({})
})
app.delete('/api/tasks/:id', async (req, res) => { const t = await task(req); await run('DELETE FROM tasks WHERE id=?', t.id); await renumber('tasks', await ids('tasks', 'column_id', t.column_id)); res.json({}) })
app.post('/api/tasks/:id/comments', async (req, res) => { const t = await task(req); await run('INSERT INTO comments(task_id,user_id,content) VALUES(?,?,?)', t.id, req.uid, text(req.body.content, 1000)); res.status(201).json({}) })
app.delete('/api/comments/:id', async (req, res) => {
  const c = await find('comments', req.params.id); await access(req, (await find('tasks', c.task_id)).board_id)
  if (c.user_id !== req.uid) fail(403, 'You can only delete your own comments')
  await run('DELETE FROM comments WHERE id=?', c.id); res.json({})
})
app.use((err, req, res, next) => { if (!err.status) console.error(err); res.status(err.status || 500).json({ error: err.status ? err.message : `Server error: ${err.message}` }) })
if (require.main === module) app.listen(process.env.PORT || 3000, () => console.log(`http://localhost:${process.env.PORT || 3000}`))
module.exports = app
