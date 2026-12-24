import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, db, get, getSettings } from './db.js';
import { DEMO, authenticate, can } from './auth.js';
import { openStream } from './notify.js';
import { serveFile, removeFiles } from './files.js';
import * as people from './people.js';
import { router as orders, tasks, deadlines, runReminders } from './orders.js';
import { router as inventory } from './inventory.js';
import { router as verification } from './verification.js';
import { router as specs } from './specs.js';
import { router as products } from './products.js';
import { router as mismatches } from './mismatches.js';
import { router as invoices } from './invoices.js';
import { analytics, dashboard, search } from './analytics.js';
import { allow } from './auth.js';
import { all } from './db.js';
import { CATEGORIES, COMPONENT_CATEGORIES, EMPLOYEE_PERMISSIONS, NOTIFICATION_TYPES, PRIORITIES, STAGES } from './rules.js';
import { seed } from './seed.js';

const PORT = Number(process.env.PORT) || 3000;
if (DEMO && !get('SELECT 1 AS x FROM users LIMIT 1')) await seed();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' });
  next();
});
app.use(express.json({ limit: '1mb' }));
app.use((req, _res, next) => { req.body ??= {}; next(); });

const api = express.Router();
api.get('/public', (_req, res) => res.json({ demo: DEMO, company: getSettings().company.name }));
api.get('/public/credits', (_req, res) => res.sendFile(path.join(ROOT, 'server/seed-images/credits.json')));
api.get('/files/:id', serveFile);
api.use('/auth', people.auth);
api.use(authenticate);
api.get('/stream', openStream);
api.get('/meta', (req, res) => {
  const { company, workflow } = getSettings();
  const staff = req.user.role !== 'customer';
  res.json({
    stages: STAGES, priorities: PRIORITIES, categories: CATEGORIES, componentCategories: COMPONENT_CATEGORIES, permissions: EMPLOYEE_PERMISSIONS, notificationTypes: NOTIFICATION_TYPES,
    company, workflow, demo: DEMO,
    employees: staff ? all("SELECT id, name, title FROM users WHERE role = 'employee' AND active = 1 ORDER BY name") : [],
    customers: can(req.user, 'create') ? all("SELECT id, name, company, email, phone FROM users WHERE role = 'customer' AND active = 1 ORDER BY name") : [],
  });
});
api.use('/me', people.me);
api.use('/users', people.users);
api.use('/notifications', people.notifications);
api.use('/feedback', people.feedback);
api.use('/settings', people.settings);
api.use('/dashboard', dashboard);
api.use('/analytics', analytics);
api.use('/search', search);
api.use('/orders', orders);
api.use('/tasks', tasks);
api.use('/specs', specs);
api.use('/products', products);
api.use('/mismatches', mismatches);
api.get('/deadlines', allow('admin', 'employee'), (req, res) => res.json(deadlines(req.user)));
api.use('/inventory', inventory);
api.use('/verifications', verification);
api.use('/invoices', invoices);
api.use((_req, res) => res.status(404).json({ error: 'Not found.' }));
app.use('/api', api);
orders.onDelete = removeFiles;

app.use((err, _req, res, _next) => {
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  if (status >= 500) console.error(err);
  if (res.headersSent) return res.end();
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server. Try again.' : err.message, ...err.extra });
});

if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite');
  const vite = await createServer({ root: ROOT, server: { middlewareMode: true, allowedHosts: true }, appType: 'spa' });
  app.use(vite.middlewares);
} else {
  const dist = path.join(ROOT, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) console.warn('No build found. Run "npm run build" first.');
  app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use(express.static(dist, { index: false }));
  app.use((_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const server = app.listen(PORT, '0.0.0.0', () => console.log(`ChipKart is running on http://localhost:${PORT}`));
runReminders();
const timer = setInterval(runReminders, 15 * 6e4);
for (const sig of ['SIGINT', 'SIGTERM'])
  process.on(sig, () => { clearInterval(timer); server.close(); server.closeAllConnections(); db.close(); process.exit(0); });
