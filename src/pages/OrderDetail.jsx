import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowBendUpLeft, ArrowRight, Check, CheckCircle, ClipboardText, ClockCounterClockwise, Copy, Cpu, IdentificationBadge, ListChecks, LockSimple, Package, PaperPlaneTilt, PencilSimple, Plus, Receipt, SealCheck, Trash, UploadSimple, UserCircle, Warning, X, XCircle } from '@phosphor-icons/react';
import { useAuth, useCan } from '../lib/auth.jsx';
import { del, patch, post, refresh, useApi, useMeta } from '../lib/api.js';
import { STAGE_LABELS, dateTime, day, dueText, inr, num, plural } from '../lib/format.js';
import { Badge, Button, Card, CardHead, Empty, Facts, Field, FormError, Input, Load, Modal, Notice, PageHead, Priority, Select, SpecBadge, Textarea, TextLink, VerificationBadge, cx, useForm, useUi } from '../components/ui.jsx';
import { Sticker, replay } from '../components/Stickers.jsx';
import { StageTrack } from '../components/StageTrack.jsx';
import { SpecFacts } from '../components/Spec.jsx';
import { TaskList } from '../components/bits.jsx';
import { FixButton, isSent, MismatchValues, SOURCES } from '../components/Mismatch.jsx';
import { useDeleteOrder } from './Orders.jsx';
import { SendSpec } from './Specifications.jsx';

function StageDialog({ order, to, title, note, action, tracking, back, onClose }) {
  const f = useForm({ note: '', tracking: '', stage: back ? String(Math.min(order.stage - 1, 4)) : String(to) });
  const { toast } = useUi();
  const go = () => f.submit(async (v) => { await post(`/orders/${order.id}/stage`, { stage: Number(v.stage), note: v.note, tracking: v.tracking }); refresh(); toast(`${order.id} moved to ${STAGE_LABELS[v.stage - 1]}`); onClose(); });
  return (
    <Modal open onClose={onClose} title={title} note={note} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" busy={f.busy} onClick={go}>{action}</Button></>}>
      <div className="space-y-4">
        {back && <Select label="Move back to" {...f.bind('stage')} options={STAGE_LABELS.slice(0, order.stage - 1).map((l, i) => ({ value: String(i + 1), label: l })).filter((o) => o.value !== '6')} hint={order.verification_status === 'approved' || order.verification_status === 'pending' ? 'The current customer verification will no longer count. You will need to upload the product again.' : undefined} />}
        {tracking && <Input label="Tracking reference" optional placeholder="Courier name and number" {...f.bind('tracking')} />}
        <Textarea label="Internal note" optional {...f.bind('note')} />
        <FormError>{f.general}</FormError>
      </div>
    </Modal>
  );
}
function QcDialog({ order, onClose }) {
  const f = useForm({ note: '' });
  const { toast } = useUi();
  return (
    <Modal open onClose={onClose} title="Record a failed inspection" note="The order goes back to production so it can be corrected." footer={<><Button onClick={onClose}>Cancel</Button><Button kind="danger" busy={f.busy} onClick={() => f.submit(async (v) => { await post(`/orders/${order.id}/qc`, { result: 'failed', note: v.note }); refresh(); toast('Returned to production'); onClose(); })}>Return to production</Button></>}>
      <Textarea label="What failed?" required {...f.bind('note')} /><div className="mt-4"><FormError>{f.general}</FormError></div>
    </Modal>
  );
}
export function ProgressEditor({ order, onSaved }) {
  const [v, setV] = useState(order.progress);
  const [due, setDue] = useState(order.production_due || '');
  const [busy, setBusy] = useState(false);
  const { attempt } = useUi();
  const save = async () => { setBusy(true); const ok = await attempt(() => post(`/orders/${order.id}/progress`, { progress: v, production_due: due }), 'Progress saved'); setBusy(false); if (ok) { refresh(); onSaved?.(); } };
  return (
    <div className="grid items-end gap-x-6 gap-y-4 sm:grid-cols-[1fr_11rem_auto]">
      <Field label={`${v}% complete`}>{(id) => <input id={id} type="range" min="0" max="100" step="5" value={v} onChange={(e) => setV(Number(e.target.value))} className="h-9.5 w-full accent-[var(--brown)]" />}</Field>
      <Input label="Expected completion" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
      <Button onClick={save} busy={busy} disabled={v === order.progress && due === order.production_due}>Save progress</Button>
    </div>
  );
}

