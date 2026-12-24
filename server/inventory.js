import { Router } from 'express';
import { all, fail, get, nextComponentId, now, run, tx } from './db.js';
import { allow, requirePermission } from './auth.js';
import { adminIds, broadcast, notify, staffFor } from './notify.js';
import { COMPONENT_CATEGORIES } from './rules.js';
import { int, money, str } from './validate.js';

const RANK = "CASE o.priority WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END";

const LIST_SQL = `
  SELECT c.*, c.on_hand AS available,
    COALESCE(SUM(CASE WHEN o.consumed = 0 THEN oc.reserved END), 0) AS reserved,
    COALESCE(SUM(CASE WHEN o.consumed = 0 THEN oc.required END), 0) AS required
  FROM components c
  LEFT JOIN order_components oc ON oc.component_id = c.id
  LEFT JOIN orders o ON o.id = oc.order_id`;

function present(c) {
  const remaining = c.on_hand - c.required;
  const status = c.on_hand === 0 ? 'Out of stock' : remaining <= c.reorder_level ? 'Low stock' : 'In stock';
  return { ...c, remaining, status };
}
export const listComponents = () => all(`${LIST_SQL} GROUP BY c.id ORDER BY c.id`).map(present);
export const getComponent = (id) => {
  const c = get(`${LIST_SQL} WHERE c.id = ? GROUP BY c.id`, id);
  return c && present(c);
};

/** Components of one order, with what is reserved and what is still missing. */
export function orderComponents(order) {
  return all(
    `SELECT oc.component_id AS id, oc.required, oc.reserved, oc.check_status, oc.check_name, oc.check_at, c.name, c.brand, c.model, c.category, c.location, c.on_hand, c.supplier
     FROM order_components oc JOIN components c ON c.id = oc.component_id WHERE oc.order_id = ? ORDER BY c.name`, order.id)
    .map((c) => ({ ...c, missing: order.consumed ? 0 : Math.max(0, c.required - c.reserved) }));
}
export const shortCount = (order) =>
  order.consumed ? 0 : get('SELECT COUNT(*) AS n FROM order_components WHERE order_id = ? AND reserved < required', order.id).n;

/** Hand free stock to waiting orders, most urgent first. Tells staff when an order becomes ready to build. */
export function allocate(componentId) {
  const c = get('SELECT on_hand FROM components WHERE id = ?', componentId);
  if (!c) return [];
  const used = get('SELECT COALESCE(SUM(oc.reserved),0) AS n FROM order_components oc JOIN orders o ON o.id = oc.order_id WHERE oc.component_id = ? AND o.consumed = 0', componentId).n;
  let free = c.on_hand - used;
  if (free <= 0) return [];
  const waiting = all(
    `SELECT oc.order_id, oc.required, oc.reserved, o.employee_id FROM order_components oc JOIN orders o ON o.id = oc.order_id
     WHERE oc.component_id = ? AND o.consumed = 0 AND oc.reserved < oc.required ORDER BY ${RANK}, o.due_date, o.id`, componentId);
  for (const w of waiting) {
    if (free <= 0) break;
    const give = Math.min(free, w.required - w.reserved);
    free -= give;
    run('UPDATE order_components SET reserved = reserved + ? WHERE order_id = ? AND component_id = ?', give, w.order_id, componentId);
    w.ready = get('SELECT COUNT(*) AS n FROM order_components WHERE order_id = ? AND reserved < required', w.order_id).n === 0;
  }
  return waiting.filter((w) => w.ready);
}
export function release(orderId) {
  const parts = all('SELECT component_id FROM order_components WHERE order_id = ?', orderId);
  run('UPDATE order_components SET reserved = 0 WHERE order_id = ?', orderId);
  return parts.map((p) => p.component_id);
}

export function move(componentId, type, quantity, reason, actorName, orderId = null, at = now()) {
  run(`UPDATE components SET on_hand = on_hand ${type === 'in' ? '+' : '-'} ?, updated_at = ? WHERE id = ?`, quantity, at, componentId);
  const { on_hand } = get('SELECT on_hand FROM components WHERE id = ?', componentId);
  run('INSERT INTO stock_moves (component_id, type, quantity, balance, reason, order_id, actor_name, created_at) VALUES (?,?,?,?,?,?,?,?)',
    componentId, type, quantity, on_hand, reason, orderId, actorName, at);
}
/** Production start: reserved parts leave the store. */
export function consume(order, actorName, at = now()) {
  for (const p of all('SELECT * FROM order_components WHERE order_id = ?', order.id))
    move(p.component_id, 'out', p.required, 'Issued to production', actorName, order.id, at);
  run('UPDATE orders SET consumed = 1 WHERE id = ?', order.id);
  run('UPDATE order_components SET reserved = 0 WHERE order_id = ?', order.id);
}
export function checkLevels(ids) {
  for (const id of ids) {
    const c = getComponent(id);
    if (!c || c.status === 'In stock') continue;
    notify(adminIds(), {
      type: 'stock_low',
      title: `${c.name} is ${c.status.toLowerCase()}`,
      body: `${c.on_hand} on hand, ${c.required} needed for open orders. Reorder level is ${c.reorder_level}. Supplier: ${c.supplier || 'not set'}.`,
      link: `/inventory?open=${c.id}`,
      dedupe: `stock-${c.id}-${c.status}-${get("SELECT COALESCE(MAX(id),0) AS n FROM stock_moves WHERE component_id = ? AND type = 'in'", id).n}`,
    });
  }
}
export function flagShort(order) {
  const missing = orderComponents(order).filter((c) => c.missing > 0);
  if (!missing.length) return;
  notify(staffFor(order), {
    type: 'stock_short',
    title: `${order.id} is short of components`,
    body: missing.map((m) => `${m.name}: ${m.missing} missing`).join(', '),
    link: `/orders/${order.id}`,
    dedupe: `short-${order.id}-${missing.map((m) => m.id).join('.')}`,
  });
}

