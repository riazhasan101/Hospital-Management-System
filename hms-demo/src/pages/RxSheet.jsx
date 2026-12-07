import { bnNum } from '../store.js';

export const DOSES = ['1+0+1', '1+1+1', '1+0+0', '0+0+1', '0+1+0', '1+1+0', '0+1+1', '1+1+1+1', '½+0+½', 'SOS'];
export const WHEN = { after: ['After meal', 'খাবারের পরে'], before: ['Before meal', 'খাবারের আগে'], with: ['With meal', 'খাবারের সাথে'], empty: ['Empty stomach', 'খালি পেটে'], '': ['—', '—'] };
export const rxDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

/** One medicine's instruction line, in the prescription's language. */
export function doseLine(m, lang = 'bn') {
  if (lang === 'en') {
    return [m.dose, m.when && WHEN[m.when]?.[0], m.cont ? 'Continue' : m.days ? `${m.days} days` : '', m.note].filter(Boolean).join('  —  ');
  }
  const d = m.dose === 'SOS' ? 'প্রয়োজনে' : bnNum(m.dose || '');
  return [d, m.when && WHEN[m.when]?.[1], m.cont ? 'চলবে' : m.days ? `${bnNum(m.days)} দিন` : '', m.note].filter(Boolean).join('  —  ');
}

const VIT = [['bp', 'BP', 'mmHg'], ['pulse', 'Pulse', '/min'], ['temp', 'Temp', '°F'], ['weight', 'Wt', 'kg'], ['height', 'Ht', 'cm'], ['spo2', 'SpO₂', '%'], ['rbs', 'RBS', 'mmol/L']];

/**
 * The prescription paper, Bangladeshi chamber style: the doctor in English on the left and Bangla on the right,
 * the centre's strip, the patient line, history and tests on the left, ℞ on the right, signature at the foot.
 * Used by the print page and the sample.
 */
export function RxSheet({ c, draft = false, pad = false, top = 45, size = 'a4' }) {
  const d = c.doctor || {};
  const h = c.hospital || { name: ['', ''], address: ['', ''] };
  const p = c.patient || {};
  const lang = c.lang || 'bn';
  const v = c.vitals || {};
  const vit = VIT.filter(([k]) => v[k]);
  const spec = Array.isArray(d.spec) ? d.spec : [d.spec, ''];
  const left = [
    ['C/C', c.complaint], ['History', c.history],
    ['O/E', [vit.map(([k, l, u]) => `${l}: ${v[k]} ${u}`).join('\n'), c.exam].filter(Boolean).join('\n')],
    ['Diagnosis', c.diagnosis], ['Investigations', c.invest],
  ];
  const where = lang === 'en' ? h.name?.[0] : h.name?.[1] || h.name?.[0];
  const addr = lang === 'en' ? h.address?.[0] : h.address?.[1] || h.address?.[0];
  return (
    <div className={`doc page rx-page ${size}`}>
      <style>{`@page{size:${size === 'a5' ? 'A5' : 'A4'};margin:0}`}</style>
      {draft && <div className="doc-draft">DRAFT</div>}
      {pad ? <div className="pad-top" style={{ height: `${top}mm` }} /> : (
        <header className="rxh">
          <div className="rxh-en">
            <h1>{d.name}</h1>
            {d.degrees && <p className="deg">{d.degrees}</p>}
            {spec[0] && <p className="spec">{spec[0]}</p>}
            {d.desig && <p>{d.desig}</p>}
            {d.reg && <p className="reg">BMDC Reg. No: {d.reg}</p>}
          </div>
          <div className="rxh-mark" aria-hidden="true">℞</div>
          <div className="rxh-bn">
            <h1>{d.nameBn || d.name}</h1>
            {spec[1] && <p className="spec">{spec[1]}</p>}
            {d.chamber && <p>{d.chamber}</p>}
            {d.phone && <p>মোবাইল: {bnNum(d.phone)}</p>}
          </div>
        </header>
      )}
      {!pad && where && (
        <div className="rxh-ch">
          <b>{where}</b>
          {addr && <span>{addr}</span>}
          {d.room && <span>{lang === 'en' ? `Room ${d.room}` : `রুম ${bnNum(d.room)}`}</span>}
        </div>
      )}
      <div className="rx-pt">
        <div className="w"><span>Name:</span> <b>{p.name}</b></div>
        <div><span>Age:</span> {p.age != null ? `${p.age} Y` : ''}</div>
        <div><span>Sex:</span> {p.sex === 'f' ? 'F' : p.sex === 'm' ? 'M' : ''}</div>
        <div><span>Date:</span> {rxDate(c.finalizedAt || c.at)}</div>
        <div><span>ID:</span> {p.code}</div>
      </div>
      <div className="rx-body">
        <aside className="rx-left">
          {left.map(([hd, t]) => (t || hd === 'C/C' || hd === 'Investigations') && (
            <section key={hd}><h4>{hd}</h4><p>{t}</p></section>
          ))}
        </aside>
        <div className="rx-right">
          <div className="rx-sym">℞</div>
          <ol className="rx-meds">
            {c.rx.filter((m) => m.name).map((m) => (
              <li key={m.name}><b>{m.name}</b><span>{doseLine(m, lang)}</span></li>
            ))}
          </ol>
          <div className="pg-grow" />
          {c.advice && <div className="rx-adv"><h4>{lang === 'en' ? 'Advice' : 'উপদেশ'}</h4><p>{c.advice}</p></div>}
          {c.followupDay && <p className="rx-fu"><b>{lang === 'en' ? 'Next visit' : 'পরবর্তী সাক্ষাৎ'}:</b> {rxDate(c.followupDay)}{lang === 'en' ? '' : ' (প্রেসক্রিপশন সাথে আনবেন)'}</p>}
        </div>
      </div>
      <footer className="rx-foot">
        <div className="rx-qr"><span>Rx-{c.id}{c.version > 1 ? ` · v${c.version}` : ''}{c.finalizedAt && !draft ? <><br />{`Approved ${rxDate(c.finalizedAt)}`}</> : null}</span></div>
        <div className="rx-sign">
          <div className="line" />
          <b>{c.finalizedBy || d.name}</b>
          <span>{draft ? 'DRAFT: not valid until approved by the doctor' : 'Signature'}</span>
        </div>
      </footer>
      {pad && <div className="pad-bottom" style={{ height: '20mm' }} />}
    </div>
  );
}

