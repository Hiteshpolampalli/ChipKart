import { Fragment, useEffect, useRef } from 'react';
import logo from '../assets/chipkart.svg?raw';
import { cx } from './ui.jsx';

export const SITE = 'ChipKart';

/** The small one-colour mark: a chip riding in a cart. Used on invoices and while the page starts. */
export function Mark({ size = 32, className, invert }) {
  const fg = invert ? '#49372B' : '#E8DCC8';
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="7" fill={invert ? '#E8DCC8' : '#49372B'} />
      <path d="M5.4 8.6h2.9l2.9 11.9h12.6" fill="none" stroke={fg} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14.6 9V6.6M18 9V6.6M21.4 9V6.6" stroke={fg} strokeWidth="1.6" strokeLinecap="round" />
      <rect x="12" y="8.8" width="12" height="8.7" rx="1.8" fill={fg} />
      <circle cx="13.2" cy="24.4" r="1.9" fill={fg} /><circle cx="21.8" cy="24.4" r="1.9" fill={fg} />
    </svg>
  );
}

const SPIN = 24;
/**
 * Brings the element to life when the pointer comes within `reach` pixels: a one-off wave through the letters (with the
 * cart's ride, if the logo is inside), then the letters closest to the pointer rise. A tap or keyboard focus plays the wave once.
 * `title` is for large headings: the rise is limited to the line under the pointer, and the lines cannot break elsewhere meanwhile.
 */
function useNear(ref, reach, title) {
  useEffect(() => {
    const el = ref.current;
    const letters = [...el.querySelectorAll('i')];
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const time = title ? 640 + letters.length * 28 : 1300;
    let near = false, frame = 0, timer = 0, x = 0, y = 0, size = 0, rest = [];
    // Letters get wider as they rise. Keeping the line breaks where they are stops words from jumping to another line.
    const words = title ? [...el.querySelectorAll('b')] : [];
    let release = 0;
    const free = () => { release = setTimeout(() => { delete el.dataset.held; }, 220); }; // after the letters have shrunk back
    const hold = () => {
      clearTimeout(release);
      if (!title || 'held' in el.dataset) return;
      const tops = words.map((w) => w.offsetTop);
      words.forEach((w, i) => w.toggleAttribute('data-last', i + 1 < words.length && tops[i + 1] > tops[i] + 4));
      el.dataset.held = '';
    };
    const ride = () => {
      if (timer || still.matches) return;
      hold();
      // The chip jumps only as high as the space above the logo allows, so it never leaves the window.
      const pic = el.querySelector('svg')?.getBoundingClientRect();
      if (pic) el.style.setProperty('--jump', Math.round(Math.max(46, Math.min(118, (pic.top / pic.height) * 334 - SPIN))));
      el.dataset.run = '';
      timer = setTimeout(() => { delete el.dataset.run; timer = 0; if (!near) free(); }, time);
    };
    const leave = () => { near = false; delete el.dataset.near; letters.forEach((l) => l.style.removeProperty('--k')); if (!timer) free(); };
    const look = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const inside = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)) < reach;
      if (!inside) return near && leave();
      if (!near) {
        near = true;
        el.dataset.near = '';
        size = parseFloat(getComputedStyle(el).fontSize);
        // Where the letters stand before any of them has grown.
        rest = letters.map((l) => { const b = l.getBoundingClientRect(); return [b.left + b.width / 2 - r.left, b.top + b.height / 2 - r.top]; });
        ride();
      }
      const span = title ? size * 2.3 : Math.max(56, r.height * 1.5);
      letters.forEach((l, i) => {
        const k = Math.max(0, 1 - Math.hypot(r.left + rest[i][0] - x, (r.top + rest[i][1] - y) * (title ? 1.5 : 0.8)) / span);
        l.style.setProperty('--k', (k * k * (3 - 2 * k)).toFixed(3));
      });
    };
    const move = (e) => { if (e.pointerType === 'touch' || still.matches) return; x = e.clientX; y = e.clientY; frame ||= requestAnimationFrame(look); };
    const out = () => near && leave();
    const tap = (e) => { if (e.pointerType !== 'touch') return; const r = el.getBoundingClientRect(); if (e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) ride(); };
    const link = el.closest('a');
    const focus = () => link.matches(':focus-visible') && ride();
    addEventListener('pointermove', move, { passive: true });
    addEventListener('pointerdown', tap, { passive: true });
    document.documentElement.addEventListener('pointerleave', out);
    link?.addEventListener('focus', focus);
    return () => {
      removeEventListener('pointermove', move); removeEventListener('pointerdown', tap);
      document.documentElement.removeEventListener('pointerleave', out); link?.removeEventListener('focus', focus);
      cancelAnimationFrame(frame); clearTimeout(timer); clearTimeout(release);
    };
  }, [ref, reach, title]);
}

/** Logo and name together, everywhere the site introduces itself. `dark` is for brown backgrounds. */
export function Brand({ dark, sub, size = 'h-10', text, gap = 'gap-3', reach = 44, compact, className }) {
  const ref = useRef(null);
  useNear(ref, reach);
  return (
    <span ref={ref} className={cx('ck flex items-center', gap, className)} data-dark={dark ? '' : undefined}>
      <span aria-hidden className={cx('shrink-0 [&_svg]:h-full [&_svg]:w-auto', size)} dangerouslySetInnerHTML={{ __html: logo }} />
      {compact ? <span className="sr-only">{SITE}</span> : (
        <span className="min-w-0">
          <span className={cx('wide block font-semibold whitespace-nowrap', text)}><span className="sr-only">{SITE}</span><span aria-hidden>{[...SITE].map((l, i) => <i key={i} style={{ '--i': i }}>{l}</i>)}</span></span>
          {sub && <span className="block truncate text-xs opacity-75">{sub}</span>}
        </span>
      )}
    </span>
  );
}

/** A large heading whose letters move like those of the ChipKart name. */
export function Wave({ children, dark, reach = 44, className }) {
  const ref = useRef(null);
  useNear(ref, reach, true);
  let n = 0;
  return (
    <span ref={ref} className={cx('ck ck-title block', className)} data-dark={dark ? '' : undefined}>
      <span className="sr-only">{children}</span>
      <span aria-hidden>{children.split(' ').map((w, k) => <Fragment key={k}>{k > 0 && ' '}<b>{[...w].map((l) => <i key={n} style={{ '--i': n++ }}>{l}</i>)}</b></Fragment>)}</span>
    </span>
  );
}
