import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, BellRinging, Camera, Check, ClipboardText, Clock, ClockCounterClockwise, LockSimple, PencilSimpleLine, SealCheck, UploadSimple, X, XCircle } from '@phosphor-icons/react';
import { useAuth, useCan } from '../lib/auth.jsx';
import { post, refresh, useApi } from '../lib/api.js';
import { VSTATUS, ago, dateTime, day, dueText, num, plural } from '../lib/format.js';
import { Button, Card, CardHead, Duo, Empty, FormError, Load, Modal, Notice, PageHead, Select, Textarea, VerificationBadge, cx, useForm, useUi } from '../components/ui.jsx';
import { Lightbox, PhotoViewer } from '../components/Photos.jsx';

/** Pairs each ordered value with the value staff read off the product. Shown as-is: no matching is computed here. */
export function pairs(ordered, actual) {
  const find = (label) => actual?.specs.find((s) => s.label.toLowerCase() === label.toLowerCase())?.value;
  const rows = [['Model number', ordered.model, actual?.model], ['Colour', ordered.colour, actual?.colour], ['Dimensions', ordered.dimensions, actual?.dimensions], ...ordered.specs.map((s) => [s.label, s.value, find(s.label)])];
  const known = new Set(rows.map((r) => r[0].toLowerCase()));
  for (const s of actual?.specs || []) if (!known.has(s.label.toLowerCase())) rows.push([s.label, '', s.value]);
  return rows.filter((r) => r[1] || r[2]);
}

function Mark({ label, value, onChange }) {
  const btn = 'flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-medium transition-colors';
  return (
    <span role="group" aria-label={`Your check for ${label}`} className="flex gap-1.5">
      <button type="button" aria-pressed={value === 'match'} onClick={() => onChange(value === 'match' ? undefined : 'match')} className={cx(btn, value === 'match' ? 'border-ok bg-ok text-white dark:text-[#1d2a19]' : 'border-line-strong hover:border-ok hover:text-ok')}><Check size={14} weight="bold" />Matches</button>
      <button type="button" aria-pressed={value === 'differ'} onClick={() => onChange(value === 'differ' ? undefined : 'differ')} className={cx(btn, value === 'differ' ? 'border-bad bg-bad text-white dark:text-[#2b1711]' : 'border-line-strong hover:border-bad hover:text-bad')}><X size={14} weight="bold" />Differs</button>
    </span>
  );
}
const MARKED = { match: ['text-ok', Check, 'Matches'], differ: ['text-bad', X, 'Differs'] };

