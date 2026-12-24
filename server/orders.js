import { Router } from 'express';
import { addDays, addHistory, all, daysUntil, fail, get, getSettings, nextOrderId, now, run, sayDate, today, tx } from './db.js';
import { allow, can, requirePermission } from './auth.js';
import { adminIds, broadcast, notify, staffFor } from './notify.js';
import { allocate, checkLevels, consume, flagShort, orderComponents, release, shortCount } from './inventory.js';
import { orderMismatches, raiseMismatch, settleMismatches } from './mismatches.js';
import { latestSpec, reopenSpec } from './specs.js';
import { CATEGORIES, PRIORITIES, STAGES, stageChangeError } from './rules.js';
import { date, email, int, money, specRows, str } from './validate.js';

const RANK = "CASE o.priority WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END";
const SHORT = '(o.consumed = 0 AND EXISTS (SELECT 1 FROM order_components x WHERE x.order_id = o.id AND x.reserved < x.required))';
const SELECT = `SELECT o.*, c.name AS customer_name, c.company AS customer_company, e.name AS employee_name, ${SHORT} AS is_short,
  (SELECT id FROM invoices i WHERE i.order_id = o.id LIMIT 1) AS invoice_id,
  (SELECT due_at FROM verifications v WHERE v.order_id = o.id AND v.status = 'pending' ORDER BY v.attempt DESC LIMIT 1) AS approval_due,
  (SELECT due_at FROM spec_reviews r WHERE r.order_id = o.id AND r.status = 'pending' ORDER BY r.round DESC LIMIT 1) AS spec_due,
  (SELECT COUNT(*) FROM mismatches m WHERE m.order_id = o.id AND m.settled_at IS NULL) AS mismatches
  FROM orders o JOIN users c ON c.id = o.customer_id LEFT JOIN users e ON e.id = o.employee_id`;

/** SQL restriction for what this person may see. Every order read goes through here. */
export function scope(user) {
  if (user.role === 'customer') return { sql: 'o.customer_id = ?', args: [user.id] };
  if (user.role === 'employee' && !can(user, 'allOrders')) return { sql: '(o.employee_id = ? OR o.created_by = ?)', args: [user.id, user.id] };
  return { sql: '1 = 1', args: [] };
}
export function present(o, user) {
  const out = {
    ...o,
    specs: JSON.parse(o.specs),
    is_short: !!o.is_short,
    delayed: o.stage < 8 && o.due_date < today(),
    days_left: daysUntil(o.due_date),
    stage_label: STAGES[o.stage - 1].label,
  };
  if (user?.role === 'customer') {
    delete out.is_short; delete out.consumed; delete out.qc_note; delete out.employee_id; delete out.created_by; delete out.mismatches;
  }
  if (user?.role === 'employee') { delete out.unit_price; delete out.invoice_id; }
  return out;
}
export function findOrder(id, user) {
  const s = scope(user);
  const o = get(`${SELECT} WHERE o.id = ? AND ${s.sql}`, id, ...s.args);
  return o || fail(404, 'Order not found, or you do not have access to it.');
}

export const router = Router();

router.get('/', (req, res) => {
  const s = scope(req.user);
  const w = [s.sql], a = [...s.args];
  const q = req.query;
  const many = (col, v) => {
    const vals = String(v).split(',').filter(Boolean);
    if (vals.length) w.push(`${col} IN (${vals.map(() => '?').join(',')})`), a.push(...vals);
  };
  if (q.q) {
    const like = `%${String(q.q).trim().replace(/[%_\\]/g, '\\$&')}%`;
    const cols = ['o.id', 'o.product_name', 'o.brand', 'o.model', 'c.name', 'c.company', 'o.contact_name'];
    w.push(`(${cols.map((x) => `${x} LIKE ? ESCAPE '\\'`).join(' OR ')} OR EXISTS (SELECT 1 FROM order_components oc JOIN components p ON p.id = oc.component_id WHERE oc.order_id = o.id AND p.name LIKE ? ESCAPE '\\'))`);
    a.push(...cols.map(() => like), like);
  }
  if (q.stage) many('o.stage', q.stage);
  if (q.priority) many('o.priority', q.priority);
  if (q.category) many('o.category', q.category);
  if (q.verification) many('o.verification_status', q.verification);
  if (q.spec) many('o.spec_status', q.spec);
  if (q.customer && req.user.role !== 'customer') many('o.customer_id', q.customer);
  if (q.employee && req.user.role === 'admin') q.employee === 'none' ? w.push('o.employee_id IS NULL') : many('o.employee_id', q.employee);
  if (q.from) w.push('o.order_date >= ?'), a.push(q.from);
  if (q.to) w.push('o.order_date <= ?'), a.push(q.to);
  const views = {
    pending: 'o.stage <= 3', production: 'o.stage IN (4,5)', completed: 'o.stage = 9', open: 'o.stage < 9',
    delayed: `o.stage < 8 AND o.due_date < '${today()}'`, short: SHORT, unsent: "o.stage <= 6 AND o.spec_status = 'none'", confirm: "o.spec_status IN ('pending','changes')", mismatch: 'EXISTS (SELECT 1 FROM mismatches m WHERE m.order_id = o.id AND m.settled_at IS NULL)', uninvoiced: 'NOT EXISTS (SELECT 1 FROM invoices i WHERE i.order_id = o.id)',
  };
  if (views[q.view]) w.push(`(${views[q.view]})`);
  const sorts = { id: 'o.id', order_date: 'o.order_date', due_date: 'o.due_date', priority: RANK, stage: 'o.stage', customer: 'c.name', product: 'o.product_name', quantity: 'o.quantity' };
  const dir = q.dir === 'asc' ? 'ASC' : 'DESC';
  const order = sorts[q.sort] ? `${sorts[q.sort]} ${dir}, o.id DESC` : 'o.order_date DESC, o.id DESC';
  const total = get(`SELECT COUNT(*) AS n FROM orders o JOIN users c ON c.id = o.customer_id WHERE ${w.join(' AND ')}`, ...a).n;
  const size = Math.min(Number(q.size) || 200, 500);
  const page = Math.max(Number(q.page) || 1, 1);
  const rows = all(`${SELECT} WHERE ${w.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`, ...a, size, (page - 1) * size);
  res.json({ total, page, size, rows: rows.map((o) => present(o, req.user)) });
});

