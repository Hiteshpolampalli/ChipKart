import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDots, Camera, CheckSquare, ClipboardText, Factory, ListChecks, Package, PlugsConnected, Plus, Receipt, SealCheck, Star, Timer, UploadSimple } from '@phosphor-icons/react';
import { useAuth, useCan } from '../lib/auth.jsx';
import { useApi, useMeta } from '../lib/api.js';
import { day, daysUntil, dueText, inrRound, num, plural } from '../lib/format.js';
import { Button, Card, CardHead, Duo, Empty, LiveBadge, Load, PageHead, StageMeter, TextLink, cx } from '../components/ui.jsx';
import { Sticker, replay } from '../components/Stickers.jsx';
import { StageTrack } from '../components/StageTrack.jsx';
import { DeadlineList, TaskList } from '../components/bits.jsx';

function Strip({ items }) {
  return (
    <Card pad={false} className={cx('grid grid-cols-2 gap-px overflow-hidden !bg-line [&:hover_.duo]:scale-100 [&:hover_.duo]:rotate-0 [&_.duo-host:hover_.duo]:scale-118! [&_.duo-host:hover_.duo]:-rotate-8!', items.length === 6 ? 'sm:grid-cols-3 xl:grid-cols-6' : 'lg:grid-cols-4')}>
      {items.map(([label, value, to, Icon, tone]) => (
        <Link key={label} to={to} className="duo-host relative bg-card px-5 py-4 transition-colors hover:bg-well">
          <Duo icon={Icon} size={24} className="absolute top-3.5 right-4" />
          <span className={cx('wide block text-2xl leading-none font-semibold', tone === 'bad' && value > 0 && 'text-bad', tone === 'warn' && value > 0 && 'text-warn')}>{typeof value === 'number' ? num(value) : value}</span>
          <span className="mt-1.5 block text-muted">{label}</span>
        </Link>
      ))}
    </Card>
  );
}

/** An overview, like the admin one. Tasks and deadlines stay because they have no page of their own in the employee menu. */
export function EmployeeDashboard() {
  const { user, live } = useAuth();
  const can = useCan();
  const q = useApi('/dashboard');
  const tasks = useApi('/tasks');
  const open = tasks.data?.filter((t) => !t.done).length;
  return (
    <>
      <PageHead sticker="dashboard" badge={<LiveBadge live={live} />} title="Dashboard" note={`${user.title || 'Employee'}${user.department ? `, ${user.department}` : ''}`}>{can('upload') && <Button icon={UploadSimple} to="/verification/new">Upload product</Button>}{can('create') && <Button icon={Plus} kind="primary" to="/orders/new">New order</Button>}</PageHead>
      <Load q={q}>
        {(d) => (
          <div className="space-y-5">
            <Strip items={[[user.permissions.allOrders ? 'Open orders' : 'Your open orders', d.counts.total - d.counts.completed, '/orders?view=open', Package], ['Specifications to send', d.counts.unsent, '/specifications?tab=unsent', ClipboardText, 'warn'], ['Open mismatches', d.counts.mismatches, '/mismatches', PlugsConnected, 'bad'], ['In production', d.counts.production, '/production', Factory], ['Ready for upload', d.counts.ready, '/verification', Camera, 'warn'], ['Delayed', d.counts.delayed, '/orders?view=delayed', Timer, 'bad']]} />
            <div className="grid items-start gap-5 lg:grid-cols-2">
              <Card>
                <CardHead icon={ListChecks} title="My tasks" note={tasks.data && `${open} open`} />
                {tasks.data && (tasks.data.length ? <TaskList tasks={tasks.data.slice(0, Math.max(8, open))} /> : <Empty icon={CheckSquare} title="No tasks" className="py-8">Tasks your admin assigns will show here.</Empty>)}
              </Card>
              <Card><CardHead icon={CalendarDots} title="Upcoming deadlines" /><DeadlineList rows={d.deadlines} /></Card>
            </div>
          </div>
        )}
      </Load>
    </>
  );
}

