import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Factory, Hammer } from '@phosphor-icons/react';
import { useAuth, useCan } from '../lib/auth.jsx';
import { useApi } from '../lib/api.js';
import { day, dueText, isoDay, num } from '../lib/format.js';
import { Badge, Button, Card, Empty, HeadBadge, Load, Modal, PageHead, Priority, Progress, Tabs, cx } from '../components/ui.jsx';
import { ProgressEditor } from './OrderDetail.jsx';

const STAGE = { 3: ['Waiting to start', 'plain'], 4: ['Assembly', 'brown'], 5: ['Quality inspection', 'warn'], 6: ['With the customer', 'warn'] };
const QC = { pending: ['Not inspected', 'plain'], passed: ['Passed', 'ok'], failed: ['Failed, being reworked', 'bad'] };

export default function Production() {
  const can = useCan();
  const { user } = useAuth();
  const [tab, setTab] = useState('active');
  const [edit, setEdit] = useState(null);
  const q = useApi('/orders?stage=3,4,5,6&sort=due_date&dir=asc');
  const building = q.data?.rows.filter((o) => o.stage === 4).length;
  const isLate = (o) => o.stage === 4 && o.production_due < isoDay();
  return (
    <>
      <PageHead sticker="production" badge={building != null && <HeadBadge icon={Hammer}>{building} being built</HeadBadge>} title={user.role === 'admin' ? 'Production' : 'Production tracking'} note="Everything being built, inspected or corrected right now." />
      <Load q={q}>
        {({ rows }) => {
          const sets = { active: rows.filter((o) => o.stage === 4 || o.stage === 5), late: rows.filter((o) => isLate(o) || o.delayed), waiting: rows.filter((o) => o.stage === 3), rework: rows.filter((o) => o.stage === 6 && ['rejected', 'modification'].includes(o.verification_status)) };
          return (
            <>
              <Tabs className="mb-5" value={tab} onChange={setTab} items={[{ value: 'active', label: 'In production', count: sets.active.length }, { value: 'late', label: 'Delayed', count: sets.late.length }, { value: 'waiting', label: 'Waiting to start', count: sets.waiting.length }, { value: 'rework', label: 'Customer corrections', count: sets.rework.length }]} />
              {!sets[tab].length ? <Card><Empty icon={Factory} title="Nothing here">{tab === 'late' ? 'All builds are on schedule.' : 'Orders move here as they reach this stage.'}</Empty></Card> : (
                <ul className="space-y-3">
                  {sets[tab].map((o) => {
                    const late = isLate(o);
                    const [stage, tone] = o.stage === 6 ? ['Correction needed', 'bad'] : STAGE[o.stage];
                    return (
                      <Card as="li" key={o.id} className="grid items-center gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,2fr)_minmax(0,1.5fr)_auto]">
                        <div className="min-w-0"><Link to={`/orders/${o.id}`} className="block truncate font-semibold hover:underline">{o.product_name}</Link><p className="truncate text-[13px] text-muted">{o.id}, {num(o.quantity)} for {o.customer_name}</p><div className="mt-2 flex flex-wrap items-center gap-3 text-[13px]"><Priority value={o.priority} /><Badge tone={tone}>{stage}</Badge></div></div>
                        <div><div className="mb-1.5 flex justify-between gap-3"><span className={cx('text-[13px]', late ? 'font-medium text-bad' : 'text-muted')}>{late ? `Behind schedule, was due ${day(o.production_due)}` : o.production_start ? `Finish by ${day(o.production_due)}` : 'Not started'}</span><span className="font-semibold">{o.progress}%</span></div><Progress value={o.progress} tone={late ? 'bad' : o.progress === 100 ? 'ok' : 'brown'} className="h-2.5" /></div>
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]"><div><dt className="text-muted">Assigned to</dt><dd>{o.employee_name || 'Unassigned'}</dd></div><div><dt className="text-muted">Started</dt><dd>{day(o.production_start)}</dd></div><div><dt className="text-muted">Inspection</dt><dd className={cx(o.qc_status === 'passed' && 'text-ok', o.qc_status === 'failed' && 'text-bad')}>{QC[o.qc_status][0]}</dd></div><div><dt className="text-muted">Delivery</dt><dd className={cx(o.delayed && 'font-medium text-bad')}>{dueText(o.days_left)}</dd></div></dl>
                        <div className="lg:w-36 lg:text-right">{o.stage === 4 && can('production') ? <Button onClick={() => setEdit(o)}>Update progress</Button> : o.stage === 6 ? <Button to={`/verification/${o.id}`}>See remarks</Button> : o.stage === 5 && o.qc_status === 'passed' && can('upload') ? <Button to={`/verification/new?order=${o.id}`}>Upload photos</Button> : <Button to={`/orders/${o.id}`}>{o.stage === 5 ? 'Inspect' : 'Open order'}</Button>}</div>
                      </Card>
                    );
                  })}
                </ul>
              )}
            </>
          );
        }}
      </Load>
      {edit && <Modal open onClose={() => setEdit(null)} title="Update production progress" note={`${edit.product_name}, ${edit.id}`} size="max-w-2xl"><ProgressEditor order={edit} onSaved={() => setEdit(null)} /><p className="mt-4 text-[13px] text-muted">At 100% the order can move to quality inspection from its page.</p></Modal>}
    </>
  );
}
