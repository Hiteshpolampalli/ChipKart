import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell, CalendarBlank, CaretLineLeft, CaretLineRight, ChartLineUp, ChatCircleText, Checks, ClipboardText, Cpu, Factory, GearSix, IdentificationBadge, List, MagnifyingGlass, MapPinLine,
  Package, PlusCircle, Receipt, SealCheck, SignOut, SquaresFour, Storefront, UploadSimple, UserCircle, UsersThree, Warning, X,
} from '@phosphor-icons/react';
import { useAuth } from '../lib/auth.jsx';
import { api, post, refresh, useApi, useMeta } from '../lib/api.js';
import { ago, initials, inrRound } from '../lib/format.js';
import { Avatar, Empty, IconButton, cx } from './ui.jsx';
import { Brand } from './Brand.jsx';
import { NOTE_ICONS } from './noteIcons.js';

const NAV = {
  admin: [
    ['/', 'Dashboard', SquaresFour], ['/orders', 'Orders', Package], ['/specifications', 'Specifications', ClipboardText, 'spec'], ['/verification', 'Customer Verification', SealCheck, 'verify'], ['/mismatches', 'Mismatch Alerts', Warning, 'wrong'], ['/products', 'Product Catalogue', Storefront], ['/inventory', 'Inventory', Cpu], ['/production', 'Production', Factory],
    ['/customers', 'Customers', UsersThree], ['/employees', 'Employees', IdentificationBadge], ['/invoices', 'Invoices', Receipt], ['/analytics', 'Analytics', ChartLineUp],
    ['/notifications', 'Notifications', Bell, 'unread'], ['/deadlines', 'Deadlines', CalendarBlank], ['/feedback', 'Feedback', ChatCircleText], ['/settings', 'Settings', GearSix],
  ],
  employee: [
    ['/', 'Dashboard', SquaresFour], ['/orders', 'Assigned Orders', Package], ['/specifications', 'Specifications', ClipboardText, 'spec'], ['/production', 'Production Tracking', Factory], ['/verification', 'Product Upload', UploadSimple, 'verify'], ['/mismatches', 'Mismatch Alerts', Warning, 'wrong'],
    ['/inventory', 'Inventory', Cpu], ['/notifications', 'Notifications', Bell, 'unread'], ['/profile', 'Profile', UserCircle],
  ],
  customer: [
    ['/', 'My Dashboard', SquaresFour], ['/new-order', 'Place Order', PlusCircle], ['/orders', 'My Orders', Package], ['/specifications', 'Specifications', ClipboardText, 'spec'], ['/track', 'Track Order', MapPinLine], ['/verification', 'Product Verification', SealCheck, 'verify'],
    ['/notifications', 'Notifications', Bell, 'unread'], ['/invoices', 'Invoices', Receipt], ['/feedback', 'Feedback', ChatCircleText], ['/profile', 'My Profile', UserCircle],
  ],
};

