import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Check, Cpu, MagnifyingGlass, PencilSimple, Plus, Trash } from '@phosphor-icons/react';
import { useAuth, useCan } from '../lib/auth.jsx';
import { del, patch, post, refresh, useApi, useMeta } from '../lib/api.js';
import { STAGE_LABELS, dateTime, inr, num, plural } from '../lib/format.js';
import { Badge, Button, Card, Empty, Facts, FormError, HeadBadge, Input, Load, Modal, Notice, PageHead, Select, StockBadge, Table, Tabs, cx, useForm, useUi } from '../components/ui.jsx';

function PartForm({ part, onClose }) {
  const meta = useMeta();
  const { toast } = useUi();
  const f = useForm(part || { name: '', category: '', brand: '', model: '', supplier: '', location: '', reorder_level: '', unit_cost: '', on_hand: '' });
  const save = () => f.submit(async (v) => {
    const body = { ...v, reorder_level: Number(v.reorder_level || 0), unit_cost: Number(v.unit_cost || 0), on_hand: Number(v.on_hand || 0) };
    const c = part ? await patch(`/inventory/${part.id}`, body) : await post('/inventory', body);
    refresh(); toast(part ? `${c.name} updated` : `${c.name} added as ${c.id}`); onClose();
  });
  return (
    <Modal open onClose={onClose} title={part ? `Edit ${part.name}` : 'Add component'} note={part?.id || 'The component ID is generated when you save.'} size="max-w-2xl" footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" busy={f.busy} onClick={save}>{part ? 'Save changes' : 'Add component'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input wrap="sm:col-span-2" label="Component name" required {...f.bind('name')} />
        <Select label="Category" required placeholder="Choose a category" options={meta?.componentCategories || []} {...f.bind('category')} />
        <Input label="Brand" required {...f.bind('brand')} />
        <Input label="Model number" required {...f.bind('model')} />
        <Input label="Supplier" optional {...f.bind('supplier')} />
        <Input label="Store location" optional placeholder="A1-04" {...f.bind('location')} />
        <Input label="Unit cost (₹)" type="number" min="0" step="0.01" {...f.bind('unit_cost')} />
        <Input label="Reorder level" type="number" min="0" hint="You get an alert at or below this." {...f.bind('reorder_level')} />
        {!part && <Input label="Opening quantity" type="number" min="0" {...f.bind('on_hand')} />}
        <div className="sm:col-span-2"><FormError>{f.general}</FormError></div>
      </div>
    </Modal>
  );
}
function MoveForm({ part, type, onClose }) {
  const { toast } = useUi();
  const f = useForm({ quantity: '', reason: type === 'in' ? `Received from ${part.supplier || 'supplier'}` : '' });
  const free = part.on_hand - part.reserved;
  const save = () => f.submit(async (v) => { const c = await post(`/inventory/${part.id}/moves`, { type, quantity: Number(v.quantity), reason: v.reason }); refresh(); toast(`${c.name}: ${num(c.on_hand)} on hand`); onClose(); });
  return (
    <Modal open onClose={onClose} title={type === 'in' ? 'Record stock-in' : 'Record stock-out'} note={`${part.name}, ${num(part.on_hand)} on hand${part.reserved ? `, ${num(part.reserved)} reserved` : ''}`} size="max-w-md" footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" busy={f.busy} onClick={save}>{type === 'in' ? 'Add to stock' : 'Take out of stock'}</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Input label="Quantity" type="number" min="1" max={type === 'out' ? free : undefined} required autoFocus hint={type === 'out' ? `Up to ${num(free)} can be taken out.` : part.remaining < 0 ? `Open orders are short by ${num(-part.remaining)}.` : undefined} {...f.bind('quantity')} />
        <Input label="Reason" required placeholder={type === 'out' ? 'Damaged, test sample, count correction' : ''} {...f.bind('reason')} />
        <FormError>{f.general}</FormError><button type="submit" hidden />
      </form>
    </Modal>
  );
}
function PartDrawer({ id, onClose, onEdit, onMove }) {
  const { user } = useAuth();
  const can = useCan();
  const { confirm, attempt } = useUi();
  const q = useApi(`/inventory/${id}`);
  const c = q.data;
  const remove = async () => { if (await confirm({ title: `Delete ${c.name}?`, body: 'Its stock records are deleted too.', action: 'Delete component', danger: true }) && await attempt(() => del(`/inventory/${c.id}`), `${c.name} deleted`)) { onClose(); refresh(); } };
  return (
    <Modal open drawer onClose={onClose} title={c?.name || 'Component'} note={c && `${c.id}, ${c.brand} ${c.model}`}
      footer={c && <>{user.role === 'admin' && <><Button kind="quiet" icon={Trash} onClick={remove} className="mr-auto">Delete</Button><Button icon={PencilSimple} onClick={() => onEdit(c)}>Edit</Button></>}{can('stock') && <><Button icon={ArrowUp} onClick={() => onMove(c, 'out')}>Stock-out</Button><Button kind="primary" icon={ArrowDown} onClick={() => onMove(c, 'in')}>Stock-in</Button></>}</>}>
      <Load q={q} rows={4}>
        {() => (
          <div className="space-y-7">
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-4">{[['Available', c.on_hand], ['Reserved', c.reserved], ['Required', c.required], ['Remaining', c.remaining]].map(([k, n]) => <div key={k} className="bg-card px-4 py-3"><dt className="text-[13px] text-muted">{k}</dt><dd className={cx('wide mt-0.5 text-xl font-semibold', n < 0 && 'text-bad')}>{num(n)}</dd></div>)}</dl>
            {c.remaining < 0 && <Notice tone="bad" title={`${num(-c.remaining)} more needed for open orders`}>New stock is handed to the waiting orders automatically, most urgent first.</Notice>}
            <Facts rows={[['Stock status', <StockBadge status={c.status} />], ['Category', c.category], ['Supplier', c.supplier], ['Store location', c.location], ['Reorder level', num(c.reorder_level)], ['Unit cost', inr(c.unit_cost)]]} />
            <section><h3 className="mb-2">Linked orders</h3>{!c.orders.length ? <p className="text-muted">Not used in any order yet.</p> : <ul className="divide-y divide-line">{c.orders.map((o) => <li key={o.id} className="flex items-center justify-between gap-4 py-2.5"><span className="min-w-0"><Link to={`/orders/${o.id}`} className="font-medium hover:underline">{o.id}</Link><span className="block truncate text-[13px] text-muted">{o.product_name}, {STAGE_LABELS[o.stage - 1]}</span></span><span className="shrink-0 text-right">{num(o.required)}<span className="block text-[13px] text-muted">{o.consumed ? 'issued' : o.reserved < o.required ? <span className="text-bad">{num(o.required - o.reserved)} missing</span> : 'reserved'}</span></span></li>)}</ul>}</section>
            <section><h3 className="mb-2">Stock records</h3><ul className="divide-y divide-line">{c.moves.map((m) => <li key={m.id} className="flex items-start justify-between gap-4 py-2.5"><span className="min-w-0">{m.reason}{m.order_id && `, ${m.order_id}`}<span className="block text-[13px] text-muted">{m.actor_name}, {dateTime(m.created_at)}</span></span><span className="shrink-0 text-right"><span className={cx('font-semibold', m.type === 'in' && 'text-ok')}>{m.type === 'in' ? '+' : '−'}{num(m.quantity)}</span><span className="block text-[13px] text-muted">{num(m.balance)} left</span></span></li>)}</ul></section>
          </div>
        )}
      </Load>
    </Modal>
  );
}
function Records() {
  const [type, setType] = useState('');
  const q = useApi(`/inventory/moves${type ? `?type=${type}` : ''}`, { placeholderData: (d) => d });
  return (
    <>
      <div className="flex gap-1 border-b border-line px-3 py-2">{[['', 'All records'], ['in', 'Stock-in'], ['out', 'Stock-out']].map(([v, l]) => <button key={v} type="button" aria-pressed={type === v} onClick={() => setType(v)} className={cx('rounded-lg px-3 py-1.5', type === v ? 'bg-beige font-semibold' : 'text-muted hover:bg-well')}>{l}</button>)}</div>
      <Load q={q} className="p-4">{(rows) => !rows.length ? <Empty title="No records" /> : (
        <Table min="min-w-[780px]" head={['Date', 'Component', 'Type', { th: 'Quantity', className: 'text-right' }, { th: 'Balance', className: 'text-right' }, 'Reason', 'By']}>
          {rows.map((m) => <tr key={m.id}><td className="whitespace-nowrap">{dateTime(m.created_at)}</td><td><span className="block max-w-60 truncate">{m.name}</span><span className="text-[13px] text-muted">{m.component_id}</span></td><td><Badge tone={m.type === 'in' ? 'ok' : 'brown'} icon={m.type === 'in' ? ArrowDown : ArrowUp}>{m.type === 'in' ? 'Stock-in' : 'Stock-out'}</Badge></td><td className="text-right font-medium">{num(m.quantity)}</td><td className="text-right">{num(m.balance)}</td><td>{m.reason}{m.order_id && <Link to={`/orders/${m.order_id}`} className="block text-[13px] underline decoration-line-strong underline-offset-2">{m.order_id}</Link>}</td><td className="whitespace-nowrap">{m.actor_name}</td></tr>)}
        </Table>
      )}</Load>
    </>
  );
}

