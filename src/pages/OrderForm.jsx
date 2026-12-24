import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CalendarDots, ClipboardText, Cpu, PencilSimpleLine, Plus, Trash, UserCircle } from '@phosphor-icons/react';
import { useAuth } from '../lib/auth.jsx';
import { SPEC_HINTS, SpecRows } from '../components/Spec.jsx';
import { patch, post, refresh, useApi, useMeta } from '../lib/api.js';
import { inrRound, isoDay, num, plusDays } from '../lib/format.js';
import { Button, Card, CardHead, FormError, IconButton, Input, Load, Notice, PageHead, Select, Textarea, cx, useForm, useUi } from '../components/ui.jsx';

const partsFor = (p, n) => p.parts.map((x) => ({ id: x.id, required: x.per * (n || 1) }));
const fromProduct = (p, n) => ({ product_id: p.id, product_name: p.name, brand: p.brand, model: p.model, category: p.category, colour: p.colour, dimensions: p.dimensions, specs: p.specs, components: partsFor(p, n), ...(p.unit_price !== undefined && { unit_price: p.unit_price || '' }) });

const BY_LABEL = { Brand: 'brand', 'Model number': 'model', Colour: 'colour', Dimensions: 'dimensions', Requirements: 'requirements' };
/** Puts the values a customer asked for into the form. Lines that need judgement, like the delivery date, stay with the person editing. */
function applyWanted(s, wanted) {
  const out = { ...s, specs: s.specs.map((r) => (wanted[r.label] ? { ...r, value: wanted[r.label] } : r)) };
  for (const [label, value] of Object.entries(wanted)) if (value && BY_LABEL[label]) out[BY_LABEL[label]] = value;
  return out;
}

