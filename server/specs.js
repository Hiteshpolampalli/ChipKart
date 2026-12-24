// Specification confirmation: before anything is built, the customer checks every ordered value and either confirms it
// or says what is wrong. Only the customer who owns the order can confirm. Each round keeps the sheet as it was sent.
import { Router } from 'express';
import { addDays, addHistory, all, daysUntil, fail, get, getSettings, now, run, sayDate, tx } from './db.js';
import { allow, can } from './auth.js';
import { broadcast, notify, staffFor } from './notify.js';
import { findOrder, scope } from './orders.js';
import { raiseMismatch, settleMismatches } from './mismatches.js';
import { orderedSnapshot } from './verification.js';
import { STAGES } from './rules.js';
import { listText, str } from './validate.js';

export const specSheet = (o) => ({ ...orderedSnapshot(o), category: o.category, due_date: o.due_date, unit_price: o.unit_price });
/** The lines a customer checks, in the order they see them. */
export function sheetRows(s) {
  return [['Brand', s.brand], ['Model number', s.model], ['Colour', s.colour], ['Dimensions', s.dimensions], ...s.specs.map((r) => [r.label, r.value]),
    ['Quantity', String(s.quantity)], ['Requirements', s.requirements], ['Expected delivery', sayDate(s.due_date)]].filter((r) => r[1]);
}
const present = (r, user) => {
  const sheet = JSON.parse(r.sheet);
  if (user.role === 'employee') delete sheet.unit_price;
  return { ...r, sheet, rows: sheetRows(sheet), marks: JSON.parse(r.marks), wanted: JSON.parse(r.wanted), days_left: r.status === 'pending' ? daysUntil(r.due_at) : null };
};

/** The latest round. When the order was edited after the customer confirmed it, that answer no longer describes the order. */
const current = (r, specStatus, user) => present(r.status === 'confirmed' && specStatus !== 'confirmed' ? { ...r, status: 'withdrawn' } : r, user);
/** Latest round, for the order page. */
export function latestSpec(o, user) {
  const r = get('SELECT * FROM spec_reviews WHERE order_id = ? ORDER BY round DESC LIMIT 1', o.id);
  return r ? { ...current(r, o.spec_status, user), corrected: corrected(o, r) } : null;
}
/** Whether the order was edited after the customer asked for a correction, so the updated version can go out. */
const corrected = (o, r) => {
  const was = JSON.parse(r.sheet), is = specSheet(o);
  return r.status === 'changes' && (JSON.stringify(sheetRows(was)) !== JSON.stringify(sheetRows(is)) || was.product_name !== is.product_name || was.unit_price !== is.unit_price);
};

/** Called when the ordered values change: whatever the customer saw or confirmed no longer describes the order. */
export function reopenSpec(orderId) {
  run("UPDATE spec_reviews SET status = 'withdrawn', decided_at = ? WHERE order_id = ? AND status = 'pending'", now(), orderId);
  run("UPDATE orders SET spec_status = 'none', stage = CASE WHEN stage = 3 THEN 2 ELSE stage END WHERE id = ?", orderId);
}

export const router = Router();

/** Latest round per order, newest first. */
router.get('/', (req, res) => {
  const s = scope(req.user);
  res.json(all(
    `SELECT r.*, o.product_name, o.model, o.quantity, o.stage, o.priority, o.spec_status, c.name AS customer_name FROM spec_reviews r JOIN orders o ON o.id = r.order_id JOIN users c ON c.id = o.customer_id
     WHERE r.round = (SELECT MAX(round) FROM spec_reviews x WHERE x.order_id = o.id) AND ${s.sql} ORDER BY (r.status = 'pending') DESC, COALESCE(r.decided_at, r.sent_at) DESC`, ...s.args)
    .map((r) => ({ ...current(r, r.spec_status, req.user), sheet: undefined })));
});
router.get('/order/:id', (req, res) => {
  const o = findOrder(req.params.id, req.user);
  const { id, product_name, model, stage, spec_status, customer_name, product_id } = o;
  const unit_price = req.user.role === 'admin' ? o.unit_price : undefined;
  res.json({ order: { id, product_name, model, stage, spec_status, customer_name, product_id, unit_price, stage_label: STAGES[stage - 1].label }, reviews: all('SELECT * FROM spec_reviews WHERE order_id = ? ORDER BY round DESC', id).map((r, i) => (i ? present(r, req.user) : { ...current(r, spec_status, req.user), corrected: corrected(o, r) })) });
});

router.post('/order/:id', allow('admin', 'employee'), (req, res) => {
  if (!can(req.user, 'create') && !can(req.user, 'production')) fail(403, 'You need permission to create orders or update production. Ask an admin to enable it.');
  const o = findOrder(req.params.id, req.user);
  if (o.spec_status === 'pending') fail(409, 'The customer is already checking this specification.');
  if (o.spec_status === 'confirmed') fail(409, 'The customer already confirmed this specification.');
  if (o.stage > 6) fail(409, 'This order has already been approved for dispatch.');
  const message = str(req.body.message, 'Message', { max: 600, optional: true });
  const { approvalDays } = getSettings().workflow;
  const round = tx(() => {
    const n = get('SELECT COALESCE(MAX(round), 0) + 1 AS n FROM spec_reviews WHERE order_id = ?', o.id).n;
    run('INSERT INTO spec_reviews (order_id, round, sheet, message, sent_name, sent_at, due_at) VALUES (?,?,?,?,?,?,?)', o.id, n, JSON.stringify(specSheet(o)), message, req.user.name, now(), addDays(now(), approvalDays));
    run("UPDATE orders SET spec_status = 'pending', stage = MAX(stage, 2), updated_at = ? WHERE id = ?", now(), o.id);
    if (o.stage === 1) addHistory(o.id, req.user, 'status', STAGES[1].label);
    addHistory(o.id, req.user, 'spec', n === 1 ? 'Specification sent to the customer' : 'Updated specification sent to the customer');
    return n;
  });
  notify(o.customer_id, { type: 'spec_request', title: round === 1 ? 'Please check your specification' : 'Your updated specification is ready', body: `${o.id}, ${o.product_name}. Confirm it or tell us what to change. We start building after you confirm.`, link: `/specifications/${o.id}` });
  broadcast('specs');
  res.status(201).json({ order_id: o.id, round });
});

