import { useCallback, useMemo, useRef, useState } from 'react';
import { useL } from '../store.js';

/* Chart toolkit. Everything is plain SVG + HTML; colours come from CSS tokens (.viz in charts.css) so
   light and dark mode swap in one place. Current period = brand green; comparison = neutral slate, dashed. */

export function useWidth() {
  const [w, setW] = useState(640);
  const ro = useRef(null);
  // A callback ref: the chart box can unmount (table view) and remount, and the observer follows it.
  const ref = useCallback((el) => {
    if (ro.current) { ro.current.disconnect(); ro.current = null; }
    if (!el) return;
    const set = () => setW(Math.max(Math.round(el.getBoundingClientRect().width), 260));
    set();
    if (typeof ResizeObserver !== 'undefined') { ro.current = new ResizeObserver(set); ro.current.observe(el); }
  }, []);
  return [ref, w];
}

/** "Nice" axis: 4-5 round steps from 0 up to just above the max. */
export function niceScale(max, want = 4, int = false) {
  if (int && max <= want) { const top = Math.max(Math.ceil(max), 1); return { top, step: 1, ticks: Array.from({ length: top + 1 }, (_, i) => i) }; }
  if (!(max > 0)) return { top: 1, step: 0.25, ticks: [0, 0.25, 0.5, 0.75, 1] };
  const raw = max / want; const mag = 10 ** Math.floor(Math.log10(raw)); const f = raw / mag;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  const top = Math.ceil(max / step) * step;
  const ticks = []; for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return { top, step, ticks };
}