function Reported({ rows }) {
  return rows.map((m) => (
    <div key={m.id} className="mt-4 space-y-2.5">
      <MismatchValues m={m} />
      <p className="text-[13px] text-ink/80">{m.note && <span className="mb-0.5 block text-sm text-ink">“{m.note}”</span>}Reported by {m.reported_name}, {dateTime(m.created_at)}</p>
    </div>
  ));
}
/** Which open alerts the current step already shows, so they do not appear twice. */
const shownInStep = (o, m, builds) => (m.source === 'specification' ? o.spec_status === 'changes' : builds && o.spec_status === 'confirmed' && (m.source === 'component' ? o.stage === 3 : o.stage === 6 && ['rejected', 'modification'].includes(o.verification_status)));

/** Before anything is built, and again whenever an ordered value changes, the customer has to confirm the specification. */
function SpecStep({ o }) {
  const reported = o.spec_status === 'changes' && o.alerts.filter((m) => m.source === 'specification');
  const can = useCan();
  const [send, setSend] = useState(false);
  if (o.spec_status === 'confirmed' || o.stage > 6) return null;
  const maySend = can('create') || can('production');
  const again = !!o.spec;
  const edit = (kind, label) => can('create') && <Button kind={kind} icon={PencilSimple} to={`/orders/${o.id}/edit`}>{label}</Button>;
  const sendIt = (label) => maySend && <Button kind="primary" icon={PaperPlaneTilt} onClick={() => setSend(true)}>{label}</Button>;
  const b = {
    none: { t: again ? 'Send the updated specification' : 'Check the order and send the specification', d: again ? `The order changed after ${o.customer_name} last saw it. They have to confirm the new values.` : `${o.customer_name} confirms every value before production${o.placed_by === 'customer' ? '. They placed this order in the customer portal, so check their values and the components first' : ''}.`, a: <>{edit(undefined, 'Edit order')}{sendIt('Send specification')}</> },
    pending: { t: `Waiting for ${o.customer_name} to confirm the specification`, d: `Sent ${dateTime(o.spec?.sent_at)}. Reply due ${day(o.spec?.due_at)}. Production stays locked until they confirm.`, a: <Button to={`/specifications/${o.id}`} icon={ClipboardText}>Open specification</Button> },
    changes: o.spec?.corrected
      ? { t: 'Corrected. Send the updated specification', d: `Check it against what ${o.customer_name} asked for. They have to confirm the new values.`, a: <>{edit(undefined, 'Edit order')}{sendIt('Send specification')}</> }
      : { t: `${o.customer_name} asked to correct the specification`, d: 'Correct the order, then send the updated specification.', tone: 'bad', a: <><Button to={`/specifications/${o.id}`}>Read request</Button>{can('create') ? edit('primary', 'Correct the order') : sendIt('Send again')}</> },
  }[o.spec_status];
  return (
    <Card tone={b.tone || 'beige'} className="sticker-host" onPointerEnter={replay}>
      <div className="flex flex-wrap items-center gap-4"><Sticker name="specifications" className="size-12" /><div className="min-w-0 flex-1 basis-60"><h2 className="text-[15px]">{b.t}</h2><p className="mt-0.5 max-w-[68ch] text-ink/80">{b.d}</p></div><div className="flex flex-wrap gap-2">{b.a}</div></div>
      {reported && <Reported rows={reported} />}
      {send && <SendSpec order={o} spec={o.spec} onClose={() => setSend(false)} />}
    </Card>
  );
}

