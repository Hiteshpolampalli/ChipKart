import { useSearchParams } from 'react-router-dom';
import { Camera, Check, Clock, SealCheck, UploadSimple } from '@phosphor-icons/react';
import { useAuth, useCan } from '../lib/auth.jsx';
import { useApi } from '../lib/api.js';
import { Button, Card, Duo, Empty, HeadBadge, Load, PageHead, Tabs, VerificationBadge } from '../components/ui.jsx';
import { VerificationCard } from '../components/bits.jsx';

export default function Verification() {
  const { user } = useAuth();
  const can = useCan();
  const customer = user.role === 'customer';
  const q = useApi('/verifications');
  const queue = useApi(customer ? null : '/verifications/queue');
  const [p, setP] = useSearchParams();
  const tab = p.get('status') || 'all';
  const waiting = q.data?.filter((v) => v.status === 'pending').length;
  const ready = queue.data?.filter((o) => !o.blocked) || [];
  return (
    <>
      <PageHead sticker={user.role === 'employee' ? 'upload' : 'verification'} badge={waiting != null && (waiting ? <HeadBadge tone="warn" icon={Clock}>{customer ? `${waiting} waiting for you` : `${waiting} with customers`}</HeadBadge> : <HeadBadge tone="ok" icon={Check}>All decided</HeadBadge>)}
        title={{ admin: 'Customer verification', employee: 'Product upload', customer: 'Product verification' }[user.role]}
        note={customer ? 'Compare each finished product with what you ordered. We only dispatch what you approve.' : 'Upload photographs of the finished product. The customer compares them with the order and makes the final decision.'}>
        {can('upload') && <Button kind="primary" icon={UploadSimple} to="/verification/new">Upload product for verification</Button>}
      </PageHead>
      {ready.length > 0 && (
        <section className="duo-host mb-6 rounded-2xl bg-beige p-5">
          <h2 className="flex items-center gap-2 text-[15px]"><Duo icon={Camera} />Ready for upload</h2>
          <ul className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {ready.map((o) => <li key={o.id} className="flex items-center gap-3 rounded-xl bg-card p-3.5"><span className="min-w-0 flex-1"><span className="block truncate font-medium">{o.product_name}</span><span className="mb-1 block truncate text-[13px] text-muted">{o.id}, {o.customer}</span>{o.verification_status !== 'none' && <VerificationBadge status={o.verification_status} />}</span>{can('upload') && <Button size="sm" to={`/verification/new?order=${o.id}`}>{o.verification_status === 'none' ? 'Upload' : 'Upload again'}</Button>}</li>)}
          </ul>
        </section>
      )}
      <Load q={q}>
        {(rows) => {
          const n = (s) => rows.filter((v) => v.status === s).length;
          const list = tab === 'all' ? [...rows].sort((a, b) => (b.status === 'pending') - (a.status === 'pending')) : rows.filter((v) => v.status === tab);
          return (
            <>
              <Tabs className="mb-5" value={tab} onChange={(v) => setP(v === 'all' ? {} : { status: v }, { replace: true })} items={[{ value: 'all', label: 'All', count: rows.length }, { value: 'pending', label: customer ? 'Waiting for you' : 'Awaiting customer', count: n('pending') }, { value: 'approved', label: 'Approved', count: n('approved') }, { value: 'rejected', label: 'Rejected', count: n('rejected') }, { value: 'modification', label: 'Changes requested', count: n('modification') }]} />
              {!list.length ? <Card><Empty icon={SealCheck} title={tab === 'pending' ? 'Nothing is waiting' : 'Nothing here yet'}>{customer ? 'You will get a notification as soon as a product is ready to check.' : 'Uploads with this status will appear here.'}</Empty></Card> : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{list.map((v) => <VerificationCard key={v.id} v={{ ...v, photo: v.photos[0] }} />)}</div>
              )}
            </>
          );
        }}
      </Load>
    </>
  );
}
