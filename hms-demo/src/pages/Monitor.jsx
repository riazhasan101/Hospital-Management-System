import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { A, useL } from '../store.js';
import '../monitor.css';

const pad = (n) => String(n).padStart(2, '0');

const TIPS = [
  ['Drink enough clean water through the day.', 'সারাদিন পর্যাপ্ত বিশুদ্ধ পানি পান করুন।'],
  ['Wash your hands with soap before eating.', 'খাওয়ার আগে সাবান দিয়ে হাত ধুয়ে নিন।'],
  ['Keep your old prescriptions and reports ready for the doctor.', 'আগের প্রেসক্রিপশন ও রিপোর্ট হাতের কাছে রাখুন।'],
  ['Take medicines exactly as the doctor wrote them.', 'ডাক্তার যেভাবে লিখেছেন, ঠিক সেভাবেই ওষুধ খান।'],
  ['A 30-minute walk every day keeps the heart healthy.', 'প্রতিদিন ৩০ মিনিট হাঁটা হৃদয় সুস্থ রাখে।'],
  ['Fasting blood tests: nothing but water for 8 to 12 hours before.', 'খালি পেটের টেস্টের আগে ৮–১২ ঘণ্টা পানি ছাড়া কিছু খাবেন না।'],
  ['Collect your test report online with the invoice number and mobile.', 'ইনভয়েস নম্বর আর মোবাইল দিয়ে অনলাইনে রিপোর্ট নিন।'],
  ['Please keep your phone on silent in the waiting room.', 'ওয়েটিং রুমে ফোন সাইলেন্ট রাখুন।'],
];

/** A short two-note chime when the number changes (works once the screen was clicked or made full screen). */
function chime() {
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    const ctx = chime.ctx || (chime.ctx = new C());
    [[880, 0], [660, 0.28]].forEach(([f, t]) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.7);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.75);
    });
  } catch { /* no sound on this device */ }
}

/**
 * Fullscreen chamber display. Opened by its secret pairing link, needs no login,
 * and receives serial numbers and status only — never names or clinical data (IN-07).
 * The doctor (photo, name, degrees) on the left, now serving and the next serials on the right.
 */
