import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import sharp from 'sharp';
import { UPLOAD_DIR, fail, get, now, run } from './db.js';
import { checkFileUrl, fileUrl } from './auth.js';

export const MAX_PHOTOS = 8;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: MAX_PHOTOS } }).array('photos', MAX_PHOTOS);

export function receivePhotos(req, res, next) {
  upload(req, res, (e) => {
    if (!e) return next();
    e.status = 400;
    e.message = e.code === 'LIMIT_FILE_SIZE' ? 'Each photo can be at most 15 MB.' : e.code === 'LIMIT_UNEXPECTED_FILE' || e.code === 'LIMIT_FILE_COUNT' ? `Upload at most ${MAX_PHOTOS} photos at a time.` : 'The photos could not be read.';
    next(e);
  });
}

/** Decodes the picture (so only real images get in), fixes rotation, strips location metadata, stores full size + thumbnail. */
export async function processPhoto(buffer, originalName) {
  let img;
  try {
    const meta = await sharp(buffer).metadata();
    if (!['jpeg', 'png', 'webp', 'heif', 'avif'].includes(meta.format)) throw new Error('format');
    img = sharp(buffer).rotate().flatten({ background: '#ffffff' });
    const id = crypto.randomBytes(12).toString('hex');
    const full = await img.clone().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
    const thumb = await img.clone().resize({ width: 520, height: 390, fit: 'cover' }).jpeg({ quality: 78, mozjpeg: true }).toBuffer();
    return { id, full, thumb, name: path.basename(String(originalName)).slice(0, 160) };
  } catch {
    fail(400, `"${originalName}" is not a photo we can read. Use JPG, PNG or WebP.`);
  }
}
export function savePhoto(p, orderId, at = now()) {
  fs.writeFileSync(path.join(UPLOAD_DIR, `${p.id}.jpg`), p.full);
  fs.writeFileSync(path.join(UPLOAD_DIR, `${p.id}.t.jpg`), p.thumb);
  run('INSERT INTO files (id, order_id, original_name, mime, size, stored_as, created_at) VALUES (?,?,?,?,?,?,?)', p.id, orderId, p.name, 'image/jpeg', p.full.length, `${p.id}.jpg`, at);
  return p.id;
}
export function removeFiles(rows) {
  for (const f of rows) for (const n of [f.stored_as, f.stored_as.replace('.jpg', '.t.jpg')]) fs.rm(path.join(UPLOAD_DIR, n), { force: true }, () => {});
}
export const photoLinks = (id) => ({ url: fileUrl(id), thumb: `${fileUrl(id)}&t=1` });

export function serveFile(req, res) {
  const { id } = req.params;
  if (!/^[a-f0-9]{24}$/.test(id) || !checkFileUrl(id, req.query.e, req.query.s)) fail(403, 'This image link has expired. Reload the page.');
  if (!get('SELECT 1 AS x FROM files WHERE id = ?', id)) fail(404, 'Image not found.');
  res.set({ 'Cache-Control': 'private, max-age=86400', 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff' });
  res.sendFile(path.join(UPLOAD_DIR, `${id}${req.query.t ? '.t' : ''}.jpg`), { dotfiles: 'allow' });
}