function readComponent(b) {
  return {
    name: str(b.name, 'Component name', { max: 120 }),
    category: str(b.category, 'Category', { oneOf: COMPONENT_CATEGORIES }),
    brand: str(b.brand, 'Brand', { max: 80 }),
    model: str(b.model, 'Model number', { max: 80 }),
    supplier: str(b.supplier, 'Supplier', { max: 120, optional: true }),
    location: str(b.location, 'Store location', { max: 60, optional: true }),
    reorder_level: int(b.reorder_level, 'Reorder level', { min: 0 }),
    unit_cost: money(b.unit_cost ?? 0, 'Unit cost'),
  };
}

export const router = Router();
router.use(allow('admin', 'employee'));

router.get('/', (_req, res) => res.json(listComponents()));
router.get('/moves', (req, res) => {
  const w = [], a = [];
  if (req.query.type === 'in' || req.query.type === 'out') w.push('m.type = ?'), a.push(req.query.type);
  if (req.query.component) w.push('m.component_id = ?'), a.push(req.query.component);
  res.json(all(`SELECT m.*, c.name, c.model FROM stock_moves m JOIN components c ON c.id = m.component_id ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY m.created_at DESC, m.id DESC LIMIT 200`, ...a));
});
router.get('/:id', (req, res) => {
  const c = getComponent(req.params.id) || fail(404, 'Component not found.');
  c.orders = all(
    `SELECT o.id, o.product_name, o.priority, o.stage, o.due_date, o.consumed, oc.required, oc.reserved FROM order_components oc JOIN orders o ON o.id = oc.order_id
     WHERE oc.component_id = ? ORDER BY o.consumed, ${RANK}, o.due_date LIMIT 30`, c.id);
  c.moves = all('SELECT * FROM stock_moves WHERE component_id = ? ORDER BY created_at DESC, id DESC LIMIT 20', c.id);
  res.json(c);
});
router.post('/', allow('admin'), (req, res) => {
  const v = readComponent(req.body);
  const opening = int(req.body.on_hand ?? 0, 'Opening quantity', { min: 0 });
  if (get('SELECT 1 AS x FROM components WHERE brand = ? COLLATE NOCASE AND model = ? COLLATE NOCASE', v.brand, v.model))
    fail(409, `${v.brand} ${v.model} is already in inventory.`, { field: 'model' });
  const id = tx(() => {
    const cid = nextComponentId();
    run('INSERT INTO components (id,name,category,brand,model,supplier,location,reorder_level,unit_cost,on_hand,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,0,?,?)',
      cid, v.name, v.category, v.brand, v.model, v.supplier, v.location, v.reorder_level, v.unit_cost, now(), now());
    if (opening) move(cid, 'in', opening, 'Opening stock', req.user.name);
    return cid;
  });
  broadcast('inventory');
  res.status(201).json(getComponent(id));
});
router.patch('/:id', allow('admin'), (req, res) => {
  getComponent(req.params.id) || fail(404, 'Component not found.');
  const v = readComponent(req.body);
  if (get('SELECT 1 AS x FROM components WHERE brand = ? COLLATE NOCASE AND model = ? COLLATE NOCASE AND id != ?', v.brand, v.model, req.params.id))
    fail(409, `${v.brand} ${v.model} is already in inventory.`, { field: 'model' });
  run('UPDATE components SET name=?,category=?,brand=?,model=?,supplier=?,location=?,reorder_level=?,unit_cost=?,updated_at=? WHERE id=?',
    v.name, v.category, v.brand, v.model, v.supplier, v.location, v.reorder_level, v.unit_cost, now(), req.params.id);
  checkLevels([req.params.id]);
  broadcast('inventory');
  res.json(getComponent(req.params.id));
});
router.delete('/:id', allow('admin'), (req, res) => {
  const c = getComponent(req.params.id) || fail(404, 'Component not found.');
  const linked = get('SELECT COUNT(*) AS n FROM order_components WHERE component_id = ?', c.id).n;
  if (linked) fail(409, `${c.name} is linked to ${linked} order${linked > 1 ? 's' : ''}, so its record has to be kept.`);
  run('DELETE FROM components WHERE id = ?', c.id);
  broadcast('inventory');
  res.json({ ok: true });
});
router.post('/:id/moves', (req, res) => {
  requirePermission(req.user, 'stock');
  const c = getComponent(req.params.id) || fail(404, 'Component not found.');
  const type = str(req.body.type, 'Movement type', { oneOf: ['in', 'out'] });
  const quantity = int(req.body.quantity, 'Quantity', { min: 1 });
  const reason = str(req.body.reason, 'Reason', { max: 200 });
  const free = c.on_hand - c.reserved;
  if (type === 'out' && quantity > free)
    fail(409, c.reserved ? `Only ${free} can be taken out. ${c.reserved} are reserved for open orders.` : `Only ${free} in stock.`, { field: 'quantity' });
  const ready = tx(() => {
    move(c.id, type, quantity, reason, req.user.name);
    return type === 'in' ? allocate(c.id) : [];
  });
  for (const w of ready)
    notify([...adminIds(), w.employee_id], { type: 'order_status', title: `${w.order_id} now has all its components`, body: `${c.name} was restocked. The order can move into production.`, link: `/orders/${w.order_id}` });
  checkLevels([c.id]);
  broadcast('inventory');
  res.status(201).json(getComponent(c.id));
});
