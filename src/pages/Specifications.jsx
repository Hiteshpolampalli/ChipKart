import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, BellRinging, Check, CheckCircle, ClipboardText, Clock, ClockCounterClockwise, PaperPlaneTilt, PencilSimple, PencilSimpleLine, X } from '@phosphor-icons/react';
import { useAuth, useCan } from '../lib/auth.jsx';
import { post, refresh, useApi } from '../lib/api.js';
import { ago, dateTime, day, dueText, inr, num } from '../lib/format.js';
import { Button, Card, CardHead, Empty, FormError, HeadBadge, Load, Modal, Notice, PageHead, SpecBadge, Tabs, Textarea, cx, useForm, useUi } from '../components/ui.jsx';

const useCanSend = () => { const can = useCan(); return can('create') || can('production'); };

/** Sends the order's current specification to its customer. */
export function SendSpec({ order, spec, onClose }) {
  const { toast } = useUi();
  const f = useForm({ message: '' });
  const send = () => f.submit(async (v) => { await post(`/specs/order/${order.id}`, v); refresh(); toast(`Specification sent to ${order.customer_name}`); onClose(); });
  return (
    <Modal open onClose={onClose} title="Send the specification" note={`${order.product_name}, ${order.id}`} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" icon={PaperPlaneTilt} busy={f.busy} onClick={send}>Send to {order.customer_name}</Button></>}>
      <div className="space-y-4">
        <p>{order.customer_name} checks each line and either confirms it or tells you what to change. Production stays locked until they confirm.</p>
        {spec?.status === 'changes' && !spec.corrected && <Notice tone="warn" title="The order was not changed yet">{spec.decided_name} asked for corrections. Edit the order first, or explain below why the values stay.</Notice>}
        {order.unit_price === 0 && <Notice tone="warn" title="This order has no price yet">The customer will read “To be confirmed”. Set the price first with Edit order if they should agree to it now.</Notice>}
        <Textarea label="Message to the customer" optional placeholder="Anything they should look at closely" {...f.bind('message')} />
        <FormError>{f.general}</FormError>
      </div>
    </Modal>
  );
}