router.post('/:id/decision', (req, res) => {
  const r = get('SELECT * FROM spec_reviews WHERE id = ?', Number(req.params.id)) || fail(404, 'Specification not found.');
  const o = findOrder(r.order_id, req.user);
  if (req.user.role !== 'customer' || o.customer_id !== req.user.id) fail(403, 'Only the customer who placed this order can confirm the specification.');
  if (r.status !== 'pending') fail(409, r.status === 'withdrawn' ? 'This specification was changed after it was sent. Wait for the updated one.' : 'You already answered this specification.');
  const decision = str(req.body.decision, 'Decision', { oneOf: ['confirmed', 'changes'] });
  const rows = sheetRows(JSON.parse(r.sheet));
  const marks = {}, wanted = {};
  for (const [label] of rows) {
    const m = req.body.marks?.[label];
    if (['match', 'differ'].includes(m)) marks[label] = m;
    if (m === 'differ') wanted[label] = str(req.body.wanted?.[label], label, { max: 300, optional: true });
  }
  const wrong = rows.filter(([label]) => marks[label] === 'differ');
  let comment = str(req.body.comment, 'Comment', { max: 1500, optional: true });
  if (decision === 'confirmed') {
    if (req.body.confirmed !== true) fail(400, 'Confirm that you checked the specification.');
    if (wrong.length) fail(400, 'You marked some lines as wrong. Request changes instead, or mark them as correct.');
  } else if (!wrong.some(([label]) => wanted[label])) {
    comment = str(comment, 'The changes you need', { min: 5 });
  }
  const at = now();
  const items = wrong.map(([label, value]) => ({ label, ordered: value, found: wanted[label] || 'Marked wrong, see the comment' }));
  tx(() => {
    if (!run("UPDATE spec_reviews SET status = ?, marks = ?, wanted = ?, comment = ?, decided_name = ?, decided_at = ? WHERE id = ? AND status = 'pending'", decision, JSON.stringify(marks), JSON.stringify(wanted), comment, req.user.name, at, r.id).changes)
      fail(409, 'You already answered this specification.');
    run('UPDATE orders SET spec_status = ?, stage = ?, updated_at = ? WHERE id = ?', decision, decision === 'confirmed' ? Math.max(o.stage, 3) : o.stage, at, o.id);
    if (decision === 'confirmed') {
      addHistory(o.id, req.user, 'spec', `Customer confirmed the specification${comment ? `: ${comment}` : ''}`, at);
      if (o.stage === 2) addHistory(o.id, null, 'status', STAGES[2].label, at);
      settleMismatches(o.id, 'specification', `${req.user.name} confirmed the updated specification`, { at });
    } else {
      addHistory(o.id, req.user, 'spec', `Customer asked to correct the specification${items.length ? `: ${items.map((i) => i.label).join(', ')}` : ''}`, at);
      settleMismatches(o.id, 'specification', 'Replaced by a newer request', { at });
      raiseMismatch(o.id, 'specification', r.id, { title: items.length ? `${listText(items.map((i) => i.label))} ${items.length > 1 ? 'do' : 'does'} not match what the customer needs` : 'The specification is not what the customer needs', note: comment, items }, req.user, at);
    }
  });
  notify(staffFor(o), decision === 'confirmed'
    ? { type: 'spec_confirmed', title: `${req.user.name} confirmed ${o.id}`, body: `The specification of ${o.product_name} is correct. Check the components next.`, link: `/orders/${o.id}` }
    : { type: 'mismatch', title: `Specification mismatch on ${o.id}`, body: items.length ? items.map((i) => `${i.label}: ${i.ordered} should be ${i.found}`).join('. ') : comment, link: `/orders/${o.id}` });
  broadcast('specs');
  res.json({ ok: true, status: decision });
});

router.post('/:id/remind', allow('admin', 'employee'), (req, res) => {
  const r = get("SELECT * FROM spec_reviews WHERE id = ? AND status = 'pending'", Number(req.params.id)) || fail(409, 'The customer already answered.');
  const o = findOrder(r.order_id, req.user);
  const last = get("SELECT created_at FROM order_history WHERE order_id = ? AND text = 'Reminder sent about the specification' ORDER BY id DESC LIMIT 1", o.id);
  if (last && Date.now() - new Date(last.created_at) < 36e5) fail(429, 'A reminder went out less than an hour ago.');
  addHistory(o.id, req.user, 'internal', 'Reminder sent about the specification');
  notify(o.customer_id, { type: 'spec_request', title: `Reminder: check the specification of ${o.id}`, body: `We start building your ${o.product_name} after you confirm.`, link: `/specifications/${o.id}` });
  broadcast('specs');
  res.json({ ok: true });
});
