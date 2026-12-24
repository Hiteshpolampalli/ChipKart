import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Checks, Trash } from '@phosphor-icons/react';
import { useAuth } from '../lib/auth.jsx';
import { del, post, refresh, useApi, useMeta } from '../lib/api.js';
import { ago, isoDay, day, plusDays } from '../lib/format.js';
import { Button, Card, Empty, LiveBadge, Load, PageHead, Select, Tabs, cx, useUi } from '../components/ui.jsx';
import { NOTE_ICONS } from '../components/noteIcons.js';

export default function Notifications() {
  const q = useApi('/notifications');
  const meta = useMeta();
  const { live } = useAuth();
  const nav = useNavigate();
  const { attempt } = useUi();
  const [tab, setTab] = useState('all');
  const [type, setType] = useState('');
  const open = (n) => { if (!n.read) post('/notifications/read', { id: n.id }).then(refresh); if (n.link) nav(n.link); };
  const label = (d) => { const k = isoDay(new Date(d)); return k === isoDay() ? 'Today' : k === plusDays(isoDay(), -1) ? 'Yesterday' : day(k); };
  return (
    <>
      <PageHead sticker="notifications" badge={<LiveBadge live={live} />} title="Notifications" note={live ? 'New updates arrive without reloading.' : 'Reconnecting to live updates…'}>
        <Button icon={Trash} kind="quiet" onClick={() => attempt(() => del('/notifications'), 'Read notifications cleared').then(refresh)}>Clear read</Button>
        <Button icon={Checks} disabled={!q.data?.unread} onClick={() => attempt(() => post('/notifications/read', { all: true })).then(refresh)}>Mark all as read</Button>
      </PageHead>
      <Load q={q}>
        {({ rows, unread }) => {
          const types = [...new Set(rows.map((r) => r.type))];
          const list = rows.filter((n) => (tab === 'all' || !n.read) && (!type || n.type === type));
          return (
            <Card pad={false} className="max-w-4xl">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-4 pt-3"><Tabs className="border-0" value={tab} onChange={setTab} items={[{ value: 'all', label: 'All', count: rows.length }, { value: 'unread', label: 'Unread', count: unread }]} /><Select aria-label="Type" wrap="mb-3 w-64" value={type} onChange={(e) => setType(e.target.value)} placeholder="All types" options={types.map((t) => ({ value: t, label: meta?.notificationTypes[t] || t }))} /></div>
              {!list.length ? <Empty icon={Bell} title={tab === 'unread' ? 'You are up to date' : 'No notifications'}>Order, verification and stock updates will appear here.</Empty> : (
                <ul>
                  {list.map((n, i) => {
                    const Icon = NOTE_ICONS[n.type] || Bell;
                    const head = i === 0 || label(list[i - 1].created_at) !== label(n.created_at);
                    return (
                      <li key={n.id}>
                        {head && <p className="border-b border-line bg-well px-5 py-2 text-[13px] text-muted">{label(n.created_at)}</p>}
                        <div className="flex items-start gap-4 border-b border-line px-5 py-3.5 transition-colors hover:bg-well">
                          <Icon size={21} className={cx('mt-0.5 shrink-0', n.type === 'verify_rejected' || n.type === 'delay' ? 'text-bad' : n.type === 'verify_approved' ? 'text-ok' : 'text-soft')} />
                          <button type="button" onClick={() => open(n)} className="min-w-0 flex-1 rounded text-left"><span className={cx('block', !n.read && 'font-semibold')}>{n.title}</span>{n.body && <span className="mt-0.5 block max-w-[75ch] text-muted">{n.body}</span>}</button>
                          <span className="flex shrink-0 items-center gap-2.5 text-[13px] text-muted">{ago(n.created_at)}<button type="button" onClick={() => post('/notifications/read', { id: n.id, read: !n.read }).then(refresh)} title={n.read ? 'Mark as unread' : 'Mark as read'} aria-label={n.read ? 'Mark as unread' : 'Mark as read'} className="grid size-6 place-items-center rounded"><span className={cx('size-2.5 rounded-full border-2', n.read ? 'border-line-strong' : 'border-brown bg-brown')} /></button></span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          );
        }}
      </Load>
    </>
  );
}
