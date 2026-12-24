import { Router } from 'express';
import { addHistory, all, fail, get, getSettings, now, run, saveSettings } from './db.js';
import { DEMO, allow, authenticate, checkPassword, clearThrottle, createReset, endOtherSessions, endSession, hashPassword, listSessions, passwordError, publicUser, startSession, takeReset, tempPassword, throttle } from './auth.js';
import { adminIds, broadcast, notify } from './notify.js';
import { findOrder } from './orders.js';
import { EMPLOYEE_PERMISSIONS, NOTIFICATION_TYPES } from './rules.js';
import { addSampleOrders } from './seed.js';
import { email, int, money, str } from './validate.js';

const byId = (id) => get('SELECT * FROM users WHERE id = ?', Number(id));

// --- Authentication
export const auth = Router();
auth.post('/login', (req, res) => {
  const mail = email(req.body.email);
  const key = `login:${mail}:${req.ip}`;
  throttle(key);
  const u = get('SELECT * FROM users WHERE email = ?', mail);
  if (!u || !checkPassword(req.body.password || '', u.password_hash)) fail(401, 'Email or password is incorrect.');
  if (!u.active) fail(403, 'This account has been deactivated. Contact your administrator.');
  // Each gateway only opens for its own accounts.
  if (req.body.portal === 'staff' && u.role === 'customer') fail(403, 'This is a customer account. Sign in through the Customer Portal.', { portal: 'customer' });
  if (req.body.portal === 'customer' && u.role !== 'customer') fail(403, 'This is a staff account. Sign in through the Admin / Employee Portal.', { portal: 'staff' });
  clearThrottle(key);
  res.json({ token: startSession(u, !!req.body.remember, req.headers['user-agent']), user: publicUser(byId(u.id)) });
});
auth.post('/register', async (req, res) => {
  throttle(`register:${req.ip}`, 20);
  const v = { name: str(req.body.name, 'Full name', { max: 120 }), email: email(req.body.email), company: str(req.body.company, 'Company', { max: 140, optional: true }), phone: str(req.body.phone, 'Phone', { max: 40 }) };
  const bad = passwordError(req.body.password);
  if (bad) fail(400, bad, { field: 'password' });
  if (get('SELECT 1 AS x FROM users WHERE email = ?', v.email)) fail(409, 'An account with this email already exists. Sign in instead.', { field: 'email' });
  // Self-registration can only ever create a customer.
  const r = run("INSERT INTO users (role, name, email, company, phone, password_hash, created_at) VALUES ('customer',?,?,?,?,?,?)", v.name, v.email, v.company, v.phone, hashPassword(req.body.password), now());
  const u = byId(r.lastInsertRowid);
  if (DEMO) await addSampleOrders(u.id).catch((e) => console.error('Sample orders were not added:', e));
  notify(adminIds(), { type: 'account', title: 'New customer registered', body: `${v.name}${v.company ? `, ${v.company}` : ''} created an account.`, link: `/customers?open=${u.id}` });
  broadcast('users');
  res.status(201).json({ token: startSession(u, false, req.headers['user-agent']), user: publicUser(u) });
});
auth.post('/forgot', (req, res) => {
  const mail = email(req.body.email);
  throttle(`forgot:${req.ip}`, 10);
  const u = get('SELECT * FROM users WHERE email = ? AND active = 1', mail);
  let demoLink = null;
  if (u) {
    const token = createReset(u.id);
    // No mail service is connected: admins are told, and in demo mode the link is shown on screen.
    notify(adminIds(), { type: 'account', title: 'Password reset requested', body: `${u.name} (${u.email}) asked to reset their password. You can issue a temporary one from Settings.`, link: '/settings/users' });
    if (DEMO) demoLink = `/reset?token=${token}`;
  }
  res.json({ ok: true, demoLink });
});
auth.post('/reset', (req, res) => {
  const bad = passwordError(req.body.password);
  if (bad) fail(400, bad, { field: 'password' });
  const id = takeReset(req.body.token);
  run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(req.body.password), id);
  endOtherSessions(id);
  res.json({ ok: true });
});
auth.get('/me', authenticate, (req, res) => res.json(req.user));
auth.post('/logout', authenticate, (req, res) => { endSession(req.token); res.json({ ok: true }); });