/** The one thing to do next, depending on where the order is. */
function NextStep({ o }) {
  const can = useCan();
  const { user } = useAuth();
  const { attempt } = useUi();
  const [dialog, setDialog] = useState(null);
  const move = (to, text) => attempt(() => post(`/orders/${o.id}/stage`, { stage: to }), text).then((r) => r && refresh());
  const pass = () => attempt(() => post(`/orders/${o.id}/qc`, { result: 'passed' }), 'Inspection recorded as passed').then((r) => r && refresh());
  if (!can('production')) return null;
  const missing = o.components.filter((c) => c.missing > 0), wrong = o.components.filter((c) => c.check_status === 'mismatch'), unchecked = o.components.filter((c) => c.check_status !== 'ok');
  if (o.stage < 3) return null;
  const body = {
    3: !o.components.length
      ? { t: 'Add the components this product needs', d: 'Production can start when they are reserved and checked.', a: can('create') && <Button kind="primary" icon={Plus} to={`/orders/${o.id}/edit`}>Add components</Button> }
      : wrong.length
      ? { t: `${plural(wrong.length, 'component does', 'components do')} not match the order`, d: 'Get the right component from the store, then check it again in the list below.', a: <Button icon={LockSimple} disabled>Start production</Button>, tone: 'bad' }
      : missing.length
      ? { t: `${plural(missing.length, 'component is', 'components are')} missing`, d: 'Production can start when every component is reserved. New stock is given to waiting orders automatically, most urgent first.', a: <Button icon={LockSimple} disabled>Start production</Button>, tone: 'bad' }
      : unchecked.length
      ? { t: 'Check the components against the order', d: `Everything is reserved. Take each part from the shelf, compare it with the list below and confirm it. ${o.components.length - unchecked.length} of ${o.components.length} checked.`, a: <Button icon={LockSimple} disabled>Start production</Button> }
      : { t: 'Every component is in stock and checked', d: 'Starting production issues them from the store.', a: <Button kind="primary" onClick={() => move(4, 'Production started')}>Start production</Button> },
    4: { t: 'In production', d: `Started ${day(o.production_start)}, expected to finish ${day(o.production_due)}.`, x: <ProgressEditor key={o.progress + o.production_due} order={o} />, a: <Button kind="primary" disabled={o.progress < 100 || o.spec_status !== 'confirmed'} title={o.spec_status !== 'confirmed' ? 'The customer has to confirm the changed specification first' : o.progress < 100 ? 'Reaches inspection at 100%' : undefined} onClick={() => move(5, 'Sent to quality inspection')}>Send to inspection</Button> },
    5: o.qc_status === 'passed'
      ? { t: 'Inspection passed', d: `${o.qc_note ? `${o.qc_note}. ` : ''}Photograph the finished product and send it to the customer.`, a: can('upload') && <Button kind="primary" icon={UploadSimple} to={`/verification/new?order=${o.id}`}>Upload for verification</Button> }
      : { t: 'Record the inspection result', d: 'Passing it unlocks the upload for customer verification.', a: <><Button icon={XCircle} onClick={() => setDialog('qc')}>Failed</Button><Button kind="primary" icon={CheckCircle} onClick={pass}>Passed</Button></> },
    6: {
      pending: { t: 'Waiting for the customer', d: `Only ${o.customer_name} can approve this product. Dispatch stays locked until then.`, a: <Button to={`/verification/${o.id}`} icon={SealCheck}>Open verification</Button> },
      rejected: { t: 'The customer rejected this product', d: 'Read the reason, correct the product and upload new photographs.', tone: 'bad', a: <><Button to={`/verification/${o.id}`}>Read remarks</Button>{can('upload') && <Button kind="primary" icon={UploadSimple} to={`/verification/new?order=${o.id}`}>Upload corrected product</Button>}</> },
      modification: { t: 'The customer asked for changes', d: 'Make the changes, then send the modified product back for verification.', tone: 'warn', a: <><Button to={`/verification/${o.id}`}>Read request</Button>{can('upload') && <Button kind="primary" icon={UploadSimple} to={`/verification/new?order=${o.id}`}>Upload modified product</Button>}</> },
      approved: { t: 'Approved by the customer', d: 'The product can now move to dispatch.', a: <Button kind="primary" onClick={() => move(7, 'Approved for dispatch')}>Approve for dispatch</Button> },
    }[o.verification_status],
    7: { t: 'Ready to dispatch', d: 'The customer approved the actual product. Add the courier reference when it leaves.', a: <Button kind="primary" onClick={() => setDialog('dispatch')}>Mark as dispatched</Button> },
    8: { t: 'On the way', d: o.tracking ? `Tracking reference ${o.tracking}.` : `Dispatched ${dateTime(o.dispatched_at)}.`, a: <Button kind="primary" onClick={() => move(9, 'Order delivered')}>Mark as delivered</Button> },
  }[o.stage];
  if (!body || (o.spec_status !== 'confirmed' && o.stage > 4 && o.stage < 7)) return null;
  return (
    <Card tone={body.tone || 'beige'} className="sticker-host" onPointerEnter={replay}>
      <div className="flex flex-wrap items-center gap-4">
        <Sticker name={{ 3: 'inventory', 4: 'production', 5: o.qc_status === 'passed' ? 'upload' : 'verification', 6: 'verification', 7: 'orders', 8: 'track' }[o.stage]} className="size-12" />
        <div className="min-w-0 flex-1 basis-60"><h2 className="text-[15px]">{body.t}</h2><p className="mt-0.5 max-w-[68ch] text-ink/80">{body.d}</p>
          {o.stage === 3 && missing.length > 0 && <ul className="mt-3 space-y-1">{missing.map((c) => <li key={c.id} className="flex items-center gap-2"><Warning size={16} className="text-bad" /><Link to={`/inventory?open=${c.id}`} className="underline decoration-line-strong underline-offset-2">{c.name}</Link><span className="text-muted">{num(c.missing)} of {num(c.required)} missing</span></li>)}</ul>}
        </div>
        <div className="flex flex-wrap gap-2">
          {user.role === 'admin' && o.stage > 1 && o.stage < 8 && <Button kind="quiet" icon={ArrowBendUpLeft} onClick={() => setDialog('back')}>Move back</Button>}
          {body.a}
        </div>
      </div>
      {o.stage !== 4 && <Reported rows={o.alerts.filter((m) => m.source !== 'specification' && shownInStep(o, m, true))} />}
      {body.x && <div className="mt-5 border-t border-line-strong pt-4">{body.x}</div>}
      {dialog === 'dispatch' && <StageDialog order={o} to={8} title="Dispatch this order" note={`${plural(o.quantity, 'unit')} to ${o.customer_name}`} action="Mark as dispatched" tracking onClose={() => setDialog(null)} />}
      {dialog === 'back' && <StageDialog order={o} back title="Move the order back" action="Move back" onClose={() => setDialog(null)} />}
      {dialog === 'qc' && <QcDialog order={o} onClose={() => setDialog(null)} />}
    </Card>
  );
}

