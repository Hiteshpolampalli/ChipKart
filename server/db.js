import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Dates (order date, deadlines) are calendar days in the company's own timezone.
process.env.TZ = process.env.SOMS_TZ || 'Asia/Kolkata';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.SOMS_DATA_DIR || path.join(ROOT, 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new Database(path.join(DATA_DIR, 'soms.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('admin','employee','customer')),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  phone TEXT DEFAULT '', company TEXT DEFAULT '', address TEXT DEFAULT '', gstin TEXT DEFAULT '',
  title TEXT DEFAULT '', department TEXT DEFAULT '',
  permissions TEXT NOT NULL DEFAULT '{}', prefs TEXT NOT NULL DEFAULT '{}',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, last_login TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL, last_seen TEXT, agent TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS counters (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES users(id),
  contact_name TEXT NOT NULL, contact_email TEXT NOT NULL, contact_phone TEXT NOT NULL DEFAULT '',
  product_name TEXT NOT NULL, brand TEXT NOT NULL, model TEXT NOT NULL, category TEXT NOT NULL,
  colour TEXT DEFAULT '', dimensions TEXT DEFAULT '',
  specs TEXT NOT NULL DEFAULT '[]', requirements TEXT DEFAULT '',
  quantity INTEGER NOT NULL CHECK (quantity > 0), unit_price REAL NOT NULL DEFAULT 0,
  order_date TEXT NOT NULL, due_date TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'Medium',
  employee_id INTEGER REFERENCES users(id),
  stage INTEGER NOT NULL DEFAULT 1 CHECK (stage BETWEEN 1 AND 9),
  progress INTEGER NOT NULL DEFAULT 0,
  qc_status TEXT NOT NULL DEFAULT 'pending', qc_note TEXT DEFAULT '',
  production_start TEXT, production_due TEXT,
  verification_status TEXT NOT NULL DEFAULT 'none',
  dispatched_at TEXT, delivered_at TEXT, tracking TEXT DEFAULT '',
  consumed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_customer ON orders(customer_id);
CREATE INDEX IF NOT EXISTS orders_employee ON orders(employee_id);

CREATE TABLE IF NOT EXISTS order_history (
  id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  actor_name TEXT NOT NULL, actor_role TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY, order_id TEXT REFERENCES orders(id) ON DELETE CASCADE,
  employee_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, due_date TEXT,
  done INTEGER NOT NULL DEFAULT 0, done_at TEXT, created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS components (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, brand TEXT NOT NULL, model TEXT NOT NULL,
  on_hand INTEGER NOT NULL DEFAULT 0 CHECK (on_hand >= 0), reorder_level INTEGER NOT NULL DEFAULT 0,
  supplier TEXT DEFAULT '', location TEXT DEFAULT '', unit_cost REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS order_components (
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  component_id TEXT NOT NULL REFERENCES components(id),
  required INTEGER NOT NULL CHECK (required > 0), reserved INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (order_id, component_id)
);
CREATE TABLE IF NOT EXISTS stock_moves (
  id INTEGER PRIMARY KEY, component_id TEXT NOT NULL REFERENCES components(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('in','out')), quantity INTEGER NOT NULL, balance INTEGER NOT NULL,
  reason TEXT DEFAULT '', order_id TEXT, actor_name TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY, order_id TEXT REFERENCES orders(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, stored_as TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS verifications (
  id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  attempt INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  model TEXT NOT NULL, colour TEXT DEFAULT '', dimensions TEXT DEFAULT '',
  specs TEXT NOT NULL DEFAULT '[]', description TEXT NOT NULL, notes TEXT DEFAULT '',
  ordered TEXT NOT NULL DEFAULT '{}',
  submitted_by INTEGER REFERENCES users(id), submitted_name TEXT NOT NULL, submitted_at TEXT NOT NULL, due_at TEXT NOT NULL,
  opened_at TEXT,
  decided_by INTEGER REFERENCES users(id), decided_name TEXT, decided_at TEXT,
  reason TEXT DEFAULT '', comment TEXT DEFAULT '', marks TEXT NOT NULL DEFAULT '{}',
  UNIQUE (order_id, attempt)
);
CREATE TABLE IF NOT EXISTS verification_photos (
  verification_id INTEGER NOT NULL REFERENCES verifications(id) ON DELETE CASCADE,
  file_id TEXT NOT NULL REFERENCES files(id), caption TEXT DEFAULT '', sort INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (verification_id, file_id)
);
CREATE TABLE IF NOT EXISTS verification_messages (
  id INTEGER PRIMARY KEY, verification_id INTEGER NOT NULL REFERENCES verifications(id) ON DELETE CASCADE,
  author_id INTEGER REFERENCES users(id), author_name TEXT NOT NULL, author_role TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, customer_id INTEGER NOT NULL REFERENCES users(id),
  bill_to TEXT NOT NULL, product TEXT NOT NULL, quantity INTEGER NOT NULL, unit_price REAL NOT NULL,
  tax_rate REAL NOT NULL, subtotal REAL NOT NULL, tax REAL NOT NULL, total REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'Unpaid', invoice_date TEXT NOT NULL, due_date TEXT NOT NULL, paid_at TEXT, notes TEXT DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE, customer_id INTEGER NOT NULL REFERENCES users(id),
  overall INTEGER NOT NULL, quality INTEGER NOT NULL, delivery INTEGER NOT NULL, text TEXT NOT NULL, suggestions TEXT DEFAULT '',
  response TEXT DEFAULT '', responded_name TEXT, responded_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL, title TEXT NOT NULL, body TEXT DEFAULT '', link TEXT DEFAULT '',
  read INTEGER NOT NULL DEFAULT 0, dedupe TEXT, created_at TEXT NOT NULL,
  UNIQUE (user_id, dedupe)
);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id, read);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, brand TEXT NOT NULL, model TEXT NOT NULL, category TEXT NOT NULL,
  colour TEXT DEFAULT '', dimensions TEXT DEFAULT '', specs TEXT NOT NULL DEFAULT '[]', unit_price REAL NOT NULL DEFAULT 0,
  parts TEXT NOT NULL DEFAULT '[]', photo TEXT REFERENCES files(id), active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS spec_reviews (
  id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  round INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  sheet TEXT NOT NULL, message TEXT DEFAULT '', sent_name TEXT NOT NULL, sent_at TEXT NOT NULL, due_at TEXT NOT NULL,
  marks TEXT NOT NULL DEFAULT '{}', wanted TEXT NOT NULL DEFAULT '{}', comment TEXT DEFAULT '', decided_name TEXT, decided_at TEXT,
  UNIQUE (order_id, round)
);
CREATE TABLE IF NOT EXISTS mismatches (
  id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('specification','component','product')), ref TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL, note TEXT DEFAULT '', items TEXT NOT NULL DEFAULT '[]',
  reported_name TEXT NOT NULL, reported_role TEXT NOT NULL, created_at TEXT NOT NULL,
  settled_at TEXT, settled_how TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS mismatches_order ON mismatches(order_id, settled_at);
`);

/** Adds a column to a database made by an earlier version. True when it was missing. */
function addColumn(table, definition) {
  if (db.pragma(`table_info(${table})`).some((c) => c.name === definition.split(' ')[0])) return false;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
  return true;
}
db.transaction(() => {
  // none | pending | confirmed | changes. Orders already past this stage when the check was introduced count as confirmed.
  if (addColumn('orders', "spec_status TEXT NOT NULL DEFAULT 'none'")) db.exec("UPDATE orders SET spec_status = 'confirmed' WHERE stage >= 3");
  addColumn('orders', "placed_by TEXT NOT NULL DEFAULT 'staff'");
  addColumn('orders', 'created_by INTEGER');
  addColumn('orders', 'product_id INTEGER');
  // '' | ok | mismatch
  if (addColumn('order_components', "check_status TEXT NOT NULL DEFAULT ''"))
    db.exec("UPDATE order_components SET check_status = 'ok' WHERE order_id IN (SELECT id FROM orders WHERE consumed = 1)");
  addColumn('order_components', "check_name TEXT DEFAULT ''");
  addColumn('order_components', 'check_at TEXT');
  if (db.pragma('user_version', { simple: true }) < 2) {
    // Employees may create orders from this version on, unless an admin turns it off.
    db.exec("UPDATE users SET permissions = json_set(permissions, '$.create', json('true')) WHERE role = 'employee' AND json_extract(permissions, '$.create') IS NULL");
    db.pragma('user_version = 2');
  }
  if (db.pragma('user_version', { simple: true }) < 3) {
    // The site was called SOMS before. Order numbers move from SOMS-2026-0001 to CK-2026-0001 wherever they are stored; the digits stay.
    db.pragma('defer_foreign_keys = ON');
    for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' AND name NOT IN ('users','sessions','settings','counters')").all())
      for (const c of db.pragma(`table_info(${name})`).filter((x) => x.type === 'TEXT'))
        db.exec(`UPDATE ${name} SET ${c.name} = replace(${c.name}, 'SOMS-2', 'CK-2') WHERE instr(${c.name}, 'SOMS-2') > 0`);
    db.exec("UPDATE order_history SET actor_name = 'ChipKart' WHERE actor_name = 'SOMS' AND actor_role = 'system'");
    db.pragma('user_version = 3');
  }
})();

export const now = () => new Date().toISOString();
export const today = () => dateOnly(new Date());
/** "2026-12-21" as "21 Dec 2026", for messages people read. */
export const sayDate = (d) => new Date(`${String(d).slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export function dateOnly(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
export function addDays(d, n) {
  const x = new Date(typeof d === 'string' && d.length === 10 ? d + 'T12:00:00' : d);
  x.setDate(x.getDate() + n);
  return dateOnly(x);
}
export const daysUntil = (d) => Math.round((new Date(d.slice(0, 10) + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 864e5);

export const get = (sql, ...a) => db.prepare(sql).get(...a);
export const all = (sql, ...a) => db.prepare(sql).all(...a);
export const run = (sql, ...a) => db.prepare(sql).run(...a);
export const tx = (fn) => db.transaction(fn).immediate();

/** Atomic per-key sequence. Runs in the caller's write transaction, so two orders can never share a number. */
export function nextNumber(key) {
  return get(
    'INSERT INTO counters (key, value) VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET value = value + 1 RETURNING value',
    key,
  ).value;
}
export function nextOrderId(date = today()) {
  const year = date.slice(0, 4);
  return `CK-${year}-${String(nextNumber('order-' + year)).padStart(4, '0')}`;
}
export function nextInvoiceId(date = today()) {
  const year = date.slice(0, 4);
  return `INV-${year}-${String(nextNumber('invoice-' + year)).padStart(4, '0')}`;
}
export const nextComponentId = () => `CMP-${String(nextNumber('component')).padStart(4, '0')}`;

const DEFAULT_SETTINGS = {
  company: {
    name: 'Kadamba Circuits Pvt. Ltd.',
    tagline: 'Electronic assemblies, built to order',
    address: 'Plot 48, 2nd Phase, Peenya Industrial Area\nBengaluru, Karnataka 560058',
    email: 'orders@kadambacircuits.example',
    phone: '+91 80 5550 0148',
    gstin: '29AAAAA0000A1Z5',
    website: 'kadambacircuits.example',
    bank: 'Account name: Kadamba Circuits Pvt. Ltd.\nAccount no: 0000 0000 0000 (sample)\nIFSC: SAMP0000000',
  },
  workflow: { autoAdvance: true, approvalDays: 3, reminderDays: 3, taxRate: 18, invoiceTermDays: 15 },
};
export function getSettings() {
  const out = structuredClone(DEFAULT_SETTINGS);
  for (const row of all('SELECT key, value FROM settings')) out[row.key] = { ...out[row.key], ...JSON.parse(row.value) };
  return out;
}
export function saveSettings(key, value) {
  run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    JSON.stringify(value),
  );
}

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
export const fail = (status, message, extra) => {
  throw new HttpError(status, message, extra);
};

export function addHistory(orderId, actor, kind, text, at = now()) {
  run(
    'INSERT INTO order_history (order_id, actor_name, actor_role, kind, text, created_at) VALUES (?,?,?,?,?,?)',
    orderId, actor?.name || 'ChipKart', actor?.role || 'system', kind, text, at,
  );
}
