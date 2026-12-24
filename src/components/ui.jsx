import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUUpLeft, CaretLeft, Check, CheckCircle, CircleDashed, CircleNotch, Clock, PencilSimple, SealCheck, Star, TrendDown, Warning, WarningCircle, X } from '@phosphor-icons/react';
import { SHORT, STAGE_LABELS, SPEC_STATUS, VSTATUS } from '../lib/format.js';
import { Sticker, replay } from './Stickers.jsx';

export const cx = (...a) => a.filter(Boolean).join(' ');

const BTN = {
  primary: 'bg-brown text-on-brown hover:bg-brown-hover border border-transparent',
  secondary: 'bg-card text-ink border border-line-strong hover:border-soft hover:bg-well',
  quiet: 'text-ink border border-transparent hover:bg-beige/55',
  danger: 'bg-bad text-white dark:text-[#2b1711] border border-transparent hover:opacity-90',
};
const SIZE = { sm: 'h-8 px-2.5 text-[13px] gap-1.5', md: 'h-9.5 px-3.5 text-sm gap-2', lg: 'h-11 px-5 text-[15px] gap-2' };
export function buttonClass(kind = 'secondary', size = 'md', extra) {
  return cx('inline-flex shrink-0 items-center justify-center rounded-lg font-medium whitespace-nowrap transition-colors active:translate-y-px disabled:pointer-events-none disabled:opacity-50', BTN[kind], SIZE[size], extra);
}
export function Button({ kind, size, icon: Icon, busy, className, children, to, ...p }) {
  const inner = (
    <>
      {busy ? <CircleNotch className="animate-spin" size={17} /> : Icon ? <Icon size={size === 'sm' ? 16 : 18} aria-hidden /> : null}
      {children}
    </>
  );
  if (to) return <Link to={to} className={buttonClass(kind, size, className)} {...p}>{inner}</Link>;
  return <button type="button" className={buttonClass(kind, size, className)} disabled={busy || p.disabled} {...p}>{inner}</button>;
}
export function IconButton({ icon: Icon, label, className, size = 18, ...p }) {
  return (
    <button type="button" title={label} aria-label={label} className={cx('grid size-9 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-beige/55 hover:text-ink disabled:pointer-events-none disabled:opacity-40', className)} {...p}>
      <Icon size={size} />
    </button>
  );
}

// --- Form fields
export function Field({ label, hint, error, optional, children, className }) {
  const id = useId();
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between gap-2 text-[13px] font-medium">
          <span>{label}</span>
          {optional && <span className="font-normal text-muted">Optional</span>}
        </label>
      )}
      {typeof children === 'function' ? children(id) : children}
      {error ? <p role="alert" className="mt-1.5 text-[13px] text-bad">{error}</p> : hint ? <p className="mt-1.5 text-[13px] text-muted">{hint}</p> : null}
    </div>
  );
}
export function Input({ label, hint, error, optional, wrap, className, ...p }) {
  return <Field {...{ label, hint, error, optional }} className={wrap}>{(id) => <input id={id} aria-invalid={!!error} className={cx('field h-9.5', error && 'border-bad', className)} {...p} />}</Field>;
}
export function Textarea({ label, hint, error, optional, wrap, className, rows = 3, ...p }) {
  return <Field {...{ label, hint, error, optional }} className={wrap}>{(id) => <textarea id={id} rows={rows} aria-invalid={!!error} className={cx('field scroll-slim resize-y', error && 'border-bad', className)} {...p} />}</Field>;
}
const CHEVRON = { backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 256 256' fill='none' stroke='%238b7462' stroke-width='24' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M208 96l-80 80-80-80'/%3E%3C/svg%3E\")", backgroundRepeat: 'no-repeat', backgroundPosition: 'right 0.7rem center' };
export function Select({ label, hint, error, optional, wrap, className, options, placeholder, children, ...p }) {
  return (
    <Field {...{ label, hint, error, optional }} className={wrap}>
      {(id) => (
        <select id={id} aria-invalid={!!error} style={CHEVRON} className={cx('field h-9.5 appearance-none truncate pr-8', error && 'border-bad', className)} {...p}>
          {placeholder != null && <option value="">{placeholder}</option>}
          {options?.map((o) => (typeof o === 'string' ? <option key={o}>{o}</option> : <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>))}
          {children}
        </select>
      )}
    </Field>
  );
}
export function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={cx('flex items-start justify-between gap-6 py-3', disabled ? 'opacity-60' : 'cursor-pointer')}>
      <span><span className="block font-medium">{label}</span>{hint && <span className="mt-0.5 block text-[13px] text-muted">{hint}</span>}</span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className="relative mt-0.5 h-5.5 w-9.5 shrink-0 rounded-full bg-line-strong transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-4.5 after:rounded-full after:bg-card after:shadow-sm after:transition-transform peer-checked:bg-brown peer-checked:after:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-soft" />
    </label>
  );
}

