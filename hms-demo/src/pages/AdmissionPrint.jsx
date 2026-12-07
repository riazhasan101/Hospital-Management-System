import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { A, useL } from '../store.js';

/** Printable discharge summary and inpatient bill (interim while admitted, final after discharge). */
export default function AdmissionPrint() {
  const { id } = useParams();
  const L = useL();
  const [a, setA] = useState(undefined);
  useEffect(() => { let on = true; A.admission(id).then((x) => on && setA(x)); return () => { on = false; }; }, [id]);
  if (a === undefined) return <div className="doc-wrap" />;
  if (!a) return <div className="doc-wrap"><div className="doc-tools"><Link className="btn o" to="/app/beds">← {L('Back', 'ফিরে যান')}</Link> {L('Not available.', 'পাওয়া যায়নি।')}</div></div>;
  const out = a.status === 'out';
  const fmt = (n) => n.toLocaleString('en-IN');
  const sm = a.summary || {};
  const paid = a.payments ? a.payments.reduce((x, p) => x + p.amount, 0) : 0;
  return (
    <div className="doc-wrap">
      <div className="doc-tools no-print">
        <Link className="btn o" to="/app/beds">← {L('Back', 'ফিরে যান')}</Link>
        <button className="btn g" onClick={() => window.print()}>🖨 {L('Print', 'প্রিন্ট')}</button>
        {!out && <span className="badge warn">{L('Still admitted — this is an interim copy', 'এখনো ভর্তি — এটি অন্তর্বর্তী কপি')}</span>}
      </div>
      <div className="doc">
        {!out && <div className="doc-draft">INTERIM</div>}
        <div className="doc-head"><h1>{a.hospital.name[0]}</h1><p>{a.hospital.address[0]}</p><p><b>{out ? 'DISCHARGE SUMMARY' : 'INPATIENT RECORD'}</b></p></div>
        <div className="doc-meta">
          <div><span>Patient:</span> <b>{a.patient}</b> {a.code && <span className="mono">({a.code})</span>}</div><div><span>Admission no.:</span> <b>A-{a.id}</b></div>
          <div><span>Age / Sex:</span> {a.age ?? '—'} Y / {a.sex === 'f' ? 'Female' : a.sex === 'm' ? 'Male' : '—'}</div><div><span>Bed:</span> {a.bed}{a.ward ? ` · ${a.ward}` : ''}</div>
          <div><span>Admitted:</span> {a.dayIn}</div><div><span>Discharged:</span> {a.dayOut || '—'} ({a.days} day{a.days > 1 ? 's' : ''})</div>
          <div><span>Under:</span> {a.doctor || '—'}</div><div>{a.allergies && <><span>Allergy:</span> <b>{a.allergies}</b></>}</div>
        </div>
        {[['Diagnosis', sm.diagnosis], ['Treatment given', sm.treatment], ['Condition at discharge', sm.condition], ['Advice and medicines on discharge', sm.advice]].map(([h, v]) => (
          <div key={h} className="doc-text"><h4>{h}</h4><p style={{ whiteSpace: 'pre-wrap', minHeight: 18 }}>{v || '—'}</p></div>
        ))}
        {sm.by && <p style={{ fontSize: 11.5, marginTop: 6 }}>Summary written by {sm.by}</p>}

        {a.charges && (
          <>
            <h3 style={{ marginTop: 22 }}>{out ? 'Final bill' : 'Interim bill'}</h3>
            <table>
              <thead><tr><th>Date</th><th>Particulars</th><th style={{ textAlign: 'right' }}>Amount (৳)</th></tr></thead>
              <tbody>{a.charges.map((c, i) => <tr key={i}><td>{c.day}</td><td>{c.label}</td><td style={{ textAlign: 'right' }}>{fmt(c.amount)}</td></tr>)}</tbody>
            </table>
            <div style={{ marginLeft: 'auto', maxWidth: 260, marginTop: 10 }}>
              <div className="total-line"><span>Total</span><b>{fmt(a.total)}</b></div>
              {a.payments.map((p, i) => <div className="total-line" key={i}><span>{p.kind === 'refund' ? 'Refund' : 'Received'} {p.day}</span><b>{fmt(p.amount)}</b></div>)}
              <div className="total-line" style={{ borderTop: '1px solid #000' }}><span>{a.total - paid > 0 ? 'Due' : a.total - paid < 0 ? 'Advance' : 'Balance'}</span><b>{fmt(Math.abs(a.total - paid))}</b></div>
            </div>
          </>
        )}
        <div className="doc-sign"><div>Accounts</div><div>{a.doctor || 'Doctor'}</div></div>
      </div>
    </div>
  );
}
