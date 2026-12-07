import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { A, useL } from '../store.js';

const pad = (n) => String(n).padStart(2, '0');

/**
 * Fullscreen chamber display. Opened by its secret pairing link, needs no login,
 * and receives serial numbers and status only — never names or clinical data (IN-07).
 */
export default function Monitor() {
  const { id: token } = useParams();
  const L = useL();
  const nav = useNavigate();
  const [d, setD] = useState(undefined);
  const [pin, setPin] = useState('');
  const [bad, setBad] = useState(false);

  useEffect(() => {
    let on = true;
    const load = () => A.monitor(token).then((x) => { if (on && (x || d === undefined)) setD(x); });
    load();
    const h = setInterval(load, 2000);
    return () => { on = false; clearInterval(h); };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  if (d === undefined) return <div className="monitor" />;
  if (!d) return <div className="monitor"><div className="ml">{L('Monitor not paired', 'মনিটর পেয়ার করা নেই')}</div></div>;
  const next = [1, 2, 3].map((k) => d.c + k).filter((n) => n <= d.l);

  async function exit() {
    if (!(await A.monitorExit(token, pin))) return setBad(true);
    try { document.exitFullscreen?.().catch(() => {}); } catch { /* not fullscreen */ }
    nav('/app/monitors');
  }
  return (
    <div className="monitor" onDoubleClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}>
      <div className="monitor-head"><span>{L.p(d.hospital.short)}</span><span>{d.n} · {L.p(d.s)} · {L('Room', 'রুম')} {L.n(d.room)}</span></div>
      <div className="ml">{L('Now serving', 'এখন চলছে')}</div>
      <div className="seg mbig">{pad(d.c)}</div>
      <div className="ml">{L('Next serials', 'পরবর্তী সিরিয়াল')}</div>
      <div className="mnx">{next.length ? next.map((n) => <span key={n}>{pad(n)}</span>) : '—'}</div>
      <div className={`pill ${d.late ? 'late' : d.pin ? 'go' : ''}`}>
        {d.late ? L(`Doctor will be ${d.late} minutes late`, `ডাক্তার ${L.n(d.late)} মিনিট দেরিতে আসবেন`) : d.pin ? L('🚨 Emergency patient inside', '🚨 জরুরি রোগী ভেতরে') : L('Chamber running', 'চেম্বার চলছে')}
      </div>
      <div className="monitor-exit">
        <input type="password" placeholder="PIN" value={pin} style={bad ? { outline: '2px solid red' } : null} onChange={(e) => { setPin(e.target.value); setBad(false); }} />
        <button onClick={exit}>✕</button>
      </div>
    </div>
  );
}
