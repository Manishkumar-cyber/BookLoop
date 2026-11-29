const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(process.env.DB_PATH || path.join(__dirname, 'bookloop.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS institutions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL DEFAULT 'school',   -- school | college | university | iti
  village TEXT,
  city TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  mobile TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  institution_id INTEGER REFERENCES institutions(id),
  class_name TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id INTEGER NOT NULL REFERENCES users(id),
  institution_id INTEGER NOT NULL REFERENCES institutions(id),
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'books',
  class_name TEXT NOT NULL,
  price INTEGER NOT NULL,
  condition TEXT NOT NULL DEFAULT 'Good',
  description TEXT,
  photo TEXT,
  video TEXT,
  status TEXT NOT NULL DEFAULT 'available',  -- available | sold
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL REFERENCES items(id),
  buyer_id INTEGER NOT NULL REFERENCES users(id),
  fee INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (item_id, buyer_id)
);

CREATE INDEX IF NOT EXISTS idx_items_inst ON items(institution_id, status);
CREATE INDEX IF NOT EXISTS idx_items_class ON items(class_name);
`);

// Starter list of institutions (users can also add their own from the app)
const seed = [
  ['MBM University', 'university', 'Jodhpur', 'Jodhpur'],
  ['Vidhya Bharti School', 'school', 'Jodhpur', 'Jodhpur'],
  ['Newton School', 'school', 'Jodhpur', 'Jodhpur'],
  ['MGF College', 'college', 'Jodhpur', 'Jodhpur'],
  ['Saraswati School', 'school', 'Jodhpur', 'Jodhpur'],
  ['ITI Jitwa Bhopji', 'iti', 'Jitwa Bhopji', 'Jodhpur'],
  ['Government School (Sarkari)', 'school', 'Jodhpur', 'Jodhpur'],
];
if (db.prepare('SELECT COUNT(*) c FROM institutions').get().c === 0) {
  const ins = db.prepare('INSERT INTO institutions (name,type,village,city) VALUES (?,?,?,?)');
  db.transaction(() => seed.forEach((r) => ins.run(...r)))();
}

module.exports = db;