/** Open orders that could be confused with this one, and exactly which ordered values differ. */
function similarOrders(o, user) {
  const s = scope(user);
  const fields = (x) => new Map([
    ['Model number', x.model], ['Colour', x.colour], ['Dimensions', x.dimensions],
    ...JSON.parse(x.specs).map((r) => [r.label, r.value]),
  ].filter(([, v]) => v));
  const mine = fields(o);
  return all(`${SELECT} WHERE o.id != ? AND o.stage < 9 AND (o.product_name = ? COLLATE NOCASE OR o.model = ? COLLATE NOCASE OR (o.brand = ? COLLATE NOCASE AND o.category = ?)) AND ${s.sql} ORDER BY (o.model = ?) DESC, (o.product_name = ?) DESC, o.id DESC LIMIT 4`,
    o.id, o.product_name, o.model, o.brand, o.category, ...s.args, o.model, o.product_name)
    .map((x) => {
      const theirs = fields(x);
      const differs = [...mine].filter(([k, v]) => theirs.has(k) && theirs.get(k).toLowerCase() !== v.toLowerCase())
        .map(([label, value]) => ({ label, here: value, there: theirs.get(label) }));
      return { id: x.id, product_name: x.product_name, model: x.model, customer: x.customer_name, stage_label: STAGES[x.stage - 1].label, differs };
    });
}

router.get('/:id', (req, res) => {
  const o = findOrder(req.params.id, req.user);
  const customer = req.user.role === 'customer';
  const out = present(o, req.user);
  out.components = orderComponents(o).map((c) => (customer ? { id: c.id, name: c.name, brand: c.brand, model: c.model, required: c.required } : c));
  out.history = all(`SELECT id, actor_name, actor_role, kind, text, created_at FROM order_history WHERE order_id = ? ${customer ? "AND kind != 'internal'" : ''} ORDER BY created_at DESC, id DESC`, o.id)
    .map((h) => (customer ? { ...h, text: h.text.replace(/^Customer /, 'You ').replace('to the customer', 'to you').replace('so the customer has to', 'so you have to') } : h));
  out.spec = latestSpec(o, req.user);
  if (!customer) {
    out.customer = get('SELECT id, name, email, phone, company, address, gstin FROM users WHERE id = ?', o.customer_id);
    out.tasks = all('SELECT t.*, u.name AS employee_name FROM tasks t JOIN users u ON u.id = t.employee_id WHERE t.order_id = ? ORDER BY t.done, t.due_date', o.id);
    out.similar = similarOrders(o, req.user);
    out.short = shortCount(o);
    out.alerts = orderMismatches(o.id);
  }
  res.json(out);
});