function Sidebar({ collapsed, onNavigate }) {
  const { user, logout } = useAuth();
  const company = useMeta()?.company;
  const unread = useApi('/notifications').data?.unread;
  const verifs = useApi('/verifications').data;
  const waiting = verifs?.filter((v) => (user.role === 'customer' ? v.status === 'pending' : ['rejected', 'modification'].includes(v.verification_status))).length;
  const ready = useApi(user.role === 'employee' ? '/verifications/queue' : null).data?.filter((o) => !o.blocked).length;
  const asked = useApi('/specs').data?.filter((r) => r.status === (user.role === 'customer' ? 'pending' : 'changes')).length;
  const unsent = useApi(user.role === 'customer' ? null : '/orders?view=unsent&size=1').data?.total;
  const specs = (asked || 0) + (unsent || 0);
  const wrong = useApi(user.role === 'customer' ? null : '/mismatches').data?.open.length;
  const counts = { unread, verify: user.role === 'employee' ? ready : waiting, spec: specs, wrong };
  return (
    <div className="flex h-full flex-col bg-side text-side-ink">
      <Link to="/" onClick={onNavigate} className={cx('flex h-16 shrink-0 items-center gap-3 rounded', collapsed ? 'justify-center' : 'px-5')}>
        <Brand dark compact={collapsed} sub={company?.name} size={collapsed ? 'h-9' : 'h-10'} text="text-lg leading-5 text-white" reach={30} className="min-w-0" />
      </Link>
      <nav aria-label="Main" className="scroll-slim min-h-0 flex-1 overflow-y-auto px-3 py-2">
        <ul className="space-y-0.5">
          {NAV[user.role].map(([to, label, Icon, key]) => {
            const n = key && counts[key];
            return (
              <li key={to}>
                <NavLink to={to} end={to === '/'} onClick={onNavigate} title={collapsed ? label : undefined}
                  className={({ isActive }) => cx('group/nav relative flex h-10 items-center gap-3 rounded-lg transition-colors focus-visible:outline-side-ink', collapsed ? 'justify-center' : 'px-3', isActive ? 'bg-side-active font-medium text-white' : 'hover:bg-side-active/55 hover:text-white')}>
                  {({ isActive }) => (
                    <>
                      <Icon size={20} weight={isActive ? 'fill' : 'regular'} className="shrink-0 transition-transform duration-200 group-hover/nav:scale-118 group-hover/nav:-rotate-8" />
                      {!collapsed && <span className="flex-1 truncate">{label}</span>}
                      {!!n && (collapsed ? <span className="absolute top-1.5 right-2 size-2 rounded-full bg-side-ink" /> : <span className="rounded-md bg-side-ink px-1.5 text-xs leading-5 font-semibold text-[#302820]">{n}</span>)}
                      {collapsed && <span className="sr-only">{label}</span>}
                    </>
                  )}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="shrink-0 border-t border-white/10 p-3">
        <button type="button" onClick={logout} title="Log out" className={cx('flex h-10 w-full items-center gap-3 rounded-lg transition-colors hover:bg-side-active/55 hover:text-white', collapsed ? 'justify-center' : 'px-3')}>
          <SignOut size={20} />{collapsed ? <span className="sr-only">Log out</span> : 'Log out'}
        </button>
      </div>
    </div>
  );
}

function useOutside(ref, close) {
  useEffect(() => {
    const down = (e) => !ref.current?.contains(e.target) && close();
    const key = (e) => e.key === 'Escape' && close();
    addEventListener('mousedown', down);
    addEventListener('keydown', key);
    return () => { removeEventListener('mousedown', down); removeEventListener('keydown', key); };
  }, [ref, close]);
}

function GlobalSearch() {
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [res, setRes] = useState(null);
  const [cur, setCur] = useState(0);
  const box = useRef(null);
  const input = useRef(null);
  const nav = useNavigate();
  const [close] = useState(() => () => setOpen(false));
  useOutside(box, close);
  useEffect(() => {
    if (q.trim().length < 2) return setRes(null);
    let stale = false;
    const t = setTimeout(() => api(`/search?q=${encodeURIComponent(q)}`).then((r) => !stale && (setRes(r), setCur(0))).catch(() => {}), 160);
    return () => { stale = true; clearTimeout(t); };
  }, [q]);
  useEffect(() => {
    const key = (e) => {
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !document.querySelector('dialog[open]')) { e.preventDefault(); input.current?.focus(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  const hits = res ? [
    ...res.orders.map((o) => ({ group: 'Orders', to: `/orders/${o.id}`, title: o.id, sub: `${o.product_name}, ${o.model}${user.role !== 'customer' ? `, ${o.customer_name}` : ''}`, right: o.stage_label })),
    ...res.components.map((c) => ({ group: 'Components', to: `/inventory?open=${c.id}`, title: c.name, sub: `${c.brand} ${c.model}`, right: `${c.on_hand} on hand` })),
    ...res.customers.map((c) => ({ group: 'Customers', to: `/customers?open=${c.id}`, title: c.name, sub: [c.company, c.email].filter(Boolean).join(', ') })),
    ...res.invoices.map((i) => ({ group: 'Invoices', to: `/invoices/${i.id}`, title: i.id, sub: i.order_id, right: inrRound(i.total) })),
  ] : [];
  const go = (to) => { nav(to); setOpen(false); setQ(''); input.current?.blur(); };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCur((c) => Math.min(c + 1, hits.length)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setCur((c) => Math.max(c - 1, 0)); }
    if (e.key === 'Enter' && q.trim()) go(hits[cur]?.to || `/orders?q=${encodeURIComponent(q.trim())}`);
  };
  return (
    <div ref={box} className="relative w-full max-w-md">
      <MagnifyingGlass size={17} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
      <input ref={input} type="search" value={q} role="combobox" aria-expanded={open && !!res} aria-controls="search-results" aria-label="Search" onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onKeyDown={onKey}
        placeholder={user.role === 'customer' ? 'Search order ID, product or model' : 'Search order, customer, product, model or component'} className="field h-9.5 pr-8 pl-9 [&::-webkit-search-cancel-button]:hidden" />
      <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-line-strong px-1.5 font-sans text-xs text-muted lg:block">/</kbd>
      {open && res && (
        <div id="search-results" role="listbox" className="scroll-slim absolute inset-x-0 top-11 z-40 max-h-[70vh] overflow-y-auto rounded-xl border border-line-strong bg-card p-1.5 shadow-xl max-sm:fixed max-sm:inset-x-3 max-sm:top-16">
          {!hits.length && <p className="px-3 py-5 text-center text-muted">Nothing matches “{q}”.</p>}
          {hits.map((h, i) => (
            <div key={h.to}>
              {hits[i - 1]?.group !== h.group && <p className="px-2.5 pt-2 pb-1 text-xs font-medium text-muted">{h.group}</p>}
              <button type="button" role="option" aria-selected={cur === i} onMouseEnter={() => setCur(i)} onClick={() => go(h.to)} className={cx('flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left', cur === i && 'bg-beige/60')}>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{h.title}</span><span className="block truncate text-[13px] text-muted">{h.sub}</span></span>
                {h.right && <span className="shrink-0 text-[13px] text-muted">{h.right}</span>}
              </button>
            </div>
          ))}
          {!!res.orders.length && <button type="button" onMouseEnter={() => setCur(hits.length)} onClick={() => go(`/orders?q=${encodeURIComponent(q.trim())}`)} className={cx('mt-1 w-full rounded-lg border-t border-line px-2.5 py-2 text-left text-[13px]', cur === hits.length && 'bg-beige/60')}>See all orders matching “{q}”</button>}
        </div>
      )}
    </div>
  );
}

function BellMenu() {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const [close] = useState(() => () => setOpen(false));
  useOutside(box, close);
  const q = useApi('/notifications');
  const nav = useNavigate();
  const unread = q.data?.unread || 0;
  const openNote = async (n) => { setOpen(false); if (!n.read) post('/notifications/read', { id: n.id }).then(refresh); if (n.link) nav(n.link); };
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Notifications, ${unread} unread`} className="relative grid size-10 place-items-center rounded-lg text-ink transition-colors hover:bg-beige/60">
        <Bell size={21} />
        {unread > 0 && <span className="absolute top-1 right-0.5 min-w-4.5 rounded-full bg-brown px-1 text-center text-[11px] leading-4.5 font-semibold text-on-brown">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="absolute top-12 right-0 z-40 w-96 overflow-hidden rounded-xl border border-line-strong bg-card shadow-xl max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="font-semibold">Notifications</p>
            {unread > 0 && <button type="button" onClick={() => post('/notifications/read', { all: true }).then(refresh)} className="flex items-center gap-1.5 rounded text-[13px] text-muted hover:text-ink"><Checks size={16} />Mark all read</button>}
          </div>
          <ul className="scroll-slim max-h-96 divide-y divide-line overflow-y-auto">
            {q.data?.rows.slice(0, 8).map((n) => {
              const Icon = NOTE_ICONS[n.type] || Bell;
              return (
                <li key={n.id}>
                  <button type="button" onClick={() => openNote(n)} className="flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-well">
                    <Icon size={19} className="mt-0.5 shrink-0 text-soft" />
                    <span className="min-w-0 flex-1"><span className={cx('block', !n.read && 'font-semibold')}>{n.title}</span><span className="line-clamp-2 text-[13px] text-muted">{n.body}</span><span className="mt-0.5 block text-xs text-muted">{ago(n.created_at)}</span></span>
                    {!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brown" aria-label="Unread" />}
                  </button>
                </li>
              );
            })}
          </ul>
          {!q.data?.rows.length && <Empty icon={Bell} title="Nothing yet">Order updates will appear here.</Empty>}
          <Link to="/notifications" onClick={() => setOpen(false)} className="block border-t border-line px-4 py-2.5 text-center text-[13px] font-medium hover:bg-well">View all notifications</Link>
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout, live } = useAuth();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const [close] = useState(() => () => setOpen(false));
  useOutside(box, close);
  const role = { admin: 'Admin', employee: 'Employee', customer: 'Customer' }[user.role];
  const settings = user.role === 'admin' ? '/settings/profile' : '/profile';
  const item = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left hover:bg-beige/60';
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Account menu" className="flex h-11 items-center gap-2.5 rounded-lg px-1.5 transition-colors hover:bg-beige/60">
        <Avatar text={initials(user.name)} size="size-9" />
        <span className="hidden text-left lg:block"><span className="block leading-4.5 font-medium">{user.name}</span><span className="block text-xs text-muted">{role}</span></span>
      </button>
      {open && (
        <div className="absolute top-13 right-0 z-40 w-60 rounded-xl border border-line-strong bg-card p-1.5 shadow-xl">
          <div className="border-b border-line px-3 pt-1.5 pb-2.5"><p className="truncate font-medium">{user.name}</p><p className="truncate text-[13px] text-muted">{user.email}</p><p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted"><span className={cx('size-1.5 rounded-full', live ? 'bg-ok' : 'bg-line-strong')} />{live ? 'Live updates on' : 'Reconnecting…'}</p></div>
          <div className="pt-1.5">
            <Link to={settings} onClick={() => setOpen(false)} className={item}><UserCircle size={18} />{user.role === 'admin' ? 'Profile and settings' : 'My profile'}</Link>
            <button type="button" onClick={logout} className={item}><SignOut size={18} />Log out</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Shell() {
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('soms.side') === '1'; } catch { return false; } });
  const [drawer, setDrawer] = useState(false);
  const { pathname } = useLocation();
  const main = useRef(null);
  useEffect(() => { setDrawer(false); scrollTo(0, 0); }, [pathname]);
  useEffect(() => { try { localStorage.setItem('soms.side', collapsed ? '1' : '0'); } catch { /* private mode */ } }, [collapsed]);
  return (
    <div className="min-h-dvh">
      <a href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }} className="sr-only z-50 rounded-lg bg-brown px-4 py-2 text-on-brown focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <aside className={cx('fixed inset-y-0 left-0 z-30 hidden transition-[width] duration-200 lg:block print:!hidden', collapsed ? 'w-[72px]' : 'w-62')}><Sidebar collapsed={collapsed} /></aside>
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 animate-[fade_.15s] bg-[#261c15]/50" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 w-70 animate-[pop_.18s_ease-out] shadow-2xl"><Sidebar onNavigate={() => setDrawer(false)} />
            <button type="button" aria-label="Close menu" onClick={() => setDrawer(false)} className="absolute top-3.5 right-3 grid size-9 place-items-center rounded-lg text-side-ink hover:bg-side-active"><X size={19} /></button>
          </div>
        </div>
      )}
      <div className={cx('transition-[padding] duration-200', collapsed ? 'lg:pl-[72px]' : 'lg:pl-62')}>
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-paper px-4 sm:gap-3 sm:px-6 print:hidden">
          <IconButton icon={List} label="Open menu" size={21} className="lg:hidden" onClick={() => setDrawer(true)} />
          <IconButton icon={collapsed ? CaretLineRight : CaretLineLeft} label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="-ml-2 hidden lg:grid" onClick={() => setCollapsed(!collapsed)} />
          <GlobalSearch />
          <div className="ml-auto flex shrink-0 items-center gap-1"><BellMenu /><UserMenu /></div>
        </header>
        <main id="main" ref={main} tabIndex={-1} className="mx-auto max-w-[1480px] px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8"><Outlet /></main>
      </div>
    </div>
  );
}

