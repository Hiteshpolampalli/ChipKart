import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AddressBook, ArrowRight, CheckCircle, ClipboardText, Lightbulb, MagnifyingGlass, NotePencil, Package, Tag, Truck } from '@phosphor-icons/react';
import { useAuth } from '../lib/auth.jsx';
import { post, refresh, useApi, useMeta } from '../lib/api.js';
import { day, inr, isoDay, num, plusDays, plural } from '../lib/format.js';
import { Button, Card, CardHead, Empty, FormError, HeadBadge, Input, Load, PageHead, Select, Textarea, cx, useForm } from '../components/ui.jsx';
import { Sticker, replay } from '../components/Stickers.jsx';
import { SPEC_HINTS, SpecRows } from '../components/Spec.jsx';
import { ProductPhoto } from '../components/bits.jsx';

const NEXT = ['We review your order and send you its specification.', 'You check every value and confirm it, or tell us what to change.', 'We build it and show you photographs of the finished product.', 'It ships only after you approve it.'];

function Picker({ products }) {
  const [text, setText] = useState('');
  const [cat, setCat] = useState('');
  const t = text.trim().toLowerCase();
  const rows = products.filter((p) => (!cat || p.category === cat) && (!t || `${p.name} ${p.brand} ${p.model} ${p.specs.map((s) => s.value).join(' ')}`.toLowerCase().includes(t)));
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative min-w-60 flex-1 sm:max-w-sm"><MagnifyingGlass size={17} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" /><input type="search" aria-label="Search products" placeholder="Product, brand, model or specification" className="field h-10 pl-9" value={text} onChange={(e) => setText(e.target.value)} /></div>
        <Select wrap="w-56" aria-label="Category" className="!h-10" value={cat} onChange={(e) => setCat(e.target.value)} placeholder="All categories" options={[...new Set(products.map((p) => p.category))]} />
        <Button icon={NotePencil} className="sm:ml-auto" to="/new-order?product=custom">Describe something else</Button>
      </div>
      {!rows.length ? <Card><Empty icon={Package} title={products.length ? 'No products match' : 'The catalogue is empty'} action={<Button kind="primary" to="/new-order?product=custom">Describe what you need</Button>}>You can order anything we build, also when it is not listed.</Empty></Card> : (
        <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-4">
          {rows.map((p) => (
            <li key={p.id}><Link to={`/new-order?product=${p.id}`} className="group flex h-full overflow-hidden rounded-xl sm:flex-col border border-line bg-card shadow-card transition-colors hover:border-soft">
              <ProductPhoto product={p} className="w-28 shrink-0 border-r border-line sm:aspect-[3/2] sm:w-full sm:border-r-0 sm:border-b" />
              <span className="flex min-w-0 flex-1 flex-col p-3.5 sm:p-4">
                <span className="font-semibold">{p.name}</span>
                <span className="text-[13px] text-muted">{p.brand}, {p.model}</span>
                <span className="mt-1.5 mb-2.5 line-clamp-2 text-[13px] sm:mt-2 sm:mb-4">{p.specs.slice(0, 3).map((s) => `${s.label}: ${s.value}`).join('. ')}</span>
                <span className="mt-auto flex items-center justify-between gap-3"><span>{p.unit_price > 0 ? <><span className="font-semibold">{inr(p.unit_price)}</span> <span className="text-[13px] text-muted">each</span></> : <span className="text-muted">Price on request</span>}</span><span className="flex items-center gap-1 font-medium">Order <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" /></span></span>
              </span>
            </Link></li>
          ))}
        </ul>
      )}
    </>
  );
}

const norm = (v) => String(v || '').trim();
/** Same comparison as the server: any changed value means the price has to be confirmed. */
function changedLabels(p, v) {
  const list = (o) => new Map([['Colour', o.colour], ['Dimensions', o.dimensions], ...o.specs.map((r) => [norm(r.label), r.value])].filter(([k, x]) => k && norm(x)).map(([k, x]) => [k, norm(x)]));
  const a = list(p), b = list(v);
  return [...new Set([...a.keys(), ...b.keys()])].filter((k) => (a.get(k) || '') !== (b.get(k) || ''));
}

