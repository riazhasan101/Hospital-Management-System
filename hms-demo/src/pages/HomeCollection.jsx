import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { A, useStore, useL, HOSPITAL } from '../store.js';
import Icon from '../icons.jsx';
import { Page, Panel } from './ui.jsx';

/** Public page (no sign-in): a patient books a home sample collection. Name, mobile, address, day and time; tests are optional. */
export function HomeBook() {
  const L = useL();
  const s = useStore();
  const [info, setInfo] = useState(null);
  const [f, setF] = useState({ name: '', mobile: '', address: '', area: '', day: '', slot: 'morning', tests: [], note: '' });
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [done, setDone] = useState(null);
  useEffect(() => { A.publicTests().then((x) => { setInfo(x); if (x) setF((o) => ({ ...o, day: o.day || x.today })); }); }, []);
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const tests = useMemo(() => (info?.tests || []).filter((t) => t.sample && (!q || `${t.code} ${t.t}`.toLowerCase().includes(q.toLowerCase()))), [info, q]);
  const total = (info?.tests || []).filter((t) => f.tests.includes(t.code)).reduce((a, t) => a + t.price, 0);
  const toggle = (c) => setF({ ...f, tests: f.tests.includes(c) ? f.tests.filter((x) => x !== c) : [...f.tests, c] });
  async function go(e) {
    e.preventDefault(); setBusy(true); setErr(null);
    const r = await A.publicHome(f);
    setBusy(false);
    if (r.ok) setDone(r.ref); else setErr(r.error);
  }
  const hosp = info?.hospital || HOSPITAL;
  return (
    <div className="portal">
      <div className="portal-top">
        <Link to="/" style={{ color: 'inherit', textDecoration: 'none' }}><b>{L.p(hosp.short)}</b></Link>
        <div className="form-row">
          <button className="icon-btn" onClick={() => A.set({ theme: s.theme === 'dark' ? 'light' : 'dark' })} aria-label={s.theme === 'dark' ? L('Light mode', 'লাইট মোড') : L('Dark mode', 'ডার্ক মোড')}><Icon name={s.theme === 'dark' ? 'sun' : 'moon'} /></button>
          <button className="btn o" onClick={() => A.set({ lang: L.lang === 'bn' ? 'en' : 'bn' })}>{L('বাংলা', 'English')}</button>
        </div>
      </div>
      {done ? (
        <div className="portal-msg">
          <span className="home-ok"><Icon name="assistant" /></span>
          <h1>{L('Booking received', 'বুকিং হয়েছে')}</h1>
          <p className="muted">{L('Your booking number', 'আপনার বুকিং নম্বর')}: <b className="mono">{done}</b></p>
          <p style={{ marginTop: 12 }}>{L('We will call you to confirm the time. An SMS confirms the booking.', 'সময় নিশ্চিত করতে আমরা ফোন করব। বুকিংয়ের SMS যাবে।')}</p>
          {hosp.phone && <p>{L('Questions? Call', 'প্রশ্ন থাকলে ফোন করুন')} <a href={`tel:${hosp.phone}`}>{hosp.phone}</a></p>}
          <p style={{ marginTop: 18 }}><Link className="btn o" to="/">{L('Back to home', 'হোমে ফিরুন')}</Link></p>
        </div>
      ) : (
        <form className="portal-card home-card" onSubmit={go}>
          <h1>{L('Sample collection at home', 'বাসা থেকে স্যাম্পল কালেকশন')}</h1>
          <p className="muted">{L('Our trained collector comes to your home at the time you pick. Pay at collection.', 'আপনার পছন্দের সময়ে আমাদের প্রশিক্ষিত কালেক্টর বাসায় আসবেন। টাকা স্যাম্পল নেওয়ার সময়।')}{info?.fee ? ` ${L(`Visit fee ৳${info.fee}.`, `ভিজিট ফি ৳${L.n(info.fee)}।`)}` : ''}</p>
          <div className="home-grid">
            <label className="field">{L('Patient name', 'রোগীর নাম')}<input value={f.name} onChange={up('name')} required autoComplete="name" /></label>
            <label className="field">{L('Mobile number', 'মোবাইল নম্বর')}<input value={f.mobile} onChange={up('mobile')} inputMode="tel" placeholder="01XXXXXXXXX" required autoComplete="tel" /></label>
          </div>
          <label className="field">{L('Full address (house, road, landmark)', 'পূর্ণ ঠিকানা (বাসা, রোড, চেনার জায়গা)')}<textarea className="area" rows={2} value={f.address} onChange={up('address')} required autoComplete="street-address" /></label>
          <div className="home-grid">
            <label className="field">{L('Area', 'এলাকা')}<input value={f.area} onChange={up('area')} placeholder={L('e.g. Savar', 'যেমন: সাভার')} /></label>
            <label className="field">{L('Day', 'দিন')}<input type="date" value={f.day} min={info?.today} max={info?.last} onChange={up('day')} required /></label>
          </div>
          <div className="field">{L('Time', 'সময়')}
            <div className="segbtn home-slots" role="group">
              {['morning', 'noon', 'evening'].filter((k) => info?.slots?.[k]).map((k) => [k, info.slots[k]]).map(([k, v]) => <button type="button" key={k} className={f.slot === k ? 'on' : ''} onClick={() => setF({ ...f, slot: k })}>{L.p(v)}</button>)}
            </div>
          </div>
          <div className="field">{L('Tests (optional: you can also tell us on the phone)', 'টেস্ট (ঐচ্ছিক: ফোনেও বলতে পারবেন)')}
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Search a test', 'টেস্ট খুঁজুন')} />
            <div className="home-tests">
              {tests.map((t) => (
                <label key={t.code} className={f.tests.includes(t.code) ? 'on' : ''}>
                  <input type="checkbox" checked={f.tests.includes(t.code)} onChange={() => toggle(t.code)} />
                  <span>{t.t}<small>{t.dept}</small></span><b>৳{L.n(t.price)}</b>
                </label>
              ))}
            </div>
            {f.tests.length > 0 && <p className="home-total">{L(`${f.tests.length} tests · ৳${total}`, `${L.n(f.tests.length)}টি টেস্ট · ৳${L.n(total)}`)}{info?.fee ? L(` + visit fee ৳${info.fee}`, ` + ভিজিট ফি ৳${L.n(info.fee)}`) : ''}</p>}
          </div>
          <label className="field">{L('Note (optional)', 'নোট (ঐচ্ছিক)')}<input value={f.note} onChange={up('note')} placeholder={L('e.g. fasting sample, elderly patient', 'যেমন: খালি পেটের স্যাম্পল, বয়স্ক রোগী')} /></label>
          {err && <div className="allergy" role="alert">{L.p(err)}</div>}
          <button className="btn lg" style={{ width: '100%', marginTop: 18 }} disabled={busy || !info}>{busy ? L('Booking…', 'বুকিং হচ্ছে…') : L('Book home collection', 'হোম কালেকশন বুক করুন')}</button>
          <p className="note">{L('Your details are used only for this visit. Reports can be downloaded online with the invoice number and mobile.', 'আপনার তথ্য শুধু এই ভিজিটের জন্য। রিপোর্ট অনলাইনে ইনভয়েস নম্বর ও মোবাইল দিয়ে ডাউনলোড করা যায়।')}</p>
        </form>
      )}
    </div>
  );
}

