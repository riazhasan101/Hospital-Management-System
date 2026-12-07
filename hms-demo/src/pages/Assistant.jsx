import { useState } from 'react';
import { A, useStore, useL } from '../store.js';
import { Page, Panel } from './ui.jsx';

export default function Assistant() {
  const s = useStore();
  const L = useL();
  const d = s.doctors.find((x) => x.id === s.user.doctorId) || s.doctors[0];
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  if (!d) return <p className="muted">{L('No doctor is set up yet.', 'এখনো কোনো ডাক্তার যোগ করা হয়নি।')}</p>;
  return (
    <Page title={`${d.n} · ${L('Assistant', 'সহকারী')}`} sub={L(`Now ${d.c} · total ${d.l} · waiting ${d.l - d.c}`, `এখন চলছে ${L.n(d.c)} · মোট ${L.n(d.l)} · অপেক্ষায় ${L.n(d.l - d.c)}`)}>
      <div className="stack">
        <Panel><button className="btn g lg" onClick={() => A.next(d.id)}>▶ {L('Next patient', 'পরের রোগী')}</button></Panel>
        <Panel title={L('New patient entry', 'নতুন রোগী এন্ট্রি')}>
          <div className="form-row">
            <input placeholder={L('Patient name', 'রোগীর নাম')} value={name} onChange={(e) => setName(e.target.value)} />
            <input placeholder={L('Mobile number', 'মোবাইল নম্বর')} value={mobile} onChange={(e) => setMobile(e.target.value)} />
            <button className="btn" onClick={() => { if (!name.trim()) return A.say('Enter the patient name', 'রোগীর নাম দিন'); A.book(d.id, name.trim(), mobile.trim()); setName(''); setMobile(''); }}>{L('Add serial', 'সিরিয়াল এন্ট্রি')}</button>
          </div>
          <p className="note">{L('The assistant can only advance the serial and add patients. Reordering, deleting, announcing delay, bills and monitors belong to admin and management.', 'সহকারী শুধু নিজের ডাক্তারের সিরিয়াল আপডেট ও রোগী এন্ট্রি করতে পারবে। সিরিয়াল বদলানো, আগে-পরে করা, মুছা, দেরি ঘোষণা, বিল ও মনিটর — এসব অ্যাডমিন/ম্যানেজমেন্টের হাতে।')}</p>
        </Panel>
      </div>
    </Page>
  );
}
