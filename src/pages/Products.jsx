import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Camera, MagnifyingGlass, Package, PencilSimple, Plus, Tag, Trash } from '@phosphor-icons/react';
import { useAuth, useCan } from '../lib/auth.jsx';
import { api, del, patch, post, refresh, useApi, useMeta } from '../lib/api.js';
import { inr, num, plural } from '../lib/format.js';
import { Badge, Button, Card, Empty, FormError, HeadBadge, IconButton, Input, Load, Modal, PageHead, Select, Toggle, cx, useForm, useUi } from '../components/ui.jsx';
import { SPEC_HINTS, SpecRows } from '../components/Spec.jsx';
import { ProductPhoto } from '../components/bits.jsx';

const BLANK = { name: '', brand: '', model: '', category: '', colour: '', dimensions: '', specs: [{ label: '', value: '' }], unit_price: '', parts: [], active: true };

function Editor({ product, onClose }) {
  const meta = useMeta();
  const stock = useApi('/inventory').data || [];
  const { toast } = useUi();
  const f = useForm(product ? { ...BLANK, ...product } : BLANK);
  const { v, set, setV, bind } = f;
  const [file, setFile] = useState(null);
  const input = useRef(null);
  const preview = file ? file.url : product?.photo?.thumb;
  const part = (i, c) => set('parts', v.parts.map((r, n) => (n === i ? { ...r, ...c } : r)));
  const save = () => f.submit(async (d) => {
    const body = { ...d, unit_price: Number(d.unit_price || 0), parts: d.parts.filter((x) => x.id).map((x) => ({ id: x.id, per: Number(x.per) })) };
    const p = product ? await patch(`/products/${product.id}`, body) : await post('/products', body);
    if (file) { const form = new FormData(); form.append('photos', file.raw); await api(`/products/${p.id}/photo`, { method: 'POST', form }); }
    refresh();
    toast(product ? `${p.name} updated` : `${p.name} added to the catalogue`);
    onClose();
  });
  return (
    <Modal open drawer onClose={onClose} title={product ? 'Edit product' : 'Add product'} note="Customers pick from the catalogue when they place an order." footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" busy={f.busy} onClick={save}>{product ? 'Save changes' : 'Add product'}</Button></>}>
      <div className="space-y-5">
        <div className="flex items-center gap-4">
          {preview ? <img src={preview} alt="" className="h-24 w-32 rounded-lg border border-line bg-white object-cover" /> : <span className="grid h-24 w-32 place-items-center rounded-lg border border-line bg-well text-soft"><Package size={26} weight="light" /></span>}
          <div><input ref={input} type="file" accept="image/*" hidden aria-label="Product photo" onChange={(e) => { const raw = e.target.files[0]; if (raw) setFile({ raw, url: URL.createObjectURL(raw) }); e.target.value = ''; }} /><Button size="sm" icon={Camera} onClick={() => input.current.click()}>{preview ? 'Replace photo' : 'Add photo'}</Button><p className="mt-1.5 text-[13px] text-muted">JPG, PNG or WebP, up to 15 MB</p></div>
        </div>
        <Input label="Product name" required {...bind('name')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Brand" required {...bind('brand')} />
          <Input label="Model number" required {...bind('model')} />
          <Select label="Category" required placeholder="Choose a category" options={meta?.categories || []} {...bind('category')} onChange={(e) => setV((s) => ({ ...s, category: e.target.value, specs: s.specs.some((r) => r.value) ? s.specs : SPEC_HINTS[e.target.value].map((label) => ({ label, value: '' })) }))} />
          <Input label="Unit price (₹)" type="number" min="0" step="0.01" hint="Leave empty to quote after each order" {...bind('unit_price')} />
          <Input label="Colour" optional {...bind('colour')} />
          <Input label="Dimensions" optional {...bind('dimensions')} />
        </div>
        <SpecRows rows={v.specs} onChange={(x) => set('specs', x)} />
        <fieldset>
          <legend className="mb-1 text-[13px] font-medium">Components for one unit</legend>
          <p className="mb-2 text-[13px] text-muted">Reserved from stock automatically when someone orders this product.</p>
          <ul className="space-y-2">
            {v.parts.map((c, i) => (
              <li key={i} className="grid grid-cols-[1fr_5rem_auto] gap-2">
                <Select aria-label={`Component ${i + 1}`} value={c.id} placeholder="Choose a component" options={stock.map((x) => ({ value: x.id, label: `${x.name} (${x.model})`, disabled: v.parts.some((y, n) => n !== i && y.id === x.id) }))} onChange={(e) => part(i, { id: e.target.value })} />
                <input aria-label={`Quantity of component ${i + 1}`} type="number" min="1" className="field h-9.5" value={c.per} onChange={(e) => part(i, { per: e.target.value })} />
                <IconButton icon={Trash} label={`Remove component ${i + 1}`} onClick={() => set('parts', v.parts.filter((_, n) => n !== i))} />
              </li>
            ))}
          </ul>
          <Button size="sm" icon={Plus} className={cx(v.parts.length > 0 && 'mt-2')} onClick={() => set('parts', [...v.parts, { id: '', per: 1 }])}>Add component</Button>
        </fieldset>
        <Toggle label="Offer to customers" hint="Hidden products stay on existing orders." checked={v.active} onChange={(x) => set('active', x)} />
        <FormError>{f.general}</FormError>
      </div>
    </Modal>
  );
}

export default function Products() {
  const admin = useAuth().user.role === 'admin';
  const can = useCan();
  const { confirm, attempt } = useUi();
  const q = useApi('/products');
  const [p, setP] = useSearchParams();
  const category = p.get('category') || '';
  const [text, setText] = useState('');
  const [edit, setEdit] = useState(null);
  const remove = async (x) => {
    if (await confirm({ title: `Remove ${x.name}?`, body: 'Customers can no longer order it. Existing orders keep their own specification.', action: 'Remove product', danger: true })) attempt(() => del(`/products/${x.id}`), `${x.name} removed`).then((r) => r && refresh());
  };
  return (
    <>
      <PageHead sticker="products" badge={q.data && <HeadBadge icon={Tag}>{plural(new Set(q.data.map((x) => x.category)).size, 'category', 'categories')}</HeadBadge>} title="Product catalogue" note={admin ? 'What customers can order in their portal, with the components each unit needs.' : 'The products customers can order. Start an order from any of them.'}>{admin && <Button kind="primary" icon={Plus} onClick={() => setEdit({})}>Add product</Button>}</PageHead>
      <Load q={q}>
        {(all) => {
          const cats = [...new Set(all.map((x) => x.category))];
          const t = text.trim().toLowerCase();
          const rows = all.filter((x) => (!category || x.category === category) && (!t || `${x.name} ${x.brand} ${x.model}`.toLowerCase().includes(t)));
          return (
            <Card pad={false}>
              <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
                <div className="relative min-w-56 flex-1 sm:max-w-sm"><MagnifyingGlass size={17} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" /><input type="search" aria-label="Search products" placeholder="Product, brand or model" className="field h-9.5 pl-9" value={text} onChange={(e) => setText(e.target.value)} /></div>
                <Select wrap="w-52" aria-label="Category" value={category} onChange={(e) => setP(e.target.value ? { category: e.target.value } : {}, { replace: true })} placeholder="All categories" options={cats} />
                <span className="ml-auto text-muted">{plural(rows.length, 'product')}</span>
              </div>
              {!rows.length ? <Empty icon={Package} title={all.length ? 'No products match' : 'The catalogue is empty'}>{all.length ? 'Try a different search or category.' : 'Add the first product so customers can order it.'}</Empty> : (
                <ul className="divide-y divide-line">
                  {rows.map((x) => (
                    <li key={x.id} className={cx('grid grid-cols-[5.5rem_1fr] items-start gap-x-4 gap-y-3 p-4 sm:px-5 lg:grid-cols-[7rem_minmax(0,1.2fr)_minmax(0,1.6fr)_auto]', !x.active && 'opacity-65')}>
                      <ProductPhoto product={x} className="aspect-[4/3] w-full rounded-lg" />
                      <div className="min-w-0"><h2 className="text-[15px]">{x.name}</h2><p className="text-[13px] text-muted">{x.brand}, {x.model}</p><p className="text-[13px] text-muted">{x.category}</p>{admin && <p className="mt-1.5 font-medium">{x.unit_price > 0 ? inr(x.unit_price) : 'Quoted per order'}</p>}{!x.active && <Badge className="mt-1.5">Hidden from customers</Badge>}</div>
                      <div className="min-w-0 text-[13px] max-lg:col-span-2">
                        <p>{x.specs.slice(0, 4).map((s) => `${s.label}: ${s.value}`).join('. ')}</p>
                        <p className="mt-1.5 text-muted">{x.parts.length ? `Each unit uses ${x.parts.map((c) => `${c.per > 1 ? `${num(c.per)} × ` : ''}${c.name || c.id}`).join(', ')}` : 'No components linked, so nothing is reserved when it is ordered.'}</p>
                      </div>
                      <div className="flex items-center gap-1 max-lg:col-span-2">
                        {can('create') && x.active && <Button size="sm" to={`/orders/new?product=${x.id}`}>Start order</Button>}
                        {admin && <><IconButton icon={PencilSimple} label={`Edit ${x.name}`} onClick={() => setEdit(x)} /><IconButton icon={Trash} label={`Remove ${x.name}`} onClick={() => remove(x)} /></>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          );
        }}
      </Load>
      {edit && <Editor key={edit.id || 'new'} product={edit.id ? edit : null} onClose={() => setEdit(null)} />}
    </>
  );
}
