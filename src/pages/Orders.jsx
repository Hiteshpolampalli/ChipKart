import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, FunnelSimple, MagnifyingGlass, Package, PencilSimple, Plus, Storefront, Trash, Warning, X } from '@phosphor-icons/react';
import { useAuth, useCan } from '../lib/auth.jsx';
import { del, refresh, useApi, useMeta } from '../lib/api.js';
import { SPEC_STATUS, STAGE_LABELS, VSTATUS, day, dueText, num, plural, qs } from '../lib/format.js';
import { Badge, Button, Card, Empty, HeadBadge, IconButton, Load, PageHead, Priority, Select, SpecBadge, StageMeter, Table, VerificationBadge, cx, useUi } from '../components/ui.jsx';

const VIEWS = [['', 'All'], ['open', 'Open'], ['pending', 'Pending'], ['unsent', 'Specification to send'], ['confirm', 'Specification with customer'], ['production', 'In production'], ['delayed', 'Delayed'], ['short', 'Short of components'], ['mismatch', 'Mismatch'], ['completed', 'Delivered']];
const FILTERS = ['stage', 'priority', 'category', 'customer', 'employee', 'spec', 'verification', 'from', 'to'];

/** At the two stages where the customer decides, their answer says more than the stage name. */
const stateBadge = (o) => (o.stage === 6 && o.verification_status !== 'none' ? <VerificationBadge status={o.verification_status} /> : o.stage < 7 && ['pending', 'changes'].includes(o.spec_status) ? <SpecBadge status={o.spec_status} /> : undefined);

export function useDeleteOrder() {
  const { confirm, attempt } = useUi();
  return async (o) => {
    if (!(await confirm({ title: `Delete ${o.id}?`, body: `${o.product_name} for ${o.customer_name} will be removed with its photos, verification history and any unpaid invoice. Reserved components return to stock. The order ID is not used again.`, action: 'Delete order', danger: true }))) return false;
    const ok = await attempt(() => del(`/orders/${o.id}`), `${o.id} deleted`);
    if (ok) refresh();
    return !!ok;
  };
}

