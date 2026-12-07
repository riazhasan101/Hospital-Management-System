import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { A, useStore, useL } from '../store.js';
import { Page, Panel } from './ui.jsx';

const KIND = { bed: ['Bed', 'বেড'], service: ['Service', 'সার্ভিস'], medicine: ['Medicine', 'ওষুধ'], doctor: ['Doctor visit', 'ডাক্তার ভিজিট'], ot: ['OT', 'ওটি'], other: ['Other', 'অন্যান্য'] };

function AdmitForm({ bed, onDone }) {
  const s = useStore();
  const L = useL();
  const [f, setF] = useState({ name: '', mobile: '', age: '', sex: 'm', doc: '', deposit: '' });
  const [found, setFound] = useState([]);
  const [pick, setPick] = useState(null);
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value });
  useEffect(() => {
    if (pick || f.name.trim().length < 2) { setFound([]); return undefined; }
    let on = true;
    const h = setTimeout(() => A.patients(f.name.trim()).then((r) => on && r && setFound(r.patients.slice(0, 5))), 300);
    return () => { on = false; clearTimeout(h); };
  }, [f.name, pick]);
  async function admit() {
    const base = { bed: bed.no, doc: f.doc ? +f.doc : null, deposit: +f.deposit || 0 };
    const id = await A.admit(pick ? { ...base, patient: pick.id } : { ...base, name: f.name, mobile: f.mobile, age: f.age === '' ? null : +f.age, sex: f.sex });
    if (id) onDone(id);
  }
  return (
    <Panel title={`${L('Admit to bed', 'ভর্তি — বেড')} ${L.n(bed.no)}${bed.ward ? ` · ${bed.ward}` : ''} · ${L.money(bed.rate)}/${L('day', 'দিন')}`}>
      {pick ? (
        <div className="form-row"><b>{pick.name}</b><span className="mono muted">{pick.code} · {pick.mobile || '—'}</span>{pick.allergies && <span className="badge bad">⚠ {pick.allergies}</span>}<button className="btn o" onClick={() => setPick(null)}>{L('Change', 'বদলান')}</button></div>
      ) : (
        <>
          <div className="form-row">
            <label className="field">{L('Patient name (existing patients appear below)', 'রোগীর নাম (পুরোনো রোগী নিচে দেখাবে)')}<input value={f.name} onChange={up('name')} /></label>
            <label className="field">{L('Mobile', 'মোবাইল')}<input value={f.mobile} onChange={up('mobile')} /></label>
            <label className="field sm">{L('Age', 'বয়স')}<input type="number" min="0" value={f.age} onChange={up('age')} /></label>
            <label className="field sm">{L('Sex', 'লিঙ্গ')}<select value={f.sex} onChange={up('sex')}><option value="m">{L('Male', 'পুরুষ')}</option><option value="f">{L('Female', 'নারী')}</option></select></label>
          </div>
          {found.length > 0 && <div className="pick" style={{ marginTop: 8 }}>{found.map((x) => <button key={x.id} className="btn o" onClick={() => setPick(x)}>{x.name} · {x.code} · {x.mobile || '—'}</button>)}</div>}
        </>
      )}
      <div className="form-row">
        <label className="field">{L('Under doctor', 'কোন ডাক্তারের অধীনে')}<select value={f.doc} onChange={up('doc')}><option value="">—</option>{s.doctors.filter((d) => d.active).map((d) => <option key={d.id} value={d.id}>{d.n}</option>)}</select></label>
        <label className="field sm">{L('Deposit (৳)', 'জমা (৳)')}<input type="number" min="0" value={f.deposit} onChange={up('deposit')} /></label>
        <button className="btn g" style={{ alignSelf: 'flex-end' }} onClick={admit}>{L('Admit', 'ভর্তি করুন')}</button>
        <button className="btn o" style={{ alignSelf: 'flex-end' }} onClick={() => onDone(null)}>{L('Cancel', 'বাতিল')}</button>
      </div>
    </Panel>
  );
}

