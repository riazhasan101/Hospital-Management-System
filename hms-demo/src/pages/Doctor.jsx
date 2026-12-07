import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { A, useStore, useL, TESTS, clock } from '../store.js';
import { Page, Panel } from './ui.jsx';
import RxMaker, { noRx } from './RxMaker.jsx';
import { RxSheet } from './RxSheet.jsx';
import { applySpeech, useSpeech, SECTIONS } from '../voice.js';
import Icon from '../icons.jsx';
import HealthSummary from './HealthSummary.jsx';

export { DOSES, WHEN } from './RxSheet.jsx';
const blank = { complaint: '', exam: '', diagnosis: '', advice: '', invest: '', rx: [{ ...noRx }], followupDays: 0 };
const SEC_LABEL = { complaint: ['Complaint', 'সমস্যা'], history: ['History', 'ইতিহাস'], exam: ['Examination', 'পরীক্ষা'], diagnosis: ['Diagnosis', 'ডায়াগনসিস'], invest: ['Tests', 'টেস্ট'], rx: ['Medicines', 'ওষুধ'], advice: ['Advice', 'পরামর্শ'], followup: ['Follow-up', 'ফলো-আপ'] };
const daysBetween = (a, b) => (a && b ? Math.round((new Date(b) - new Date(a)) / 864e5) : 0);
const fromConsult = (c) => (c ? { complaint: c.complaint, exam: c.exam, diagnosis: c.diagnosis, advice: c.advice, invest: c.invest || '', rx: c.rx.length ? c.rx : [{ ...noRx }], followupDays: daysBetween(c.day, c.followupDay) } : blank);

export function VitalsLine({ v }) {
  const L = useL();
  if (!v) return <span className="muted">{L('No vitals recorded', 'কোনো ভাইটালস নেই')}</span>;
  const parts = [v.bpSys && `BP ${v.bpSys}/${v.bpDia ?? '—'}`, v.pulse && `Pulse ${v.pulse}`, v.temp && `${v.temp}°F`, v.weight && `${v.weight} kg`, v.bmi && `BMI ${v.bmi}`, v.spo2 && `SpO₂ ${v.spo2}%`].filter(Boolean);
  return <span>{parts.join(' · ')} <span className="muted">({clock(v.at, L)})</span></span>;
}
export function VitalsForm({ patient, onDone }) {
  const L = useL();
  const [v, setV] = useState({});
  const F = [['bpSys', 'BP sys'], ['bpDia', 'BP dia'], ['pulse', 'Pulse'], ['temp', '°F'], ['weight', 'kg'], ['height', 'cm'], ['spo2', 'SpO₂ %']];
  return (
    <div className="vit">
      {F.map(([k, ph]) => <input key={k} type="number" step="any" placeholder={ph} aria-label={ph} value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} />)}
      <button className="btn o" onClick={async () => { if (await A.vitalsAdd({ patient, ...v })) { setV({}); onDone?.(); } }}>{L('Save vitals', 'ভাইটালস সেভ')}</button>
    </div>
  );
}

