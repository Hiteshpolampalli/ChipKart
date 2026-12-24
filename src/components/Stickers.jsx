/*
 * One small sticker for each part of the site, drawn by hand as vectors in the colours of the ChipKart logo.
 * Every drawing is rendered twice: once in white and thicker (.cut), which makes the cut-out border, and once as it is.
 * The s-* classes move. Each one plays once when the page opens and again when the pointer reaches the page heading.
 */
const G = '#288147', LG = '#4aa873', Y = '#f0a832', R = '#cd7228', B = '#6e3e21', C = '#ffe7c9', W = '#fffdf8', D = '#4b2004', X = '#c2412d';

/** A thick line with an outline, for handles, cables and prongs. */
const Rod = ({ d, c, w = 4, className }) => <g className={className}><path className="rod" style={{ '--w': `${w + 10.8}px` }} d={d} stroke={D} strokeWidth={w + 4.4} fill="none" /><path d={d} stroke={c} strokeWidth={w} fill="none" /></g>;
const Dot = ({ x, y, r = 2.2, c = D }) => <circle cx={x} cy={y} r={r} fill={c} stroke="none" />;
const Line = ({ d, c = D, w = 2.4, className, ...p }) => <path d={d} stroke={c} strokeWidth={w} fill="none" className={className} {...p} />;
const Chip = ({ x, y, s = 10 }) => <g><Line c={Y} w={1.8} d={`M${x + s * 0.25} ${y - 2.6}v${s + 5.2}M${x + s * 0.75} ${y - 2.6}v${s + 5.2}M${x - 2.6} ${y + s * 0.25}h${s + 5.2}M${x - 2.6} ${y + s * 0.75}h${s + 5.2}`} /><rect x={x} y={y} width={s} height={s} rx="1.6" fill={D} stroke="none" /></g>;
const Spark = ({ x, y, r = 7, className, c = Y }) => <path className={className} style={{ transformOrigin: `${x}px ${y}px` }} d={`M${x} ${y - r}q${r * 0.18} ${r * 0.82} ${r} ${r}q${-r * 0.82} ${r * 0.18} ${-r} ${r}q${-r * 0.18} ${-r * 0.82} ${-r} ${-r}q${r * 0.82} ${-r * 0.18} ${r} ${-r}z`} fill={c} strokeWidth="2.2" />;

const teeth = Array.from({ length: 8 }, (_, i) => {
  const at = (r, a) => `${(32 + r * Math.cos(a)).toFixed(1)} ${(32 + r * Math.sin(a)).toFixed(1)}`;
  const a = (i * Math.PI) / 4;
  return `${i ? 'L' : 'M'}${at(17.5, a - 0.27)}L${at(24, a - 0.17)}L${at(24, a + 0.17)}L${at(17.5, a + 0.27)}`;
}).join('') + 'z';
const star = (x, y, r) => Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.48 : r;
  return `${i ? 'L' : 'M'}${(x + q * Math.cos(a)).toFixed(1)} ${(y + q * Math.sin(a)).toFixed(1)}`;
}).join('') + 'z';