export default function Orders() {
  const { user } = useAuth();
  const meta = useMeta();
  const nav = useNavigate();
  const [p, setP] = useSearchParams();
  const get = (k) => p.get(k) || '';
  const set = (changes) => setP((prev) => { const n = new URLSearchParams(prev); for (const [k, v] of Object.entries(changes)) v ? n.set(k, v) : n.delete(k); return n; }, { replace: true });
  const [text, setText] = useState(get('q'));
  const urlQ = get('q');
  useEffect(() => setText(urlQ), [urlQ]);
  useEffect(() => { const t = setTimeout(() => text !== urlQ && set({ q: text }), 220); return () => clearTimeout(t); }, [text]); // eslint-disable-line
  const active = FILTERS.filter((f) => get(f));
  const [open, setOpen] = useState(active.length > 0);
  const query = Object.fromEntries(['q', 'view', 'sort', 'dir', ...FILTERS].map((k) => [k, get(k)]));
  const q = useApi(`/orders${qs(query)}`, { placeholderData: (d) => d });
  const running = useApi('/orders?view=open&size=1').data?.total;
  const remove = useDeleteOrder();
  const admin = user.role === 'admin', customer = user.role === 'customer';
  const can = useCan();
  const title = { admin: 'Orders', employee: user.permissions.allOrders ? 'Orders' : 'Assigned orders', customer: 'My orders' }[user.role];

  const Th = ({ k, children, className }) => {
    const on = get('sort') === k;
    const Icon = get('dir') === 'asc' ? ArrowUp : ArrowDown;
    return <button type="button" onClick={() => set({ sort: k, dir: on && get('dir') !== 'asc' ? 'asc' : on ? '' : ['priority', 'due_date', 'customer', 'product'].includes(k) ? 'asc' : 'desc', ...(on && get('dir') === 'asc' && { sort: '' }) })} className={cx('inline-flex items-center gap-1 rounded hover:text-ink', on && 'text-ink', className)}>{children}{on && <Icon size={13} weight="bold" />}</button>;
  };
  const sel = (k, label, options) => <Select key={k} label={label} value={get(k)} onChange={(e) => set({ [k]: e.target.value })} placeholder="Any" options={options} />;
  return (
    <>
      <PageHead sticker="orders" badge={running != null && <HeadBadge icon={Package}>{running} open</HeadBadge>} title={title}>{customer ? <Button kind="primary" icon={Plus} to="/new-order">Place order</Button> : <>{!admin && <Button icon={Storefront} to="/products">Product catalogue</Button>}{can('create') && <Button kind="primary" icon={Plus} to="/orders/new">New order</Button>}</>}</PageHead>
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div className="relative min-w-56 flex-1 sm:max-w-sm">
            <MagnifyingGlass size={17} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <input type="search" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search orders" placeholder={customer ? 'Order ID, product, brand or model' : 'Order ID, customer, product, brand, model, component'} className="field h-9.5 pl-9" />
          </div>
          <Button icon={FunnelSimple} onClick={() => setOpen(!open)} aria-expanded={open}>Filters{active.length > 0 && <span className="rounded bg-brown px-1.5 text-xs text-on-brown">{active.length}</span>}</Button>
          {(active.length > 0 || get('q')) && <Button kind="quiet" icon={X} onClick={() => { setText(''); set(Object.fromEntries([...FILTERS, 'q'].map((f) => [f, '']))); }}>Clear</Button>}
          <span className="ml-auto text-muted">{q.data && plural(q.data.total, 'order')}</span>
        </div>
        {open && (
          <div className="grid grid-cols-2 gap-3 border-b border-line bg-well p-4 md:grid-cols-4">
            {sel('stage', 'Order status', STAGE_LABELS.map((l, i) => ({ value: String(i + 1), label: l })))}
            {sel('priority', 'Priority', meta?.priorities || [])}
            {sel('category', 'Product category', meta?.categories || [])}
            {sel('spec', 'Specification', Object.entries(SPEC_STATUS).filter(([v]) => v !== 'withdrawn').map(([value, s]) => ({ value, label: s.label })))}
            {sel('verification', 'Customer verification', ['none', 'pending', 'approved', 'rejected', 'modification'].map((v) => ({ value: v, label: VSTATUS[v].label })))}
            {admin && sel('customer', 'Customer', meta?.customers.map((c) => ({ value: String(c.id), label: c.name })) || [])}
            {admin && sel('employee', 'Employee', [{ value: 'none', label: 'Unassigned' }, ...(meta?.employees.map((e) => ({ value: String(e.id), label: e.name })) || [])])}
            <div><label className="mb-1.5 block text-[13px] font-medium" htmlFor="from">Ordered from</label><input id="from" type="date" className="field h-9.5" value={get('from')} max={get('to') || undefined} onChange={(e) => set({ from: e.target.value })} /></div>
            <div><label className="mb-1.5 block text-[13px] font-medium" htmlFor="to">Ordered until</label><input id="to" type="date" className="field h-9.5" value={get('to')} min={get('from') || undefined} onChange={(e) => set({ to: e.target.value })} /></div>
          </div>
        )}
        <div className="scroll-slim flex gap-1 overflow-x-auto border-b border-line px-3 py-2">
          {VIEWS.filter(([v]) => !customer || !['short', 'delayed', 'unsent', 'mismatch'].includes(v)).map(([v, l]) => <button key={v} type="button" aria-pressed={get('view') === v} onClick={() => set({ view: v })} className={cx('rounded-lg px-3 py-1.5 whitespace-nowrap transition-colors', get('view') === v ? 'bg-beige font-semibold' : 'text-muted hover:bg-well hover:text-ink')}>{customer && v === 'confirm' ? 'Specification to confirm' : l}</button>)}
        </div>
        <Load q={q} className="p-4">
          {({ rows }) => rows.length === 0 ? (
            <Empty icon={MagnifyingGlass} title={active.length || get('q') || get('view') ? 'No orders match' : 'No orders yet'}>{active.length || get('q') || get('view') ? 'Try fewer filters or a different search.' : customer ? 'Choose a product and place your first order.' : can('create') ? 'Create the first order to get started.' : 'Orders will appear here once they are assigned to you.'}</Empty>
          ) : (
            <>
              <Table className="hidden md:block" min={customer ? 'min-w-[720px]' : 'min-w-[900px]'} head={[<Th k="id">Order</Th>, <Th k="product">Product</Th>, ...(customer ? [] : [<Th k="customer">Customer</Th>]), ...(customer ? [{ th: <Th k="quantity">Quantity</Th>, className: 'text-right' }] : []), ...(customer ? [] : [<Th k="priority">Priority</Th>]), <Th k="due_date">Delivery</Th>, <Th k="stage">Status</Th>, ...(customer ? [] : [{ th: 'Assigned to', className: 'max-[1339px]:hidden' }]), ...(admin ? [{ th: <span className="sr-only">Actions</span> }] : [])]}>
                {rows.map((o) => (
                  <tr key={o.id} onClick={(e) => !e.target.closest('a,button') && nav(`/orders/${o.id}`)} className="cursor-pointer transition-colors hover:bg-well">
                    <td className="whitespace-nowrap"><Link to={`/orders/${o.id}`} className="font-medium hover:underline">{o.id}</Link><span className="block text-[13px] text-muted">{day(o.order_date)}</span></td>
                    <td><span className="block max-w-37 min-[1400px]:max-w-52">{o.product_name}</span><span className="block max-w-37 text-[13px] text-muted min-[1400px]:max-w-52">{customer ? `${o.brand}, ${o.model}` : `${num(o.quantity)} × ${o.model}`}</span></td>
                    {!customer && <td><span className="block max-w-29 min-[1400px]:max-w-44">{o.customer_name}</span><span className="block max-w-29 text-[13px] text-muted min-[1400px]:max-w-44">{o.customer_company}</span></td>}
                    {customer && <td className="text-right">{num(o.quantity)}</td>}
                    {!customer && <td><Priority value={o.priority} /></td>}
                    <td className="whitespace-nowrap">{day(o.due_date)}{o.stage < 8 && <span className={cx('block text-[13px]', o.delayed ? 'font-medium text-bad' : 'text-muted')}>{dueText(o.days_left)}</span>}</td>
                    <td><StageMeter stage={o.stage} verification={o.verification_status} label={stateBadge(o)} />{o.mismatches > 0 ? <span className="mt-1.5 flex items-center gap-1 text-[13px] whitespace-nowrap text-bad"><Warning size={14} />Mismatch</span> : o.is_short && <span className="mt-1.5 flex items-center gap-1 text-[13px] whitespace-nowrap text-bad"><Warning size={14} />Parts missing</span>}</td>
                    {!customer && <td className="max-[1339px]:hidden">{o.employee_name || <span className="text-muted">Unassigned</span>}</td>}
                    {admin && <td className="whitespace-nowrap"><IconButton icon={PencilSimple} size={17} label={`Edit ${o.id}`} disabled={o.stage === 9} onClick={() => nav(`/orders/${o.id}/edit`)} className="inline-grid !size-8" /><IconButton icon={Trash} size={17} label={`Delete ${o.id}`} disabled={o.stage >= 8} onClick={() => remove(o)} className="inline-grid !size-8" /></td>}
                  </tr>
                ))}
              </Table>
              <ul className="divide-y divide-line md:hidden">
                {rows.map((o) => (
                  <li key={o.id}><Link to={`/orders/${o.id}`} className="block p-4">
                    <div className="flex items-start justify-between gap-3"><span className="min-w-0"><span className="block font-semibold">{o.product_name}</span><span className="block text-[13px] text-muted">{o.id}{!customer && `, ${o.customer_name}`}</span></span>{!customer && <Priority value={o.priority} />}</div>
                    <div className="mt-3 flex items-end justify-between gap-3"><StageMeter stage={o.stage} verification={o.verification_status} /><span className={cx('text-right text-[13px]', o.delayed ? 'text-bad' : 'text-muted')}>{day(o.due_date)}</span></div>
                    {(o.verification_status !== 'none' || o.is_short || o.mismatches > 0 || ['pending', 'changes'].includes(o.spec_status)) && <div className="mt-3 flex flex-wrap gap-2">{['pending', 'changes'].includes(o.spec_status) && <SpecBadge status={o.spec_status} />}{o.mismatches > 0 && <Badge tone="bad">Mismatch</Badge>}{o.verification_status !== 'none' && <VerificationBadge status={o.verification_status} />}{o.is_short && <Badge tone="bad">Components missing</Badge>}</div>}
                  </Link></li>
                ))}
              </ul>
            </>
          )}
        </Load>
      </Card>
    </>
  );
}
