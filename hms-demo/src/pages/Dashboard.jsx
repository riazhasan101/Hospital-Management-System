import Analytics from './Analytics.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { A, useStore, useL } from '../store.js';
import { LogList } from './ui.jsx';
import { TrendChart, Sparkline, Ring, Delta, Columns, CompareBars, Donut } from './charts.jsx';
import Icon from '../icons.jsx';

const addDays = (iso, n) => new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);
const WEEK = [['Mon', 'সোম'], ['Tue', 'মঙ্গল'], ['Wed', 'বুধ'], ['Thu', 'বৃহঃ'], ['Fri', 'শুক্র'], ['Sat', 'শনি'], ['Sun', 'রবি']];   // Python weekday(): Monday first

function Glass({ title, right, children, className = '' }) {
  return (
    <section className={`dx-glass ${className}`}>
      {(title || right) && <header className="dx-head"><h2>{title}</h2>{right}</header>}
      {children}
    </section>
  );
}

/** The admin's day at a glance: money and reports now, trends against the period before, where the work and the income come from. */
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
  const hour = new Date().getHours();
  const hello = hour < 12 ? L('Good morning', 'সুপ্রভাত') : hour < 17 ? L('Good afternoon', 'শুভ অপরাহ্ন') : L('Good evening', 'শুভ সন্ধ্যা');
  const first = (s.user?.name || '').split(/\s+/).filter((w) => !/^dr\.?$/i.test(w))[0] || '';
  const stages = [
    ['sample', '/app/samples', 'var(--warn)', 'samples', L('Waiting for sample', 'স্যাম্পলের অপেক্ষায়'), L('collect now', 'এখন সংগ্রহ করুন')],
    ['lab', '/app/laboratory', 'var(--info)', 'laboratory', L('In the lab', 'ল্যাবে আছে'), L('result or verification pending', 'রেজাল্ট বা ভেরিফিকেশন বাকি')],
    ['ready', '/app/reports', 'var(--accent)', 'reports', L('Ready to hand over', 'ডেলিভারির জন্য রেডি'), L('verified, not collected yet', 'ভেরিফাইড, এখনো নেননি')],
    ['delivered', '/app/reports', 'var(--ok)', 'assistant', L('Delivered today', 'আজ ডেলিভারি হয়েছে'), L('completed', 'সম্পন্ন')],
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
    [L('Critical values', 'ক্রিটিক্যাল ভ্যালু'), d.criticalToday || 0, '/app/laboratory', d.criticalToday > 0],
    [L('Delta-check warnings', 'ডেল্টা চেক সতর্কতা'), d.deltaToday || 0, '/app/laboratory', d.deltaToday > 0],
    [L('Home collections today', 'আজ হোম কালেকশন'), d.homeToday || 0, '/app/home'],
    [L('New home bookings', 'নতুন হোম বুকিং'), d.homeNew || 0, '/app/home', d.homeNew > 0],
  ];
  const crit = (s.alerts || []).filter((a) => a.kind === 'critical').slice(0, 3);
  const money = (v) => L.money(v);
  const cur = t ? t.cur : null; const cmp = t?.cmp || null;
  const fit = (arr) => (t && cmp ? t.labels.map((_, i) => (i < arr.length ? arr[i] : NaN)) : null);
  const mk = (key) => [{ name: L(`Last ${span} days`, `গত ${L.n(span)} দিন`), tag: L('This period', 'এই সময়'), values: cur[key] }, ...(cmp ? [{ name: L(`The ${span} days before`, `তার আগের ${L.n(span)} দিন`), values: fit(cmp.series[key]), labels: cmp.labels }] : [])];
  const tot = t?.totals; const ptot = cmp?.totals;
  const vsPrev = L(`vs the ${span} days before`, `আগের ${L.n(span)} দিনের তুলনায়`);
  const depts = (t?.depts || []).filter((x) => x.cur > 0);
  const deptParts = [...depts.slice(0, 3).map((x) => ({ name: x.dept, value: x.cur })), ...(depts.length > 3 ? [{ name: L('Other', 'অন্যান্য'), value: depts.slice(3).reduce((a, x) => a + x.cur, 0) }] : [])];
  const hoursFrom = 7; const hrs = (t?.byHour || []).slice(hoursFrom, 23);
  const hourLabel = (h) => { const x = (h % 12) || 12; return L(`${x}${h < 12 ? 'a' : 'p'}`, L.n(x)); };
  const tat = t?.tat;
  const chips = (
    <div className="dh-ctl">
      <div className="segbtn" role="group">{[7, 14, 30, 90].map((n) => <button key={n} className={span === n ? 'on' : ''} aria-pressed={span === n} onClick={() => setSpan(n)}>{L(`${n} days`, `${L.n(n)} দিন`)}</button>)}</div>
      <label className="dh-toggle"><input type="checkbox" checked={vs} onChange={(e) => setVs(e.target.checked)} /> {L('Compare with the period before', 'আগের সময়ের সাথে তুলনা')}</label>
      <Link className="dh-link" to="/app/analytics">{L('More analytics', 'আরও অ্যানালিটিক্স')} →</Link>
    </div>
  );

  return (
    <div className="dx">
      <section className="dx-hero">
        <i className="dx-orb a" /><i className="dx-orb b" /><i className="dx-orb c" />
        <div className="dx-hero-top">
          <div className="dx-hello">
            <span className="dx-chip"><span className="dx-live" />{L.p(s.hospital?.short || ['Nirog', 'নিরোগ'])} · {L(`${inQueue} in queue`, `কিউতে ${L.n(inQueue)} জন`)}</span>
            <h1>{hello}{first ? `, ${first}` : ''}</h1>
            <p>{new Date().toLocaleDateString(L.lang === 'bn' ? 'bn-BD' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          </div>
          <div className="dx-hero-fee">
            <span>{L('Collected today', 'আজকের আদায়')}</span>
            <b>{L.money(revToday)}</b>
            <em>{revYesterday ? <><Delta cur={revToday} prev={revYesterday} /> {L(`yesterday ${L.money(revYesterday)}`, `গতকাল ${L.money(revYesterday)}`)}</> : L('Nothing collected yesterday', 'গতকাল আদায় হয়নি')}</em>
            <div className="dx-hero-spark"><Sparkline values={d.revenue} width={240} height={54} /><small>{L('last 7 days', 'গত ৭ দিন')}</small></div>
          </div>
        </div>
        <div className="dx-flow" aria-label={L('Reports in progress', 'চলমান রিপোর্ট')}>
          {stages.map(([k, to, c, icon, label, hint]) => (
            <Link key={k} to={to} className="dx-tile" style={{ '--c': c }}>
              <span className="dx-ic"><Icon name={icon} /></span>
              <div><b>{L.n(d.pipe[k])}</b><span>{label}</span><em>{hint}</em></div>
            </Link>
          ))}
        </div>
      </section>

      {crit.length > 0 && (
        <Link to="/app/laboratory" className="dx-crit">
          <b>⚠ {L('Critical values released recently', 'সম্প্রতি রিলিজ হওয়া ক্রিটিক্যাল ভ্যালু')}</b>
          {crit.map((a) => <span key={a.id}>{a.patient} · {a.detail.map((x) => `${x.name} ${x.v}`).join(', ')} · {L('told', 'জানানো')}: {a.note}</span>)}
        </Link>
      )}
      <div className="dx-kpis">
        <Glass className="dx-kpi">
          <span>{L('Patients today', 'আজকের রোগী')}</span>
          <b>{L.n(d.visits[6])}</b>
          <em>{L(`${s.served} seen, ${inQueue} waiting`, `${L.n(s.served)} জন দেখা হয়েছে, ${L.n(inQueue)} জন অপেক্ষায়`)}</em>
          <Sparkline values={d.visits} width={200} height={40} />
        </Glass>
        <Glass className="dx-kpi">
          <span>{L(`Income · ${span} days`, `আয় · ${L.n(span)} দিন`)}</span>
          <b>{L.money(tot?.income || 0)}</b>
          <em>{ptot ? <><Delta cur={tot.income} prev={ptot.income} /> {vsPrev}</> : L(`${L.money(tot?.perInvoice || 0)} per invoice`, `ইনভয়েস প্রতি ${L.money(tot?.perInvoice || 0)}`)}</em>
          {cur && <Sparkline values={cur.income} width={200} height={40} />}
        </Glass>
        <Glass className={`dx-kpi${s.kpi.due ? ' dx-alert' : ''}`}>
          <span>{L('Total due', 'মোট বাকি')}</span>
          <b>{L.money(s.kpi.due)}</b>
          <em>{L(`${d.testsToday} tests in ${d.invoicesToday} invoices today`, `আজ ${L.n(d.invoicesToday)}টি ইনভয়েসে ${L.n(d.testsToday)}টি টেস্ট`)}</em>
          <div className="dx-kpi-foot"><Link to="/app/mis">{L('See who owes', 'কার কাছে বাকি দেখুন')} →</Link></div>
        </Glass>
        <Glass className="dx-kpi dx-kpi-ring">
          <div>
            <span>{L('Beds occupied', 'বেড ভর্তি')}</span>
            <b>{L.n(occ)} / {L.n(beds.length)}</b>
            <em>{L(`${beds.length - occ} free`, `${L.n(beds.length - occ)}টি খালি`)} · <Link to="/app/beds">{L('Beds', 'বেড')}</Link></em>
          </div>
          <Ring pct={pct} size={78} label={L('Beds occupied', 'বেড ভর্তি')} />
        </Glass>
      </div>

      <Glass title={L('Income', 'আয়')} right={chips}>
        {cur ? <TrendChart labels={t.labels} by={t.by} series={mk('income')} fmt={money} height={300} /> : <div style={{ height: 300 }} />}
      </Glass>

      <div className="dx-grid2">
        <Glass title={L('Patients seen by doctors', 'ডাক্তারের রোগী')}>{cur ? <TrendChart labels={t.labels} by={t.by} series={mk('patients')} int fmt={(v) => L.n(v)} height={220} /> : <div style={{ height: 220 }} />}</Glass>
        <Glass title={L('Lab invoices', 'ল্যাব ইনভয়েস')}>{cur ? <TrendChart labels={t.labels} by={t.by} series={mk('orders')} int fmt={(v) => L.n(v)} height={220} /> : <div style={{ height: 220 }} />}</Glass>
      </div>

      <div className="dx-grid3">
        <Glass title={L('Income by department', 'বিভাগ অনুযায়ী আয়')}>
          {deptParts.length ? <Donut parts={deptParts} fmt={money} /> : <p className="note">{L('No tests in this period.', 'এই সময়ে কোনো টেস্ট নেই।')}</p>}
        </Glass>
        <Glass title={L('Report turnaround', 'রিপোর্ট দিতে কত সময়')} right={<span className="muted">{L('sample billed → verified', 'বিল → ভেরিফাইড')}</span>}>
          {tat ? (
            <div className="dx-tat">
              <Ring pct={tat.within24} size={92} label={L('Within 24 hours', '২৪ ঘণ্টার মধ্যে')} />
              <div>
                <b>{tat.avgMin >= 60 ? L(`${Math.round(tat.avgMin / 6) / 10} h`, `${L.n(Math.round(tat.avgMin / 6) / 10)} ঘণ্টা`) : L(`${tat.avgMin} min`, `${L.n(tat.avgMin)} মিনিট`)}</b>
                <span>{L('average', 'গড়')}</span>
                <em>{L(`${tat.within6}% within 6 hours · ${tat.within24}% within 24`, `৬ ঘণ্টায় ${L.n(tat.within6)}% · ২৪ ঘণ্টায় ${L.n(tat.within24)}%`)}</em>
                <em className={tat.waiting ? 'hot' : ''}>{L(`${tat.waiting} tests still open${tat.oldestH ? `, oldest ${tat.oldestH} h` : ''}`, `${L.n(tat.waiting)}টি টেস্ট বাকি${tat.oldestH ? `, পুরোনোটি ${L.n(tat.oldestH)} ঘণ্টা` : ''}`)}</em>
              </div>
            </div>
          ) : <div style={{ height: 120 }} />}
        </Glass>
        <Glass title={L('Slowest departments', 'ধীর বিভাগ')} right={<span className="muted">{L('average minutes', 'গড় মিনিট')}</span>}>
          {(tat?.depts || []).length ? <CompareBars rows={tat.depts.slice(0, 5).map((x) => ({ name: x.dept, cur: x.avgMin }))} fmt={(v) => L.n(v)} /> : <p className="note">{L('No verified reports yet.', 'এখনো ভেরিফাইড রিপোর্ট নেই।')}</p>}
        </Glass>
      </div>

      <div className="dx-grid2">
        <Glass title={L('Busy hours', 'ব্যস্ত সময়')} right={<span className="muted">{L('test invoices by hour', 'ঘণ্টা অনুযায়ী টেস্ট ইনভয়েস')}</span>}>
          {t && <Columns values={hrs} labels={hrs.map((_, i) => hourLabel(i + hoursFrom))} height={170} tickEvery={2} fmt={(v) => L.n(v)} unit={L('invoices', 'টি')} />}
        </Glass>
        <Glass title={L('Busy days', 'ব্যস্ত দিন')} right={<span className="muted">{L('test invoices by weekday', 'বার অনুযায়ী টেস্ট ইনভয়েস')}</span>}>
          {t && <Columns values={t.byWeekday} labels={WEEK.map((w) => L(w[0], w[1]))} height={170} fmt={(v) => L.n(v)} unit={L('invoices', 'টি')} />}
        </Glass>
      </div>

      <div className="dx-grid2">
        <Glass title={L('Live queue', 'লাইভ সিরিয়াল')} right={<Link className="dx-more" to="/app/reception">{L('Open reception', 'রিসেপশন খুলুন')} →</Link>}>
          <div className="dx-queue">
            {s.doctors.filter((x) => x.active).map((x) => (
              <div key={x.id}>
                <span className="dx-qph">{x.photo ? <img src={x.photo} alt="" /> : (x.n || '').replace(/^(dr\.?|ডা\.?)\s*/i, '').slice(0, 1)}</span>
                <span className="dx-qn"><b>{x.n}</b><small>{L.p(x.s)} · {L('Room', 'রুম')} {L.n(x.room)}</small></span>
                <span className="dx-qc"><b>{L.n(x.c)}</b><small>{L('now', 'চলছে')}</small></span>
                <span className="dx-qc"><b>{L.n(x.l - x.c)}</b><small>{L('waiting', 'অপেক্ষা')}</small></span>
                {x.late ? <span className="badge warn">{L(`${x.late} min late`, `${L.n(x.late)} মিনিট দেরি`)}</span> : x.pin ? <span className="badge bad">{L('Emergency inside', 'জরুরি রোগী ভেতরে')}</span> : <span className="badge ok">{L('On time', 'সময়মতো')}</span>}
              </div>
            ))}
          </div>
        </Glass>
        <Glass title={L('Today at a glance', 'আজ এক নজরে')}>
          <div className="dh-glance">
            {glance.map(([label, v, to, hot]) => <Link key={label} to={to}><span>{label}</span><b className={hot ? 'hot' : ''}>{typeof v === 'number' ? L.n(v) : v}</b></Link>)}
          </div>
        </Glass>
      </div>

      <div className="dx-grid2">
        <Glass title={L('Priority approvals', 'অগ্রাধিকার অনুমোদন')}>
          <div className="form-row"><input type="password" placeholder={L('Admin PIN', 'অ্যাডমিন PIN')} value={pin} onChange={(e) => setPin(e.target.value)} /></div>
          {waiting.length === 0 && <p className="note">{L('No requests waiting.', 'কোনো অনুরোধ নেই')}</p>}
          {waiting.map((x) => (
            <div className="form-row" key={x.id}>
              <span style={{ fontSize: 14.5 }}>{x.name}, {L.p(x.why)}, {x.docName}</span>
              <button className="btn g" onClick={() => A.approvePriority(x.id, true, pin)}>{L('Approve', 'অনুমোদন')}</button>
              <button className="btn o" onClick={() => A.approvePriority(x.id, false, pin)}>{L('Reject', 'বাতিল')}</button>
            </div>
          ))}
        </Glass>
        <Glass title={L('What just happened', 'এইমাত্র যা হলো')}><LogList items={s.log} max={7} empty={L('Nothing yet today.', 'আজ এখনো কিছু হয়নি')} /></Glass>
      </div>

      <Analytics embedded />

      <Glass title={L('Audit log (cannot be changed or deleted)', 'অডিট লগ (বদলানো বা মোছা যায় না)')}><LogList items={s.aud} max={12} empty={L('No entries yet.', 'এখনো কিছু নেই')} /></Glass>
    </div>
  );
}
