// Customer Product Verification.
// A person decides, never software: nothing in this file compares the ordered and actual values,
// and the only code path that can write "approved" requires the signed-in customer who owns the order.
import { Router } from 'express';
import { addDays, addHistory, all, daysUntil, fail, get, getSettings, now, run, tx } from './db.js';
import { allow, requirePermission } from './auth.js';
import { broadcast, notify, staffFor } from './notify.js';
import { findOrder, scope } from './orders.js';
import { orderComponents } from './inventory.js';
import { raiseMismatch, settleMismatches } from './mismatches.js';
import { photoLinks, processPhoto, receivePhotos, savePhoto } from './files.js';
import { REJECTION_CATEGORIES, STAGES } from './rules.js';
import { specRows, str } from './validate.js';

export function photosOf(verificationId) {
  return all('SELECT vp.file_id AS id, vp.caption, f.original_name AS name FROM verification_photos vp JOIN files f ON f.id = vp.file_id WHERE vp.verification_id = ? ORDER BY vp.sort', verificationId)
    .map((p) => ({ ...p, ...photoLinks(p.id) }));
}
function present(v) {
  return {
    ...v,
    specs: JSON.parse(v.specs), ordered: JSON.parse(v.ordered), marks: JSON.parse(v.marks),
    photos: photosOf(v.id),
    messages: all('SELECT id, author_name, author_role, text, created_at FROM verification_messages WHERE verification_id = ? ORDER BY id', v.id),
    days_left: v.status === 'pending' ? daysUntil(v.due_at) : null,
  };
}
/** Frozen copy of the order as it was when the product was submitted, so history always shows what was compared. */
export function orderedSnapshot(o) {
  return {
    product_name: o.product_name, brand: o.brand, model: o.model, colour: o.colour, dimensions: o.dimensions, quantity: o.quantity,
    specs: typeof o.specs === 'string' ? JSON.parse(o.specs) : o.specs, requirements: o.requirements,
    components: orderComponents(o).map((c) => ({ name: c.name, model: c.model, required: c.required })),
  };
}
/** The lines the customer marked as different, with what was ordered and what the product shows. */
export function markedLines(ordered, actual, marks) {
  const value = (x, label) => ({ 'Model number': x.model, Colour: x.colour, Dimensions: x.dimensions })[label] ?? x.specs.find((r) => r.label.toLowerCase() === label.toLowerCase())?.value;
  return Object.entries(marks).filter(([, m]) => m === 'differ').map(([label]) => ({ label, ordered: value(ordered, label) || 'Not specified', found: value(actual, label) || 'Not stated' }));
}
/** Why an order cannot receive a verification upload right now, or null. */
export function uploadBlock(o) {
  if (o.verification_status === 'pending') return 'Waiting for the customer to decide on the current upload.';
  if (o.verification_status === 'approved') return 'The customer already approved this product.';
  if (o.stage >= 4 && o.spec_status !== 'confirmed') return 'The specification changed. The customer has to confirm it before they can check the product.';
  if (o.stage < 5) return `Still at ${STAGES[o.stage - 1].label}. Finish production and inspection first.`;
  if (o.stage === 5 && o.qc_status !== 'passed') return 'Quality inspection has not been passed yet.';
  if (o.stage > 6) return 'This order has already moved past verification.';
  return null;
}

export const router = Router();

/** Latest attempt per order, plus every order waiting for an upload (staff). */
router.get('/', (req, res) => {
  const s = scope(req.user);
  const rows = all(
    `SELECT v.*, o.product_name, o.brand, o.quantity, o.priority, o.stage, o.due_date, o.verification_status, o.model AS ordered_model, c.name AS customer_name, c.company AS customer_company, e.name AS employee_name,
      (SELECT COUNT(*) FROM verifications x WHERE x.order_id = o.id) AS attempts
     FROM verifications v JOIN orders o ON o.id = v.order_id JOIN users c ON c.id = o.customer_id LEFT JOIN users e ON e.id = o.employee_id
     WHERE v.attempt = (SELECT MAX(attempt) FROM verifications x WHERE x.order_id = o.id) AND ${s.sql} ORDER BY COALESCE(v.decided_at, v.submitted_at) DESC`, ...s.args)
    .map((v) => ({ ...present(v), ordered: undefined }));
  res.json(rows);
});
router.get('/queue', allow('admin', 'employee'), (req, res) => {
  const s = scope(req.user);
  res.json(all(`SELECT o.*, c.name AS customer_name, c.company AS customer_company FROM orders o JOIN users c ON c.id = o.customer_id WHERE o.stage < 8 AND ${s.sql} ORDER BY o.stage DESC, o.due_date`, ...s.args)
    .map((o) => ({ id: o.id, product_name: o.product_name, customer: o.customer_name, stage: o.stage, stage_label: STAGES[o.stage - 1].label, verification_status: o.verification_status, qc_status: o.qc_status, blocked: uploadBlock(o) })));
});
router.get('/order/:id', (req, res) => {
  const o = findOrder(req.params.id, req.user);
  const attempts = all('SELECT * FROM verifications WHERE order_id = ? ORDER BY attempt DESC', o.id);
  const latest = attempts[0];
  if (req.user.role === 'customer' && latest?.status === 'pending' && !latest.opened_at) {
    run('UPDATE verifications SET opened_at = ? WHERE id = ?', now(), latest.id);
    addHistory(o.id, req.user, 'internal', 'Customer opened the verification request');
    latest.opened_at = now();
    broadcast('verification');
  }
  const { specs, ...rest } = o;
  if (req.user.role === 'customer') { delete rest.is_short; delete rest.qc_note; delete rest.employee_id; delete rest.created_by; delete rest.mismatches; }
  if (req.user.role === 'employee') { delete rest.unit_price; delete rest.invoice_id; }
  res.json({ order: { ...rest, stage_label: STAGES[o.stage - 1].label, ...orderedSnapshot(o) }, attempts: attempts.map(present), blocked: uploadBlock(o), rejectionCategories: REJECTION_CATEGORIES });
});

