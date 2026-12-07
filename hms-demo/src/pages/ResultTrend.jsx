import { useL } from '../store.js';

const dayOf = (ms, lang) => new Date(ms).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', year: '2-digit' });

/**
 * One result over time: the normal range as a band, each report as a point with its value.
 * points: [{ at, v }], oldest first; refRange: [low, high] or null.
 */
export function ResultTrend({ name, unit, points, refRange }) {
  const L = useL();
  const W = 340, H = 150, pl = 34, pr = 14, pt = 18, pb = 26;
  const vals = points.map((p) => p.v);
  const lo = Math.min(...vals, ...(refRange ? [refRange[0]] : [])), hi = Math.max(...vals, ...(refRange ? [refRange[1]] : []));
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.15;
  const y0 = lo - pad, y1 = hi + pad;
  const x = (i) => pl + (points.length === 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (points.length - 1));
  const y = (v) => pt + (H - pt - pb) * (1 - (v - y0) / (y1 - y0));
  const out = (v) => refRange && (v < refRange[0] || v > refRange[1]);
  const last = points[points.length - 1], first = points[0];
  const ch = first.v ? Math.round(((last.v - first.v) / Math.abs(first.v)) * 100) : 0;
  return (
    <figure className="rt">
      <figcaption>
        <b>{name}</b>{unit && <small> ({unit})</small>}
        <span className={`rt-ch ${ch > 0 ? 'up' : ch < 0 ? 'down' : ''}`}>{ch > 0 ? '▲' : ch < 0 ? '▼' : '='} {L.n(Math.abs(ch))}% {L('since first', 'প্রথমটার তুলনায়')}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${name}: ${points.map((p) => p.v).join(', ')}`}>
        {refRange && <rect className="rt-band" x={pl} width={W - pl - pr} y={y(refRange[1])} height={Math.max(1, y(refRange[0]) - y(refRange[1]))} />}
        {refRange && <text className="rt-ref" x={pl - 4} y={y(refRange[1]) + 4} textAnchor="end">{refRange[1]}</text>}
        {refRange && <text className="rt-ref" x={pl - 4} y={y(refRange[0]) + 4} textAnchor="end">{refRange[0]}</text>}
        <polyline className="rt-line" points={points.map((p, i) => `${x(i)},${y(p.v)}`).join(' ')} />
        {points.map((p, i) => (
          <g key={i}>
            <circle className={`rt-dot ${out(p.v) ? 'bad' : ''}`} cx={x(i)} cy={y(p.v)} r={i === points.length - 1 ? 5 : 3.8} />
            <text className="rt-val" x={x(i)} y={y(p.v) - 9} textAnchor="middle">{p.v}</text>
            <text className="rt-day" x={x(i)} y={H - 8} textAnchor="middle">{dayOf(p.at, L.lang)}</text>
          </g>
        ))}
      </svg>
    </figure>
  );
}

/** The graphs under a report: every test on it that the patient has had before. */
export function ReportTrends({ trend }) {
  const L = useL();
  if (!trend?.length) return null;
  return (
    <section className="rt-wrap no-print">
      <h2>{L('Your results over time', 'সময়ের সাথে আপনার রেজাল্ট')}</h2>
      <p className="muted">{L('Earlier reports from this centre, oldest on the left. The green band is the normal range.', 'এই সেন্টারের আগের রিপোর্ট, বাঁ দিকে সবচেয়ে পুরোনো। সবুজ অংশটি স্বাভাবিক সীমা।')}</p>
      <div className="rt-grid">
        {trend.flatMap((t) => t.params.map((p) => <ResultTrend key={t.code + p.k} name={t.params.length > 1 ? `${t.name} · ${p.name}` : p.name} unit={p.unit} points={p.points} refRange={p.ref} />))}
      </div>
      <p className="note">{L('For your information only. Please discuss any change with your doctor.', 'শুধু আপনার জানার জন্য। কোনো পরিবর্তন নিয়ে ডাক্তারের সাথে কথা বলুন।')}</p>
    </section>
  );
}