function readOrder(b) {
  const customer = get("SELECT * FROM users WHERE id = ? AND role = 'customer'", Number(b.customer_id)) || fail(400, 'Choose a customer.', { field: 'customer_id' });
  const v = {
    customer_id: customer.id,
    contact_name: str(b.contact_name || customer.name, 'Contact name', { max: 120 }),
    contact_email: email(b.contact_email || customer.email),
    contact_phone: str(b.contact_phone || customer.phone, 'Contact phone', { max: 40, optional: true }),
    product_name: str(b.product_name, 'Product name', { max: 140 }),
    brand: str(b.brand, 'Brand', { max: 80 }),
    model: str(b.model, 'Model number', { max: 80 }),
    category: str(b.category, 'Product category', { oneOf: CATEGORIES }),
    colour: str(b.colour, 'Colour', { max: 80, optional: true }),
    dimensions: str(b.dimensions, 'Dimensions', { max: 120, optional: true }),
    specs: JSON.stringify(specRows(b.specs)),
    requirements: str(b.requirements, 'Customer requirements', { optional: true }),
    quantity: int(b.quantity, 'Quantity', { min: 1, max: 1e6 }),
    unit_price: money(b.unit_price ?? 0, 'Unit price'),
    order_date: date(b.order_date || today(), 'Order date'),
    due_date: date(b.due_date, 'Expected delivery date'),
    priority: str(b.priority || 'Medium', 'Priority', { oneOf: PRIORITIES }),
    employee_id: null,
  };
  if (v.due_date < v.order_date) fail(400, 'Expected delivery must be on or after the order date.', { field: 'due_date' });
  if (b.employee_id) {
    const e = get("SELECT id FROM users WHERE id = ? AND role = 'employee' AND active = 1", Number(b.employee_id)) || fail(400, 'Choose an active employee.', { field: 'employee_id' });
    v.employee_id = e.id;
  }
  const seen = new Set();
  const components = (Array.isArray(b.components) ? b.components : []).filter((c) => c?.id).map((c) => {
    const row = get('SELECT id, name FROM components WHERE id = ?', c.id) || fail(400, 'One of the components no longer exists.');
    if (seen.has(row.id)) fail(400, `${row.name} is listed twice. Combine the quantities.`);
    seen.add(row.id);
    return { id: row.id, required: int(c.required, `Quantity of ${row.name}`, { min: 1 }) };
  });
  return { v, components, customer };
}
/** What a customer decides when they order. Price, components, priority and assignment stay with the company. */
function ownOrder(b, user) {
  const quantity = int(b.quantity, 'Quantity', { min: 1, max: 1e6 });
  const mine = {
    customer_id: user.id, contact_name: b.contact_name, contact_email: b.contact_email, contact_phone: b.contact_phone, colour: b.colour, dimensions: b.dimensions, specs: b.specs,
    requirements: b.requirements, quantity, order_date: today(), due_date: b.due_date, priority: 'Medium',
  };
  if (!b.product_id) return { order: { ...mine, product_name: b.product_name, brand: b.brand || 'No preference', model: b.model || 'To be agreed', category: b.category, unit_price: 0, components: [] }, changes: [] };
  const p = get('SELECT * FROM products WHERE id = ? AND active = 1', Number(b.product_id)) || fail(400, 'This product is no longer offered. Choose another one.', { field: 'product_id' });
  const list = (colour, dimensions, specs) => new Map([['Colour', colour], ['Dimensions', dimensions], ...specs.map((r) => [r.label, r.value])].map(([k, x]) => [k, String(x || '').trim()]));
  const standard = list(p.colour, p.dimensions, JSON.parse(p.specs)), wanted = list(b.colour, b.dimensions, specRows(b.specs));
  // What the customer typed over the standard version, listed for the person who reviews the order.
  const changes = [...new Set([...standard.keys(), ...wanted.keys()])].filter((k) => (standard.get(k) || '') !== (wanted.get(k) || ''))
    .map((k) => `${k}: ${wanted.get(k) || 'removed'}${standard.get(k) ? ` instead of ${standard.get(k)}` : ''}`);
  return {
    order: {
      ...mine, product_name: p.name, brand: p.brand, model: p.model, category: p.category, unit_price: changes.length ? 0 : p.unit_price,
      components: JSON.parse(p.parts).filter((x) => get('SELECT 1 AS x FROM components WHERE id = ?', x.id)).map((x) => ({ id: x.id, required: x.per * quantity })),
    },
    product_id: p.id, changes,
  };
}
function insertOrder(v, components) {
  const id = nextOrderId(v.order_date);
  const cols = Object.keys(v);
  run(`INSERT INTO orders (id, ${cols.join(',')}, production_due, created_at, updated_at) VALUES (?, ${cols.map(() => '?').join(',')}, ?, ?, ?)`,
    id, ...Object.values(v), addDays(v.due_date, -4) < v.order_date ? v.due_date : addDays(v.due_date, -4), now(), now());
  for (const c of components) run('INSERT INTO order_components (order_id, component_id, required) VALUES (?,?,?)', id, c.id, c.required);
  for (const c of components) allocate(c.id);
  return id;
}

