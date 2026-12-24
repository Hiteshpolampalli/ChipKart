import { useSearchParams } from 'react-router-dom';
import { Check, ClockCounterClockwise, MapPinLine, Truck } from '@phosphor-icons/react';
import { useApi } from '../lib/api.js';
import { STAGE_LABELS, dateTime, day, daysUntil, dueText, plural } from '../lib/format.js';
import { Button, Card, CardHead, Empty, Facts, HeadBadge, Load, PageHead, Select } from '../components/ui.jsx';
import { StageTrack } from '../components/StageTrack.jsx';

const EXPLAIN = {
  1: 'We have your order. Next, we send you the specification to confirm.', 2: 'We only start building after you confirm the specification.', 3: 'We are reserving the components your product needs.', 4: 'Your product is being built.',
  5: 'The finished product is being inspected.', 6: 'The product is ready for you to check. We only dispatch it after you approve.', 7: 'You approved the product. It is being packed.', 8: 'Your order is on its way.', 9: 'Your order has been delivered.',
};
export default function Track() {
  const list = useApi('/orders?sort=due_date&dir=asc');
  const [p, setP] = useSearchParams();
  const open = list.data?.rows.filter((o) => o.stage < 9) || [], done = list.data?.rows.filter((o) => o.stage === 9) || [];
  const id = p.get('order') || open[0]?.id || done[0]?.id;
  const q = useApi(id ? `/orders/${id}` : null);
  const now = q.data, left = now && daysUntil(now.due_date);
  const badge = now && (now.stage === 9 ? <HeadBadge tone="ok" icon={Check}>Delivered</HeadBadge> : <HeadBadge tone={left < 0 ? 'bad' : 'brown'} icon={Truck}>{left < 0 ? dueText(left) : `Due ${dueText(left).toLowerCase()}`}</HeadBadge>);
  const opt = (o) => <option key={o.id} value={o.id}>{o.id}: {o.product_name}</option>;
  return (
    <>
      <PageHead sticker="track" badge={badge} title="Track order" />
      <Load q={list}>
        {() => !id ? <Card><Empty icon={MapPinLine} title="Nothing to track yet">Your orders will appear here as soon as they are registered.</Empty></Card> : (
          <div className="grid grid-cols-12 items-start gap-5">
            <div className="col-span-12 space-y-5 lg:col-span-5">
              <Card><Select label="Order" value={id} onChange={(e) => setP({ order: e.target.value }, { replace: true })}>{open.length > 0 && <optgroup label="In progress">{open.map(opt)}</optgroup>}{done.length > 0 && <optgroup label="Delivered">{done.map(opt)}</optgroup>}</Select></Card>
              <Load q={q} rows={3}>{(o) => (
                <>
                  <Card>
                    <p className="wide text-xl leading-snug font-semibold">{STAGE_LABELS[o.stage - 1]}</p>
                    <p className="mt-1.5 text-muted">{EXPLAIN[o.stage]}</p>
                    <div className="mt-5"><Facts rows={[['Product', `${o.product_name}\n${o.model}`], ['Quantity', plural(o.quantity, 'unit')], o.stage < 9 ? ['Expected delivery', `${day(o.due_date)} (${dueText(daysUntil(o.due_date)).toLowerCase()})`] : ['Delivered', day(o.delivered_at)], o.tracking && ['Tracking reference', o.tracking]]} /></div>
                    <div className="mt-5 flex flex-wrap gap-2">{o.spec_status === 'pending' && <Button kind="primary" to={`/specifications/${o.id}`}>Check the specification</Button>}{o.verification_status === 'pending' && <Button kind="primary" to={`/verification/${o.id}`}>Compare and decide</Button>}<Button to={`/orders/${o.id}`}>Full order details</Button></div>
                  </Card>
                  <Card><CardHead icon={ClockCounterClockwise} title="Latest updates" /><ul className="-my-1 divide-y divide-line">{o.history.slice(0, 6).map((h) => <li key={h.id} className="py-2.5"><p>{h.text}</p><p className="text-[13px] text-muted">{dateTime(h.created_at)}</p></li>)}</ul></Card>
                </>
              )}</Load>
            </div>
            <Card className="col-span-12 p-6 sm:p-8 lg:col-span-7">{q.data && <StageTrack vertical stage={q.data.stage} spec={q.data.spec_status} verification={q.data.verification_status} progress={q.data.progress} />}</Card>
          </div>
        )}
      </Load>
    </>
  );
}