function AdmissionPanel({ a, onClose }) {
  const s = useStore();
  const L = useL();
  const money = a.total != null; // the doctor's view carries no amounts
  const canSummary = ['admin', 'doc'].includes(s.role);
  const [c, setC] = useState({ label: '', amount: '', kind: 'service' });
  const [dep, setDep] = useState('');
  const [reason, setReason] = useState('');
  const [sum, setSum] = useState({ diagnosis: '', treatment: '', condition: '', advice: '', ...a.summary });
  useEffect(() => { setSum({ diagnosis: '', treatment: '', condition: '', advice: '', ...a.summary }); setReason(''); }, [a.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const due = money ? a.total - a.paid : 0;
  const free = s.beds.filter((b) => b.active && !b.patient);
  return (
    <div className="stack">
      <Panel>
        <div className="form-row" style={{ justifyContent: 'space-between' }}>
          <div className="pt-banner"><b>{a.patient}</b><span className="mono">{a.code}</span><span>{L('Bed', 'বেড')} {L.n(a.bed)}{a.ward ? ` · ${a.ward}` : ''}</span><span>{a.doctor || '—'}</span><span>{L('since', 'ভর্তি')} {a.dayIn} · {L.n(a.days)} {L('day(s)', 'দিন')}</span></div>
          <div className="form-row"><Link className="btn o" to={`/admission/${a.id}`}>🖨 {money ? L('Bill & summary', 'বিল ও সামারি') : L('Summary', 'সামারি')}</Link><button className="btn o" onClick={onClose}>✕</button></div>
        </div>
        {a.allergies && <div className="allergy">⚠ {L('Allergy', 'অ্যালার্জি')}: {a.allergies}</div>}
        {money && (
          <div className="kpi-row" style={{ gridTemplateColumns: 'repeat(3,1fr)', margin: '14px 0 0' }}>
            <div className="kpi"><span>{L('Bill so far', 'এখন পর্যন্ত বিল')}</span><b>{L.money(a.total)}</b></div>
            <div className="kpi tone-signal"><span>{L('Deposited', 'জমা')}</span><b>{L.money(a.paid)}</b></div>
            <div className={`kpi tone-${due > 0 ? 'alert' : 'signal'}`}><span>{due > 0 ? L('Due', 'বাকি') : L('Advance left', 'অগ্রিম বাকি')}</span><b>{L.money(Math.abs(due))}</b></div>
          </div>
        )}
      </Panel>

      {money && (
        <div className="grid-2">
          <Panel title={L('Charges', 'চার্জ')}>
            <div className="scroll-x">
              <table>
                <thead><tr><th>{L('Date', 'তারিখ')}</th><th>{L('For', 'বিবরণ')}</th><th>{L('Type', 'ধরন')}</th><th style={{ textAlign: 'right' }}>৳</th></tr></thead>
                <tbody>
                  {a.charges.map((x, i) => <tr key={i}><td className="mono">{x.day}</td><td>{x.label}<div className="muted" style={{ fontSize: 11.5 }}>{x.by}</div></td><td>{L.p(KIND[x.kind] || KIND.other)}</td><td className="mono" style={{ textAlign: 'right' }}>{L.n(x.amount.toLocaleString('en-IN'))}</td></tr>)}
                  {!a.charges.length && <tr><td colSpan="4" className="muted">{L('No charges yet (set a daily rate for this bed in the Admin panel).', 'এখনো চার্জ নেই (অ্যাডমিন প্যানেলে এই বেডের দৈনিক ভাড়া দিন)।')}</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="form-row" style={{ marginTop: 12 }}>
              <input style={{ flex: 1, minWidth: 140 }} placeholder={L('Charge for…', 'কিসের চার্জ…')} value={c.label} onChange={(e) => setC({ ...c, label: e.target.value })} />
              <select value={c.kind} onChange={(e) => setC({ ...c, kind: e.target.value })}>{Object.entries(KIND).filter(([k]) => k !== 'bed').map(([k, v]) => <option key={k} value={k}>{L.p(v)}</option>)}</select>
              <input className="inp sm" type="number" min="0" placeholder="৳" value={c.amount} onChange={(e) => setC({ ...c, amount: e.target.value })} />
              <button className="btn" onClick={async () => { if (await A.admCharge({ id: a.id, ...c, amount: +c.amount || 0 })) setC({ label: '', amount: '', kind: c.kind }); }}>{L('Add charge', 'চার্জ যোগ')}</button>
            </div>
          </Panel>
          <Panel title={L('Money, bed and discharge', 'টাকা, বেড ও ডিসচার্জ')}>
            <div className="form-row">
              <input className="inp sm" type="number" min="0" placeholder="৳" aria-label={L('Deposit', 'জমা')} value={dep} onChange={(e) => setDep(e.target.value)} />
              <button className="btn g" onClick={async () => { if (await A.admDeposit(a.id, +dep || 0)) setDep(''); }}>{L('Take deposit / payment', 'জমা / পেমেন্ট নিন')}</button>
            </div>
            <div className="form-row">
              <select defaultValue="" aria-label={L('Move to bed', 'বেড বদল')} onChange={(e) => { if (e.target.value) A.admTransfer(a.id, +e.target.value); e.target.value = ''; }}>
                <option value="">{L('Move to another bed…', 'অন্য বেডে নিন…')}</option>
                {free.map((b) => <option key={b.no} value={b.no}>{L('Bed', 'বেড')} {b.no}{b.ward ? ` · ${b.ward}` : ''} · ৳{b.rate}</option>)}
              </select>
            </div>
            <div className="form-row">
              {due > 0 && <input style={{ flex: 1, minWidth: 160 }} placeholder={L('Reason to discharge with a due', 'বাকি রেখে ডিসচার্জের কারণ')} value={reason} onChange={(e) => setReason(e.target.value)} />}
              <button className="btn r" onClick={async () => { if ((await A.discharge(a.id, reason)) !== false) onClose(); }}>{L('Discharge', 'ডিসচার্জ')}</button>
            </div>
            <p className="note">{due > 0 ? L('A due blocks discharge unless a reason is typed; the reason goes to the audit log.', 'বাকি থাকলে কারণ না লিখে ডিসচার্জ হয় না; কারণ অডিট লগে যায়।') : due < 0 ? L(`Discharging now returns the unused ৳${-due} and records it as a refund.`, `এখন ডিসচার্জ করলে অব্যবহৃত ৳${L.n(-due)} ফেরত দিয়ে রিফান্ড হিসেবে লেখা হবে।`) : L('The bed charge is added by itself once a day.', 'বেডের ভাড়া প্রতিদিন নিজে থেকেই যোগ হয়।')}</p>
          </Panel>
        </div>
      )}

      <WardNotes a={a} />

      <Panel title={L('Discharge summary', 'ডিসচার্জ সামারি')}>
        {[['diagnosis', L('Diagnosis', 'ডায়াগনসিস'), 1], ['treatment', L('Treatment given', 'প্রদত্ত চিকিৎসা'), 3], ['condition', L('Condition at discharge', 'ডিসচার্জের সময় অবস্থা'), 1], ['advice', L('Advice and medicines on discharge', 'ডিসচার্জের পরামর্শ ও ওষুধ'), 3]].map(([k, label, rows]) => (
          <label key={k} className="field" style={{ marginBottom: 10 }}>{label}<textarea className="area" rows={rows} disabled={!canSummary} value={sum[k]} onChange={(e) => setSum({ ...sum, [k]: e.target.value })} /></label>
        ))}
        {canSummary ? <button className="btn g" onClick={async () => { if (await A.admSummary({ id: a.id, diagnosis: sum.diagnosis, treatment: sum.treatment, condition: sum.condition, advice: sum.advice })) A.say('Summary saved', 'সামারি সেভ হয়েছে', true); }}>{L('Save summary', 'সামারি সেভ')}</button>
          : <p className="note">{L('The doctor writes the summary.', 'সামারি ডাক্তার লেখেন।')}</p>}
      </Panel>
    </div>
  );
}

function WardNotes({ a }) {
  const L = useL();
  const [n, setN] = useState({ kind: 'nursing', body: '' });
  const KINDS = { nursing: ['Nursing', 'নার্সিং'], vitals: ['Vitals', 'ভাইটালস'], doctor: ['Doctor round', 'ডাক্তারের রাউন্ড'], emergency: ['Emergency', 'জরুরি'] };
  const at = (ms) => new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <Panel title={L('Ward notes', 'ওয়ার্ড নোট')}>
      <div className="form-row">
        <select value={n.kind} onChange={(e) => setN({ ...n, kind: e.target.value })} aria-label={L('Note type', 'নোটের ধরন')}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{L.p(v)}</option>)}</select>
        <input style={{ flex: 1, minWidth: 180 }} placeholder={L('e.g. BP 120/80, pulse 78, temp 99°F', 'যেমন BP 120/80, পালস ৭৮, তাপমাত্রা ৯৯°F')} value={n.body} onChange={(e) => setN({ ...n, body: e.target.value })} />
        <button className="btn g" disabled={!n.body.trim()} onClick={async () => { if (await A.wardNote({ id: a.id, ...n })) setN({ ...n, body: '' }); }}>{L('Add note', 'নোট যোগ')}</button>
      </div>
      <div className="timeline" style={{ marginTop: 10 }}>
        {(a.notes || []).map((x, i) => <div key={i}><time>{at(x.at)}</time><span><b>{L.p(KINDS[x.kind] || KINDS.nursing)}</b> · {x.body} <span className="muted">— {x.by}</span></span></div>)}
        {!(a.notes || []).length && <p className="muted" style={{ fontSize: 13.5 }}>{L('No notes yet.', 'এখনো কোনো নোট নেই।')}</p>}
      </div>
      <p className="note">{L('Notes cannot be edited or deleted; add a new note to correct one.', 'নোট এডিট বা মোছা যায় না; ভুল হলে নতুন নোট লিখুন।')}</p>
    </Panel>
  );
}