function MismatchDialog({ order, part, onClose }) {
  const f = useForm({ found: '', note: '' });
  const { toast } = useUi();
  const save = () => f.submit(async (v) => { await post(`/orders/${order.id}/components/${part.id}/check`, { result: 'mismatch', ...v }); refresh(); toast('Mismatch reported. Production is on hold.'); onClose(); });
  return (
    <Modal open onClose={onClose} title={`${part.name} does not match`} note={`Ordered: ${part.brand} ${part.model}`} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="danger" busy={f.busy} onClick={save}>Report mismatch</Button></>}>
      <div className="space-y-4">
        <Input label="What did you find?" required placeholder="Model or value printed on the part" {...f.bind('found')} />
        <Textarea label="Note" optional placeholder="Where it was, how many are affected" {...f.bind('note')} />
        <FormError>{f.general}</FormError>
      </div>
    </Modal>
  );
}
/** Checking parts against the order, one by one, before they are issued to production. */
function PartCheck({ o, c, may, onWrong }) {
  const { attempt } = useUi();
  const [busy, setBusy] = useState(false);
  const ok = async () => { setBusy(true); const r = await attempt(() => post(`/orders/${o.id}/components/${c.id}/check`, { result: 'ok' }), `${c.name} checked`); setBusy(false); if (r) refresh(); };
  if (c.missing) return <Badge tone="bad">{num(c.missing)} missing</Badge>;
  if (c.check_status === 'ok') return <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1"><span className="flex items-center gap-1.5 text-[13px] font-medium text-ok" title={`${c.check_name}, ${dateTime(c.check_at)}`}><Check size={14} weight="bold" />Checked by {c.check_name}</span>{may && <button type="button" onClick={onWrong} className="rounded text-[13px] text-muted underline decoration-line-strong underline-offset-4 hover:text-bad">Report mismatch</button>}</span>;
  if (!may) return c.check_status === 'mismatch' ? <Badge tone="bad">Mismatch</Badge> : <Badge>Not checked</Badge>;
  return <span className="flex flex-wrap items-center justify-end gap-2">{c.check_status === 'mismatch' && <Badge tone="bad">Mismatch</Badge>}<Button size="sm" icon={Check} busy={busy} onClick={ok}>{c.check_status === 'mismatch' ? 'Right part now' : 'Matches'}</Button>{c.check_status !== 'mismatch' && <Button size="sm" kind="quiet" icon={X} onClick={onWrong}>Wrong part</Button>}</span>;
}
function Components({ o }) {
  const { user } = useAuth();
  const can = useCan();
  const { hash } = useLocation();
  const box = useRef(null);
  const [wrong, setWrong] = useState(null);
  useEffect(() => { if (hash === '#components') box.current?.scrollIntoView({ block: 'center' }); }, [hash]);
  const customer = user.role === 'customer', checking = !customer && o.stage === 3 && !o.consumed;
  return (
    <div ref={box}><Card pad={false}>
      <div className="px-5 pt-5"><CardHead icon={Cpu} title="Required components" note={!customer && (o.consumed ? 'Issued to production' : checking ? 'Compare each part from the shelf with this list' : o.components.length ? 'Reserved from stock as it becomes available' : undefined)} className="mb-2" /></div>
      {!o.components.length ? <p className="px-5 pb-5 text-muted">{customer ? 'We are still putting together the component list.' : <>No components are linked to this order{can('create') && <>. <Link to={`/orders/${o.id}/edit`} className="underline underline-offset-4">Add components</Link></>}.</>}</p>
        : checking ? (
          <ul className="divide-y divide-line border-t border-line">
            {o.components.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 px-5 py-3">
                <div className="min-w-0 flex-1 basis-56"><Link to={`/inventory?open=${c.id}`} className="font-medium hover:underline">{c.name}</Link><p className="text-[13px] text-muted">{c.brand} {c.model}{c.location && `, shelf ${c.location}`}</p></div>
                <span className="text-[13px]">{num(c.reserved)} of {num(c.required)} reserved</span>
                <PartCheck o={o} c={c} may={can('production') || can('stock')} onWrong={() => setWrong(c)} />
              </li>
            ))}
          </ul>
        ) : <div className="scroll-slim overflow-x-auto pb-2"><table className={cx('w-full text-left', !customer && 'min-w-[420px]')}><thead className="text-[13px] text-muted"><tr className="border-b border-line"><th className="px-5 py-2 font-medium">Component</th><th className={cx('py-2 text-right font-medium', customer ? 'px-5' : 'px-3')}>Required</th>{!customer && <><th className="px-3 py-2 text-right font-medium">Reserved</th><th className="px-5 py-2 text-right font-medium">Status</th></>}</tr></thead>
                      <tbody className="divide-y divide-line">{o.components.map((c) => <tr key={c.id}><td className="px-5 py-2.5">{customer ? c.name : <Link to={`/inventory?open=${c.id}`} className="hover:underline">{c.name}</Link>}<span className="block text-[13px] text-muted">{c.brand} {c.model}</span></td><td className={cx('py-2.5 text-right', customer ? 'px-5' : 'px-3')}>{num(c.required)}</td>{!customer && <><td className="px-3 py-2.5 text-right">{o.consumed ? num(c.required) : num(c.reserved)}</td><td className="px-5 py-2.5 text-right">{o.consumed ? <Badge>Issued</Badge> : c.missing ? <Badge tone="bad">{num(c.missing)} missing</Badge> : <Badge tone="ok">Reserved</Badge>}</td></>}</tr>)}</tbody></table></div>}
      {wrong && <MismatchDialog order={o} part={wrong} onClose={() => setWrong(null)} />}
    </Card></div>
  );
}
function Alerts({ o }) {
  const builds = useCan()('production');
  return o.alerts.filter((m) => !shownInStep(o, m, builds)).map((m) => {
    const S = SOURCES[m.source];
    return (
      <Card key={m.id} tone={isSent(m) ? 'warn' : 'bad'}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 basis-72 gap-3"><Warning size={20} className="mt-0.5 shrink-0 text-bad" /><div><h2 className="text-[15px]">{S.label} mismatch: {m.title}</h2><p className="mt-0.5 text-[13px] text-ink/80">Reported by {m.reported_name}, {dateTime(m.created_at)}{m.note && `. “${m.note}”`}</p>{isSent(m) && <p className="mt-0.5 text-[13px] font-medium">Corrected version sent. The alert closes when {o.customer_name} agrees to it.</p>}</div></div>
          {m.source !== 'component' && <FixButton m={m} />}
        </div>
        {m.items.length > 0 && <div className="mt-3.5"><MismatchValues m={m} /></div>}
      </Card>
    );
  });
}

