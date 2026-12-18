const fs = require('fs'), path = require('path'), { Pool } = require('pg')
const { AsyncLocalStorage } = require('async_hooks')
const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const current = new AsyncLocalStorage()
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')

// Turns ? placeholders into $1, $2 and uses the transaction client when there is one
const all = async (q, ...a) => { let n = 0; return (await (current.getStore() || pool).query(q.replace(/\?/g, () => '$' + ++n), a)).rows }
const one = async (q, ...a) => (await all(q, ...a))[0]
const run = all
async function tx(fn) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await current.run(client, fn)
    await client.query('COMMIT')
    return result
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}
let ready
function setup() {
  ready ||= tx(async () => {
    const client = current.getStore()
    await client.query('SELECT pg_advisory_xact_lock(1)')
    await client.query(read('schema.sql'))
    if (!(await client.query('SELECT 1 FROM users LIMIT 1')).rowCount) await client.query(read('seed.sql'))
  }).catch(error => { ready = undefined; throw error })
  return ready
}
module.exports = { all, one, run, tx, setup }