/** Two halves of one sheet: the order on beige, the real product on white, every line sharing a row. */
function Comparison({ v, marks, setMarks, customer }) {
  const o = v.ordered;
  const rows = pairs(o, v);
  const left = 'bg-beige/45 px-5 sm:px-7', right = 'px-5 sm:px-7 lg:border-l lg:border-line-strong';
  return (
    <section aria-label="Comparison" className="overflow-hidden rounded-2xl border border-line-strong bg-card shadow-card">
      <div className="grid lg:grid-cols-2">
        <div className={cx(left, 'order-2 pt-6 pb-7 max-lg:border-t max-lg:border-line-strong lg:order-1')}>
          <h2 className="flex items-center gap-2 text-[15px]"><Duo icon={ClipboardText} />Original order details</h2>
          <p className="wide mt-4 text-2xl leading-tight font-semibold tracking-[-0.01em]">{o.product_name}</p>
          <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4"><div><dt className="text-[13px] text-muted">Brand</dt><dd className="font-medium">{o.brand}</dd></div><div><dt className="text-[13px] text-muted">Quantity</dt><dd className="font-medium">{num(o.quantity)}</dd></div></dl>
          {o.requirements && <div className="mt-6 rounded-xl bg-card px-4 py-3.5"><p className="text-[13px] text-muted">{customer ? 'Your requirements' : 'Customer requirements'}</p><p className="mt-1 text-[15px] leading-relaxed font-medium whitespace-pre-line">{o.requirements}</p></div>}
          {o.components.length > 0 && <div className="mt-6"><p className="text-[13px] text-muted">Required components</p><ul className="mt-1.5 divide-y divide-line-strong/60">{o.components.map((c) => <li key={c.name} className="flex justify-between gap-4 py-2"><span>{c.name}<span className="block text-[13px] text-muted">{c.model}</span></span><span className="shrink-0">{num(c.required)}</span></li>)}</ul></div>}
        </div>
        <div className={cx(right, 'order-1 pt-6 pb-7 lg:order-2')}>
          <div className="mb-4 flex items-baseline justify-between gap-3"><h2 className="flex items-center gap-2 text-[15px]"><Duo icon={Camera} />Actual product</h2><p className="text-[13px] text-muted">Photographed by {v.submitted_name}, {day(v.submitted_at)}</p></div>
          <PhotoViewer key={v.id} photos={v.photos} alt={`Actual ${o.product_name}`} spec={[['Product', o.product_name], ...rows.map(([k, a]) => [k, a]), ['Your requirements', o.requirements]]} />
          <dl className="mt-5 space-y-4"><div><dt className="text-[13px] text-muted">{customer ? 'Description from the maker' : 'Description'}</dt><dd className="mt-0.5 max-w-[65ch] leading-relaxed whitespace-pre-line">{v.description}</dd></div>{v.notes && <div><dt className="text-[13px] text-muted">Additional notes</dt><dd className="mt-0.5 max-w-[65ch] leading-relaxed whitespace-pre-line">{v.notes}</dd></div>}</dl>
        </div>
      </div>
      <div className="border-t border-line-strong">
        <div className="hidden text-[13px] text-muted lg:grid lg:grid-cols-2"><p className={cx(left, 'py-2.5')}>Ordered</p><p className={cx(right, 'py-2.5')}>On the actual product</p></div>
        <dl>
          {rows.map(([label, ordered, actual]) => {
            const m = MARKED[marks[label]];
            return (
              <div key={label} className="border-t border-line-strong/70 lg:grid lg:grid-cols-2">
                <div className={cx(left, 'flex min-h-15 flex-col justify-center gap-0.5 pt-3 pb-1.5 lg:py-3 xl:grid xl:grid-cols-[9.5rem_1fr] xl:items-center xl:gap-4')}><dt className="text-[13px] text-muted">{label}</dt><dd className="font-medium">{ordered || <span className="font-normal text-muted">Not specified in the order</span>}</dd></div>
                <div className={cx(right, 'flex min-h-15 flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-2 pb-3.5 lg:py-2.5')}>
                  <dd className="min-w-0 flex-1 basis-40 font-medium"><span className="block text-[13px] font-normal text-muted lg:hidden">On the actual product</span>{actual || <span className="font-normal text-muted">Not stated</span>}</dd>
                  {setMarks ? <Mark label={label} value={marks[label]} onChange={(x) => setMarks((s) => ({ ...s, [label]: x }))} /> : m ? <span className={cx('flex items-center gap-1.5 text-[13px] font-medium', m[0])}>{(() => { const I = m[1]; return <I size={14} weight="bold" />; })()}{m[2]}</span> : null}
                </div>
              </div>
            );
          })}
        </dl>
      </div>
    </section>
  );
}

