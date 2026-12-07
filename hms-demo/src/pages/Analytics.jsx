import { useEffect, useMemo, useState } from 'react';
import { A, useL } from '../store.js';
import { Page, Panel } from './ui.jsx';
import { TrendChart, CompareBars, Columns, Delta, Sparkline, Ring, bucketText, short } from './charts.jsx';

/* ---- dates: plain YYYY-MM-DD strings, arithmetic in UTC so time zones never shift a day ---- */
const D = (s) => new Date(s + 'T00:00:00Z');
const S = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => S(new Date(D(s).getTime() + n * 86400000));
const startOfMonth = (s) => s.slice(0, 8) + '01';
const endOfMonth = (s) => S(new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7), 0)));
const addMonths = (s, n) => { const d = D(s); const day = d.getUTCDate(); const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(day, last)); return S(t); };
const days = (a, b) => Math.round((D(b) - D(a)) / 86400000) + 1;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const nice = (s) => `${+s.slice(8)} ${MON[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}`;
const rangeText = (a, b) => (a === b ? nice(a) : a.slice(0, 4) === b.slice(0, 4) ? `${+a.slice(8)} ${MON[+a.slice(5, 7) - 1]} – ${nice(b)}` : `${nice(a)} – ${nice(b)}`);

const PRESETS = [
  ['7d', ['Last 7 days', 'গত ৭ দিন']], ['30d', ['Last 30 days', 'গত ৩০ দিন']], ['mtd', ['This month', 'এই মাস']], ['lm', ['Last month', 'গত মাস']],
  ['ytd', ['This year', 'এই বছর']], ['ly', ['Last year', 'গত বছর']], ['custom', ['Custom dates', 'নিজের তারিখ']],
];
const rangeOf = (p, today, custom) => {
  switch (p) {
    case '7d': return [addDays(today, -6), today];
    case 'mtd': return [startOfMonth(today), today];
    case 'lm': { const f = startOfMonth(addMonths(startOfMonth(today), -1)); return [f, endOfMonth(f)]; }
    case 'ytd': return [today.slice(0, 4) + '-01-01', today];
    case 'ly': { const y = +today.slice(0, 4) - 1; return [`${y}-01-01`, `${y}-12-31`]; }
    case 'custom': return custom;
    default: return [addDays(today, -29), today];
  }
};
/** What "previous period" means for each range: a month is compared with the month before, a year with the year before. */
function previousOf(p, [a, b]) {
  if (p === 'mtd') return [addMonths(startOfMonth(a), -1), addMonths(b, -1)];
  if (p === 'lm') { const pa = addMonths(a, -1); return [pa, endOfMonth(pa)]; }
  if (p === 'ytd' || p === 'ly') return [addMonths(a, -12), addMonths(b, -12)];
  const n = days(a, b); return [addDays(a, -n), addDays(a, -1)];
}

const hrs = (m) => (m >= 120 ? `${(m / 60).toFixed(1)} h` : `${m} min`);
const WD = [['Mon', 'সোম'], ['Tue', 'মঙ্গল'], ['Wed', 'বুধ'], ['Thu', 'বৃহ'], ['Fri', 'শুক্র'], ['Sat', 'শনি'], ['Sun', 'রবি']];

function Seg({ value, onChange, options }) {
  return <div className="segbtn" role="group">{options.map(([k, label]) => <button key={k} className={value === k ? 'on' : ''} aria-pressed={value === k} onClick={() => onChange(k)}>{label}</button>)}</div>;
}

/** On its own page, or as the organisation report at the foot of the dashboard. */
function Frame({ embedded, title, sub, children }) {
  if (!embedded) return <Page title={title} sub={sub}>{children}</Page>;
  return <section className="dx-glass an-embed"><header className="dx-head"><h2>{title}</h2>{sub && <span className="muted" style={{ fontSize: 13 }}>{sub}</span>}</header>{children}</section>;
}

