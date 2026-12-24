// Product catalogue: what customers can pick when they place an order, and what staff can start an order from.
import { Router } from 'express';
import { all, fail, get, now, run } from './db.js';
import { allow } from './auth.js';
import { broadcast } from './notify.js';
import { photoLinks, processPhoto, receivePhotos, removeFiles, savePhoto } from './files.js';
import { CATEGORIES } from './rules.js';
import { int, money, specRows, str } from './validate.js';

function present(p, user) {
  const out = { ...p, specs: JSON.parse(p.specs), parts: JSON.parse(p.parts), photo: p.photo ? photoLinks(p.photo) : null, active: !!p.active };
  if (user.role === 'customer') delete out.parts;
  else out.parts = out.parts.map((x) => ({ ...x, name: get('SELECT name FROM components WHERE id = ?', x.id)?.name })).filter((x) => x.name);
  if (user.role === 'employee') delete out.unit_price;
  return out;
}
const find = (id) => get('SELECT * FROM products WHERE id = ?', Number(id)) || fail(404, 'Product not found.');

function read(b) {
  const seen = new Set();
  const parts = (Array.isArray(b.parts) ? b.parts : []).filter((x) => x?.id).map((x) => {
    const c = get('SELECT id, name FROM components WHERE id = ?', x.id) || fail(400, 'One of the components no longer exists.');
    if (seen.has(c.id)) fail(400, `${c.name} is listed twice. Combine the quantities.`);
    seen.add(c.id);
    return { id: c.id, per: int(x.per, `Quantity of ${c.name}`, { min: 1, max: 10000 }) };
  });
  return {
    name: str(b.name, 'Product name', { max: 140 }), brand: str(b.brand, 'Brand', { max: 80 }), model: str(b.model, 'Model number', { max: 80 }), category: str(b.category, 'Product category', { oneOf: CATEGORIES }),
    colour: str(b.colour, 'Colour', { max: 80, optional: true }), dimensions: str(b.dimensions, 'Dimensions', { max: 120, optional: true }),
    specs: JSON.stringify(specRows(b.specs)), unit_price: money(b.unit_price || 0, 'Unit price'), parts: JSON.stringify(parts), active: b.active === false ? 0 : 1,
  };
}

export const router = Router();
router.get('/', (req, res) => res.json(all(`SELECT * FROM products ${req.user.role === 'admin' ? '' : 'WHERE active = 1'} ORDER BY category, name`).map((p) => present(p, req.user))));
router.post('/', allow('admin'), (req, res) => {
  const v = read(req.body);
  if (get('SELECT 1 AS x FROM products WHERE brand = ? COLLATE NOCASE AND model = ? COLLATE NOCASE', v.brand, v.model)) fail(409, `${v.brand} ${v.model} is already in the catalogue.`, { field: 'model' });
  const k = Object.keys(v);
  const r = run(`INSERT INTO products (${k.join(',')}, created_at, updated_at) VALUES (${k.map(() => '?').join(',')}, ?, ?)`, ...Object.values(v), now(), now());
  broadcast('products');
  res.status(201).json(present(find(r.lastInsertRowid), req.user));
});
router.patch('/:id', allow('admin'), (req, res) => {
  const p = find(req.params.id);
  const v = read(req.body);
  if (get('SELECT 1 AS x FROM products WHERE brand = ? COLLATE NOCASE AND model = ? COLLATE NOCASE AND id != ?', v.brand, v.model, p.id)) fail(409, `${v.brand} ${v.model} is already in the catalogue.`, { field: 'model' });
  run(`UPDATE products SET ${Object.keys(v).map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...Object.values(v), now(), p.id);
  broadcast('products');
  res.json(present(find(p.id), req.user));
});
function dropPhoto(fileId) {
  const f = get('SELECT stored_as FROM files WHERE id = ?', fileId);
  run('DELETE FROM files WHERE id = ?', fileId);
  if (f) removeFiles([f]);
}
router.post('/:id/photo', allow('admin'), receivePhotos, async (req, res) => {
  const p = find(req.params.id);
  if (!req.files?.length) fail(400, 'Choose a photo.');
  const id = savePhoto(await processPhoto(req.files[0].buffer, req.files[0].originalname), null);
  run('UPDATE products SET photo = ?, updated_at = ? WHERE id = ?', id, now(), p.id);
  if (p.photo) dropPhoto(p.photo);
  broadcast('products');
  res.json(present(find(p.id), req.user));
});
router.delete('/:id', allow('admin'), (req, res) => {
  const p = find(req.params.id);
  run('DELETE FROM products WHERE id = ?', p.id);
  if (p.photo) dropPhoto(p.photo);
  broadcast('products');
  res.json({ ok: true });
});
