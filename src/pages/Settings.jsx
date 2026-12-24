import { useState } from 'react';
import { Link, NavLink, Navigate, useParams } from 'react-router-dom';
import { Bell, Buildings, Devices, FlowArrow, IdentificationBadge, Key, LockKey, LockSimple, Palette, Plus, ShieldCheck, ShoppingBag, SignOut, UserCircle, UsersThree } from '@phosphor-icons/react';
import { useAuth } from '../lib/auth.jsx';
import { patch, post, put, refresh, useApi, useMeta } from '../lib/api.js';
import { ago, dateTime } from '../lib/format.js';
import { Badge, Button, Card, CardHead, Duo, FormError, HeadBadge, Input, Load, Notice, PageHead, Table, Textarea, Toggle, cx, useForm, useUi } from '../components/ui.jsx';
import { UserForm, useUserActions } from './People.jsx';

const Actions = ({ busy, label = 'Save changes' }) => <Button type="submit" kind="primary" busy={busy}>{label}</Button>;

function Profile() {
  const { user, setUser } = useAuth();
  const { toast } = useUi();
  const f = useForm(user);
  return (
    <Card className="max-w-3xl"><CardHead icon={UserCircle} title="Your profile" note={{ admin: 'Admin account', employee: [user.title, user.department].filter(Boolean).join(', ') || 'Employee account', customer: 'Used on your orders and invoices' }[user.role]} />
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); f.submit(async (v) => { setUser(await patch('/me', v)); refresh(); toast('Profile saved'); }); }}>
        <Input label="Full name" required {...f.bind('name')} /><Input label="Email address" type="email" required {...f.bind('email')} /><Input label="Phone" type="tel" optional {...f.bind('phone')} />
        {user.role === 'customer' && <><Input label="Company" optional {...f.bind('company')} /><Textarea wrap="sm:col-span-2" label="Billing address" optional rows={2} {...f.bind('address')} /><Input label="GSTIN" optional {...f.bind('gstin')} /></>}
        <div className="space-y-3 sm:col-span-2"><FormError>{f.general}</FormError><Actions busy={f.busy} /></div>
      </form></Card>
  );
}
function Company() {
  const q = useApi('/settings');
  return <Load q={q}>{(s) => <CompanyForm key="c" initial={s.company} />}</Load>;
}
function CompanyForm({ initial }) {
  const { toast } = useUi();
  const f = useForm(initial);
  return (
    <Card className="max-w-3xl"><CardHead icon={Buildings} title="Company profile" note="Shown in the sidebar, to customers, and on every invoice" />
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); f.submit(async (v) => { await put('/settings/company', v); refresh(); toast('Company profile saved'); }); }}>
        <Input label="Company name" required {...f.bind('name')} /><Input label="Tagline" optional {...f.bind('tagline')} /><Input label="Email address" type="email" required {...f.bind('email')} /><Input label="Phone" required {...f.bind('phone')} /><Input label="Website" optional {...f.bind('website')} /><Input label="GSTIN" optional hint="The first two digits decide between CGST + SGST and IGST on invoices." {...f.bind('gstin')} />
        <Textarea label="Address" required {...f.bind('address')} /><Textarea label="Payment details" optional hint="Printed on invoices." {...f.bind('bank')} />
        <div className="space-y-3 sm:col-span-2"><FormError>{f.general}</FormError><Actions busy={f.busy} /></div>
      </form></Card>
  );
}
function Workflow() {
  const q = useApi('/settings');
  return <Load q={q}>{(s) => <WorkflowForm initial={s.workflow} />}</Load>;
}
function WorkflowForm({ initial }) {
  const { toast } = useUi();
  const f = useForm(initial);
  return (
    <Card className="max-w-3xl"><CardHead icon={FlowArrow} title="Order workflow" />
      <form onSubmit={(e) => { e.preventDefault(); f.submit(async (v) => { await put('/settings/workflow', v); refresh(); toast('Workflow saved'); }); }}>
        <div className="divide-y divide-line border-b border-line">
          <div className="flex items-start justify-between gap-6 py-3"><div><p className="font-medium">Customer approval before dispatch</p><p className="mt-0.5 text-[13px] text-muted">No one can dispatch a product its customer has not approved. This rule cannot be turned off.</p></div><Badge tone="ok" icon={LockSimple}>Always on</Badge></div>
          <Toggle label="Move approved orders forward automatically" hint="When the customer approves, the order goes straight to Approved for Dispatch. If off, staff move it by hand." checked={f.v.autoAdvance} onChange={(x) => f.set('autoAdvance', x)} />
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Input label="Days a customer has to respond" type="number" min="1" max="60" {...f.bind('approvalDays')} /><Input label="Remind this many days before delivery" type="number" min="0" max="30" {...f.bind('reminderDays')} /><Input label="Default tax rate, GST (%)" type="number" min="0" max="100" step="0.5" {...f.bind('taxRate')} /><Input label="Days until an invoice is due" type="number" min="0" max="180" {...f.bind('invoiceTermDays')} />
        </div>
        <div className="mt-5 space-y-3"><FormError>{f.general}</FormError><Actions busy={f.busy} /></div>
      </form></Card>
  );
}
function Users() {
  const { user } = useAuth();
  const q = useApi('/users');
  const [form, setForm] = useState(null);
  const a = useUserActions();
  return (
    <Card pad={false}>
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-4"><div><h2 className="flex items-center gap-2.5 text-[15px]"><Duo icon={UsersThree} />User management</h2><p className="mt-0.5 text-[13px] text-muted">Everyone who can sign in. Customers can also register themselves.</p></div><div className="flex flex-wrap gap-2">{['customer', 'employee', 'admin'].map((r) => <Button key={r} size="sm" icon={Plus} onClick={() => setForm({ role: r })}>Add {r}</Button>)}</div></div>
      <Load q={q} className="p-4">{(rows) => (
        <Table className="border-t border-line" min="min-w-[700px]" head={['Name', 'Role', 'Email', { th: 'Last sign-in', className: 'max-[1339px]:hidden' }, 'Status', { th: <span className="sr-only">Actions</span> }]}>
          {rows.map((u) => <tr key={u.id} className={cx(!u.active && 'opacity-60')}><td><span className="font-medium">{u.name}</span>{(u.company || u.title) && <span className="block text-[13px] text-muted">{u.company || u.title}</span>}</td><td className="capitalize">{u.role}</td><td>{u.email}</td><td className="whitespace-nowrap max-[1339px]:hidden">{u.last_login ? ago(u.last_login) : 'Never'}</td><td>{u.active ? <Badge tone="ok">Active</Badge> : <Badge tone="bad">Deactivated</Badge>}</td><td className="text-right whitespace-nowrap"><Button size="sm" kind="quiet" onClick={() => setForm(u)}>Edit</Button>{u.id !== user.id && <><Button size="sm" kind="quiet" onClick={() => a.reset(u)}>Reset password</Button><Button size="sm" kind="quiet" onClick={() => a.toggle(u)}>{u.active ? 'Deactivate' : 'Reactivate'}</Button></>}</td></tr>)}
        </Table>
      )}</Load>
      {form && <UserForm role={form.role} person={form.id ? form : null} onClose={() => setForm(null)} />}{a.dialog}
    </Card>
  );
}
function Permissions() {
  const q = useApi('/users?role=employee');
  const meta = useMeta();
  const { attempt } = useUi();
  const set = (u, k, x) => attempt(() => patch(`/users/${u.id}`, { ...u, permissions: { ...u.permissions, [k]: x } }), `${u.name}: permission ${x ? 'on' : 'off'}`).then(refresh);
  return (
    <Card pad={false}><div className="p-5 pb-4"><h2 className="flex items-center gap-2.5 text-[15px]"><Duo icon={LockKey} />Employee permissions</h2><p className="mt-0.5 text-[13px] text-muted">Changes apply right away. No permission lets staff approve a product for a customer.</p></div>
      <Load q={q} className="p-4">{(rows) => <Table className="border-t border-line" head={['Employee', ...Object.values(meta?.permissions || {}).map((l) => ({ th: <span className="block max-w-40 whitespace-normal">{l}</span> }))]}>{rows.map((u) => <tr key={u.id}><td><span className="font-medium">{u.name}</span><span className="block text-[13px] text-muted">{u.title}</span></td>{Object.entries(meta?.permissions || {}).map(([k, l]) => <td key={k}><input type="checkbox" className="size-4.5 cursor-pointer" aria-label={`${u.name}: ${l}`} checked={!!u.permissions[k]} onChange={(e) => set(u, k, e.target.checked)} /></td>)}</tr>)}</Table>}</Load></Card>
  );
}
const ROLE_TYPES = {
  customer: ['order_new', 'spec_request', 'order_status', 'order_done', 'verify_request', 'verify_message', 'feedback'],
  employee: ['order_new', 'order_assigned', 'spec_confirmed', 'mismatch', 'order_status', 'order_done', 'verify_request', 'verify_approved', 'verify_rejected', 'verify_modify', 'verify_message', 'stock_short', 'delay', 'deadline', 'feedback'],
  admin: ['order_new', 'spec_confirmed', 'mismatch', 'order_status', 'order_done', 'verify_request', 'verify_approved', 'verify_rejected', 'verify_modify', 'verify_message', 'stock_low', 'stock_short', 'delay', 'deadline', 'feedback', 'account'],
};
function NotifyPrefs() {
  const { user, setUser } = useAuth();
  const meta = useMeta();
  const { attempt } = useUi();
  const p = user.prefs.notify || {};
  return <Card className="max-w-3xl"><CardHead icon={Bell} title="Notification preferences" note="Choose what you want to hear about in the app." /><div className="divide-y divide-line">{ROLE_TYPES[user.role].map((k) => <Toggle key={k} label={meta?.notificationTypes[k] || ''} checked={p[k] !== false} onChange={async (x) => { const u = await attempt(() => patch('/me/prefs', { notify: { [k]: x } })); if (u) setUser(u); }} />)}</div></Card>;
}
function Security() {
  const { toast, attempt } = useUi();
  const q = useApi('/me/sessions');
  const f = useForm({ current: '', password: '', again: '' });
  const device = (a) => { const b = /Edg/.test(a) ? 'Edge' : /Chrome/.test(a) ? 'Chrome' : /Firefox/.test(a) ? 'Firefox' : /Safari/.test(a) ? 'Safari' : 'Browser'; const o = /Android/.test(a) ? 'Android' : /iPhone|iPad/.test(a) ? 'iOS' : /Windows/.test(a) ? 'Windows' : /Mac/.test(a) ? 'macOS' : /Linux/.test(a) ? 'Linux' : ''; return o ? `${b} on ${o}` : b; };
  return (
    <div className="max-w-3xl space-y-5">
      <Card><CardHead icon={Key} title="Change password" note="Other devices are signed out when you change it." />
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); f.submit(async (v) => { if (v.password !== v.again) throw Object.assign(new Error('The passwords do not match.'), { field: 'again' }); await post('/me/password', v); f.setV({ current: '', password: '', again: '' }); toast('Password changed'); refresh(); }); }}>
          <Input wrap="sm:max-w-sm" label="Current password" type="password" autoComplete="current-password" required {...f.bind('current')} />
          <div className="grid gap-4 sm:grid-cols-2"><Input label="New password" type="password" autoComplete="new-password" required hint="At least 8 characters, with a letter and a number." {...f.bind('password')} /><Input label="Repeat new password" type="password" autoComplete="new-password" required {...f.bind('again')} /></div>
          <FormError>{f.general}</FormError><Actions busy={f.busy} label="Change password" />
        </form></Card>
      <Card><CardHead icon={Devices} title="Where you are signed in" action={q.data?.length > 1 && <Button size="sm" onClick={() => attempt(() => post('/me/sessions/end-others'), 'Signed out on other devices').then(refresh)}>Sign out other devices</Button>} />
        <ul className="-my-1 divide-y divide-line">{q.data?.map((s, i) => <li key={i} className="flex items-center justify-between gap-4 py-2.5"><span>{device(s.agent)}<span className="block text-[13px] text-muted">Signed in {dateTime(s.created_at)}</span></span>{s.current ? <Badge tone="ok">This device</Badge> : <span className="text-[13px] text-muted">Active {ago(s.last_seen)}</span>}</li>)}</ul></Card>
    </div>
  );
}
function Theme() {
  const { user, setUser } = useAuth();
  const { attempt } = useUi();
  const save = async (b) => { const u = await attempt(() => patch('/me/prefs', b)); if (u) setUser(u); };
  const theme = user.prefs.theme || 'beige', density = user.prefs.density || 'comfortable';
  const T = [['beige', 'Beige', ['#49372B', '#F5F0E8', '#FFFFFF', '#E8DCC8']], ['espresso', 'Espresso', ['#15100D', '#1D1612', '#281F19', '#E8DCC8']], ['system', 'Match my device', ['#49372B', '#F5F0E8', '#281F19', '#A68B72']]];
  return (
    <Card className="max-w-3xl"><CardHead icon={Palette} title="Theme" note="Saved to your account, on every device." />
      <div role="radiogroup" aria-label="Theme" className="grid gap-3 sm:grid-cols-3">{T.map(([v, l, c]) => <button key={v} type="button" role="radio" aria-checked={theme === v} onClick={() => save({ theme: v })} className={cx('overflow-hidden rounded-xl border-2 text-left transition-colors', theme === v ? 'border-brown' : 'border-line hover:border-soft')}><span className="flex h-20" aria-hidden><span className="w-1/4" style={{ background: c[0] }} /><span className="flex flex-1 items-center justify-center gap-2" style={{ background: c[1] }}><span className="h-10 w-14 rounded-md" style={{ background: c[2] }} /><span className="h-10 w-6 rounded-md" style={{ background: c[3] }} /></span></span><span className="block px-3 py-2 font-medium">{l}</span></button>)}</div>
      <h3 className="mt-7 mb-2.5">Table spacing</h3>
      <div role="radiogroup" aria-label="Table spacing" className="flex gap-2">{[['comfortable', 'Comfortable'], ['compact', 'Compact']].map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={density === v} onClick={() => save({ density: v })} className={cx('rounded-lg border-2 px-4 py-2 font-medium', density === v ? 'border-brown' : 'border-line hover:border-soft')}>{l}</button>)}</div>
    </Card>
  );
}
function CustomerLink() {
  return <Notice title="Customers have their own page" action={<Button to="/customers">Open customers</Button>}>See their orders, billing and ratings, edit their details, reset passwords or add new ones. <Link to="/settings/users" className="underline underline-offset-4">User management</Link> lists every account.</Notice>;
}