// --- Own account
export const me = Router();
me.patch('/', (req, res) => {
  const b = req.body;
  const v = { name: str(b.name, 'Full name', { max: 120 }), email: email(b.email), phone: str(b.phone, 'Phone', { max: 40, optional: true }) };
  if (get('SELECT 1 AS x FROM users WHERE email = ? AND id != ?', v.email, req.user.id)) fail(409, 'Another account already uses this email.', { field: 'email' });
  if (req.user.role === 'customer') {
    v.company = str(b.company, 'Company', { max: 140, optional: true });
    v.address = str(b.address, 'Address', { max: 400, optional: true });
    v.gstin = gstin(b.gstin);
  }
  const k = Object.keys(v);
  run(`UPDATE users SET ${k.map((x) => `${x} = ?`).join(', ')} WHERE id = ?`, ...Object.values(v), req.user.id);
  broadcast('users');
  res.json(publicUser(byId(req.user.id)));
});
me.patch('/prefs', (req, res) => {
  const prefs = { ...req.user.prefs };
  if (['beige', 'espresso', 'system'].includes(req.body.theme)) prefs.theme = req.body.theme;
  if (['comfortable', 'compact'].includes(req.body.density)) prefs.density = req.body.density;
  if (req.body.notify && typeof req.body.notify === 'object') {
    prefs.notify = { ...prefs.notify };
    for (const [k, v] of Object.entries(req.body.notify)) if (k in NOTIFICATION_TYPES) prefs.notify[k] = !!v;
  }
  run('UPDATE users SET prefs = ? WHERE id = ?', JSON.stringify(prefs), req.user.id);
  res.json(publicUser(byId(req.user.id)));
});
me.post('/password', (req, res) => {
  const u = byId(req.user.id);
  throttle(`pw:${u.id}`, 8);
  if (!checkPassword(req.body.current || '', u.password_hash)) fail(400, 'Your current password is incorrect.', { field: 'current' });
  const bad = passwordError(req.body.password);
  if (bad) fail(400, bad, { field: 'password' });
  run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(req.body.password), u.id);
  res.json({ ok: true, ended: endOtherSessions(u.id, req.token) });
});
me.get('/sessions', (req, res) => res.json(listSessions(req.user.id, req.token)));
me.post('/sessions/end-others', (req, res) => res.json({ ended: endOtherSessions(req.user.id, req.token) }));

function gstin(v) {
  const s = str(v, 'GSTIN', { max: 15, optional: true }).toUpperCase();
  if (s && !/^\d{2}[A-Z0-9]{13}$/.test(s)) fail(400, 'GSTIN has 15 characters and starts with the two-digit state code.', { field: 'gstin' });
  return s;
}

