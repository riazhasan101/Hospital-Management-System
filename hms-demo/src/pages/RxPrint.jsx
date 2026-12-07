import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { A, useStore, useL } from '../store.js';
import { RxSheet, sampleRx } from './RxSheet.jsx';

/** Printable prescription. A draft prints with a watermark (RX-07); instructions print in Bangla (LG-03). */
export default function RxPrint() {
  const { id } = useParams();
  const s = useStore();
  const L = useL();
  const [c, setC] = useState(undefined);
  const [pad, setPad] = useState(false);
  const [top, setTop] = useState(45);
  useEffect(() => { if (id === 'sample') { setC(sampleRx(s.hospital || { name: ['Nirog', 'নিরোগ'], address: ['', ''] })); return undefined; } let on = true; A.consult(id).then((x) => on && setC(x)); return () => { on = false; }; }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const back = s.role === 'ph' ? '/app/pharmacy' : s.role === 'pat' ? '/app/patient' : '/app/doctor';
  if (c === undefined) return <div className="doc-wrap" />;
  if (!c) return <div className="doc-wrap"><div className="doc-tools"><Link className="btn o" to={back}>← {L('Back', 'ফিরে যান')}</Link> {L('Prescription not available.', 'প্রেসক্রিপশন পাওয়া যায়নি।')}</div></div>;
  const draft = c.status !== 'final';
  const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  return (
    <div className="doc-wrap">
      <div className="doc-tools no-print">
        <Link className="btn o" to={back}>← {L('Back', 'ফিরে যান')}</Link>
        <button className="btn g" onClick={() => window.print()}>🖨 {L('Print', 'প্রিন্ট')}</button>
        <label><input type="checkbox" checked={pad} onChange={(e) => setPad(e.target.checked)} /> {L('Pre-printed pad', 'ছাপানো প্যাড')}</label>
        {pad && <label>{L('Top space (mm)', 'উপরের ফাঁকা (মিমি)')} <input className="inp sm" type="number" step="0.5" min="0" value={top} onChange={(e) => setTop(+e.target.value)} /></label>}
        {draft && <span className="badge bad">{L('Not approved yet — prints as DRAFT', 'এখনো অনুমোদিত নয় — DRAFT হিসেবে প্রিন্ট হবে')}</span>}
      </div>
      <RxSheet c={c} draft={draft} pad={pad} top={top} />
      {c.history?.length > 0 && (
        <div className="doc-tools no-print" style={{ marginTop: 14, display: 'block' }}>
          <b>{L('Earlier versions', 'আগের ভার্সন')}</b>
          {c.history.map((h) => <div key={h.version} className="muted">v{h.version} · {date(h.at)} · {h.by} · {h.reason}</div>)}
        </div>
      )}
    </div>
  );
}
