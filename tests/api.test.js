// Runs the real server against a throwaway database, so your own data is never touched.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3900 + Math.floor(Math.random() * 90);
const API = `http://127.0.0.1:${PORT}/api`;
const ROOT = path.join(import.meta.dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'soms-test-'));
const PHOTO = fs.readFileSync(path.join(ROOT, 'server/seed-images/pi4-top.jpg'));
let server;
const T = {};

async function call(who, method, url, body, { raw } = {}) {
  const form = body instanceof FormData;
  const r = await fetch(API + url, { method, headers: { ...(T[who] && { authorization: `Bearer ${T[who]}` }), ...(body && !form && { 'content-type': 'application/json' }) }, body: form ? body : body && JSON.stringify(body) });
  if (raw) return r;
  return { status: r.status, body: await r.json().catch(() => null) };
}
const login = async (email, password) => (await call(null, 'POST', '/auth/login', { email, password })).body.token;
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r.body; };
const upload = (extra = {}, files = 1) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ model: 'TEST-1', description: 'Finished and tested.', specs: '[{"label":"Voltage","value":"5 V"}]', ...extra })) f.set(k, v);
  for (let i = 0; i < files; i++) f.append('photos', new Blob([PHOTO], { type: 'image/jpeg' }), `p${i}.jpg`);
  return f;
};
const as = async (headers) => (await fetch(`${API}/auth/me`, { headers })).status;
const iso = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
let customerId, employeeId;
const order = (o = {}) => ({ customer_id: customerId, employee_id: employeeId, product_name: 'Test Board', brand: 'Acme', model: 'TEST-1', category: 'Development Boards', specs: [{ label: 'Voltage', value: '5 V' }], quantity: 5, unit_price: 100, order_date: iso(0), due_date: iso(20), priority: 'High', components: [{ id: 'CMP-0021', required: 5 }], ...o });
const latestSpec = async (id, who = 'customer') => ok(await call(who, 'GET', `/specs/order/${id}`)).reviews[0];
/** Sends the specification and lets the customer confirm it. */
async function agreed(id) {
  ok(await call('employee', 'POST', `/specs/order/${id}`), 201);
  ok(await call('customer', 'POST', `/specs/${(await latestSpec(id)).id}/decision`, { decision: 'confirmed', confirmed: true }));
}
/** Takes a new order as far as "inspection passed". */
async function built(o) {
  const id = ok(await call('admin', 'POST', '/orders', order(o)), 201).id;
  await agreed(id);
  for (const c of ok(await call('employee', 'GET', `/orders/${id}`)).components) ok(await call('employee', 'POST', `/orders/${id}/components/${c.id}/check`, { result: 'ok' }));
  ok(await call('employee', 'POST', `/orders/${id}/stage`, { stage: 4 }));
  ok(await call('employee', 'POST', `/orders/${id}/progress`, { progress: 100 }));
  ok(await call('employee', 'POST', `/orders/${id}/stage`, { stage: 5 }));
  ok(await call('employee', 'POST', `/orders/${id}/qc`, { result: 'passed' }));
  return id;
}
const latest = async (id, who = 'customer') => ok(await call(who, 'GET', `/verifications/order/${id}`)).attempts[0];

before(async () => {
  server = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT, SOMS_DATA_DIR: DATA }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((res, rej) => { server.stdout.on('data', (d) => /running/.test(d) && res()); server.on('exit', () => rej(new Error('Server did not start'))); });
  T.admin = await login('admin@soms.demo', 'Admin@2026');
  T.employee = await login('employee@soms.demo', 'Employee@2026');
  T.customer = await login('customer@soms.demo', 'Customer@2026');
  const meta = ok(await call('admin', 'GET', '/meta'));
  customerId = meta.customers.find((c) => c.email === 'customer@soms.demo').id;
  employeeId = meta.employees.find((e) => /Karthik/.test(e.name)).id;
  const other = meta.customers.find((c) => c.id !== customerId);
  T.other = await login(other.email, 'Customer@2026');
});
after(() => { server?.kill(); fs.rmSync(DATA, { recursive: true, force: true }); });