const ART = {
  dashboard: (
    <>
      <circle cx="32" cy="33" r="23.5" fill={C} />
      <Line c={G} w={5.5} d="M17.6 38.2A15.3 15.3 0 0 1 24.4 19.7" /><Line c={Y} w={5.5} d="M28.5 18.1A15.3 15.3 0 0 1 38 18.9" /><Line c={X} w={5.5} d="M41.5 21A15.3 15.3 0 0 1 46.4 38.2" />
      <g className="s-needle" style={{ transformOrigin: '32px 35px' }}><Line w={3.6} d="M32 35L40.5 25.5" /></g><circle cx="32" cy="35" r="4" fill={R} />
      <Line d="M25.5 47.5h13" />
    </>
  ),
  orders: (
    <>
      <rect x="10" y="23" width="44" height="33" rx="4" fill={R} />
      <Dot x={24} y={38} r={2.6} /><Dot x={40} y={38} r={2.6} /><Line d="M27.5 43q4.5 4.6 9 0" />
      <g className="s-lid" style={{ transformOrigin: '8px 24px' }}><rect x="6.5" y="13" width="51" height="12.5" rx="3.5" fill="#e08f49" /><path d="M27 13h10v12.5H27z" fill={Y} /></g>
    </>
  ),
  specifications: (
    <>
      <rect x="11" y="10" width="42" height="48" rx="6" fill={R} /><rect x="17" y="17" width="30" height="35" rx="2.5" fill={W} />
      <rect x="23" y="5.5" width="18" height="10" rx="3.5" fill={Y} />
      {[26, 35, 44].map((y, i) => <g key={y}><Line className="s-draw" pathLength="1" style={{ animationDelay: `${0.25 + i * 0.16}s` }} c={G} w={3.2} d={`M21.5 ${y}l2.7 2.8 4.6-5.4`} /><Line d={`M34 ${y + 0.5}h8`} /></g>)}
    </>
  ),
  verification: (
    <>
      <g transform="rotate(-6 29 31)"><rect x="8" y="8" width="42" height="46" rx="4" fill={W} /><rect x="13.5" y="13.5" width="31" height="27" rx="2" fill={G} /><Chip x={22} y={20} s={14} /></g>
      <g className="s-stamp" style={{ transformOrigin: '46px 45px' }}><circle cx="46" cy="45" r="12" fill={Y} /><Line w={3.6} d="M40.5 45.2l4 4.2 7.2-8.4" /></g>
    </>
  ),
  mismatch: (
    <>
      <g className="s-left"><Rod d="M22 28h9M22 40h9" c={Y} w={2.6} /><rect x="5" y="21" width="19" height="26" rx="5" fill={R} /><Line d="M11.5 28.5v11" /></g>
      <g className="s-right"><rect x="40" y="19" width="19" height="30" rx="5" fill={G} /><Dot x={46.5} y={26.5} r={2.5} /><Dot x={46.5} y={34} r={2.5} /><Dot x={46.5} y={41.5} r={2.5} /></g>
      <path className="s-pop" style={{ transformOrigin: '33px 14px' }} d="M36 4l-10 12h6l-3 9 11-13h-6.5z" fill={Y} />
    </>
  ),
  products: (
    <>
      <rect x="10.5" y="24" width="43" height="33" rx="3" fill={C} /><rect x="15.5" y="34" width="18" height="15" rx="2" fill={G} /><Chip x={20.5} y={37.5} s={8} /><path d="M38.5 57V36.5q0-2 2-2h6q2 0 2 2V57z" fill={R} /><Dot x={42} y={46.5} r={1.5} />
      <g className="s-awning" style={{ transformOrigin: '32px 9px' }}>
        <path d="M11 9h42l5 15.5a5.2 5.2 0 0 1-10.4 0a5.2 5.2 0 0 1-10.4 0a5.2 5.2 0 0 1-10.4 0a5.2 5.2 0 0 1-10.4 0a5.2 5.2 0 0 1-10.4 0z" fill={Y} />
        <path d="M19.4 9h8.4l-1 15.5a5.2 5.2 0 0 1-10.4 0zM36.2 9h8.4l3 15.5a5.2 5.2 0 0 1-10.4 0z" fill={X} />
      </g>
    </>
  ),
  inventory: (
    <>
      <rect x="8" y="7" width="48" height="50" rx="5" fill={B} />
      {[[13, 12, Y], [33.5, 12, C], [13, 26, C], [13, 40, G], [33.5, 40, Y]].map(([x, y, c]) => <g key={x + ' ' + y}><rect x={x} y={y} width="17.5" height="11" rx="2" fill={c} /><Line d={`M${x + 6} ${y + 5.5}h5.5`} /></g>)}
      <g className="s-drawer" style={{ transformOrigin: '42px 31px' }}><rect x="33.5" y="26" width="17.5" height="11" rx="2" fill={R} /><Line d="M39.5 31.5h5.5" /></g>
    </>
  ),
  production: (
    <>
      <rect x="6" y="41" width="52" height="16" rx="4" fill={G} /><Line c={LG} w={2} d="M36 52.5h8l4-5h5" /><g transform="translate(12 44)"><Chip x={3} y={2} s={7} /></g>
      <g className="s-iron" style={{ transformOrigin: '56px 8px' }}><Rod d="M32.5 38.5L42.5 26.5" c={C} w={2} /><Rod d="M44 24.5L54 12" c={R} w={7} /><Line d="M45.5 27.5l-6-4.8" w={3} /></g>
      <Spark x={29} y={34} r={9} className="s-spark" />
    </>
  ),
  customers: (
    <>
      <Rod d="M22 25v-6a10 10 0 0 1 20 0v6" c={Y} w={2.4} />
      <g className="s-hop"><path d="M13.5 22h37l4 31.5a4 4 0 0 1-4 4.5h-37a4 4 0 0 1-4-4.5z" fill={R} /><Dot x={25} y={36} r={3} /><Dot x={39} y={36} r={3} /><Dot x={20} y={42} r={1.9} c={Y} /><Dot x={44} y={42} r={1.9} c={Y} /><Line d="M27 43q5 5.5 10 0" /></g>
    </>
  ),
  employees: (
    <g className="s-swing" style={{ transformOrigin: '32px 2px' }}>
      <Rod d="M20.5 4L32 18 43.5 4" c={G} w={3.4} /><rect x="13" y="20" width="38" height="38" rx="6" fill={W} /><rect x="27.5" y="14.5" width="9" height="9" rx="2.5" fill={Y} />
      <circle cx="32" cy="36" r="8.5" fill="#f4c391" /><path d="M23.5 35c0-11 17-11 17 0-3 0-6-1.5-7.5-4-2 2.5-6 4-9.5 4z" fill={B} strokeWidth="2" /><Line w={2} d="M29.5 39.5q2.5 2.2 5 0" />
      <Line c={R} w={3} d="M22 51.5h20" />
    </g>
  ),
  invoices: (
    <g className="s-print" style={{ transformOrigin: '32px 6px' }}>
      <path d="M13 6h38v52l-6.33-5-6.33 5L32 53l-6.33 5-6.33-5L13 58z" fill={W} />
      <Line c={G} w={3.4} d="M23.5 14.5h17M23.5 21.5h17M27.5 14.5c10.5 0 10.5 14 0 14h-3.5l12 11" /><Line d="M21 46h11M38 46h5" />
    </g>
  ),
  analytics: (
    <>
      <rect x="6" y="8" width="52" height="48" rx="6" fill={C} />
      <rect className="s-bar" x="13.5" y="35" width="9" height="13" rx="1.5" fill={Y} style={{ transformOrigin: '18px 48px' }} /><rect className="s-bar" x="27.5" y="27" width="9" height="21" rx="1.5" fill={R} style={{ transformOrigin: '32px 48px', animationDelay: '.32s' }} /><rect className="s-bar" x="41.5" y="17" width="9" height="31" rx="1.5" fill={G} style={{ transformOrigin: '46px 48px', animationDelay: '.46s' }} />
      <Line c={X} w={3} pathLength="1" className="s-draw" style={{ animationDelay: '.6s' }} d="M13.5 25l9-7 7 3 7-7" />
    </>
  ),
  notifications: (
    <>
      <Line w={3} c={R} className="s-wave" d="M10.5 17q-4.5 7-1 15M53.5 17q4.5 7 1 15" />
      <g className="s-ring" style={{ transformOrigin: '32px 8px' }}><path d="M25 47a7 7 0 0 0 14 0z" fill={R} /><circle cx="32" cy="9.5" r="3.6" fill={R} /><path d="M32 11c-9 0-14.5 6.5-14.5 15.5v11.5l-5 7.5a1.3 1.3 0 0 0 1 2h37a1.3 1.3 0 0 0 1-2l-5-7.5V26.5C46.5 17.5 41 11 32 11z" fill={Y} /><Line c={W} w={2.8} d="M24 27q0-7 5-9" /></g>
    </>
  ),
  deadlines: (
    <>
      <rect x="7" y="11" width="44" height="43" rx="6" fill={W} /><path d="M7 25v-8a6 6 0 0 1 6-6h32a6 6 0 0 1 6 6v8z" fill={X} /><Line w={3.4} d="M18.5 6.5v9M39.5 6.5v9" />
      {[[16, 33], [25, 33], [34, 33], [16, 42], [25, 42]].map(([x, y]) => <Dot key={x + ' ' + y} x={x} y={y} r={2.3} c={R} />)}
      <circle cx="46" cy="45" r="13" fill={Y} /><Line d="M46 45l4.5 2.5" w={3} /><g className="s-hand" style={{ transformOrigin: '46px 45px' }}><Line d="M46 45v-7.5" w={3} /></g>
    </>
  ),
  feedback: (
    <>
      <path d="M13 8h38a7 7 0 0 1 7 7v23a7 7 0 0 1-7 7H33L20 57V45h-7a7 7 0 0 1-7-7V15a7 7 0 0 1 7-7z" fill={G} />
      <path className="s-star" style={{ transformOrigin: '32px 27px' }} d={star(32, 27, 13)} fill={Y} />
    </>
  ),
  settings: (
    <>
      <g className="s-gear" style={{ transformOrigin: '32px 32px' }}><path d={teeth} fill={R} strokeWidth="3" /></g>
      <circle cx="32" cy="32" r="11.5" fill={C} /><Chip x={27.5} y={27.5} s={9} />
    </>
  ),
  order: (
    <g className="s-drive">
      <rect x="25" y="8" width="20" height="18" rx="3" fill={G} /><Dot x={31} y={15} r={2} /><Dot x={39} y={15} r={2} /><Line w={2} d="M32.5 18.5q2.5 2.4 5 0" />
      <Line w={5} d="M6 13h7.5l7 28.5h28" /><path d="M16 24h41l-5.5 17H20.3z" fill={R} />
      <g className="s-wheel" style={{ transformOrigin: '25px 51px' }}><circle cx="25" cy="51" r="5.5" fill={B} /><Line c={C} w={2} d="M25 48.5v5" /></g><g className="s-wheel" style={{ transformOrigin: '46px 51px' }}><circle cx="46" cy="51" r="5.5" fill={B} /><Line c={C} w={2} d="M46 48.5v5" /></g>
      <g className="s-pop" style={{ transformOrigin: '51px 14px' }}><circle cx="51" cy="14" r="8.5" fill={Y} /><Line w={3} d="M51 10v8M47 14h8" /></g>
    </g>
  ),
  track: (
    <g className="s-drive">
      <Line c={R} w={3} className="s-wave" d="M3 23h-5M3 31h-8" />
      <path d="M38 23h10.5q1.5 0 2.5 1.3l7 9.2q1 1.3 1 2.8V46H38z" fill={Y} /><path d="M43.5 28h4.5l5 7h-9.5z" fill={W} strokeWidth="2.2" />
      <rect x="6" y="13" width="33" height="33" rx="4" fill={R} /><Dot x={17} y={26} r={2.5} /><Dot x={28} y={26} r={2.5} /><Line d="M19 31.5q3.5 3.5 7 0" />
      <g className="s-wheel" style={{ transformOrigin: '17px 47px' }}><circle cx="17" cy="47" r="7" fill={B} /><Line c={C} w={2.4} d="M17 43.8v6.4" /></g><g className="s-wheel" style={{ transformOrigin: '48px 47px' }}><circle cx="48" cy="47" r="7" fill={B} /><Line c={C} w={2.4} d="M48 43.8v6.4" /></g>
    </g>
  ),
  upload: (
    <>
      <path d="M21 20l4.5-9h13l4.5 9z" fill={Y} /><rect x="5" y="18" width="54" height="37" rx="7" fill={R} /><Line c={C} w={3} d="M11.5 26h5" />
      <circle cx="32" cy="37" r="13" fill={C} /><circle className="s-lens" style={{ transformOrigin: '32px 37px' }} cx="32" cy="37" r="7.5" fill={G} /><Line c={W} w={2.4} d="M29 36q.6-2.8 3-3" />
      <Spark x={52} y={14} r={9} className="s-spark" />
    </>
  ),
};
export const STICKERS = Object.keys(ART);

/** Starts the drawings inside an element again. */
export const replay = (e) => e.currentTarget.getAnimations({ subtree: true }).forEach((a) => { if (a.animationName?.startsWith('s-')) { a.currentTime = 0; a.play(); } });

export function Sticker({ name, className }) {
  const art = ART[name];
  return (
    <svg viewBox="-3 -1 70 66" className={`stk shrink-0 overflow-visible ${className || ''}`} fill="none" stroke={D} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <g className="cut">{art}</g>{art}
    </svg>
  );
}