function OtList() {
  const s = useStore();
  const L = useL();
  const blank = { procedure: '', adm: '', surgeon: '', day: s.today || '', time: '' };
  const [f, setF] = useState(blank);
  const ST = { planned: ['Planned', 'নির্ধারিত'], done: ['Done', 'সম্পন্ন'], cancelled: ['Cancelled', 'বাতিল'] };
  return (
    <Panel title={L('Operation theatre list', 'অপারেশন থিয়েটার তালিকা')}>
      <div className="scroll-x">
        <table>
          <thead><tr><th>{L('Date', 'তারিখ')}</th><th>{L('Patient', 'রোগী')}</th><th>{L('Procedure', 'অপারেশন')}</th><th>{L('Surgeon', 'সার্জন')}</th><th>{L('Status', 'অবস্থা')}</th></tr></thead>
          <tbody>
            {s.ot.map((o) => (
              <tr key={o.id}>
                <td className="mono">{o.day}{o.time ? ` ${o.time}` : ''}</td><td>{o.patient}</td><td>{o.procedure}</td><td>{o.surgeon || '—'}</td>
                <td><select value={o.status} aria-label={L('Status', 'অবস্থা')} onChange={(e) => A.otSave({ id: o.id, procedure: o.procedure, adm: o.adm && s.admissions.some((a) => a.id === o.adm) ? o.adm : undefined, patient: o.patient, surgeon: o.surgeon, day: o.day, time: o.time, status: e.target.value, note_: o.note })}>{Object.entries(ST).map(([k, v]) => <option key={k} value={k}>{L.p(v)}</option>)}</select></td>
              </tr>
            ))}
            {!s.ot.length && <tr><td colSpan="5" className="muted">{L('No operations booked.', 'কোনো অপারেশন বুক করা নেই।')}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="form-row" style={{ marginTop: 12 }}>
        <select value={f.adm} onChange={(e) => setF({ ...f, adm: e.target.value })} aria-label={L('Patient', 'রোগী')}>
          <option value="">{L('Admitted patient…', 'ভর্তি রোগী…')}</option>
          {s.admissions.map((a) => <option key={a.id} value={a.id}>{a.patient} · {L('bed', 'বেড')} {a.bed}</option>)}
        </select>
        <input placeholder={L('Procedure', 'অপারেশনের নাম')} value={f.procedure} onChange={(e) => setF({ ...f, procedure: e.target.value })} />
        <input placeholder={L('Surgeon', 'সার্জন')} value={f.surgeon} onChange={(e) => setF({ ...f, surgeon: e.target.value })} />
        <input type="date" aria-label={L('Date', 'তারিখ')} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} />
        <input type="time" aria-label={L('Time', 'সময়')} value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} />
        <button className="btn g" disabled={!f.adm || !f.procedure.trim() || !f.day} onClick={async () => { if (await A.otSave({ ...f, adm: +f.adm })) setF(blank); }}>{L('Book', 'বুক করুন')}</button>
      </div>
    </Panel>
  );
}

