// Mismatch alerts. Each one is reported by a person: a customer correcting a specification or refusing a product,
// or an employee who finds the wrong component on the shelf. Nothing here compares values by itself.
import { Router } from 'express';
import { all, get, now, run } from './db.js';
import { allow } from './auth.js';
import { scope } from './orders.js';
import { STAGES } from './rules.js';

export function raiseMismatch(orderId, source, ref, { title, note = '', items = [] }, actor, at = now()) {
  run('INSERT INTO mismatches (order_id, source, ref, title, note, items, reported_name, reported_role, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    orderId, source, String(ref), title, note, JSON.stringify(items), actor.name, actor.role, at);
}
/** Closes open alerts of one kind on an order; `ref` narrows it to one component. */
export function settleMismatches(orderId, source, how, { ref = null, at = now() } = {}) {
  return run('UPDATE mismatches SET settled_at = ?, settled_how = ? WHERE order_id = ? AND source = ? AND settled_at IS NULL AND (? IS NULL OR ref = ?)', at, how, orderId, source, ref, ref).changes;
}

const SQL = `SELECT m.*, o.product_name, o.model, o.stage, o.priority, o.spec_status, o.verification_status, c.name AS customer_name, e.name AS employee_name
  FROM mismatches m JOIN orders o ON o.id = m.order_id JOIN users c ON c.id = o.customer_id LEFT JOIN users e ON e.id = o.employee_id`;
const present = (m) => ({ ...m, items: JSON.parse(m.items), stage_label: STAGES[m.stage - 1].label });

export function openMismatches(user, limit = 100) {
  const s = scope(user);
  return all(`${SQL} WHERE m.settled_at IS NULL AND ${s.sql} ORDER BY m.created_at DESC, m.id DESC LIMIT ?`, ...s.args, limit).map(present);
}
export const orderMismatches = (orderId) => all(`${SQL} WHERE m.order_id = ? AND m.settled_at IS NULL ORDER BY m.id DESC`, orderId).map(present);

export const router = Router();
router.use(allow('admin', 'employee'));
router.get('/', (req, res) => {
  const s = scope(req.user);
  res.json({
    open: openMismatches(req.user),
    settled: all(`${SQL} WHERE m.settled_at IS NOT NULL AND ${s.sql} ORDER BY m.settled_at DESC, m.id DESC LIMIT 60`, ...s.args).map(present),
    settledTotal: get(`SELECT COUNT(*) AS n FROM mismatches m JOIN orders o ON o.id = m.order_id WHERE m.settled_at IS NOT NULL AND ${s.sql}`, ...s.args).n,
  });
});
