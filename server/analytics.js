import { Router } from 'express';
import { all, dateOnly, daysUntil, get, getSettings, today } from './db.js';
import { allow } from './auth.js';
import { STAGES } from './rules.js';
import { listComponents } from './inventory.js';
import { openMismatches } from './mismatches.js';
import { deadlines, findOrder, scope } from './orders.js';
import { photosOf, uploadBlock } from './verification.js';

const count = (sql, ...a) => get(`SELECT COUNT(*) AS n ${sql}`, ...a).n;
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

function months(n) {
  const out = [];
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - n + 1);
  for (let i = 0; i < n; i++) { out.push(dateOnly(d).slice(0, 7)); d.setMonth(d.getMonth() + 1); }
  return out;
}
const monthLabel = (m) => new Date(m + '-15T12:00:00').toLocaleDateString('en-IN', { month: 'short' });

export function monthly(n = 6) {
  const orders = all('SELECT substr(order_date,1,7) AS m, COUNT(*) AS n FROM orders GROUP BY m');
  const done = all("SELECT substr(delivered_at,1,7) AS m, COUNT(*) AS n FROM orders WHERE delivered_at IS NOT NULL GROUP BY m");
  const inv = all('SELECT substr(invoice_date,1,7) AS m, SUM(subtotal) AS invoiced, SUM(CASE WHEN status = \'Paid\' THEN subtotal ELSE 0 END) AS paid FROM invoices GROUP BY m');
  const pick = (rows, m, k) => rows.find((r) => r.m === m)?.[k] || 0;
  return months(n).map((m) => ({ month: m, label: monthLabel(m), orders: pick(orders, m, 'n'), delivered: pick(done, m, 'n'), invoiced: pick(inv, m, 'invoiced'), paid: pick(inv, m, 'paid') }));
}
const latestVerifications = (s, limit) => all(
  `SELECT v.id, v.order_id, v.attempt, v.status, v.reason, v.comment, v.decided_at, v.submitted_at, v.due_at, v.model, o.product_name, c.company AS customer_company, c.name AS customer_name
   FROM verifications v JOIN orders o ON o.id = v.order_id JOIN users c ON c.id = o.customer_id
   WHERE v.status != 'withdrawn' AND ${s.sql} AND v.attempt = (SELECT MAX(attempt) FROM verifications x WHERE x.order_id = o.id) ORDER BY COALESCE(v.decided_at, v.submitted_at) DESC LIMIT ?`, ...s.args, limit)
  .map((v) => ({ ...v, photo: photosOf(v.id)[0] || null, days_left: v.status === 'pending' ? daysUntil(v.due_at) : null }));

function orderCounts(s) {
  const base = `FROM orders o WHERE ${s.sql}`;
  return {
    total: count(base, ...s.args),
    pending: count(`${base} AND o.stage <= 3`, ...s.args),
    production: count(`${base} AND o.stage IN (4,5)`, ...s.args),
    completed: count(`${base} AND o.stage = 9`, ...s.args),
    delayed: count(`${base} AND o.stage < 8 AND o.due_date < ?`, ...s.args, today()),
    awaiting: count(`${base} AND o.verification_status = 'pending'`, ...s.args),
    approved: count(`${base} AND o.verification_status = 'approved'`, ...s.args),
    rejected: count(`${base} AND o.verification_status = 'rejected'`, ...s.args),
    modification: count(`${base} AND o.verification_status = 'modification'`, ...s.args),
    specs: count(`${base} AND o.spec_status = 'pending'`, ...s.args),
    unsent: count(`${base} AND o.stage <= 6 AND o.spec_status = 'none'`, ...s.args),
    short: count(`${base} AND o.consumed = 0 AND EXISTS (SELECT 1 FROM order_components x WHERE x.order_id = o.id AND x.reserved < x.required)`, ...s.args),
  };
}