const ST = { new: ['New', 'নতুন', 'warn'], assigned: ['Assigned', 'দায়িত্ব দেওয়া', 'processing'], collected: ['Collected', 'সংগ্রহ হয়েছে', 'ok'], cancelled: ['Cancelled', 'বাতিল', 'bad'] };
const SLOT = { morning: ['8–11 am', 'সকাল ৮–১১টা'], noon: ['11 am–2 pm', 'বেলা ১১–২টা'], evening: ['4–7 pm', 'বিকাল ৪–৭টা'] };

/** Staff list of home collections: who goes, then collected (with the invoice made at the counter) or cancelled. */
export default function HomeVisits() {
  const s = useStore();
  const L = useL();
  const [who, setWho] = useState({});
  const [dx, setDx] = useState({});
  const [show, setShow] = useState('open');
  const rows = (s.home || []).filter((h) => (show === 'open' ? ['new', 'assigned'].includes(h.status) : true));
  const day = (d) => new Date(d + 'T00:00').toLocaleDateString(L.lang === 'bn' ? 'bn-BD' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return (
    <Page title={L('Home collection', 'হোম কালেকশন')} sub={L('Bookings from the public page. Assign a collector, then mark it collected with the test invoice.', 'পাবলিক পেজ থেকে আসা বুকিং। কালেক্টর ঠিক করুন, তারপর টেস্ট ইনভয়েসসহ সংগ্রহ হয়েছে দিন।')}>
      <Panel title={L('Bookings', 'বুকিং')} right={
        <div className="segbtn"><button className={show === 'open' ? 'on' : ''} onClick={() => setShow('open')}>{L('Open', 'চলমান')}</button><button className={show === 'all' ? 'on' : ''} onClick={() => setShow('all')}>{L('All', 'সব')}</button></div>
      }>
        <div className="scroll-x">
          <table>
            <thead><tr><th>{L('When', 'কখন')}</th><th>{L('Patient', 'রোগী')}</th><th>{L('Address', 'ঠিকানা')}</th><th>{L('Tests', 'টেস্ট')}</th><th>{L('Status', 'অবস্থা')}</th><th /></tr></thead>
            <tbody>
              {rows.map((h) => (
                <tr key={h.id}>
                  <td><b>{day(h.day)}</b><div className="muted" style={{ fontSize: 12 }}>{L.p(SLOT[h.slot])}</div><div className="mono muted" style={{ fontSize: 11.5 }}>{h.ref}</div></td>
                  <td>{h.name}<div><a className="mono" href={`tel:+${h.mobile}`}>{h.mobile.replace(/^88/, '')}</a></div></td>
                  <td style={{ maxWidth: 260 }}>{h.address}{h.area && <div className="muted" style={{ fontSize: 12 }}>{h.area}</div>}{h.note && <div className="muted" style={{ fontSize: 12 }}>📝 {h.note}</div>}</td>
                  <td className="mono" style={{ fontSize: 12.5 }}>{h.tests.join(', ') || '—'}</td>
                  <td><span className={`badge ${ST[h.status][2]}`}>{L(ST[h.status][0], ST[h.status][1])}</span>{h.staff && <div className="muted" style={{ fontSize: 12 }}>{h.staff}</div>}{h.dx && <div className="mono" style={{ fontSize: 12 }}>{h.dx}</div>}</td>
                  <td>
                    {h.status === 'new' && (
                      <div className="form-row">
                        <input style={{ width: 120 }} placeholder={L('Collector', 'কালেক্টর')} value={who[h.id] || ''} onChange={(e) => setWho({ ...who, [h.id]: e.target.value })} />
                        <button className="btn g" disabled={!who[h.id]?.trim()} onClick={() => A.homeVisit({ id: h.id, status: 'assigned', staff: who[h.id] })}>{L('Assign', 'দায়িত্ব দিন')}</button>
                      </div>
                    )}
                    {h.status === 'assigned' && (
                      <div className="form-row">
                        <input style={{ width: 100 }} placeholder="D-0001" value={dx[h.id] || ''} onChange={(e) => setDx({ ...dx, [h.id]: e.target.value })} title={L('Test invoice number (optional)', 'টেস্ট ইনভয়েস নম্বর (ঐচ্ছিক)')} />
                        <button className="btn g" onClick={() => A.homeVisit({ id: h.id, status: 'collected', dxId: dx[h.id] || '' })}>{L('Collected', 'সংগ্রহ হয়েছে')}</button>
                      </div>
                    )}
                    {['new', 'assigned'].includes(h.status) && <button className="btn o" style={{ marginTop: 6 }} onClick={() => A.homeVisit({ id: h.id, status: 'cancelled' })}>{L('Cancel', 'বাতিল')}</button>}
                  </td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan="6" className="muted">{L('No bookings.', 'কোনো বুকিং নেই।')}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="note">{L('The patient gets an SMS when the booking is made and when a collector is assigned. Bill the tests in Test billing as usual; the invoice number links the visit to the report.', 'বুকিং হলে এবং কালেক্টর ঠিক হলে রোগী SMS পান। টেস্টের বিল টেস্ট বিলিং-এ আগের মতোই করুন; ইনভয়েস নম্বর দিলে ভিজিটের সাথে রিপোর্ট যুক্ত থাকে।')} <a href="/home-collection" target="_blank" rel="noreferrer">{L('Open the booking page', 'বুকিং পেজ খুলুন')} ↗</a></p>
      </Panel>
    </Page>
  );
}
