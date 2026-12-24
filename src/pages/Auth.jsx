import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CaretLeft, Check, Eye, EyeSlash, Warning, X } from '@phosphor-icons/react';
import { useAuth } from '../lib/auth.jsx';
import { post, useApi } from '../lib/api.js';
import { Button, FormError, Input, Modal, Notice, cx, useForm } from '../components/ui.jsx';
import { Brand, SITE } from '../components/Brand.jsx';
import board from '../assets/login-board.jpg';
import meter from '../assets/login-meter.jpg';

const CHECKS = [['Model number', 'RPI4-MODBP-4GB', false], ['Video', '2 × micro-HDMI, 4K', false], ['Board size', '85 × 56 mm', true], ['Colour', 'Green', true]];

const SIDE = 'relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16';
const BIG = 'wide max-w-[17ch] text-[clamp(1.9rem,2.9vw,2.8rem)] leading-[1.1] font-semibold tracking-[-0.02em]';
function StaffPanel() {
  return (
    <aside className={cx(SIDE, 'bg-[#49372B] text-[#F5F0E8]')}>
      <h2 className={BIG}>Catch the wrong part before it is built in.</h2>
      <figure className="mt-10">
        <div className="relative overflow-hidden rounded-2xl shadow-2xl">
          <img src={meter} alt="A panel display with its current transformer" className="aspect-[3/2] w-full bg-white object-cover" />
          <div className="absolute inset-x-4 bottom-4 rounded-xl bg-[#F5F0E8] p-4 text-[#302820] sm:right-auto sm:w-88">
            <p className="flex items-center gap-2 font-semibold text-[#963f2d]"><Warning size={18} weight="fill" />Component mismatch</p>
            <p className="mt-0.5 text-[13px] text-[#6E5C4E]">CK-2026-0038, reported by Divya Menon</p>
            <dl className="mt-3 grid grid-cols-2 gap-4"><div><dt className="text-[13px] text-[#6E5C4E]">Ordered</dt><dd className="font-medium">TA12-100, 100 A</dd></div><div><dt className="text-[13px] text-[#6E5C4E]">On the shelf</dt><dd className="font-medium">TA12-200, 200 A</dd></div></dl>
          </div>
        </div>
        <figcaption className="mt-5 max-w-[58ch] text-[15px] leading-relaxed text-[#E8DCC8]">Every component is checked against the order by hand. When one is wrong, the team is told and production waits.</figcaption>
      </figure>
    </aside>
  );
}
function CustomerPanel() {
  return (
    <aside className={cx(SIDE, 'bg-[#E8DCC8] text-[#302820]')}>
      <h2 className={BIG}>See the actual product before it ships.</h2>
      <figure className="mt-10">
        <div className="grid items-stretch overflow-hidden rounded-2xl shadow-2xl xl:grid-cols-[minmax(0,17rem)_1fr]">
          <div className="hidden bg-[#F5F0E8] p-5 text-[#302820] xl:block">
            <p className="text-[13px] text-[#6E5C4E]">Ordered, CK-2026-0024</p>
            <p className="mt-0.5 font-semibold">Raspberry Pi 4 Model B</p>
            <dl className="mt-4 divide-y divide-[#dccfba]">
              {CHECKS.map(([k, v, ok]) => (
                <div key={k} className="flex items-center justify-between gap-3 py-2.5">
                  <div><dt className="text-[13px] text-[#6E5C4E]">{k}</dt><dd className="font-medium">{v}</dd></div>
                  <span className={cx('grid size-6 shrink-0 place-items-center rounded-md', ok ? 'bg-[#dfe8d8] text-[#4c6a45]' : 'bg-[#f2d9d0] text-[#963f2d]')}>{ok ? <Check size={14} weight="bold" /> : <X size={14} weight="bold" />}</span>
                </div>
              ))}
            </dl>
          </div>
          <img src={board} alt="A Raspberry Pi 3 Model B+ photographed on the inspection bench" className="aspect-[3/2] size-full bg-white object-cover" />
        </div>
        <figcaption className="mt-5 max-w-[58ch] text-[15px] leading-relaxed text-[#5b4637]">The customer ordered a Pi 4. The bench photo shows a Pi 3 B+. They rejected it from their own screen, before it was packed.</figcaption>
      </figure>
    </aside>
  );
}
function Layout({ title, note, children, footer, portal = 'customer' }) {
  const { state } = useLocation();
  useEffect(() => { document.title = `${title} | ${SITE}`; }, [title]);
  return (
    <div className="grid min-h-dvh bg-paper lg:grid-cols-[minmax(26rem,5fr)_7fr]">
      <div className="flex flex-col px-5 py-6 sm:px-10 lg:px-14 lg:py-10">
        <div className="flex items-center justify-between gap-4">
          <Link to="/" state={{ ...state, gates: true }} className="flex items-center gap-3 rounded"><Brand size="h-13" text="text-[1.35rem] leading-6 tracking-[-0.01em]" sub={portal === 'staff' ? 'Admin / Employee Portal' : 'Customer Portal'} reach={56} /></Link>
          <Link to="/" state={{ ...state, gates: true }} className="flex items-center gap-1 rounded text-[13px] text-muted hover:text-ink"><CaretLeft size={14} />All gateways</Link>
        </div>
        <main className="my-auto w-full max-w-md py-10">
          <h1 className="text-[1.7rem] leading-tight tracking-[-0.015em]">{title}</h1>
          {note && <p className="mt-2 text-muted">{note}</p>}
          <div className="mt-7">{children}</div>
        </main>
        {footer}
      </div>
      {portal === 'staff' ? <StaffPanel /> : <CustomerPanel />}
    </div>
  );
}
function Password({ label = 'Password', ...p }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input label={label} type={show ? 'text' : 'password'} className="pr-11" {...p} />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute top-[27px] right-1 grid size-9 place-items-center rounded-lg text-muted hover:text-ink">{show ? <EyeSlash size={18} /> : <Eye size={18} />}</button>
    </div>
  );
}