function Form({ initial, order, meta, parts, products }) {
  const admin = useAuth().user.role === 'admin';
  const nav = useNavigate();
  const { toast } = useUi();
  const f = useForm(initial);
  const { v, set, setV, bind } = f;
  const locked = order && ['pending', 'approved'].includes(order.verification_status);
  const partsLocked = !!order?.consumed;
  const row = (k, i, c) => set(k, v[k].map((r, n) => (n === i ? { ...r, ...c } : r)));
  const pickCustomer = (id) => { const c = meta.customers.find((x) => x.id === Number(id)); setV((s) => ({ ...s, customer_id: id, contact_name: c?.name || '', contact_email: c?.email || '', contact_phone: c?.phone || '' })); f.setError(null); };
  const pickCategory = (category) => setV((s) => ({ ...s, category, specs: s.specs.some((r) => r.value) ? s.specs : SPEC_HINTS[category].map((label) => ({ label, value: '' })) }));
  const pickProduct = (id) => { const p = products.find((x) => x.id === Number(id)); setV((s) => (p ? { ...s, ...fromProduct(p, Number(s.quantity)) } : { ...s, product_id: '' })); f.setError(null); };
  /** The parts list follows the quantity until someone changes it by hand. */
  const withQuantity = (s, q) => {
    const p = products.find((x) => x.id === s.product_id);
    const same = p && !partsLocked && JSON.stringify(s.components.map((c) => ({ id: c.id, required: Number(c.required) }))) === JSON.stringify(partsFor(p, Number(s.quantity)));
    return { ...s, quantity: q, ...(same && { components: partsFor(p, Number(q)) }) };
  };
  const setQuantity = (q) => setV((s) => withQuantity(s, q));
  const fillWanted = (wanted) => {
    const q = /\d+/.exec((wanted.Quantity || '').replace(/,/g, ''))?.[0];
    setV((s) => (q ? withQuantity(applyWanted(s, wanted), q) : applyWanted(s, wanted)));
    toast('Filled in. Check the values, then save.');
  };
  const save = (e) => {
    e.preventDefault();
    f.submit(async (d) => {
      const body = { ...d, quantity: Number(d.quantity), unit_price: Number(d.unit_price || 0), components: d.components.filter((c) => c.id).map((c) => ({ id: c.id, required: Number(c.required) })) };
      const o = order ? await patch(`/orders/${order.id}`, body) : await post('/orders', body);
      refresh();
      toast(order ? `${o.id} updated` : `${o.id} created`);
      nav(`/orders/${o.id}`);
    });
  };
  const qty = Number(v.quantity) || 0;
  return (
    <form onSubmit={save} className="space-y-5">
      {order?.spec_status === 'changes' && order.spec && (
        <Notice tone="bad" icon={PencilSimpleLine} title={`${order.spec.decided_name} asked for these corrections`} action={Object.values(order.spec.wanted).some(Boolean) && <Button size="sm" onClick={() => fillWanted(order.spec.wanted)}>Fill in these values</Button>}>
          <ul>{order.spec.rows.filter(([l]) => order.spec.marks[l] === 'differ').map(([l, x]) => <li key={l}>{l}: {x} should be <span className="font-semibold">{order.spec.wanted[l] || 'changed, see the comment'}</span></li>)}</ul>
          {order.spec.comment && <p className="mt-1">“{order.spec.comment}”</p>}
        </Notice>
      )}
      {!locked && order && ['pending', 'confirmed'].includes(order.spec_status) && <Notice title={order.spec_status === 'confirmed' ? 'The customer confirmed this specification' : 'The customer is checking this specification'}>If you change an ordered value, they have to confirm it again before the order moves on.</Notice>}
      {locked && <Notice tone="warn" title="Specification is locked">{order.verification_status === 'pending' ? 'The customer is comparing the product against it right now.' : 'The customer approved the product against it. Move the order back to production to change it.'} You can still change the delivery date, priority and assignment.</Notice>}
      <Card>
        <CardHead icon={UserCircle} title="Customer" />
        <div className="grid gap-4 md:grid-cols-2">
          <Select label="Customer" required placeholder="Choose a customer" options={meta.customers.map((c) => ({ value: c.id, label: c.company ? `${c.name} (${c.company})` : c.name }))} {...bind('customer_id')} onChange={(e) => pickCustomer(e.target.value)} disabled={!!order} hint={order ? 'The customer of an existing order cannot change.' : admin ? 'Not listed? Add them on the Customers page first.' : 'Not listed? They can register in the Customer Portal.'} />
          <Input label="Contact name" required {...bind('contact_name')} />
          <Input label="Contact email" type="email" required {...bind('contact_email')} />
          <Input label="Contact phone" type="tel" optional {...bind('contact_phone')} />
        </div>
      </Card>
      <Card>
        <CardHead icon={ClipboardText} title="Product and specification" note="The customer confirms these values before production, and compares the finished product against them." />
        {!order && products.length > 0 && <Select wrap="mb-5 max-w-lg" label="Start from the catalogue" optional value={v.product_id || ''} placeholder="Enter everything by hand" options={products.map((p) => ({ value: p.id, label: `${p.name} (${p.brand} ${p.model})` }))} onChange={(e) => pickProduct(e.target.value)} hint="Fills in the specification, components and price. You can still change every value." />}
        <fieldset disabled={locked} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Input label="Product name" required {...bind('product_name')} />
          <Input label="Brand" required {...bind('brand')} />
          <Input label="Model number" required {...bind('model')} />
          <Select label="Product category" required placeholder="Choose a category" options={meta.categories} {...bind('category')} onChange={(e) => pickCategory(e.target.value)} />
          <Input label="Colour" optional {...bind('colour')} />
          <Input label="Dimensions" optional placeholder="85 × 56 × 17 mm" {...bind('dimensions')} />
        </fieldset>
        <div className="mt-6"><SpecRows rows={v.specs} onChange={(x) => set('specs', x)} disabled={locked} /></div>
        <fieldset disabled={locked}><Textarea wrap="mt-6" label="Customer-specific requirements" optional placeholder="Labelling, packing, firmware version, anything that must not be missed" {...bind('requirements')} /></fieldset>
      </Card>
      <Card>
        <CardHead icon={Cpu} title="Required components" note={partsLocked ? 'Components were already issued to production, so this list is closed.' : 'Stock is reserved when you save. The order is flagged if anything is missing.'} />
        <ul className="space-y-2">
          {v.components.map((c, i) => {
            const part = parts.find((x) => x.id === c.id);
            const free = part ? part.on_hand - part.reserved + (order ? order.components.find((x) => x.id === c.id)?.reserved || 0 : 0) : 0;
            const need = Number(c.required) || 0;
            const short = part && !partsLocked && need > free;
            return (
              <li key={i} className="grid grid-cols-[1fr_auto] items-start gap-2 sm:grid-cols-[1fr_8rem_11rem_auto]">
                <Select aria-label={`Component ${i + 1}`} value={c.id} disabled={partsLocked} placeholder="Choose a component" options={parts.map((x) => ({ value: x.id, label: `${x.name} (${x.model})`, disabled: v.components.some((y, n) => n !== i && y.id === x.id) }))} onChange={(e) => row('components', i, { id: e.target.value, required: c.required || qty || 1 })} />
                <input aria-label={`Quantity of component ${i + 1}`} type="number" min="1" disabled={partsLocked} className="field h-9.5 max-sm:order-3" placeholder="Quantity" value={c.required} onChange={(e) => row('components', i, { required: e.target.value })} />
                <span className={cx('self-center text-[13px] max-sm:order-4', short ? 'text-bad' : 'text-muted')}>{partsLocked || !part ? '' : short ? `Only ${num(Math.max(free, 0))} free` : `${num(free)} free`}</span>
                <IconButton icon={Trash} label={`Remove component ${i + 1}`} disabled={partsLocked} className="max-sm:order-2" onClick={() => set('components', v.components.filter((_, n) => n !== i))} />
              </li>
            );
          })}
        </ul>
        {!partsLocked && <Button size="sm" icon={Plus} className={cx(v.components.length && 'mt-2')} onClick={() => set('components', [...v.components, { id: '', required: qty || '' }])}>Add component</Button>}
      </Card>
      <Card>
        <CardHead icon={CalendarDots} title="Schedule and assignment" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Input label="Quantity" type="number" min="1" required disabled={locked} hint={partsLocked && !locked && qty !== order.quantity ? `Components were issued for ${num(order.quantity)}. Take or return the difference in Inventory.` : undefined} {...bind('quantity')} onChange={(e) => setQuantity(e.target.value)} />
          {admin && <Input label="Unit price (₹)" type="number" min="0" step="0.01" {...bind('unit_price')} hint={qty && v.unit_price ? `Order value ${inrRound(qty * v.unit_price)} before tax` : undefined} />}
          <Select label="Priority" options={meta.priorities} {...bind('priority')} />
          <Input label="Order date" type="date" required {...bind('order_date')} disabled={!!order} />
          <Input label="Expected delivery" type="date" required min={v.order_date} {...bind('due_date')} />
          <Select label="Assigned employee" placeholder="Assign later" options={meta.employees.map((e) => ({ value: e.id, label: `${e.name}${e.title ? `, ${e.title}` : ''}` }))} {...bind('employee_id')} />
        </div>
      </Card>
      <FormError>{f.error?.message}</FormError>
      <div className="flex gap-2"><Button type="submit" kind="primary" size="lg" busy={f.busy}>{order ? 'Save changes' : 'Create order'}</Button><Button size="lg" onClick={() => nav(-1)}>Cancel</Button></div>
    </form>
  );
}