function DecisionDialog({ kind, v, marks, order, categories, onClose }) {
  const { toast } = useUi();
  const differ = pairs(v.ordered, v).filter(([k]) => marks[k] === 'differ');
  // Starts from the lines the customer marked themselves.
  const draft = differ.map(([k, a, b]) => `${k}: ordered ${a || 'not specified'}, product shows ${b || 'nothing stated'}.`).join('\n');
  const f = useForm({ reason: '', comment: kind === 'approved' ? '' : draft, confirmed: false });
  const send = () => f.submit(async (d) => {
    await post(`/verifications/${v.id}/decision`, { decision: kind, marks: Object.fromEntries(Object.entries(marks).filter(([, m]) => m)), ...d });
    refresh();
    toast({ approved: `You approved ${order.id}. We will dispatch it.`, rejected: 'Rejection sent. The team has been notified.', modification: 'Change request sent. The team has been notified.' }[kind]);
    onClose();
    scrollTo({ top: 0, behavior: 'smooth' });
  });
  const T = { approved: 'Approve this product?', rejected: 'Reject this product', modification: 'Request modifications' }[kind];
  return (
    <Modal open onClose={onClose} title={T} note={`${order.product_name}, ${order.id}`} footer={<><Button onClick={onClose}>Go back</Button>
      {kind === 'approved' ? <Button kind="primary" busy={f.busy} disabled={!f.v.confirmed} onClick={send}>Approve product</Button> : <Button kind={kind === 'rejected' ? 'danger' : 'primary'} busy={f.busy} onClick={send}>{kind === 'rejected' ? 'Reject product' : 'Send request'}</Button>}</>}>
      <div className="space-y-4">
        {kind === 'approved' && differ.length > 0 && <Notice tone="warn" title={`You marked ${plural(differ.length, 'line')} as different`}>{differ.map((d) => d[0]).join(', ')}. Approve only if you accept this.</Notice>}
        {kind === 'approved' && <p>After approval the order is cleared for dispatch. This cannot be undone from your account.</p>}
        {kind === 'rejected' && <Select label="What is wrong?" required placeholder="Choose a reason" options={categories} {...f.bind('reason')} />}
        <Textarea rows={5} label={{ approved: 'Comment', rejected: 'Describe the problem', modification: 'What needs to change before you approve?' }[kind]} optional={kind === 'approved'} required={kind !== 'approved'} hint={kind !== 'approved' && draft ? 'Started from the lines you marked as different. Edit it as you like.' : undefined} {...f.bind('comment')} />
        {kind === 'approved' && <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-well p-3.5"><input type="checkbox" className="mt-0.5 size-4.5" checked={f.v.confirmed} onChange={(e) => f.set('confirmed', e.target.checked)} /><span>I compared the photographs and values with my order, and this is the product I want to receive.</span></label>}
        <FormError>{f.general}</FormError>
      </div>
    </Modal>
  );
}

function DecisionPanel({ v, order, marks, categories }) {
  const [kind, setKind] = useState(null);
  const total = pairs(v.ordered, v).length;
  const vals = Object.values(marks);
  const checked = vals.filter(Boolean).length, differ = vals.filter((m) => m === 'differ').length;
  const btn = 'group flex items-center gap-4 rounded-xl border-2 px-5 py-4.5 text-left transition-[background-color,border-color,transform] active:translate-y-px';
  return (
    <section aria-label="Your decision" className="rounded-2xl bg-beige p-5 sm:p-7">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="text-xl">Your decision</h2><p className="mt-1 text-ink/80">Only you can approve this product. It stays with us until you do.</p></div>
        <p className="text-[13px]">{checked === 0 ? 'No lines checked yet' : `${checked} of ${total} lines checked`}{differ > 0 && <span className="ml-2 font-semibold text-bad">{differ} marked different</span>}</p>
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <button type="button" onClick={() => setKind('approved')} className={cx(btn, 'border-ok bg-ok text-white hover:opacity-92 dark:text-[#1d2a19]')}><SealCheck size={34} weight="fill" className="shrink-0" /><span><span className="wide block text-base font-semibold">Approve product</span><span className="block text-[13px] opacity-90">It matches my order</span></span></button>
        <button type="button" onClick={() => setKind('rejected')} className={cx(btn, 'border-bad bg-card text-bad hover:bg-bad-bg')}><XCircle size={34} className="shrink-0" /><span><span className="wide block text-base font-semibold">Reject product</span><span className="block text-[13px]">It is wrong, and I will say why</span></span></button>
        <button type="button" onClick={() => setKind('modification')} className={cx(btn, 'border-brown bg-card hover:bg-well')}><PencilSimpleLine size={34} className="shrink-0" /><span><span className="wide block text-base font-semibold">Request modifications</span><span className="block text-[13px] text-muted">Close, but something must change</span></span></button>
      </div>
      {kind && <DecisionDialog kind={kind} v={v} order={order} marks={marks} categories={categories} onClose={() => setKind(null)} />}
    </section>
  );
}

function Thread({ v, canReply, placeholder }) {
  const f = useForm({ text: '' });
  return (
    <div>
      {v.messages.length > 0 && <ul className="space-y-3">{v.messages.map((m) => <li key={m.id} className={cx('max-w-[70ch] rounded-xl px-4 py-3', m.author_role === 'customer' ? 'bg-beige/60' : 'bg-well')}><p className="whitespace-pre-line">{m.text}</p><p className="mt-1 text-[13px] text-muted">{m.author_name}, {dateTime(m.created_at)}</p></li>)}</ul>}
      {canReply && <form className={cx(v.messages.length > 0 && 'mt-4')} onSubmit={(e) => { e.preventDefault(); f.submit(async (d) => { await post(`/verifications/${v.id}/messages`, d); f.set('text', ''); refresh(); }); }}>
        <Textarea aria-label="Reply" rows={2} required placeholder={placeholder} {...f.bind('text')} /><FormError>{f.general}</FormError><Button type="submit" size="sm" className="mt-2" busy={f.busy} disabled={!f.v.text.trim()}>Send reply</Button>
      </form>}
    </div>
  );
}

function Outcome({ v, order, staff, blocked }) {
  const can = useCan();
  const { attempt } = useUi();
  if (v.status === 'pending') return (
    <Notice tone="warn" icon={Clock} title={`Waiting for ${order.customer_name}`} action={can('upload') && <Button size="sm" icon={BellRinging} onClick={() => attempt(() => post(`/verifications/${v.id}/remind`), 'Reminder sent').then(refresh)}>Send reminder</Button>}>
      {v.opened_at ? `Opened by the customer ${ago(v.opened_at)}.` : 'Not opened yet.'} Reply due {day(v.due_at)} ({dueText(v.days_left).toLowerCase()}). Only the customer can approve or reject.
    </Notice>
  );
  const Icon = { approved: SealCheck, rejected: XCircle, modification: PencilSimpleLine, withdrawn: LockSimple }[v.status];
  const tone = { approved: 'ok', rejected: 'bad', modification: 'warn' }[v.status];
  const color = { approved: 'text-ok', rejected: 'text-bad', modification: 'text-warn', withdrawn: 'text-muted' }[v.status];
  const redo = ['rejected', 'modification'].includes(v.status);
  return (
    <Card tone={tone}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 basis-80 gap-3.5"><Icon size={26} weight={v.status === 'approved' ? 'fill' : 'regular'} className={cx('shrink-0', color)} />
          <div className="min-w-0"><h2 className="text-base">{v.status === 'withdrawn' ? 'This upload was withdrawn' : staff ? `${VSTATUS[v.status].label}${v.reason && v.status === 'rejected' ? `: ${v.reason.toLowerCase()}` : ''}` : { approved: 'You approved this product', rejected: `You rejected this product: ${v.reason.toLowerCase()}`, modification: 'You asked for changes' }[v.status]}</h2>
            <p className="mt-0.5 text-[13px] text-ink/80">{v.status === 'withdrawn' ? 'The order went back for rework before a decision was made.' : `${v.decided_name}, ${dateTime(v.decided_at)}`}</p>
            {v.comment && <blockquote className="mt-3 max-w-[70ch] text-[15px] leading-relaxed whitespace-pre-line">“{v.comment}”</blockquote>}
            {!staff && redo && <p className="mt-3 text-ink/80">The team has your remarks. You will be notified when the corrected product is ready to check.</p>}
          </div>
        </div>
        {staff && redo && !blocked && can('upload') && <Button kind="primary" icon={UploadSimple} to={`/verification/new?order=${order.id}`}>Upload {v.status === 'rejected' ? 'corrected' : 'modified'} product</Button>}
        {v.status === 'approved' && <Button to={`/orders/${order.id}`}>View order<ArrowRight size={16} /></Button>}
      </div>
      {(redo || v.messages.length > 0) && <div className="mt-5 border-t border-line-strong pt-5"><Thread v={v} canReply={redo && (!staff || can('upload'))} placeholder={staff ? 'Reply to the customer: what went wrong and what happens next' : 'Add anything the team should know'} /></div>}
    </Card>
  );
}

function History({ attempts, current, onView }) {
  const [box, setBox] = useState(null);
  return (
    <Card>
      <CardHead icon={ClockCounterClockwise} title="Verification history" note="Every upload and decision, kept as it was" />
      <ol className="space-y-6">
        {attempts.map((a) => {
          const differ = Object.entries(a.marks).filter(([, m]) => m === 'differ').map(([k]) => k);
          return (
            <li key={a.id} className="border-t border-line pt-5 first:border-0 first:pt-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h3 className="text-sm">Attempt {a.attempt}</h3><VerificationBadge status={a.status} />{a.id === current.id ? <span className="ml-auto text-[13px] text-muted">Shown above</span> : <button type="button" onClick={() => onView(a.attempt)} className="ml-auto rounded text-[13px] font-medium underline decoration-line-strong underline-offset-4 hover:decoration-brown">Show comparison</button>}</div>
              <div className="mt-3 grid gap-x-6 gap-y-4 lg:grid-cols-[auto_1fr]">
                <ul className="flex flex-wrap content-start gap-2 lg:w-64">{a.photos.map((p, i) => <li key={p.id}><button type="button" onClick={() => setBox({ photos: a.photos, i, ordered: a.ordered })} aria-label={`Enlarge ${p.caption || `photo ${i + 1}`} from attempt ${a.attempt}`} className="block cursor-zoom-in overflow-hidden rounded-lg border border-line bg-white"><img src={p.thumb} alt="" loading="lazy" className="h-20 w-28 object-cover transition-opacity hover:opacity-85" /></button></li>)}</ul>
                <ul className="space-y-2.5">
                  <li><p>{a.submitted_name} uploaded {plural(a.photos.length, 'photograph')}, model {a.model}.</p><p className="text-[13px] text-muted">{dateTime(a.submitted_at)}</p></li>
                  {a.opened_at && <li><p>Customer opened the request.</p><p className="text-[13px] text-muted">{dateTime(a.opened_at)}</p></li>}
                  {a.decided_at && a.status !== 'withdrawn' && <li><p><span className="font-medium">{a.decided_name} {{ approved: 'approved the product', rejected: 'rejected the product', modification: 'requested modifications' }[a.status]}.</span>{a.status === 'rejected' && ` ${a.reason}.`}</p>{a.comment && <p className="mt-0.5 max-w-[70ch] whitespace-pre-line">“{a.comment}”</p>}{differ.length > 0 && <p className="text-[13px] text-bad">Marked different: {differ.join(', ')}</p>}<p className="text-[13px] text-muted">{dateTime(a.decided_at)}</p></li>}
                  {a.status === 'withdrawn' && <li><p>Withdrawn for rework.</p><p className="text-[13px] text-muted">{dateTime(a.decided_at)}</p></li>}
                  {a.messages.map((m) => <li key={m.id}><p className="max-w-[70ch]">{m.author_name}: “{m.text}”</p><p className="text-[13px] text-muted">{dateTime(m.created_at)}</p></li>)}
                  {a.status === 'pending' && <li className="font-medium text-warn">Waiting for the customer’s decision</li>}
                </ul>
              </div>
            </li>
          );
        })}
      </ol>
      {box && <Lightbox photos={box.photos} index={box.i} setIndex={(i) => setBox((b) => ({ ...b, i }))} alt={box.ordered.product_name} spec={[['Product', box.ordered.product_name], ...pairs(box.ordered).map(([k, a]) => [k, a])]} onClose={() => setBox(null)} />}
    </Card>
  );
}

function Body({ d, staff }) {
  const [p, setP] = useSearchParams();
  const latest = d.attempts[0];
  const v = d.attempts.find((a) => String(a.attempt) === p.get('attempt')) || latest;
  const old = v.id !== latest.id;
  const prev = d.attempts.find((a) => a.attempt === latest.attempt - 1);
  const key = `soms.marks.${latest.id}`;
  const [marks, setMarks] = useState(() => { try { return JSON.parse(sessionStorage.getItem(key)) || {}; } catch { return {}; } });
  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify(marks)); } catch { /* private mode */ } }, [marks, key]);
  const deciding = !staff && latest.status === 'pending' && !old;
  const view = (n) => { setP(n === latest.attempt ? {} : { attempt: n }, { replace: true }); scrollTo({ top: 0, behavior: 'smooth' }); };
  return (
    <div className="space-y-6">
      {old ? <Notice icon={Clock} title={`You are looking at attempt ${v.attempt}`} action={<Button size="sm" onClick={() => view(latest.attempt)}>Back to the latest</Button>}>This is how it was submitted on {day(v.submitted_at)}.</Notice> : (
        <>
          {!deciding && <Outcome v={v} order={d.order} staff={staff} blocked={d.blocked} />}
          {latest.status === 'pending' && prev?.comment && (
            <section aria-label="Previous upload" className="flex flex-wrap items-start gap-4 rounded-xl border border-line-strong bg-card p-4">
              {prev.photos[0] && <img src={prev.photos[0].thumb} alt="Previous upload" className="h-20 w-28 rounded-lg border border-line object-cover" />}
              <div className="min-w-0 flex-1 basis-72"><p className="font-semibold">This replaces attempt {prev.attempt}, which {staff ? 'the customer' : 'you'} {prev.status === 'rejected' ? 'rejected' : 'sent back for changes'}</p><p className="mt-1 max-w-[80ch]">“{prev.comment}”</p>{prev.messages.at(-1) && <p className="mt-1.5 max-w-[80ch] text-muted">{prev.messages.at(-1).author_name} replied: “{prev.messages.at(-1).text}”</p>}</div>
              <Button size="sm" kind="quiet" onClick={() => view(prev.attempt)}>Show attempt {prev.attempt}</Button>
            </section>
          )}
        </>
      )}
      <Comparison v={v} customer={!staff} marks={deciding ? marks : v.marks} setMarks={deciding ? setMarks : null} />
      {deciding && <DecisionPanel v={v} order={d.order} marks={marks} categories={d.rejectionCategories} />}
      <History attempts={d.attempts} current={v} onView={view} />
    </div>
  );
}

