import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Copy, Key, MagnifyingGlass, PencilSimple, Plus, ShoppingBag, Trash, UsersThree, Warning } from '@phosphor-icons/react';
import { del, patch, post, refresh, useApi, useMeta } from '../lib/api.js';
import { ago, day, initials, inrRound, num, plural } from '../lib/format.js';
import { Avatar, Badge, Button, Card, Empty, Facts, FormError, HeadBadge, Input, Load, Modal, PageHead, StageMeter, Table, Textarea, Toggle, VerificationBadge, cx, useForm, useUi } from '../components/ui.jsx';

function PasswordShown({ who, password, onClose }) {
  const { toast } = useUi();
  return (
    <Modal open onClose={onClose} title="Temporary password" note={`For ${who}`} size="max-w-md" footer={<Button kind="primary" onClick={onClose}>Done</Button>}>
      <p>Pass this on in person or by phone. It is shown only once, and they can change it after signing in.</p>
      <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-beige px-4 py-3"><code className="font-sans text-lg font-semibold tracking-wide select-all">{password}</code><Button size="sm" icon={Copy} onClick={() => navigator.clipboard?.writeText(password).then(() => toast('Copied'), () => toast('Select the password and copy it', 'bad'))}>Copy</Button></div>
    </Modal>
  );
}
export function UserForm({ role, person, onClose }) {
  const meta = useMeta();
  const { toast } = useUi();
  const [created, setCreated] = useState(null);
  const f = useForm(person || { name: '', email: '', phone: '', company: '', address: '', gstin: '', title: '', department: '', permissions: { create: true, production: true, upload: true, stock: false, allOrders: false } });
  const save = () => f.submit(async (v) => {
    if (person) { await patch(`/users/${person.id}`, v); refresh(); toast(`${v.name} updated`); return onClose(); }
    const r = await post('/users', { ...v, role }); refresh(); setCreated(r);
  });
  if (created) return <PasswordShown who={`${created.user.name}, ${created.user.email}`} password={created.password} onClose={onClose} />;
  return (
    <Modal open onClose={onClose} title={person ? `Edit ${person.name}` : `Add ${role === 'admin' ? 'an admin' : role === 'employee' ? 'an employee' : 'a customer'}`} note={!person && 'A temporary password is created for them.'} size="max-w-2xl" footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" busy={f.busy} onClick={save}>{person ? 'Save changes' : 'Create account'}</Button></>}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Input label="Full name" required {...f.bind('name')} />
        <Input label="Email address" type="email" required {...f.bind('email')} />
        <Input label="Phone" type="tel" optional {...f.bind('phone')} />
        {role === 'customer' ? <><Input label="Company" optional {...f.bind('company')} /><Input label="GSTIN" optional placeholder="29ABCDE1234F1Z5" {...f.bind('gstin')} /><Textarea wrap="sm:col-span-2" label="Address" optional rows={2} {...f.bind('address')} /></> : <><Input label="Job title" optional {...f.bind('title')} /><Input label="Department" optional {...f.bind('department')} /></>}
        {role === 'employee' && <fieldset className="sm:col-span-2"><legend className="mb-1 text-[13px] font-medium">Permissions</legend><div className="divide-y divide-line rounded-xl border border-line px-4">{Object.entries(meta?.permissions || {}).map(([k, l]) => <Toggle key={k} label={l} checked={!!f.v.permissions[k]} onChange={(x) => f.set('permissions', { ...f.v.permissions, [k]: x })} />)}</div></fieldset>}
        <div className="sm:col-span-2"><FormError>{f.general}</FormError></div><button type="submit" hidden />
      </form>
    </Modal>
  );
}
export function useUserActions() {
  const { confirm, attempt } = useUi();
  const [pw, setPw] = useState(null);
  return {
    dialog: pw && <PasswordShown who={pw.who} password={pw.password} onClose={() => setPw(null)} />,
    reset: async (u) => { if (await confirm({ title: `Reset the password of ${u.name}?`, body: 'They are signed out everywhere and need the new temporary password.', action: 'Reset password' })) { const r = await attempt(() => post(`/users/${u.id}/password`)); if (r) setPw({ who: `${u.name}, ${u.email}`, password: r.password }); } },
    toggle: async (u) => { if (!u.active || await confirm({ title: `Deactivate ${u.name}?`, body: 'They can no longer sign in. Their orders and history stay as they are.', action: 'Deactivate', danger: true })) { await attempt(() => post(`/users/${u.id}/active`, { active: !u.active }), `${u.name} ${u.active ? 'deactivated' : 'reactivated'}`); refresh(); } },
    remove: async (u) => { if (await confirm({ title: `Delete ${u.name}?`, body: 'The account is removed for good. This only works for people with no orders or records.', action: 'Delete account', danger: true })) { const ok = await attempt(() => del(`/users/${u.id}`), `${u.name} deleted`); refresh(); return !!ok; } },
  };
}
function Person({ u, onClose, onEdit, actions }) {
  const customer = u.role === 'customer';
  const q = useApi(`/orders?${customer ? 'customer' : 'employee'}=${u.id}&size=8`);
  return (
    <Modal open drawer onClose={onClose} title={u.name} note={customer ? u.company : [u.title, u.department].filter(Boolean).join(', ')} footer={<><Button kind="quiet" icon={Trash} className="mr-auto" onClick={async () => { if (await actions.remove(u)) onClose(); }}>Delete</Button><Button onClick={() => actions.toggle(u)}>{u.active ? 'Deactivate' : 'Reactivate'}</Button><Button icon={Key} onClick={() => actions.reset(u)}>Reset password</Button><Button kind="primary" icon={PencilSimple} onClick={onEdit}>Edit</Button></>}>
      <div className="space-y-7">
        <Facts rows={[!u.active && ['Account', <Badge tone="bad">Deactivated</Badge>], ['Email', <a className="underline decoration-line-strong underline-offset-2" href={`mailto:${u.email}`}>{u.email}</a>], ['Phone', u.phone], ['Address', u.address], ['GSTIN', u.gstin], customer && ['Total invoiced', inrRound(u.invoiced)], customer && ['Outstanding', inrRound(u.outstanding)], customer && u.rating && ['Average rating', `${u.rating} out of 5`], !customer && ['Open tasks', num(u.open_tasks)], ['Customer since', customer && day(u.created_at)], ['Last sign-in', u.last_login ? ago(u.last_login) : 'Never']]} />
        <section><div className="mb-2 flex items-baseline justify-between"><h3>Orders</h3><Link to={`/orders?${customer ? 'customer' : 'employee'}=${u.id}`} className="text-[13px] underline decoration-line-strong underline-offset-4">All {num(u.orders)}</Link></div>
          <Load q={q} rows={2}>{({ rows }) => !rows.length ? <p className="text-muted">No orders yet.</p> : <ul className="divide-y divide-line">{rows.map((o) => <li key={o.id}><Link to={`/orders/${o.id}`} className="flex items-center justify-between gap-4 rounded py-3 hover:bg-well"><span className="min-w-0"><span className="block truncate font-medium">{o.product_name}</span><span className="block text-[13px] text-muted">{o.id}</span></span><span className="shrink-0">{o.verification_status !== 'none' && o.stage === 6 ? <VerificationBadge status={o.verification_status} /> : <StageMeter stage={o.stage} verification={o.verification_status} />}</span></Link></li>)}</ul>}</Load>
        </section>
      </div>
    </Modal>
  );
}
function People({ role }) {
  const customer = role === 'customer';
  const q = useApi(`/users?role=${role}`);
  const [p, setP] = useSearchParams();
  const [text, setText] = useState('');
  const [form, setForm] = useState(null);
  const actions = useUserActions();
  const open = q.data?.find((u) => String(u.id) === p.get('open'));
  const t = text.toLowerCase().trim();
  const rows = (q.data || []).filter((u) => !t || [u.name, u.company, u.email, u.title, u.department, u.phone].some((x) => x?.toLowerCase().includes(t)));
  const late = q.data?.reduce((n, u) => n + (u.late_orders || 0), 0);
  const show = (u) => setP({ open: u.id }, { replace: true });
  return (
    <>
      <PageHead sticker={`${role}s`} badge={q.data && (customer ? <HeadBadge icon={ShoppingBag}>{q.data.filter((u) => u.open_orders > 0).length} ordering now</HeadBadge> : late ? <HeadBadge tone="bad" icon={Warning}>{plural(late, 'late order')}</HeadBadge> : <HeadBadge tone="ok" icon={Check}>Everyone on time</HeadBadge>)} title={customer ? 'Customers' : 'Employees'}><Button kind="primary" icon={Plus} onClick={() => setForm({})}>Add {customer ? 'customer' : 'employee'}</Button></PageHead>
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4"><div className="relative min-w-56 flex-1 sm:max-w-sm"><MagnifyingGlass size={17} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" /><input type="search" aria-label="Search people" value={text} onChange={(e) => setText(e.target.value)} placeholder={customer ? 'Name, company, email or phone' : 'Name, job title, department or email'} className="field h-9.5 pl-9" /></div><span className="ml-auto text-muted">{plural(rows.length, role)}</span></div>
        <Load q={q} className="p-4">{() => !rows.length ? <Empty icon={UsersThree} title={t ? 'Nobody matches' : `No ${role}s yet`} /> : (
          <Table min="min-w-[860px]" head={customer ? ['Customer', 'Contact', { th: 'Orders', className: 'text-right' }, { th: 'Open', className: 'text-right' }, { th: 'Invoiced', className: 'text-right' }, { th: 'Outstanding', className: 'text-right' }, 'Rating'] : ['Employee', 'Contact', { th: 'Open orders', className: 'text-right' }, { th: 'Late', className: 'text-right' }, { th: 'Open tasks', className: 'text-right' }, 'Can do', 'Last sign-in']}>
            {rows.map((u) => (
              <tr key={u.id} onClick={(e) => !e.target.closest('a,button') && show(u)} className={cx('cursor-pointer transition-colors hover:bg-well', !u.active && 'opacity-60')}>
                <td><span className="flex items-center gap-3"><Avatar text={initials(u.name)} /><span className="min-w-0"><button type="button" onClick={() => show(u)} className="rounded text-left font-medium hover:underline">{u.name}</button>{!u.active && <Badge tone="bad" className="ml-2">Deactivated</Badge>}<span className="block text-[13px] text-muted">{customer ? u.company : [u.title, u.department].filter(Boolean).join(', ')}</span></span></span></td>
                <td><span className="block">{u.email}</span><span className="block text-[13px] text-muted">{u.phone}</span></td>
                {customer ? <><td className="text-right">{num(u.orders)}</td><td className="text-right">{num(u.open_orders)}</td><td className="text-right">{inrRound(u.invoiced)}</td><td className="text-right">{u.outstanding ? inrRound(u.outstanding) : <span className="text-muted">None</span>}</td><td>{u.rating ? `${u.rating} / 5` : <span className="text-muted">No reviews</span>}</td></>
                  : <><td className="text-right">{num(u.open_orders)}</td><td className={cx('text-right', u.late_orders > 0 && 'font-semibold text-bad')}>{num(u.late_orders)}</td><td className="text-right">{num(u.open_tasks)}</td><td className="text-[13px]">{[u.permissions.production && 'Production', u.permissions.upload && 'Uploads', u.permissions.stock && 'Stock', u.permissions.allOrders && 'All orders'].filter(Boolean).join(', ') || 'View only'}</td><td className="whitespace-nowrap">{u.last_login ? ago(u.last_login) : 'Never'}</td></>}
              </tr>
            ))}
          </Table>
        )}</Load>
      </Card>
      {open && !form && !actions.dialog && <Person u={open} onClose={() => setP({}, { replace: true })} onEdit={() => setForm(open)} actions={actions} />}
      {form && <UserForm role={role} person={form.id ? form : null} onClose={() => setForm(null)} />}
      {actions.dialog}
    </>
  );
}
export const Customers = () => <People role="customer" />;
export const Employees = () => <People role="employee" />;