router.post('/', (req, res) => {
  const own = req.user.role === 'customer' ? ownOrder(req.body, req.user) : null;
  if (!own) requirePermission(req.user, 'create');
  const { v, components, customer } = readOrder(own ? own.order : req.body);
  const product = own ? own.product_id : get('SELECT id, unit_price FROM products WHERE id = ?', Number(req.body.product_id) || 0);
  // Employees do not see prices, so theirs come from the catalogue. An admin can change them later.
  if (req.user.role === 'employee') v.unit_price = product?.unit_price || 0;
  const id = tx(() => {
    const oid = insertOrder({ ...v, placed_by: own ? 'customer' : 'staff', created_by: req.user.id, product_id: (own ? product : product?.id) || null }, components);
    addHistory(oid, req.user, 'status', own ? 'Order placed in the customer portal' : 'Order received');
    if (own?.changes.length) addHistory(oid, req.user, 'internal', `Changed from the catalogue version. ${own.changes.join('. ')}`);
    return oid;
  });
  const o = findOrder(id, req.user);
  const label = `${v.quantity} × ${v.product_name}`;
  const reviewers = all("SELECT id, role, permissions FROM users WHERE role = 'employee' AND active = 1").map((u) => ({ ...u, permissions: JSON.parse(u.permissions) })).filter((u) => can(u, 'allOrders') && can(u, 'create')).map((u) => u.id);
  if (own) notify([...adminIds(), ...reviewers], { type: 'order_new', title: `${customer.name} placed order ${id}`, body: `${label}, needed by ${sayDate(v.due_date)}. Check the details, then send the specification for confirmation.`, link: `/orders/${id}` });
  else notify(adminIds().filter((x) => x !== req.user.id), { type: 'order_new', title: `New order ${id}`, body: `${customer.name} ordered ${label}. Created by ${req.user.name}.`, link: `/orders/${id}` });
  if (o.employee_id !== req.user.id) notify(o.employee_id, { type: 'order_assigned', title: `${id} was assigned to you`, body: `${label}, due ${sayDate(v.due_date)}.`, link: `/orders/${id}` });
  notify(o.customer_id, { type: 'order_new', title: `Order ${id} received`, body: `We have your order for ${label}. Next, we send you the specification to confirm.`, link: `/orders/${id}` });
  if (v.priority === 'Critical') notify(adminIds(), { type: 'deadline', title: `Critical order ${id}`, body: `Due ${sayDate(v.due_date)}. Check stock and assign an employee now.`, link: `/orders/${id}` });
  flagShort(o);
  checkLevels(components.map((c) => c.id));
  broadcast('orders');
  res.status(201).json(present(o, req.user));
});

const SPEC_FIELDS = ['product_name', 'brand', 'model', 'colour', 'dimensions', 'specs', 'requirements', 'quantity'];

