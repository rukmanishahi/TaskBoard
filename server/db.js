const fs = require('fs'), path = require('path'), Database = require('better-sqlite3')
const root = path.join(__dirname, '..')
const db = new Database(path.join(root, 'taskboard.db'))
db.pragma('foreign_keys = ON')
db.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'))
if (!db.prepare('SELECT 1 FROM users').get()) db.exec(fs.readFileSync(path.join(root, 'seed.sql'), 'utf8'))
module.exports = db
