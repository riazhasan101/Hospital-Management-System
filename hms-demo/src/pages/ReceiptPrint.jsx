import { Link, useParams } from 'react-router-dom';
import { A, useStore, useL, testOf, HOSPITAL, dxTotal } from '../store.js';

/** Money receipt for a test invoice: A5 sheet or 80 mm thermal roll. */
export default function ReceiptPrint() {
  const { id } = useParams();
  const s = useStore();
  const L = useL();
  const x = s.dx.find((d) => d.id === id);
  if (!x) return <div className="doc-wrap"><div className="doc-tools"><Link className="btn o" to="/app/tests">← {L('Back', 'ফিরে যান')}</Link> {L('Invoice not found.', 'ইনভয়েস পাওয়া যায়নি।')}</div></div>;
  const gross = dxTotal(x);
  const fmt = (n) => n.toLocaleString('en-IN');
  return (
    <div className="doc-wrap">
      <div className="doc-tools no-print" style={{ maxWidth: '148mm' }}>
        <Link className="btn o" to="/app/tests">← {L('Back', 'ফিরে যান')}</Link>
        <button className="btn g" onClick={() => window.print()}>🖨 {L('Print', 'প্রিন্ট')}</button>
        <label><input type="checkbox" checked={!!s.thermal} onChange={(e) => A.set({ thermal: e.target.checked })} /> {L('80 mm thermal printer', '৮০ মিমি থার্মাল প্রিন্টার')}</label>
        {x.items.some((i) => testOf(i).sample) && !x.cancelled && <Link className="btn o" to={`/labels/${x.id}`}>{L('Barcode labels', 'বারকোড লেবেল')}</Link>}
      </div>
      <div className={`doc ${s.thermal ? 'thermal' : 'a5'}`}>
        {x.cancelled && <div className="doc-draft">CANCELLED</div>}
        <div className="doc-head"><h1>{HOSPITAL.name[0]}</h1><p>{HOSPITAL.address[0]}</p><p><b>MONEY RECEIPT</b></p></div>
        <div className="doc-meta">
          <div><span>Patient:</span> <b>{x.patient}</b></div><div><span>Invoice:</span> <b>{x.id}</b> / {x.inv}</div>
          <div><span>Age / Sex:</span> {x.age || '—'} Y / {x.sex === 'f' ? 'Female' : 'Male'}</div><div><span>Date:</span> {new Date(x.at).toLocaleString('en-GB')}</div>
          <div><span>Mobile:</span> {x.mobile || '—'}</div><div><span>Ref. by:</span> {x.ref}</div>
        </div>
        <table>
          <thead><tr><th>#</th><th>Test</th>{!s.thermal && <th>Barcode</th>}<th style={{ textAlign: 'right' }}>Amount (৳)</th></tr></thead>
          <tbody>
            {x.items.map((i, n) => <tr key={i.bc}><td>{n + 1}</td><td>{testOf(i).name}</td>{!s.thermal && <td><span className="mono">{i.bc}</span></td>}<td style={{ textAlign: 'right' }}>{fmt(testOf(i).price)}</td></tr>)}
          </tbody>
        </table>
        <div style={{ marginLeft: 'auto', maxWidth: 220, marginTop: 10 }}>
          <div className="total-line"><span>Total</span><b>{fmt(gross)}</b></div>
          <div className="total-line"><span>Discount</span><b>{fmt(x.discount)}</b></div>
          <div className="total-line"><span>Paid</span><b>{fmt(x.paid)}</b></div>
          <div className="total-line" style={{ borderTop: '1px solid #000' }}><span>Due</span><b>{x.cancelled ? '—' : fmt(x.due)}</b></div>
        </div>
        {x.cancelled && <p style={{ marginTop: 10 }}><b>Cancelled:</b> {x.cancelled.reason}</p>}
        <div className="doc-sign" style={{ marginTop: 40 }}><div>Received by (counter)</div><div>Patient / attendant</div></div>
        <div className="doc-foot"><span>Bring this receipt to collect the report.</span><span>{x.id}</span></div>
      </div>
    </div>
  );
}
