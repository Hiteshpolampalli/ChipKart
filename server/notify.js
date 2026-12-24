import { all, get, now, run } from './db.js';

// Live channel: one open response per browser tab, grouped by user.
const streams = new Map();

export function openStream(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('event: ready\ndata: {}\n\n');
  const id = req.user.id;
  if (!streams.has(id)) streams.set(id, new Set());
  streams.get(id).add(res);
  const beat = setInterval(() => res.write(': keep-alive\n\n'), 20000);
  req.on('close', () => {
    clearInterval(beat);
    streams.get(id)?.delete(res);
  });
}
function send(userId, event, data) {
  for (const res of streams.get(userId) || []) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/** Tell every signed-in browser that shared data changed so it can refetch what it is showing. */
export function broadcast(topic) {
  for (const id of streams.keys()) send(id, 'change', { topic });
}

/**
 * Notify one or more users. Respects each person's notification preferences.
 * `dedupe` makes automatic reminders idempotent.
 */
export function notify(userIds, { type, title, body = '', link = '', dedupe = null, at = now(), read = 0, silent = false }) {
  for (const id of new Set([].concat(userIds).filter(Boolean))) {
    const user = get('SELECT prefs, active FROM users WHERE id = ?', id);
    if (!user?.active) continue;
    const prefs = JSON.parse(user.prefs || '{}');
    if (prefs.notify && prefs.notify[type] === false) continue;
    const r = run(
      'INSERT INTO notifications (user_id, type, title, body, link, read, dedupe, created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (user_id, dedupe) DO NOTHING',
      id, type, title, body, link, read, dedupe, at);
    if (r.changes && !silent)
      send(id, 'notification', { id: Number(r.lastInsertRowid), type, title, body, link, read: 0, created_at: at });
  }
}
export const adminIds = () => all("SELECT id FROM users WHERE role = 'admin' AND active = 1").map((r) => r.id);
export const staffFor = (order) => [...adminIds(), order.employee_id];
