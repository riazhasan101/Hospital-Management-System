import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { A, useStore, useL, TESTS, dxStatus } from '../store.js';

import { Page, Panel } from './ui.jsx';

export const DX_ST = { sample: ['Sample pending', 'স্যাম্পল বাকি'], processing: ['In lab', 'ল্যাবে আছে'], ready: ['Ready', 'রেডি'], delivered: ['Delivered', 'ডেলিভারি হয়েছে'], cancelled: ['Cancelled', 'বাতিল'] };
const blank = { patient: '', age: '', sex: 'm', mobile: '', ref: 'Self', codes: [], discount: '', paid: '' };

/** Diagnostic front desk: pick tests, take money, print the receipt. */
export default function TestBilling() {
  const s = useStore();
  const L = useL();
  const nav = useNavigate();
  const [f, setF] = useState(blank);
  const [cancel, setCancel] = useState({ id: null, reason: '' });
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const gross = f.codes.reduce((a, c) => a + TESTS[c].price, 0);
  const discount = Math.min(+f.discount || 0, gross);
  const net = gross - discount;
  const paid = f.paid === '' ? net : Math.min(+f.paid || 0, net);
  const toggle = (c) => setF({ ...f, codes: f.codes.includes(c) ? f.codes.filter((x) => x !== c) : [...f.codes, c] });

  async function save(print) {
    if (!f.patient.trim()) return A.say('Enter the patient name', 'রোগীর নাম দিন');
    if (!f.codes.length) return A.say('Pick at least one test', 'অন্তত একটি টেস্ট বেছে নিন');
    const id = await A.dxCreate({ patient: f.patient.trim(), age: +f.age || 0, sex: f.sex, mobile: f.mobile, ref: f.ref, codes: f.codes, discount, paid });
    if (!id) return;
    setF(blank);
    if (print) nav(`/receipt/${id}`);
  }

  return (
    <Page title={L('Test billing', 'টেস্ট বিলিং')} sub={L('Register, pick tests, take payment — the lab gets the order at once.', 'রেজিস্ট্রেশন, টেস্ট বাছাই, পেমেন্ট — অর্ডার সাথে সাথে ল্যাবে যায়।')}>
      <div className="grid-2" style={{ marginBottom: 20 }}>
        <Panel title={L('New test invoice', 'নতুন টেস্ট ইনভয়েস')}>
          <div className="form-row">
            <input placeholder={L('Patient name', 'রোগীর নাম')} value={f.patient} onChange={up('patient')} />
            <input className="inp sm" type="number" min="0" placeholder={L('Age', 'বয়স')} value={f.age} onChange={up('age')} />
            <select value={f.sex} onChange={up('sex')}><option value="m">{L('Male', 'পুরুষ')}</option><option value="f">{L('Female', 'নারী')}</option></select>
            <input placeholder={L('Mobile number', 'মোবাইল নম্বর')} value={f.mobile} onChange={up('mobile')} />
            <select value={f.ref} onChange={up('ref')} aria-label={L('Referred by', 'রেফার করেছেন')}>
              <option value="Self">{L('Referred by: Self', 'রেফার: নিজে')}</option>
              {s.doctors.filter((d) => d.active).map((d) => <option key={d.id}>{d.n}</option>)}
            </select>
          </div>
          <h2 style={{ fontSize: 13, fontFamily: 'var(--font-body)', fontWeight: 600, margin: '16px 0 8px' }}>{L('Tests', 'টেস্ট')}</h2>
          <div className="pick">
            {Object.entries(TESTS).filter(([, t]) => t.active).map(([c, t]) => (
              <button key={c} className={`btn o${f.codes.includes(c) ? ' on' : ''}`} onClick={() => toggle(c)} title={t.dept}>{f.codes.includes(c) ? '✓ ' : ''}{t.name} · {L.money(t.price)}</button>
            ))}
          </div>
        </Panel>
        <Panel title={L('Payment', 'পেমেন্ট')}>
          <div className="total-line"><span>{L('Total', 'মোট')}</span><b>{L.money(gross)}</b></div>
          <div className="total-line"><span>{L('Discount', 'ডিসকাউন্ট')}</span><input className="inp sm" type="number" min="0" value={f.discount} onChange={up('discount')} placeholder="0" /></div>
          <div className="total-line"><span>{L('Payable', 'প্রদেয়')}</span><b>{L.money(net)}</b></div>
          <div className="total-line"><span>{L('Received', 'গৃহীত')}</span><input className="inp sm" type="number" min="0" value={f.paid} onChange={up('paid')} placeholder={String(net)} /></div>
          <div className="total-line"><span>{L('Due', 'বাকি')}</span><b style={{ color: net - paid ? 'var(--alert)' : undefined }}>{L.money(net - paid)}</b></div>
          <div className="form-row" style={{ marginTop: 12 }}>
            <button className="btn g" onClick={() => save(true)}>{L('Save & print receipt', 'সেভ ও রিসিট প্রিন্ট')}</button>
            <button className="btn o" onClick={() => save(false)}>{L('Save', 'সেভ')}</button>
          </div>
          <p className="note">{L('Every discount is written to the audit log.', 'প্রতিটি ডিসকাউন্ট অডিট লগে লেখা হয়।')}</p>
        </Panel>
      </div>

      <Panel title={L('Recent test invoices', 'সাম্প্রতিক টেস্ট ইনভয়েস')}>
        <div className="scroll-x">
          <table>
            <thead><tr><th>{L('Invoice', 'ইনভয়েস')}</th><th>{L('Patient', 'রোগী')}</th><th>{L('Tests', 'টেস্ট')}</th><th>{L('Due', 'বাকি')}</th><th>{L('Status', 'অবস্থা')}</th><th /></tr></thead>
            <tbody>
              {s.dx.slice(0, 15).map((x) => {
                const due = x.cancelled ? 0 : x.due;
                return (
                  <tr key={x.id}>
                    <td className="mono">{x.id}</td><td>{x.patient}</td><td>{x.items.map((i) => i.code).join(', ')}</td>
                    <td className="mono">{due ? L.money(due) : '—'}</td>
                    <td><span className={`badge ${dxStatus(x)}`}>{L.p(DX_ST[dxStatus(x)])}</span></td>
                    <td><div className="form-row">
                      <Link className="btn o" to={`/receipt/${x.id}`}>{L('Receipt', 'রিসিট')}</Link>
                      {!x.cancelled && x.items.some((i) => i.t?.sample) && <Link className="btn o" to={`/labels/${x.id}`}>{L('Labels', 'লেবেল')}</Link>}
                      {s.role === 'admin' && !x.cancelled && !x.delivered && <button className="btn o" onClick={() => setCancel({ id: x.id, reason: '' })}>{L('Cancel', 'বাতিল')}</button>}
                    </div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {cancel.id && (
          <div className="form-row" style={{ marginTop: 14 }}>
            <b>{L('Cancel', 'বাতিল')} {cancel.id}:</b>
            <input style={{ flex: 1, minWidth: 180 }} placeholder={L('Reason (required)', 'কারণ (আবশ্যক)')} value={cancel.reason} onChange={(e) => setCancel({ ...cancel, reason: e.target.value })} />
            <button className="btn r" onClick={async () => { if ((await A.dxCancel(cancel.id, cancel.reason)) !== false) setCancel({ id: null, reason: '' }); }}>{L('Cancel invoice & refund', 'ইনভয়েস বাতিল ও টাকা ফেরত')}</button>
            <button className="btn o" onClick={() => setCancel({ id: null, reason: '' })}>{L('Keep', 'থাক')}</button>
          </div>
        )}
        <p className="note">{L('Only the admin can cancel. The money already taken is recorded as a refund, and the reason goes to the audit log.', 'শুধু অ্যাডমিন বাতিল করতে পারেন। নেওয়া টাকা রিফান্ড হিসেবে লেখা হয়, আর কারণ অডিট লগে যায়।')}</p>
      </Panel>
    </Page>
  );
}