const TABS = {
  admin: [['company', 'Company profile', Company], ['workflow', 'Order workflow', Workflow], ['users', 'User management', Users], ['permissions', 'Employee permissions', Permissions], ['customers', 'Customer management', CustomerLink], ['profile', 'Your profile', Profile], ['notifications', 'Notifications', NotifyPrefs], ['security', 'Password and security', Security], ['theme', 'Theme', Theme]],
  other: [['details', 'Profile', Profile], ['notifications', 'Notifications', NotifyPrefs], ['security', 'Password and security', Security], ['theme', 'Theme', Theme]],
};
export default function Settings() {
  const { user, logout } = useAuth();
  const { tab } = useParams();
  const admin = user.role === 'admin';
  const base = admin ? '/settings' : '/profile';
  const tabs = admin ? TABS.admin : TABS.other;
  const cur = tab ? tabs.find((t) => t[0] === tab) : tabs[0];
  if (!cur) return <Navigate to={base} replace />;
  const Body = cur[2];
  return (
    <>
      <PageHead sticker={admin ? 'settings' : 'employees'} badge={<HeadBadge icon={{ admin: ShieldCheck, employee: IdentificationBadge, customer: ShoppingBag }[user.role]}>{{ admin: 'Admin', employee: 'Employee', customer: 'Customer' }[user.role]}</HeadBadge>} title={{ admin: 'Settings', employee: 'Profile', customer: 'My profile' }[user.role]} />
      <div className="grid gap-6 lg:grid-cols-[13.5rem_minmax(0,1fr)]">
        <nav aria-label="Settings" className="scroll-slim flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
          {tabs.map(([k, l], i) => <NavLink key={k} to={`${base}/${k}`} className={({ isActive }) => cx('rounded-lg px-3 py-2 whitespace-nowrap transition-colors', isActive || (!tab && i === 0) ? 'bg-beige font-semibold' : 'text-muted hover:bg-beige/50 hover:text-ink')}>{l}</NavLink>)}
          <button type="button" onClick={logout} className="flex items-center gap-2 rounded-lg px-3 py-2 text-left whitespace-nowrap text-muted transition-colors hover:bg-beige/50 hover:text-ink lg:mt-2 lg:border-t lg:border-line lg:pt-3"><SignOut size={17} />Log out</button>
        </nav>
        <div className="min-w-0"><Body /></div>
      </div>
    </>
  );
}
