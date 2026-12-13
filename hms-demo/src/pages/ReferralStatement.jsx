import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { A, useL } from '../store.js';

/** One referrer's commission statement for a period (A4, English like every printed paper). */
export default function ReferralStatement() {
  const { id } = useParams();
  const [q] = useSearchParams();
  const L = useL();
  const [d, setD] = useState(null);
  const from = q.get('from') || '', to = q.get('to') || '';
  useEffect(() => { A.referralStatement(id, from, to).then((x) => setD(x || false)); }, [id, from, to]);
  const fmt = (n) => Number(n).toLocaleString('en-IN');
  const back = <Link className="btn o" to="/app/referrals">← {L('Back', 'ফিরে যান')}</Link>;
  if (d === null) return <div className="doc-wrap"><div className="doc-tools">{back}</div></div>;
  if (!d) return <div className="doc-wrap"><div className="doc-tools">{back} {L('Statement not available.', 'স্টেটমেন্ট পাওয়া যায়নি।')}</div></div>;
  const r = d.referrer;
  return (
    <div className="doc-wrap">
      <div className="doc-tools no-print">
        {back}
        <button className="btn g" onClick={() => window.print()}>🖨 {L('Print', 'প্রিন্ট')}</button>
      </div>
      <div className="doc">
        <div className="doc-head"><h1>{d.hospital.name[0]}</h1><p>{d.hospital.address[0]}</p><p><b>REFERRAL COMMISSION STATEMENT</b></p></div>
        <div className="doc-meta">
          <div><span>Referrer:</span> <b>{r.name}</b></div><div><span>Period:</span> <b>{d.from}</b> to <b>{d.to}</b></div>
          <div><span>Details:</span> {[r.degrees, r.address].filter(Boolean).join(', ') || '—'}</div><div><span>Mobile:</span> {r.mobile || '—'}</div>
        </div>
        <table>
          <thead><tr><th>Date</th><th>Invoice</th><th>Patient</th><th>Tests</th><th style={{ textAlign: 'right' }}>Net bill</th><th style={{ textAlign: 'right' }}>Commission</th></tr></thead>
          <tbody>
            <tr><td colSpan={5}><b>Balance brought forward</b></td><td style={{ textAlign: 'right' }}><b>{fmt(d.opening)}</b></td></tr>
            {d.invoices.map((x) => (
              <tr key={x.id}>
                <td>{new Date(x.at).toLocaleDateString('en-GB')}</td><td className="mono">{x.id}</td><td>{x.patient}</td>
                <td>{x.tests.map((t) => `${t.code} (${fmt(t.comm)})`).join(', ')}</td>
                <td style={{ textAlign: 'right' }}>{fmt(x.net)}</td><td style={{ textAlign: 'right' }}>{fmt(x.commission)}</td>
              </tr>
            ))}
            {d.payouts.map((p) => (
              <tr key={'p' + p.id}>
                <td>{new Date(p.at).toLocaleDateString('en-GB')}</td><td colSpan={4}>Paid ({p.method}){p.note && ` · ${p.note}`} · {p.by}</td>
                <td style={{ textAlign: 'right' }}>−{fmt(p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ marginLeft: 'auto', maxWidth: 260, marginTop: 10 }}>
          <div className="total-line"><span>Earned in period</span><b>{fmt(d.earned)}</b></div>
          <div className="total-line"><span>Paid in period</span><b>{fmt(d.paid)}</b></div>
          <div className="total-line" style={{ borderTop: '1px solid #000' }}><span>Balance owed (Tk)</span><b>{fmt(d.closing)}</b></div>
        </div>
        <div className="doc-sign"><div>Accounts</div><div>Received by</div></div>
        <div className="doc-foot"><span>Commission is worked out per test on the amount billed after discount; cancelled invoices earn nothing.</span><span>{new Date().toLocaleDateString('en-GB')}</span></div>
      </div>
    </div>
  );
}