/** Admin: how the centre is doing, for any period, side by side with another period. */
export default function Analytics({ embedded = false }) {
  const L = useL();
  const [today, setToday] = useState(null);
  const [preset, setPreset] = useState('30d');
  const [custom, setCustom] = useState(['', '']);
  const [by, setBy] = useState('auto');
  const [cmp, setCmp] = useState('prev');         // none | prev | year | custom
  const [cc, setCc] = useState(['', '']);
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch('/api/health').then((r) => r.json()).then((x) => { setToday(x.day); setCustom([addDays(x.day, -29), x.day]); setCc([addDays(x.day, -59), addDays(x.day, -30)]); }).catch(() => setToday(S(new Date()))); }, []);
  const range = today ? rangeOf(preset, today, custom) : null;
  const cmpRange = useMemo(() => {
    if (!range || cmp === 'none') return null;
    if (cmp === 'prev') return previousOf(preset, range);
    if (cmp === 'year') return [addMonths(range[0], -12), addMonths(range[1], -12)];
    return cc;
  }, [range?.[0], range?.[1], cmp, cc, preset]); // eslint-disable-line react-hooks/exhaustive-deps
  const valid = range && range[0] && range[1] && range[0] <= range[1] && (!cmpRange || (cmpRange[0] && cmpRange[1] && cmpRange[0] <= cmpRange[1]));
  useEffect(() => {
    if (!valid) return undefined;
    let on = true; setBusy(true);
    const q = { from: range[0], to: range[1], cmp: cmpRange ? 'custom' : 'none', by: by === 'auto' ? '' : by };
    if (cmpRange) { q.cfrom = cmpRange[0]; q.cto = cmpRange[1]; }
    A.analytics(q).then((r) => { if (on) { if (r) setD(r); setBusy(false); } });
    return () => { on = false; };
  }, [valid, range?.[0], range?.[1], cmpRange?.[0], cmpRange?.[1], by]); // eslint-disable-line react-hooks/exhaustive-deps

  const head = (
    <div className="an-bar">
      <div className="an-group"><label>{L('Period', 'সময়কাল')}</label><Seg value={preset} onChange={setPreset} options={PRESETS.map(([k, v]) => [k, L.p(v)])} /></div>
      {preset === 'custom' && <div className="an-group"><label>{L('From – to', 'থেকে – পর্যন্ত')}</label><div className="an-dates"><input type="date" aria-label={L('From', 'থেকে')} value={custom[0]} onChange={(e) => setCustom([e.target.value, custom[1]])} />–<input type="date" aria-label={L('To', 'পর্যন্ত')} value={custom[1]} onChange={(e) => setCustom([custom[0], e.target.value])} /></div></div>}
      <div className="an-group"><label>{L('Compare with', 'তুলনা করুন')}</label>
        <Seg value={cmp} onChange={setCmp} options={[['none', L('Nothing', 'কিছু না')], ['prev', L('Previous period', 'আগের সময়')], ['year', L('Same time last year', 'গত বছরের একই সময়')], ['custom', L('Other dates', 'অন্য তারিখ')]]} /></div>
      {cmp === 'custom' && <div className="an-group"><label>{L('Compare dates', 'তুলনার তারিখ')}</label><div className="an-dates"><input type="date" aria-label={L('Compare from', 'তুলনা শুরু')} value={cc[0]} onChange={(e) => setCc([e.target.value, cc[1]])} />–<input type="date" aria-label={L('Compare to', 'তুলনা শেষ')} value={cc[1]} onChange={(e) => setCc([cc[0], e.target.value])} /></div></div>}
      <div className="an-group"><label>{L('Group by', 'ভাগ করুন')}</label><Seg value={by} onChange={setBy} options={[['auto', L('Auto', 'অটো')], ['day', L('Day', 'দিন')], ['week', L('Week', 'সপ্তাহ')], ['month', L('Month', 'মাস')]]} /></div>
    </div>
  );
  const title = embedded ? L('Organisation analytics report', 'প্রতিষ্ঠানের অ্যানালিটিক্স রিপোর্ট') : L('Management analytics', 'ম্যানেজমেন্ট অ্যানালিটিক্স');
  if (!d) return <Frame embedded={embedded} title={title}>{head}</Frame>;

  const c = d.cmp; const t = d.totals; const pt = c?.totals;
  const curName = rangeText(d.from, d.to);
  const prevName = c ? rangeText(c.from, c.to) : '';
  const fit = (arr) => (c ? d.labels.map((_, i) => (i < arr.length ? arr[i] : NaN)) : null);
  const mk = (key, name = curName) => [{ name, tag: L('This period', 'এই সময়'), values: d.cur[key] }, ...(c ? [{ name: prevName, values: fit(c.series[key]), labels: c.labels }] : [])];
  const money = (v) => L.money(v);
  const axis = (v) => `৳${short(v)}`;
  const longer = c && c.labels.length > d.labels.length;
  const occPct = d.beds.total ? Math.round((100 * d.beds.occupied) / d.beds.total) : 0;
  const busyHour = d.byHour.indexOf(Math.max(...d.byHour));
  const kpis = [
    [L('Income', 'আয়'), money(t.income), t.income, pt?.income, true, d.cur.income],
    [L('Expenses', 'খরচ'), money(t.expense), t.expense, pt?.expense, false, d.cur.expense],
    [L('Net', 'নিট'), money(t.net), t.net, pt?.net, true, null],
    [L('Lab invoices', 'ল্যাব ইনভয়েস'), L.n(t.orders), t.orders, pt?.orders, true, d.cur.orders, t.perInvoice ? L(`avg ${money(t.perInvoice)}`, `গড় ${money(t.perInvoice)}`) : ''],
    [L('Patients seen', 'রোগী দেখা'), L.n(t.patients), t.patients, pt?.patients, true, d.cur.patients, L(`${t.newPatients} new`, `${L.n(t.newPatients)} জন নতুন`)],
  ];
  return (
    <Frame embedded={embedded} title={title} sub={`${curName}${c ? ` ${L('compared with', 'তুলনা')} ${prevName}` : ''}${busy ? ' …' : ''}`}>
      {head}
      <div className="stack" style={{ opacity: busy ? 0.6 : 1, transition: 'opacity .15s' }}>
        <div className="an-kpis">
          {kpis.map(([label, text, cur, prev, good, spark, extra]) => (
            <div className="an-kpi" key={label}>
              <span>{label}</span><b>{text}</b>
              <em>{c ? <><Delta cur={cur} prev={prev} goodWhenUp={good} />{L('was', 'ছিল')} {label === L('Lab invoices', 'ল্যাব ইনভয়েস') || label === L('Patients seen', 'রোগী দেখা') ? L.n(prev) : money(prev)}</> : extra}</em>
              {spark && <Sparkline values={spark} />}
            </div>
          ))}
        </div>
        {longer && <p className="an-note">{L('The comparison period is longer; only the first part that lines up is drawn.', 'তুলনার সময় বড়; যতটুকু মেলে ততটুকুই আঁকা হয়েছে।')}</p>}

        <Panel title={L('Income', 'আয়')} right={<span className="muted" style={{ fontSize: 12.5 }}>{L('collected, net of refunds, plus pharmacy', 'আদায়, রিফান্ড বাদে, সাথে ফার্মেসি')}</span>}>
          <TrendChart labels={d.labels} by={d.by} series={mk('income')} fmt={money} height={320} dim={busy} />
        </Panel>

        <div className="grid-2">
          <Panel title={L('Lab invoices', 'ল্যাব ইনভয়েস')}><TrendChart labels={d.labels} by={d.by} series={mk('orders')} int fmt={(v) => L.n(v)} height={220} dim={busy} /></Panel>
          <Panel title={L('Patients seen by doctors', 'ডাক্তারের রোগী')}><TrendChart labels={d.labels} by={d.by} series={mk('patients')} int fmt={(v) => L.n(v)} height={220} dim={busy} /></Panel>
        </div>

        <div className="grid-2">
          <Panel title={L('Expenses', 'খরচ')}><TrendChart labels={d.labels} by={d.by} series={mk('expense')} fmt={money} height={220} dim={busy} /></Panel>
          <Panel title={L('Lab income by department', 'ডিপার্টমেন্ট অনুযায়ী ল্যাব আয়')}>
            {d.depts.length ? <CompareBars rows={d.depts.map((x) => ({ name: x.dept, cur: x.cur, prev: c ? x.prev : null }))} fmt={money} curName={curName} prevName={prevName} /> : <p className="muted" style={{ fontSize: 13.5 }}>{L('No lab billing in this period.', 'এই সময়ে ল্যাব বিল নেই।')}</p>}
            <p className="note">{L('Billed test prices, before discounts.', 'টেস্টের বিলের দাম, ডিসকাউন্টের আগে।')}</p>
          </Panel>
        </div>

        <div className="grid-2">
          <Panel title={L('Report turnaround', 'রিপোর্ট দিতে সময়')}>
            <div className="an-kpis" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))', marginBottom: 10 }}>
              <div className="an-kpi"><span>{L('Average', 'গড়')}</span><b>{hrs(d.tat.avgMin)}</b></div>
              <div className="an-kpi"><span>{L('Within 6 h', '৬ ঘণ্টার মধ্যে')}</span><b>{L.n(d.tat.within6)}%</b></div>
              <div className="an-kpi"><span>{L('Within 24 h', '২৪ ঘণ্টার মধ্যে')}</span><b>{L.n(d.tat.within24)}%</b></div>
            </div>
            {d.tat.depts.length > 0 && <CompareBars rows={d.tat.depts.map((x) => ({ name: x.dept, cur: x.avgMin, prev: null }))} fmt={hrs} />}
            <p className="note">{d.tat.waiting ? L(`${d.tat.waiting} test(s) still waiting; the oldest about ${d.tat.oldestH} h.`, `${L.n(d.tat.waiting)}টি টেস্ট এখনো বাকি; সবচেয়ে পুরনোটি প্রায় ${L.n(d.tat.oldestH)} ঘণ্টা।`) : L('Nothing is waiting.', 'কিছুই বাকি নেই।')} {L('Counted from billing to verification.', 'বিল থেকে ভেরিফিকেশন পর্যন্ত।')}</p>
          </Panel>
          <Panel title={L('Busy times', 'ব্যস্ত সময়')} right={d.byHour.some(Boolean) ? <span className="muted" style={{ fontSize: 12.5 }}>{L('busiest hour', 'সবচেয়ে ব্যস্ত ঘণ্টা')}: {busyHour}:00</span> : null}>
            <div className="muted" style={{ fontSize: 12.5 }}>{L('Lab invoices by hour of day', 'দিনের ঘণ্টা অনুযায়ী ল্যাব ইনভয়েস')}</div>
            <Columns values={d.byHour} labels={d.byHour.map((_, i) => String(i))} tickEvery={3} height={110} fmt={(v) => L.n(v)} unit={L('invoices', 'ইনভয়েস')} />
            <div className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>{L('By weekday', 'সপ্তাহের দিন অনুযায়ী')}</div>
            <Columns values={d.byWeekday} labels={WD.map((w) => L.p(w))} height={100} fmt={(v) => L.n(v)} unit={L('invoices', 'ইনভয়েস')} />
          </Panel>
        </div>

        <Panel title={L('Beds right now', 'এই মুহূর্তে বেড')}>
          <div className="ring" style={{ gap: 18 }}><Ring pct={occPct} /><div><b style={{ fontFamily: 'var(--font-display)', fontSize: 22 }}>{L.n(d.beds.occupied)} / {L.n(d.beds.total)}</b><div className="muted" style={{ fontSize: 13 }}>{L('beds occupied', 'বেড ভর্তি')}</div></div></div>
        </Panel>
        <p className="note">{L('Accounts by referrer, expenses by head and dues are in Reports & accounts.', 'রেফারার, খরচের খাত ও বাকির হিসাব “রিপোর্ট ও হিসাব” পাতায়।')}</p>
      </div>
    </Frame>
  );
}