// --- User management (admin)
export const users = Router();
users.use(allow('admin'));
users.get('/', (req, res) => {
  const role = ['admin', 'employee', 'customer'].includes(req.query.role) ? req.query.role : null;
  res.json(all(`SELECT u.*,
      (SELECT COUNT(*) FROM orders o WHERE o.customer_id = u.id OR o.employee_id = u.id) AS orders,
      (SELECT COUNT(*) FROM orders o WHERE (o.customer_id = u.id OR o.employee_id = u.id) AND o.stage < 9) AS open_orders,
      (SELECT COUNT(*) FROM orders o WHERE o.employee_id = u.id AND o.stage < 8 AND o.due_date < date('now','localtime')) AS late_orders,
      (SELECT COUNT(*) FROM tasks t WHERE t.employee_id = u.id AND t.done = 0) AS open_tasks,
      (SELECT COALESCE(SUM(total),0) FROM invoices i WHERE i.customer_id = u.id) AS invoiced,
      (SELECT COALESCE(SUM(total),0) FROM invoices i WHERE i.customer_id = u.id AND i.status = 'Unpaid') AS outstanding,
      (SELECT ROUND(AVG(overall),1) FROM feedback f WHERE f.customer_id = u.id) AS rating
    FROM users u ${role ? 'WHERE role = ?' : ''} ORDER BY u.active DESC, u.name`, ...(role ? [role] : [])).map(publicUser));
});
function readUser(b, role) {
  const v = { name: str(b.name, 'Full name', { max: 120 }), email: email(b.email), phone: str(b.phone, 'Phone', { max: 40, optional: true }) };
  if (role === 'customer') Object.assign(v, { company: str(b.company, 'Company', { max: 140, optional: true }), address: str(b.address, 'Address', { max: 400, optional: true }), gstin: gstin(b.gstin) });
  else Object.assign(v, { title: str(b.title, 'Job title', { max: 100, optional: true }), department: str(b.department, 'Department', { max: 100, optional: true }) });
  if (role === 'employee') v.permissions = JSON.stringify(Object.fromEntries(Object.keys(EMPLOYEE_PERMISSIONS).map((k) => [k, !!b.permissions?.[k]])));
  return v;
}
users.post('/', (req, res) => {
  const role = str(req.body.role, 'Role', { oneOf: ['admin', 'employee', 'customer'] });
  const v = readUser(req.body, role);
  if (get('SELECT 1 AS x FROM users WHERE email = ?', v.email)) fail(409, 'An account with this email already exists.', { field: 'email' });
  const password = tempPassword();
  const k = Object.keys(v);
  const r = run(`INSERT INTO users (role, password_hash, created_at, ${k.join(',')}) VALUES (?,?,?,${k.map(() => '?').join(',')})`, role, hashPassword(password), now(), ...Object.values(v));
  broadcast('users');
  res.status(201).json({ user: publicUser(byId(r.lastInsertRowid)), password });
});
users.patch('/:id', (req, res) => {
  const u = byId(req.params.id) || fail(404, 'User not found.');
  const v = readUser(req.body, u.role);
  if (get('SELECT 1 AS x FROM users WHERE email = ? AND id != ?', v.email, u.id)) fail(409, 'Another account already uses this email.', { field: 'email' });
  const k = Object.keys(v);
  run(`UPDATE users SET ${k.map((x) => `${x} = ?`).join(', ')} WHERE id = ?`, ...Object.values(v), u.id);
  broadcast('users');
  res.json(publicUser(byId(u.id)));
});
users.post('/:id/active', (req, res) => {
  const u = byId(req.params.id) || fail(404, 'User not found.');
  if (u.id === req.user.id) fail(409, 'You cannot deactivate your own account.');
  const active = req.body.active ? 1 : 0;
  run('UPDATE users SET active = ? WHERE id = ?', active, u.id);
  if (!active) endOtherSessions(u.id);
  broadcast('users');
  res.json(publicUser(byId(u.id)));
});
users.post('/:id/password', (req, res) => {
  const u = byId(req.params.id) || fail(404, 'User not found.');
  if (u.id === req.user.id) fail(409, 'Change your own password from the Security tab.');
  const password = tempPassword();
  run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), u.id);
  endOtherSessions(u.id);
  notify(u.id, { type: 'account', title: 'Your password was reset', body: `${req.user.name} issued a temporary password. Change it now so that only you can sign in.`, link: u.role === 'admin' ? '/settings/security' : '/profile/security' });
  // Whoever holds a temporary password can sign in as the customer, so leave a visible trace next to any open decision.
  if (u.role === 'customer')
    for (const o of all("SELECT id FROM orders WHERE customer_id = ? AND stage < 8", u.id)) addHistory(o.id, req.user, 'edit', `${req.user.name} reset the password of ${u.name}’s account`);
  res.json({ password });
});
users.delete('/:id', (req, res) => {
  const u = byId(req.params.id) || fail(404, 'User not found.');
  if (u.id === req.user.id) fail(409, 'You cannot delete your own account.');
  try {
    run('DELETE FROM users WHERE id = ?', u.id);
  } catch (e) {
    if (String(e.code).startsWith('SQLITE_CONSTRAINT')) fail(409, `${u.name} is linked to orders or records. Deactivate the account instead, and the history stays intact.`);
    throw e;
  }
  broadcast('users');
  res.json({ ok: true });
});

// --- Notifications
export const notifications = Router();
notifications.get('/', (req, res) => {
  res.json({ unread: get('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read = 0', req.user.id).n, rows: all('SELECT id, type, title, body, link, read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 200', req.user.id) });
});
notifications.post('/read', (req, res) => {
  if (req.body.all) run('UPDATE notifications SET read = 1 WHERE user_id = ?', req.user.id);
  else run('UPDATE notifications SET read = ? WHERE id = ? AND user_id = ?', req.body.read === false ? 0 : 1, Number(req.body.id), req.user.id);
  res.json({ ok: true });
});
notifications.delete('/', (req, res) => {
  res.json({ removed: run('DELETE FROM notifications WHERE user_id = ? AND read = 1', req.user.id).changes });
});

