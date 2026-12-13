import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { A, useStore, useL, HOSPITAL } from '../store.js';
import Icon from '../icons.jsx';
import ReportSheet from './ReportSheet.jsx';
import { kb } from './ResultFiles.jsx';
import { ReportTrends } from './ResultTrend.jsx';

function Top({ hospital }) {
  const s = useStore();
  const L = useL();
  return (
    <div className="portal-top no-print">
      <b>{L.p((hospital || HOSPITAL).short)}</b>
      <div className="form-row">
        <button className="icon-btn" onClick={() => A.set({ theme: s.theme === 'dark' ? 'light' : 'dark' })} aria-label={s.theme === 'dark' ? L('Light mode', 'লাইট মোড') : L('Dark mode', 'ডার্ক মোড')}><Icon name={s.theme === 'dark' ? 'sun' : 'moon'} /></button>
        <button className="btn o" onClick={() => A.set({ lang: L.lang === 'bn' ? 'en' : 'bn' })}>{L('বাংলা', 'English')}</button>
      </div>
    </div>
  );
}

/** Public page: a patient finds their report with the invoice number and the mobile number given at the counter. */
export function PortalFind() {
  const L = useL();
  const nav = useNavigate();
  const [f, setF] = useState({ id: '', mobile: '' });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  async function go(e) {
    e.preventDefault(); setBusy(true); setErr(null);
    const r = await A.publicFind(f.id, f.mobile);
    setBusy(false);
    if (r.token) nav('/r/' + r.token); else setErr(r.error);
  }
  return (
    <div className="portal">
      <Top />
      <form className="portal-card" onSubmit={go}>
        <h1>{L('Download your report', 'আপনার রিপোর্ট ডাউনলোড করুন')}</h1>
        <p className="muted">{L('Both are printed on your money receipt.', 'দুটোই আপনার মানি রিসিটে লেখা আছে।')}</p>
        <label className="field">{L('Invoice number', 'ইনভয়েস নম্বর')}<input value={f.id} onChange={(e) => setF({ ...f, id: e.target.value })} placeholder="D-0012" autoComplete="off" required /></label>
        <label className="field">{L('Mobile number you gave at the counter', 'কাউন্টারে দেওয়া মোবাইল নম্বর')}<input value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} inputMode="tel" placeholder="01XXXXXXXXX" autoComplete="tel" required /></label>
        {err && <div className="allergy" role="alert">{L.p(err)}</div>}
        <button className="btn lg" style={{ width: '100%', marginTop: 18 }} disabled={busy}>{busy ? L('Looking…', 'খোঁজা হচ্ছে…') : L('Find my report', 'আমার রিপোর্ট খুঁজুন')}</button>
        <p className="note">{L('A report appears here once the doctor has verified it and the bill is fully paid.', 'ডাক্তার ভেরিফাই করার পর এবং বিল পুরো পরিশোধ হলে রিপোর্ট এখানে পাওয়া যায়।')}</p>
      </form>
    </div>
  );
}

const WAIT = {
  pending: [['Your report is still being prepared', 'আপনার রিপোর্ট এখনো তৈরি হচ্ছে'], ['Please check again later. We send an SMS when it is ready.', 'একটু পরে আবার দেখুন। রেডি হলে SMS পাঠানো হয়।']],
  due: [['Your report is ready', 'আপনার রিপোর্ট রেডি'], ['There is an unpaid amount on this invoice. Please pay it at the counter, then the download opens here.', 'এই ইনভয়েসে কিছু টাকা বাকি আছে। কাউন্টারে পরিশোধ করলে এখান থেকে ডাউনলোড করা যাবে।']],
  cancelled: [['This invoice was cancelled', 'এই ইনভয়েসটি বাতিল করা হয়েছে'], ['Please contact the counter.', 'কাউন্টারে যোগাযোগ করুন।']],
};

/** Public page behind the private link: shows the verified report and offers the PDF. */
export function PortalReport() {
  const { token } = useParams();
  const L = useL();
  const [d, setD] = useState(undefined);
  useEffect(() => { let on = true; A.publicReport(token).then((x) => on && setD(x)); return () => { on = false; }; }, [token]);
  if (d === undefined) return <div className="portal"><Top /></div>;
  if (d.error) return <div className="portal"><Top /><div className="portal-msg"><h1>{L.p(d.error)}</h1><p className="muted"><Link to="/reports" style={{ color: 'var(--brand)', fontWeight: 600 }}>{L('Find a report with invoice and mobile number', 'ইনভয়েস ও মোবাইল নম্বর দিয়ে রিপোর্ট খুঁজুন')}</Link></p></div></div>;
  if (d.state !== 'ready') {
    return <div className="portal"><Top hospital={d.hospital} /><div className="portal-msg"><h1>{L.p(WAIT[d.state][0])}</h1><p className="muted">{d.patient}, {d.id}</p><p style={{ marginTop: 12 }}>{L.p(WAIT[d.state][1])}</p></div></div>;
  }
  const files = d.report.items.flatMap((i) => (i.files || []).map((f) => ({ i, f })));
  return (
    <div className="portal">
      <Top hospital={d.hospital} />
      <div className="doc-tools no-print">
        <a className="btn lg" href={`/api/public/report/${token}/pdf`}><span style={{ width: 20, height: 20, display: 'inline-grid' }}><Icon name="download" /></span>{L('Download PDF', 'PDF ডাউনলোড')}</a>
        {files.length > 0 && <a className="btn o lg" href={`/api/public/report/${token}/zip`}>{L('Download everything (ZIP)', 'সবকিছু ডাউনলোড (ZIP)')}</a>}
        <button className="btn o lg" onClick={() => window.print()}>{L('Print', 'প্রিন্ট')}</button>
      </div>
      {files.length > 0 && (
        <div className="portal-files no-print">
          <h2>{L('Files with this report', 'এই রিপোর্টের সাথে ফাইল')}</h2>
          <ul className="file-list">
            {files.map(({ i, f }) => (
              <li key={f.id}>
                <span><b>{i.t.name}</b> · {f.label} <small className="muted">· {f.mime === 'application/pdf' ? 'PDF' : L('picture', 'ছবি')} · {kb(f.size)}</small></span>
                <a className="btn o" href={`/api/public/report/${token}/file/${f.id}?download=1`}>{L('Download', 'ডাউনলোড')}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ReportSheet r={d.report} qr={d.qr} fileUrl={(f) => `/api/public/report/${token}/file/${f.id}`} />
      <ReportTrends trend={d.trend} />
    </div>
  );
}