export default function VerificationDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const can = useCan();
  const staff = user.role !== 'customer';
  const q = useApi(`/verifications/order/${id}`);
  const latest = useMemo(() => q.data?.attempts[0], [q.data]);
  const deciding = !staff && latest?.status === 'pending';
  return (
    <Load q={q} rows={4}>
      {(d) => (
        <>
          <PageHead sticker="verification" back={{ to: '/verification', label: staff && user.role === 'employee' ? 'Product upload' : 'Verification' }} title={deciding ? 'Is this the product you ordered?' : d.order.product_name}
            note={<span className="flex flex-wrap items-center gap-x-3 gap-y-1.5"><Link to={`/orders/${d.order.id}`} className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-brown">{d.order.id}</Link>{staff && <span>{d.order.customer_name}</span>}{latest && <VerificationBadge status={latest.status} />}{latest && <span>Attempt {latest.attempt}</span>}{deciding && <span className={cx(latest.days_left < 0 && 'font-medium text-bad')}>Reply by {day(latest.due_at)}</span>}</span>} />
          {latest ? <Body key={latest.id} d={d} staff={staff} /> : (
            <Card><Empty icon={SealCheck} title="Not submitted for verification yet" action={staff && can('upload') && !d.blocked && <Button kind="primary" icon={UploadSimple} to={`/verification/new?order=${d.order.id}`}>Upload photographs</Button>}>{staff ? d.blocked || 'Upload photographs to send this product to the customer.' : 'You will be notified as soon as the finished product has been photographed.'}</Empty></Card>
          )}
        </>
      )}
    </Load>
  );
}