// ---- List
function Row({ r, customer, action }) {
  return (
    <li className="grid items-center gap-x-6 gap-y-3 px-5 py-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_auto]">
      <div className="min-w-0"><Link to={`/specifications/${r.order_id}`} className="block truncate font-semibold hover:underline">{r.product_name}</Link><p className="truncate text-[13px] text-muted">{r.order_id}, {num(r.quantity)} × {r.model}</p>{!customer && <p className="truncate text-[13px] text-muted">{r.customer_name}</p>}</div>
      <div className="min-w-0 text-[13px]">
        <SpecBadge status={r.status} customer={customer} />
        <p className="mt-1 text-muted">{r.status === 'pending' ? <>Sent {ago(r.sent_at)}. <span className={cx(r.days_left < 0 && 'font-medium text-bad')}>Reply by {day(r.due_at)}</span></> : r.decided_at ? `${r.decided_name}, ${dateTime(r.decided_at)}` : `Ordered ${day(r.order_date)}`}</p>
        {r.status === 'changes' && <p className="mt-1 line-clamp-2 text-sm">{Object.entries(r.wanted).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('. ') || `“${r.comment}”`}</p>}
      </div>
      <div className="md:justify-self-end">{action}</div>
    </li>
  );
}
export function Specifications() {
  const { user } = useAuth();
  const customer = user.role === 'customer';
  const canSend = useCanSend();
  const q = useApi('/specs');
  const unsent = useApi('/orders?view=unsent');
  const asked = q.data?.filter((r) => r.status === 'pending').length;
  const [p, setP] = useSearchParams();
  const [sending, setSending] = useState(null);
  return (
    <>
      <PageHead sticker="specifications" badge={asked != null && (asked ? <HeadBadge tone="warn" icon={Clock}>{customer ? `${asked} to confirm` : `${asked} with customers`}</HeadBadge> : <HeadBadge tone="ok" icon={Check}>All answered</HeadBadge>)} title="Specifications" note={customer ? 'Check every value before we build. Production starts only after you confirm.' : 'What each customer confirmed, and what still needs an answer before production.'} />
      <Load q={q}>
        {(rows) => {
          const sets = {
            pending: rows.filter((r) => r.status === 'pending'), changes: rows.filter((r) => r.status === 'changes'), confirmed: rows.filter((r) => r.status === 'confirmed'),
            unsent: (unsent.data?.rows || []).map((o) => ({ ...o, order_id: o.id, status: 'none' })),
          };
          const tab = sets[p.get('tab')] ? p.get('tab') : ['pending', 'changes', 'unsent'].find((k) => sets[k].length) || 'pending';
          const tabs = [['pending', customer ? 'To confirm' : 'Waiting for the customer'], ['changes', customer ? 'Being corrected' : 'Corrections needed'], ['unsent', customer ? 'In preparation' : 'Not sent yet'], ['confirmed', 'Confirmed']];
          const list = sets[tab];
          return (
            <>
              <Tabs className="mb-5" value={tab} onChange={(t) => setP({ tab: t }, { replace: true })} items={tabs.map(([value, label]) => ({ value, label, count: sets[value].length }))} />
              <Card pad={false}>
                {!list.length ? <Empty icon={ClipboardText} title="Nothing here">{{ pending: customer ? 'You have answered every specification we sent.' : 'No customer has a specification to answer.', changes: 'No corrections are open.', unsent: customer ? 'No order is waiting for us to prepare its specification.' : 'Every new order has its specification with the customer.', confirmed: 'Confirmed specifications are kept here.' }[tab]}</Empty> : (
                  <ul className="divide-y divide-line">
                    {list.map((r) => <Row key={r.order_id} r={r} customer={customer} action={
                      r.status === 'pending' && customer ? <Button kind="primary" to={`/specifications/${r.order_id}`}>Check and confirm</Button>
                        : r.status === 'none' && !customer ? <span className="flex gap-2"><Button to={`/orders/${r.order_id}`}>Review order</Button>{canSend && <Button kind="primary" icon={PaperPlaneTilt} onClick={() => setSending(r)}>Send</Button>}</span>
                          : r.status === 'none' ? <Button to={`/orders/${r.order_id}`}>View order</Button>
                            : <Button to={`/specifications/${r.order_id}`}>Open</Button>} />)}
                  </ul>
                )}
              </Card>
            </>
          );
        }}
      </Load>
      {sending && <SendSpec order={sending} onClose={() => setSending(null)} />}
    </>
  );
}