test('the session works without the Authorization header, which some proxies remove', async () => {
  assert.equal(await as({ 'x-session-token': T.customer }), 200);
  assert.equal(await as({ 'x-session-token': T.customer, authorization: 'Bearer replaced-by-proxy' }), 200);
  assert.equal(await as({ 'x-session-token': 'made-up' }), 401);
  assert.equal(await as({}), 401);
});

test('every API route needs a session', async () => {
  for (const p of ['/orders', '/dashboard', '/invoices', '/verifications', '/users', '/meta']) assert.equal((await call(null, 'GET', p)).status, 401, p);
  assert.equal((await call(null, 'POST', '/auth/login', { email: 'admin@soms.demo', password: 'wrong' })).status, 401);
});

test('order IDs are unique, also when many orders are created at once or one is deleted', async () => {
  const made = await Promise.all(Array.from({ length: 12 }, () => call('admin', 'POST', '/orders', order())));
  const ids = made.map((r) => ok(r, 201).id);
  assert.equal(new Set(ids).size, 12);
  assert.ok(ids.every((i) => /^CK-\d{4}-\d{4}$/.test(i)));
  const last = ids.sort().at(-1);
  ok(await call('admin', 'DELETE', `/orders/${last}`));
  assert.notEqual(ok(await call('admin', 'POST', '/orders', order()), 201).id, last);
});

test('customers see their own orders, photos and invoices only', async () => {
  const mine = ok(await call('customer', 'GET', '/orders?size=100')).rows;
  assert.ok(mine.length && mine.every((o) => o.customer_id === customerId));
  const id = 'CK-' + new Date().getFullYear() + '-0024';
  const target = mine.find((o) => o.verification_status === 'pending')?.id || id;
  for (const p of [`/orders/${target}`, `/verifications/order/${target}`]) { assert.equal((await call('customer', 'GET', p)).status, 200); assert.equal((await call('other', 'GET', p)).status, 404); }
  const inv = ok(await call('customer', 'GET', '/invoices'))[0];
  assert.equal((await call('other', 'GET', `/invoices/${inv.id}`)).status, 404);
  assert.equal((await call('other', 'GET', `/invoices/${inv.id}/pdf`)).status, 404);
  const photo = (await latest(target)).photos[0];
  assert.equal((await fetch(API.replace('/api', '') + photo.url)).status, 200);
  assert.equal((await fetch(`${API}/files/${photo.id}`)).status, 403);
});

test('role limits: customers and employees cannot reach admin functions', async () => {
  for (const [who, m, p] of [['customer', 'GET', '/inventory'], ['customer', 'GET', '/users'], ['customer', 'GET', '/mismatches'], ['customer', 'POST', '/products'], ['employee', 'POST', '/products'], ['employee', 'GET', '/invoices'], ['employee', 'GET', '/analytics'], ['employee', 'PUT', '/settings/workflow'], ['customer', 'GET', '/verifications/queue']])
    assert.equal((await call(who, m, p, m === 'GET' ? undefined : {})).status, 403, `${who} ${m} ${p}`);
  const e = ok(await call('employee', 'GET', '/orders')).rows[0];
  assert.ok(!('unit_price' in e));
});

