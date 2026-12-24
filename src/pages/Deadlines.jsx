import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, CalendarDots, CaretLeft, CaretRight, Check, Timer, Warning } from '@phosphor-icons/react';
import { useApi, useMeta } from '../lib/api.js';
import { day, isoDay, plural } from '../lib/format.js';
import { Button, Card, CardHead, HeadBadge, IconButton, Load, PageHead, cx } from '../components/ui.jsx';
import { DEADLINE_KIND, DeadlineList } from '../components/bits.jsx';

const DOT = { delivery: 'bg-[var(--c1)]', production: 'bg-[var(--c2)]', approval: 'bg-warn', spec: 'bg-[var(--c4)]' };
export default function Deadlines() {
  const q = useApi('/deadlines');
  const missed = q.data?.filter((d) => d.late).length;
  const lead = useMeta()?.workflow.reminderDays;
  const [month, setMonth] = useState(() => isoDay().slice(0, 7));
  const [pick, setPick] = useState(null);
  const [off, setOff] = useState([]);
  const first = new Date(`${month}-01T12:00:00`);
  const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0, 12);
  const cells = Array.from({ length: Math.ceil((((first.getDay() + 6) % 7) + last.getDate()) / 7) * 7 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return isoDay(d); });
  const shift = (n) => { const d = new Date(first); d.setMonth(d.getMonth() + n); setMonth(isoDay(d).slice(0, 7)); setPick(null); };
  return (
    <>
      <PageHead sticker="deadlines" badge={missed != null && (missed ? <HeadBadge tone="bad" icon={Warning}>{missed} overdue</HeadBadge> : <HeadBadge tone="ok" icon={Check}>Nothing late</HeadBadge>)} title="Deadlines" note={lead != null && `Automatic reminders go out ${lead === 0 ? 'on the day' : `${plural(lead, 'day')} before`} a delivery is due, and again if it is missed.`} />
      <Load q={q}>
        {(all) => {
          const rows = all.filter((d) => !off.includes(d.kind));
          const late = rows.filter((d) => d.late), next = rows.filter((d) => !d.late);
          const chosen = pick && rows.filter((d) => d.date === pick);
          return (
            <div className="grid grid-cols-12 items-start gap-5">
              <Card className="col-span-12 xl:col-span-8" pad={false}>
                <div className="flex flex-wrap items-center gap-3 p-4">
                  <h2 className="mr-auto text-lg">{first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</h2>
                  <div className="flex flex-wrap gap-1.5">{Object.entries(DEADLINE_KIND).map(([k, l]) => <button key={k} type="button" aria-pressed={!off.includes(k)} onClick={() => setOff((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]))} className={cx('flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[13px] transition-opacity', off.includes(k) && 'opacity-45 line-through')}><span className={cx('size-2 rounded-full', DOT[k])} />{l}</button>)}</div>
                  <div className="flex items-center"><IconButton icon={CaretLeft} label="Previous month" onClick={() => shift(-1)} /><Button size="sm" onClick={() => { setMonth(isoDay().slice(0, 7)); setPick(isoDay()); }}>Today</Button><IconButton icon={CaretRight} label="Next month" onClick={() => shift(1)} /></div>
                </div>
                <div className="grid grid-cols-7 border-t border-line text-center text-[13px] text-muted">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d} className="py-2">{d}</span>)}</div>
                <div className="grid grid-cols-7">
                  {cells.map((c, i) => {
                    const ev = rows.filter((d) => d.date === c), here = c.startsWith(month), today = c === isoDay();
                    return (
                      <button key={c} type="button" onClick={() => setPick(pick === c ? null : c)} aria-pressed={pick === c} aria-label={`${day(c)}, ${plural(ev.length, 'deadline')}`}
                        className={cx('flex min-h-16 flex-col items-stretch gap-1 border-t border-line p-1.5 text-left align-top transition-colors hover:bg-well sm:min-h-28 sm:p-2', i % 7 && 'border-l', !here && 'bg-well/60 text-muted', pick === c && 'bg-beige/60 hover:bg-beige/60')}>
                        <span className={cx('grid size-6 place-items-center rounded-full text-[13px]', today && 'bg-brown font-semibold text-on-brown')}>{Number(c.slice(8))}</span>
                        <span className="hidden space-y-1 sm:block">{ev.slice(0, 3).map((d) => <span key={d.order_id + d.kind} className={cx('flex items-center gap-1.5 text-xs', d.late && 'text-bad')}><span className={cx('size-1.5 shrink-0 rounded-full', d.late ? 'bg-bad' : DOT[d.kind])} /><span className="truncate">{d.product}</span></span>)}{ev.length > 3 && <span className="block text-xs text-muted">{ev.length - 3} more</span>}</span>
                        <span className="flex gap-1 sm:hidden">{ev.slice(0, 4).map((d) => <span key={d.order_id + d.kind} className={cx('size-1.5 rounded-full', d.late ? 'bg-bad' : DOT[d.kind])} />)}</span>
                      </button>
                    );
                  })}
                </div>
              </Card>
              <div className="col-span-12 space-y-5 xl:col-span-4">
                {pick && <Card><CardHead icon={CalendarCheck} title={day(pick)} action={<button type="button" onClick={() => setPick(null)} className="rounded text-[13px] text-muted hover:text-ink">Clear</button>} />{chosen.length ? <DeadlineList rows={chosen} /> : <p className="text-muted">Nothing is due on this day.</p>}</Card>}
                {late.length > 0 && <Card tone="bad"><CardHead icon={Timer} title={`Overdue (${late.length})`} /><DeadlineList rows={late} /></Card>}
                <Card><CardHead icon={CalendarDots} title="Coming up" action={<Link to="/orders?view=open&sort=due_date&dir=asc" className="rounded text-[13px] font-medium underline decoration-line-strong underline-offset-4">All open orders</Link>} /><DeadlineList rows={next.slice(0, 12)} empty="No open deadlines." /></Card>
              </div>
            </div>
          );
        }}
      </Load>
    </>
  );
}