router.patch('/:id', allow('admin', 'employee'), (req, res) => {
  requirePermission(req.user, 'create');
  const before = findOrder(req.params.id, req.user);
  if (before.stage === 9) fail(409, 'This order has been delivered and is closed.');
  const { v, components } = readOrder(req.body);
  if (req.user.role === 'employee') v.unit_price = before.unit_price;
  const changed = SPEC_FIELDS.filter((k) => String(before[k] ?? '') !== String(v[k] ?? ''));
  if (changed.length && ['pending', 'approved'].includes(before.verification_status))
    fail(409, before.verification_status === 'pending'
      ? 'The customer is comparing the product against these specifications right now. Wait for their decision before changing them.'
      : 'The customer approved the product against these specifications. Move the order back to production before changing them.');
  const oldParts = all('SELECT component_id AS id, required FROM order_components WHERE order_id = ? ORDER BY component_id', before.id);
  const partsChanged = JSON.stringify(oldParts) !== JSON.stringify([...components].sort((x, y) => (x.id < y.id ? -1 : 1)));
  if (partsChanged && before.consumed) fail(409, 'Components were already issued to production, so the list can no longer change.');
  tx(() => {
    const cols = Object.keys(v);
    run(`UPDATE orders SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...Object.values(v), now(), before.id);
    if (partsChanged) {
      const freed = release(before.id);
      run('DELETE FROM order_components WHERE order_id = ?', before.id);
      for (const c of components) run('INSERT INTO order_components (order_id, component_id, required) VALUES (?,?,?)', before.id, c.id, c.required);
      for (const cid of new Set([...freed, ...components.map((c) => c.id)])) allocate(cid);
    } else if (before.priority !== v.priority) {
      for (const c of components) allocate(c.id);
    }
    const names = { product_name: 'product name', model: 'model number', specs: 'technical specifications', requirements: 'customer requirements' };
    if (changed.length) addHistory(before.id, req.user, 'edit', `Updated ${changed.map((c) => names[c] || c).join(', ')}`);
    if (before.due_date !== v.due_date) addHistory(before.id, req.user, 'edit', `Expected delivery changed from ${sayDate(before.due_date)} to ${sayDate(v.due_date)}`);
    if (before.priority !== v.priority) addHistory(before.id, req.user, 'internal', `Priority changed from ${before.priority} to ${v.priority}`);
    if (partsChanged) {
      addHistory(before.id, req.user, 'internal', 'Updated required components');
      settleMismatches(before.id, 'component', `${req.user.name} changed the component list`);
    }
    // The customer has to see the changed values again, whatever they answered before.
    const priced = before.unit_price !== v.unit_price;
    if (before.spec_status === 'pending' && (changed.length || priced || before.due_date !== v.due_date)) {
      reopenSpec(before.id);
      addHistory(before.id, req.user, 'spec', 'Specification withdrawn to correct it');
    } else if (before.spec_status === 'confirmed' && (changed.length || (priced && before.stage <= 3))) {
      reopenSpec(before.id);
      addHistory(before.id, req.user, 'spec', `${changed.length ? 'Specification changed after it was' : 'Price changed after the specification was'} confirmed, so the customer has to confirm it again`);
    }
  });
  const after = findOrder(before.id, req.user);
  if (after.employee_id !== before.employee_id) announceAssignment(after, req.user);
  if (v.priority === 'Critical' && before.priority !== 'Critical')
    notify(staffFor(after), { type: 'deadline', title: `${after.id} is now critical`, body: `Due ${sayDate(after.due_date)}.`, link: `/orders/${after.id}` });
  flagShort(after);
  broadcast('orders');
  res.json(present(after, req.user));
});
function announceAssignment(o, actor) {
  addHistory(o.id, actor, 'internal', o.employee_id ? `Assigned to ${o.employee_name}` : 'Assignment removed');
  notify(o.employee_id, { type: 'order_assigned', title: `${o.id} was assigned to you`, body: `${o.quantity} × ${o.product_name}, due ${sayDate(o.due_date)}.`, link: `/orders/${o.id}` });
}
/** Quick changes from tables: assignee and priority. */
router.patch('/:id/quick', allow('admin'), (req, res) => {
  const before = findOrder(req.params.id, req.user);
  if (before.stage === 9) fail(409, 'This order has been delivered and is closed.');
  if ('priority' in req.body) {
    const p = str(req.body.priority, 'Priority', { oneOf: PRIORITIES });
    if (p !== before.priority) {
      run('UPDATE orders SET priority = ?, updated_at = ? WHERE id = ?', p, now(), before.id);
      addHistory(before.id, req.user, 'internal', `Priority changed from ${before.priority} to ${p}`);
      if (p === 'Critical') notify(staffFor(before), { type: 'deadline', title: `${before.id} is now critical`, body: `Due ${sayDate(before.due_date)}.`, link: `/orders/${before.id}` });
    }
  }
  if ('employee_id' in req.body) {
    const eid = req.body.employee_id ? Number(req.body.employee_id) : null;
    if (eid && !get("SELECT 1 AS x FROM users WHERE id = ? AND role = 'employee' AND active = 1", eid)) fail(400, 'Choose an active employee.');
    if (eid !== before.employee_id) {
      run('UPDATE orders SET employee_id = ?, updated_at = ? WHERE id = ?', eid, now(), before.id);
      announceAssignment(findOrder(before.id, req.user), req.user);
    }
  }
  broadcast('orders');
  res.json(present(findOrder(before.id, req.user), req.user));
});

router.delete('/:id', allow('admin'), (req, res) => {
  const o = findOrder(req.params.id, req.user);
  if (o.stage >= 8) fail(409, 'Dispatched and delivered orders are kept as records and cannot be deleted.');
  if (get("SELECT 1 AS x FROM invoices WHERE order_id = ? AND status = 'Paid'", o.id)) fail(409, 'This order has a paid invoice, so it cannot be deleted.');
  const files = all('SELECT stored_as FROM files WHERE order_id = ?', o.id);
  tx(() => {
    const parts = release(o.id);
    run('DELETE FROM orders WHERE id = ?', o.id);
    run('DELETE FROM notifications WHERE link LIKE ?', `%${o.id}%`);
    parts.forEach(allocate);
  });
  router.onDelete?.(files);
  broadcast('orders');
  res.json({ ok: true });
});

/** Move an order through its stages. The approval gate lives in stageChangeError. */
router.post('/:id/stage', allow('admin', 'employee'), (req, res) => {
  requirePermission(req.user, 'production');
  const o = findOrder(req.params.id, req.user);
  const to = Number(req.body.stage);
  const error = stageChangeError(o, to, {
    role: req.user.role, short: shortCount(o), parts: get('SELECT COUNT(*) AS n FROM order_components WHERE order_id = ?', o.id).n,
    unchecked: o.consumed ? 0 : get("SELECT COUNT(*) AS n FROM order_components WHERE order_id = ? AND check_status != 'ok'", o.id).n,
  });
  if (error) fail(409, error);
  if (to === 6) fail(409, 'Upload product photographs to start customer verification.');
  const note = str(req.body.note, 'Note', { max: 500, optional: true });
  tx(() => {
    const set = { stage: to, updated_at: now() };
    if (to === 4 && to > o.stage) {
      if (!o.consumed) consume(o, req.user.name);
      if (!o.production_start) set.production_start = today();
      set.qc_status = 'pending';
    }
    if (to === 5 && to > o.stage) set.qc_status = 'pending';
    if (to === 8) { set.dispatched_at = now(); set.tracking = str(req.body.tracking, 'Tracking reference', { max: 120, optional: true }); }
    if (to === 9) set.delivered_at = now();
    if (to < o.stage) {
      if (to <= 5) { set.qc_status = 'pending'; set.qc_note = ''; }
      if (to <= 4 && o.progress === 100) set.progress = 80;
      // Rework voids an earlier approval: the customer has to see the changed product again.
      if (o.verification_status === 'approved' && to < 6) set.verification_status = 'none';
      if (to <= 2) reopenSpec(o.id);
      if (o.verification_status === 'pending') {
        run("UPDATE verifications SET status = 'withdrawn', decided_at = ? WHERE order_id = ? AND status = 'pending'", now(), o.id);
        set.verification_status = 'none';
      }
    }
    const keys = Object.keys(set);
    run(`UPDATE orders SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...Object.values(set), o.id);
    addHistory(o.id, req.user, 'status', to > o.stage ? STAGES[to - 1].label : `Moved back to ${STAGES[to - 1].label}`);
    if (note) addHistory(o.id, req.user, 'internal', note);
  });
  const label = STAGES[to - 1].label;
  if (to > o.stage) {
    const msg = to === 9 ? { type: 'order_done', title: `Order ${o.id} was delivered`, body: 'Tell us how it went. Your feedback goes straight to the team.', link: `/feedback?order=${o.id}` }
      : { type: 'order_status', title: `${o.id}: ${label}`, body: `Your order for ${o.product_name} moved to a new stage.`, link: `/orders/${o.id}` };
    notify(o.customer_id, msg);
    if (to === 9) notify(staffFor(o), { type: 'order_done', title: `${o.id} completed`, body: `${o.product_name} was delivered to ${o.customer_name}.`, link: `/orders/${o.id}` });
  }
  notify(staffFor(o).filter((id) => id !== req.user.id), { type: 'order_status', title: `${o.id} moved to ${label}`, body: `By ${req.user.name}.`, link: `/orders/${o.id}` });
  broadcast('orders');
  res.json(present(findOrder(o.id, req.user), req.user));
});

