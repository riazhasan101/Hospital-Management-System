import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { A, useStore, useL, clock, TESTS, refRange } from '../store.js';
import { Page, Panel } from './ui.jsx';
import { VitalsForm } from './Doctor.jsx';
import { ResultTrend } from './ResultTrend.jsx';
import HealthSummary from './HealthSummary.jsx';

/** The doctor's one-screen history of the patient (prescriptions, reports, medicines, results out of range). */
function Summary({ id }) {
  const L = useL();
  const [d, setD] = useState(null);
  useEffect(() => { let on = true; setD(null); A.summary(id).then((r) => on && setD(r)); return () => { on = false; }; }, [id]);
  return <Panel title={L('Health summary', 'স্বাস্থ্য সারাংশ')}>{d ? <HealthSummary data={d} /> : <p className="muted">{L('Loading…', 'লোড হচ্ছে…')}</p>}</Panel>;
}

const blank = { id: null, name: '', age: '', sex: 'm', mobile: '', address: '', blood: '', allergies: '', chronic: '', smsOptout: false };
const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });

/** Result trends: every numeric value of every verified test, oldest to newest (doctor, lab, consultant, admin). */
function Trends({ id, sex }) {
  const L = useL();
  const [t, setT] = useState(null);
  useEffect(() => { let on = true; setT(null); A.trends(id).then((r) => on && r && setT(r.tests)); return () => { on = false; }; }, [id]);
  const rows = Object.entries(t || {}).flatMap(([code, pts]) => {
    const test = TESTS[code]; if (!test) return [];
    return test.params.filter((p) => p.type !== 'text').map((p) => ({ code, p, pts: pts.filter((x) => x.val[p.k] !== undefined && x.val[p.k] !== '').map((x) => ({ at: x.at, v: Number(x.val[p.k]) })).filter((x) => Number.isFinite(x.v)) }))
      .filter((r) => r.pts.length >= 2);
  });
  if (!rows.length) return null;
  return (
    <Panel title={L('Result trends', 'রেজাল্ট ট্রেন্ড')}>
      <div className="rt-grid" style={{ marginTop: 0 }}>
        {rows.map((r) => <ResultTrend key={`${r.code}-${r.p.k}`} name={`${r.p.name} · ${r.code}`} unit={r.p.unit} points={r.pts} refRange={refRange(r.p, sex)} />)}
      </div>
    </Panel>
  );
}

const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
/** Scanned papers and outside reports kept with the record (PDF, PNG or JPEG up to 5 MB). They are never deleted. */
function Documents({ id, list, reload }) {
  const L = useL();
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  function pick(e) {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { A.say('The file is over 5 MB', 'ফাইল ৫ MB-এর বেশি'); return; }
    const rd = new FileReader();
    rd.onload = async () => {
      setBusy(true);
      const ok = await A.docUpload({ patient: id, filename: file.name, mime: file.type, data: String(rd.result).split(',')[1] || '', label });
      setBusy(false);
      if (ok) { setLabel(''); reload(); }
    };
    rd.readAsDataURL(file);
  }
  return (
    <Panel title={L('Documents', 'নথিপত্র')}>
      <div className="form-row">
        <input className="inp" style={{ flex: 1, minWidth: 160 }} value={label} placeholder={L('What is it? (e.g. Outside X-ray, 12 Nov)', 'এটি কী? (যেমন বাইরের এক্স-রে, ১২ নভেম্বর)')} onChange={(e) => setLabel(e.target.value)} />
        <label className="btn g" style={{ opacity: busy ? 0.6 : 1 }}>{busy ? L('Uploading…', 'আপলোড হচ্ছে…') : `+ ${L('Add file', 'ফাইল যোগ')}`}<input type="file" accept="application/pdf,image/png,image/jpeg" hidden disabled={busy} onChange={pick} /></label>
      </div>
      {list.map((d) => (
        <div key={d.id} className="form-row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line)', paddingTop: 6, marginTop: 6 }}>
          <a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer"><b>{d.label}</b></a>
          <span className="muted" style={{ fontSize: 12.5 }}>{d.mime.split('/')[1].toUpperCase()} · {kb(d.size)} · {day(d.at)} · {d.by}</span>
        </div>
      ))}
      {!list.length && <p className="muted" style={{ fontSize: 13.5, marginTop: 8 }}>{L('No documents yet.', 'এখনো কোনো নথি নেই।')}</p>}
    </Panel>
  );
}

