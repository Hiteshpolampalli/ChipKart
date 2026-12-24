import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Check, DownloadSimple, MagnifyingGlass, Plus, Receipt, Timer, Wallet, Warning } from '@phosphor-icons/react';
import { useAuth } from '../lib/auth.jsx';
import { download, post, refresh, useApi, useMeta } from '../lib/api.js';
import { day, inr, inrRound, isoDay, num, plusDays, plural } from '../lib/format.js';
import { Button, Card, Duo, Empty, FormError, HeadBadge, IconButton, Input, Load, Modal, PageHead, PayBadge, Select, Table, Tabs, Textarea, useForm, useUi } from '../components/ui.jsx';

function NewInvoice({ orderId, onClose }) {
  const nav = useNavigate();
  const { toast } = useUi();
  const meta = useMeta();
  const q = useApi('/orders?view=uninvoiced');
  const w = meta?.workflow;
  const f = useForm({ order_id: orderId || '', unit_price: null, tax_rate: null, invoice_date: isoDay(), due_date: null, notes: '' });
  const o = q.data?.rows.find((x) => x.id === f.v.order_id);
  const price = f.v.unit_price ?? o?.unit_price ?? '', tax = f.v.tax_rate ?? w?.taxRate ?? 18, due = f.v.due_date ?? plusDays(f.v.invoice_date || isoDay(), w?.invoiceTermDays ?? 15);
  const sub = (o?.quantity || 0) * Number(price || 0), t = (sub * Number(tax || 0)) / 100;
  const save = () => f.submit(async (v) => { const i = await post('/invoices', { ...v, unit_price: price, tax_rate: tax, due_date: due }); refresh(); toast(`${i.id} created`); nav(`/invoices/${i.id}`); });
  return (
    <Modal open onClose={onClose} title="Generate invoice" note="The invoice number is assigned when you create it." size="max-w-xl" footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" busy={f.busy} disabled={!o} onClick={save}>Create invoice</Button></>}>
      <div className="space-y-4">
        <Select label="Order" required placeholder={q.isPending ? 'Loading orders' : 'Choose an order without an invoice'} options={q.data?.rows.map((x) => ({ value: x.id, label: `${x.id}: ${x.product_name}, ${x.customer_name}` })) || []} {...f.bind('order_id')} onChange={(e) => f.setV((s) => ({ ...s, order_id: e.target.value, unit_price: null }))} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Unit price (₹)" type="number" min="0" step="0.01" {...f.bind('unit_price')} value={price} /><Input label="Tax rate, GST (%)" type="number" min="0" max="100" step="0.5" {...f.bind('tax_rate')} value={tax} />
          <Input label="Invoice date" type="date" {...f.bind('invoice_date')} /><Input label="Payment due" type="date" min={f.v.invoice_date} {...f.bind('due_date')} value={due} />
        </div>
        <Textarea label="Notes" optional rows={2} {...f.bind('notes')} />
        {o && <dl className="space-y-1.5 rounded-xl bg-well px-4 py-3.5"><div className="flex justify-between"><dt className="text-muted">{num(o.quantity)} × {inr(price)}</dt><dd>{inr(sub)}</dd></div><div className="flex justify-between"><dt className="text-muted">Tax {tax}%</dt><dd>{inr(t)}</dd></div><div className="flex justify-between border-t border-line pt-1.5 font-semibold"><dt>Total</dt><dd>{inr(sub + t)}</dd></div></dl>}
        <FormError>{f.general}</FormError>
      </div>
    </Modal>
  );
}
export default function Invoices() {
  const { user } = useAuth();
  const admin = user.role === 'admin';
  const q = useApi('/invoices');
  const overdue = q.data?.filter((i) => i.status === 'Overdue').length;
  const [p, setP] = useSearchParams();
  const [tab, setTab] = useState('all');
  const [text, setText] = useState('');
  const { attempt } = useUi();
  return (
    <>
      <PageHead sticker="invoices" badge={overdue != null && (overdue ? <HeadBadge tone="bad" icon={Warning}>{overdue} overdue</HeadBadge> : <HeadBadge tone="ok" icon={Check}>Nothing overdue</HeadBadge>)} title="Invoices">{admin && <Button kind="primary" icon={Plus} onClick={() => setP({ new: '1' })}>Generate invoice</Button>}</PageHead>
      <Load q={q}>
        {(rows) => {
          const sum = (l) => l.reduce((n, i) => n + i.total, 0);
          const unpaid = rows.filter((i) => i.status !== 'Paid'), over = rows.filter((i) => i.status === 'Overdue');
          const t = text.trim().toLowerCase();
          const list = rows.filter((i) => (tab === 'all' || i.status === tab || (tab === 'Unpaid' && i.status === 'Overdue')) && (!t || [i.id, i.order_id, i.bill_to.company, i.bill_to.name, i.product.name].some((x) => x?.toLowerCase().includes(t))));
          return (
            <>
              <dl className="mb-5 grid grid-cols-1 divide-line rounded-xl border border-line bg-card shadow-card max-sm:divide-y sm:grid-cols-3 sm:divide-x">{[[admin ? 'Invoiced in total' : 'Total billed', sum(rows), plural(rows.length, 'invoice'), Receipt], ['Outstanding', sum(unpaid), plural(unpaid.length, 'invoice'), Wallet], ['Overdue', sum(over), over.length ? plural(over.length, 'invoice') : 'Nothing overdue', Timer]].map(([k, v, s, icon]) => <div key={k} className="duo-host relative px-5 py-4"><Duo icon={icon} size={26} className="absolute top-4 right-5" /><dt className="text-muted">{k}</dt><dd className="wide mt-0.5 text-xl font-semibold">{inrRound(v)}</dd><dd className="text-[13px] text-muted">{s}</dd></div>)}</dl>
              <Card pad={false}>
                <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-4 pt-3"><Tabs className="border-0" value={tab} onChange={setTab} items={[{ value: 'all', label: 'All', count: rows.length }, { value: 'Unpaid', label: 'Unpaid', count: unpaid.length }, { value: 'Paid', label: 'Paid', count: rows.length - unpaid.length }]} /><div className="relative mb-3 w-full sm:w-72"><MagnifyingGlass size={17} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" /><input type="search" aria-label="Search invoices" value={text} onChange={(e) => setText(e.target.value)} placeholder="Invoice, order, customer or product" className="field h-9.5 pl-9" /></div></div>
                {!list.length ? <Empty icon={Receipt} title="No invoices here">{admin ? 'Generate one from any order.' : 'Invoices appear here when an order is billed.'}</Empty> : (
                  <Table min="min-w-[840px]" head={['Invoice', ...(admin ? ['Customer'] : []), 'Order', 'Date', 'Payment due', { th: 'Total', className: 'text-right' }, 'Status', { th: <span className="sr-only">Download</span> }]}>
                    {list.map((i) => <tr key={i.id} className="hover:bg-well"><td><Link to={`/invoices/${i.id}`} className="font-medium hover:underline">{i.id}</Link></td>{admin && <td>{i.bill_to.name}</td>}<td><Link to={`/orders/${i.order_id}`} className="hover:underline">{i.order_id}</Link><span className="block text-[13px] text-muted">{i.product.name}</span></td><td className="whitespace-nowrap">{day(i.invoice_date)}</td><td className="whitespace-nowrap">{day(i.due_date)}</td><td className="text-right font-medium">{inr(i.total)}</td><td><PayBadge status={i.status} /></td><td className="text-right"><IconButton icon={DownloadSimple} label={`Download ${i.id} as PDF`} className="inline-grid" onClick={() => attempt(() => download(`/invoices/${i.id}/pdf`, `${i.id}.pdf`))} /></td></tr>)}
                  </Table>
                )}
              </Card>
            </>
          );
        }}
      </Load>
      {admin && p.get('new') && <NewInvoice orderId={p.get('new') === '1' ? '' : p.get('new')} onClose={() => setP({}, { replace: true })} />}
    </>
  );
}