/** A filled-in example, so staff can see the finished design before any patient is seen. */
export const sampleRx = (hospital, doctor) => ({
  id: 'SAMPLE', status: 'final', version: 1, at: Date.now(), finalizedAt: Date.now(), finalizedBy: doctor?.name || 'Dr. Kamrul Islam', lang: 'bn',
  hospital, doctor: doctor || { name: 'Dr. Kamrul Islam', spec: ['Cardiologist', 'হার্ট স্পেশালিস্ট'], room: '206', degrees: 'MBBS, FCPS (Medicine), MD (Cardiology)', desig: 'Associate Professor & Consultant, Department of Cardiology', reg: 'A-45012', chamber: 'শনি, সোম, বুধ: বিকাল ৪টা – রাত ৮টা', phone: '01711-000001' },
  patient: { name: 'Rokeya Begum', code: 'PAT-000001', age: 46, sex: 'f' },
  complaint: 'বুকে ব্যথা ও শ্বাসকষ্ট ৩ দিন\nসিঁড়ি উঠলে হাঁপিয়ে যান', history: 'H/O hypertension 5 years', exam: 'Chest: clear\nHeart: S1 + S2 normal', diagnosis: 'Hypertension\nUnstable angina (?)',
  vitals: { bp: '150/95', pulse: '88', weight: '62' },
  invest: 'ECG\nEchocardiogram\nLipid profile\nRBS\nS. Creatinine',
  rx: [{ name: 'Tab. Amlodipine 5mg', dose: '1+0+0', when: 'after', days: 0, cont: true, note: '' }, { name: 'Tab. Aspirin 75mg', dose: '0+1+0', when: 'after', days: 30, note: '' },
    { name: 'Tab. Atorvastatin 10mg', dose: '0+0+1', when: 'after', days: 30, note: 'রাতে' }, { name: 'Cap. Omeprazole 20mg', dose: '1+0+1', when: 'before', days: 14, note: '' }],
  advice: 'লবণ কম খাবেন।\nপ্রতিদিন ৩০ মিনিট হাঁটবেন।\nবুকে ব্যথা বাড়লে সাথে সাথে হাসপাতালে যাবেন।', followupDay: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10),
});