export default function Inventory() {
  const { user } = useAuth();
  const can = useCan();
  const meta = useMeta();
  const q = useApi('/inventory');
  const [p, setP] = useSearchParams();
  const set = (c) => setP((s) => { const n = new URLSearchParams(s); for (const [k, v] of Object.entries(c)) v ? n.set(k, v) : n.delete(k); return n; }, { replace: true });
  const [text, setText] = useState('');
  const [edit, setEdit] = useState(null);
  const [moving, setMoving] = useState(null);
  const tab = p.get('tab') || 'stock', status = p.get('status') || '', cat = p.get('category') || '', open = p.get('open');
  const all = q.data || [];
  const t = text.trim().toLowerCase();
  const rows = all.filter((c) => (!t || [c.id, c.name, c.brand, c.model, c.supplier].some((x) => x.toLowerCase().includes(t))) && (!cat || c.category === cat) && (!status || (status === 'attention' ? c.status !== 'In stock' : c.status === status)));
  const low = all.filter((c) => c.status === 'Low stock'), out = all.filter((c) => c.status === 'Out of stock');
  return (
    <>
      <PageHead sticker="inventory" badge={q.data && <HeadBadge tone="ok" icon={Check}>{all.length - low.length - out.length} of {all.length} in stock</HeadBadge>} title="Inventory" note="Electronic components, what is reserved for orders, and what has to be bought.">{user.role === 'admin' && <Button kind="primary" icon={Plus} onClick={() => setEdit({})}>Add component</Button>}</PageHead>
      {(low.length > 0 || out.length > 0) && !status && tab === 'stock' && <Notice tone={out.length ? 'bad' : 'warn'} className="mb-5" title={[out.length && `${plural(out.length, 'component')} out of stock`, low.length && `${num(low.length)} running low`].filter(Boolean).join(', ')} action={<Button size="sm" onClick={() => set({ status: 'attention' })}>Show them</Button>}>{[...out, ...low].map((c) => c.name).join('; ')}</Notice>}
      <Card pad={false}>
        <Tabs className="px-4 pt-3" value={tab} onChange={(v) => set({ tab: v === 'stock' ? '' : v })} items={[{ value: 'stock', label: 'Components', count: all.length }, { value: 'records', label: 'Stock records' }]} />
        {tab === 'records' ? <Records /> : (
          <>
            <div className="flex flex-wrap gap-3 border-b border-line p-4">
              <div className="relative min-w-56 flex-1 sm:max-w-sm"><MagnifyingGlass size={17} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" /><input type="search" aria-label="Search components" value={text} onChange={(e) => setText(e.target.value)} placeholder="Name, ID, brand, model or supplier" className="field h-9.5 pl-9" /></div>
              <Select aria-label="Category" wrap="w-52" value={cat} onChange={(e) => set({ category: e.target.value })} placeholder="All categories" options={meta?.componentCategories || []} />
              <Select aria-label="Stock status" wrap="w-48" value={status} onChange={(e) => set({ status: e.target.value })} placeholder="Any stock status" options={[{ value: 'attention', label: 'Needs attention' }, 'In stock', 'Low stock', 'Out of stock'].map((x) => (typeof x === 'string' ? { value: x, label: x } : x))} />
              <span className="ml-auto self-center text-muted">{plural(rows.length, 'component')}</span>
            </div>
            <Load q={q} className="p-4">{() => !rows.length ? <Empty icon={Cpu} title="No components match">Try a different search or status.</Empty> : (
              <Table min="min-w-[900px]" head={['Component', 'Model number', ...['Available', 'Reserved', 'Required', 'Remaining'].map((th) => ({ th, className: 'text-right' })), { th: 'Supplier', className: 'max-[1399px]:hidden' }, 'Stock status', ...(can('stock') ? [{ th: <span className="sr-only">Actions</span> }] : [])]}>
                {rows.map((c) => (
                  <tr key={c.id} onClick={(e) => !e.target.closest('button') && set({ open: c.id })} className="cursor-pointer transition-colors hover:bg-well">
                    <td><button type="button" onClick={() => set({ open: c.id })} className="block max-w-56 truncate rounded text-left font-medium hover:underline">{c.name}</button><span className="text-[13px] whitespace-nowrap text-muted">{c.id}, {c.category}</span></td>
                    <td className="whitespace-nowrap">{c.model}<span className="block text-[13px] text-muted">{c.brand}</span></td>
                    <td className="text-right font-medium">{num(c.on_hand)}</td><td className="text-right">{num(c.reserved)}</td><td className="text-right">{num(c.required)}</td><td className={cx('text-right font-medium', c.remaining < 0 && 'text-bad')}>{num(c.remaining)}</td>
                    <td className="max-[1399px]:hidden"><span className="block max-w-40 truncate">{c.supplier}</span></td><td><StockBadge status={c.status} /></td>
                    {can('stock') && <td className="whitespace-nowrap"><Button size="sm" kind="quiet" onClick={() => setMoving([c, 'in'])}>In</Button><Button size="sm" kind="quiet" disabled={c.on_hand - c.reserved <= 0} onClick={() => setMoving([c, 'out'])}>Out</Button></td>}
                  </tr>
                ))}
              </Table>
            )}</Load>
          </>
        )}
      </Card>
      {open && !edit && !moving && <PartDrawer id={open} onClose={() => set({ open: '' })} onEdit={setEdit} onMove={(c, type) => setMoving([c, type])} />}
      {edit && <PartForm part={edit.id ? edit : null} onClose={() => setEdit(null)} />}
      {moving && <MoveForm part={moving[0]} type={moving[1]} onClose={() => setMoving(null)} />}
    </>
  );
}