// ---- One specification
const MARKED = { match: ['text-ok', Check, 'Correct'], differ: ['text-bad', X, 'Wrong'] };
function Sheet({ r, marks, wanted, onMark, onWant, photo, staff }) {
  const s = r.sheet;
  const btn = 'flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition-colors';
  return (
    <section aria-label="Specification" className="overflow-hidden rounded-2xl border border-line-strong bg-card shadow-card lg:grid lg:grid-cols-[minmax(0,19rem)_1fr]">
      <div className="bg-beige/45 px-5 py-6 sm:px-7 lg:border-r lg:border-line-strong">
        {photo && <figure><img src={photo.thumb} alt={`Catalogue photo of ${s.product_name}`} className="aspect-[4/3] w-full rounded-xl border border-line bg-white object-cover" /><figcaption className="mt-1.5 text-xs text-muted">{staff ? 'Catalogue photo' : 'Catalogue photo. You will see your actual product before it ships.'}</figcaption></figure>}
        <p className={cx('wide text-xl leading-tight font-semibold tracking-[-0.01em]', photo && 'mt-5')}>{s.product_name}</p>
        <p className="mt-1 text-muted">{s.category}</p>
        {s.unit_price != null && <dl className="mt-5"><dt className="text-[13px] text-muted">Price</dt><dd className="font-medium">{s.unit_price > 0 ? <>{inr(s.unit_price)} each<span className="block text-[13px] font-normal text-muted">{inr(s.unit_price * s.quantity)} for {num(s.quantity)}, before tax</span></> : 'To be confirmed'}</dd></dl>}
      </div>
      <dl className="divide-y divide-line">
        {r.rows.map(([label, value]) => {
          const m = marks[label], M = MARKED[m];
          return (
            <div key={label} className={cx('px-5 py-3 sm:px-7', m === 'differ' && 'bg-bad-bg/50')}>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <div className="min-w-0 flex-1 basis-60 xl:grid xl:grid-cols-[10rem_1fr] xl:items-baseline xl:gap-4"><dt className="text-[13px] text-muted">{label}</dt><dd className="font-medium break-words whitespace-pre-line">{value}</dd></div>
                {onMark ? (
                  <span role="group" aria-label={`Your check for ${label}`} className="flex gap-1.5">
                    <button type="button" aria-pressed={m === 'match'} onClick={() => onMark(label, m === 'match' ? undefined : 'match')} className={cx(btn, m === 'match' ? 'border-ok bg-ok text-white dark:text-[#1d2a19]' : 'border-line-strong bg-card hover:border-ok hover:text-ok')}><Check size={14} weight="bold" />Correct</button>
                    <button type="button" aria-pressed={m === 'differ'} onClick={() => onMark(label, m === 'differ' ? undefined : 'differ')} className={cx(btn, m === 'differ' ? 'border-bad bg-bad text-white dark:text-[#2b1711]' : 'border-line-strong bg-card hover:border-bad hover:text-bad')}><X size={14} weight="bold" />Wrong</button>
                  </span>
                ) : M ? <span className={cx('flex items-center gap-1.5 text-[13px] font-medium', M[0])}>{(() => { const I = M[1]; return <I size={14} weight="bold" />; })()}{M[2]}</span> : null}
              </div>
              {m === 'differ' && (onWant ? <input autoFocus aria-label={`What ${label} should be`} placeholder="What should it be?" value={wanted[label] || ''} onChange={(e) => onWant(label, e.target.value)} className="field mt-2.5 h-9.5 xl:ml-44 xl:w-[calc(100%-11rem)]" /> : wanted[label] && <p className="mt-1 xl:ml-44"><span className="text-[13px] text-muted">Should be </span><span className="font-medium">{wanted[label]}</span></p>)}
            </div>
          );
        })}
      </dl>
      {s.components.length > 0 && (
        <div className="border-t border-line-strong px-5 py-5 sm:px-7 lg:col-span-2">
          <p className="text-[13px] font-medium">Built with</p>
          <ul className="mt-1 grid gap-x-10 sm:grid-cols-2 xl:grid-cols-3">{s.components.map((c) => <li key={c.name} className="flex justify-between gap-4 border-b border-line py-2 text-[13px]"><span className="min-w-0">{c.name}<span className="block text-muted">{c.model}</span></span><span className="shrink-0">{num(c.required)}</span></li>)}</ul>
        </div>
      )}
    </section>
  );
}

