import { Router } from 'express';
import PDFDocument from 'pdfkit';
import path from 'node:path';
import { ROOT, addDays, addHistory, all, fail, get, getSettings, nextInvoiceId, now, run, sayDate, today, tx } from './db.js';
import { allow } from './auth.js';
import { broadcast, notify } from './notify.js';
import { findOrder } from './orders.js';
import { date, money, str } from './validate.js';

const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** GST split: same state as the company means CGST + SGST, another state means IGST. */
export function taxLines(inv, company) {
  const a = company.gstin?.slice(0, 2), b = inv.bill_to.gstin?.slice(0, 2);
  if (!a || !b) return [{ label: `GST ${inv.tax_rate}%`, amount: inv.tax }];
  if (a !== b) return [{ label: `IGST ${inv.tax_rate}%`, amount: inv.tax }];
  const half = round(inv.tax / 2);
  return [{ label: `CGST ${inv.tax_rate / 2}%`, amount: half }, { label: `SGST ${inv.tax_rate / 2}%`, amount: round(inv.tax - half) }];
}
function present(i) {
  const inv = { ...i, bill_to: JSON.parse(i.bill_to), product: JSON.parse(i.product) };
  const { company } = getSettings();
  return { ...inv, status: inv.status === 'Unpaid' && inv.due_date < today() ? 'Overdue' : inv.status, tax_lines: taxLines(inv, company), company };
}
export function createInvoice(o, { unit_price, tax_rate, invoice_date, due_date, notes = '', status = 'Unpaid', paid_at = null }) {
  const c = get('SELECT * FROM users WHERE id = ?', o.customer_id);
  const subtotal = round(o.quantity * unit_price);
  const tax = round((subtotal * tax_rate) / 100);
  const id = nextInvoiceId(invoice_date);
  const specs = typeof o.specs === 'string' ? JSON.parse(o.specs) : o.specs;
  run('INSERT INTO invoices (id, order_id, customer_id, bill_to, product, quantity, unit_price, tax_rate, subtotal, tax, total, status, invoice_date, due_date, paid_at, notes, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, o.id, o.customer_id,
    JSON.stringify({ name: o.contact_name, company: c.company, email: o.contact_email, phone: o.contact_phone, address: c.address, gstin: c.gstin }),
    JSON.stringify({ name: o.product_name, brand: o.brand, model: o.model, category: o.category, specs: specs.slice(0, 4) }),
    o.quantity, unit_price, tax_rate, subtotal, tax, round(subtotal + tax), status, invoice_date, due_date, paid_at, notes, now());
  return id;
}
function find(id, user) {
  const i = get(`SELECT * FROM invoices WHERE id = ? ${user.role === 'customer' ? 'AND customer_id = ?' : ''}`, id, ...(user.role === 'customer' ? [user.id] : []));
  return present(i || fail(404, 'Invoice not found.'));
}

export const router = Router();
router.use(allow('admin', 'customer'));