test('nothing ships without the customer’s approval', async () => {
  const id = await built();
  assert.equal((await call('admin', 'POST', `/orders/${id}/stage`, { stage: 7 })).status, 409, 'inspection straight to dispatch');
  assert.equal((await call('admin', 'POST', `/orders/${id}/stage`, { stage: 6 })).status, 409, 'verification without an upload');
  assert.equal((await call('employee', 'POST', `/verifications/order/${id}`, upload({}, 0))).status, 400, 'upload without photos');
  ok(await call('employee', 'POST', `/verifications/order/${id}`, upload({}, 2)), 201);
  for (const stage of [7, 8, 9]) assert.equal((await call('admin', 'POST', `/orders/${id}/stage`, { stage })).status, 409, `pending to ${stage}`);
  const v = await latest(id);
  assert.equal(v.photos.length, 2);
  for (const who of ['admin', 'employee']) assert.equal((await call(who, 'POST', `/verifications/${v.id}/decision`, { decision: 'approved', confirmed: true })).status, 403, who);
  assert.equal((await call('other', 'POST', `/verifications/${v.id}/decision`, { decision: 'approved', confirmed: true })).status, 404);
  assert.equal((await call('customer', 'POST', `/verifications/${v.id}/decision`, { decision: 'approved' })).status, 400, 'approval needs confirmation');
  ok(await call('customer', 'POST', `/verifications/${v.id}/decision`, { decision: 'approved', confirmed: true }));
  assert.equal((await call('customer', 'POST', `/verifications/${v.id}/decision`, { decision: 'rejected', reason: 'Wrong product or model', comment: 'changed my mind' })).status, 409, 'a decision is final');
  assert.equal(ok(await call('admin', 'GET', `/orders/${id}`)).stage, 7);
  ok(await call('employee', 'POST', `/orders/${id}/stage`, { stage: 8 }));
  ok(await call('employee', 'POST', `/orders/${id}/stage`, { stage: 9 }));
});

test('reject, reply, upload again, request changes, approve: every step is kept', async () => {
  const id = await built();
  ok(await call('employee', 'POST', `/verifications/order/${id}`, upload({ model: 'TEST-2' })), 201);
  assert.equal((await call('employee', 'POST', `/verifications/order/${id}`, upload())).status, 409, 'no second upload while pending');
  let v = await latest(id);
  assert.equal((await call('customer', 'POST', `/verifications/${v.id}/decision`, { decision: 'rejected', reason: 'Wrong product or model' })).status, 400, 'rejection needs a comment');
  assert.equal((await call('customer', 'POST', `/verifications/${v.id}/decision`, { decision: 'rejected', comment: 'This is a TEST-2.' })).status, 400, 'rejection needs a reason');
  ok(await call('customer', 'POST', `/verifications/${v.id}/decision`, { decision: 'rejected', reason: 'Wrong product or model', comment: 'This is a TEST-2.', marks: { 'Model number': 'differ' } }));
  assert.ok(ok(await call('employee', 'GET', '/notifications')).rows.some((n) => n.type === 'verify_rejected' && n.link.includes(id)));
  assert.equal((await call('admin', 'POST', `/orders/${id}/stage`, { stage: 7 })).status, 409);
  ok(await call('employee', 'POST', `/verifications/${v.id}/messages`, { text: 'We will replace it.' }), 201);
  ok(await call('employee', 'POST', `/verifications/order/${id}`, upload()), 201);
  assert.ok(ok(await call('customer', 'GET', '/notifications')).rows.some((n) => n.type === 'verify_request' && n.link.includes(id) && n.title === 'Your product is ready for verification!'));
  v = await latest(id);
  ok(await call('customer', 'POST', `/verifications/${v.id}/decision`, { decision: 'modification', comment: 'Please solder the headers.' }));
  ok(await call('employee', 'POST', `/verifications/order/${id}`, upload()), 201);
  v = await latest(id);
  ok(await call('customer', 'POST', `/verifications/${v.id}/decision`, { decision: 'approved', confirmed: true, comment: 'Good.' }));
  const all = ok(await call('admin', 'GET', `/verifications/order/${id}`)).attempts;
  assert.deepEqual(all.map((a) => a.status), ['approved', 'modification', 'rejected']);
  assert.equal(all[2].reason, 'Wrong product or model');
  assert.equal(all[2].messages[0].text, 'We will replace it.');
  assert.ok(all.every((a) => a.photos.length && a.submitted_at && a.decided_at));
});