/** Admin: pairs registered twice (same mobile, same first name). Merging keeps the history of both under one ID. */
function Duplicates() {
  const L = useL();
  const [pairs, setPairs] = useState(null);
  const [why, setWhy] = useState('Same person registered twice');
  const load = () => A.duplicates().then((r) => setPairs(r?.pairs || []));
  useEffect(() => { load(); }, []);
  if (!pairs || !pairs.length) return null;
  return (
    <Panel title={L('Possible duplicate patients', 'সম্ভাব্য ডুপ্লিকেট রোগী')}>
      <label className="field" style={{ marginBottom: 8 }}>{L('Reason (recorded)', 'কারণ (রেকর্ড থাকবে)')}<input value={why} onChange={(e) => setWhy(e.target.value)} /></label>
      {pairs.map((x) => (
        <div key={`${x.keep.id}-${x.drop.id}`} className="form-row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line)', paddingTop: 8 }}>
          <span><b>{x.keep.name}</b> <span className="mono">{x.keep.code}</span> ← <b>{x.drop.name}</b> <span className="mono">{x.drop.code}</span> · {x.keep.mobile}</span>
          <button className="btn o" onClick={async () => { if (window.confirm(L(`Merge ${x.drop.code} into ${x.keep.code}? The history of both stays under ${x.keep.code}.`, `${x.drop.code} কে ${x.keep.code}-এ মার্জ করবেন? দুজনের ইতিহাসই ${x.keep.code}-এ থাকবে।`))) { if (await A.patientMerge(x.keep.id, x.drop.id, why)) load(); } }}>{L('Merge', 'মার্জ')}</button>
        </div>
      ))}
    </Panel>
  );
}

