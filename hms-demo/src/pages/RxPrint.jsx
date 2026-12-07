import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { A, useStore, useL, HOSPITAL } from '../store.js';
import { RxSheet, sampleRx } from './RxSheet.jsx';

const KEY = 'nirog-print';
const load = () => { try { return { size: 'a4', pad: false, top: 45, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { size: 'a4', pad: false, top: 45 }; } };

/** Printable prescription. A draft prints with a watermark. Paper size and pre-printed pad are remembered on this computer. */
export default function RxPrint() {
  const { id } = useParams();
  const s = useStore();
  const L = useL();
  const [c, setC] = useState(undefined);
  const [o, setO] = useState(load);
  const set = (x) => { const n = { ...o, ...x }; setO(n); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* blocked */ } };
  const [params] = useSearchParams();
  const auto = params.get('print') === '1';   // opened inside the doctor screen's hidden frame: print at once, stay on that screen
  useEffect(() => {
    if (id === 'sample') {
      const d = s.doctors.find((x) => x.id === s.user?.doctorId);
      setC(sampleRx(HOSPITAL,
        d ? { name: d.n, spec: d.s || ['', ''], room: d.room, degrees: d.degrees, desig: d.desig, reg: d.reg, chamber: d.chamber, phone: d.phone } : undefined));
      return undefined;
    }
    let on = true; A.consult(id).then((x) => on && setC(x)); return () => { on = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!auto || !c) return undefined;
    let gone = false;
    document.fonts.ready.then(() => setTimeout(() => { if (!gone) window.print(); }, 150));
    return () => { gone = true; };
  }, [auto, c]);
  const back = s.role === 'ph' ? '/app/pharmacy' : s.role === 'pat' ? '/app/patient' : '/app/doctor';
  if (c === undefined) return <div className="doc-wrap" />;
  if (!c) return <div className="doc-wrap"><div className="doc-tools"><Link className="btn o" to={back}>← {L('Back', 'ফিরে যান')}</Link> {L('Prescription not available.', 'প্রেসক্রিপশন পাওয়া যায়নি।')}</div></div>;
  const draft = c.status !== 'final';
  const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  return (
    <div className={`doc-wrap print-${o.size}`}>
      <div className="doc-tools no-print">
        <Link className="btn o" to={back}>← {L('Back', 'ফিরে যান')}</Link>
        <button className="btn g" onClick={() => window.print()}>🖨 {L('Print', 'প্রিন্ট')}</button>
        <div className="segbtn" role="group" aria-label={L('Paper', 'কাগজ')}>
          <button className={o.size === 'a4' ? 'on' : ''} onClick={() => set({ size: 'a4' })}>A4</button>
          <button className={o.size === 'a5' ? 'on' : ''} onClick={() => set({ size: 'a5' })}>A5</button>
        </div>
        <label><input type="checkbox" checked={o.pad} onChange={(e) => set({ pad: e.target.checked })} /> {L('Pre-printed pad (leave the top blank)', 'ছাপানো প্যাড (উপরে ফাঁকা)')}</label>
        {o.pad && <label>{L('Top space (mm)', 'উপরের ফাঁকা (মিমি)')} <input className="inp sm" type="number" step="1" min="0" value={o.top} onChange={(e) => set({ top: +e.target.value })} /></label>}
        {draft && <span className="badge bad">{L('Not approved yet: prints as DRAFT', 'এখনো অনুমোদিত নয়: DRAFT হিসেবে প্রিন্ট হবে')}</span>}
      </div>
      <RxSheet c={c} draft={draft} pad={o.pad} top={o.top} size={o.size} />
      {c.versions?.length > 0 && (
        <div className="doc-tools no-print" style={{ marginTop: 14, display: 'block' }}>
          <b>{L('Earlier versions', 'আগের ভার্সন')}</b>
          {c.versions.map((h) => <div key={h.version} className="muted">v{h.version} · {date(h.at)} · {h.by} · {h.reason}</div>)}
        </div>
      )}
    </div>
  );
}