test('specifications are locked while the customer compares', async () => {
  const id = await built();
  ok(await call('employee', 'POST', `/verifications/order/${id}`, upload()), 201);
  assert.equal((await call('admin', 'PATCH', `/orders/${id}`, order({ model: 'TEST-9' }))).status, 409);
});

test('rework cancels an earlier approval', async () => {
  const id = await built();
  ok(await call('employee', 'POST', `/verifications/order/${id}`, upload()), 201);
  ok(await call('customer', 'POST', `/verifications/${(await latest(id)).id}/decision`, { decision: 'approved', confirmed: true }));
  assert.equal((await call('employee', 'POST', `/orders/${id}/stage`, { stage: 4, note: 'x' })).status, 409, 'only admins move back');
  ok(await call('admin', 'POST', `/orders/${id}/stage`, { stage: 4, note: 'Found a fault' }));
  const o = ok(await call('admin', 'GET', `/orders/${id}`));
  assert.notEqual(o.verification_status, 'approved');
  assert.equal((await call('admin', 'POST', `/orders/${id}/stage`, { stage: 7 })).status, 409);
});

test('stock: missing parts hold production, new stock releases it', async () => {
  const part = ok(await call('admin', 'POST', '/inventory', { name: 'Test sensor', category: 'Sensors', brand: 'Acme', model: 'S-1', supplier: 'Acme', on_hand: 3, reorder_level: 2, unit_cost: 10 }), 201);
  const id = ok(await call('admin', 'POST', '/orders', order({ components: [{ id: part.id, required: 10 }] })), 201).id;
  await agreed(id);
  assert.equal(ok(await call('admin', 'GET', `/orders/${id}`)).is_short, true);
  assert.equal((await call('employee', 'POST', `/orders/${id}/stage`, { stage: 4 })).status, 409);
  assert.equal((await call('admin', 'POST', `/inventory/${part.id}/moves`, { type: 'out', quantity: 3, reason: 'Take' })).status, 409, 'reserved stock cannot be taken out');
  ok(await call('admin', 'POST', `/inventory/${part.id}/moves`, { type: 'in', quantity: 20, reason: 'Delivery' }), 201);
  ok(await call('employee', 'POST', `/orders/${id}/components/${part.id}/check`, { result: 'ok' }));
  ok(await call('employee', 'POST', `/orders/${id}/stage`, { stage: 4 }));
  const c = ok(await call('admin', 'GET', `/inventory/${part.id}`));
  assert.equal(c.on_hand, 13);
  assert.equal(c.reserved, 0);
});

test('one invoice per order, correct totals, real PDF', async () => {
  const id = ok(await call('admin', 'POST', '/orders', order({ quantity: 7, unit_price: 123.45 })), 201).id;
  const body = { order_id: id, unit_price: 123.45, tax_rate: 18, invoice_date: iso(0), due_date: iso(15) };
  const i = ok(await call('admin', 'POST', '/invoices', body), 201);
  assert.equal(i.subtotal, 864.15);
  assert.equal(i.total, 1019.7);
  assert.equal((await call('admin', 'POST', '/invoices', body)).status, 409);
  const pdf = Buffer.from(await (await call('customer', 'GET', `/invoices/${i.id}/pdf`, undefined, { raw: true })).arrayBuffer());
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.equal(ok(await call('admin', 'PATCH', `/invoices/${i.id}`, { status: 'Paid' })).status, 'Paid');
});

