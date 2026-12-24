import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight } from '@phosphor-icons/react';
import { Brand, SITE, Wave } from '../components/Brand.jsx';
import { cx } from '../components/ui.jsx';
import { showSplash } from '../lib/splash.js';
import staffPhoto from '../assets/gate-staff.jpg';
import customerPhoto from '../assets/gate-customer.jpg';

/** Opening the link in a new tab leaves this page as it is; the new tab has its own loading screen. */
const enter = (e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) showSplash(); };

function Gate({ to, state, title, dark, photo, position, className }) {
  return (
    <Link to={to} state={state} onClick={enter} className={cx('group flex flex-col -outline-offset-8 transition-colors sm:flex-row', className)}>
      <span className="relative min-h-24 flex-1 overflow-hidden sm:order-2 sm:min-h-0 sm:flex-none sm:basis-1/2">
        <img src={photo} alt="" className={cx('absolute inset-0 size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]', position)} />
      </span>
      <span className="flex items-center justify-between gap-6 px-6 py-5 sm:min-w-0 sm:flex-1 sm:items-end sm:px-12 sm:py-7 lg:items-center lg:pr-14 lg:pl-20">
        <h2 className="wide min-w-0 text-[clamp(1.6rem,3.9vw,4rem)] leading-[1.08] font-semibold tracking-[-0.025em]"><Wave dark={dark}>{title}</Wave></h2>
        <ArrowRight aria-hidden className="size-8 shrink-0 transition-transform group-hover:translate-x-2 lg:size-12" />
      </span>
    </Link>
  );
}

/** The first thing anyone sees: one entrance for the company and, below it, one for its customers. Names and photos only. */
export default function Gateway() {
  const { state } = useLocation();
  useEffect(() => { document.title = `${SITE} | Smart Order Management System`; }, []);
  return (
    <main className="relative grid min-h-dvh grid-rows-2">
      <h1 className="pointer-events-none absolute top-4 left-6 z-10 text-[#F5F0E8] sm:left-12 lg:top-6 lg:left-20"><Brand dark size="h-12 lg:h-[clamp(3.25rem,9dvh,5.25rem)]" text="text-2xl tracking-[-0.015em] lg:text-[clamp(1.6rem,2.3vw,2.1rem)]" reach={44} /></h1>
      <Gate to="/staff" state={state} dark title="Admin / Employee Portal" photo={staffPhoto} position="object-[50%_35%]" className="bg-[#49372B] pt-20 text-[#F5F0E8] outline-[#F5F0E8]! hover:bg-[#3d2e24] sm:pt-0" />
      <Gate to="/customer" state={state} title="Customer Portal" photo={customerPhoto} position="object-[50%_8%]" className="bg-[#E8DCC8] text-[#302820] hover:bg-[#dfd0b8]" />
    </main>
  );
}
