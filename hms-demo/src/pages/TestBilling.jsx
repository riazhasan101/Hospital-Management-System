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
  const refs = (s.referrers || []).filter((r) => r.active);
  const refNames = [...new Set([...refs.map((r) => r.name), ...s.doctors.filter((d) => d.active).map((d) => d.n)])].sort();
  const refKey = f.ref.trim().replace(/\s+/g, ' ').toLowerCase();
  const newRef = refKey && refKey !== 'self' && !refNames.some((n) => n.toLowerCase() === refKey);
  const [fix, setFix] = useState({ id: null, ref: '', reason: '' });

  async function save(print) {
    if (!f.patient.trim()) return A.say('Enter the patient name', 'রোগীর নাম দিন');
    if (!f.codes.length) return A.say('Pick at least one test', 'অন্তত একটি টেস্ট বেছে নিন');
    const picked = refs.find((r) => r.name.toLowerCase() === refKey);
    const id = await A.dxCreate({ patient: f.patient.trim(), age: +f.age || 0, sex: f.sex, mobile: f.mobile, ref: f.ref.trim() || 'Self', referrerId: picked?.id, codes: f.codes, discount, paid });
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
            <input list="referrer-names" value={f.ref} onChange={up('ref')} onFocus={(e) => e.target.select()} aria-label={L('Referred by', 'রেফার করেছেন')}
              placeholder={L('Referred by (Self)', 'রেফার করেছেন (নিজে)')} title={L('Referred by', 'রেফার করেছেন')} />
            <datalist id="referrer-names">
              <option value="Self" />
              {refNames.map((n) => <option key={n} value={n} />)}
            </datalist>
          </div>
          {newRef && <p className="note">{L(`"${f.ref.trim()}" is not in the referrer list yet. Saving adds it; the admin sets the commission.`, `"${f.ref.trim()}" রেফারার তালিকায় নেই। সেভ করলে যোগ হবে; কমিশন অ্যাডমিন ঠিক করবেন।`)}</p>}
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
                    <td className="mono">{x.id}</td><td>{x.patient}{x.ref && x.ref !== 'Self' && <div className="note" style={{ margin: 0 }}>{L('Ref', 'রেফার')}: {x.ref}</div>}</td><td>{x.items.map((i) => i.code).join(', ')}</td>
                    <td className="mono">{due ? L.money(due) : '—'}</td>
                    <td><span className={`badge ${dxStatus(x)}`}>{L.p(DX_ST[dxStatus(x)])}</span></td>
                    <td><div className="form-row">
                      <Link className="btn o" to={`/receipt/${x.id}`}>{L('Receipt', 'রিসিট')}</Link>
                      {!x.cancelled && x.items.some((i) => i.t?.sample) && <Link className="btn o" to={`/labels/${x.id}`}>{L('Labels', 'লেবেল')}</Link>}
                      {s.role === 'admin' && !x.cancelled && !x.delivered && <button className="btn o" onClick={() => setCancel({ id: x.id, reason: '' })}>{L('Cancel', 'বাতিল')}</button>}
                      {s.role === 'admin' && !x.cancelled && <button className="btn o" title={L('Change who referred this invoice', 'এই ইনভয়েসের রেফারার বদলান')} onClick={() => setFix({ id: x.id, ref: x.ref || 'Self', reason: '' })}>{L('Referrer', 'রেফারার')}</button>}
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
        {fix.id && (
          <div className="form-row" style={{ marginTop: 14 }}>
            <b>{L('Referrer of', 'রেফারার')} {fix.id}:</b>
            <input list="referrer-names" value={fix.ref} onChange={(e) => setFix({ ...fix, ref: e.target.value })} aria-label={L('Referred by', 'রেফার করেছেন')} />
            <input style={{ flex: 1, minWidth: 180 }} placeholder={L('Reason (required)', 'কারণ (আবশ্যক)')} value={fix.reason} onChange={(e) => setFix({ ...fix, reason: e.target.value })} />
            <button className="btn g" onClick={async () => { if ((await A.dxReferrer(fix.id, fix.ref, fix.reason)) !== false) setFix({ id: null, ref: '', reason: '' }); }}>{L('Change & recalculate', 'বদলান ও আবার হিসাব')}</button>
            <button className="btn o" onClick={() => setFix({ id: null, ref: '', reason: '' })}>{L('Keep', 'থাক')}</button>
          </div>
        )}
        <p className="note">{L('Only the admin can cancel. The money already taken is recorded as a refund, and the reason goes to the audit log.', 'শুধু অ্যাডমিন বাতিল করতে পারেন। নেওয়া টাকা রিফান্ড হিসেবে লেখা হয়, আর কারণ অডিট লগে যায়।')}</p>
      </Panel>
    </Page>
  );
}