/** Component check: a person holds the reserved part against the order and says whether it is the right one. */
router.post('/:id/components/:component/check', allow('admin', 'employee'), (req, res) => {
  if (!can(req.user, 'production') && !can(req.user, 'stock')) fail(403, 'You need permission to update production or stock. Ask an admin to enable it.');
  const o = findOrder(req.params.id, req.user);
  const c = orderComponents(o).find((x) => x.id === req.params.component) || fail(404, 'This component is not part of the order.');
  if (o.consumed) fail(409, 'Components were already issued to production.');
  if (o.stage !== 3) fail(409, o.stage < 3 ? 'Components are checked after the customer confirms the specification.' : 'This order has moved past the component check.');
  const result = str(req.body.result, 'Result', { oneOf: ['ok', 'mismatch'] });
  if (result === 'ok' && c.missing) fail(409, `${c.missing} of ${c.name} still missing. Check it once everything is reserved.`);
  const found = result === 'mismatch' ? str(req.body.found, 'What you found', { max: 200 }) : '';
  const note = str(req.body.note, 'Note', { max: 500, optional: true });
  tx(() => {
    run('UPDATE order_components SET check_status = ?, check_name = ?, check_at = ? WHERE order_id = ? AND component_id = ?', result, req.user.name, now(), o.id, c.id);
    if (result === 'ok') {
      settleMismatches(o.id, 'component', `${req.user.name} checked it again and it is correct`, { ref: c.id });
      addHistory(o.id, req.user, 'internal', `Component checked: ${c.name}`);
    } else {
      settleMismatches(o.id, 'component', 'Replaced by a newer report', { ref: c.id });
      raiseMismatch(o.id, 'component', c.id, { title: `${c.name} is not the one ordered`, note, items: [{ label: c.name, ordered: `${c.brand} ${c.model}`, found }] }, req.user);
      addHistory(o.id, req.user, 'internal', `Component mismatch: ${c.name}. Ordered ${c.model}, found ${found}`);
    }
  });
  if (result === 'mismatch') {
    const stores = all("SELECT id, permissions FROM users WHERE role = 'employee' AND active = 1").filter((u) => JSON.parse(u.permissions).stock && (u.id === o.employee_id || JSON.parse(u.permissions).allOrders)).map((u) => u.id);
    notify([...staffFor(o), ...stores].filter((x) => x !== req.user.id), { type: 'mismatch', title: `Component mismatch on ${o.id}`, body: `${c.name}: ordered ${c.model}, found ${found}. Production is on hold.`, link: `/orders/${o.id}` });
  }
  broadcast('orders');
  res.json({ ok: true });
});

