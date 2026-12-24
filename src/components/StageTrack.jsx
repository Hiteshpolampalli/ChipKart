import { Check, LockSimple, X } from '@phosphor-icons/react';
import { useAuth } from '../lib/auth.jsx';
import { STAGE_LABELS } from '../lib/format.js';
import { cx } from './ui.jsx';

/**
 * The order drawn as a circuit trace: a pad per stage, joined by copper.
 * Stages two and six are the customer's gates. They are the square pads, and the trace after each one stays open until the customer agrees.
 */
export function StageTrack({ stage, spec, verification, progress, vertical }) {
  const mine = useAuth().user.role === 'customer';
  const waiting = mine ? 'Waiting for you' : 'Waiting for the customer';
  const gateOpen = verification === 'approved' || stage > 6;
  return (
    <ol className={cx('grid', vertical ? 'grid-cols-1' : 'lg:grid-cols-9')} aria-label="Order progress">
      {STAGE_LABELS.map((label, i) => {
        const n = i + 1;
        // An ordered value changed after the customer confirmed: the first gate is open again although work went on.
        const again = n === 2 && stage > 2 && stage < 7 && !!spec && spec !== 'confirmed';
        const done = (n < stage && !again) || stage === 9 || (n === 6 && verification === 'approved');
        const now = n === stage && !done;
        const gate = n === 6 || n === 2;
        const bad = (now || again) && (n === 6 ? verification === 'rejected' : n === 2 && spec === 'changes');
        const wait = gate && (now || again) && !bad && (n === 6 || spec === 'pending' || again);
        const locked = !gateOpen && n > 6;
        const open = (n >= 6 && !gateOpen) || (n === 2 && stage <= 2);
        const sub = n === 2 ? (now || again ? { pending: waiting, changes: 'Corrections requested', none: mine ? 'We are preparing it' : again ? 'To be confirmed again' : 'Not sent yet' }[spec] : null) : gate ? { pending: waiting, rejected: 'Rejected, needs correction', modification: 'Changes requested', approved: mine ? 'Approved by you' : 'Approved by the customer' }[verification] : n === 4 && now ? `${progress ?? 0}% built` : now ? 'Current stage' : null;
        return (
          <li key={label} aria-current={now ? 'step' : undefined} className={cx('relative flex gap-3.5 pb-5 last:pb-0', !vertical && 'lg:flex-col lg:items-center lg:gap-3 lg:pb-0')}>
            {n < 9 && <span aria-hidden className={cx('absolute top-7 bottom-0 left-[13px] w-[3px]', !vertical && 'lg:top-[12.5px] lg:right-[calc(-50%+14px)] lg:bottom-auto lg:left-[calc(50%+14px)] lg:h-[3px] lg:w-auto', n < stage ? 'bg-brown' : 'bg-beige', open && '!bg-transparent border-dashed border-line-strong', open && (vertical ? 'border-l-2' : 'border-l-2 lg:border-t-2 lg:border-l-0'))} />}
            <span className={cx('relative z-10 grid size-7 shrink-0 place-items-center border-2 transition-colors', gate ? 'rounded-md' : 'rounded-full',
              done ? 'border-brown bg-brown text-on-brown' : bad ? 'border-bad bg-bad-bg text-bad' : wait ? 'border-warn bg-warn-bg text-warn' : now ? 'border-brown bg-card' : 'border-line-strong bg-card text-soft')}>
              {done ? <Check size={14} weight="bold" /> : bad ? <X size={14} weight="bold" /> : locked && n === 7 ? <LockSimple size={13} /> : now || again ? <span className="pulse size-2.5 rounded-full bg-current" /> : <span className="text-xs">{n}</span>}
            </span>
            <span className={cx('min-w-0 pt-0.5', !vertical && 'lg:px-1 lg:pt-0 lg:text-center')}>
              <span className={cx('block text-[13px] leading-[1.35]', now ? 'font-semibold' : done ? '' : 'text-muted')}>{label}</span>
              {sub && <span className={cx('mt-0.5 block text-xs', bad ? 'text-bad' : wait ? 'text-warn' : 'text-muted')}>{sub}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
