import { useState } from 'react';
import { A, useStore, useL } from '../store.js';
import { Page, Panel } from './ui.jsx';

const WHY = { emergency: ['Medical emergency', 'জরুরি চিকিৎসা'], known: ["Doctor's acquaintance", 'ডাক্তারের পরিচিত'] };
const ST = { wait: ['Waiting for admin approval', 'অ্যাডমিনের অনুমোদনের অপেক্ষায়'], ok: ['Approved', 'অনুমোদিত'], done: ['Went in', 'ভেতরে গেছেন'], no: ['Rejected', 'বাতিল'] };

/** Reception: registration + serial, priority lane requests, per-doctor live queue. */
export default function Reception() {
  const s = useStore();
  const L = useL();
  const doctors = s.doctors.filter((d) => d.active);
  const first = doctors[0]?.id;
  const [reg, setReg] = useState({ name: '', mobile: '', doc: null });
  const [pr, setPr] = useState({ name: '', doc: null, why: 'emergency' });

  return (
    <Page title={L('Reception & Queue', 'রিসেপশন ও সিরিয়াল')} sub={L('Walk-in, phone and app bookings all land in one serial per doctor.', 'ওয়াক-ইন, ফোন ও অ্যাপ — সব বুকিং ডাক্তারভিত্তিক একই সিরিয়ালে।')}>
      <div className="stack">
        <Panel title={L('New patient registration & serial', 'নতুন রোগী রেজিস্ট্রেশন ও সিরিয়াল')}>
          <div className="form-row">
            <input placeholder={L('Patient name', 'রোগীর নাম')} value={reg.name} onChange={(e) => setReg({ ...reg, name: e.target.value })} />
            <input placeholder={L('Mobile number', 'মোবাইল নম্বর')} value={reg.mobile} onChange={(e) => setReg({ ...reg, mobile: e.target.value })} />
            <select value={reg.doc ?? first} onChange={(e) => setReg({ ...reg, doc: +e.target.value })}>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.n} ({L.money(d.fee)})</option>)}
            </select>
            <button className="btn g" onClick={async () => { if (!reg.name.trim()) return A.say('Enter the patient name', 'রোগীর নাম দিন'); if (await A.book(reg.doc ?? first, reg.name.trim(), reg.mobile.trim())) setReg({ ...reg, name: '', mobile: '' }); }}>{L('Give serial + take fee', 'সিরিয়াল + ফি নিন')}</button>
          </div>
        </Panel>

        <Panel title={L('🚨 Priority / emergency serial', '🚨 অগ্রাধিকার / জরুরি সিরিয়াল')}>
          <div className="form-row">
            <input placeholder={L('Patient name', 'রোগীর নাম')} value={pr.name} onChange={(e) => setPr({ ...pr, name: e.target.value })} />
            <select value={pr.doc ?? first} onChange={(e) => setPr({ ...pr, doc: +e.target.value })}>{doctors.map((d) => <option key={d.id} value={d.id}>{d.n}</option>)}</select>
            <select value={pr.why} onChange={(e) => setPr({ ...pr, why: e.target.value })}>{Object.entries(WHY).map(([k, w]) => <option key={k} value={k}>{L.p(w)}</option>)}</select>
            <button className="btn w" onClick={() => { if (!pr.name.trim()) return A.say('Enter the patient name', 'রোগীর নাম দিন'); A.requestPriority(pr.doc ?? first, pr.name.trim(), pr.why); setPr({ ...pr, name: '' }); }}>{L('Send request', 'অনুরোধ পাঠান')}</button>
          </div>
          {s.prio.slice(0, 4).map((x) => (
            <div key={x.id} style={{ fontSize: 13, marginTop: 8 }}>{x.name} · {L.p(x.why)} · <span className={`badge ${x.st}`}>{L.p(ST[x.st])}</span></div>
          ))}
          <p className="note">{L('The manager cannot reorder serials. Original serial numbers never change — priority uses a separate lane, needs the admin PIN, and every step is written to the audit log.', 'ম্যানেজার নিজে সিরিয়াল ওলটপালট করতে পারে না। আসল সিরিয়াল নম্বর কখনো বদলায় না — অগ্রাধিকার আলাদা লেনে যায়, অ্যাডমিনের PIN লাগে, আর সবকিছু অডিট লগে থাকে।')}</p>
        </Panel>

        <Panel title={L('Live queue by doctor', 'ডাক্তারভিত্তিক লাইভ কিউ')}>
          <div className="scroll-x">
            <table>
              <thead><tr><th>{L('Doctor', 'ডাক্তার')}</th><th>{L('Now', 'চলছে')}</th><th>{L('Total', 'মোট')}</th><th>{L('Waiting', 'অপেক্ষা')}</th><th /></tr></thead>
              <tbody>
                {doctors.map((d) => (
                  <tr key={d.id}>
                    <td>{d.n}</td><td className="mono">{L.n(d.c)}</td><td className="mono">{L.n(d.l)}</td><td className="mono">{L.n(d.l - d.c)}</td>
                    <td><div className="form-row">
                      <button className="btn g" onClick={() => A.next(d.id)}>{L('Next patient', 'পরের রোগী')}</button>
                      {d.late ? <button className="btn o" onClick={() => A.late(d.id, 0)}>{L('Arrived', 'এসেছেন')}</button> : <button className="btn w" onClick={() => A.late(d.id, 30)}>{L('30 min late', '৩০ মিনিট দেরি')}</button>}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="note">{L('"Late" sends an app notification and SMS to every waiting patient of that doctor.', '“দেরি” চাপলে ওই ডাক্তারের সব রোগীর ফোনে অ্যাপ নোটিফিকেশন ও SMS যায়।')}</p>
        </Panel>
      </div>
    </Page>
  );
}