function Details({ product, onPlaced }) {
  const { user } = useAuth();
  const meta = useMeta();
  const f = useForm({
    quantity: '', due_date: plusDays(isoDay(), 21), requirements: '', contact_name: user.name, contact_email: user.email, contact_phone: user.phone || '',
    ...(product ? { product_id: product.id, colour: product.colour, dimensions: product.dimensions, specs: product.specs } : { product_name: '', brand: '', model: '', category: '', colour: '', dimensions: '', specs: [{ label: '', value: '' }] }),
  });
  const { v, set, setV, bind } = f;
  const [custom, setCustom] = useState(false);
  const changed = product ? changedLabels(product, v) : [];
  const qty = Number(v.quantity) || 0;
  const priced = product?.unit_price > 0 && !changed.length;
  const save = (e) => { e.preventDefault(); f.submit(async (d) => { const o = await post('/orders', { ...d, quantity: Number(d.quantity) || '' }); refresh(); onPlaced(o); scrollTo({ top: 0 }); }); };
  return (
    <form onSubmit={save} className="grid grid-cols-12 items-start gap-5">
      <div className="col-span-12 space-y-5 lg:col-span-8">
        {!product && (
          <Card><CardHead icon={Lightbulb} title="What do you need?" note="Fill in what you know. We complete the rest and send it back to you for confirmation." />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Product" required placeholder="Temperature controller with relay output" wrap="sm:col-span-2" {...bind('product_name')} />
              <Select label="Category" required placeholder="Choose a category" options={meta?.categories || []} {...bind('category')} onChange={(e) => setV((s) => ({ ...s, category: e.target.value, specs: s.specs.some((r) => r.value) || !e.target.value ? s.specs : SPEC_HINTS[e.target.value].map((label) => ({ label, value: '' })) }))} />
              <Input label="Preferred brand" optional {...bind('brand')} />
              <Input label="Model number" optional {...bind('model')} />
              <Input label="Colour" optional {...bind('colour')} />
              <Input label="Dimensions" optional {...bind('dimensions')} />
            </div>
            <div className="mt-6"><SpecRows rows={v.specs} onChange={(x) => set('specs', x)} /></div>
          </Card>
        )}
        <Card><CardHead icon={Truck} title="Quantity and delivery" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Quantity" type="number" min="1" step="1" required autoFocus={!!product} {...bind('quantity')} />
            <Input label="Needed by" type="date" required min={plusDays(isoDay(), 1)} {...bind('due_date')} />
          </div>
          <Textarea wrap="mt-4" label="Requirements" optional placeholder="Labelling, packing, firmware version, anything that must not be missed" {...bind('requirements')} />
        </Card>
        {product && (
          <Card><CardHead icon={ClipboardText} title="Specification" note={custom ? 'Type over any value you need different.' : 'The standard version of this product.'} action={!custom && <Button size="sm" onClick={() => setCustom(true)}>Change a value</Button>} />
            {!custom ? (
              <dl className="grid gap-x-8 sm:grid-cols-2">{[['Colour', v.colour], ['Dimensions', v.dimensions], ...v.specs.map((s) => [s.label, s.value])].filter((r) => r[1]).map(([k, x]) => <div key={k} className="border-t border-line py-2.5"><dt className="text-[13px] text-muted">{k}</dt><dd>{x}</dd></div>)}</dl>
            ) : (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2"><Input label="Colour" optional {...bind('colour')} /><Input label="Dimensions" optional {...bind('dimensions')} /></div>
                <SpecRows rows={v.specs} onChange={(x) => set('specs', x)} />
                {changed.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-warn-bg px-3.5 py-2.5"><p>Changed: <span className="font-medium">{changed.join(', ')}</span></p><Button size="sm" onClick={() => setV((s) => ({ ...s, colour: product.colour, dimensions: product.dimensions, specs: product.specs }))}>Use standard values</Button></div>}
              </div>
            )}
          </Card>
        )}
        <Card><CardHead icon={AddressBook} title="Contact for this order" />
          <div className="grid gap-4 sm:grid-cols-3"><Input label="Name" required {...bind('contact_name')} /><Input label="Email" type="email" required {...bind('contact_email')} /><Input label="Phone" type="tel" optional {...bind('contact_phone')} /></div>
        </Card>
      </div>
      <aside className="col-span-12 lg:sticky lg:top-20 lg:col-span-4">
        <Card pad={false} className="overflow-hidden">
          {product && <ProductPhoto large product={product} className="aspect-[3/2] w-full border-b border-line" />}
          <div className="p-5">
            <h2 className="text-base">{product ? product.name : v.product_name || 'Your order'}</h2>
            {product && <p className="text-[13px] text-muted">{product.brand}, {product.model}</p>}
            <dl className="mt-4 space-y-2">
              <div className="flex justify-between gap-4"><dt className="text-muted">Quantity</dt><dd>{qty ? num(qty) : 'Not set'}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted">Needed by</dt><dd>{v.due_date ? day(v.due_date) : 'Not set'}</dd></div>
              {priced && <div className="flex justify-between gap-4"><dt className="text-muted">Unit price</dt><dd>{inr(product.unit_price)}</dd></div>}
              <div className="flex items-baseline justify-between gap-4 border-t border-line pt-3"><dt className="font-medium">Total before tax</dt><dd className="wide text-lg font-semibold">{!priced ? 'To be confirmed' : qty ? inr(product.unit_price * qty) : <span className="text-sm font-normal text-muted">Enter a quantity</span>}</dd></div>
            </dl>
            {!priced && <p className="mt-2 text-[13px] text-muted">{changed.length ? 'You changed the standard version, so we confirm the price with the specification.' : 'We confirm the price with the specification.'}</p>}
            <div className="mt-5 space-y-3"><FormError>{f.error?.message}</FormError><Button type="submit" kind="primary" size="lg" busy={f.busy} className="w-full">Place order</Button><p className="text-[13px] text-muted">Nothing is built until you confirm the specification.</p></div>
          </div>
        </Card>
      </aside>
    </form>
  );
}

function Placed({ o }) {
  return (
    <Card className="sticker-host overflow-hidden p-6 sm:p-8" onPointerEnter={replay}>
      <div className="grid gap-8 lg:grid-cols-2">
        <div>
          <Sticker name="orders" className="size-20" />
          <h2 className="mt-3 flex items-center gap-2 text-xl"><CheckCircle size={24} weight="fill" className="text-ok" aria-hidden />Order placed</h2>
          <p className="mt-1 text-muted">{plural(o.quantity, 'unit')} of {o.product_name}, needed by {day(o.due_date)}</p>
          <p className="mt-6 text-[13px] text-muted">Your order ID</p>
          <p className="wide text-2xl font-semibold tracking-[-0.01em]">{o.id}</p>
          <div className="mt-6 flex flex-wrap gap-2"><Button kind="primary" to={`/orders/${o.id}`}>View order</Button><Button to={`/track?order=${o.id}`}>Track it</Button><Button kind="quiet" to="/new-order">Place another order</Button></div>
        </div>
        <div><h3 className="text-[15px]">What happens next</h3><ol className="mt-3 divide-y divide-line">{NEXT.map((t, i) => <li key={t} className="flex gap-4 py-3"><span className="wide w-4 shrink-0 font-semibold text-soft">{i + 1}</span>{t}</li>)}</ol></div>
      </div>
    </Card>
  );
}

export default function PlaceOrder() {
  const q = useApi('/products');
  const [p] = useSearchParams();
  const pick = p.get('product');
  const [placed, setPlaced] = useState(null);
  useEffect(() => { setPlaced((o) => (o && o.pick !== pick ? null : o)); }, [pick]);
  const product = q.data?.find((x) => String(x.id) === pick);
  if (placed && placed.pick === pick) return <><PageHead sticker="order" title="Place order" /><Placed o={placed} /></>;
  const back = pick && { to: '/new-order', label: 'All products' };
  return (
    <>
      <PageHead sticker="order" badge={!pick && q.data && <HeadBadge icon={Tag}>{plural(q.data.length, 'product')}</HeadBadge>} back={back || undefined} title={pick === 'custom' ? 'Describe your product' : pick && product ? `Order ${product.name}` : 'Place an order'} note={pick ? undefined : 'Choose a product to start from. You can change its values on the next page.'} />
      <Load q={q}>
        {(rows) => (pick === 'custom' || product ? <Details key={pick} product={product} onPlaced={(o) => setPlaced({ ...o, pick })} />
          : pick ? <Card className={cx('p-0')}><Empty icon={Package} title="This product is no longer offered" action={<Button kind="primary" to="/new-order">Show all products</Button>} /></Card>
            : <Picker products={rows} />)}
      </Load>
    </>
  );
}