/** Inpatient: bed board, admission, running bill, discharge. */
export default function Beds() {
  const s = useStore();
  const L = useL();
  const [sel, setSel] = useState(null);      // admission id
  const [admit, setAdmit] = useState(null);  // bed row
  const beds = s.beds.filter((b) => b.active);
  const byBed = Object.fromEntries(s.admissions.map((a) => [a.bed, a]));
  const occ = s.admissions.length;
  const wards = [...new Set(beds.map((b) => b.ward))];
  const open = s.admissions.find((a) => a.id === sel);
  const canAdmit = ['admin', 'mgr'].includes(s.role);
  const board = s.role === 'doc' ? s.admissions.map((a) => ({ no: a.bed, ward: a.ward, patient: a.patient })) : beds;
  return (
    <Page title={L('Admission & beds', 'ভর্তি ও বেড')} sub={L(`Admitted ${occ} · free ${Math.max(beds.length - occ, 0)}`, `ভর্তি ${L.n(occ)} · খালি ${L.n(Math.max(beds.length - occ, 0))}`)}>
      <div className="stack">
        <Panel>
          <p className="muted" style={{ fontSize: 13.5 }}>{canAdmit ? L('Tap a free bed to admit; tap an occupied bed for the running bill.', 'খালি বেডে ট্যাপ = ভর্তি; ভর্তি বেডে ট্যাপ = চলতি বিল।') : L('Tap a patient to write the discharge summary.', 'ডিসচার্জ সামারি লিখতে রোগীতে ট্যাপ করুন।')}</p>
          {!board.length && <p className="note">{L('Nothing to show yet.', 'এখনো কিছু নেই।')}</p>}
          {(s.role === 'doc' ? [...new Set(board.map((b) => b.ward))] : wards).map((w) => (
            <div key={w}>
              {w && <h2 style={{ fontSize: 13, fontFamily: 'var(--font-body)', fontWeight: 600, marginTop: 16 }}>{w}</h2>}
              <div className="beds">
                {board.filter((b) => b.ward === w).map((b) => (
                  <button key={b.no} className={`bed${b.patient ? ' occ' : ''}`} style={byBed[b.no]?.id === sel ? { outline: '2px solid var(--signal)' } : null}
                    onClick={() => { if (byBed[b.no]) { setSel(byBed[b.no].id); setAdmit(null); } else if (canAdmit) { setAdmit(b); setSel(null); } }}>
                    <b>{L('Bed', 'বেড')} {L.n(b.no)}</b>{b.patient || L('Free', 'খালি')}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </Panel>
        {admit && <AdmitForm bed={admit} onDone={(id) => { setAdmit(null); if (id) setSel(id); }} />}
        {open && <AdmissionPanel a={open} onClose={() => setSel(null)} />}
        <OtList />
        {s.discharged.length > 0 && (
          <Panel title={L('Recently discharged', 'সম্প্রতি ডিসচার্জ')}>
            <div className="timeline">{s.discharged.map((d) => <div key={d.id}><time>{d.dayOut}</time><span>{d.patient} · {L('bed', 'বেড')} {L.n(d.bed)} · {L('admitted', 'ভর্তি')} {d.dayIn}</span><Link to={`/admission/${d.id}`}>{L('bill & summary', 'বিল ও সামারি')}</Link></div>)}</div>
          </Panel>
        )}
      </div>
    </Page>
  );
}