export default function Monitor() {
  const { id: token } = useParams();
  const L = useL();
  const nav = useNavigate();
  const [d, setD] = useState(undefined);
  const [pin, setPin] = useState('');
  const [bad, setBad] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [tip, setTip] = useState(0);

  useEffect(() => {
    let on = true;
    const load = () => A.monitor(token).then((x) => { if (on) setD((old) => (x || old === undefined ? x : old)); });
    load();
    const h = setInterval(load, 2000);
    return () => { on = false; clearInterval(h); };
  }, [token]);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    const u = setInterval(() => setTip((i) => (i + 1) % TIPS.length), 9000);
    return () => { clearInterval(t); clearInterval(u); };
  }, []);
  const cur = d ? d.c : null;
  const prev = useRef(null);
  useEffect(() => {
    if (cur == null) return;
    if (prev.current !== null && prev.current !== cur && cur) chime();
    prev.current = cur;
  }, [cur]);

  if (d === undefined) return <div className="wr" />;
  if (!d) return <div className="wr wr-msg">{L('Monitor not paired', 'মনিটর পেয়ার করা নেই')}</div>;
  const next = [1, 2, 3, 4].map((k) => d.c + k).filter((n) => n <= d.l);
  const waiting = Math.max(d.l - d.c, 0);
  const per = d.perMin || 8;
  const time = now.toLocaleTimeString(L.lang === 'bn' ? 'bn-BD' : 'en-GB', { hour: 'numeric', minute: '2-digit' });
  const date = now.toLocaleDateString(L.lang === 'bn' ? 'bn-BD' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const status = d.pin ? ['late', L('Emergency patient inside', 'জরুরি রোগী ভেতরে')]
    : d.late ? ['late', L(`The doctor will be ${d.late} minutes late`, `ডাক্তার ${L.n(d.late)} মিনিট দেরিতে আসবেন`)]
      : d.c ? ['live', L('Consultation going on', 'রোগী দেখা চলছে')] : ['wait', L('Starting soon', 'শীঘ্রই শুরু হবে')];

  async function exit() {
    if (!(await A.monitorExit(token, pin))) return setBad(true);
    try { document.exitFullscreen?.().catch(() => {}); } catch { /* not fullscreen */ }
    nav('/app/monitors');
  }
  return (
    <div className="wr" onDoubleClick={() => document.documentElement.requestFullscreen?.().catch(() => {})} onClick={() => chime.ctx?.resume?.()}>
      <header className="wr-top">
        <span className="wr-brand">{d.hospital.logo ? <img className="wr-logo" src={d.hospital.logo} alt="" /> : <span className="wr-mark">+</span>}{L.p(d.hospital.short)}</span>
        <span className="wr-place">{d.room ? `${L('Room', 'রুম')} ${L.n(d.room)}` : ''}</span>
        <span className="wr-clock"><b>{time}</b><small>{date}</small></span>
      </header>

      <main className="wr-body">
        <section className="wr-doc">
          <div className="wr-photo">{d.photo ? <img src={d.photo} alt="" /> : <span>{(d.n || '').replace(/^(dr\.?|ডা\.?)\s*/i, '').slice(0, 1) || '+'}</span>}</div>
          <h1>{d.n}</h1>
          {d.degrees && <p className="wr-deg">{d.degrees}</p>}
          {(d.s[0] || d.s[1]) && <p className="wr-spec">{L.p(d.s)}</p>}
          <div className={`wr-status ${status[0]}`}><i />{status[1]}</div>
        </section>

        <section className="wr-queue">
          <div className="wr-now">
            <span className="wr-lbl">{L('Now serving', 'এখন চলছে')}</span>
            <div key={d.c} className="wr-big">{d.c ? L.n(pad(d.c)) : '—'}</div>
            <span className="wr-hint">{L('Serial number', 'সিরিয়াল নম্বর')}</span>
          </div>

          <div className="wr-next">
            <span className="wr-lbl">{L('Next in line', 'পরবর্তী সিরিয়াল')}</span>
            <div className="wr-chips">
              {next.length ? next.map((n, i) => (
                <div key={n} className={i === 0 ? 'first' : ''}>
                  <b>{L.n(pad(n))}</b>
                  <small>{i === 0 ? L('Get ready', 'প্রস্তুত থাকুন') : L(`~${i * per} min`, `~${L.n(i * per)} মিনিট`)}</small>
                </div>
              )) : <p className="wr-none">{L('No one waiting', 'কেউ অপেক্ষায় নেই')}</p>}
            </div>
          </div>

          <div className="wr-stats">
            <div><b>{L.n(waiting)}</b><span>{L('Waiting', 'অপেক্ষায়')}</span></div>
            <div><b>{L.n(d.l || 0)}</b><span>{L('Serials today', 'আজকের সিরিয়াল')}</span></div>
            <div><b>{L.n(waiting * per)}<small>{L(' min', ' মি.')}</small></b><span>{L('Last in line waits', 'শেষজনের অপেক্ষা')}</span></div>
          </div>
        </section>
      </main>

      <footer className="wr-foot">
        <span className="wr-tip-tag">{L('Health tip', 'স্বাস্থ্য টিপস')}</span>
        <span key={tip} className="wr-tip">{L(...TIPS[tip])}</span>
        <span className="wr-note">{L('Only serial numbers are shown here.', 'এখানে শুধু সিরিয়াল নম্বর দেখানো হয়।')}</span>
      </footer>

      <div className="monitor-exit">
        <input type="password" placeholder="PIN" aria-label="PIN" value={pin} className={bad ? 'bad' : ''} onChange={(e) => { setPin(e.target.value); setBad(false); }} />
        <button onClick={exit} aria-label={L('Close the monitor', 'মনিটর বন্ধ করুন')}>✕</button>
      </div>
    </div>
  );
}
