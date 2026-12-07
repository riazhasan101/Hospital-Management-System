import { Link, useParams } from 'react-router-dom';
import { useStore, useL, testOf } from '../store.js';

// Interleaved 2 of 5: digits only, even count. Each digit is five elements, two of them wide.
const ITF = ['nnwwn', 'wnnnw', 'nwnnw', 'wwnnn', 'nnwnw', 'wnwnn', 'nwwnn', 'nnnww', 'wnnwn', 'nwnwn'];

export function Barcode({ value, height = 44, unit = 1.6 }) {
  const digits = String(value).replace(/\D/g, '');
  const code = digits.length % 2 ? '0' + digits : digits;
  const w = (c) => (c === 'w' ? 3 : 1) * unit;
  const bars = []; // [x, width]
  let x = 10 * unit; // quiet zone
  const push = (width, isBar) => { if (isBar) bars.push([x, width]); x += width; };
  [1, 1, 1, 1].forEach((n, i) => push(n * unit, i % 2 === 0)); // start: narrow bar, space, bar, space
  for (let i = 0; i < code.length; i += 2) {
    const a = ITF[+code[i]], b = ITF[+code[i + 1]];
    for (let k = 0; k < 5; k++) { push(w(a[k]), true); push(w(b[k]), false); }
  }
  push(3 * unit, true); push(unit, false); push(unit, true); // stop: wide bar, space, narrow bar
  const total = x + 10 * unit;
  return (
    <svg width={total} height={height} viewBox={`0 0 ${total} ${height}`} role="img" aria-label={`Barcode ${code}`}>
      <rect width={total} height={height} fill="#fff" />
      {bars.map(([bx, bw], i) => <rect key={i} x={bx} y="0" width={bw} height={height} fill="#000" />)}
    </svg>
  );
}

/** One sticker per sample tube. Set the label size in the printer driver (default layout 50 × 25 mm). */
export default function Labels() {
  const { id } = useParams();
  const s = useStore();
  const L = useL();
  const x = s.dx.find((d) => d.id === id);
  if (!x) return <div className="doc-wrap"><div className="doc-tools"><Link className="btn o" to="/app/tests">← {L('Back', 'ফিরে যান')}</Link> {L('Invoice not found.', 'ইনভয়েস পাওয়া যায়নি।')}</div></div>;
  const items = x.items.filter((i) => testOf(i).sample);
  return (
    <div className="doc-wrap">
      <div className="doc-tools no-print">
        <Link className="btn o" to="/app/tests">← {L('Back', 'ফিরে যান')}</Link>
        <button className="btn g" onClick={() => window.print()}>🖨 {L('Print labels', 'লেবেল প্রিন্ট')}</button>
        <span className="muted">{L(`${items.length} label(s) · one per tube · 50 × 25 mm`, `${L.n(items.length)} টি লেবেল · প্রতি টিউবে একটি · ৫০ × ২৫ মিমি`)}</span>
      </div>
      <div className="labels">
        {items.map((i) => (
          <div className="label" key={i.bc}>
            <div className="label-top"><b>{x.patient}</b><span>{x.age || '—'}Y/{x.sex === 'f' ? 'F' : 'M'}</span></div>
            <Barcode value={i.bc} />
            <div className="label-bot"><span className="mono">{i.bc}</span><span>{i.code} · {testOf(i).sample}</span></div>
          </div>
        ))}
      </div>
    </div>
  );
}