router.post('/order/:id', allow('admin', 'employee'), receivePhotos, async (req, res) => {
  requirePermission(req.user, 'upload');
  const o = findOrder(req.params.id, req.user);
  const blocked = uploadBlock(o);
  if (blocked) fail(409, blocked);
  if (!req.files?.length) fail(400, 'Add at least one photograph of the actual product.', { field: 'photos' });
  const v = {
    model: str(req.body.model, 'Actual model number', { max: 80 }),
    colour: str(req.body.colour, 'Actual colour', { max: 80, optional: true }),
    dimensions: str(req.body.dimensions, 'Actual dimensions', { max: 120, optional: true }),
    specs: JSON.stringify(specRows(req.body.specs)),
    description: str(req.body.description, 'Product description'),
    notes: str(req.body.notes, 'Additional notes', { optional: true }),
  };
  let captions = [];
  try { captions = JSON.parse(req.body.captions || '[]'); } catch { /* captions are optional */ }
  const photos = [];
  for (const f of req.files) photos.push(await processPhoto(f.buffer, f.originalname));
  const { approvalDays } = getSettings().workflow;
  const attempt = tx(() => {
    const fresh = findOrder(o.id, req.user);
    if (uploadBlock(fresh)) fail(409, uploadBlock(fresh));
    const n = get('SELECT COALESCE(MAX(attempt), 0) + 1 AS n FROM verifications WHERE order_id = ?', o.id).n;
    const r = run(
      'INSERT INTO verifications (order_id, attempt, model, colour, dimensions, specs, description, notes, ordered, submitted_by, submitted_name, submitted_at, due_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      o.id, n, v.model, v.colour, v.dimensions, v.specs, v.description, v.notes, JSON.stringify(orderedSnapshot(fresh)), req.user.id, req.user.name, now(), addDays(now(), approvalDays));
    photos.forEach((p, i) => run('INSERT INTO verification_photos (verification_id, file_id, caption, sort) VALUES (?,?,?,?)', r.lastInsertRowid, savePhoto(p, o.id), String(captions[i] || '').slice(0, 120), i));
    run("UPDATE orders SET verification_status = 'pending', stage = 6, updated_at = ? WHERE id = ?", now(), o.id);
    addHistory(o.id, req.user, 'verification', n === 1 ? 'Product sent to the customer for verification' : `Corrected product sent for verification (attempt ${n})`);
    return n;
  });
  notify(o.customer_id, {
    type: 'verify_request',
    title: 'Your product is ready for verification!',
    body: `${o.id}, ${o.product_name}. Please review the actual product before approval.`,
    link: `/verification/${o.id}`,
  });
  notify(staffFor(o).filter((x) => x !== req.user.id), { type: 'verify_request', title: `${o.id} sent for customer verification`, body: `${req.user.name} uploaded ${photos.length} photo${photos.length > 1 ? 's' : ''}${attempt > 1 ? ` (attempt ${attempt})` : ''}.`, link: `/verification/${o.id}` });
  broadcast('verification');
  res.status(201).json({ order_id: o.id, attempt });
});

router.post('/:id/decision', (req, res) => {
  const v = get('SELECT * FROM verifications WHERE id = ?', Number(req.params.id)) || fail(404, 'Verification request not found.');
  const o = findOrder(v.order_id, req.user);
  if (req.user.role !== 'customer' || o.customer_id !== req.user.id) fail(403, 'Only the customer who placed this order can approve or reject the product.');
  if (v.status !== 'pending') fail(409, 'A decision was already recorded for this upload.');
  const decision = str(req.body.decision, 'Decision', { oneOf: ['approved', 'rejected', 'modification'] });
  let reason = '', comment = '';
  if (decision === 'approved') {
    if (req.body.confirmed !== true) fail(400, 'Confirm that you compared the product with your order.');
    comment = str(req.body.comment, 'Comment', { optional: true });
  } else if (decision === 'rejected') {
    reason = str(req.body.reason, 'Rejection reason', { oneOf: REJECTION_CATEGORIES });
    comment = str(req.body.comment, 'What is wrong with the product', { min: 5 });
  } else {
    reason = 'Changes requested';
    comment = str(req.body.comment, 'The changes you need', { min: 5 });
  }
  const marks = {};
  for (const [k, m] of Object.entries(req.body.marks || {}).slice(0, 60)) if (['match', 'differ'].includes(m)) marks[k.slice(0, 80)] = m;
  const { autoAdvance } = getSettings().workflow;
  const at = now();
  tx(() => {
    const r = run("UPDATE verifications SET status = ?, reason = ?, comment = ?, marks = ?, decided_by = ?, decided_name = ?, decided_at = ? WHERE id = ? AND status = 'pending'",
      decision, reason, comment, JSON.stringify(marks), req.user.id, req.user.name, at, v.id);
    if (!r.changes) fail(409, 'A decision was already recorded for this upload.');
    run('UPDATE orders SET verification_status = ?, stage = ?, updated_at = ? WHERE id = ?', decision, decision === 'approved' && autoAdvance ? 7 : 6, at, o.id);
    addHistory(o.id, req.user, 'verification', {
      approved: `Customer approved the product${comment ? `: ${comment}` : ''}`,
      rejected: `Customer rejected the product. ${reason}: ${comment}`,
      modification: `Customer requested modifications: ${comment}`,
    }[decision], at);
    if (decision === 'approved' && autoAdvance) addHistory(o.id, null, 'status', 'Approved for Dispatch', at);
    settleMismatches(o.id, 'product', decision === 'approved' ? `${req.user.name} approved the corrected product` : 'Replaced by a newer decision', { at });
    if (decision !== 'approved') raiseMismatch(o.id, 'product', v.id, { title: decision === 'rejected' ? `Product rejected: ${reason.toLowerCase()}` : 'Customer asked for changes to the product', note: comment, items: markedLines(JSON.parse(v.ordered), { ...v, specs: JSON.parse(v.specs) }, marks) }, req.user, at);
  });
  const who = o.customer_name;
  notify(staffFor(o), {
    approved: { type: 'verify_approved', title: `${who} approved ${o.id}`, body: autoAdvance ? `${o.product_name} is cleared for dispatch.` : `${o.product_name} was approved. Move it to dispatch when ready.`, link: `/verification/${o.id}` },
    rejected: { type: 'verify_rejected', title: `${who} rejected ${o.id}`, body: `${reason}: ${comment}`, link: `/verification/${o.id}` },
    modification: { type: 'verify_modify', title: `${who} asked for changes to ${o.id}`, body: comment, link: `/verification/${o.id}` },
  }[decision]);
  broadcast('verification');
  res.json({ ok: true, status: decision });
});

router.post('/:id/messages', (req, res) => {
  const v = get('SELECT * FROM verifications WHERE id = ?', Number(req.params.id)) || fail(404, 'Verification request not found.');
  const o = findOrder(v.order_id, req.user);
  if (req.user.role === 'employee') requirePermission(req.user, 'upload');
  const text = str(req.body.text, 'Message');
  run('INSERT INTO verification_messages (verification_id, author_id, author_name, author_role, text, created_at) VALUES (?,?,?,?,?,?)', v.id, req.user.id, req.user.name, req.user.role, text, now());
  const to = req.user.role === 'customer' ? staffFor(o) : [o.customer_id];
  notify(to, { type: 'verify_message', title: `${req.user.name} replied on ${o.id}`, body: text, link: `/verification/${o.id}` });
  broadcast('verification');
  res.status(201).json({ ok: true });
});

router.post('/:id/remind', allow('admin', 'employee'), (req, res) => {
  requirePermission(req.user, 'upload');
  const v = get("SELECT * FROM verifications WHERE id = ? AND status = 'pending'", Number(req.params.id)) || fail(409, 'This request is no longer waiting for the customer.');
  const o = findOrder(v.order_id, req.user);
  const last = get("SELECT created_at FROM order_history WHERE order_id = ? AND text = 'Reminder sent to the customer' ORDER BY id DESC LIMIT 1", o.id);
  if (last && Date.now() - new Date(last.created_at) < 36e5) fail(429, 'A reminder went out less than an hour ago.');
  addHistory(o.id, req.user, 'internal', 'Reminder sent to the customer');
  notify(o.customer_id, { type: 'verify_message', title: `Reminder: ${o.id} is waiting for your decision`, body: `Please review the actual ${o.product_name} so we can dispatch it.`, link: `/verification/${o.id}` });
  broadcast('verification');
  res.json({ ok: true });
});