function AnswerDialog({ kind, r, marks, wanted, onClose }) {
  const { toast } = useUi();
  const wrong = r.rows.filter(([l]) => marks[l] === 'differ');
  const f = useForm({ comment: '', confirmed: false });
  const send = () => f.submit(async (v) => {
    await post(`/specs/${r.id}/decision`, { decision: kind, marks, wanted, ...v });
    refresh();
    toast(kind === 'confirmed' ? 'Specification confirmed. We can start preparing your order.' : 'Sent. You will get the corrected specification to check again.');
    onClose();
    scrollTo({ top: 0, behavior: 'smooth' });
  });
  const ok = kind === 'confirmed';
  return (
    <Modal open onClose={onClose} title={ok ? 'Confirm this specification?' : 'Request changes'} note={`${r.sheet.product_name}, ${r.order_id}`}
      footer={<><Button onClick={onClose}>Go back</Button><Button kind="primary" busy={f.busy} disabled={ok && !f.v.confirmed} onClick={send}>{ok ? 'Confirm specification' : 'Send request'}</Button></>}>
      <div className="space-y-4">
        {ok ? <p>We reserve the components and build exactly this. You will still see photographs of the finished product before it ships.</p>
          : wrong.length > 0 ? <ul className="divide-y divide-line rounded-xl border border-line px-4">{wrong.map(([l, v]) => <li key={l} className="py-2.5"><span className="text-[13px] text-muted">{l}</span><p>{v} <ArrowRight size={14} className="mx-1 inline text-muted" /> <span className="font-medium">{wanted[l] || 'described below'}</span></p></li>)}</ul>
            : <p>You did not mark a line as wrong, so describe what has to change.</p>}
        <Textarea label={ok ? 'Comment' : 'Comment for the team'} rows={4} optional={ok || wrong.some(([l]) => wanted[l])} {...f.bind('comment')} />
        {ok && <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-well p-3.5"><input type="checkbox" className="mt-0.5 size-4.5" checked={f.v.confirmed} onChange={(e) => f.set('confirmed', e.target.checked)} /><span>I read every line, and this is what I want to order.</span></label>}
        <FormError>{f.general}</FormError>
      </div>
    </Modal>
  );
}

function Status({ r, order, staff, onSend }) {
  const can = useCan(), canSend = useCanSend();
  const { attempt } = useUi();
  if (r.status === 'pending') return staff && (
    <Notice tone="warn" icon={Clock} title={`Waiting for ${order.customer_name}`} action={canSend && <Button size="sm" icon={BellRinging} onClick={() => attempt(() => post(`/specs/${r.id}/remind`), 'Reminder sent').then(refresh)}>Send reminder</Button>}>Reply due {day(r.due_at)} ({dueText(r.days_left).toLowerCase()}). Only the customer can confirm.</Notice>
  );
  if (r.status === 'confirmed') return <Notice tone="ok" icon={CheckCircle} title={staff ? `${r.decided_name} confirmed this specification` : 'You confirmed this specification'} action={<Button size="sm" to={`/orders/${order.id}`}>View order<ArrowRight size={15} /></Button>}>{dateTime(r.decided_at)}{r.comment && `. “${r.comment}”`}</Notice>;
  if (r.status === 'withdrawn') return <Notice icon={Clock} title={staff ? `The order was changed after ${r.decided_name ? `${r.decided_name} confirmed it` : 'this was sent'}` : 'We are updating this specification'} action={staff && canSend && order.stage < 7 && <Button size="sm" kind="primary" icon={PaperPlaneTilt} onClick={onSend}>Send the updated version</Button>}>{staff ? 'The customer has to confirm the updated values.' : 'You will be notified when the updated version is ready to check.'}</Notice>;
  return (
    <Notice tone="bad" icon={PencilSimpleLine} title={staff ? `${r.decided_name} asked for corrections` : 'You asked for corrections'} action={staff && order.spec_status === 'changes' && <>{can('create') && <Button size="sm" kind={r.corrected ? undefined : 'primary'} icon={PencilSimple} to={`/orders/${order.id}/edit`}>{r.corrected ? 'Edit order' : 'Correct the order'}</Button>}{canSend && <Button size="sm" kind={r.corrected ? 'primary' : undefined} onClick={onSend}>{r.corrected ? 'Send the corrected version' : 'Send again'}</Button>}</>}>
      {dateTime(r.decided_at)}{r.comment && `. “${r.comment}”`}{!staff && ' The team has been told. You will get the corrected version to check again.'}
    </Notice>
  );
}

function Body({ d, staff }) {
  const [r, ...older] = d.reviews;
  const key = `soms.spec.${r.id}`;
  const [draft, setDraft] = useState(() => { try { return JSON.parse(sessionStorage.getItem(key)) || { marks: {}, wanted: {} }; } catch { return { marks: {}, wanted: {} }; } });
  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify(draft)); } catch { /* private mode */ } }, [draft, key]);
  const [dialog, setDialog] = useState(null);
  const photo = useApi(d.order.product_id ? '/products' : null).data?.find((p) => p.id === d.order.product_id)?.photo;
  const deciding = !staff && r.status === 'pending';
  const { marks, wanted } = deciding ? draft : r;
  const checked = r.rows.filter(([l]) => marks[l]).length, wrong = r.rows.filter(([l]) => marks[l] === 'differ').length;
  const big = 'flex items-center gap-4 rounded-xl border-2 px-5 py-4 text-left transition-colors active:translate-y-px disabled:pointer-events-none disabled:opacity-45';
  return (
    <div className="space-y-6">
      {!deciding && <Status r={r} order={d.order} staff={staff} onSend={() => setDialog('send')} />}
      {r.message && <p className="max-w-[80ch] rounded-xl bg-beige/60 px-4 py-3">{r.sent_name}: “{r.message}”</p>}
      <Sheet r={r} staff={staff} marks={marks} wanted={wanted} photo={photo}
        onMark={deciding && ((l, m) => setDraft((s) => ({ ...s, marks: { ...s.marks, [l]: m } })))} onWant={deciding && ((l, x) => setDraft((s) => ({ ...s, wanted: { ...s.wanted, [l]: x } })))} />
      {deciding && (
        <section aria-label="Your answer" className="rounded-2xl bg-beige p-5 sm:p-7">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div><h2 className="text-xl">Is this what you want?</h2><p className="mt-1 text-ink/80">We start building only after you confirm.</p></div>
            <p className="text-[13px]">{checked ? `${checked} of ${r.rows.length} lines checked` : 'No lines checked yet'}{wrong > 0 && <span className="ml-2 font-semibold text-bad">{wrong} marked wrong</span>}</p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <button type="button" disabled={wrong > 0} onClick={() => setDialog('confirmed')} className={cx(big, 'border-ok bg-ok text-white hover:opacity-92 dark:text-[#1d2a19]')}><CheckCircle size={32} weight="fill" className="shrink-0" /><span><span className="wide block text-base font-semibold">Confirm specification</span><span className="block text-[13px] opacity-90">{wrong ? 'Not possible while a line is marked wrong' : 'Every value is correct'}</span></span></button>
            <button type="button" onClick={() => setDialog('changes')} className={cx(big, 'border-brown bg-card hover:bg-well')}><PencilSimpleLine size={32} className="shrink-0" /><span><span className="wide block text-base font-semibold">Request changes</span><span className="block text-[13px] text-muted">Something has to be corrected first</span></span></button>
          </div>
        </section>
      )}
      {older.length > 0 && (
        <Card><CardHead icon={ClockCounterClockwise} title="Earlier versions" note="Every specification that was sent, and the answer to it" />
          <ol className="space-y-5">
            {older.map((x) => (
              <li key={x.id} className="border-t border-line pt-4 first:border-0 first:pt-0">
                <div className="flex flex-wrap items-center gap-3"><h3 className="text-sm">Version {x.round}</h3><SpecBadge status={x.status} /></div>
                <p className="mt-1 text-[13px] text-muted">Sent by {x.sent_name}, {dateTime(x.sent_at)}{x.decided_at && x.decided_name && `. Answered ${dateTime(x.decided_at)}`}</p>
                {x.rows.filter(([l]) => x.marks[l] === 'differ').map(([l, v]) => <p key={l} className="mt-1.5">{l}: {v} <ArrowRight size={14} className="mx-1 inline text-muted" /> <span className="font-medium">{x.wanted[l] || 'see the comment'}</span></p>)}
                {x.comment && <p className="mt-1.5 max-w-[70ch]">“{x.comment}”</p>}
              </li>
            ))}
          </ol>
        </Card>
      )}
      {dialog === 'send' ? <SendSpec order={d.order} spec={r} onClose={() => setDialog(null)} /> : dialog && <AnswerDialog kind={dialog} r={r} marks={marks} wanted={wanted} onClose={() => setDialog(null)} />}
    </div>
  );
}