test('registration creates customers only; bad input is explained', async () => {
  const r = await call(null, 'POST', '/auth/register', { name: 'New Buyer', email: 'new@buyer.example', password: 'Buyer2026', company: 'Buyer Co', phone: '+91 80 5550 0999', role: 'admin' });
  assert.ok([200, 201].includes(r.status), JSON.stringify(r.body));
  assert.equal(r.body.user.role, 'customer');
  // Demo mode fills the new account with its own orders, and only those.
  T.buyer = r.body.token;
  const mine = ok(await call('buyer', 'GET', '/orders?size=50')).rows;
  assert.equal(mine.length, 6);
  assert.ok(mine.every((o) => o.customer_id === r.body.user.id));
  assert.equal(mine.filter((o) => o.verification_status === 'pending').length, 1);
  const theirs = ok(await call('customer', 'GET', '/orders?size=50')).rows[0].id;
  assert.equal((await call('buyer', 'GET', `/orders/${theirs}`)).status, 404);
  assert.ok((await call(null, 'POST', '/auth/register', { name: 'Again', email: 'new@buyer.example', password: 'Buyer2026' })).status >= 400);
  const bad = await call('admin', 'POST', '/orders', order({ quantity: 0 }));
  assert.equal(bad.status, 400);
  assert.equal(bad.body.field, 'quantity');
  assert.equal((await call('admin', 'POST', '/orders', order({ due_date: '2020-01-01' }))).body.field, 'due_date');
});

test('sample orders leave every stock balance unchanged and the ledger consistent', async () => {
  for (const c of ok(await call('admin', 'GET', '/inventory'))) {
    const { moves } = ok(await call('admin', 'GET', `/inventory/${c.id}`));
    const oldestFirst = [...moves].reverse();
    oldestFirst.forEach((m, i) => i && assert.equal(m.balance, oldestFirst[i - 1].balance + (m.type === 'in' ? m.quantity : -m.quantity), `${c.id} at ${m.created_at}`));
  }
});

test('files that are not photographs are refused', async () => {
  const id = await built();
  const f = upload({}, 0);
  f.append('photos', new Blob(['<svg onload=alert(1)>'], { type: 'image/jpeg' }), 'x.jpg');
  assert.ok([400, 415].includes((await call('employee', 'POST', `/verifications/order/${id}`, f)).status));
});

test('feedback once per delivered order, with a reply', async () => {
  const { open } = ok(await call('customer', 'GET', '/feedback'));
  const body = { order_id: open[0].id, overall: 5, quality: 5, delivery: 4, text: 'Correct and on time.' };
  ok(await call('customer', 'POST', '/feedback', body), 201);
  assert.ok((await call('customer', 'POST', '/feedback', body)).status >= 400);
  const f = ok(await call('admin', 'GET', '/feedback')).rows.find((x) => x.order_id === open[0].id);
  assert.ok((await call('admin', 'POST', `/feedback/${f.id}/response`, { response: 'Thank you.' })).status < 300);
});

test('an admin password reset is visible to the customer and on their open orders', async () => {
  const meta = ok(await call('admin', 'GET', '/meta'));
  const c = meta.customers.find((x) => x.email === 'new@buyer.example');
  const id = ok(await call('admin', 'POST', '/orders', order({ customer_id: c.id, components: [] })), 201).id;
  const { password } = ok(await call('admin', 'POST', `/users/${c.id}/password`));
  assert.ok(ok(await call('admin', 'GET', `/orders/${id}`)).history.some((h) => /reset the password/.test(h.text)));
  assert.equal(await login('new@buyer.example', 'Buyer2026'), undefined);
  T.buyer = await login('new@buyer.example', password);
  assert.ok(ok(await call('buyer', 'GET', '/notifications')).rows.some((n) => n.title === 'Your password was reset'));
});

test('two gateways: each account signs in through its own', async () => {
  const enter = (email, password, portal) => call(null, 'POST', '/auth/login', { email, password, portal });
  ok(await enter('admin@soms.demo', 'Admin@2026', 'staff'));
  ok(await enter('employee@soms.demo', 'Employee@2026', 'staff'));
  ok(await enter('customer@soms.demo', 'Customer@2026', 'customer'));
  const a = await enter('customer@soms.demo', 'Customer@2026', 'staff'), b = await enter('admin@soms.demo', 'Admin@2026', 'customer');
  assert.deepEqual([a.status, a.body.portal, b.status, b.body.portal], [403, 'customer', 403, 'staff']);
  assert.equal((await enter('customer@soms.demo', 'wrong', 'staff')).status, 401, 'a wrong password does not reveal the account type');
});