export function CustomerDashboard() {
  const { user, live } = useAuth();
  const company = useMeta()?.company;
  const q = useApi('/dashboard');
  return (
    <>
      <PageHead sticker="dashboard" badge={<LiveBadge live={live} />} title="My dashboard" note={user.company || user.name}><Button kind="primary" icon={Plus} to="/new-order">Place order</Button></PageHead>
      <Load q={q}>
        {(d) => {
          const pending = d.verifications.filter((v) => v.status === 'pending');
          if (!d.counts.total) return <Card><Empty icon={Package} title="No orders yet" action={<Button kind="primary" to="/new-order">Place your first order</Button>}>Choose a product from {company?.name}, or describe what you need. You confirm the specification before anything is built.</Empty></Card>;
          return (
            <div className="space-y-5">
              {pending.map((v) => (
                <section key={v.id} onPointerEnter={replay} className="sticker-host grid overflow-hidden rounded-2xl bg-beige md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                  <Link to={`/verification/${v.order_id}`} className="relative block h-64 bg-white md:order-2 md:h-auto"><img src={v.photo?.url} alt={`The actual ${v.product_name}`} className="absolute inset-0 size-full object-cover" /></Link>
                  <div className="flex flex-col justify-center p-6 sm:p-8">
                    <Sticker name="verification" className="mb-4 size-16" />
                    <h2 className="text-xl leading-snug sm:text-2xl">Your product is ready for verification!</h2>
                    <p className="mt-2 max-w-[46ch] text-ink/80">Please review the actual product before approval. We photographed your {v.product_name} and will only dispatch it if you approve.</p>
                    <p className="mt-4 text-[13px]">{v.order_id}{v.attempt > 1 && `, corrected upload ${v.attempt}`}, reply by {day(v.due_at)}</p>
                    <div className="mt-5"><Button kind="primary" size="lg" to={`/verification/${v.order_id}`}>Compare and decide<ArrowRight size={18} /></Button></div>
                  </div>
                </section>
              ))}
              {d.orders.some((o) => o.spec_status === 'pending') && (
                <section onPointerEnter={replay} className="sticker-host rounded-2xl border border-line-strong bg-card p-5 shadow-card sm:p-6">
                  <div className="flex items-center gap-3.5"><Sticker name="specifications" className="size-12" /><div><h2 className="text-lg">Check your specification</h2><p className="mt-0.5 text-muted">We start building after you confirm that every value is correct.</p></div></div>
                  <ul className="mt-3 divide-y divide-line">
                    {d.orders.filter((o) => o.spec_status === 'pending').map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-3 last:pb-0"><span className="min-w-0"><span className="block font-medium">{o.product_name}</span><span className="text-[13px] text-muted">{o.id}, {plural(o.quantity, 'unit')}, reply by {day(o.spec_due)}</span></span><Button kind="primary" to={`/specifications/${o.id}`}>Check and confirm</Button></li>
                    ))}
                  </ul>
                </section>
              )}
              <Strip items={[['Open orders', d.counts.total - d.counts.completed, '/orders?view=open', Package], ['Specifications to confirm', d.counts.specs, '/specifications?tab=pending', ClipboardText, 'warn'], ['Products to approve', d.counts.awaiting, '/verification?status=pending', SealCheck, 'warn'], ['To pay', d.unpaid.n ? inrRound(d.unpaid.total) : '₹0', '/invoices', Receipt]]} />
              <Card>
                <CardHead icon={Package} title="Orders in progress" action={<TextLink to="/orders">All orders</TextLink>} />
                {!d.orders.length && <Empty icon={Package} title="Everything has been delivered" className="py-8" />}
                <ul className="divide-y divide-line">
                  {d.orders.map((o) => (
                    <li key={o.id} className="py-5 first:pt-1 last:pb-1">
                      <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><Link to={`/orders/${o.id}`} className="font-semibold hover:underline">{o.product_name}</Link><p className="text-[13px] text-muted">{o.id}, {o.model}, {plural(o.quantity, 'unit')}</p></div><p className="text-[13px] text-muted">Expected {day(o.due_date)} <span className={cx('ml-1 font-medium', daysUntil(o.due_date) < 0 ? 'text-bad' : 'text-ink')}>{dueText(daysUntil(o.due_date))}</span></p></div>
                      <div className="hidden lg:block"><StageTrack stage={o.stage} spec={o.spec_status} verification={o.verification_status} progress={o.progress} /></div>
                      <Link to={`/track?order=${o.id}`} className="block lg:hidden"><StageMeter stage={o.stage} verification={o.verification_status} /></Link>
                    </li>
                  ))}
                </ul>
              </Card>
              {d.awaitingFeedback.length > 0 && (
                <Card><CardHead icon={Star} title="How did we do?" note="Delivered orders you have not reviewed yet" />
                  <ul className="-my-1 divide-y divide-line">{d.awaitingFeedback.slice(0, 4).map((o) => <li key={o.id} className="flex items-center justify-between gap-4 py-2.5"><span className="min-w-0"><span className="block truncate font-medium">{o.product_name}</span><span className="text-[13px] text-muted">{o.id}, delivered {day(o.delivered_at)}</span></span><Button size="sm" to={`/feedback?order=${o.id}`}>Give feedback</Button></li>)}</ul></Card>
              )}
            </div>
          );
        }}
      </Load>
    </>
  );
}