export const short = (n) => {
  const a = Math.abs(n); const s = n < 0 ? '−' : '';
  if (a >= 10000000) return s + (a / 10000000).toFixed(1).replace(/\.0$/, '') + 'Cr';
  if (a >= 100000) return s + (a / 100000).toFixed(1).replace(/\.0$/, '') + 'L';
  if (a >= 1000) return s + (a / 1000).toFixed(a >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k';
  return s + String(Math.round(a * 10) / 10);
};

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A bucket label (2026-11-05, or 2026-11 for a month) as text. long = with the year. */
export function bucketText(label, by, long = false) {
  if (!label) return '';
  const [y, m, d] = label.split('-');
  if (by === 'month') return long ? `${MON[+m - 1]} ${y}` : `${MON[+m - 1]}${m === '01' ? ` ’${y.slice(2)}` : ''}`;
  const base = `${+d} ${MON[+m - 1]}`;
  if (by === 'week') return long ? `Week of ${base} ${y}` : base;
  return long ? `${base} ${y}` : base;
}

/** ▲ 12% / ▼ 4% against another period. goodWhenUp=false (expenses) flips which direction is green. */
export function Delta({ cur, prev, goodWhenUp = true, label }) {
  const L = useL();
  if (prev === null || prev === undefined) return null;
  if (!prev) return cur ? <span className="delta flat">{L('new', 'নতুন')}</span> : null;
  const pct = Math.round(((cur - prev) / Math.abs(prev)) * 100);
  if (pct === 0) return <span className="delta flat">0%</span>;
  const good = (pct > 0) === goodWhenUp;
  return <span className={`delta ${good ? 'good' : 'bad'}`} title={label}>{pct > 0 ? '▲' : '▼'} {L.n(Math.abs(pct))}%</span>;
}

/**
 * Time-series chart. series[0] is the period being looked at, series[1] (optional) the one it is compared with.
 * Few points -> grouped bars (4px rounded data ends). Many points -> a 2px line over a soft area. Hover or arrow keys read any point.
 * props: labels, by, series: [{ name, values, labels? }], fmt (value text), height, kind ('auto' | 'bars' | 'line')
 */
export function TrendChart({ labels, by = 'day', series, fmt = (v) => v, height = 300, kind = 'auto', dim = false, int = false }) {
  const L = useL();
  const [wrap, W] = useWidth();
  const [hover, setHover] = useState(null);
  const [table, setTable] = useState(false);
  const n = labels.length;
  const cmp = series[1];
  const bars = kind === 'bars' || (kind === 'auto' && n <= 16);
  const pad = { l: 46, r: 14, t: 14, b: 30 };
  const iw = W - pad.l - pad.r; const ih = height - pad.t - pad.b;
  const all = series.flatMap((s) => s.values.filter((v) => Number.isFinite(v)));
  const hi = Math.max(...all, 0); const lo = Math.min(...all, 0);
  const sc = useMemo(() => niceScale(hi, 4, int), [hi, int]);
  const neg = lo < 0 ? niceScale(-lo, 2, int) : null;
  const top = sc.top; const bot = neg ? -neg.top : 0; const span = (top - bot) || 1;
  const y = (v) => pad.t + ih - ((v - bot) / span) * ih;
  const slot = iw / Math.max(n, 1);
  const x = (i) => pad.l + slot * (i + 0.5);
  const ticks = []; for (let v = bot; v <= top + sc.step / 2; v += sc.step) ticks.push(Math.round(v * 1000) / 1000);
  const every = Math.max(1, Math.ceil(n / Math.max(Math.floor(iw / 74), 1)));
  const path = (vals) => vals.map((v, i) => (Number.isFinite(v) ? `${i && Number.isFinite(vals[i - 1]) ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}` : '')).join('');
  const area = (vals) => `${path(vals)}L${x(vals.length - 1).toFixed(1)},${y(0).toFixed(1)}L${x(0).toFixed(1)},${y(0).toFixed(1)}Z`;
  const pick = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.min(Math.max(Math.floor(((e.clientX - r.left - pad.l) / iw) * n), 0), n - 1);
    setHover(i);
  };
  const key = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); setHover((h) => Math.min((h ?? -1) + 1, n - 1)); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); setHover((h) => Math.max((h ?? n) - 1, 0)); }
    if (e.key === 'Escape') setHover(null);
  };
  const bw = Math.min(Math.max(slot * (cmp ? 0.34 : 0.55), 4), 30); const gap = 2;
  const barX = (i, s) => (cmp ? x(i) + (s === 0 ? -bw - gap / 2 : gap / 2) : x(i) - bw / 2);
  const rtop = (xx, yy, w, h, r = 4) => (h <= 0 ? '' : `M${xx},${yy + h}V${yy + Math.min(r, h)}Q${xx},${yy} ${xx + Math.min(r, w / 2)},${yy}H${xx + w - Math.min(r, w / 2)}Q${xx + w},${yy} ${xx + w},${yy + Math.min(r, h)}V${yy + h}Z`);
  const tipLeft = hover === null ? 0 : Math.min(Math.max(x(hover), 90), W - 90);
  return (
    <div className={`viz${dim ? ' dim' : ''}`}>
      <div className="viz-legend">
        {series.map((s, i) => <span key={i}><i className={`key ${i ? 'cmp' : 'cur'}${bars ? ' box' : ''}`} />{s.name}</span>)}
        <button className="viz-table-btn" onClick={() => setTable((t) => !t)} aria-pressed={table}>{table ? L('Chart', 'চার্ট') : L('Table', 'টেবিল')}</button>
      </div>
      {table ? (
        <div className="scroll-x" style={{ maxHeight: height, overflow: 'auto' }}>
          <table style={{ minWidth: 0 }}>
            <thead><tr><th>{L('Period', 'সময়')}</th>{series.map((s, i) => <th key={i} style={{ textAlign: 'right' }}>{s.name}</th>)}</tr></thead>
            <tbody>{labels.map((lb, i) => <tr key={i}><td>{bucketText(lb, by, true)}</td>{series.map((s, k) => <td key={k} className="mono" style={{ textAlign: 'right' }}>{Number.isFinite(s.values[i]) ? fmt(s.values[i]) : '—'}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div ref={wrap} className="viz-plot" style={{ height }}>
          <svg width={W} height={height} role="img" tabIndex={0} aria-label={series.map((s) => s.name).join(' / ')} onPointerMove={pick} onPointerLeave={() => setHover(null)} onFocus={() => setHover((h) => h ?? n - 1)} onBlur={() => setHover(null)} onKeyDown={key}>
            {ticks.map((v) => (
              <g key={v}>
                <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className={v === 0 ? 'axis' : 'grid'} />
                <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" className="tick">{short(v)}</text>
              </g>
            ))}
            {labels.map((lb, i) => (i % every === 0 ? <text key={i} x={x(i)} y={height - 9} textAnchor="middle" className="tick">{bucketText(lb, by)}</text> : null))}
            {hover !== null && <rect x={pad.l + slot * hover} y={pad.t} width={slot} height={ih} className="hit" />}
            {bars ? series.map((s, k) => s.values.map((v, i) => (Number.isFinite(v) ? <path key={`${k}-${i}`} d={v >= 0 ? rtop(barX(i, k), y(v), bw, y(0) - y(v)) : `M${barX(i, k)},${y(0)}h${bw}v${y(v) - y(0)}h${-bw}z`} className={k ? 'bar cmp' : 'bar cur'} opacity={hover === null || hover === i ? 1 : 0.55} /> : null)))
              : (
                <>
                  <path d={area(series[0].values)} className="area" />
                  {cmp && <path d={path(cmp.values)} className="line cmp" />}
                  <path d={path(series[0].values)} className="line cur" />
                  {hover !== null && series.map((s, k) => (Number.isFinite(s.values[hover]) ? <circle key={k} cx={x(hover)} cy={y(s.values[hover])} r="4.5" className={`dot ${k ? 'cmp' : 'cur'}`} /> : null))}
                </>
              )}
            {hover !== null && !bars && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} className="cross" />}
          </svg>
          {hover !== null && (
            <div className="viz-tip" style={{ left: tipLeft, top: 8 }}>
              <div className="viz-tip-h">{bucketText(labels[hover], by, true)}</div>
              {series.map((s, k) => (
                <div key={k} className="viz-tip-r">
                  <i className={`key ${k ? 'cmp' : 'cur'}${bars ? ' box' : ''}`} />
                  <b>{Number.isFinite(s.values[hover]) ? fmt(s.values[hover]) : '—'}</b>
                  <span>{k ? (s.labels?.[hover] ? bucketText(s.labels[hover], by, true) : s.name) : (s.tag || s.name)}</span>
                </div>
              ))}
              {cmp && Number.isFinite(cmp.values[hover]) && Number.isFinite(series[0].values[hover]) && <div className="viz-tip-d"><Delta cur={series[0].values[hover]} prev={cmp.values[hover]} /></div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Column chart with a hover readout; for hour-of-day / weekday patterns. highlight = index to colour as the peak. */
export function Columns({ values, labels, height = 120, fmt = (v) => v, tickEvery = 1, unit = '' }) {
  const [wrap, W] = useWidth();
  const [hover, setHover] = useState(null);
  const hi = Math.max(...values, 1); const peak = values.indexOf(Math.max(...values));
  const sc = niceScale(hi, 3, true); const pad = { l: 28, r: 4, t: 8, b: 22 };
  const iw = W - pad.l - pad.r; const ih = height - pad.t - pad.b; const slot = iw / values.length; const bw = Math.min(Math.max(slot - 3, 3), 26);
  const y = (v) => pad.t + ih - (v / sc.top) * ih;
  return (
    <div ref={wrap} className="viz viz-plot" style={{ height }}>
      <svg width={W} height={height} role="img" aria-label={labels.join(', ')}>
        {sc.ticks.map((v) => <g key={v}><line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className={v === 0 ? 'axis' : 'grid'} /><text x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="tick">{short(v)}</text></g>)}
        {values.map((v, i) => {
          const xx = pad.l + slot * i + (slot - bw) / 2; const h = y(0) - y(v);
          return (
            <g key={i} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <rect x={pad.l + slot * i} y={pad.t} width={slot} height={ih} fill="transparent" />
              {v > 0 && <path d={`M${xx},${y(0)}V${y(v) + Math.min(4, h)}Q${xx},${y(v)} ${xx + Math.min(4, bw / 2)},${y(v)}H${xx + bw - Math.min(4, bw / 2)}Q${xx + bw},${y(v)} ${xx + bw},${y(v) + Math.min(4, h)}V${y(0)}Z`} className={i === peak ? 'bar cur' : 'bar soft'} opacity={hover === null || hover === i ? 1 : 0.6} />}
              {i % tickEvery === 0 && <text x={xx + bw / 2} y={height - 6} textAnchor="middle" className="tick">{labels[i]}</text>}
            </g>
          );
        })}
      </svg>
      {hover !== null && <div className="viz-tip" style={{ left: Math.min(Math.max(pad.l + slot * (hover + 0.5), 60), W - 60), top: 0 }}><div className="viz-tip-h">{labels[hover]}</div><div className="viz-tip-r"><b>{fmt(values[hover])}</b><span>{unit}</span></div></div>}
    </div>
  );
}

/** Horizontal comparison bars: a filled bar for this period and a thin tick for the other. */
export function CompareBars({ rows, fmt = (v) => v, curName, prevName }) {
  const hi = Math.max(...rows.flatMap((r) => [r.cur, r.prev || 0]), 1);
  const hasPrev = rows.some((r) => r.prev !== undefined && r.prev !== null && r.showPrev !== false);
  return (
    <div className="cbars">
      {rows.map((r) => (
        <div className="cbar" key={r.name} title={`${r.name}: ${fmt(r.cur)}${hasPrev && r.prev !== null ? ` · ${prevName} ${fmt(r.prev)}` : ''}`}>
          <span className="cbar-n">{r.name}</span>
          <div className="cbar-t">
            <i className="cbar-f" style={{ width: `${(r.cur / hi) * 100}%` }} />
            {hasPrev && r.prev !== null && <i className="cbar-p" style={{ left: `${(r.prev / hi) * 100}%` }} />}
          </div>
          <b>{fmt(r.cur)}</b>
          {hasPrev && <Delta cur={r.cur} prev={r.prev} />}
        </div>
      ))}
      {hasPrev && <div className="viz-legend" style={{ marginTop: 6 }}><span><i className="key cur box" />{curName}</span><span><i className="tick-key" />{prevName}</span></div>}
    </div>
  );
}

/** Tiny line for KPI cards. */
export function Sparkline({ values, width = 120, height = 36 }) {
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length < 2) return null;
  const lo = Math.min(...v); const hi = Math.max(...v); const span = hi - lo || 1;
  const pts = v.map((val, i) => [(i / (v.length - 1)) * (width - 6) + 3, height - 4 - ((val - lo) / span) * (height - 10)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const last = pts[pts.length - 1];
  return (
    <svg className="viz-spark" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`${d}L${width - 3},${height}L3,${height}Z`} className="area" />
      <path d={d} className="line cur" vectorEffect="non-scaling-stroke" />
      <circle cx={last[0]} cy={last[1]} r="3" className="dot cur" />
    </svg>
  );
}

/** Progress ring. */
export function Ring({ pct, size = 84, label }) {
  const r = (size - 14) / 2; const c = 2 * Math.PI * r; const m = size / 2;
  return (
    <svg className="viz-ring" viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={label || `${pct}%`}>
      <circle cx={m} cy={m} r={r} fill="none" className="ring-bg" strokeWidth="9" />
      <circle cx={m} cy={m} r={r} fill="none" className="ring-fg" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(Math.min(pct, 100) / 100) * c} ${c}`} transform={`rotate(-90 ${m} ${m})`} />
      <text x={m} y={m + 5} textAnchor="middle" className="ring-t">{pct}%</text>
    </svg>
  );
}

/** Donut of a few parts (2–5). parts: [{ name, value }]. The centre shows the total, or the part under the pointer. */
export function Donut({ parts, size = 148, fmt = (v) => v, center }) {
  const L = useL();
  const [hover, setHover] = useState(null);
  const total = parts.reduce((a, p) => a + (p.value || 0), 0);
  const r = size / 2 - 12; const c = 2 * Math.PI * r; const m = size / 2;
  let at = 0;
  const shown = hover === null ? null : parts[hover];
  return (
    <div className="donut">
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={parts.map((p) => `${p.name} ${p.value}`).join(', ')}>
        <circle cx={m} cy={m} r={r} fill="none" className="donut-bg" strokeWidth="16" />
        {total > 0 && parts.map((p, i) => {
          const len = (p.value / total) * c; const gap = parts.filter((x) => x.value > 0).length > 1 ? Math.min(3, len / 3) : 0;
          const el = p.value > 0 ? (
            <circle key={i} cx={m} cy={m} r={r} fill="none" className={`donut-s s${i}`} strokeWidth={hover === i ? 20 : 16}
              strokeDasharray={`${Math.max(len - gap, 0.1)} ${c}`} strokeDashoffset={-at} transform={`rotate(-90 ${m} ${m})`}
              onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} />
          ) : null;
          at += len;
          return el;
        })}
        <text x={m} y={m - 2} textAnchor="middle" className="donut-v">{shown ? fmt(shown.value) : center ?? fmt(total)}</text>
        <text x={m} y={m + 17} textAnchor="middle" className="donut-l">{shown ? `${total ? Math.round((shown.value / total) * 100) : 0}%` : L('total', 'মোট')}</text>
      </svg>
      <div className="donut-keys">
        {parts.map((p, i) => (
          <span key={i} className={hover === i ? 'on' : ''} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
            <i className={`s${i}`} />{p.name}<b>{fmt(p.value)}</b>
          </span>
        ))}
      </div>
    </div>
  );
}
