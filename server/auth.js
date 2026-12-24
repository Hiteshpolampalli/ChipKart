import crypto from 'node:crypto';
import { all, fail, get, now, run } from './db.js';
import { EMPLOYEE_PERMISSIONS } from './rules.js';

export const DEMO = process.env.SOMS_DEMO !== '0';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}
export function checkPassword(password, stored) {
  const [, salt, hash] = stored.split('$');
  const a = Buffer.from(hash, 'hex');
  const b = crypto.scryptSync(String(password), Buffer.from(salt, 'hex'), 64);
  return crypto.timingSafeEqual(a, b);
}
export function passwordError(p) {
  if (typeof p !== 'string' || p.length < 8) return 'Use at least 8 characters.';
  if (!/[a-zA-Z]/.test(p) || !/[0-9]/.test(p)) return 'Use at least one letter and one number.';
  return null;
}
export const tempPassword = () => `Chip-${crypto.randomBytes(4).toString('hex')}7`;

export function publicUser(u) {
  if (!u) return null;
  const { password_hash, permissions, prefs, active, ...rest } = u;
  return { ...rest, active: !!active, permissions: JSON.parse(permissions || '{}'), prefs: JSON.parse(prefs || '{}') };
}

export function startSession(user, remember, agent = '') {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + (remember ? 30 * 864e5 : 12 * 36e5)).toISOString();
  run('DELETE FROM sessions WHERE expires_at < ?', now());
  run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen, agent) VALUES (?,?,?,?,?,?)',
    sha(token), user.id, now(), expires, now(), String(agent).slice(0, 200));
  run('UPDATE users SET last_login = ? WHERE id = ?', now(), user.id);
  return token;
}
export const endSession = (token) => run('DELETE FROM sessions WHERE token_hash = ?', sha(token));
export const endOtherSessions = (userId, token) =>
  run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', userId, token ? sha(token) : '').changes;
export const listSessions = (userId, token) =>
  all('SELECT token_hash, created_at, last_seen, expires_at, agent FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_seen DESC', userId, now())
    .map(({ token_hash, ...s }) => ({ ...s, current: token_hash === sha(token) }));

export function createReset(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  run('DELETE FROM password_resets WHERE user_id = ?', userId);
  run('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?,?,?)', sha(token), userId, new Date(Date.now() + 36e5).toISOString());
  return token;
}
export function takeReset(token) {
  const row = get('SELECT * FROM password_resets WHERE token_hash = ? AND used = 0 AND expires_at > ?', sha(String(token || '')), now());
  if (!row) fail(400, 'This reset link has expired or was already used. Request a new one.');
  run('UPDATE password_resets SET used = 1 WHERE token_hash = ?', row.token_hash);
  return row.user_id;
}

/** Logged so a proxy that drops the session shows up in the server output. The token itself is never logged. */
const refuse = (req, why, message) => { console.warn(`401 ${req.method} ${req.originalUrl.split('?')[0]}: ${why}`); fail(401, message); };

export function authenticate(req, _res, next) {
  // The app sends X-Session-Token, because proxies may strip Authorization. Bearer still works for scripts.
  const token = req.get('x-session-token') || (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!token) refuse(req, 'no session sent', 'Sign in to continue.');
  const row = get(
    'SELECT u.*, s.last_seen AS seen FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?',
    sha(token), now());
  if (!row) refuse(req, 'unknown or expired session', 'Your session has ended. Sign in again.');
  if (!row.active) fail(401, 'This account has been deactivated. Contact your administrator.');
  if (Date.now() - new Date(row.seen) > 6e4) run('UPDATE sessions SET last_seen = ? WHERE token_hash = ?', now(), sha(token));
  delete row.seen;
  req.token = token;
  req.user = publicUser(row);
  next();
}

export const allow = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) fail(403, 'Your role does not have access to this.');
  next();
};
export function can(user, permission) {
  if (user.role === 'admin') return true;
  return user.role === 'employee' && user.permissions[permission] !== false && permission in EMPLOYEE_PERMISSIONS && !!user.permissions[permission];
}
export function requirePermission(user, permission) {
  if (!can(user, permission)) fail(403, `You need the "${EMPLOYEE_PERMISSIONS[permission]}" permission. Ask an admin to enable it.`);
}

// --- Signed file links: images load through <img>, which cannot send an auth header.
const FILE_SECRET = (() => {
  const row = get("SELECT value FROM settings WHERE key = 'secret'");
  if (row) return JSON.parse(row.value).key;
  const key = crypto.randomBytes(32).toString('hex');
  run("INSERT INTO settings (key, value) VALUES ('secret', ?)", JSON.stringify({ key }));
  return key;
})();
const sign = (id, exp) => crypto.createHmac('sha256', FILE_SECRET).update(`${id}.${exp}`).digest('base64url').slice(0, 32);
export function fileUrl(id) {
  // Rounded to the day so the browser can cache the image between requests.
  const exp = (Math.floor(Date.now() / 864e5) + 2) * 864e5;
  return `/api/files/${id}?e=${exp}&s=${sign(id, exp)}`;
}
export function checkFileUrl(id, e, s) {
  const expected = Buffer.from(sign(id, e));
  const given = Buffer.from(String(s || ''));
  return Number(e) > Date.now() && expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

// --- Sign-in throttling
const attempts = new Map();
export function throttle(key, max = 8, windowMs = 10 * 6e4) {
  const t = Date.now();
  const hits = (attempts.get(key) || []).filter((x) => t - x < windowMs);
  if (hits.length >= max) fail(429, 'Too many attempts. Wait a few minutes and try again.');
  hits.push(t);
  attempts.set(key, hits);
}
export const clearThrottle = (key) => attempts.delete(key);