router.post('/:id/progress', allow('admin', 'employee'), (req, res) => {
  requirePermission(req.user, 'production');
  const o = findOrder(req.params.id, req.user);
  if (o.stage !== 4) fail(409, 'Progress can be updated while the order is in production.');
  const progress = int(req.body.progress, 'Progress', { min: 0, max: 100 });
  const due = date(req.body.production_due, 'Expected completion date', { optional: true }) || o.production_due;
  run('UPDATE orders SET progress = ?, production_due = ?, updated_at = ? WHERE id = ?', progress, due, now(), o.id);
  if (progress !== o.progress) addHistory(o.id, req.user, 'progress', `Production ${progress}% complete`);
  if (due !== o.production_due) addHistory(o.id, req.user, 'internal', `Expected completion set to ${sayDate(due)}`);
  if (progress === 100 && o.progress < 100) notify(adminIds().filter((x) => x !== req.user.id), { type: 'order_status', title: `${o.id} production finished`, body: 'Ready for quality inspection.', link: `/orders/${o.id}` });
  broadcast('orders');
  res.json(present(findOrder(o.id, req.user), req.user));
});

router.post('/:id/qc', allow('admin', 'employee'), (req, res) => {
  requirePermission(req.user, 'production');
  const o = findOrder(req.params.id, req.user);
  if (o.stage !== 5) fail(409, 'Quality inspection happens after production is finished.');
  const result = str(req.body.result, 'Result', { oneOf: ['passed', 'failed'] });
  const note = str(req.body.note, result === 'failed' ? 'What failed' : 'Note', { max: 500, optional: result === 'passed' });
  tx(() => {
    if (result === 'failed') run("UPDATE orders SET qc_status = 'failed', qc_note = ?, stage = 4, progress = 80, updated_at = ? WHERE id = ?", note, now(), o.id);
    else run("UPDATE orders SET qc_status = 'passed', qc_note = ?, updated_at = ? WHERE id = ?", note, now(), o.id);
    addHistory(o.id, req.user, 'internal', result === 'passed' ? `Quality inspection passed${note ? `: ${note}` : ''}` : `Quality inspection failed, returned to production: ${note}`);
  });
  notify(staffFor(o).filter((x) => x !== req.user.id), result === 'passed'
    ? { type: 'order_status', title: `${o.id} passed inspection`, body: 'Upload photographs to send it for customer verification.', link: `/verification/new?order=${o.id}` }
    : { type: 'delay', title: `${o.id} failed inspection`, body: note, link: `/orders/${o.id}` });
  broadcast('orders');
  res.json(present(findOrder(o.id, req.user), req.user));
});

// --- Tasks
export const tasks = Router();
tasks.use(allow('admin', 'employee'));
const TASK_SQL = 'SELECT t.*, u.name AS employee_name, o.product_name, o.priority FROM tasks t JOIN users u ON u.id = t.employee_id LEFT JOIN orders o ON o.id = t.order_id';
tasks.get('/', (req, res) => {
  const id = req.user.role === 'admin' ? Number(req.query.employee) || null : req.user.id;
  res.json(all(`${TASK_SQL} ${id ? 'WHERE t.employee_id = ?' : ''} ORDER BY t.done, t.due_date IS NULL, t.due_date, t.id`, ...(id ? [id] : [])));
});
tasks.post('/', allow('admin'), (req, res) => {
  const employee = get("SELECT id FROM users WHERE id = ? AND role = 'employee' AND active = 1", Number(req.body.employee_id)) || fail(400, 'Choose an employee.');
  const title = str(req.body.title, 'Task', { max: 200 });
  const order = req.body.order_id ? findOrder(req.body.order_id, req.user) : null;
  const r = run('INSERT INTO tasks (order_id, employee_id, title, due_date, created_at) VALUES (?,?,?,?,?)', order?.id || null, employee.id, title, date(req.body.due_date, 'Due date', { optional: true }), now());
  notify(employee.id, { type: 'order_assigned', title: 'New task', body: order ? `${title} (${order.id})` : title, link: order && order.employee_id === employee.id ? `/orders/${order.id}` : '/' });
  broadcast('tasks');
  res.status(201).json(get(`${TASK_SQL} WHERE t.id = ?`, r.lastInsertRowid));
});
tasks.patch('/:id', (req, res) => {
  const t = get('SELECT * FROM tasks WHERE id = ?', Number(req.params.id));
  if (!t || (req.user.role !== 'admin' && t.employee_id !== req.user.id)) fail(404, 'Task not found.');
  const done = req.body.done ? 1 : 0;
  run('UPDATE tasks SET done = ?, done_at = ? WHERE id = ?', done, done ? now() : null, t.id);
  if (t.order_id && done) addHistory(t.order_id, req.user, 'internal', `Task done: ${t.title}`);
  broadcast('tasks');
  res.json({ ok: true });
});
tasks.delete('/:id', allow('admin'), (req, res) => {
  run('DELETE FROM tasks WHERE id = ?', Number(req.params.id)).changes || fail(404, 'Task not found.');
  broadcast('tasks');
  res.json({ ok: true });
});