// --- Feedback
export const feedback = Router();
const FB = 'SELECT f.*, o.product_name, o.model, u.name AS customer_name, u.company AS customer_company FROM feedback f JOIN orders o ON o.id = f.order_id JOIN users u ON u.id = f.customer_id';
feedback.use(allow('admin', 'customer'));
feedback.get('/', (req, res) => {
  const mine = req.user.role === 'customer';
  const out = { rows: all(`${FB} ${mine ? 'WHERE f.customer_id = ?' : ''} ORDER BY f.created_at DESC`, ...(mine ? [req.user.id] : [])) };
  if (mine) out.open = all('SELECT id, product_name, model, delivered_at FROM orders WHERE customer_id = ? AND stage = 9 AND id NOT IN (SELECT order_id FROM feedback) ORDER BY delivered_at DESC', req.user.id);
  res.json(out);
});
feedback.post('/', allow('customer'), (req, res) => {
  const o = findOrder(req.body.order_id, req.user);
  if (o.stage !== 9) fail(409, 'You can review an order once it has been delivered.');
  if (get('SELECT 1 AS x FROM feedback WHERE order_id = ?', o.id)) fail(409, 'You already reviewed this order.');
  const r = (k, l) => int(req.body[k], l, { min: 1, max: 5 });
  const v = [r('overall', 'Overall rating'), r('quality', 'Product quality rating'), r('delivery', 'Delivery rating'), str(req.body.text, 'Your feedback'), str(req.body.suggestions, 'Suggestions', { optional: true })];
  run('INSERT INTO feedback (order_id, customer_id, overall, quality, delivery, text, suggestions, created_at) VALUES (?,?,?,?,?,?,?,?)', o.id, req.user.id, ...v, now());
  notify([...adminIds(), o.employee_id], { type: 'feedback', title: `${o.customer_name} rated ${o.id} ${v[0]} out of 5`, body: v[3], link: `/orders/${o.id}` });
  broadcast('feedback');
  res.status(201).json({ ok: true });
});
feedback.post('/:id/response', allow('admin'), (req, res) => {
  const f = get('SELECT * FROM feedback WHERE id = ?', Number(req.params.id)) || fail(404, 'Feedback not found.');
  run('UPDATE feedback SET response = ?, responded_name = ?, responded_at = ? WHERE id = ?', str(req.body.response, 'Response'), req.user.name, now(), f.id);
  notify(f.customer_id, { type: 'feedback', title: `Reply to your feedback on ${f.order_id}`, body: req.body.response, link: '/feedback' });
  broadcast('feedback');
  res.json({ ok: true });
});

// --- Settings
export const settings = Router();
settings.get('/', (_req, res) => { const { company, workflow } = getSettings(); res.json({ company, workflow }); });
settings.put('/company', allow('admin'), (req, res) => {
  const b = req.body;
  saveSettings('company', {
    name: str(b.name, 'Company name', { max: 140 }), tagline: str(b.tagline, 'Tagline', { max: 140, optional: true }), address: str(b.address, 'Address', { max: 400 }),
    email: email(b.email), phone: str(b.phone, 'Phone', { max: 40 }), website: str(b.website, 'Website', { max: 140, optional: true }), gstin: gstin(b.gstin), bank: str(b.bank, 'Payment details', { max: 400, optional: true }),
  });
  broadcast('settings');
  res.json(getSettings().company);
});
settings.put('/workflow', allow('admin'), (req, res) => {
  const b = req.body;
  const taxRate = money(b.taxRate, 'Default tax rate');
  if (taxRate > 100) fail(400, 'Tax rate cannot be more than 100%.', { field: 'taxRate' });
  saveSettings('workflow', { autoAdvance: !!b.autoAdvance, approvalDays: int(b.approvalDays, 'Approval window', { min: 1, max: 60 }), reminderDays: int(b.reminderDays, 'Reminder lead time', { min: 0, max: 30 }), taxRate, invoiceTermDays: int(b.invoiceTermDays, 'Payment terms', { min: 0, max: 180 }) });
  broadcast('settings');
  res.json(getSettings().workflow);
});