test('customers place orders; price, priority and components stay with the company', async () => {
  const uno = ok(await call('customer', 'GET', '/products')).find((p) => p.name === 'Arduino Uno');
  assert.ok(uno.photo && !('parts' in uno));
  const base = { product_id: uno.id, colour: uno.colour, dimensions: uno.dimensions, specs: uno.specs, quantity: 4, due_date: iso(25) };
  const o = ok(await call('customer', 'POST', '/orders', { ...base, unit_price: 1, priority: 'Critical', customer_id: 999, employee_id: employeeId, components: [] }), 201);
  assert.match(o.id, /^CK-\d{4}-\d{4}$/);
  assert.deepEqual([o.customer_id, o.unit_price, o.priority, o.employee_name, o.stage, o.spec_status, o.placed_by], [customerId, uno.unit_price, 'Medium', null, 1, 'none', 'customer']);
  const full = ok(await call('admin', 'GET', `/orders/${o.id}`));
  assert.ok(full.components.length >= 4 && full.components.every((c) => c.required % 4 === 0), 'the catalogue parts are on the order');
  assert.equal(full.components.find((c) => /type B/.test(c.name)).reserved, 4, 'free stock is reserved at once');
  assert.ok(ok(await call('admin', 'GET', '/notifications')).rows.some((n) => n.type === 'order_new' && n.link.includes(o.id)));
  const changed = ok(await call('customer', 'POST', '/orders', { ...base, specs: uno.specs.map((x) => (x.label === 'Clock speed' ? { ...x, value: '20 MHz' } : x)) }), 201);
  assert.equal(changed.unit_price, 0, 'a changed product is priced by the company');
  const seen = async (who) => ok(await call(who, 'GET', `/orders/${changed.id}`)).history.some((h) => /20 MHz instead of 16 MHz/.test(h.text));
  assert.deepEqual([await seen('admin'), await seen('customer')], [true, false]);
  const own = ok(await call('customer', 'POST', '/orders', { product_name: 'Fan controller', category: 'Industrial Control', specs: [], quantity: 2, due_date: iso(30) }), 201);
  assert.deepEqual([own.product_name, own.model], ['Fan controller', 'To be agreed']);
  assert.equal((await call('customer', 'POST', '/orders', { ...base, quantity: 0 })).status, 400);
  assert.equal((await call('customer', 'POST', '/orders', { ...base, due_date: iso(-3) })).status, 400);
  assert.equal((await call('customer', 'PATCH', `/orders/${o.id}`, {})).status, 403, 'customers ask for changes, they do not edit');
});

test('employees create orders, without seeing prices', async () => {
  const uno = ok(await call('employee', 'GET', '/products')).find((p) => p.name === 'Arduino Uno');
  assert.ok(!('unit_price' in uno) && uno.parts.length);
  const o = ok(await call('employee', 'POST', '/orders', order({ product_id: uno.id, employee_id: null, unit_price: 1 })), 201);
  assert.ok(!('unit_price' in o));
  assert.equal(ok(await call('admin', 'GET', `/orders/${o.id}`)).unit_price, 1240);
  assert.equal((await call('employee', 'GET', `/orders/${o.id}`)).status, 200, 'they keep access to an order they created');
});