export function SpecDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const staff = user.role !== 'customer';
  const canSend = useCanSend();
  const [send, setSend] = useState(false);
  const q = useApi(`/specs/order/${id}`);
  return (
    <Load q={q} rows={4}>
      {(d) => {
        const r = d.reviews[0];
        const deciding = !staff && r?.status === 'pending';
        return (
          <>
            <PageHead sticker="specifications" back={{ to: '/specifications', label: 'Specifications' }} title={deciding ? 'Check your specification' : d.order.product_name}
              note={<span className="flex flex-wrap items-center gap-x-3 gap-y-1.5"><Link to={`/orders/${d.order.id}`} className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-brown">{d.order.id}</Link>{staff && <span>{d.order.customer_name}</span>}{r && <SpecBadge status={r.status} customer={!staff} />}{r?.round > 1 && <span>Version {r.round}</span>}{deciding && <span className={cx(r.days_left < 0 && 'font-medium text-bad')}>Reply by {day(r.due_at)}</span>}</span>} />
            {r ? <Body key={r.id} d={d} staff={staff} /> : (
              <Card><Empty icon={ClipboardText} title={staff ? 'Not sent to the customer yet' : 'We are preparing your specification'} action={staff ? canSend && <span className="flex gap-2"><Button to={`/orders/${d.order.id}`}>Review order</Button><Button kind="primary" icon={PaperPlaneTilt} onClick={() => setSend(true)}>Send specification</Button></span> : <Button to={`/orders/${d.order.id}`}>View order</Button>}>{staff ? 'Check the order first, then send it.' : 'You will be notified when it is ready for you to check.'}</Empty></Card>
            )}
            {send && <SendSpec order={d.order} onClose={() => setSend(false)} />}
          </>
        );
      }}
    </Load>
  );
}
