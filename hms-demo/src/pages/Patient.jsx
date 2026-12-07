import { useEffect, useState } from 'react';
import { A, useStore, useL, eta, clock, HOSPITAL } from '../store.js';
import { Panel, LogList } from './ui.jsx';
import HealthSummary from './HealthSummary.jsx';

const pad = (n) => String(n).padStart(2, '0');

/** Patient-side live serial tracker. Shows no clinical data (IN-07). */
export default function Patient() {
  const s = useStore();
  const L = useL();
  const [di, setDi] = useState(0);
  const [sum, setSum] = useState(null);
  const recCount = s.rec.length;
  useEffect(() => { let on = true; A.mySummary().then((x) => on && setSum(x)); return () => { on = false; }; }, [recCount]);
  const doctors = s.doctors.filter((x) => x.active);
  const d = doctors[di];
  const my = d && s.me[d.id];
  if (!d) return null;
  const e = eta(d, my);

  function voice() {
    const m = my
      ? L(`Your serial is ${my}. Now serving ${d.c}. ${e.ahead} ahead of you. Estimated time ${clock(e.at, L)}`, `আপনার সিরিয়াল ${L.n(my)}। এখন চলছে ${L.n(d.c)}। আপনার আগে ${L.n(e.ahead)} জন। আনুমানিক সময় ${clock(e.at, L)}`)
      : L('You have not taken a serial yet', 'আপনি এখনো সিরিয়াল নেননি');
    try { const u = new SpeechSynthesisUtterance(m); u.lang = L.lang === 'bn' ? 'bn-BD' : 'en-US'; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* no speech support */ }
  }

  let status = '', cls = '';
  if (my) {
    const go = e.ahead <= 3 && e.ahead > 0;
    if (d.c >= my) status = L('It is your turn now', 'এখন আপনার পালা');
    else if (d.late) { status = L(`Doctor will be ${d.late} min late · ${e.ahead} ahead of you`, `ডাক্তার ${L.n(d.late)} মিনিট দেরিতে আসবেন · আপনার আগে ${L.n(e.ahead)}`); cls = 'late'; }
    else if (d.pin) status = L(`🚨 Emergency patient inside (approved) · ${e.ahead} ahead`, `🚨 জরুরি রোগী ভেতরে (অনুমোদিত) · আপনার আগে ${L.n(e.ahead)}`);
    else if (go) { status = L(`Leave now · ${e.ahead} ahead of you`, `এখন রওনা দিন · আপনার আগে ${L.n(e.ahead)} জন`); cls = 'go'; }
    else status = L(`Chamber running · ${e.ahead} ahead of you`, `চেম্বার চলছে · আপনার আগে ${L.n(e.ahead)}`);
  }

  return (
    <div style={{ maxWidth: 760 }}>
      <div className="chips">
        {doctors.map((x, i) => (
          <button key={x.id} className={`chip${i === di ? ' on' : ''}`} onClick={() => setDi(i)}>
            <b>{x.n}</b><small>{L.p(x.s)} · {L('Room', 'রুম')} {L.n(x.room)} · {L.money(x.fee)}</small>
          </button>
        ))}
      </div>

      {!my ? (
        <Panel title={`${d.n} – ${L('no serial yet', 'সিরিয়াল নেই')}`}>
          <p className="muted" style={{ fontSize: 13.5, marginBottom: 12 }}>{L(`Now serving ${d.c} · total ${d.l}`, `এখন চলছে ${L.n(d.c)} · মোট ${L.n(d.l)}`)}</p>
          <div className="form-row">
            <button className="btn" onClick={() => A.bookSelf(d.id)}>{L('Book a serial online', 'অনলাইনে সিরিয়াল বুক করুন')}</button>
            {s.videoOn && <button className="btn o" onClick={() => A.bookSelf(d.id, true)}>🎥 {L('Book a video consultation', 'ভিডিও কনসালটেশন বুক করুন')}</button>}
          </div>
          {s.videoOn && <p className="note">{L('Video: you get a private link by SMS and here; join it when your serial comes up.', 'ভিডিও: SMS-এ ও এখানে একটি প্রাইভেট লিংক পাবেন; সিরিয়াল এলে লিংকে যোগ দিন।')}</p>}
        </Panel>
      ) : (
        <>
          <div className="disp">
            <div className="lbl">{L.p(HOSPITAL.short)} · {d.n}</div>
            <div className="disp-row">
              <div><div className="lbl">{L('Your serial', 'আপনার সিরিয়াল')}</div><div className="seg big">{pad(my)}</div></div>
              <div style={{ textAlign: 'right' }}><div className="lbl">{L('Now serving', 'এখন চলছে')}</div><div className="seg sm">{pad(d.c)}</div></div>
            </div>
            <div className="disp-bar"><i style={{ width: `${Math.min(100, Math.round((d.c / my) * 100))}%` }} /></div>
            <div className="lbl disp-row"><span>{L('Your position', 'আপনার অবস্থান')}</span><span>{L(`${e.ahead} ahead`, `${L.n(e.ahead)} জন আগে`)}</span></div>
            <div className={`pill ${cls}`}>{status}</div>
          </div>
          {s.meVideo[d.id] && (
            <div className={`video-card${d.c >= my ? ' now' : ''}`}>
              <p>🎥 <b>{L('Video consultation', 'ভিডিও কনসালটেশন')}</b><br />{d.c >= my ? L('The doctor is ready: join now.', 'ডাক্তার প্রস্তুত: এখনই যোগ দিন।') : L('Join the link when your serial comes up.', 'সিরিয়াল এলে লিংকে যোগ দিন।')}</p>
              <a className="btn" href={s.meVideo[d.id]} target="_blank" rel="noreferrer">{L('Join video call', 'ভিডিও কলে যোগ দিন')}</a>
            </div>
          )}
          <div className="kpi-row" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div className="kpi"><span>{L('Ahead of you', 'আপনার আগে')}</span><b>{L.n(e.ahead)}</b></div>
            <div className="kpi"><span>{L('Estimated time', 'আনুমানিক সময়')}</span><b>{clock(e.at, L)}</b><em>{L(`about ${e.mins} more minutes`, `আরও প্রায় ${L.n(e.mins)} মিনিট`)}</em></div>
          </div>
        </>
      )}

      <div className="cols-2" style={{ marginTop: 20 }}>
        <Panel title={L('🔔 Notifications', '🔔 নোটিফিকেশন')}><LogList items={s.log} max={5} empty={L('Do something at the counter — it shows up here.', 'কাউন্টার থেকে কিছু করুন — এখানে আসবে')} /></Panel>
        <Panel title={L('📁 My records', '📁 আমার রেকর্ড')}>
          <div className="log-list">{s.rec.slice(0, 5).map((x, i) => <div key={i}><b>{L.p(x.d)}</b> · {L.p(x.t)}</div>)}</div>
        </Panel>
      </div>

      {sum && (
        <Panel title={L('🩺 My health summary', '🩺 আমার স্বাস্থ্য সারাংশ')}>
          <HealthSummary data={sum} who="patient" />
        </Panel>
      )}

      <div className="form-row" style={{ marginTop: 16 }}>
        <button className="btn w" onClick={() => A.ambulance()}>🚑 {L('Call ambulance', 'অ্যাম্বুলেন্স কল')}</button>
        <button className="btn o" onClick={voice}>🔊 {L('Listen', 'ভয়েসে শুনুন')}</button>
        <button className="btn o" onClick={() => A.set({ big: !s.big })}>🔍 {s.big ? L('Normal text', 'সাধারণ ফন্ট') : L('Large text', 'বড় ফন্ট')}</button>
        <select value={s.channel} onChange={(e) => A.channel(e.target.value)}>{['App', 'SMS', 'WhatsApp'].map((x) => <option key={x}>{x}</option>)}</select>
      </div>
      <p className="note">{L('Choose how you get serial and delay news — SMS if you have no smartphone.', 'সিরিয়াল ও দেরির খবর কোন মাধ্যমে পাবেন সেটা বেছে নিন — স্মার্টফোন না থাকলে SMS।')}</p>
    </div>
  );
}