// --- Status
const TONE = { plain: 'bg-well text-muted border-line', ok: 'bg-ok-bg text-ok border-transparent', warn: 'bg-warn-bg text-warn border-transparent', bad: 'bg-bad-bg text-bad border-transparent', brown: 'bg-beige text-ink border-transparent' };
export function Badge({ tone = 'plain', icon: Icon, children, className }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap', TONE[tone], className)}>{Icon && <Icon size={13} weight="bold" aria-hidden />}{children}</span>;
}
const ANSWER = { none: CircleDashed, pending: Clock, confirmed: Check, approved: SealCheck, rejected: X, changes: PencilSimple, modification: PencilSimple, withdrawn: ArrowUUpLeft };
export const SpecBadge = ({ status, customer }) => <Badge tone={SPEC_STATUS[status].tone} icon={ANSWER[status]}>{(customer && SPEC_STATUS[status].mine) || SPEC_STATUS[status].label}</Badge>;
export const VerificationBadge = ({ status }) => <Badge tone={VSTATUS[status].tone} icon={ANSWER[status]}>{VSTATUS[status].label}</Badge>;
const BARS = { Critical: 4, High: 3, Medium: 2, Low: 1 };
export function Priority({ value }) {
  const crit = value === 'Critical';
  return (
    <span className={cx('inline-flex items-center gap-2 whitespace-nowrap', crit && 'font-semibold text-bad')}>
      <span className="flex items-end gap-[2px]" aria-hidden>
        {[1, 2, 3, 4].map((i) => <span key={i} style={{ height: 3 + i * 2.5 }} className={cx('w-[3px] rounded-[1px]', i <= BARS[value] ? (crit ? 'bg-bad' : 'bg-brown') : 'bg-line-strong/70')} />)}
      </span>
      {value}
    </span>
  );
}
const STOCK = { 'In stock': ['ok', Check], 'Low stock': ['warn', TrendDown], 'Out of stock': ['bad', X] };
export const StockBadge = ({ status }) => <Badge tone={STOCK[status][0]} icon={STOCK[status][1]}>{status}</Badge>;
const PAY = { Paid: ['ok', Check], Unpaid: ['warn', Clock], Overdue: ['bad', Warning] };
export const PayBadge = ({ status }) => <Badge tone={PAY[status][0]} icon={PAY[status][1]}>{status}</Badge>;
/** The badge beside a page title: one live figure from that page, or a pulsing dot for pages that update by themselves. */
export function HeadBadge({ tone = 'brown', icon: Icon, live, children }) {
  return (
    <span className={cx('inline-flex animate-[pop_.3s_ease-out] items-center gap-1.5 rounded-full px-2.5 py-1 text-xs leading-4 font-semibold whitespace-nowrap', TONE[tone])}>
      {live != null ? <span className={cx('mx-0.5 size-2 rounded-full', live ? 'pulse bg-ok' : 'bg-line-strong')} /> : Icon && <Icon size={14} weight="bold" aria-hidden />}
      {children}
    </span>
  );
}
export const LiveBadge = ({ live }) => <HeadBadge tone={live ? 'ok' : 'plain'} live={!!live}>{live ? 'Live' : 'Reconnecting'}</HeadBadge>;
/** An icon in two colours: brown lines, gold fill. */
export const Duo = ({ icon: Icon, size = 22, className }) => <Icon size={size} weight="duotone" aria-hidden className={cx('duo shrink-0', className)} />;

