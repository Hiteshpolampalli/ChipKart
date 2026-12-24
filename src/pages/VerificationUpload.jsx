import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Camera, ClipboardText, LockSimple, PaperPlaneTilt, X } from '@phosphor-icons/react';
import { useCan } from '../lib/auth.jsx';
import { api, post, refresh, useApi } from '../lib/api.js';
import { num } from '../lib/format.js';
import { Button, Card, Duo, Empty, FormError, HeadBadge, Load, Notice, PageHead, Select, Textarea, VerificationBadge, cx, useForm, useUi } from '../components/ui.jsx';

const MAX = 8;
function PhotoPicker({ photos, setPhotos, error }) {
  const input = useRef(null);
  const { toast } = useUi();
  const [over, setOver] = useState(false);
  const add = (files) => {
    const ok = [...files].filter((f) => { if (!f.type.startsWith('image/')) { toast(`${f.name} is not an image`, 'bad'); return false; } if (f.size > 15 * 1024 * 1024) { toast(`${f.name} is larger than 15 MB`, 'bad'); return false; } return true; });
    setPhotos((p) => { if (p.length + ok.length > MAX) toast(`Only ${MAX} photos can be uploaded at once`, 'bad'); return [...p, ...ok.map((file) => ({ file, url: URL.createObjectURL(file), caption: '' }))].slice(0, MAX); });
  };
  const all = useRef(photos);
  all.current = photos;
  useEffect(() => () => all.current.forEach((p) => URL.revokeObjectURL(p.url)), []);
  return (
    <div>
      <button type="button" onClick={() => input.current.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
        className={cx('flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 text-center transition-colors', photos.length ? 'py-6' : 'py-14', over ? 'border-brown bg-beige/50' : error ? 'border-bad bg-bad-bg/40' : 'border-line-strong bg-well hover:border-soft')}>
        <Camera size={32} weight="light" className="text-soft" /><span className="mt-2 font-semibold">{photos.length ? 'Add more photographs' : 'Add photographs of the actual product'}</span><span className="mt-0.5 text-[13px] text-muted">Drop files here or click to choose. JPG, PNG or WebP, up to {MAX}. Include the model label.</span>
      </button>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      {error && <p role="alert" className="mt-1.5 text-[13px] text-bad">{error}</p>}
      {photos.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((p, i) => (
            <li key={p.url}><div className="relative overflow-hidden rounded-lg border border-line bg-white"><img src={p.url} alt={p.caption || `Photo ${i + 1}`} className="aspect-[4/3] w-full object-cover" />{i === 0 && <span className="absolute bottom-1.5 left-1.5 rounded bg-[#302820]/85 px-1.5 py-0.5 text-xs text-white">Shown first</span>}<button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos((s) => s.filter((x) => x !== p))} className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-md bg-[#302820]/85 text-white hover:bg-bad"><X size={14} weight="bold" /></button></div>
              <input aria-label={`Caption for photo ${i + 1}`} placeholder="Caption, e.g. rear label" value={p.caption} onChange={(e) => setPhotos((s) => s.map((x) => (x === p ? { ...x, caption: e.target.value } : x)))} className="field mt-1.5 h-8 px-2 text-[13px]" /></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function UploadForm({ order, previous }) {
  const nav = useNavigate();
  const { toast } = useUi();
  const [photos, setPhotos] = useState([]);
  const f = useForm({ model: '', colour: '', dimensions: '', specs: Object.fromEntries(order.specs.map((s) => [s.label, ''])), description: '', notes: '' });
  const { v, set } = f;
  const rows = [['Model number', order.model, v.model, (x) => set('model', x), true], ['Colour', order.colour, v.colour, (x) => set('colour', x)], ['Dimensions', order.dimensions, v.dimensions, (x) => set('dimensions', x)], ...order.specs.map((s) => [s.label, s.value, v.specs[s.label], (x) => set('specs', { ...v.specs, [s.label]: x })])];
  const submit = (e) => {
    e.preventDefault();
    if (!photos.length) { f.setError({ field: 'photos', message: 'Add at least one photograph of the actual product.' }); scrollTo({ top: 0, behavior: 'smooth' }); return; }
    f.submit(async (d) => {
      const form = new FormData();
      for (const k of ['model', 'colour', 'dimensions', 'description', 'notes']) form.append(k, d[k]);
      form.append('specs', JSON.stringify(Object.entries(d.specs).map(([label, value]) => ({ label, value }))));
      form.append('captions', JSON.stringify(photos.map((p) => p.caption)));
      photos.forEach((p) => form.append('photos', p.file));
      await api(`/verifications/order/${order.id}`, { method: 'POST', form });
      refresh();
      toast(`${order.id} sent to ${order.customer_name} for verification`);
      nav(`/verification/${order.id}`);
    });
  };
  const left = 'bg-beige/45 px-5 sm:px-7', right = 'px-5 sm:px-7 lg:border-l lg:border-line-strong';
  return (
    <form onSubmit={submit} className="space-y-5">
      {previous?.comment && ['rejected', 'modification'].includes(previous.status) && <Notice tone={previous.status === 'rejected' ? 'bad' : 'warn'} icon={X} title={previous.status === 'rejected' ? `Rejected: ${previous.reason.toLowerCase()}` : 'The customer asked for changes'}>“{previous.comment}”</Notice>}
      <div className="overflow-hidden rounded-2xl border border-line-strong bg-card shadow-card">
        <div className="grid lg:grid-cols-2">
          <div className={cx(left, 'pt-6 pb-7')}>
            <h2 className="flex items-center gap-2 text-[15px]"><Duo icon={ClipboardText} />Original order details</h2>
            <p className="wide mt-4 text-2xl leading-tight font-semibold tracking-[-0.01em]">{order.product_name}</p>
            <p className="mt-1 text-muted">{order.id} for {order.customer_name}</p>
            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4"><div><dt className="text-[13px] text-muted">Brand</dt><dd className="font-medium">{order.brand}</dd></div><div><dt className="text-[13px] text-muted">Quantity</dt><dd className="font-medium">{num(order.quantity)}</dd></div></dl>
            {order.requirements && <div className="mt-6 rounded-xl bg-card px-4 py-3.5"><p className="text-[13px] text-muted">Customer requirements</p><p className="mt-1 text-[15px] leading-relaxed font-medium whitespace-pre-line">{order.requirements}</p></div>}
            {order.components.length > 0 && <div className="mt-6"><p className="text-[13px] text-muted">Required components</p><ul className="mt-1.5 divide-y divide-line-strong/60">{order.components.map((c) => <li key={c.name} className="flex justify-between gap-4 py-2"><span>{c.name}<span className="block text-[13px] text-muted">{c.model}</span></span><span>{num(c.required)}</span></li>)}</ul></div>}
          </div>
          <div className={cx(right, 'pt-6 pb-7')}><h2 className="mb-4 flex items-center gap-2 text-[15px]"><Duo icon={Camera} />Actual product</h2><PhotoPicker photos={photos} setPhotos={(x) => { setPhotos(x); if (f.error?.field === 'photos') f.setError(null); }} error={f.error?.field === 'photos' ? f.error.message : null} /></div>
        </div>
        <div className="border-t border-line-strong">
          <div className="hidden text-[13px] text-muted lg:grid lg:grid-cols-2"><p className={cx(left, 'py-2.5')}>Ordered</p><p className={cx(right, 'py-2.5')}>Read these values off the finished product</p></div>
          {rows.map(([label, ordered, value, on, required]) => (
            <div key={label} className="border-t border-line-strong/70 lg:grid lg:grid-cols-2">
              <div className={cx(left, 'flex flex-col justify-center gap-0.5 pt-3 pb-2 lg:py-3 xl:grid xl:grid-cols-[9.5rem_1fr] xl:items-center xl:gap-4')}><span className="text-[13px] text-muted">{label}</span><span className="font-medium">{ordered || <span className="font-normal text-muted">Not specified</span>}</span></div>
              <div className={cx(right, 'flex items-center gap-2 pt-2 pb-3.5 lg:py-2.5')}><input aria-label={`Actual ${label.toLowerCase()}`} required={required} aria-invalid={label === 'Model number' && f.error?.field === 'model'} value={value} onChange={(e) => on(e.target.value)} placeholder={required ? 'As printed on the product' : 'As seen on the product'} className="field h-9.5" />{ordered && <Button size="sm" kind="quiet" disabled={value === ordered} onClick={() => on(ordered)} title="I checked the product and it has the ordered value">Same as ordered</Button>}</div>
            </div>
          ))}
        </div>
      </div>
      <Card className="grid gap-4 md:grid-cols-2"><Textarea label="Product description" required rows={4} placeholder="What was built, tested and packed" {...f.bind('description')} /><Textarea label="Additional notes" optional rows={4} placeholder={previous ? 'What changed since the last upload' : 'Anything the customer should look at closely'} {...f.bind('notes')} /></Card>
      <FormError>{f.error && f.error.field !== 'photos' && f.error.message}</FormError>
      <div className="flex flex-wrap items-center gap-3"><Button type="submit" kind="primary" size="lg" icon={PaperPlaneTilt} busy={f.busy}>Send to customer</Button><p className="text-muted">{order.customer_name} is notified right away and makes the final decision.</p></div>
    </form>
  );
}

export default function VerificationUpload() {
  const can = useCan();
  const [p, setP] = useSearchParams();
  const id = p.get('order') || '';
  const queue = useApi('/verifications/queue');
  const q = useApi(id ? `/verifications/order/${id}` : null);
  const { attempt } = useUi();
  const sel = queue.data?.find((o) => o.id === id);
  const ready = queue.data?.filter((o) => !o.blocked) || [], rest = queue.data?.filter((o) => o.blocked) || [];
  const opt = (o) => <option key={o.id} value={o.id}>{o.id}: {o.product_name}, {o.customer}</option>;
  if (!can('upload')) return <><PageHead sticker="upload" back={{ to: '/verification', label: 'Product upload' }} title="Upload product for customer verification" /><Card><Empty icon={LockSimple} title="Uploads are turned off for your account">Ask an admin to enable the upload permission.</Empty></Card></>;
  return (
    <>
      <PageHead sticker="upload" badge={queue.data && <HeadBadge icon={Camera}>{ready.length} ready</HeadBadge>} back={{ to: '/verification', label: 'Verification' }} title="Upload product for customer verification" note="Fill in what the finished product really is, not what it should be. The customer sees it next to their order." />
      <Load q={queue} rows={2}>
        {() => (
          <div className="space-y-5">
            <Card><Select label="Order" wrap="max-w-2xl" value={id} placeholder="Choose an order" onChange={(e) => setP(e.target.value ? { order: e.target.value } : {}, { replace: true })}>
              <optgroup label="Ready for upload">{ready.map(opt)}{!ready.length && <option disabled>None right now</option>}</optgroup>
              <optgroup label="Not ready yet">{rest.map(opt)}</optgroup>
            </Select></Card>
            {id && <Load q={q} rows={3}>
              {(d) => d.blocked ? (
                <Notice icon={LockSimple} title="This order cannot be uploaded yet" action={d.order.stage === 5 && d.order.qc_status !== 'passed' && can('production') ? <Button kind="primary" onClick={() => attempt(() => post(`/orders/${id}/qc`, { result: 'passed' }), 'Inspection recorded as passed').then(refresh)}>Record inspection as passed</Button> : <Button to={d.order.verification_status === 'none' ? `/orders/${id}` : `/verification/${id}`}>Open {d.order.verification_status === 'none' ? 'order' : 'verification'}</Button>}>{d.blocked} {sel && sel.verification_status !== 'none' && <VerificationBadge status={sel.verification_status} />}</Notice>
              ) : <UploadForm key={id} order={d.order} previous={d.attempts[0]} />}
            </Load>}
          </div>
        )}
      </Load>
    </>
  );
}
