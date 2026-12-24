import { Link } from 'react-router-dom';
import { ClockCounterClockwise, Cpu, Package, Plus, SealCheck, Truck, UploadSimple, Warning } from '@phosphor-icons/react';
import { useAuth } from '../lib/auth.jsx';
import { useApi } from '../lib/api.js';
import { ago, dueText, daysUntil, num, plural } from '../lib/format.js';
import { Button, Card, CardHead, Duo, Empty, LiveBadge, Load, Notice, PageHead, cx } from '../components/ui.jsx';

function Metric({ label, value, to, tone, sub }) {
  return (
    <Link to={to} className="group flex items-baseline justify-between gap-3 py-2 transition-colors hover:bg-well">
      <span className="text-muted transition-colors group-hover:text-ink">{label}{sub && <span className="block text-xs">{sub}</span>}</span>
      <span className={cx('wide text-xl leading-none font-semibold', tone === 'bad' && value > 0 && 'text-bad', tone === 'warn' && value > 0 && 'text-warn')}>{num(value)}</span>
    </Link>
  );
}
function Ledger({ title, icon, children }) {
  return <div className="duo-host px-5 py-4"><p className="mb-1.5 flex items-center gap-2 text-[13px] font-semibold"><Duo icon={icon} size={20} />{title}</p><div className="divide-y divide-line">{children}</div></div>;
}

/** An overview only. Anything that has its own page in the menu stays on that page; the numbers here lead to it. */
export default function AdminDashboard() {
  const q = useApi('/dashboard');
  const { live } = useAuth();
  return (
    <>
      <PageHead sticker="dashboard" badge={<LiveBadge live={live} />} title="Dashboard" note={new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}>
        <Button icon={UploadSimple} to="/verification/new">Upload for verification</Button>
        <Button kind="primary" icon={Plus} to="/orders/new">New order</Button>
      </PageHead>
      <Load q={q} rows={8}>
        {(d) => (
          <div className="space-y-5">
            {d.critical.length > 0 && (
              <Notice tone="bad" icon={Warning} title={plural(d.critical.length, 'critical order needs', 'critical orders need') + ' attention'} action={<Button size="sm" to="/orders?priority=Critical&view=open">Show critical orders</Button>}>
                {d.critical.map((o, i) => <span key={o.id}>{i > 0 && ', '}<Link to={`/orders/${o.id}`} className="underline decoration-line-strong underline-offset-2">{o.product_name}</Link> ({dueText(daysUntil(o.due_date)).toLowerCase()})</span>)}
              </Notice>
            )}

            <Card pad={false} className="grid divide-line max-sm:divide-y sm:grid-cols-2 xl:grid-cols-4 xl:divide-x [&:hover_.duo]:scale-100 [&:hover_.duo]:rotate-0 [&_.duo-host:hover_.duo]:scale-114! [&_.duo-host:hover_.duo]:-rotate-7!">
              <Ledger icon={Package} title="Orders">
                <Metric label="Total orders" value={d.counts.total} to="/orders" />
                <Metric label="Pending" value={d.counts.pending} to="/orders?view=pending" />
                <Metric label="In production" value={d.counts.production} to="/orders?view=production" />
              </Ledger>
              <Ledger icon={Truck} title="Delivery">
                <Metric label="Completed" value={d.counts.completed} to="/orders?view=completed" />
                <Metric label="Delayed" value={d.counts.delayed} tone="bad" to="/orders?view=delayed" />
                <Metric label="Short of components" value={d.counts.short} tone="warn" to="/orders?view=short" />
              </Ledger>
              <Ledger icon={SealCheck} title="Customer verification">
                <Metric label="Awaiting approval" value={d.counts.awaiting} tone="warn" to="/verification?status=pending" />
                <Metric label="Approved products" value={d.counts.approved} to="/verification?status=approved" />
                <Metric label="Rejected products" value={d.counts.rejected} tone="bad" to="/verification?status=rejected" />
              </Ledger>
              <Ledger icon={Cpu} title="Stock and people">
                <Metric label="Available stock" value={d.stock.units} to="/inventory" />
                <Metric label="Low or out of stock" value={d.stock.low + d.stock.out} tone="warn" to="/inventory?status=attention" />
                <div className="flex items-baseline justify-between gap-3 py-2 text-muted"><Link to="/customers" className="rounded hover:text-ink">Customers <span className="wide ml-1 text-xl leading-none font-semibold text-ink">{d.people.customers}</span></Link><Link to="/employees" className="rounded hover:text-ink">Employees <span className="wide ml-1 text-xl leading-none font-semibold text-ink">{d.people.employees}</span></Link></div>
              </Ledger>
            </Card>

            <Card>
              <CardHead icon={ClockCounterClockwise} title="Recent activity" note="The latest changes on any order" />
              {!d.activity.length && <Empty title="Nothing yet" className="py-8">Changes show here as soon as someone works on an order.</Empty>}
              <ul className="-my-1 divide-y divide-line">
                {d.activity.map((a) => (
                  <li key={a.id}>
                    <Link to={`/orders/${a.order_id}`} className="grid gap-x-6 gap-y-0.5 rounded py-3 transition-colors hover:bg-well md:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,3fr)] md:items-baseline">
                      <span className="line-clamp-2 font-medium md:line-clamp-1">{a.text}</span>
                      <span className="truncate text-muted">{a.product_name}, {a.order_id}</span>
                      <span className="truncate text-[13px] text-muted md:text-right">{a.actor_name}, {ago(a.created_at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        )}
      </Load>
    </>
  );
}

