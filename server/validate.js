import { fail as stop } from './db.js';

/** Which form field a label belongs to, so the form can mark the right input. */
const FIELDS = {
  'Actual model number': 'model', 'Actual colour': 'colour', 'Actual dimensions': 'dimensions', 'Product description': 'description', 'Additional notes': 'notes',
  Address: 'address', 'What you found': 'found', 'Approval window': 'approvalDays', Brand: 'brand', Category: 'category', Colour: 'colour', Comment: 'comment', Company: 'company', 'Company name': 'name', 'Component name': 'name',
  'Contact name': 'contact_name', 'Contact phone': 'contact_phone', 'Customer requirements': 'requirements', 'Default tax rate': 'taxRate', Department: 'department', Dimensions: 'dimensions', 'Due date': 'due_date',
  'Expected completion date': 'production_due', 'Expected delivery date': 'due_date', 'Full name': 'name', 'Invoice date': 'invoice_date', 'Job title': 'title', Message: 'text', 'Model number': 'model', Note: 'note', Notes: 'notes',
  'Opening quantity': 'on_hand', 'Order date': 'order_date', 'Payment details': 'bank', 'Payment terms': 'invoiceTermDays', Phone: 'phone', Priority: 'priority', 'Product category': 'category', 'Product name': 'product_name',
  Progress: 'progress', Quantity: 'quantity', Reason: 'reason', 'Rejection reason': 'reason', 'Reminder lead time': 'reminderDays', 'Reorder level': 'reorder_level', Response: 'response', 'Store location': 'location', Suggestions: 'suggestions',
  Supplier: 'supplier', Tagline: 'tagline', Task: 'title', 'Tax rate': 'tax_rate', 'The changes you need': 'comment', 'Tracking reference': 'tracking', 'Unit cost': 'unit_cost', 'Unit price': 'unit_price', Website: 'website',
  'What failed': 'note', 'What is wrong with the product': 'comment', 'Your feedback': 'text', 'Email address': 'email',
};
const fail = (label, message, extra) => stop(400, message, extra || (FIELDS[label] ? { field: FIELDS[label] } : undefined));

/** "Colour", "Colour and Pins", "Colour, Pins and USB" */
export const listText = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0] || '');

export function str(v, label, { max = 2000, optional = false, oneOf, min = 1 } = {}) {
  const s = v == null ? '' : String(v).trim();
  if (!s) {
    if (optional) return '';
    fail(label, `${label} is required.`);
  }
  if (s.length < min) fail(label, `${label} needs at least ${min} characters.`);
  if (s.length > max) fail(label, `${label} can be at most ${max} characters.`);
  if (oneOf && !oneOf.includes(s)) fail(label, `${label} is not a valid choice.`);
  return s;
}
export function int(v, label, { min = 0, max = 1e7 } = {}) {
  const n = Number(v);
  if (v === '' || v == null || !Number.isInteger(n)) fail(label, `${label} must be a whole number.`);
  if (n < min) fail(label, `${label} must be at least ${min}.`);
  if (n > max) fail(label, `${label} is too large.`);
  return n;
}
export function money(v, label) {
  const n = Number(v);
  if (v === '' || v == null || !Number.isFinite(n) || n < 0 || n > 1e9) fail(label, `${label} must be a valid amount.`);
  return Math.round(n * 100) / 100;
}
export function date(v, label, { optional = false } = {}) {
  if (!v && optional) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) || Number.isNaN(Date.parse(v))) fail(label, `${label} must be a valid date.`);
  return v;
}
export function email(v) {
  const s = str(v, 'Email address', { max: 160 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) fail('Email address', 'Enter a valid email address.', { field: 'email' });
  return s;
}
/** [{ label, value }] rows, blank rows dropped. */
export function specRows(v, { requireValue = true } = {}) {
  let rows = v;
  if (typeof v === 'string') {
    try { rows = JSON.parse(v); } catch { fail('Specifications', 'Specifications could not be read.'); }
  }
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r) => ({ label: String(r?.label || '').trim().slice(0, 80), value: String(r?.value || '').trim().slice(0, 300) }))
    .filter((r) => r.label && (r.value || !requireValue))
    .slice(0, 30);
}