test('nothing is built until the customer confirms the specification', async () => {
  const id = ok(await call('admin', 'POST', '/orders', order()), 201).id;
  const stage = (s, who = 'admin') => call(who, 'POST', `/orders/${id}/stage`, { stage: s });
  for (const s of [2, 3, 4]) assert.equal((await stage(s)).status, 409, `stage ${s} by hand`);
  assert.equal((await call('customer', 'POST', `/specs/order/${id}`)).status, 403);
  ok(await call('employee', 'POST', `/specs/order/${id}`, { message: 'Please check the voltage.' }), 201);
  assert.equal((await call('employee', 'POST', `/specs/order/${id}`)).status, 409, 'already with the customer');
  assert.equal((await stage(3)).status, 409);
  const first = await latestSpec(id);
  const decide = (who, rid, b) => call(who, 'POST', `/specs/${rid}/decision`, b);
  for (const who of ['admin', 'employee']) assert.equal((await decide(who, first.id, { decision: 'confirmed', confirmed: true })).status, 403, who);
  assert.equal((await decide('other', first.id, { decision: 'confirmed', confirmed: true })).status, 404);
  assert.equal((await decide('customer', first.id, { decision: 'confirmed' })).status, 400, 'needs the tick');
  assert.equal((await decide('customer', first.id, { decision: 'confirmed', confirmed: true, marks: { Voltage: 'differ' } })).status, 400, 'not with a line marked wrong');
  assert.equal((await decide('customer', first.id, { decision: 'changes' })).status, 400, 'needs a value or a comment');
  ok(await decide('customer', first.id, { decision: 'changes', marks: { Brand: 'match', Voltage: 'differ' }, wanted: { Voltage: '3.3 V' } }));

  const alert = ok(await call('employee', 'GET', '/mismatches')).open.find((m) => m.order_id === id);
  assert.deepEqual([alert.source, alert.items], ['specification', [{ label: 'Voltage', ordered: '5 V', found: '3.3 V' }]]);
  for (const who of ['admin', 'employee']) assert.ok(ok(await call(who, 'GET', '/notifications')).rows.some((n) => n.type === 'mismatch' && n.link.includes(id)), who);

  const corrected = async () => ok(await call('employee', 'GET', `/orders/${id}`)).spec.corrected;
  assert.equal(await corrected(), false);
  ok(await call('employee', 'PATCH', `/orders/${id}`, order({ specs: [{ label: 'Voltage', value: '3.3 V' }] })));
  assert.equal(await corrected(), true, 'the updated version can go out');
  ok(await call('employee', 'POST', `/specs/order/${id}`), 201);
  const second = await latestSpec(id);
  assert.deepEqual([second.round, second.rows.find(([l]) => l === 'Voltage')[1]], [2, '3.3 V']);
  assert.equal((await decide('customer', first.id, { decision: 'confirmed', confirmed: true })).status, 409, 'the old version is closed');
  ok(await decide('customer', second.id, { decision: 'confirmed', confirmed: true }));
  assert.equal(ok(await call('customer', 'GET', `/orders/${id}`)).stage, 3);
  assert.ok(!ok(await call('employee', 'GET', '/mismatches')).open.some((m) => m.order_id === id), 'the alert is settled');

  ok(await call('admin', 'PATCH', `/orders/${id}`, order({ specs: [{ label: 'Voltage', value: '12 V' }] })));
  const after = ok(await call('admin', 'GET', `/orders/${id}`));
  assert.deepEqual([after.stage, after.spec_status], [2, 'none'], 'a later change has to be confirmed again');
  assert.equal((await latestSpec(id)).status, 'withdrawn', 'the old answer is not shown as valid');
  assert.ok(!ok(await call('customer', 'GET', '/specs')).some((r) => r.order_id === id && r.status === 'confirmed'));
  await agreed(id);
  ok(await call('admin', 'PATCH', `/orders/${id}`, order({ specs: [{ label: 'Voltage', value: '12 V' }], unit_price: 99 })));
  assert.equal(ok(await call('admin', 'GET', `/orders/${id}`)).spec_status, 'none', 'a new price has to be confirmed too');
});

