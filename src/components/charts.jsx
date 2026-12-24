import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { num } from '../lib/format.js';
import { cx } from './ui.jsx';

const axis = { tick: { fill: 'var(--muted)', fontSize: 12 }, tickLine: false, axisLine: false };

function Tip({ active, payload, label, format }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line-strong bg-card px-3 py-2 text-[13px] shadow-lg">
      <p className="mb-1 font-semibold">{label ?? payload[0].name}</p>
      {payload.filter((p) => p.value != null).map((p) => <p key={p.name} className="flex items-center gap-2"><span className="size-2.5 rounded-[3px]" style={{ background: p.payload.fill || p.color }} /><span className="text-muted">{p.name}</span><span className="ml-auto pl-3 font-medium">{(format || num)(p.value)}</span></p>)}
    </div>
  );
}
export function Legend({ items, className }) {
  return <ul className={cx('flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted', className)}>{items.map(([label, color]) => <li key={label} className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: color }} />{label}</li>)}</ul>;
}
/** Grouped or stacked bars. series: [{ key, name, color, stack? }] */
export function Bars({ data, series, height = 230, format, x = 'label', tick }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 6, right: 0, left: -14, bottom: 0 }} barGap={3} barCategoryGap="26%">
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey={x} {...axis} /><YAxis {...axis} width={48} allowDecimals={false} tickFormatter={tick} />
        <Tooltip cursor={{ fill: 'var(--beige)', opacity: 0.35 }} content={<Tip format={format} />} />
        {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} stackId={s.stack} maxBarSize={34} radius={s.stack && i < series.length - 1 ? 0 : [4, 4, 0, 0]} isAnimationActive={false} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}
export function AreaLine({ data, area, line, height = 230, format, tick }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 6, right: 6, left: -6, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="label" {...axis} padding={{ left: 14, right: 14 }} /><YAxis {...axis} width={56} tickFormatter={tick} />
        <Tooltip cursor={{ stroke: 'var(--line-strong)' }} content={<Tip format={format} />} />
        {area && <Area dataKey={area.key} name={area.name} type="linear" stroke={area.color} strokeWidth={2} fill={area.color} fillOpacity={0.18} dot={{ r: 3, fill: area.color, strokeWidth: 0 }} connectNulls isAnimationActive={false} />}
        {line && <Line dataKey={line.key} name={line.name} type="linear" stroke={line.color} strokeWidth={2.4} dot={{ r: 3.5, fill: 'var(--card)', stroke: line.color, strokeWidth: 2 }} connectNulls isAnimationActive={false} />}
      </ComposedChart>
    </ResponsiveContainer>
  );
}
/** Horizontal ranking bars drawn in HTML so long names stay readable. */
export function Rank({ rows, format = num, empty = 'No data yet.' }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  if (!rows.length) return <p className="py-8 text-center text-muted">{empty}</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.name}>
          <div className="mb-1 flex items-baseline justify-between gap-3"><span className="min-w-0 truncate">{r.name}</span><span className="shrink-0 font-medium">{format(r.value)}{r.note && <span className="ml-1.5 font-normal text-muted">{r.note}</span>}</span></div>
          <span className="block h-2 rounded-full bg-beige/60"><span className="block h-full rounded-full" style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, background: r.color || 'var(--c1)' }} /></span>
        </li>
      ))}
    </ul>
  );
}
