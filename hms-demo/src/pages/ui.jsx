import { useL, clock } from '../store.js';

/** The shell's top bar already names the page, so a page only adds its own heading when it says more. */
export function Page({ title, sub, children }) {
  return (
    <div>
      {(title || sub) && <div className="page-head">{title && <h1>{title}</h1>}{sub && <p>{sub}</p>}</div>}
      {children}
    </div>
  );
}
export function Panel({ title, right, children, className = '' }) {
  return (
    <div className={`panel ${className}`}>
      {title && <div className="panel-head"><h2>{title}</h2>{right}</div>}
      {children}
    </div>
  );
}
export function LogList({ items, empty, max = 6 }) {
  const L = useL();
  if (!items.length) return <p className="muted" style={{ fontSize: 14 }}>{empty}</p>;
  return (
    <div className="log-list">
      {items.slice(0, max).map((x, i) => <div key={i}><time>{clock(x.at, L)}</time>{L.p(x.m)}</div>)}
    </div>
  );
}

/** A small line of earlier values; the last point is the newest. Red when it left the range. */
export function Spark({ values, bad }) {
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length < 2) return null;
  const lo = Math.min(...v); const hi = Math.max(...v); const span = hi - lo || 1;
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * 60 + 2},${22 - ((x - lo) / span) * 18}`).join(' ');
  const [lx, ly] = pts.split(' ').pop().split(',');
  return <svg width="64" height="26" viewBox="0 0 64 26" role="img" aria-label="trend"><polyline points={pts} fill="none" stroke="var(--brand)" strokeWidth="1.6" strokeLinejoin="round" /><circle cx={lx} cy={ly} r="3" fill={bad ? 'var(--bad)' : 'var(--brand)'} /></svg>;
}
