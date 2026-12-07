import { useState } from 'react';
import { Link } from 'react-router-dom';
import { A, useStore, useL, dxStatus, clock } from '../store.js';
import { Page, Panel } from './ui.jsx';
import { DX_ST } from './TestBilling.jsx';

export default function Reports() {
  const s = useStore();
  const L = useL();
  const [sel, setSel] = useState(null);
  const [to, setTo] = useState('');
  const [why, setWhy] = useState('');
  const x = s.dx.find((d) => d.id === sel);
  const due = x ? x.due : 0;
  const canPay = ['admin', 'mgr'].includes(s.role);
  const canDeliver = ['admin', 'mgr', 'lab'].includes(s.role);

  return (
    <Page title={L('Reports & delivery', 'রিপোর্ট ও ডেলিভারি')} sub={L('Print on your own pad, then hand over. Dues are checked before delivery.', 'নিজের প্যাডে প্রিন্ট করুন, তারপর ডেলিভারি দিন। ডেলিভারির আগে বাকি যাচাই হয়।')}>
      <div className="stack">
        <Panel>
          <div className="scroll-x">
            <table>
              <thead><tr><th>{L('Invoice', 'ইনভয়েস')}</th><th>{L('Patient', 'রোগী')}</th><th>{L('Tests', 'টেস্ট')}</th><th>{L('Status', 'অবস্থা')}</th><th>{L('Due', 'বাকি')}</th><th /></tr></thead>
              <tbody>
                {s.dx.filter((d) => !d.cancelled).map((d) => {
                  const st = dxStatus(d); const dd = d.due;
                  return (
                    <tr key={d.id}>
                      <td className="mono">{d.id}</td><td>{d.patient}</td><td>{d.items.map((i) => i.code).join(', ')}</td>
                      <td><span className={`badge ${st}`}>{L.p(DX_ST[st])}</span>{d.delivered && <div className="muted" style={{ fontSize: 11.5 }}>{d.delivered.to} · {clock(d.delivered.at, L)}</div>}</td>
                      <td className="mono">{dd ? L.money(dd) : '—'}</td>
                      <td><div className="form-row">
                        <Link className="btn o" to={`/report/${d.id}`}>🖨 {L('Report', 'রিপোর্ট')}{d.prints ? ` (${L.n(d.prints)})` : ''}</Link>
                        {canDeliver && st === 'ready' && <button className="btn g" onClick={() => { setSel(d.id); setTo(d.patient); setWhy(''); }}>{L('Deliver', 'ডেলিভারি')}</button>}
                      </div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        {x && !x.delivered && (
          <Panel title={`${L('Deliver', 'ডেলিভারি')} ${x.id} · ${x.patient}`}>
            <div className="form-row">
              <input placeholder={L('Received by', 'কে নিচ্ছেন')} value={to} onChange={(e) => setTo(e.target.value)} />
              {due > 0 && <>
                <span className="badge bad">{L('Due', 'বাকি')} {L.money(due)}</span>
                {canPay && <button className="btn g" onClick={() => A.pay(x.inv)}>{L('Take payment', 'পেমেন্ট নিন')}</button>}
                <input placeholder={L('…or reason to deliver with due', '…অথবা বাকি রেখে দেওয়ার কারণ')} value={why} onChange={(e) => setWhy(e.target.value)} />
              </>}
              <button className="btn" onClick={async () => { if (await A.dxDeliver(x.id, to.trim(), why.trim())) setSel(null); }}>{L('Confirm delivery', 'ডেলিভারি নিশ্চিত করুন')}</button>
              <button className="btn o" onClick={() => setSel(null)}>{L('Cancel', 'বাতিল')}</button>
            </div>
            {due > 0 && <p className="note">{L('Delivering with a due needs a typed reason and is written to the audit log.', 'বাকি রেখে ডেলিভারি দিতে কারণ লিখতে হয় এবং তা অডিট লগে থাকে।')}</p>}
          </Panel>
        )}
      </div>
    </Page>
  );
}
