import { useSearchParams } from 'react-router-dom';
import { Check, CheckCircle, Warning } from '@phosphor-icons/react';
import { useApi } from '../lib/api.js';
import { Card, Empty, HeadBadge, Load, PageHead, Select, Tabs } from '../components/ui.jsx';
import { MismatchRow, SOURCES } from '../components/Mismatch.jsx';

export default function Mismatches() {
  const q = useApi('/mismatches');
  const open = q.data?.open.length;
  const [p, setP] = useSearchParams();
  const tab = p.get('tab') === 'settled' ? 'settled' : 'open', source = SOURCES[p.get('source')] ? p.get('source') : '';
  const set = (k, v) => setP((prev) => { const n = new URLSearchParams(prev); v ? n.set(k, v) : n.delete(k); return n; }, { replace: true });
  return (
    <>
      <PageHead sticker="mismatch" badge={open != null && (open ? <HeadBadge tone="bad" icon={Warning}>{open} open</HeadBadge> : <HeadBadge tone="ok" icon={Check}>Everything matches</HeadBadge>)} title="Mismatch alerts" note="Reported when a customer corrects a specification or refuses a product, or when the wrong component is on the shelf." />
      <Load q={q}>
        {(d) => {
          const rows = d[tab].filter((m) => !source || m.source === source);
          return (
            <>
              <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-line">
                <Tabs className="border-b-0" value={tab} onChange={(t) => set('tab', t === 'open' ? '' : t)} items={[{ value: 'open', label: 'Open', count: d.open.length }, { value: 'settled', label: 'Settled', count: d.settledTotal }]} />
                <Select wrap="mb-2.5 w-52" aria-label="Kind of mismatch" value={source} onChange={(e) => set('source', e.target.value)} placeholder="All kinds" options={Object.entries(SOURCES).map(([value, s]) => ({ value, label: s.label }))} />
              </div>
              <Card pad={false}>
                {rows.length ? <ul className="divide-y divide-line">{rows.map((m) => <MismatchRow key={m.id} m={m} />)}</ul>
                  : <Empty icon={CheckCircle} title={tab === 'open' ? 'No open mismatches' : 'Nothing settled yet'}>{tab === 'open' ? 'Every order matches what its customer asked for, as far as anyone has reported.' : 'Mismatches move here once they are corrected.'}</Empty>}
              </Card>
              {tab === 'settled' && d.settledTotal > d.settled.length && <p className="mt-3 text-[13px] text-muted">Showing the {d.settled.length} most recent of {d.settledTotal}.</p>}
            </>
          );
        }}
      </Load>
    </>
  );
}