/** Patient search and record. The server sends each role only its part of the record and logs every open. */
export default function Patients() {
  const s = useStore();
  const L = useL();
  const [term, setTerm] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  const [list, setList] = useState([]);
  const [sel, setSel] = useState(null);
  const [rec, setRec] = useState(null);
  const [f, setF] = useState(null);
  const canAdd = ['admin', 'mgr', 'doc'].includes(s.role);

  useEffect(() => {
    let on = true;
    const h = setTimeout(() => A.patients(term).then((r) => on && r && setList(r.patients)), 250);
    return () => { on = false; clearTimeout(h); };
  }, [term]);
  async function open(id) { setSel(id); setF(null); const r = await A.patient(id); setRec(r); }
  async function save() {
    const id = await A.patientSave({ ...f, age: f.age === '' ? null : +f.age });
    if (id) { setTerm(f.name); await open(f.id || id); }
  }
  const p = rec?.patient;
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <Page title={L('Patients', 'রোগী')} sub={L('Search by name, mobile number or patient ID.', 'নাম, মোবাইল নম্বর বা রোগীর আইডি দিয়ে খুঁজুন।')}>
      {s.role === 'admin' && <div style={{ marginBottom: 16 }}><Duplicates /></div>}
      <div className="grid-2" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.5fr)' }}>
        <Panel title={L('Find', 'খুঁজুন')} right={canAdd && <button className="btn g" onClick={() => { setSel(null); setRec(null); setF(blank); }}>+ {L('New patient', 'নতুন রোগী')}</button>}>
          <input className="inp" style={{ width: '100%', marginBottom: 10 }} autoFocus placeholder={L('Name, mobile or PAT-…', 'নাম, মোবাইল বা PAT-…')} value={term} onChange={(e) => setTerm(e.target.value)} />
          <table>
            <tbody>
              {list.map((x) => (
                <tr key={x.id} className={sel === x.id ? 'sel' : ''} onClick={() => open(x.id)}>
                  <td style={{ cursor: 'pointer' }}><b>{x.name}</b>{x.allergies && <span className="badge bad" style={{ marginLeft: 6 }}>⚠</span>}<div className="muted mono">{x.code} · {x.mobile || '—'}</div></td>
                  <td className="muted">{x.age ?? '—'} / {x.sex === 'f' ? 'F' : 'M'}</td>
                </tr>
              ))}
              {!list.length && <tr><td className="muted">{L('Nobody found.', 'কাউকে পাওয়া যায়নি।')}</td></tr>}
            </tbody>
          </table>
        </Panel>

        <div className="stack">
          {f && (
            <Panel title={f.id ? L('Edit details', 'তথ্য এডিট') : L('New patient', 'নতুন রোগী')}>
              <div className="form-row">
                <label className="field">{L('Name', 'নাম')}<input value={f.name} onChange={up('name')} /></label>
                <label className="field sm">{L('Age', 'বয়স')}<input type="number" min="0" value={f.age ?? ''} onChange={up('age')} /></label>
                <label className="field sm">{L('Sex', 'লিঙ্গ')}<select value={f.sex} onChange={up('sex')}><option value="m">{L('Male', 'পুরুষ')}</option><option value="f">{L('Female', 'নারী')}</option></select></label>
                <label className="field">{L('Mobile', 'মোবাইল')}<input value={f.mobile} onChange={up('mobile')} /></label>
              </div>
              <div className="form-row">
                <label className="field">{L('Address', 'ঠিকানা')}<input value={f.address} onChange={up('address')} /></label>
                <label className="field sm">{L('Blood group', 'রক্তের গ্রুপ')}<input value={f.blood} onChange={up('blood')} placeholder="B+" /></label>
              </div>
              {['admin', 'doc'].includes(s.role) ? (
                <div className="form-row">
                  <label className="field">{L('Allergies (comma separated)', 'অ্যালার্জি (কমা দিয়ে)')}<input value={f.allergies} onChange={up('allergies')} placeholder="Penicillin, Sulfa" /></label>
                  <label className="field">{L('Chronic conditions', 'দীর্ঘমেয়াদি রোগ')}<input value={f.chronic} onChange={up('chronic')} /></label>
                </div>
              ) : <p className="note">{L('Allergies and chronic conditions are recorded by the doctor.', 'অ্যালার্জি ও দীর্ঘমেয়াদি রোগ ডাক্তার লেখেন।')}</p>}
              {f.id && <div className="form-row"><label style={{ fontSize: 13 }}><input type="checkbox" checked={!!f.smsOptout} onChange={(e) => setF({ ...f, smsOptout: e.target.checked })} /> {L('Do not send SMS to this patient', 'এই রোগীকে SMS পাঠাবেন না')}</label></div>}
              <div className="form-row"><button className="btn g" onClick={save}>{L('Save', 'সেভ')}</button><button className="btn o" onClick={() => setF(null)}>{L('Cancel', 'বাতিল')}</button></div>
            </Panel>
          )}

          {p && !f && (
            <>
              <Panel>
                <div className="form-row" style={{ justifyContent: 'space-between' }}>
                  <div className="pt-banner"><b>{p.name}</b><span className="mono">{p.code}</span><span>{p.age ?? '—'} {L('y', 'বছর')} · {p.sex === 'f' ? L('Female', 'নারী') : L('Male', 'পুরুষ')}{p.blood ? ` · ${p.blood}` : ''}</span><span className="mono">{p.mobile || ''}</span></div>
                  {rec.can.edit && <button className="btn o" onClick={() => setF({ ...blank, ...p, age: p.age ?? '' })}>{L('Edit', 'এডিট')}</button>}
                </div>
                {p.address && <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>{p.address}</p>}
                {p.allergies && <div className="allergy">⚠ {L('Allergy', 'অ্যালার্জি')}: {p.allergies}</div>}
                {p.chronic && <p style={{ fontSize: 13.5, marginTop: 6 }}><b>{L('Chronic', 'দীর্ঘমেয়াদি')}:</b> {p.chronic}</p>}
              </Panel>

              {rec.vitals && (
                <Panel title={L('Vitals', 'ভাইটালস')}>
                  {rec.can.vitals && <VitalsForm patient={p.id} onDone={() => open(p.id)} />}
                  <div className="scroll-x" style={{ marginTop: 10 }}>
                    <table>
                      <thead><tr><th>{L('Date', 'তারিখ')}</th><th>BP</th><th>Pulse</th><th>°F</th><th>kg</th><th>cm</th><th>BMI</th><th>SpO₂</th><th>{L('By', 'কে')}</th></tr></thead>
                      <tbody>
                        {rec.vitals.map((v, i) => <tr key={i}><td className="mono">{day(v.at)} {clock(v.at, L)}</td><td>{v.bpSys ? `${v.bpSys}/${v.bpDia ?? '—'}` : '—'}</td><td>{v.pulse ?? '—'}</td><td>{v.temp ?? '—'}</td><td>{v.weight ?? '—'}</td><td>{v.height ?? '—'}</td><td>{v.bmi ?? '—'}</td><td>{v.spo2 ?? '—'}</td><td className="muted">{v.by}</td></tr>)}
                        {!rec.vitals.length && <tr><td colSpan="9" className="muted">{L('Nothing recorded yet.', 'এখনো কিছু নেই।')}</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </Panel>
              )}

              {rec.timeline && (
                <Panel title={L('Timeline', 'টাইমলাইন')}>
                  <div className="timeline">
                    {rec.timeline.map((e, i) => (
                      <div key={i}><time>{day(e.at)}</time><span>{L.p(e.text)}</span>
                        {e.consult && <Link to={`/rx/${e.consult}`}>{L('prescription', 'প্রেসক্রিপশন')}</Link>}
                        {e.dx && <Link to={`/report/${e.dx}`}>{L('report', 'রিপোর্ট')}</Link>}
                      </div>
                    ))}
                    {!rec.timeline.length && <p className="muted" style={{ fontSize: 13.5 }}>{L('No history yet.', 'এখনো কোনো ইতিহাস নেই।')}</p>}
                  </div>
                </Panel>
              )}

              {["admin", "doc"].includes(s.role) && <Summary id={p.id} />}
              {["admin", "doc"].includes(s.role) && <Trends id={p.id} sex={p.sex} />}
              {rec.documents && <Documents id={p.id} list={rec.documents} reload={() => open(p.id)} />}

              {rec.views && (
                <Panel title={L('Who opened this record', 'কে এই রেকর্ড খুলেছেন')}>
                  <div className="log-list">{rec.views.map((v, i) => <div key={i}><time>{day(v.at)} {clock(v.at, L)}</time>{v.who}</div>)}</div>
                </Panel>
              )}
            </>
          )}
          {!p && !f && <Panel><p className="muted" style={{ fontSize: 13.5 }}>{L('Pick a patient on the left.', 'বাঁ দিক থেকে একজন রোগী বেছে নিন।')}</p></Panel>}
        </div>
      </div>
    </Page>
  );
}
