import { Plus, Trash } from '@phosphor-icons/react';
import { Button, Facts, IconButton } from './ui.jsx';
import { num } from '../lib/format.js';

/** Order specification rows, in the same order everywhere so people learn where to look. */
export function specFacts(o) {
  return [
    ['Brand', o.brand], ['Model number', o.model], ['Colour', o.colour], ['Dimensions', o.dimensions],
    ...o.specs.map((s) => [s.label, s.value]),
    ['Quantity', num(o.quantity)],
  ];
}
export const SpecFacts = ({ order, extra = [], className }) => <Facts className={className} rows={[...specFacts(order), ...extra]} />;

export const SPEC_HINTS = {
  'Development Boards': ['Microcontroller', 'Operating voltage', 'Clock speed', 'Memory', 'USB'], 'Microcontroller Boards': ['Core', 'Flash memory', 'Operating voltage', 'USB', 'Headers'],
  Displays: ['Size or characters', 'Backlight', 'Interface', 'Supply voltage'], Sensors: ['Range', 'Accuracy', 'Output', 'Supply voltage'], 'Smart Home': ['Channels', 'Connectivity', 'Input', 'Load rating'],
  'Power Supplies': ['Output', 'Input', 'Power', 'Protection'], 'Industrial Control': ['Inputs', 'Outputs', 'Supply voltage', 'Mounting', 'Ports'], 'Communication Modules': ['Bands', 'Antenna', 'Interface', 'Supply voltage'],
};
/** Editable label and value pairs. */
export function SpecRows({ rows, onChange, disabled, legend = 'Technical specifications' }) {
  const row = (i, c) => onChange(rows.map((r, n) => (n === i ? { ...r, ...c } : r)));
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-2 text-[13px] font-medium">{legend}</legend>
      <ul className="space-y-2">
        {rows.map((s, i) => (
          <li key={i} className="grid grid-cols-[1fr_1.6fr_auto] gap-2">
            <input aria-label={`Specification ${i + 1} name`} className="field h-9.5" placeholder="Operating voltage" value={s.label} onChange={(e) => row(i, { label: e.target.value })} />
            <input aria-label={`Specification ${i + 1} value`} className="field h-9.5" placeholder={s.label ? 'Value' : '5 V'} value={s.value} onChange={(e) => row(i, { value: e.target.value })} />
            <IconButton icon={Trash} label={`Remove specification ${i + 1}`} disabled={disabled} onClick={() => onChange(rows.filter((_, n) => n !== i))} />
          </li>
        ))}
      </ul>
      <Button size="sm" icon={Plus} className="mt-2" disabled={disabled} onClick={() => onChange([...rows, { label: '', value: '' }])}>Add specification</Button>
    </fieldset>
  );
}
