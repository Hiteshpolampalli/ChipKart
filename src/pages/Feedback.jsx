import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChatCircleText, Check, PencilSimpleLine, Star } from '@phosphor-icons/react';
import { useAuth } from '../lib/auth.jsx';
import { post, refresh, useApi } from '../lib/api.js';
import { day, plural } from '../lib/format.js';
import { Button, Card, CardHead, Empty, FormError, HeadBadge, Load, PageHead, Select, Stars, Tabs, Textarea, useForm, useUi } from '../components/ui.jsx';

function Review({ open, preset, done }) {
  const { toast } = useUi();
  const f = useForm({ order_id: open.some((o) => o.id === preset) ? preset : open[0].id, overall: 0, quality: 0, delivery: 0, text: '', suggestions: '' });
  const rate = (k, l) => <div className="flex items-center justify-between gap-4 py-2.5"><span>{l}</span><Stars size={24} label={l} value={f.v[k]} onChange={(n) => f.set(k, n)} /></div>;
  return (
    <Card>
      <CardHead icon={PencilSimpleLine} title="Review a delivered order" />
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); f.submit(async (v) => { if (!v.overall || !v.quality || !v.delivery) throw new Error('Give a star rating for all three questions.'); await post('/feedback', v); toast('Thank you. Your feedback was sent.'); done(); refresh(); }); }}>
        <Select label="Order" options={open.map((o) => ({ value: o.id, label: `${o.id}: ${o.product_name}` }))} {...f.bind('order_id')} />
        <div className="divide-y divide-line rounded-xl border border-line px-4">{rate('overall', 'Overall')}{rate('quality', 'Product quality')}{rate('delivery', 'Delivery')}</div>
        <Textarea label="Your feedback" required rows={4} {...f.bind('text')} /><Textarea label="Suggestions" optional rows={2} placeholder="What should we do differently next time?" {...f.bind('suggestions')} />
        <FormError>{f.general}</FormError><Button type="submit" kind="primary" busy={f.busy}>Send feedback</Button>
      </form>
    </Card>
  );
}
function Reply({ f: fb }) {
  const [open, setOpen] = useState(false);
  const { toast } = useUi();
  const f = useForm({ response: fb.response || '' });
  if (!open) return <Button size="sm" onClick={() => setOpen(true)}>{fb.response ? 'Edit reply' : 'Reply'}</Button>;
  return <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); f.submit(async (v) => { await post(`/feedback/${fb.id}/response`, v); toast('Reply sent'); setOpen(false); refresh(); }); }}><Textarea aria-label="Reply" rows={3} autoFocus required {...f.bind('response')} /><FormError>{f.general}</FormError><div className="flex gap-2"><Button type="submit" size="sm" kind="primary" busy={f.busy}>Send reply</Button><Button size="sm" kind="quiet" onClick={() => setOpen(false)}>Cancel</Button></div></form>;
}
export default function Feedback() {
  const { user } = useAuth();
  const admin = user.role === 'admin';
  const q = useApi('/feedback');
  const [p, setP] = useSearchParams();
  const [tab, setTab] = useState('all');
  const d = q.data;
  const badge = d && (admin ? d.rows.length > 0 && <HeadBadge icon={Star}>{(d.rows.reduce((n, r) => n + r.overall, 0) / d.rows.length).toFixed(1)} out of 5</HeadBadge>
    : d.open.length ? <HeadBadge tone="warn" icon={Star}>{d.open.length} to review</HeadBadge> : d.rows.length > 0 && <HeadBadge tone="ok" icon={Check}>All reviewed</HeadBadge>);
  return (
    <>
      <PageHead sticker="feedback" badge={badge} title="Feedback" note={admin ? undefined : 'Rate delivered orders and read our replies.'} />
      <Load q={q}>
        {({ rows, open }) => {
          const avg = (k) => (rows.length ? (rows.reduce((n, r) => n + r[k], 0) / rows.length).toFixed(1) : null);
          const list = rows.filter((r) => tab === 'all' || (tab === 'open' ? !r.response : r.overall <= 3));
          return (
            <div className="grid grid-cols-12 items-start gap-5">
              <div className="col-span-12 space-y-5 lg:col-span-4">
                {admin ? <Card><CardHead icon={Star} title="Average ratings" note={plural(rows.length, 'review')} />{rows.length ? <><p className="wide text-4xl leading-none font-semibold">{avg('overall')}</p><div className="mt-2"><Stars value={Math.round(avg('overall'))} size={20} /></div><dl className="mt-5 divide-y divide-line border-t border-line">{[['Product quality', 'quality'], ['Delivery experience', 'delivery']].map(([l, k]) => <div key={k} className="flex justify-between py-2.5"><dt className="text-muted">{l}</dt><dd className="font-semibold">{avg(k)}</dd></div>)}{[5, 4, 3, 2, 1].map((n) => <div key={n} className="flex items-center gap-3 border-0 py-1"><dt className="w-14 text-[13px] text-muted">{n} star{n > 1 && 's'}</dt><dd className="h-2 flex-1 rounded-full bg-beige/60"><span className="block h-full rounded-full bg-brown" style={{ width: `${(rows.filter((r) => r.overall === n).length / rows.length) * 100}%` }} /></dd><dd className="w-5 text-right text-[13px]">{rows.filter((r) => r.overall === n).length}</dd></div>)}</dl></> : <p className="text-muted">No reviews yet.</p>}</Card>
                  : open.length ? <Review key={open.map((o) => o.id).join() + p.get('order')} open={open} preset={p.get('order')} done={() => setP({}, { replace: true })} /> : <Card><Empty icon={ChatCircleText} title="Nothing to review" className="py-8">Delivered orders you have not reviewed yet will show here.</Empty></Card>}
              </div>
              <div className="col-span-12 lg:col-span-8">
                {admin && <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'all', label: 'All reviews', count: rows.length }, { value: 'open', label: 'Without a reply', count: rows.filter((r) => !r.response).length }, { value: 'low', label: '3 stars or fewer', count: rows.filter((r) => r.overall <= 3).length }]} />}
                {!list.length ? <Card><Empty icon={ChatCircleText} title="No reviews here" /></Card> : <ul className="space-y-4">{list.map((r) => (
                  <Card as="li" key={r.id}>
                    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{admin ? r.customer_name : r.product_name}</p><p className="text-[13px] text-muted"><Link to={`/orders/${r.order_id}`} className="underline decoration-line-strong underline-offset-2">{r.order_id}</Link>{admin && `, ${r.product_name}`}, {day(r.created_at)}</p></div><div className="text-right"><Stars value={r.overall} /><p className="mt-0.5 text-[13px] text-muted">Quality {r.quality}, delivery {r.delivery}</p></div></div>
                    <p className="mt-3 max-w-[70ch] text-[15px] leading-relaxed whitespace-pre-line">{r.text}</p>
                    {r.suggestions && <p className="mt-2 max-w-[70ch] text-muted">Suggestion: {r.suggestions}</p>}
                    {r.response && <div className="mt-4 max-w-[70ch] rounded-xl bg-well px-4 py-3"><p className="whitespace-pre-line">{r.response}</p><p className="mt-1 text-[13px] text-muted">{r.responded_name}, {day(r.responded_at)}</p></div>}
                    {admin && <div className="mt-4"><Reply f={r} /></div>}
                  </Card>
                ))}</ul>}
              </div>
            </div>
          );
        }}
      </Load>
    </>
  );
}