export const dashboard = Router();
dashboard.get('/', (req, res) => {
  const u = req.user;
  const s = scope(u);
  const out = { counts: orderCounts(s) };

  if (u.role === 'admin') {
    // An overview: the numbers, urgent orders and recent changes. Everything else has a page of its own.
    const parts = listComponents();
    out.people = { customers: count("FROM users WHERE role = 'customer' AND active = 1"), employees: count("FROM users WHERE role = 'employee' AND active = 1") };
    out.stock = { units: parts.reduce((n, c) => n + c.on_hand, 0), low: parts.filter((c) => c.status === 'Low stock').length, out: parts.filter((c) => c.status === 'Out of stock').length };
    out.critical = all("SELECT o.id, o.product_name, o.due_date, o.stage FROM orders o WHERE o.priority = 'Critical' AND o.stage < 8 ORDER BY o.due_date");
    out.activity = all('SELECT h.*, o.product_name FROM order_history h JOIN orders o ON o.id = h.order_id ORDER BY h.created_at DESC, h.id DESC LIMIT 5');
    return res.json(out);
  }

  if (u.role === 'customer') {
    out.verifications = latestVerifications(s, 6);
    out.orders = all(`SELECT o.id FROM orders o WHERE ${s.sql} AND o.stage < 9 ORDER BY o.due_date`, ...s.args).map((o) => {
      const { id, product_name, model, stage, due_date, spec_status, spec_due, verification_status, quantity, progress, approval_due } = findOrder(o.id, u);
      return { id, product_name, model, stage, due_date, spec_status, spec_due, verification_status, quantity, progress, approval_due };
    });
    out.awaitingFeedback = all(`SELECT o.id, o.product_name, o.delivered_at FROM orders o WHERE ${s.sql} AND o.stage = 9 AND NOT EXISTS (SELECT 1 FROM feedback f WHERE f.order_id = o.id) ORDER BY o.delivered_at DESC`, ...s.args);
    out.unpaid = get("SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS total FROM invoices WHERE customer_id = ? AND status = 'Unpaid'", u.id);
    return res.json(out);
  }

  // Employees also get an overview. Tasks come from /tasks; the lists behind these counts have pages of their own.
  out.counts.mismatches = openMismatches(u).length;
  out.counts.ready = all(`SELECT o.* FROM orders o WHERE o.stage IN (5,6) AND ${s.sql}`, ...s.args).filter((o) => !uploadBlock(o)).length;
  out.deadlines = deadlines(u).filter((d) => d.days <= 14).slice(0, 8);
  res.json(out);
});