function Assignment({ o }) {
  const meta = useMeta();
  const { attempt } = useUi();
  const quick = (b, t) => attempt(() => patch(`/orders/${o.id}/quick`, b), t).then(refresh);
  return (
    <Card><CardHead icon={IdentificationBadge} title="Assignment" />
      <div className="space-y-4">
        <Select label="Employee" value={o.employee_id || ''} disabled={o.stage === 9} placeholder="Unassigned" options={meta?.employees.map((e) => ({ value: e.id, label: e.name })) || []} onChange={(e) => quick({ employee_id: e.target.value }, e.target.value ? 'Order assigned' : 'Assignment removed')} />
        <Select label="Priority" value={o.priority} disabled={o.stage === 9} options={meta?.priorities || []} onChange={(e) => quick({ priority: e.target.value }, 'Priority updated')} />
      </div>
    </Card>
  );
}
function Tasks({ o }) {
  const { user } = useAuth();
  const meta = useMeta();
  const { attempt } = useUi();
  const [adding, setAdding] = useState(false);
  const f = useForm({ title: '', employee_id: o.employee_id || '', due_date: '' });
  const admin = user.role === 'admin';
  if (!admin && !o.tasks.length) return null;
  return (
    <Card><CardHead icon={ListChecks} title="Tasks" action={admin && o.stage < 9 && !adding && <button type="button" className="flex items-center gap-1 rounded text-[13px] font-medium hover:underline" onClick={() => setAdding(true)}><Plus size={14} />Add task</button>} />
      {o.tasks.length > 0 ? <TaskList tasks={o.tasks} showOwner onDelete={admin ? (t) => attempt(() => del(`/tasks/${t.id}`), 'Task removed').then(refresh) : undefined} /> : !adding && <p className="text-muted">No tasks on this order.</p>}
      {adding && (
        <form className="mt-3 space-y-3 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); f.submit(async (v) => { await post('/tasks', { ...v, order_id: o.id }); refresh(); setAdding(false); f.set('title', ''); }); }}>
          <Input label="Task" required autoFocus {...f.bind('title')} />
          <div className="grid grid-cols-2 gap-3"><Select label="Employee" required placeholder="Choose" options={meta?.employees.map((e) => ({ value: e.id, label: e.name })) || []} {...f.bind('employee_id')} /><Input label="Due" type="date" optional {...f.bind('due_date')} /></div>
          <FormError>{f.general}</FormError>
          <div className="flex gap-2"><Button type="submit" kind="primary" size="sm" busy={f.busy}>Add task</Button><Button size="sm" kind="quiet" onClick={() => setAdding(false)}>Cancel</Button></div>
        </form>
      )}
    </Card>
  );
}
function Similar({ o }) {
  if (!o.similar?.length) return null;
  return (
    <Card><CardHead icon={Copy} title="Similar open orders" note="Easy to confuse with this one. Differences in what was ordered:" />
      <ul className="-my-1 divide-y divide-line">
        {o.similar.map((x) => (
          <li key={x.id} className="py-3">
            <div className="flex items-baseline justify-between gap-3"><Link to={`/orders/${x.id}`} className="min-w-0 truncate font-medium hover:underline">{x.product_name}</Link><span className="shrink-0 text-[13px] text-muted">{x.id}</span></div>
            <p className="text-[13px] text-muted">{x.customer}, {x.stage_label}</p>
            {x.differs.length === 0 ? <p className="mt-1.5 text-[13px]">Shared fields are the same. Check the customer name on the label.</p> : (
              <dl className="mt-2 space-y-1.5 text-[13px]">{x.differs.slice(0, 4).map((d) => <div key={d.label}><dt className="text-muted">{d.label}</dt><dd><span className="font-medium">{d.here}</span> here, {d.there} there</dd></div>)}</dl>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function OrderDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const q = useApi(`/orders/${id}`);
  const remove = useDeleteOrder();
  const admin = user.role === 'admin', customer = user.role === 'customer';
  const can = useCan();
  return (
    <Load q={q}>
      {(o) => (
        <>
          <PageHead sticker="orders" back={{ to: '/orders', label: customer ? 'My orders' : 'Orders' }} title={o.product_name} note={<span className="flex flex-wrap items-center gap-x-3 gap-y-1.5"><span className="font-medium text-ink">{o.id}</span>{!customer && <Priority value={o.priority} />}{['pending', 'changes'].includes(o.spec_status) && <SpecBadge status={o.spec_status} />}{o.verification_status !== 'none' && <VerificationBadge status={o.verification_status} />}{o.delayed && <Badge tone="bad">{dueText(o.days_left)}</Badge>}{o.is_short && <Badge tone="bad">Components missing</Badge>}</span>}>
            {admin && <Button icon={Trash} kind="quiet" disabled={o.stage >= 8} onClick={async () => { if (await remove(o)) nav('/orders'); }}>Delete</Button>}
            {can('create') && <Button icon={PencilSimple} disabled={o.stage === 9} to={o.stage === 9 ? undefined : `/orders/${o.id}/edit`}>Edit</Button>}
            {admin && (o.invoice_id ? <Button icon={Receipt} to={`/invoices/${o.invoice_id}`}>Invoice</Button> : <Button icon={Receipt} to={`/invoices?new=${o.id}`}>Create invoice</Button>)}
            {customer && o.invoice_id && <Button icon={Receipt} to={`/invoices/${o.invoice_id}`}>Invoice</Button>}
          </PageHead>
          <div className="space-y-5">
            {customer && o.spec_status === 'pending' && <Notice tone="warn" icon={ClipboardText} title="Please check your specification" action={<Button kind="primary" to={`/specifications/${o.id}`}>Check and confirm<ArrowRight size={17} /></Button>}>We start building after you confirm that every value is correct.</Notice>}
            {customer && o.verification_status === 'pending' && <Notice tone="warn" icon={SealCheck} title="Your product is ready for verification!" action={<Button kind="primary" to={`/verification/${o.id}`}>Compare and decide<ArrowRight size={17} /></Button>}>Please review the actual product before approval.</Notice>}
            <Card><div className="pt-1 pb-2"><StageTrack stage={o.stage} spec={o.spec_status} verification={o.verification_status} progress={o.progress} /></div></Card>
            {!customer && <SpecStep o={o} />}
            {!customer && <NextStep o={o} />}
            {!customer && <Alerts o={o} />}
            <div className="grid grid-cols-12 items-start gap-5">
              <div className={cx('col-span-12 space-y-5', customer ? 'lg:col-span-8' : 'xl:col-span-8')}>
                <Card>
                  <CardHead icon={ClipboardText} title="Product specification" note={o.category} action={o.spec && <span className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-1">{o.stage < 9 && <SpecBadge status={o.spec_status} customer={customer} />}<TextLink to={`/specifications/${o.id}`}>Confirmation</TextLink></span>} />
                  <SpecFacts order={o} extra={[['Customer requirements', o.requirements]]} />
                </Card>
                <Components o={o} />
                <Card><CardHead icon={ClockCounterClockwise} title="Order history" action={o.verification_status !== 'none' && <TextLink to={`/verification/${o.id}`}>Verification history</TextLink>} />
                  {!o.history.length && <Empty title="No activity yet" />}
                  <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-px before:bg-line-strong">
                    {o.history.map((h) => <li key={h.id} className="relative pl-7"><span className={cx('absolute top-[5px] left-0 size-[11px] rounded-full border-2 border-card', h.kind === 'status' ? 'bg-brown' : h.kind === 'verification' ? 'rounded-[3px] bg-warn' : 'bg-line-strong')} /><p className="break-words">{h.text}</p><p className="text-[13px] text-muted">{h.actor_name}, {dateTime(h.created_at)}</p></li>)}
                  </ol>
                </Card>
              </div>
              <div className={cx('col-span-12 space-y-5', customer ? 'lg:col-span-4' : 'xl:col-span-4')}>
                <Card><CardHead icon={Package} title="Order" />
                  <Facts rows={[['Order date', day(o.order_date)], ['Expected delivery', day(o.due_date)], ['Current status', o.stage_label], ['Placed by', o.placed_by === 'customer' ? (customer ? 'You, in the customer portal' : 'Customer, in the portal') : customer ? undefined : 'Staff'], customer && o.employee_name && ['Handled by', o.employee_name], (admin || customer) && o.unit_price > 0 && ['Unit price', inr(o.unit_price)], customer && !o.unit_price && o.stage < 9 && ['Price', 'To be confirmed'], (admin || customer) && o.unit_price > 0 && ['Order value', `${inr(o.unit_price * o.quantity)}\nbefore tax`], o.tracking && ['Tracking', o.tracking], o.delivered_at && ['Delivered', day(o.delivered_at)]]} />
                </Card>
                {!customer && <Card><CardHead icon={UserCircle} title="Customer" action={admin && <TextLink to={`/customers?open=${o.customer_id}`}>Profile</TextLink>} /><Facts rows={[['Company', o.customer.company], ['Contact', o.contact_name], ['Email', <a href={`mailto:${o.contact_email}`} className="underline decoration-line-strong underline-offset-2">{o.contact_email}</a>], ['Phone', <a href={`tel:${o.contact_phone}`} className="underline decoration-line-strong underline-offset-2">{o.contact_phone}</a>], ['Address', o.customer.address]]} /></Card>}
                {admin && <Assignment o={o} />}
                {!customer && <Tasks o={o} />}
                {!customer && <Similar o={o} />}
              </div>
            </div>
          </div>
        </>
      )}
    </Load>
  );
}