router.get('/', (req, res) => {
  const mine = req.user.role === 'customer';
  res.json(all(`SELECT * FROM invoices ${mine ? 'WHERE customer_id = ?' : ''} ORDER BY invoice_date DESC, id DESC`, ...(mine ? [req.user.id] : [])).map(present).map(({ company, ...i }) => i));
});
router.get('/:id', (req, res) => res.json(find(req.params.id, req.user)));
router.post('/', allow('admin'), (req, res) => {
  const o = findOrder(req.body.order_id, req.user);
  if (o.invoice_id) fail(409, `${o.id} already has invoice ${o.invoice_id}.`);
  const { workflow } = getSettings();
  const invoice_date = date(req.body.invoice_date || today(), 'Invoice date');
  const v = {
    unit_price: money(req.body.unit_price, 'Unit price'),
    tax_rate: money(req.body.tax_rate ?? workflow.taxRate, 'Tax rate'),
    invoice_date,
    due_date: date(req.body.due_date || addDays(invoice_date, workflow.invoiceTermDays), 'Payment due date'),
    notes: str(req.body.notes, 'Notes', { max: 600, optional: true }),
  };
  if (v.unit_price <= 0) fail(400, 'Unit price must be more than zero.', { field: 'unit_price' });
  if (v.tax_rate > 100) fail(400, 'Tax rate cannot be more than 100%.', { field: 'tax_rate' });
  if (v.due_date < v.invoice_date) fail(400, 'Payment due date must be on or after the invoice date.', { field: 'due_date' });
  const id = tx(() => {
    const iid = createInvoice(o, v);
    run('UPDATE orders SET unit_price = ? WHERE id = ?', v.unit_price, o.id);
    addHistory(o.id, req.user, 'invoice', `Invoice ${iid} issued`);
    return iid;
  });
  notify(o.customer_id, { type: 'order_status', title: `Invoice ${id} for ${o.id}`, body: `Payment is due by ${sayDate(v.due_date)}.`, link: `/invoices/${id}` });
  broadcast('invoices');
  res.status(201).json(find(id, req.user));
});
router.patch('/:id', allow('admin'), (req, res) => {
  const i = find(req.params.id, req.user);
  const status = str(req.body.status, 'Payment status', { oneOf: ['Unpaid', 'Paid'] });
  run('UPDATE invoices SET status = ?, paid_at = ? WHERE id = ?', status, status === 'Paid' ? now() : null, i.id);
  addHistory(i.order_id, req.user, 'invoice', `Invoice ${i.id} marked ${status.toLowerCase()}`);
  broadcast('invoices');
  res.json(find(i.id, req.user));
});
router.get('/:id/pdf', (req, res) => {
  const i = find(req.params.id, req.user);
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${i.id}.pdf"` });
  renderPdf(i).pipe(res);
});

const inr = (n) => '₹' + new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const long = (d) => new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