test('a wrong component stops production until the right one is checked', async () => {
  const id = ok(await call('admin', 'POST', '/orders', order()), 201).id;
  const check = (b) => call('employee', 'POST', `/orders/${id}/components/CMP-0021/check`, b);
  assert.equal((await check({ result: 'ok' })).status, 409, 'only after the specification is confirmed');
  await agreed(id);
  const start = () => call('employee', 'POST', `/orders/${id}/stage`, { stage: 4 });
  assert.match((await start()).body.error, /checked/);
  assert.equal((await check({ result: 'mismatch' })).status, 400, 'say what was found');
  ok(await check({ result: 'mismatch', found: '2 × 20 header', note: 'Wrong box' }));
  const o = ok(await call('admin', 'GET', `/orders/${id}`));
  assert.equal(o.alerts[0].items[0].found, '2 × 20 header');
  assert.equal((await start()).status, 409);
  assert.ok(!('alerts' in ok(await call('customer', 'GET', `/orders/${id}`))));
  ok(await check({ result: 'ok' }));
  assert.equal(ok(await call('admin', 'GET', `/orders/${id}`)).alerts.length, 0);
  ok(await start());
});

test('a refused product raises a mismatch alert that closes with the approval', async () => {
  const id = await built();
  const mine = async () => ok(await call('employee', 'GET', '/mismatches')).open.filter((m) => m.order_id === id);
  ok(await call('employee', 'POST', `/verifications/order/${id}`, upload({ model: 'TEST-2' })), 201);
  ok(await call('customer', 'POST', `/verifications/${(await latest(id)).id}/decision`, { decision: 'rejected', reason: 'Wrong product or model', comment: 'This is a TEST-2.', marks: { 'Model number': 'differ' } }));
  assert.deepEqual((await mine()).map((m) => [m.source, m.items[0].ordered, m.items[0].found]), [['product', 'TEST-1', 'TEST-2']]);
  ok(await call('employee', 'POST', `/verifications/order/${id}`, upload()), 201);
  ok(await call('customer', 'POST', `/verifications/${(await latest(id)).id}/decision`, { decision: 'approved', confirmed: true }));
  assert.equal((await mine()).length, 0);
});

test('admins keep the catalogue', async () => {
  const b = { name: 'Fan Speed Controller', brand: 'Kadamba', model: 'KFC-10', category: 'Industrial Control', specs: [{ label: 'Output', value: '24 V' }], unit_price: 500, parts: [{ id: 'CMP-0021', per: 2 }] };
  const p = ok(await call('admin', 'POST', '/products', b), 201);
  assert.equal((await call('admin', 'POST', '/products', b)).status, 409, 'same brand and model');
  const f = new FormData(); f.append('photos', new Blob([PHOTO], { type: 'image/jpeg' }), 'p.jpg');
  const photo = ok(await call('admin', 'POST', `/products/${p.id}/photo`, f)).photo;
  assert.equal((await fetch(API.replace('/api', '') + photo.url)).status, 200);
  const listed = async () => ok(await call('customer', 'GET', '/products')).some((x) => x.id === p.id);
  assert.equal(await listed(), true);
  const o = ok(await call('customer', 'POST', '/orders', { product_id: p.id, specs: b.specs, quantity: 3, due_date: iso(9) }), 201);
  assert.equal(ok(await call('admin', 'GET', `/orders/${o.id}`)).components[0].required, 6);
  ok(await call('admin', 'PATCH', `/products/${p.id}`, { ...b, active: false }));
  assert.equal(await listed(), false);
  assert.equal((await call('customer', 'POST', '/orders', { product_id: p.id, specs: b.specs, quantity: 3, due_date: iso(9) })).status, 400);
  ok(await call('admin', 'DELETE', `/products/${p.id}`));
  assert.equal(ok(await call('customer', 'GET', `/orders/${o.id}`)).product_name, 'Fan Speed Controller', 'existing orders stay');
});