const DEMO = [
  ['Admin', 'Ananya Rao, runs operations', 'admin@soms.demo', 'Admin@2026'],
  ['Employee', 'Karthik Iyer, production engineer', 'employee@soms.demo', 'Employee@2026'],
];
const DEMO_CUSTOMERS = [['Hitesh', 'customer'], ['Anumeha', 'anumeha'], ['Ganideep', 'ganideep'], ['Haripriya', 'haripriya'], ['Harshitha', 'harshitha']];
function CreditsButton() {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)} className="self-start rounded text-xs text-muted underline decoration-line-strong underline-offset-4 hover:text-ink">Sample photo credits</button>{open && <Credits onClose={() => setOpen(false)} />}</>;
}
function Credits({ onClose }) {
  const q = useApi('/public/credits');
  return (
    <Modal open onClose={onClose} title="Sample photo credits" note="The sample product photographs come from Wikimedia Commons. They were resized, and some were cropped.">
      <ul className="divide-y divide-line">{q.data?.map((c) => <li key={c.file} className="py-2.5"><a href={c.source} target="_blank" rel="noreferrer" className="font-medium underline decoration-line-strong underline-offset-4">{c.title}</a><p className="text-[13px] text-muted">{c.author}, {c.license_url ? <a href={c.license_url} target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-2">{c.license}</a> : c.license}</p></li>)}</ul>
    </Modal>
  );
}

/** Sign-in for one gateway. The server refuses accounts that belong to the other one. */
export function Login({ portal }) {
  const { login, ended } = useAuth();
  const { state } = useLocation();
  const staff = portal === 'staff';
  const info = useApi('/public').data;
  const f = useForm({ email: '', password: '', remember: false });
  const openAs = (email, password) => { const v = { email, password, remember: f.v.remember }; f.setV(v); f.submit(() => login({ ...v, portal })); };
  return (
    <Layout portal={portal} title={staff ? 'Admin / Employee sign in' : 'Customer sign in'} note={staff ? 'Use the work account your admin created for you.' : 'Place orders, confirm specifications and approve finished products.'} footer={info?.demo && <CreditsButton />}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); f.submit((v) => login({ ...v, portal })); }}>
        {ended && !f.error && <Notice title="You have been signed out">Your session ended. Sign in again to continue.</Notice>}
        <Input label="Email address" type="email" autoComplete="username" required autoFocus {...f.bind('email')} />
        <Password autoComplete="current-password" required {...f.bind('password')} />
        <div className="flex items-center justify-between gap-4">
          <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="size-4" checked={f.v.remember} onChange={(e) => f.set('remember', e.target.checked)} />Remember me</label>
          <Link to={`/forgot?portal=${portal}`} className="rounded underline decoration-line-strong underline-offset-4 hover:decoration-brown">Forgot password?</Link>
        </div>
        <FormError>{f.general}</FormError>
        {f.error?.portal && <Button to={`/${f.error.portal}`} state={state} className="w-full">{f.error.portal === 'staff' ? 'Go to the Admin / Employee Portal' : 'Go to the Customer Portal'}<ArrowRight size={17} /></Button>}
        <Button type="submit" kind="primary" size="lg" busy={f.busy} className="w-full">Log in</Button>
      </form>
      {!staff && <p className="mt-5 text-muted">New customer? <Link to="/register" className="rounded font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-brown">Create an account</Link></p>}
      {info?.demo && (
        <section className="mt-9 border-t border-line-strong pt-5" aria-label="Demo accounts">
          <p className="text-[13px] text-muted">This is a demo with sample data. Open it as:</p>
          <ul className="mt-2 divide-y divide-line">
            {staff && DEMO.map(([role, who, email, password]) => (
              <li key={role}>
                <button type="button" disabled={f.busy} onClick={() => openAs(email, password)} className="group flex w-full items-center gap-4 rounded-lg py-2.5 text-left">
                  <span className="w-20 font-semibold">{role}</span><span className="min-w-0 flex-1 truncate text-muted">{who}</span><ArrowRight size={17} className="shrink-0 text-soft transition-transform group-hover:translate-x-1 group-hover:text-ink" />
                </button>
              </li>
            ))}
            {!staff && <li className="pt-3">
              <span className="flex flex-wrap gap-2">
                {DEMO_CUSTOMERS.map(([name, mail]) => <button key={mail} type="button" disabled={f.busy} onClick={() => openAs(`${mail}@soms.demo`, 'Customer@2026')} className="rounded-lg border border-line-strong bg-card px-3 py-1.5 transition-colors hover:border-brown hover:bg-well">{name}</button>)}
              </span>
            </li>}
          </ul>
        </section>
      )}
    </Layout>
  );
}
export function Register() {
  const { register } = useAuth();
  const f = useForm({ name: '', company: '', email: '', phone: '', password: '' });
  return (
    <Layout title="Create a customer account" note="Place orders, confirm what we will build, and approve the actual product before dispatch.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); f.submit(register); }}>
        <div className="grid gap-4 sm:grid-cols-2"><Input label="Full name" autoComplete="name" required {...f.bind('name')} /><Input label="Company" optional autoComplete="organization" {...f.bind('company')} /></div>
        <div className="grid gap-4 sm:grid-cols-2"><Input label="Email address" type="email" autoComplete="email" required {...f.bind('email')} /><Input label="Phone" type="tel" autoComplete="tel" required {...f.bind('phone')} /></div>
        <Password autoComplete="new-password" required hint="At least 8 characters, with a letter and a number." {...f.bind('password')} />
        <FormError>{f.general}</FormError>
        <Button type="submit" kind="primary" size="lg" busy={f.busy} className="w-full">Create account</Button>
      </form>
      <p className="mt-5 text-muted">Already have an account? <Link to="/customer" className="rounded font-medium text-ink underline decoration-line-strong underline-offset-4">Sign in</Link>. Employee accounts are created by an admin.</p>
    </Layout>
  );
}
export function Forgot() {
  const portal = useSearchParams()[0].get('portal') === 'staff' ? 'staff' : 'customer';
  const f = useForm({ email: '' });
  const [sent, setSent] = useState(null);
  return (
    <Layout portal={portal} title="Reset your password" note="Enter the email address on your account.">
      {sent ? (
        <div className="space-y-4">
          <Notice tone="ok" icon={Check} title="Request received">If that email has an account, your administrator has been told and can issue a temporary password.</Notice>
          {sent.demoLink && <Notice title="Demo mode">No email service is connected, so the reset link is shown here instead of being sent. <Link to={sent.demoLink} className="font-semibold underline underline-offset-4">Open the reset link</Link></Notice>}
          <Button to={`/${portal}`}>Back to sign in</Button>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); f.submit(async (v) => setSent(await post('/auth/forgot', v))); }}>
          <Input label="Email address" type="email" required autoFocus {...f.bind('email')} />
          <FormError>{f.general}</FormError>
          <div className="flex gap-2"><Button type="submit" kind="primary" size="lg" busy={f.busy}>Request reset</Button><Button to={`/${portal}`} kind="quiet" size="lg">Cancel</Button></div>
        </form>
      )}
    </Layout>
  );
}
export function Reset() {
  const [p] = useSearchParams();
  const nav = useNavigate();
  const f = useForm({ password: '', again: '' });
  const [done, setDone] = useState(false);
  const submit = (v) => { if (v.password !== v.again) throw Object.assign(new Error('The passwords do not match.'), { field: 'again' }); return post('/auth/reset', { token: p.get('token'), password: v.password }).then(() => setDone(true)); };
  return (
    <Layout title="Choose a new password">
      {done ? <div className="space-y-4"><Notice tone="ok" icon={Check} title="Password changed">You have been signed out on every device. Sign in with your new password.</Notice><Button kind="primary" onClick={() => nav('/')}>Go to sign in</Button></div> : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); f.submit(submit); }}>
          <Password label="New password" autoComplete="new-password" required hint="At least 8 characters, with a letter and a number." {...f.bind('password')} />
          <Password label="Repeat new password" autoComplete="new-password" required {...f.bind('again')} />
          <FormError>{f.general}</FormError>
          <Button type="submit" kind="primary" size="lg" busy={f.busy}>Save new password</Button>
        </form>
      )}
    </Layout>
  );
}