/** Nine-segment stage meter used in tables. Segment six is the customer's decision and carries its colour. */
export function StageMeter({ stage, verification, label = true }) {
  const gate = { pending: 'bg-warn', rejected: 'bg-bad', modification: 'bg-warn', approved: 'bg-ok' }[verification];
  return (
    <span className="inline-block align-middle" title={`Stage ${stage} of 9: ${STAGE_LABELS[stage - 1]}`}>
      {label && <span className="mb-1.5 block text-[13px] whitespace-nowrap">{label === true ? SHORT[stage - 1] : label}</span>}
      <span className="flex gap-[3px]" aria-hidden>
        {SHORT.map((_, i) => <span key={i} className={cx('h-1 w-3 rounded-full', i + 1 > stage ? 'bg-beige' : i === 5 && gate ? gate : 'bg-brown')} />)}
      </span>
    </span>
  );
}
export function Progress({ value, tone = 'brown', className }) {
  return (
    <span role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} className={cx('block h-2 overflow-hidden rounded-full bg-beige', className)}>
      <span className={cx('block h-full rounded-full transition-[width] duration-500', tone === 'bad' ? 'bg-bad' : tone === 'ok' ? 'bg-ok' : 'bg-brown')} style={{ width: `${value}%` }} />
    </span>
  );
}
export function Stars({ value, onChange, size = 18, label }) {
  return (
    <span className="inline-flex gap-0.5" role={onChange ? 'radiogroup' : 'img'} aria-label={onChange ? label : `${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const star = <Star size={size} weight={n <= value ? 'fill' : 'regular'} className={n <= value ? 'text-brown' : 'text-line-strong'} />;
        return onChange ? (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => onChange(n)} className="rounded p-0.5 transition-transform hover:scale-110">{star}</button>
        ) : <span key={n}>{star}</span>;
      })}
    </span>
  );
}
export function Avatar({ name, text, size = 'size-8' }) {
  return <span aria-hidden className={cx('grid shrink-0 place-items-center rounded-full bg-beige text-xs font-semibold text-ink', size)}>{text}{!text && name}</span>;
}

// --- Layout
const CARD_TONE = { beige: 'border-transparent bg-beige', ok: 'border-transparent bg-ok-bg', warn: 'border-transparent bg-warn-bg', bad: 'border-transparent bg-bad-bg' };
export function Card({ className, children, pad = true, tone, as: As = 'section', ...p }) {
  return <As className={cx('duo-host rounded-xl border', CARD_TONE[tone] || 'border-line bg-card shadow-card', pad && 'p-5', className)} {...p}>{children}</As>;
}
export function CardHead({ title, note, action, icon, className }) {
  return (
    <div className={cx('mb-4 flex items-start justify-between gap-4', className)}>
      <div className="flex min-w-0 items-start gap-2.5">{icon && <Duo icon={icon} />}<div className="min-w-0"><h2 className="text-[15px]">{title}</h2>{note && <p className="mt-0.5 text-[13px] text-muted">{note}</p>}</div></div>
      {action}
    </div>
  );
}
export const TextLink = ({ className, ...p }) => <Link className={cx('shrink-0 rounded text-[13px] font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-brown', className)} {...p} />;
/** `sticker` names the drawing for this part of the site (components/Stickers.jsx). It plays again when the pointer reaches the heading. */
export function PageHead({ title, note, back, sticker, badge, children }) {
  useEffect(() => { document.title = typeof title === 'string' ? `${title} | ChipKart` : 'ChipKart'; }, [title]);
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {back && <Link to={back.to} className="mb-2 -ml-1 inline-flex items-center gap-1 rounded text-[13px] text-muted hover:text-ink"><CaretLeft size={14} />{back.label}</Link>}
        <div className="sticker-host flex items-center gap-3.5 sm:gap-4" onPointerEnter={sticker && replay}>
          {sticker && <Sticker key={sticker} name={sticker} className="size-13 sm:size-15" />}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5"><h1 className="text-2xl tracking-[-0.01em]">{title}</h1>{badge}</div>
            {note && <div className="mt-1 max-w-[65ch] text-pretty text-muted">{note}</div>}
          </div>
        </div>
      </div>
      {children && <div className={cx('flex flex-wrap items-center gap-2', sticker && 'sm:pb-2.5')}>{children}</div>}
    </header>
  );
}
export function Tabs({ value, onChange, items, className }) {
  return (
    <div role="tablist" className={cx('scroll-slim flex gap-5 overflow-x-auto border-b border-line', className)}>
      {items.map((t) => (
        <button key={t.value} role="tab" type="button" aria-selected={value === t.value} onClick={() => onChange(t.value)}
          className={cx('-mb-px flex items-center gap-2 border-b-2 pt-1 pb-2.5 whitespace-nowrap transition-colors', value === t.value ? 'border-brown font-semibold' : 'border-transparent text-muted hover:text-ink')}>
          {t.label}
          {t.count != null && <span className={cx('rounded px-1.5 py-px text-xs', value === t.value ? 'bg-beige text-ink' : 'bg-beige/50')}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
export function Empty({ icon: Icon, title, children, action, className }) {
  return (
    <div className={cx('duo-host flex flex-col items-center px-6 py-12 text-center', className)}>
      {Icon && <Duo icon={Icon} size={38} className="mb-3" />}
      <p className="font-semibold">{title}</p>
      {children && <p className="mt-1 max-w-[46ch] text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
/** One place for loading, error and content, so no screen can forget a state. */
export function Load({ q, children, rows = 5, className }) {
  if (q.isPending) return (
    <div className={cx('space-y-3', className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-14 animate-[shimmer_1.4s_ease-in-out_infinite] rounded-xl bg-beige/60" />)}
    </div>
  );
  if (q.isError && !q.data) return (
    <Card><Empty icon={WarningCircle} title={q.error.status === 404 ? 'Not found' : 'This did not load'} action={q.error.status !== 404 && <Button onClick={() => q.refetch()}>Try again</Button>}>{q.error.message}</Empty></Card>
  );
  return children(q.data);
}
export function Table({ head, children, className, min = 'min-w-[760px]' }) {
  return (
    <div className={cx('scroll-slim relative overflow-x-auto', className)}>
      <table className={cx('w-full border-collapse text-left', min)}>
        <thead className="border-b border-line text-[13px] text-muted"><tr>{head.map((h, i) => (typeof h === 'object' && h?.th ? <th key={i} {...h.props} className={cx('px-3 py-2.5 font-medium whitespace-nowrap first:pl-5 last:pr-5', h.className)}>{h.th}</th> : <th key={i} className="px-3 py-2.5 font-medium whitespace-nowrap first:pl-5 last:pr-5">{h}</th>))}</tr></thead>
        <tbody className="divide-y divide-line [&_td]:px-3 [&_td]:py-3 [&_td]:align-middle [&_td:first-child]:pl-5 [&_td:last-child]:pr-5">{children}</tbody>
      </table>
    </div>
  );
}
export function Facts({ rows, className }) {
  return (
    <dl className={cx('divide-y divide-line', className)}>
      {rows.filter((r) => r && r[1] !== '' && r[1] != null).map(([k, v]) => (
        <div key={k} className="grid grid-cols-[minmax(7rem,38%)_1fr] gap-4 py-2.5 first:pt-0 last:pb-0"><dt className="text-muted">{k}</dt><dd className="min-w-0 break-words whitespace-pre-line">{v}</dd></div>
      ))}
    </dl>
  );
}
export function Notice({ tone = 'plain', icon: Icon = WarningCircle, title, children, action, className }) {
  const t = { plain: 'bg-well border-line text-ink', warn: 'bg-warn-bg border-transparent text-warn', bad: 'bg-bad-bg border-transparent text-bad', ok: 'bg-ok-bg border-transparent text-ok' }[tone];
  return (
    <div className={cx('flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border px-4 py-3', t, className)}>
      <Icon size={20} className="shrink-0 self-start" />
      <div className="min-w-0 flex-1 basis-60">{title && <p className="font-semibold">{title}</p>}{children && <div className={cx(tone !== 'plain' && 'text-ink')}>{children}</div>}</div>
      {action}
    </div>
  );
}

// --- Dialogs: the native element gives focus trapping, Escape and inert background for free.
export function Modal({ open, onClose, title, note, children, footer, size = 'max-w-lg', drawer }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (open && !d.open) d.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={ref} onClose={() => onClose()} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => e.target === ref.current && onClose()} aria-label={typeof title === 'string' ? title : undefined}
      className={cx('w-[calc(100%-2rem)] overflow-hidden bg-card text-ink shadow-2xl', drawer ? 'drawer mr-0 h-dvh max-h-none max-w-xl rounded-l-2xl' : cx('max-h-[calc(100dvh-2rem)] rounded-2xl', size))}>
      <div className={cx('flex flex-col', drawer ? 'h-full' : 'max-h-[calc(100dvh-2rem)]')}>
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0"><h2 className="text-base">{title}</h2>{note && <p className="mt-0.5 text-[13px] text-muted">{note}</p>}</div>
          <IconButton icon={X} label="Close" onClick={onClose} className="-mt-1.5 -mr-2" />
        </header>
        <div className="scroll-slim relative min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3.5">{footer}</footer>}
      </div>
    </dialog>
  );
}

const Ctx = createContext(null);
export const useUi = () => useContext(Ctx);
export function UiProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [ask, setAsk] = useState(null);
  const box = useRef(null);
  const toast = useCallback((text, tone = 'ok', action) => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 8000 : 4500);
  }, []);
  // Re-enter the top layer on each toast so messages stay visible above open dialogs.
  useEffect(() => {
    const b = box.current;
    if (!b?.showPopover) return;
    if (b.matches(':popover-open')) b.hidePopover();
    if (toasts.length) b.showPopover();
  }, [toasts]);
  const confirm = useCallback((o) => new Promise((resolve) => setAsk({ ...o, resolve })), []);
  const answer = (v) => { ask.resolve(v); setAsk(null); };
  /** Runs an action, reports failure, returns the result or undefined. */
  const attempt = useCallback(async (fn, okText) => {
    try { const r = await fn(); if (okText) toast(okText); return r ?? true; } catch (e) { toast(e.message, 'bad'); return undefined; }
  }, [toast]);
  return (
    <Ctx.Provider value={{ toast, confirm, attempt }}>
      {children}
      <Modal open={!!ask} onClose={() => answer(false)} title={ask?.title} size="max-w-md"
        footer={<><Button onClick={() => answer(false)}>Cancel</Button><Button kind={ask?.danger ? 'danger' : 'primary'} onClick={() => answer(true)}>{ask?.action || 'Confirm'}</Button></>}>
        <p className="text-muted">{ask?.body}</p>
      </Modal>
      <div ref={box} popover="manual" aria-live="polite" className="fixed inset-auto right-4 bottom-4 m-0 w-[min(24rem,calc(100vw-2rem))] space-y-2 overflow-visible border-0 bg-transparent p-0">
        {toasts.map((t) => (
          <div key={t.id} className="flex animate-[pop_.2s_ease-out] items-start gap-3 rounded-xl bg-[#302820] px-4 py-3 text-sm text-[#F5F0E8] shadow-xl dark:bg-[#F5F0E8] dark:text-[#302820]">
            {t.tone === 'bad' ? <WarningCircle size={19} className="mt-px shrink-0" /> : <CheckCircle size={19} className="mt-px shrink-0" />}
            <span className="min-w-0 flex-1">{t.text}</span>
            {t.action && <Link to={t.action.to} className="shrink-0 font-semibold underline underline-offset-4">{t.action.label}</Link>}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
/** Form state with per-field server errors. */
export function useForm(initial) {
  const [v, setV] = useState(initial);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const shown = useRef(new Set());
  const bind = (k) => { shown.current.add(k); return { value: v[k] ?? '', onChange: (e) => { setV((s) => ({ ...s, [k]: e.target.value })); if (error?.field === k) setError(null); }, error: error?.field === k ? error.message : undefined }; };
  const submit = async (fn) => {
    setBusy(true); setError(null);
    try { return await fn(v); } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return { v, setV, set: (k, x) => setV((s) => ({ ...s, [k]: x })), bind, submit, busy, error, setError, get general() { return error && !shown.current.has(error.field) ? error.message : null; } };
}
export const FormError = ({ children }) => (children ? <p role="alert" className="flex items-start gap-2 rounded-lg bg-bad-bg px-3 py-2.5 text-[13px] text-bad"><WarningCircle size={17} className="mt-px shrink-0" />{children}</p> : null);
