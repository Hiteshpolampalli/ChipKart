import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowsOutSimple, CaretLeft, CaretRight, MagnifyingGlassMinus, MagnifyingGlassPlus, X } from '@phosphor-icons/react';
import { cx } from './ui.jsx';

/** Product photo with a magnifier that follows the pointer, a thumbnail strip, and a full-screen view. */
export function PhotoViewer({ photos, alt, spec, className, frame = 'aspect-[4/3]' }) {
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(false);
  const [lens, setLens] = useState(null);
  const p = photos[Math.min(i, photos.length - 1)];
  if (!p) return null;
  const track = (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    setLens({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
  };
  return (
    <div className={className}>
      <button type="button" onClick={() => setOpen(true)} onPointerMove={track} onPointerLeave={() => setLens(null)} aria-label="Enlarge photograph" className={cx('group relative block w-full cursor-zoom-in overflow-hidden rounded-xl border border-line bg-white', frame)}>
        <img src={p.url} alt={p.caption || alt} className="size-full object-contain transition-transform duration-200 ease-out" style={lens ? { transform: 'scale(2.4)', transformOrigin: `${lens.x}% ${lens.y}%` } : undefined} />
        <span className="absolute right-3 bottom-3 flex items-center gap-1.5 rounded-lg bg-[#302820]/85 px-2.5 py-1.5 text-[13px] font-medium text-white"><ArrowsOutSimple size={15} />Enlarge</span>
      </button>
      <div className="mt-2 flex items-start justify-between gap-3">
        <p className="min-h-5 text-[13px] text-muted">{p.caption}</p>
        {photos.length > 1 && <p className="shrink-0 text-[13px] text-muted">{i + 1} of {photos.length}</p>}
      </div>
      {photos.length > 1 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {photos.map((x, n) => (
            <li key={x.id}><button type="button" onClick={() => setI(n)} aria-label={`Photo ${n + 1}${x.caption ? `: ${x.caption}` : ''}`} aria-pressed={n === i} className={cx('block h-14 w-18 overflow-hidden rounded-lg border-2 bg-white transition-colors', n === i ? 'border-brown' : 'border-transparent opacity-75 hover:opacity-100')}><img src={x.thumb} alt="" className="size-full object-cover" /></button></li>
          ))}
        </ul>
      )}
      {open && <Lightbox photos={photos} index={i} setIndex={setI} alt={alt} spec={spec} onClose={() => setOpen(false)} />}
    </div>
  );
}

export function Lightbox({ photos, index, setIndex, alt, spec, onClose }) {
  const ref = useRef(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef(null);
  const p = photos[index];
  const step = useCallback((d) => { setIndex((index + d + photos.length) % photos.length); setZoom(1); setPos({ x: 0, y: 0 }); }, [index, photos.length, setIndex]);
  const to = (z) => { const v = Math.min(6, Math.max(1, z)); setZoom(v); if (v === 1) setPos({ x: 0, y: 0 }); };
  useEffect(() => { ref.current.showModal(); }, []);
  const onKey = (e) => {
    if (e.key === 'ArrowRight' && photos.length > 1) step(1);
    if (e.key === 'ArrowLeft' && photos.length > 1) step(-1);
    if (e.key === '+' || e.key === '=') to(zoom * 1.4);
    if (e.key === '-') to(zoom / 1.4);
  };
  const tool = 'grid size-10 place-items-center rounded-lg text-white/85 transition-colors hover:bg-white/15 hover:text-white disabled:opacity-40';
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} onKeyDown={onKey} aria-label="Product photograph" className="h-dvh max-h-none w-screen max-w-none bg-[#1f1712] text-white">
      <div className="flex h-full flex-col lg:flex-row">
        <div className="relative min-h-0 flex-1 touch-none overflow-hidden select-none"
          onWheel={(e) => to(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))}
          onPointerDown={(e) => { if (zoom > 1) { drag.current = { x: e.clientX - pos.x, y: e.clientY - pos.y }; e.currentTarget.setPointerCapture(e.pointerId); } }}
          onPointerMove={(e) => drag.current && setPos({ x: e.clientX - drag.current.x, y: e.clientY - drag.current.y })}
          onPointerUp={() => { drag.current = null; }}
          onDoubleClick={() => to(zoom > 1 ? 1 : 2.5)}>
          <img src={p.url} alt={p.caption || alt} draggable={false} className={cx('size-full object-contain', zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in', !drag.current && 'transition-transform duration-150')} style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${zoom})` }} />
        </div>
        {spec && (
          <aside className="scroll-slim max-h-[34dvh] shrink-0 overflow-y-auto bg-[#F5F0E8] p-5 text-[#302820] lg:max-h-none lg:w-88 lg:pt-18">
            <p className="font-semibold">What was ordered</p>
            <dl className="mt-3 divide-y divide-[#dccfba]">{spec.filter(([, v]) => v).map(([k, v]) => <div key={k} className="py-2"><dt className="text-[13px] text-[#6E5C4E]">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
          </aside>
        )}
      </div>
      <div className="absolute top-3 left-3 flex items-center gap-1 rounded-xl bg-[#302820]/80 p-1">
        <button type="button" className={tool} aria-label="Zoom out" disabled={zoom <= 1} onClick={() => to(zoom / 1.5)}><MagnifyingGlassMinus size={20} /></button>
        <span className="w-12 text-center text-[13px]">{Math.round(zoom * 100)}%</span>
        <button type="button" className={tool} aria-label="Zoom in" disabled={zoom >= 6} onClick={() => to(zoom * 1.5)}><MagnifyingGlassPlus size={20} /></button>
        {photos.length > 1 && <><button type="button" className={tool} aria-label="Previous photo" onClick={() => step(-1)}><CaretLeft size={20} /></button><span className="text-[13px]">{index + 1} / {photos.length}</span><button type="button" className={tool} aria-label="Next photo" onClick={() => step(1)}><CaretRight size={20} /></button></>}
      </div>
      <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 grid size-11 place-items-center rounded-xl bg-[#302820] text-white transition-colors hover:bg-[#49372B]"><X size={21} /></button>
    </dialog>
  );
}
