import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { A, useStore, useL } from '../store.js';
import { Page, Panel, LogList } from './ui.jsx';
import { TrendChart, Sparkline, Ring, Delta } from './charts.jsx';

const addDays = (iso, n) => new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);

export default function Dashboard() {
  const s = useStore();
  const L = useL();
  const [pin, setPin] = useState('');
  const [span, setSpan] = useState(14);          // days shown in the trend charts
  const [vs, setVs] = useState(true);            // draw the period before it too
  const [t, setT] = useState(null);
  const d = s.dash;
  const today = s.today;
  useEffect(() => {
    if (!today) return undefined;
    let on = true;
    A.analytics({ from: addDays(today, -(span - 1)), to: today, cmp: vs ? 'prev' : 'none' }).then((r) => on && r && setT(r));
    return () => { on = false; };
  }, [today, span, vs, s.dash?.revenue?.[6]]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return null;
  const beds = s.beds.filter((b) => b.active);
  const occ = beds.filter((b) => b.patient).length;
  const pct = beds.length ? Math.round((occ / beds.length) * 100) : 0;
  const low = s.med.filter((m) => m.active && m.q < m.low).length;
  const waiting = s.prio.filter((x) => x.st === 'wait');
  const inQueue = s.doctors.reduce((a, x) => a + (x.active ? x.l - x.c : 0), 0);
  const revToday = d.revenue[6]; const revYesterday = d.revenue[5];
  const deptMax = Math.max(...d.depts.map((x) => x.n), 1);
  const hour = new Date().getHours();
  const hello = hour < 12 ? L('Good morning', 'সুপ্রভাত') : hour < 17 ? L('Good afternoon', 'শুভ অপরাহ্ন') : L('Good evening', 'শুভ সন্ধ্যা');
  const first = (s.user?.name || '').split(/\s+/).filter((w) => !/^dr\.?$/i.test(w))[0] || '';
  const stages = [
    ['sample', '/app/samples', 'var(--warn)', L('Waiting for sample', 'স্যাম্পলের অপেক্ষায়'), L('collect now', 'এখন সংগ্রহ করুন')],
    ['lab', '/app/laboratory', 'var(--info)', L('In the lab', 'ল্যাবে আছে'), L('result or verification pending', 'রেজাল্ট বা ভেরিফিকেশন বাকি')],
    ['ready', '/app/reports', 'var(--accent)', L('Ready to hand over', 'ডেলিভারির জন্য রেডি'), L('verified, not collected yet', 'ভেরিফাইড, এখনো নেননি')],
    ['delivered', '/app/reports', 'var(--ok)', L('Delivered today', 'আজ ডেলিভারি হয়েছে'), L('completed', 'সম্পন্ন')],
  ];
  const glance = [
    [L('New patients', 'নতুন রোগী'), d.newPatients, '/app/patients'],
    [L('Consultations done', 'কনসালটেশন শেষ'), d.consultsToday, '/app/doctor'],
    [L('Invoices', 'ইনভয়েস'), d.invoicesToday, '/app/billing'],
    [L('Prescriptions to dispense', 'ডিসপেন্স বাকি'), d.rxWaiting, '/app/pharmacy', d.rxWaiting > 0],
    [L('Follow-ups overdue', 'ফলো-আপ পেরিয়েছে'), d.followupsOverdue, '/app/followups', d.followupsOverdue > 0],
    [L('Medicines low', 'কম স্টকের ওষুধ'), low, '/app/pharmacy', low > 0],
    [L('Refunds', 'ফেরত'), L.money(d.refundsToday), '/app/collections'],
    [L('Expenses', 'খরচ'), L.money(d.expenseToday), '/app/mis'],
    [L('Priority requests', 'অগ্রাধিকার অনুরোধ'), waiting.length, '/app', waiting.length > 0],
    [L('In queue now', 'এখন কিউতে'), inQueue, '/app/reception'],
    [L('Admitted now', 'এখন ভর্তি'), s.admissions.length, '/app/beds'],
    [L('SMS sent', 'SMS গেছে'), d.smsToday, '/app/settings'],
  ];
  const money = (v) => L.money(v);
  const cur = t ? t.cur : null; const cmp = t?.cmp || null;
  const fit = (arr) => (t && cmp ? t.labels.map((_, i) => (i < arr.length ? arr[i] : NaN)) : null);
  const mk = (key) => [{ name: L(`Last ${span} days`, `গত ${L.n(span)} দিন`), tag: L('This period', 'এই সময়'), values: cur[key] }, ...(cmp ? [{ name: L(`The ${span} days before`, `তার আগের ${L.n(span)} দিন`), values: fit(cmp.series[key]), labels: cmp.labels }] : [])];
  const chips = (
    <div className="dh-ctl">
      <div className="segbtn" role="group">{[7, 14, 30, 90].map((n) => <button key={n} className={span === n ? 'on' : ''} aria-pressed={span === n} onClick={() => setSpan(n)}>{L(`${n} days`, `${L.n(n)} দিন`)}</button>)}</div>
      <label className="dh-toggle"><input type="checkbox" checked={vs} onChange={(e) => setVs(e.target.checked)} /> {L('Compare with the period before', 'আগের সময়ের সাথে তুলনা')}</label>
      <Link className="dh-link" to="/app/analytics">{L('More analytics', 'আরও অ্যানালিটিক্স')} →</Link>
    </div>
  );

  return (
    <Page title="" sub="">
      <section className="dh-hero">
        <div className="dh-hero-main">
          <div>
            <h1>{hello}{first ? `, ${first}` : ''}</h1>
            <p>{new Date().toLocaleDateString(L.lang === 'bn' ? 'bn-BD' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          </div>
          <div className="dh-hero-num">
            <span>{L('Collected today', 'আজকের আদায়')}</span>
            <b>{L.money(revToday)}</b>
            <em>{revYesterday ? <><Delta cur={revToday} prev={revYesterday} /> {L(`yesterday ${L.money(revYesterday)}`, `গতকাল ${L.money(revYesterday)}`)}</> : L('Nothing collected yesterday', 'গতকাল আদায় হয়নি')}</em>
          </div>
          <div className="dh-hero-spark"><Sparkline values={d.revenue} width={220} height={56} /><span>{L('last 7 days', 'গত ৭ দিন')}</span></div>
        </div>
        <div className="flow" aria-label={L('Reports in progress', 'চলমান রিপোর্ট')}>
          {stages.map(([k, to, c, label, hint]) => <Link key={k} to={to} style={{ '--c': c }}><b>{L.n(d.pipe[k])}</b><span>{label}</span><em>{hint}</em></Link>)}
        </div>
      </section>

      <div className="dh-cards">
        <div className="dh-card"><span>{L('Patients today', 'আজকের রোগী')}</span><b>{L.n(d.visits[6])}</b><em>{L(`${s.served} seen, ${inQueue} waiting`, `${L.n(s.served)} জন দেখা হয়েছে, ${L.n(inQueue)} জন অপেক্ষায়`)}</em><Sparkline values={d.visits} /></div>
        <div className="dh-card"><span>{L('Tests ordered today', 'আজকের টেস্ট')}</span><b>{L.n(d.testsToday)}</b><em>{L(`${d.invoicesToday} invoices`, `${L.n(d.invoicesToday)}টি ইনভয়েস`)}</em>
          <div className="dh-mini">{d.depts.slice(0, 3).map((x) => <div key={x.dept}><span>{x.dept}</span><i style={{ width: `${(x.n / deptMax) * 100}%` }} /><b>{L.n(x.n)}</b></div>)}{!d.depts.length && <p className="muted" style={{ fontSize: 12.5 }}>{L('None yet today.', 'আজ এখনো নেই।')}</p>}</div></div>
        <div className={`dh-card${s.kpi.due ? ' alert' : ''}`}><span>{L('Total due', 'মোট বাকি')}</span><b>{L.money(s.kpi.due)}</b><em><Link to="/app/mis" style={{ color: 'var(--brand)', fontWeight: 600 }}>{L('See who owes', 'কার কাছে বাকি দেখুন')} →</Link></em></div>
        <div className="dh-card"><span>{L('Beds occupied', 'বেড ভর্তি')}</span>
          <div className="ring" style={{ gap: 14, marginTop: 4 }}><Ring pct={pct} size={76} /><div><b style={{ margin: 0 }}>{L.n(occ)} / {L.n(beds.length)}</b><em>{L(`${beds.length - occ} free`, `${L.n(beds.length - occ)}টি খালি`)}</em></div></div></div>
      </div>

      <Panel title={L('Income', 'আয়')} right={chips} className="dh-panel">
        {cur ? <TrendChart labels={t.labels} by={t.by} series={mk('income')} fmt={money} height={300} /> : <div style={{ height: 300 }} />}
      </Panel>

      <div className="grid-2" style={{ margin: '18px 0' }}>
        <Panel title={L('Patients seen by doctors', 'ডাক্তারের রোগী')}>{cur ? <TrendChart labels={t.labels} by={t.by} series={mk('patients')} int fmt={(v) => L.n(v)} height={220} /> : <div style={{ height: 220 }} />}</Panel>
        <Panel title={L('Lab invoices', 'ল্যাব ইনভয়েস')}>{cur ? <TrendChart labels={t.labels} by={t.by} series={mk('orders')} int fmt={(v) => L.n(v)} height={220} /> : <div style={{ height: 220 }} />}</Panel>
      </div>

      <div className="grid-2" style={{ marginBottom: 20 }}>
        <Panel title={L('Live queue', 'লাইভ সিরিয়াল')} right={<Link to="/app/reception">{L('Open reception', 'রিসেপশন খুলুন')}</Link>}>
          <div className="scroll-x">
            <table>
              <thead><tr><th>{L('Doctor', 'ডাক্তার')}</th><th>{L('Room', 'রুম')}</th><th>{L('Now', 'চলছে')}</th><th>{L('Waiting', 'অপেক্ষা')}</th><th>{L('Status', 'অবস্থা')}</th></tr></thead>
              <tbody>
                {s.doctors.filter((x) => x.active).map((x) => (
                  <tr key={x.id}>
                    <td>{x.n}<div className="muted" style={{ fontSize: 12.5 }}>{L.p(x.s)}</div></td>
                    <td>{L.n(x.room)}</td><td className="mono">{L.n(x.c)}</td><td className="mono">{L.n(x.l - x.c)}</td>
                    <td>{x.late ? <span className="badge warn">{L(`${x.late} min late`, `${L.n(x.late)} মিনিট দেরি`)}</span> : x.pin ? <span className="badge bad">{L('Emergency inside', 'জরুরি রোগী ভেতরে')}</span> : <span className="badge ok">{L('On time', 'সময়মতো')}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title={L('Today at a glance', 'আজ এক নজরে')}>
          <div className="dh-glance">
            {glance.map(([label, v, to, hot]) => <Link key={label} to={to}><span>{label}</span><b className={hot ? 'hot' : ''}>{typeof v === 'number' ? L.n(v) : v}</b></Link>)}
          </div>
        </Panel>
      </div>

      <div className="grid-2" style={{ marginBottom: 20 }}>
        <Panel title={L('Priority approvals', 'অগ্রাধিকার অনুমোদন')}>
          <div className="form-row"><input type="password" placeholder={L('Admin PIN', 'অ্যাডমিন PIN')} value={pin} onChange={(e) => setPin(e.target.value)} /></div>
          {waiting.length === 0 && <p className="note">{L('No requests waiting.', 'কোনো অনুরোধ নেই')}</p>}
          {waiting.map((x) => (
            <div className="form-row" key={x.id}>
              <span style={{ fontSize: 14.5 }}>{x.name}, {L.p(x.why)}, {x.docName}</span>
              <button className="btn g" onClick={() => A.approvePriority(x.id, true, pin)}>{L('Approve', 'অনুমোদন')}</button>
              <button className="btn o" onClick={() => A.approvePriority(x.id, false, pin)}>{L('Reject', 'বাতিল')}</button>
            </div>
          ))}
        </Panel>
        <Panel title={L('What just happened', 'এইমাত্র যা হলো')}><LogList items={s.log} max={7} empty={L('Nothing yet today.', 'আজ এখনো কিছু হয়নি')} /></Panel>
      </div>

      <Panel title={L('Audit log (cannot be changed or deleted)', 'অডিট লগ (বদলানো বা মোছা যায় না)')}><LogList items={s.aud} max={12} empty={L('No entries yet.', 'এখনো কিছু নেই')} /></Panel>
    </Page>
  );
}
