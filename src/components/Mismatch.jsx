import { Link } from 'react-router-dom';
import { ClipboardText, Clock, Cpu, SealCheck } from '@phosphor-icons/react';
import { useCan } from '../lib/auth.jsx';
import { ago, dateTime } from '../lib/format.js';
import { Button, Priority } from './ui.jsx';

export const SOURCES = {
  specification: { label: 'Specification', icon: ClipboardText, found: 'Customer needs' },
  component: { label: 'Component', icon: Cpu, found: 'Found' },
  product: { label: 'Finished product', icon: SealCheck, found: 'Customer says' },
};
/** A corrected version is already with the customer. The alert stays open until they agree to it. */
export const isSent = (m) => (m.source === 'specification' ? m.spec_status === 'pending' : m.source === 'product' && m.verification_status === 'pending');
const by = (m) => (m.reported_role === 'customer' ? `${m.reported_name} (customer)` : m.reported_name);

/** What was ordered next to what was found, one row per value. */
export function MismatchValues({ m }) {
  if (!m.items.length) return null;
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-card">
      {m.items.map((i) => (
        <li key={i.label} className="grid gap-x-5 gap-y-0.5 px-4 py-2.5 sm:grid-cols-[9rem_1fr_1fr]">
          <span className="text-[13px] text-muted sm:pt-px">{i.label}</span>
          <span className="min-w-0 break-words"><span className="block text-xs text-muted">Ordered</span>{i.ordered}</span>
          <span className="min-w-0 font-medium break-words text-bad"><span className="block text-xs font-normal text-muted">{SOURCES[m.source].found}</span>{i.found}</span>
        </li>
      ))}
    </ul>
  );
}
/** The place where this kind of mismatch gets fixed. */
export function FixButton({ m, size = 'sm' }) {
  const can = useCan();
  if (m.source === 'product') return <Button size={size} to={`/verification/${m.order_id}`}>Open verification</Button>;
  if (m.source === 'specification') return can('create') && !isSent(m) ? <Button size={size} to={`/orders/${m.order_id}/edit`}>Correct the order</Button> : <Button size={size} to={`/specifications/${m.order_id}`}>Open specification</Button>;
  return <Button size={size} to={`/orders/${m.order_id}#components`}>Check the component</Button>;
}
export function MismatchRow({ m }) {
  const S = SOURCES[m.source];
  return (
    <li className="px-5 py-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-72 gap-3.5">
          <S.icon size={22} className={m.settled_at ? 'mt-0.5 shrink-0 text-soft' : 'mt-0.5 shrink-0 text-bad'} />
          <div className="min-w-0">
            <h2 className="text-[15px]">{m.title}</h2>
            <p className="mt-0.5 text-muted"><Link to={`/orders/${m.order_id}`} className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-brown">{m.order_id}</Link>, {m.product_name}, for {m.customer_name}</p>
          </div>
        </div>
        {!m.settled_at && <span className="flex items-center gap-4"><Priority value={m.priority} /><FixButton m={m} /></span>}
      </div>
      <div className="mt-3.5 space-y-3 sm:pl-9">
        <MismatchValues m={m} />
        {m.note && <p className="max-w-[75ch]">“{m.note}”</p>}
        {!m.settled_at && isSent(m) && <p className="flex items-center gap-1.5 text-[13px] font-medium text-warn"><Clock size={15} />Corrected version sent. Waiting for {m.customer_name}.</p>}
        <p className="text-[13px] text-muted">{S.label} mismatch, reported by {by(m)} {m.settled_at ? dateTime(m.created_at) : ago(m.created_at)}{m.settled_at && <><br /><span className="text-ok">Settled {dateTime(m.settled_at)}.</span> {m.settled_how}.</>}</p>
      </div>
    </li>
  );
}
