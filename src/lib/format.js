const toDate = (d) => new Date(typeof d === 'string' && d.length === 10 ? `${d}T12:00:00` : d);
export const day = (d) => (d ? toDate(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not set');
export const dayShort = (d) => (d ? toDate(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Not set');
export const dateTime = (d) => (d ? toDate(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const plusDays = (d, n) => { const x = toDate(d); x.setDate(x.getDate() + n); return isoDay(x); };
export const daysUntil = (d) => Math.round((toDate(d.slice(0, 10)) - toDate(isoDay())) / 864e5);
export function ago(d) {
  const s = (Date.now() - toDate(d)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) { const n = Math.floor(s / 86400); return n === 1 ? 'yesterday' : `${n} days ago`; }
  return dayShort(d);
}
export function dueText(days) {
  if (days == null) return '';
  if (days < 0) return `${-days} day${days === -1 ? '' : 's'} late`;
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}
const nf = new Intl.NumberFormat('en-IN');
export const num = (n) => nf.format(n ?? 0);
export const inr = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 }).format(n || 0);
export const inrRound = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);
export function inrShort(n) {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(1).replace(/\.0$/, '')} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1).replace(/\.0$/, '')} L`;
  if (n >= 1e3) return `₹${Math.round(n / 1e3)}K`;
  return `₹${Math.round(n || 0)}`;
}
export const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
export const initials = (name = '') => {
  const words = name.replace(/^(Dr|Mr|Ms|Mrs)\.?\s+/i, '').split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '').slice(0, 2)).toUpperCase();
};
export const qs = (o) => { const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)); return p.size ? `?${p}` : ''; };

export const VSTATUS = {
  none: { label: 'Not submitted', tone: 'plain' },
  pending: { label: 'Awaiting customer', tone: 'warn' },
  approved: { label: 'Customer approved', tone: 'ok' },
  rejected: { label: 'Customer rejected', tone: 'bad' },
  modification: { label: 'Changes requested', tone: 'brown' },
  withdrawn: { label: 'Withdrawn', tone: 'plain' },
};
export const SPEC_STATUS = {
  none: { label: 'Not sent yet', mine: 'In preparation', tone: 'plain' },
  pending: { label: 'Awaiting confirmation', tone: 'warn' },
  confirmed: { label: 'Confirmed', tone: 'ok' },
  changes: { label: 'Corrections needed', mine: 'Corrections requested', tone: 'bad' },
  withdrawn: { label: 'Withdrawn', mine: 'Being updated', tone: 'plain' },
};
export const STAGE_LABELS = ['Order Received', 'Specification Confirmation', 'Stock Verification', 'Production Started', 'Quality Inspection', 'Customer Product Verification', 'Approved for Dispatch', 'Dispatched', 'Delivered'];
export const SHORT = ['Received', 'Specification', 'Stock check', 'Production', 'Inspection', 'Customer check', 'Approved', 'Dispatched', 'Delivered'];