/** Consultation for the patient now in the chamber: note, prescription, investigations, follow-up. */
export default function Doctor() {
  const s = useStore();
  const L = useL();
  const d = s.doctors.find((x) => x.id === s.user.doctorId) || s.doctors[0];
  const cur = d ? s.consults[d.id] : null;
  const c = cur?.consult;
  const key = d ? `${d.id}:${d.c}:${c?.status === 'final' ? 'f' + c.version : 'd'}` : '';
  const [f, setF] = useState(blank);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState(0);
  const [amend, setAmend] = useState(null);     // reason text while amending a final consultation
  const [override, setOverride] = useState(null); // allergy override reason once the server has warned
  const form = useRef(f); form.current = f;
  const [section, setSectionState] = useState('complaint');   // where dictation goes now
  const secRef = useRef('complaint');
  const setSection = (k) => { secRef.current = k; setSectionState(k); };
  const [vlang, setVlang] = useState(L.lang);
  const [heard, setHeard] = useState([]);
  const [warns, setWarns] = useState([]);
  const [showSum, setShowSum] = useState(true);
  const [sum, setSum] = useState(null);
  const pid = cur?.patient?.id;
  useEffect(() => { let on = true; setSum(null); if (pid && showSum) A.summary(pid).then((x) => on && setSum(x)); return () => { on = false; }; }, [pid, showSum]);

  useEffect(() => { setF(fromConsult(c)); setDirty(false); setAmend(null); setOverride(null); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const final = c?.status === 'final';
  const editable = cur && (!final || amend !== null);
  const isDoctor = s.role === 'doc';

  const payload = () => ({ doc: d.id, ...form.current, rx: form.current.rx.filter((m) => m.name.trim()) });
  async function saveDraft() {
    if (!cur || final) return true;
    const ok = await A.consultSave(payload());
    if (ok) { setDirty(false); setSavedAt(Date.now()); }
    return !!ok;
  }
  // autosave five seconds after the last keystroke (CN-06)
  useEffect(() => {
    if (!dirty || final || !cur) return undefined;
    const h = setTimeout(saveDraft, 5000);
    return () => clearTimeout(h);
  }, [f, dirty, final]); // eslint-disable-line react-hooks/exhaustive-deps

  const up = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setDirty(true); };
  const patch = (o) => { setF((x) => ({ ...x, ...o })); setDirty(true); };

  // Voice: the browser writes down what the doctor says; voice.js puts each sentence in its part of the prescription.
  // It only writes what was said, never suggests a diagnosis or a medicine (NF-14).
  const meds = useMemo(() => s.med.filter((m) => m.active !== false).map((m) => ({ name: m.n, generic: m.g || '' })), [s.med]);
  const hear = (t) => {
    const cur = form.current;
    if (!editable) return;
    setHeard((h) => [...h.slice(-5), t]);
    const r = applySpeech(t, cur, secRef.current, meds, s.today);
    const o = { ...r.patch };
    if (o.history) { o.complaint = [cur.complaint.trim(), `H/O: ${o.history.replace(cur.history || '', '').trim()}`].filter(Boolean).join('\n'); delete o.history; }
    if (o.followupDay) { o.followupDays = Math.max(0, daysBetween(s.today, o.followupDay)); delete o.followupDay; }
    if (o.rx) o.rx = o.rx.map(({ cont, ...m }) => ({ ...noRx, ...m, note: m.note || (cont ? 'চলবে' : '') }));
    if (Object.keys(o).length) { form.current = { ...cur, ...o }; patch(o); }
    setSection(r.section === 'history' ? 'complaint' : r.section);
  };
  const speech = useSpeech({ lang: vlang, onText: hear });
  useEffect(() => { if (!editable && speech.on) speech.stop(); }, [editable]); // eslint-disable-line react-hooks/exhaustive-deps

  // known risky pairs among the medicines, checked on the server a moment after the list changes (a warning only)
  const medKey = f.rx.map((m) => m.name.trim()).filter(Boolean).join('|');
  useEffect(() => {
    const names = medKey ? medKey.split('|') : [];
    let on = true;
    const t = setTimeout(() => (names.length < 2 ? setWarns([]) : A.rxCheck(names).then((w) => on && setWarns(w || []))), names.length < 2 ? 0 : 500);
    return () => { on = false; clearTimeout(t); };
  }, [medKey]);

  async function finalize() {
    if (!(await saveDraft())) return;
    const r = await A.consultFinalize(d.id, override || '');
    if (!r.ok && r.status === 409) setOverride(override ?? '');
  }
  async function saveAmend() {
    const { doc: _doc, ...fields } = payload();
    const r = await A.consultAmend({ id: c.id, reason: amend, ...fields, allergyOverride: override || '' });
    if (!r.ok && r.status === 409) setOverride(override ?? '');
  }

  if (!d) return <p className="muted">{L('No doctor is linked to this account yet.', 'এই অ্যাকাউন্টের সাথে এখনো কোনো ডাক্তার যুক্ত নেই।')}</p>;
  const p = cur?.patient;
  return (
    <Page title={d.n} sub={L(`Serial ${d.c} of ${d.l} · ${d.l - d.c} waiting`, `সিরিয়াল ${L.n(d.c)} / ${L.n(d.l)} · অপেক্ষায় ${L.n(d.l - d.c)}`)}>
      <div className="stack">
        <Panel>
          <div className="form-row" style={{ justifyContent: 'space-between' }}>
            {p ? (
              <div className="pt-banner">
                <b>{p.name}</b><span className="mono">{p.code}</span><span>{L.n(p.age ?? '—')} {L('y', 'বছর')} · {p.sex === 'f' ? L('Female', 'নারী') : L('Male', 'পুরুষ')}{p.blood ? ` · ${p.blood}` : ''}</span>
                <Link to="/app/patients" style={{ color: 'var(--signal-dim)', fontSize: 12.5 }}>{L('Full record →', 'পুরো রেকর্ড →')}</Link>
              </div>
            ) : <span className="muted">{L('No patient in the chamber. Call the next one.', 'চেম্বারে কোনো রোগী নেই। পরের রোগীকে ডাকুন।')}</span>}
            {d.curVideo && <a className="btn" href={d.curVideo} target="_blank" rel="noreferrer">🎥 {L('Start video call', 'ভিডিও কল শুরু')}</a>}
            {p && <button className="btn o" onClick={() => setShowSum(!showSum)} aria-pressed={showSum}>🩺 {L('Health summary', 'স্বাস্থ্য সারাংশ')}</button>}
            <Link className="btn o" to="/rx/sample">{L('Sample prescription', 'নমুনা প্রেসক্রিপশন')}</Link>
            <button className="btn g" onClick={async () => { if (dirty) await saveDraft(); A.next(d.id); }}>{L('Next patient', 'পরের রোগী')} ▶</button>
          </div>
          {p?.allergies && <div className="allergy">⚠ {L('Allergy', 'অ্যালার্জি')}: {p.allergies}</div>}
          {p && <p style={{ fontSize: 13.5, marginTop: 8 }}>{p.chronic && <><b>{L('Chronic', 'দীর্ঘমেয়াদি')}:</b> {p.chronic} · </>}<VitalsLine v={cur.vitals} /></p>}
          {p && <div style={{ marginTop: 10 }}><VitalsForm patient={p.id} /></div>}
          {d.videoNos?.length > 0 && <p className="note">🎥 {L('Video serials today', 'আজকের ভিডিও সিরিয়াল')}: {d.videoNos.map((n) => L.n(n)).join(', ')}</p>}
        </Panel>

        {p && showSum && (
          <Panel title={L('Health summary: everything on record', 'স্বাস্থ্য সারাংশ: রেকর্ডের সবকিছু')} right={<button className="btn o" onClick={() => setShowSum(false)}>{L('Hide', 'লুকান')}</button>}>
            {sum ? <HealthSummary data={sum} /> : <p className="muted">{L('Loading…', 'লোড হচ্ছে…')}</p>}
          </Panel>
        )}

        {p && (
          <div className="rx-layout">
            <div className="rx-main">
            {editable && (speech.supported ? (
              <div className={`vbar${speech.on ? ' on' : ''}`}>
                <button className={`mic${speech.on ? ' on' : ''}`} onClick={speech.toggle} aria-pressed={speech.on}>
                  <Icon name="mic" />{speech.on ? L('Listening… tap to stop', 'শুনছি… থামাতে চাপুন') : L('Speak the prescription', 'বলে প্রেসক্রিপশন লিখুন')}
                </button>
                <div className="segbtn" role="group" aria-label={L('Language you speak', 'যে ভাষায় বলবেন')}>
                  <button className={vlang === 'bn' ? 'on' : ''} onClick={() => setVlang('bn')}>বাংলা</button>
                  <button className={vlang === 'en' ? 'on' : ''} onClick={() => setVlang('en')}>English</button>
                </div>
                {speech.on ? (
                  <div className="vbar-secs">{SECTIONS.filter(([k]) => k !== 'history').map(([k]) => <button key={k} className={section === k ? 'on' : ''} onClick={() => setSection(k)}>{L.p(SEC_LABEL[k])}</button>)}</div>
                ) : <span className="muted vbar-help">{L('Say a heading, then the text: "complaint fever 3 days … medicine Napa 500 1+1+1 after meal 5 days … advice drink water … follow up 7 days".', 'আগে অংশের নাম, তারপর কথা: "সমস্যা জ্বর ৩ দিন … ওষুধ নাপা ৫০০ ১+১+১ খাবারের পরে ৫ দিন … পরামর্শ পানি বেশি খাবেন … ফলো আপ ৭ দিন"।')}</span>}
                {speech.on && <div className="vbar-heard"><b>{L('Writing in', 'লেখা হচ্ছে')}: {L.p(SEC_LABEL[section])}</b> {heard.slice(-2).join(' · ')} <i>{speech.interim}</i></div>}
                {speech.error && <div className="allergy" style={{ width: '100%' }}>{speech.error === 'mic' ? L('Microphone permission is blocked. Allow it from the address bar.', 'মাইক্রোফোনের অনুমতি বন্ধ। অ্যাড্রেস বার থেকে অনুমতি দিন।') : L('Voice needs an internet connection. You can still type or tap the lists.', 'ভয়েসের জন্য ইন্টারনেট লাগে। টাইপ করে বা লিস্ট থেকে বেছে লেখা যাবে।')}</div>}
              </div>
            ) : <p className="note">{L('Voice dictation works in Chrome or Edge. Typing and the pick lists work everywhere.', 'ভয়েস Chrome বা Edge-এ চলে। টাইপ ও পিক লিস্ট সব জায়গায় চলে।')}</p>)}
            <Panel title={L('Consultation note', 'কনসালটেশন নোট')} right={final ? <span className="badge ok">{L('Finalized', 'ফাইনাল')} · v{c.version}</span> : <span className="badge warn">{L('Draft', 'ড্রাফট')}</span>}>
              {[['complaint', L('Chief complaint', 'প্রধান সমস্যা'), 2], ['exam', L('Examination (O/E)', 'পরীক্ষা (O/E)'), 2], ['diagnosis', L('Diagnosis', 'ডায়াগনসিস'), 1], ['advice', L('Advice', 'পরামর্শ'), 2]].map(([k, label, rows]) => (
                <label key={k} className={`field${speech.on && section === k ? ' listening' : ''}`} style={{ marginBottom: 10 }}>{label}<textarea className="area" rows={rows} disabled={!editable} value={f[k]} onChange={up(k)} onFocus={() => setSection(k)} /></label>
              ))}
              <label className="field">{L('Follow-up', 'ফলো-আপ')}
                <select disabled={!editable} value={f.followupDays} onChange={(e) => { setF({ ...f, followupDays: +e.target.value }); setDirty(true); }}>
                  {[0, 3, 7, 14, 30, 60, 90].map((n) => <option key={n} value={n}>{n ? L(`In ${n} days`, `${L.n(n)} দিন পর`) : L('None', 'নেই')}</option>)}
                  {![0, 3, 7, 14, 30, 60, 90].includes(f.followupDays) && <option value={f.followupDays}>{L(`In ${f.followupDays} days`, `${L.n(f.followupDays)} দিন পর`)}</option>}
                </select>
              </label>
            </Panel>

            <Panel title={L('Prescription', 'প্রেসক্রিপশন')}>
              <datalist id="meds">{s.med.map((m) => <option key={m.id} value={m.n} label={m.g || undefined} />)}</datalist>
              <div className={speech.on && section === 'rx' ? 'listening' : ''}>
                <RxMaker f={f} patch={patch} editable={!!editable} meds={s.med} doctorId={d.id} recent={[...new Set(cur.history.flatMap((h) => h.rx))]} />
              </div>
              {warns.length > 0 && (
                <div className="ddi" role="note">
                  <b>⚠ {L('Medicine interaction check (a warning only, you decide)', 'ওষুধের পারস্পরিক ঝুঁকি (শুধু সতর্কতা, সিদ্ধান্ত আপনার)')}</b>
                  {warns.map((w) => (
                    <div key={w.a + w.b} className={`ddi-row ${w.sev}`}>
                      <span className="ddi-sev">{w.sev === 'major' ? L('Serious', 'গুরুতর') : L('Take care', 'সাবধান')}</span>
                      <span><b>{w.a}</b> + <b>{w.b}</b>: {L(w.en, w.bn)}</span>
                    </div>
                  ))}
                </div>
              )}

              {override !== null && (
                <div className="allergy">
                  {L('Allergy warning. To prescribe anyway, type the reason (it is recorded):', 'অ্যালার্জি সতর্কতা। তবুও দিতে চাইলে কারণ লিখুন (রেকর্ড থাকবে):')}
                  <input className="inp" style={{ display: 'block', width: '100%', marginTop: 6 }} value={override} onChange={(e) => setOverride(e.target.value)} />
                </div>
              )}

              <div className="form-row" style={{ marginTop: 14 }}>
                {!final && <button className="btn o" onClick={saveDraft}>{L('Save draft', 'ড্রাফট সেভ')}</button>}
                {!final && isDoctor && <button className="btn g" onClick={finalize}>✓ {L('Approve & send to patient', 'অনুমোদন ও রোগীকে পাঠান')}</button>}
                {final && amend === null && isDoctor && <button className="btn o" onClick={() => setAmend('')}>{L('Amend', 'সংশোধন')}</button>}
                {final && amend !== null && <>
                  <input style={{ flex: 1, minWidth: 160 }} placeholder={L('Reason for the change (required)', 'পরিবর্তনের কারণ (আবশ্যক)')} value={amend} onChange={(e) => setAmend(e.target.value)} />
                  <button className="btn g" onClick={saveAmend}>{L('Save amendment', 'সংশোধন সেভ')}</button>
                  <button className="btn o" onClick={() => { setAmend(null); setF(fromConsult(c)); setOverride(null); }}>{L('Cancel', 'বাতিল')}</button>
                </>}
                {c && <Link className="btn o" to={`/rx/${c.id}`}>🖨 {L('Print', 'প্রিন্ট')}</Link>}
                {final && c.dispensed && <span className="badge ok">{L('Dispensed by pharmacy', 'ফার্মেসি দিয়েছে')}</span>}
              </div>
              <p className="save-state" style={{ marginTop: 8 }}>
                {final ? L(`Approved by ${c.finalizedBy}. Changes need a reason and keep the earlier version.`, `অনুমোদন করেছেন ${c.finalizedBy}। পরিবর্তনে কারণ লাগে এবং আগের ভার্সন থেকে যায়।`)
                  : dirty ? L('Unsaved changes — saving automatically…', 'সেভ হয়নি — নিজে থেকে সেভ হচ্ছে…') : savedAt ? `${L('Draft saved', 'ড্রাফট সেভ হয়েছে')} ${clock(savedAt, L)}` : ''}
                {!final && !isDoctor && <> {L('Only the doctor’s own account can approve a prescription.', 'শুধু ডাক্তারের নিজের অ্যাকাউন্ট থেকে প্রেসক্রিপশন অনুমোদন করা যায়।')}</>}
              </p>
            </Panel>
            </div>
            <aside className="rx-preview">
              <div className="rx-preview-head"><b>{L('Live preview', 'লাইভ প্রিভিউ')}</b><Link className="btn o" to={c ? `/rx/${c.id}` : '#'} onClick={(e) => { if (!c) e.preventDefault(); }} aria-disabled={!c}>🖨 {L('Print', 'প্রিন্ট')}</Link></div>
              <div className="rx-preview-paper">
                <RxSheet draft={!final} c={{
                  ...f, rx: f.rx.filter((m) => m.name.trim()), id: c?.id || '—', at: c?.at || Date.now(), finalizedAt: c?.finalizedAt, finalizedBy: c?.finalizedBy, version: c?.version || 1,
                  followupDay: f.followupDays ? new Date(Date.now() + f.followupDays * 864e5).toISOString().slice(0, 10) : null,
                  hospital: s.hospital || { name: ['Nirog', 'নিরোগ'], address: ['', ''] },
                  doctor: { name: d.n, spec: d.s || ['', ''], room: d.room, degrees: d.degrees, desig: d.desig, reg: d.reg, chamber: d.chamber, phone: d.phone },
                  patient: { name: p.name, code: p.code, age: p.age, sex: p.sex },
                }} />
              </div>
            </aside>
          </div>
        )}

        {p && (
          <div className="grid-2">
            <Panel title={L('Order investigations', 'টেস্ট অর্ডার')}>
              <div className="pick">{Object.entries(TESTS).filter(([, t]) => t.active).map(([code]) => <button key={code} className="btn o" onClick={() => A.orderTest(d.id, code)}>🧪 {code}</button>)}</div>
              <p className="note">{L('The order goes straight to test billing and the lab worklist — nobody retypes it.', 'অর্ডার সরাসরি টেস্ট বিলিং ও ল্যাব ওয়ার্কলিস্টে চলে যায় — আবার টাইপ করতে হয় না।')}</p>
            </Panel>
            <Panel title={L('Earlier visits', 'আগের ভিজিট')}>
              {!cur.history.length && <p className="muted" style={{ fontSize: 13.5 }}>{L('First consultation on record.', 'এটাই প্রথম কনসালটেশন।')}</p>}
              <div className="timeline">{cur.history.map((h) => <div key={h.id}><time>{h.day}</time><span>{h.diagnosis || '—'} · {h.rx.join(', ') || '—'}</span><Link to={`/rx/${h.id}`}>{L('open', 'খুলুন')}</Link></div>)}</div>
            </Panel>
          </div>
        )}
      </div>
    </Page>
  );
}