export function renderPdf(i) {
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `Invoice ${i.id}`, Author: i.company.name } });
  for (const f of ['Regular', 'SemiBold', 'Heading']) doc.registerFont(f, path.join(ROOT, 'server/fonts', `Archivo-${f}.ttf`));
  const INK = '#302820', MUTED = '#6E5C4E', BROWN = '#49372B', LINE = '#DDCFBA', BEIGE = '#F5F0E8';
  const L = 48, R = 547, W = R - L;
  const text = (s, x, y, { font = 'Regular', size = 9.5, color = INK, ...o } = {}) => doc.font(font).fontSize(size).fillColor(color).text(String(s ?? ''), x, y, { lineGap: 2.5, ...o });
  const rule = (y, c = LINE) => doc.moveTo(L, y).lineTo(R, y).lineWidth(0.75).strokeColor(c).stroke();

  // Mark: the ChipKart chip in a cart, the same drawing as Mark in src/components/Brand.jsx
  doc.roundedRect(L, 48, 34, 34, 7).fill(BROWN);
  doc.save().translate(L, 48).scale(34 / 32).lineCap('round').lineJoin('round');
  doc.path('M5.4 8.6h2.9l2.9 11.9h12.6').lineWidth(2).stroke('#E8DCC8');
  doc.path('M14.6 9V6.6M18 9V6.6M21.4 9V6.6').lineWidth(1.6).stroke('#E8DCC8');
  doc.roundedRect(12, 8.8, 12, 8.7, 1.8).fill('#E8DCC8');
  doc.circle(13.2, 24.4, 1.9).fill('#E8DCC8').circle(21.8, 24.4, 1.9).fill('#E8DCC8').restore();
  text(i.company.name, L + 46, 48, { font: 'Heading', size: 14, color: BROWN });
  text(i.company.tagline, L + 46, 67, { size: 9, color: MUTED });
  text('Tax invoice', 340, 48, { font: 'Heading', size: 14, color: BROWN, width: R - 340, align: 'right' });
  text(i.id, 340, 67, { size: 9.5, color: INK, width: R - 340, align: 'right' });

  let y = 104;
  rule(y); y += 16;
  const colW = W / 3;
  const block = (x, title, lines, w = colW - 16) => {
    text(title, x, y, { size: 8.5, color: MUTED, width: w });
    let yy = y + 14;
    lines.filter(Boolean).forEach((l, n) => { text(l, x, yy, { font: n === 0 ? 'SemiBold' : 'Regular', size: 9.5, width: w }); yy = doc.y + 1; });
    return yy;
  };
  const b1 = block(L, 'From', [i.company.name, i.company.address, i.company.phone, i.company.email, i.company.gstin && `GSTIN ${i.company.gstin}`]);
  const b2 = block(L + colW, 'Bill to', [i.bill_to.company || i.bill_to.name, i.bill_to.company && i.bill_to.name, i.bill_to.address, i.bill_to.phone, i.bill_to.email, i.bill_to.gstin && `GSTIN ${i.bill_to.gstin}`]);
  let yy = y;
  for (const [k, v] of [['Invoice date', long(i.invoice_date)], ['Payment due', long(i.due_date)], ['Order ID', i.order_id], ['Payment status', i.status]]) {
    text(k, L + colW * 2, yy, { size: 9, color: MUTED });
    text(v, L + colW * 2, yy, { font: 'SemiBold', size: 9.5, width: colW, align: 'right' });
    yy += 17;
  }
  y = Math.max(b1, b2, yy) + 18;

  // Line items
  doc.rect(L, y, W, 24).fill(BEIGE);
  const cx = { item: L + 10, qty: 330, price: 382, amt: 462 };
  text('Product', cx.item, y + 7, { size: 8.5, color: MUTED });
  text('Quantity', cx.qty - 20, y + 7, { size: 8.5, color: MUTED, width: 50, align: 'right' });
  text('Unit price', cx.price, y + 7, { size: 8.5, color: MUTED, width: 70, align: 'right' });
  text('Amount', cx.amt, y + 7, { size: 8.5, color: MUTED, width: R - cx.amt - 10, align: 'right' });
  y += 36;
  text(i.product.name, cx.item, y, { font: 'SemiBold', size: 10.5, width: 250 });
  let py = doc.y + 1;
  text(`${i.product.brand}, model ${i.product.model}`, cx.item, py, { color: MUTED, width: 250 }); py = doc.y + 1;
  for (const s of i.product.specs) { text(`${s.label}: ${s.value}`, cx.item, py, { size: 8.5, color: MUTED, width: 250 }); py = doc.y; }
  text(new Intl.NumberFormat('en-IN').format(i.quantity), cx.qty - 20, y, { width: 50, align: 'right' });
  text(inr(i.unit_price), cx.price - 10, y, { width: 80, align: 'right' });
  text(inr(i.subtotal), cx.amt - 10, y, { width: R - cx.amt, align: 'right' });
  y = py + 14;
  rule(y); y += 14;

  const total = (k, v, strong) => {
    text(k, 340, y, { size: strong ? 11 : 9.5, font: strong ? 'SemiBold' : 'Regular', color: strong ? INK : MUTED });
    text(v, 420, y, { size: strong ? 13 : 9.5, font: strong ? 'Heading' : 'Regular', color: strong ? BROWN : INK, width: R - 430, align: 'right' });
    y += strong ? 24 : 18;
  };
  const top = y;
  total('Subtotal', inr(i.subtotal));
  for (const t of i.tax_lines) total(t.label, inr(t.amount));
  doc.moveTo(340, y).lineTo(R, y).lineWidth(0.75).strokeColor(LINE).stroke(); y += 10;
  total('Total', inr(i.total), true);
  const end = y;
  y = top;
  text('Payment details', L, y, { size: 8.5, color: MUTED });
  text(i.company.bank, L, y + 14, { width: 250 });
  if (i.notes) { text('Notes', L, doc.y + 10, { size: 8.5, color: MUTED }); text(i.notes, L, doc.y + 2, { width: 250 }); }
  y = Math.max(end, doc.y) + 20;
  if (i.status === 'Paid') {
    doc.roundedRect(R - 150, y, 150, 26, 6).lineWidth(1).strokeColor('#4C6A45').stroke();
    text(`Paid${i.paid_at ? ` on ${long(i.paid_at)}` : ''}`, R - 150, y + 8, { font: 'SemiBold', size: 9, color: '#4C6A45', width: 150, align: 'center' });
  }
  rule(770);
  text('Generated by ChipKart. This is a computer-generated invoice and needs no signature.', L, 778, { size: 8, color: MUTED, width: W, lineBreak: false });
  doc.end();
  return doc;
}