export default function OrderForm() {
  const { id } = useParams();
  const meta = useMeta();
  const parts = useApi('/inventory');
  const order = useApi(id ? `/orders/${id}` : null);
  const [opened] = useState(() => isoDay());
  const products = useApi('/products');
  const [p] = useSearchParams();
  const picked = products.data?.find((x) => String(x.id) === p.get('product'));
  const o = order.data;
  const ready = meta && parts.data && products.data && (!id || order.data);
  return (
    <>
      <PageHead sticker="order" back={id ? { to: `/orders/${id}`, label: id } : { to: '/orders', label: 'Orders' }} title={id ? 'Edit order' : 'New order'} note={id ? undefined : 'The order ID is generated when you save.'} />
      {!ready ? <Load q={id && order.isError ? order : parts}>{() => <div className="h-40" />}</Load> : (
        <Form key={id || 'new'} meta={meta} parts={parts.data} order={o} products={products.data} initial={o ? { ...o, employee_id: o.employee_id || '', components: o.components.map((c) => ({ id: c.id, required: c.required })) } : { customer_id: '', contact_name: '', contact_email: '', contact_phone: '', product_name: '', brand: '', model: '', category: '', colour: '', dimensions: '', specs: [{ label: '', value: '' }], requirements: '', components: [], quantity: '', unit_price: '', priority: 'Medium', order_date: opened, due_date: plusDays(opened, 21), employee_id: '', ...(picked && fromProduct(picked, 0)) }} />
      )}
    </>
  );
}
