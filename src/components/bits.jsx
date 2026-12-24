import { Link } from 'react-router-dom';
import { CalendarBlank, Check, Image } from '@phosphor-icons/react';
import { ago, dayShort, dueText } from '../lib/format.js';
import { patch, refresh } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { Badge, Empty, VerificationBadge, cx, useUi } from './ui.jsx';

export const DEADLINE_KIND = { delivery: 'Delivery', production: 'Production finish', approval: 'Customer approval', spec: 'Specification reply' };

export function DeadlineList({ rows, empty = 'No deadlines in the next two weeks.' }) {
  if (!rows.length) return <Empty icon={CalendarBlank} title="Nothing due" className="py-8">{empty}</Empty>;
  return (
    <ul className="-my-1 divide-y divide-line">
      {rows.map((d) => (
        <li key={d.order_id + d.kind}>
          <Link to={d.kind === 'approval' ? `/verification/${d.order_id}` : d.kind === 'spec' ? `/specifications/${d.order_id}` : `/orders/${d.order_id}`} className="flex items-center gap-3 rounded-lg py-2.5 transition-colors hover:bg-well">
            <span className={cx('w-13 shrink-0 text-center leading-tight', d.late && 'text-bad')}><span className="block text-base font-semibold">{dayShort(d.date).split(' ')[0]}</span><span className="block text-xs">{dayShort(d.date).split(' ')[1]}</span></span>
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{d.product}</span><span className="block truncate text-[13px] text-muted">{DEADLINE_KIND[d.kind]}, {d.order_id}</span></span>
            <Badge tone={d.late ? 'bad' : d.days <= 2 ? 'warn' : 'plain'}>{dueText(d.days)}</Badge>
          </Link>
        </li>
      ))}
    </ul>
  );
}
export function ProductPhoto({ product, large, className }) {
  return product.photo ? <img src={large ? product.photo.url : product.photo.thumb} alt={product.name} loading="lazy" className={cx('bg-white object-cover', className)} />
    : <span className={cx('grid place-items-center bg-well text-soft', className)}><Image size={26} weight="light" /></span>;
}
export function TaskList({ tasks, showOwner, onDelete }) {
  const { attempt } = useUi();
  return (
    <ul className="divide-y divide-line">
      {tasks.map((t) => {
        const late = !t.done && t.due_date && dueText(Math.round((new Date(t.due_date) - new Date(new Date().toDateString())) / 864e5));
        return (
          <li key={t.id} className="flex items-start gap-3 py-2.5">
            <button type="button" role="checkbox" aria-checked={!!t.done} aria-label={t.title} onClick={() => attempt(() => patch(`/tasks/${t.id}`, { done: !t.done })).then(refresh)} className={cx('mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border-2 transition-colors', t.done ? 'border-brown bg-brown text-on-brown' : 'border-line-strong hover:border-brown')}>{!!t.done && <Check size={12} weight="bold" />}</button>
            <div className="min-w-0 flex-1"><p className={cx(t.done && 'text-muted line-through')}>{t.title}</p><p className="mt-0.5 flex flex-wrap gap-x-2 text-[13px] text-muted">{t.order_id && <Link to={`/orders/${t.order_id}`} className="underline decoration-line-strong underline-offset-2">{t.order_id}</Link>}{showOwner && <span>{t.employee_name}</span>}{late && <span>{late}</span>}</p></div>
            {onDelete && <button type="button" onClick={() => onDelete(t)} className="rounded text-[13px] text-muted hover:text-bad">Remove</button>}
          </li>
        );
      })}
    </ul>
  );
}
export function VerificationCard({ v }) {
  const staff = useAuth().user.role !== 'customer';
  const quote = v.comment && (v.status === 'rejected' || v.status === 'modification' || v.status === 'approved');
  return (
    <Link to={`/verification/${v.order_id}`} className="group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-card transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-soft">
      <div className="relative aspect-[8/5] overflow-hidden border-b border-line bg-white">
        {v.photo && <img src={v.photo.thumb} alt={`Uploaded photo of ${v.product_name}`} loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />}
        <span className="absolute top-2.5 left-2.5"><VerificationBadge status={v.status} /></span>
      </div>
      <div className="flex flex-1 flex-col p-3.5">
        <p className="truncate font-semibold">{v.product_name}</p>
        <p className="truncate text-[13px] text-muted">{staff && `${v.customer_name}, `}{v.order_id}</p>
        <p className="mt-2 line-clamp-2 text-[13px]">{quote ? `“${v.comment}”` : v.status === 'pending' ? `Sent ${ago(v.submitted_at)}. Reply due ${dayShort(v.due_at)}${v.days_left < 0 ? `, ${dueText(v.days_left)}` : ''}.` : v.status === 'approved' ? 'Approved without comments.' : ''}</p>
      </div>
    </Link>
  );
}