export const analytics = Router();
analytics.get('/', allow('admin'), (req, res) => {
  const n = Math.min(Math.max(Number(req.query.months) || 6, 3), 12);
  const from = months(n)[0] + '-01';
  const total = count('FROM orders WHERE order_date >= ?', from);
  const delivered = count('FROM orders WHERE stage = 9 AND order_date >= ?', from);
  const lateDelivered = count('FROM orders WHERE stage = 9 AND order_date >= ? AND substr(delivered_at,1,10) > due_date', from);
  const lateOpen = count('FROM orders WHERE stage < 8 AND order_date >= ? AND due_date < ?', from, today());
  const decided = all("SELECT status, submitted_at, decided_at, attempt, reason FROM verifications WHERE status IN ('approved','rejected','modification') AND decided_at >= ?", from);
  const hours = decided.map((v) => (new Date(v.decided_at) - new Date(v.submitted_at)) / 36e5);
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const firstPass = decided.filter((v) => v.attempt === 1);
  // Production efficiency: finished on or before the planned completion date, from the recorded history.
  const built = all("SELECT o.production_start, o.production_due, (SELECT MIN(created_at) FROM order_history h WHERE h.order_id = o.id AND h.text = 'Quality Inspection') AS finished FROM orders o WHERE o.stage >= 5 AND o.order_date >= ?", from).filter((b) => b.finished && b.production_due);
  const reasons = Object.entries(decided.filter((v) => v.status === 'rejected').reduce((m, v) => ((m[v.reason] = (m[v.reason] || 0) + 1), m), {})).map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n);
  const turnaround = months(n).map((m) => {
    const h = decided.filter((v) => dateOnly(v.decided_at).slice(0, 7) === m).map((v) => (new Date(v.decided_at) - new Date(v.submitted_at)) / 36e5);
    return { label: monthLabel(m), hours: h.length ? Math.round(avg(h) * 10) / 10 : null };
  });
  const rows = months(n).map((m) => {
    const placed = all('SELECT id FROM orders WHERE substr(order_date,1,7) = ?', m).length;
    const v = decided.filter((x) => dateOnly(x.decided_at).slice(0, 7) === m);
    return { label: monthLabel(m), placed, approved: v.filter((x) => x.status === 'approved').length, rejected: v.filter((x) => x.status === 'rejected').length, modification: v.filter((x) => x.status === 'modification').length };
  });
  res.json({
    monthly: monthly(n), verificationByMonth: rows, turnaround, reasons,
    totals: { orders: total, delivered, invoiced: get('SELECT COALESCE(SUM(subtotal),0) AS n FROM invoices WHERE invoice_date >= ?', from).n },
    rates: {
      completion: pct(delivered, total), delayed: pct(lateDelivered + lateOpen, total), lateDelivered, lateOpen,
      approval: pct(decided.filter((v) => v.status === 'approved').length, decided.length), rejection: pct(decided.filter((v) => v.status === 'rejected').length, decided.length),
      modification: pct(decided.filter((v) => v.status === 'modification').length, decided.length), decided: decided.length,
      firstPass: pct(firstPass.filter((v) => v.status === 'approved').length, firstPass.length),
      turnaroundHours: hours.length ? Math.round(avg(hours) * 10) / 10 : null,
      efficiency: pct(built.filter((b) => dateOnly(b.finished) <= b.production_due).length, built.length),
      productionDays: built.length ? Math.round(avg(built.map((b) => Math.max(1, (new Date(b.finished) - new Date(b.production_start + 'T09:00:00')) / 864e5))) * 10) / 10 : null, built: built.length,
    },
    products: all('SELECT product_name AS name, COUNT(*) AS orders, SUM(quantity) AS units FROM orders WHERE order_date >= ? GROUP BY product_name ORDER BY units DESC LIMIT 8', from),
    consumption: all("SELECT c.id, c.name, SUM(m.quantity) AS used, ROUND(SUM(m.quantity * c.unit_cost)) AS value FROM stock_moves m JOIN components c ON c.id = m.component_id WHERE m.type = 'out' AND m.created_at >= ? GROUP BY c.id ORDER BY value DESC LIMIT 8", from),
    company: getSettings().company.name,
  });
});

export const search = Router();
search.get('/', (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ orders: [], components: [], customers: [], invoices: [] });
  const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
  const s = scope(req.user);
  const m = (...cols) => '(' + cols.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ') + ')';
  const orders = all(`SELECT o.id, o.product_name, o.brand, o.model, o.stage, c.company AS customer_company, c.name AS customer_name FROM orders o JOIN users c ON c.id = o.customer_id
    WHERE ${s.sql} AND (${m('o.id', 'o.product_name', 'o.brand', 'o.model', 'c.name', 'c.company')} OR EXISTS (SELECT 1 FROM order_components oc JOIN components p ON p.id = oc.component_id WHERE oc.order_id = o.id AND p.name LIKE ? ESCAPE '\\')) ORDER BY o.id DESC LIMIT 6`,
    ...s.args, ...Array(7).fill(like)).map((o) => ({ ...o, stage_label: STAGES[o.stage - 1].label }));
  const staff = req.user.role !== 'customer';
  const admin = req.user.role === 'admin';
  res.json({
    orders,
    components: staff ? all(`SELECT id, name, brand, model, on_hand FROM components WHERE ${m('id', 'name', 'brand', 'model')} LIMIT 5`, like, like, like, like) : [],
    customers: admin ? all(`SELECT id, name, company, email FROM users WHERE role = 'customer' AND ${m('name', 'company', 'email')} LIMIT 4`, like, like, like) : [],
    invoices: req.user.role === 'employee' ? [] : all(`SELECT id, order_id, total FROM invoices WHERE ${m('id', 'order_id')} ${admin ? '' : 'AND customer_id = ?'} LIMIT 4`, like, like, ...(admin ? [] : [req.user.id])),
  });
});