// --- Deadlines
export function deadlines(user) {
  const s = scope(user);
  const out = [];
  for (const o of all(`${SELECT} WHERE o.stage < 9 AND ${s.sql}`, ...s.args)) {
    const base = { order_id: o.id, product: o.product_name, customer: o.customer_name, employee: o.employee_name, priority: o.priority, stage_label: STAGES[o.stage - 1].label };
    if (o.stage < 9) out.push({ ...base, kind: 'delivery', date: o.due_date, late: o.stage < 8 && o.due_date < today() });
    if (o.stage <= 4 && o.production_due) out.push({ ...base, kind: 'production', date: o.production_due, late: o.production_due < today() });
    if (o.spec_due) out.push({ ...base, kind: 'spec', date: o.spec_due.slice(0, 10), late: o.spec_due.slice(0, 10) < today() });
    if (o.approval_due) out.push({ ...base, kind: 'approval', date: o.approval_due.slice(0, 10), late: o.approval_due.slice(0, 10) < today() });
  }
  return out.map((d) => ({ ...d, days: daysUntil(d.date) })).sort((x, y) => (x.date < y.date ? -1 : 1));
}

/** Runs on boot and every 15 minutes. Dedupe keys keep each reminder to one per deadline. */
export function runReminders(silent = false) {
  const { reminderDays } = getSettings().workflow;
  const system = { id: 0, role: 'admin' };
  for (const d of deadlines(system)) {
    const o = get('SELECT employee_id, customer_id FROM orders WHERE id = ?', d.order_id);
    const to = [...adminIds(), o.employee_id];
    const link = d.kind === 'approval' ? `/verification/${d.order_id}` : d.kind === 'spec' ? `/specifications/${d.order_id}` : `/orders/${d.order_id}`;
    const when = d.days === 0 ? 'today' : d.days === 1 ? 'tomorrow' : `in ${d.days} days`;
    if (d.kind === 'delivery' && d.late)
      notify(to, { type: 'delay', title: `${d.order_id} is overdue`, body: `${d.product} was due ${sayDate(d.date)}. It is at ${d.stage_label}.`, link, dedupe: `late-${d.order_id}-${d.date}`, silent });
    else if (d.kind === 'delivery' && d.days <= reminderDays && d.days >= 0)
      notify(to, { type: 'deadline', title: `${d.order_id} is due ${when}`, body: `${d.product} for ${d.customer}. It is at ${d.stage_label}.`, link, dedupe: `due-${d.order_id}-${d.date}`, silent });
    if (d.kind === 'production' && d.late)
      notify(to, { type: 'delay', title: `${d.order_id} production is behind`, body: `Expected to finish by ${sayDate(d.date)}.`, link, dedupe: `prod-${d.order_id}-${d.date}`, silent });
    if (d.kind === 'spec' && d.late)
      notify(to, { type: 'deadline', title: `${d.order_id} has no confirmed specification`, body: `${d.customer} has not answered yet. Send a reminder from the specification page.`, link, dedupe: `spec-late-${d.order_id}-${d.date}`, silent });
    if (d.kind === 'spec' && d.days <= 1)
      notify(o.customer_id, { type: 'spec_request', title: `Please check the specification of ${d.order_id}`, body: `We start building your ${d.product} after you confirm.`, link, dedupe: `spec-${d.order_id}-${d.date}`, silent });
    if (d.kind === 'approval' && d.late)
      notify(to, { type: 'deadline', title: `${d.order_id} approval is overdue`, body: `${d.customer} has not responded. Send a reminder from the verification page.`, link, dedupe: `appr-late-${d.order_id}-${d.date}`, silent });
    if (d.kind === 'approval' && d.days <= 1)
      notify(o.customer_id, { type: 'verify_message', title: `${d.order_id} is waiting for your decision`, body: d.late ? 'The response date has passed. We cannot dispatch until you decide.' : `Please review the product by ${sayDate(d.date)}.`, link, dedupe: `appr-${d.order_id}-${d.date}`, silent });
  }
}
