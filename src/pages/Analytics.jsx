import { useState } from 'react';
import { ChartBar, ChartLineUp, Cpu, CurrencyInr, Gauge, Hammer, Package, SealCheck, Timer, Trophy, XCircle } from '@phosphor-icons/react';
import { useAuth } from '../lib/auth.jsx';
import { useApi } from '../lib/api.js';
import { inrRound, inrShort, num, plural } from '../lib/format.js';
import { Card, CardHead, Duo, Empty, LiveBadge, Load, PageHead, Select } from '../components/ui.jsx';
import { AreaLine, Bars, Legend, Rank } from '../components/charts.jsx';

const pct = (n) => (n == null ? 'No data' : `${n}%`);
const hrs = (h) => (h == null ? 'No data' : h >= 48 ? `${(h / 24).toFixed(1)} days` : `${h} h`);
export default function Analytics() {
  const [m, setM] = useState('6');
  const { live } = useAuth();
  const q = useApi(`/analytics?months=${m}`, { placeholderData: (d) => d });
  return (
    <>
      <PageHead sticker="analytics" badge={<LiveBadge live={live} />} title="Analytics" note="Calculated from your orders, verifications, stock records and invoices."><Select aria-label="Period" wrap="w-44" value={m} onChange={(e) => setM(e.target.value)} options={[{ value: '3', label: 'Last 3 months' }, { value: '6', label: 'Last 6 months' }, { value: '12', label: 'Last 12 months' }]} /></PageHead>
      <Load q={q}>
        {(d) => !d.totals.orders ? <Card><Empty icon={ChartLineUp} title="Not enough data yet">Reports fill in as orders move through the system.</Empty></Card> : (
          <div className="grid grid-cols-12 gap-5">
            <section className="col-span-12 grid overflow-hidden rounded-2xl bg-beige lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <div className="p-6 sm:p-7"><h2 className="flex items-center gap-2.5 text-lg"><Duo icon={SealCheck} size={26} />Customer verification</h2><p className="mt-1 max-w-[48ch] text-ink/80">{d.rates.decided ? `Customers made ${plural(d.rates.decided, 'decision')} in this period. ${d.rates.firstPass}% of products were right on the first upload.` : 'No decisions in this period yet.'}</p>
                <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5">{[['Approval rate', pct(d.rates.approval)], ['Rejection rate', pct(d.rates.rejection)], ['Changes requested', pct(d.rates.modification)], ['Average time to decide', hrs(d.rates.turnaroundHours)]].map(([k, v]) => <div key={k}><dd className="wide text-2xl leading-none font-semibold">{v}</dd><dt className="mt-1.5 text-[13px]">{k}</dt></div>)}</dl></div>
              <div className="m-2 rounded-xl bg-card p-5"><CardHead icon={ChartBar} title="Decisions by month" action={<Legend items={[['Approved', 'var(--ok)'], ['Changes', 'var(--c5)'], ['Rejected', 'var(--bad)']]} />} /><Bars height={210} data={d.verificationByMonth} series={[{ key: 'approved', name: 'Approved', color: 'var(--ok)', stack: 'a' }, { key: 'modification', name: 'Changes', color: 'var(--c5)', stack: 'a' }, { key: 'rejected', name: 'Rejected', color: 'var(--bad)', stack: 'a' }]} /></div>
            </section>
            <Card pad={false} className="col-span-12 grid divide-line max-sm:divide-y sm:grid-cols-2 xl:grid-cols-4 xl:divide-x">{[['Order completion rate', pct(d.rates.completion), `${d.totals.delivered} of ${d.totals.orders} orders delivered`, Package], ['Delayed orders', pct(d.rates.delayed), `${d.rates.lateDelivered} delivered late, ${d.rates.lateOpen} open and overdue`, Timer], ['Production efficiency', pct(d.rates.efficiency), `${plural(d.rates.built, 'build')} measured against the planned finish date`, Gauge], ['Average build time', d.rates.productionDays == null ? 'No data' : `${d.rates.productionDays} days`, 'From production start to inspection', Hammer]].map(([k, v, s, icon]) => <div key={k} className="duo-host relative px-5 py-4.5"><Duo icon={icon} size={24} className="absolute top-4 right-4" /><p className="text-muted">{k}</p><p className="wide mt-1 text-2xl leading-none font-semibold">{v}</p><p className="mt-2 text-[13px] text-muted">{s}</p></div>)}</Card>
            <Card className="col-span-12 lg:col-span-6"><CardHead icon={Package} title="Orders over time" note={`${plural(d.totals.orders, 'order')} in this period`} action={<Legend items={[['Placed', 'var(--c1)'], ['Delivered', 'var(--c3)']]} />} /><Bars data={d.monthly} series={[{ key: 'orders', name: 'Placed', color: 'var(--c1)' }, { key: 'delivered', name: 'Delivered', color: 'var(--c3)' }]} /></Card>
            <Card className="col-span-12 lg:col-span-6"><CardHead icon={CurrencyInr} title="Monthly revenue" note={`${inrRound(d.totals.invoiced)} invoiced, before tax`} action={<Legend items={[['Invoiced', 'var(--c2)'], ['Collected', 'var(--c1)']]} />} /><AreaLine data={d.monthly} area={{ key: 'invoiced', name: 'Invoiced', color: 'var(--c2)' }} line={{ key: 'paid', name: 'Collected', color: 'var(--c1)' }} format={inrRound} tick={inrShort} /></Card>
            <Card className="col-span-12 lg:col-span-6"><CardHead icon={Trophy} title="Most ordered products" note="Units ordered" /><Rank rows={d.products.map((p) => ({ name: p.name, value: p.units, note: `in ${plural(p.orders, 'order')}` }))} /></Card>
            <Card className="col-span-12 lg:col-span-6"><CardHead icon={Cpu} title="Inventory consumption" note="Value of components issued, highest first" /><Rank format={inrRound} rows={d.consumption.map((c) => ({ name: c.name, value: c.value, note: `${num(c.used)} pcs`, color: 'var(--c2)' }))} empty="No components were issued in this period." /></Card>
            <Card className="col-span-12 lg:col-span-7"><CardHead icon={Timer} title="Verification turnaround" note="Average hours from upload to the customer’s decision" /><AreaLine data={d.turnaround} line={{ key: 'hours', name: 'Hours', color: 'var(--c1)' }} format={hrs} tick={(h) => `${h} h`} /></Card>
            <Card className="col-span-12 lg:col-span-5"><CardHead icon={XCircle} title="Why products were rejected" /><Rank rows={d.reasons.map((r) => ({ name: r.reason, value: r.n, color: 'var(--bad)' }))} empty="No rejections in this period." /></Card>
          </div>
        )}
      </Load>
    </>
  );
}
