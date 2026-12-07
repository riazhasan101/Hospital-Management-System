import { bnNum } from '../store.js';

export const DOSES = ['1+0+1', '1+1+1', '1+0+0', '0+0+1', '0+1+0', '1+1+0', '0+1+1', '1+1+1+1', '½+0+½', 'SOS'];
export const WHEN = { after: ['After meal', 'আহারের পরে'], before: ['Before meal', 'আহারের আগে'], '': ['—', '—'] };
export const rxDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
import { PageHead, PageFoot } from './Letterhead.jsx';

const bnDays = (n) => `${bnNum(n)} দিন`;

/** The prescription paper (Bangladeshi chamber style, one A4 letterhead page). Used by the print page, the live preview and the sample. */
export function RxSheet({ c, draft, pad = false, top = 45 }) {
  const date = rxDate;
  const d = c.doctor;
  const h = c.hospital;
  const sp = [d.spec?.[0], d.spec?.[1]].filter((x, i, a) => x && a.indexOf(x) === i).join(' · ');
  return (
    <div className="doc page">
      {draft && <div className="doc-draft">DRAFT</div>}
      {pad ? <div className="pad-top" style={{ height: `${top}mm` }} /> : <PageHead hospital={h} />}
      {!pad && <div className="rxp-head">
        <div className="rxp-dr">
          <h2>{d.name}</h2>
          {d.degrees && <p className="deg">{d.degrees}</p>}
          {(d.desig || sp) && <p>{[d.desig, sp].filter(Boolean).join(' — ')}</p>}
          {d.reg && <p className="reg">BMDC Reg. No: {d.reg}</p>}
        </div>
        <div className="rxp-ch">
          {d.chamber && <p><b>চেম্বার / Chamber:</b> {d.chamber}</p>}
          {d.room && <p><b>Room:</b> {d.room}</p>}
          {d.phone && <p><b>Mobile:</b> {d.phone}</p>}
          {!d.chamber && !d.room && !d.phone && <p className="muted">{h.name[0]}</p>}
        </div>
      </div>}
      <div className="pg-main">
        <div className="doc-meta" style={{ gridTemplateColumns: '2fr 1fr 1fr', marginTop: 0 }}>
          <div><span>Name:</span> <b>{c.patient.name}</b></div>
          <div><span>Age/Sex:</span> {c.patient.age ?? '—'} Y / {c.patient.sex === 'f' ? 'F' : 'M'}</div>
          <div><span>Date:</span> {date(c.finalizedAt || c.at)}</div>
          <div style={{ gridColumn: '1 / -1' }}><span>ID:</span> <span className="mono">{c.patient.code}</span></div>
        </div>
        <div className="rxp-body">
          <div className="rxp-left">
            <h4>C/C — সমস্যা</h4>
            <p className={c.complaint ? '' : 'blank'}>{c.complaint}</p>
            <h4>O/E — পরীক্ষা</h4>
            <p className={c.exam ? '' : 'blank'}>{c.exam}</p>
            <h4>Dx — রোগ নির্ণয়</h4>
            <p className={c.diagnosis ? '' : 'blank'}>{c.diagnosis}</p>
            <h4>Investigations — পরীক্ষা</h4>
            <p className={c.invest ? '' : 'blank'}>{c.invest}</p>
          </div>
          <div className="rxp-right">
            <div className="rxp-rx"><span className="rx-symbol">℞</span></div>
            <ol className="rxp-meds">
              {c.rx.map((m) => (
                <li key={m.name}><b>{m.name}</b>
                  <span>{[m.dose && bnNum(m.dose), m.when && WHEN[m.when][1], m.days ? bnDays(m.days) : '', m.note].filter(Boolean).join(' — ')}</span>
                </li>
              ))}
            </ol>
            <div className="pg-grow" />
            {c.advice && <div className="rxp-adv"><h4>উপদেশ / Advice</h4><p>{c.advice}</p></div>}
            {c.followupDay && <p style={{ marginTop: 8, fontSize: 12.5 }}><b>পরবর্তী সাক্ষাৎ / Follow-up:</b> {date(c.followupDay)}</p>}
          </div>
        </div>
        <div className="pg-sign" style={{ marginTop: 18, paddingTop: 10, justifyContent: 'flex-end' }}>
          <div style={{ textAlign: 'center' }}><b>{c.finalizedBy || d.name}</b><br />{d.desig || sp}</div>
        </div>
        <p className="pg-note">{draft ? 'DRAFT — not valid until approved by the doctor.' : `Approved ${date(c.finalizedAt)}${c.version > 1 ? ` · version ${c.version}` : ''}`} · Rx-{c.id}</p>
      </div>
      {pad ? <div className="pad-bottom" style={{ height: '22mm' }} /> : <PageFoot hospital={h} />}
    </div>
  );
}

/** A filled-in example, so staff can see the finished design before any patient is seen. */
export const sampleRx = (hospital) => ({
  id: 'SAMPLE', status: 'final', version: 1, at: Date.now(), finalizedAt: Date.now(), finalizedBy: 'Dr. Kamrul Islam',
  hospital, doctor: { name: 'Dr. Kamrul Islam', spec: ['Cardiologist', 'হার্ট স্পেশালিস্ট'], room: '206', degrees: 'MBBS, FCPS (Medicine), MD (Cardiology)', desig: 'Associate Professor & Consultant, Department of Cardiology', reg: 'A-45012', chamber: 'শনি, সোম, বুধ: বিকাল ৪টা – রাত ৮টা', phone: '01711-000001' },
  patient: { name: 'Rokeya Begum', code: 'PAT-000001', age: 46, sex: 'f' },
  complaint: 'বুকে ব্যথা ও শ্বাসকষ্ট ৩ দিন ধরে\nসিঁড়ি উঠলে হাঁপিয়ে যান', exam: 'BP 140/90 mmHg\nPulse 82/min\nWeight 62 kg', diagnosis: 'Hypertension\nUnstable angina (?)',
  invest: 'ECG\nEchocardiogram (Colour Doppler)\nLipid Profile\nRandom Blood Sugar\nSerum Creatinine',
  rx: [{ name: 'Tab. Amlodipine 5mg', dose: '1+0+0', when: 'after', days: 30, note: '' }, { name: 'Tab. Aspirin 75mg', dose: '0+0+1', when: 'after', days: 30, note: '' },
    { name: 'Tab. Atorvastatin 20mg', dose: '0+0+1', when: 'after', days: 30, note: 'রাতে খাবেন' }, { name: 'Cap. Omeprazole 20mg', dose: '1+0+1', when: 'before', days: 14, note: '' }],
  advice: 'লবণ কম খান। নিয়মিত হাঁটুন।\nবুকে ব্যথা বাড়লে সাথে সাথে হাসপাতালে আসুন।', followupDay: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10),
});
