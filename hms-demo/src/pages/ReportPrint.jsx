import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { A, useStore, useL, testOf, HOSPITAL } from '../store.js';
import ReportSheet from './ReportSheet.jsx';

/** Staff view of a lab report: print on plain paper or the centre's pad, or download the PDF once it is final. */
export default function ReportPrint() {
  const { id } = useParams();
  const s = useStore();
  const L = useL();
  const [pad, setPad] = useState(false);
  const [top, setTop] = useState(45);
  const [qr, setQr] = useState(null);
  useEffect(() => { let on = true; A.reportQr(id).then((d) => on && setQr(d?.qr || null)); return () => { on = false; }; }, [id]);
  const back = s.role === 'doc' ? '/app/patients' : '/app/reports';
  const x = s.dx.find((d) => d.id === id);
  if (!x) return <div className="doc-wrap"><div className="doc-tools"><Link className="btn o" to={back}>← {L('Back', 'ফিরে যান')}</Link> {L('Report not found.', 'রিপোর্ট পাওয়া যায়নি।')}</div></div>;
  const items = x.items.filter((i) => i.st !== 'rejected' && i.entered).map((i) => ({ bc: i.bc, val: i.val, t: testOf(i), by: i.by, files: (i.files || []).filter((f) => !f.withdrawn) }));
  const draft = !items.length || x.items.some((i) => i.st !== 'rejected' && !i.verified);
  const r = { id: x.id, patient: x.patient, age: x.age, sex: x.sex, ref: x.ref, at: x.at, reportedAt: draft ? null : Date.now(), code: x.code, verifiedBy: items.find((i) => i.by)?.by || '', hospital: HOSPITAL, items };
  return (
    <div className="doc-wrap">
      <div className="doc-tools no-print">
        <Link className="btn o" to={back}>← {L('Back', 'ফিরে যান')}</Link>
        <button className="btn g" onClick={() => { A.dxPrinted(x.id); setTimeout(() => window.print(), 50); }}>🖨 {L('Print', 'প্রিন্ট')}</button>
        {!draft && !x.cancelled && <a className="btn" href={`/api/report/${x.id}/pdf?download=1`}>{L('Download PDF', 'PDF ডাউনলোড')}</a>}
        {!draft && !x.cancelled && items.some((i) => i.files.length) && <a className="btn o" href={`/api/report/${x.id}/zip`}>{L('Report with files (ZIP)', 'ফাইলসহ রিপোর্ট (ZIP)')}</a>}
        <label><input type="checkbox" checked={pad} onChange={(e) => setPad(e.target.checked)} /> {L('Pre-printed pad', 'ছাপানো প্যাড')}</label>
        {pad && <label>{L('Top space (mm)', 'উপরের ফাঁকা (মিমি)')} <input className="inp sm" type="number" step="0.5" min="0" value={top} onChange={(e) => setTop(+e.target.value)} /></label>}
        {draft && <span className="badge bad">{L('Not fully verified, prints as DRAFT', 'সব ভেরিফাই হয়নি, DRAFT হিসেবে প্রিন্ট হবে')}</span>}
        {x.due > 0 && <span className="badge warn">{L('Due', 'বাকি')} {L.money(x.due)}</span>}
      </div>
      <ReportSheet r={r} qr={qr} draft={draft} cancelled={!!x.cancelled} pad={pad} top={top} fileUrl={(f) => `/api/result-file/${f.id}`} />
    </div>
  );
}
