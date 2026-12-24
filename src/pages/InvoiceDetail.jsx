import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle, DownloadSimple, Printer } from '@phosphor-icons/react';
import { useAuth } from '../lib/auth.jsx';
import { download, patch, refresh, useApi } from '../lib/api.js';
import { day, inr, num } from '../lib/format.js';
import { Button, Load, PageHead, PayBadge, useUi } from '../components/ui.jsx';
import { Mark } from '../components/Brand.jsx';

export default function InvoiceDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { attempt } = useUi();
  const [busy, setBusy] = useState(false);
  const q = useApi(`/invoices/${id}`);
  const pdf = async () => { setBusy(true); await attempt(() => download(`/invoices/${id}/pdf`, `${id}.pdf`)); setBusy(false); };
  return (
    <Load q={q}>
      {(i) => (
        <div className="mx-auto max-w-4xl">
          <div className="print:hidden"><PageHead sticker="invoices" back={{ to: '/invoices', label: 'Invoices' }} title={i.id} note={<PayBadge status={i.status} />}>
            {user.role === 'admin' && <Button icon={CheckCircle} onClick={() => attempt(() => patch(`/invoices/${i.id}`, { status: i.status === 'Paid' ? 'Unpaid' : 'Paid' }), i.status === 'Paid' ? 'Marked as unpaid' : 'Marked as paid').then(refresh)}>Mark as {i.status === 'Paid' ? 'unpaid' : 'paid'}</Button>}
            <Button icon={Printer} onClick={() => print()}>Print</Button>
            <Button kind="primary" icon={DownloadSimple} busy={busy} onClick={pdf}>Download PDF</Button>
          </PageHead></div>
          <article className="rounded-2xl border border-line bg-white p-6 text-[#302820] shadow-card sm:p-10 print:border-0 print:p-0 print:shadow-none [&_*]:border-[#e7ddcd]">
            <header className="flex flex-wrap items-start justify-between gap-6 border-b pb-6"><div className="flex gap-4"><Mark size={46} /><div><p className="wide text-lg font-semibold">{i.company.name}</p><p className="text-[#6E5C4E]">{i.company.tagline}</p></div></div><div className="text-right"><p className="wide text-lg font-semibold">Tax invoice</p><p>{i.id}</p></div></header>
            <div className="grid gap-8 py-7 sm:grid-cols-3">
              <div><p className="text-[13px] text-[#6E5C4E]">From</p><p className="mt-1 font-semibold">{i.company.name}</p><p className="whitespace-pre-line">{i.company.address}</p><p>{i.company.phone}</p><p className="break-words">{i.company.email}</p>{i.company.gstin && <p>GSTIN {i.company.gstin}</p>}</div>
              <div><p className="text-[13px] text-[#6E5C4E]">Bill to</p><p className="mt-1 font-semibold">{i.bill_to.company || i.bill_to.name}</p>{i.bill_to.company && <p>{i.bill_to.name}</p>}<p className="whitespace-pre-line">{i.bill_to.address}</p><p>{i.bill_to.phone}</p><p className="break-words">{i.bill_to.email}</p>{i.bill_to.gstin && <p>GSTIN {i.bill_to.gstin}</p>}</div>
              <dl className="space-y-1.5">{[['Invoice date', day(i.invoice_date)], ['Payment due', day(i.due_date)], ['Order ID', <Link to={`/orders/${i.order_id}`} className="underline underline-offset-2">{i.order_id}</Link>], ['Payment status', i.status], i.paid_at && ['Paid on', day(i.paid_at)]].filter(Boolean).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-[#6E5C4E]">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl>
            </div>
            <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left"><thead className="bg-[#F5F0E8] text-[13px] text-[#6E5C4E]"><tr><th className="px-4 py-2.5 font-medium">Product</th><th className="px-4 py-2.5 text-right font-medium">Quantity</th><th className="px-4 py-2.5 text-right font-medium">Unit price</th><th className="px-4 py-2.5 text-right font-medium">Amount</th></tr></thead><tbody><tr className="border-b align-top"><td className="px-4 py-4"><p className="font-semibold">{i.product.name}</p><p className="text-[#6E5C4E]">{i.product.brand}, model {i.product.model}</p>{i.product.specs.map((s) => <p key={s.label} className="text-[13px] text-[#6E5C4E]">{s.label}: {s.value}</p>)}</td><td className="px-4 py-4 text-right">{num(i.quantity)}</td><td className="px-4 py-4 text-right">{inr(i.unit_price)}</td><td className="px-4 py-4 text-right">{inr(i.subtotal)}</td></tr></tbody></table></div>
            <div className="mt-6 flex flex-wrap justify-between gap-8"><div className="max-w-xs"><p className="text-[13px] text-[#6E5C4E]">Payment details</p><p className="mt-1 whitespace-pre-line">{i.company.bank}</p>{i.notes && <><p className="mt-4 text-[13px] text-[#6E5C4E]">Notes</p><p className="mt-1 whitespace-pre-line">{i.notes}</p></>}</div>
              <dl className="w-full space-y-2 sm:w-72"><div className="flex justify-between"><dt className="text-[#6E5C4E]">Subtotal</dt><dd>{inr(i.subtotal)}</dd></div>{i.tax_lines.map((t) => <div key={t.label} className="flex justify-between"><dt className="text-[#6E5C4E]">{t.label}</dt><dd>{inr(t.amount)}</dd></div>)}<div className="flex items-baseline justify-between border-t pt-3"><dt className="font-semibold">Total</dt><dd className="wide text-xl font-semibold">{inr(i.total)}</dd></div></dl></div>
          </article>
        </div>
      )}
    </Load>
  );
}
