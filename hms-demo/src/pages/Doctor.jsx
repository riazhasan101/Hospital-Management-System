import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { A, useStore, useL, TESTS, clock } from '../store.js';
import { Page, Panel } from './ui.jsx';
import { DOSES, WHEN, rxDate } from './RxSheet.jsx';
import { applySpeech, useSpeech, SECTIONS } from '../voice.js';
import Icon from '../icons.jsx';
import HealthSummary from './HealthSummary.jsx';

export { DOSES, WHEN } from './RxSheet.jsx';
const blankMed = { name: '', dose: '1+0+1', when: 'after', days: 7, cont: false, note: '' };
const FIELDS = ['complaint', 'history', 'exam', 'diagnosis', 'invest', 'advice'];
const SEC_LABEL = { complaint: ['Symptoms', 'সমস্যা'], history: ['History', 'ইতিহাস'], exam: ['Examination', 'পরীক্ষা'], diagnosis: ['Diagnosis', 'রোগ নির্ণয়'], invest: ['Tests', 'টেস্ট'], rx: ['Medicines', 'ওষুধ'], advice: ['Advice', 'উপদেশ'], followup: ['Follow-up', 'ফলো-আপ'] };
const DURATIONS = [[1, '1 day', '১ দিন'], [2, '2 days', '২ দিন'], [3, '3 days', '৩ দিন'], [5, '5 days', '৫ দিন'], [7, '7 days', '৭ দিন'], [15, '15 days', '১৫ দিন'], [30, '1 month', '১ মাস'], [180, '6 months', '৬ মাস'], [365, '1 year', '১ বছর']];
const DUR_END = /\s+(?:[\d০-৯]+\s*(?:days?|months?|years?|দিন|মাস|বছর)|for\s+[\d০-৯]+\s*\w+)$/i;
const VITALS = [['bp', 'BP', '120/80'], ['pulse', 'Pulse', '/min'], ['temp', 'Temp °F', '98.6'], ['weight', 'Weight kg', ''], ['spo2', 'SpO₂ %', ''], ['rbs', 'RBS', 'mmol/L']];
const FOLLOW = [[7, '7 days', '৭ দিন'], [15, '15 days', '১৫ দিন'], [30, '1 month', '১ মাস'], [90, '3 months', '৩ মাস']];
const daysBetween = (a, b) => (a && b ? Math.round((new Date(b) - new Date(a)) / 864e5) : 0);
const addDays = (iso, n) => { const d = new Date((iso || new Date().toISOString().slice(0, 10)) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const lines = (t) => t.split('\n').map((x) => x.trim()).filter(Boolean);

/** The last vitals the nurse or desk took, as the prescription's vitals until the doctor changes them. */
function vitalsFrom(v) {
  if (!v) return {};
  const o = { bp: v.bpSys ? `${v.bpSys}/${v.bpDia ?? ''}`.replace(/\/$/, '') : '', pulse: v.pulse, temp: v.temp, weight: v.weight, spo2: v.spo2 };
  return Object.fromEntries(Object.entries(o).filter(([, x]) => x !== null && x !== undefined && x !== '').map(([k, x]) => [k, String(x)]));
}
const fromConsult = (c, lastVitals) => {
  const base = Object.fromEntries(FIELDS.map((k) => [k, c?.[k] || '']));
  const vit = c?.vitals && Object.keys(c.vitals).length ? c.vitals : vitalsFrom(lastVitals);
  return { ...base, rx: c?.rx?.length ? c.rx.map((m) => ({ ...blankMed, ...m })) : [], vitals: vit, followupDays: c ? daysBetween(c.day, c.followupDay) : 0, lang: c?.lang || 'bn' };
};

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

/** True while the browser has a network connection; voice typing needs it, everything else works without. */
function useOnline() {
  const [on, setOn] = useState(() => navigator.onLine);
  useEffect(() => {
    const up = () => setOn(true); const down = () => setOn(false);
    window.addEventListener('online', up); window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  return on;
}

/** Pick lines from the doctor's list (symptoms, tests, diagnoses, advice) or type a new one. Works without internet. */
function Picker({ items, value, lang, onAdd }) {
  const L = useL();
  const [q, setQ] = useState('');
  const have = new Set(lines(value).map((t) => t.replace(DUR_END, '').toLowerCase()));
  const label = (x) => (lang === 'bn' && x.nameBn) || x.name;
  const term = q.trim().toLowerCase();
  const shown = items.filter((x) => !have.has(label(x).toLowerCase()) && (!term || `${x.name} ${x.nameBn || ''}`.toLowerCase().includes(term))).slice(0, term ? 14 : 12);
  const add = (t) => { if (t.trim()) onAdd(t.trim()); setQ(''); };
  return (
    <div className="picker">
      <input className="inp" value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Search the list or type, Enter to add', 'তালিকা থেকে খুঁজুন বা লিখুন, Enter চাপুন')}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(term && shown[0] ? label(shown[0]) : q); } }} />
      <div className="quick">
        {shown.map((x) => <button key={x.id} onClick={() => add(label(x))} title={x.nameBn && lang !== 'bn' ? x.nameBn : x.name}>+ {label(x)}</button>)}
        {term && !shown.some((x) => label(x).toLowerCase() === term) && <button className="new" onClick={() => add(q)}>+ {L('Write', 'লিখুন')}: “{q.trim()}”</button>}
      </div>
    </div>
  );
}

/** One medicine row on the ℞ side. */
function MedRow({ m, i, set, remove, move, ro }) {
  const L = useL();
  return (
    <div className="med-row">
      <span className="med-n">{L.n(i + 1)}.</span>
      <input className="med-name" list="med-list" value={m.name} disabled={ro} onChange={(e) => set({ name: e.target.value })} placeholder={L('Medicine name', 'ওষুধের নাম')} />
      <input className="med-dose" list="dose-list" value={m.dose} disabled={ro} onChange={(e) => set({ dose: e.target.value })} aria-label={L('Dose', 'ডোজ')} />
      <select value={m.when} disabled={ro} onChange={(e) => set({ when: e.target.value })} aria-label={L('When', 'কখন')}>
        {Object.entries(WHEN).map(([k, v]) => <option key={k} value={k}>{L.p(v)}</option>)}
      </select>
      <label className="med-days"><input type="number" min="0" max="365" value={m.days || ''} disabled={ro || m.cont} onChange={(e) => set({ days: Number(e.target.value) })} aria-label={L('Days', 'দিন')} />{L('d', 'দিন')}</label>
      <label className="med-cont" title={L('Continue (no end date)', 'চলবে (শেষ তারিখ নেই)')}><input type="checkbox" checked={!!m.cont} disabled={ro} onChange={(e) => set({ cont: e.target.checked })} />{L('cont.', 'চলবে')}</label>
      <input className="med-note" value={m.note} disabled={ro} onChange={(e) => set({ note: e.target.value })} placeholder={L('Note (optional)', 'নোট (ঐচ্ছিক)')} />
      {!ro && <span className="med-tools"><button className="icon-btn" onClick={() => move(-1)} aria-label={L('Up', 'উপরে')}>↑</button><button className="icon-btn" onClick={remove} aria-label={L('Remove', 'বাদ দিন')}>✕</button></span>}
    </div>
  );
}

function Area({ label, value, onChange, ro, rows = 3, active, onFocus, children }) {
  return (
    <div className={`rx-field${active ? ' listening' : ''}`}>
      <div className="rx-field-head"><b>{label}</b>{children}</div>
      <textarea className="area" rows={rows} value={value} disabled={ro} onChange={(e) => onChange(e.target.value)} onFocus={onFocus} />
    </div>
  );
}

/** Prints from a hidden frame, so the doctor stays on this page. Paper size and pad come from the print page's settings. */
function printRx(id) {
  document.getElementById('rx-print-frame')?.remove();
  const fr = document.createElement('iframe');
  fr.id = 'rx-print-frame';
  fr.title = 'print';
  fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  fr.src = `/rx/${id}?print=1`;
  fr.onload = () => fr.contentWindow?.addEventListener('afterprint', () => setTimeout(() => fr.remove(), 300));
  document.body.appendChild(fr);
}

/** Consultation for the patient now in the chamber: symptoms, examination and tests on the left, ℞ on the right, voice on top. */
export default function Doctor() {
  const s = useStore();
  const L = useL();
  const d = s.doctors.find((x) => x.id === s.user.doctorId) || s.doctors[0];
  const cur = d ? s.consults[d.id] : null;
  const c = cur?.consult;
  const key = d ? `${d.id}:${d.c}:${c?.status === 'final' ? 'f' + c.version : 'd'}` : '';
  const [f, setF] = useState(() => fromConsult(c, cur?.vitals));
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState(0);
  const [amend, setAmend] = useState(null);     // reason text while amending a final consultation
  const [override, setOverride] = useState(null); // allergy override reason once the server has warned
  const [vitTouched, setVitTouched] = useState(false);
  const form = useRef(f); form.current = f;
  const [section, setSectionState] = useState('complaint');   // where dictation goes now
  const secRef = useRef('complaint');
  const setSection = (k) => { secRef.current = k; setSectionState(k); };
  const [vlang, setVlang] = useState(L.lang);
  const [heard, setHeard] = useState([]);
  const [warns, setWarns] = useState([]);
  const [addName, setAddName] = useState('');
  const [showSum, setShowSum] = useState(false);
  const [sum, setSum] = useState(null);
  const online = useOnline();
  const pid = cur?.patient?.id;
  useEffect(() => { let on = true; setSum(null); if (pid && showSum) A.summary(pid).then((x) => on && setSum(x)); return () => { on = false; }; }, [pid, showSum]);

  useEffect(() => { setF(fromConsult(c, cur?.vitals)); setDirty(false); setAmend(null); setOverride(null); setVitTouched(false); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const final = c?.status === 'final';
  const editable = !!cur && (!final || amend !== null);
  const ro = !editable;
  const isDoctor = s.role === 'doc';

  const payload = () => ({ doc: d.id, ...form.current, rx: form.current.rx.filter((m) => m.name.trim()) });
  async function saveDraft() {
    if (!cur || final) return true;
    const ok = await A.consultSave(payload());
    if (ok) { setDirty(false); setSavedAt(Date.now()); }
    return !!ok;
  }
  // autosave a moment after the last change
  useEffect(() => {
    if (!dirty || final || !cur) return undefined;
    const h = setTimeout(saveDraft, 1500);
    return () => clearTimeout(h);
  }, [f, dirty, final]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (o) => { setF((x) => ({ ...x, ...o })); setDirty(true); };

  // Voice: the browser writes down what the doctor says; voice.js puts each sentence in its part of the prescription.
  // It only writes what was said, never suggests a diagnosis or a medicine.
  const meds = useMemo(() => s.med.filter((m) => m.active !== false).map((m) => ({ id: m.id, name: m.n, generic: m.g || '' })), [s.med]);
  const hear = (t) => {
    const now = form.current;
    if (!editable) return;
    setHeard((h) => [...h.slice(-5), t]);
    const r = applySpeech(t, now, secRef.current, meds, s.today);
    const o = { ...r.patch };
    if (o.followupDay) { o.followupDays = Math.max(0, daysBetween(s.today, o.followupDay)); delete o.followupDay; }
    if (o.rx) o.rx = o.rx.map((m) => ({ ...blankMed, ...m }));
    if (Object.keys(o).length) { form.current = { ...now, ...o }; patch(o); }
    setSection(r.section);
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

  /** Vitals typed on the prescription also go into the patient's vitals record (graphs, health summary). */
  async function keepVitals() {
    const v = form.current.vitals || {};
    if (!vitTouched || !pid) return;
    const [sys, dia] = String(v.bp || '').split('/').map((x) => x.trim());
    const o = { bpSys: sys, bpDia: dia, pulse: v.pulse, temp: v.temp, weight: v.weight, spo2: v.spo2 };
    const any = Object.fromEntries(Object.entries(o).filter(([, x]) => x && !Number.isNaN(Number(x))));
    if (Object.keys(any).length) await A.vitalsAdd({ patient: pid, ...any });
    setVitTouched(false);
  }
  async function finalize() {
    if (!(await saveDraft())) return;
    const r = await A.consultFinalize(d.id, override || '');
    if (!r.ok && r.status === 409) { setOverride(override ?? ''); return; }
    if (r.ok) { await keepVitals(); A.say('Prescription approved. Ready to print.', 'প্রেসক্রিপশন অনুমোদিত। এখন প্রিন্ট করুন।', true); }
  }
  async function saveAmend() {
    const { doc: _doc, ...fields } = payload();
    const r = await A.consultAmend({ id: c.id, reason: amend, ...fields, allergyOverride: override || '' });
    if (!r.ok && r.status === 409) { setOverride(override ?? ''); return; }
    if (r.ok) await keepVitals();
  }
  async function preview() {
    if (!final && dirty) await saveDraft();
    if (c) window.open('/rx/' + c.id, '_blank');
  }
  async function saveTemplate() {
    const list = f.rx.filter((m) => m.name.trim());
    if (!list.length) { A.say('Add a medicine first', 'আগে ওষুধ যোগ করুন'); return; }
    const name = window.prompt(L('Name of the template (for example: Fever, Gastritis)', 'টেমপ্লেটের নাম (যেমন: জ্বর, গ্যাস্ট্রিক)'));
    if (!name?.trim()) return;
    if (await A.rxTemplateSave({ name: name.trim(), data: { rx: list, diagnosis: f.diagnosis, invest: f.invest, advice: f.advice } })) A.say('Template saved', 'টেমপ্লেট সেভ হয়েছে', true);
  }

  if (!d) return <p className="muted">{L('No doctor is linked to this account yet.', 'এই অ্যাকাউন্টের সাথে এখনো কোনো ডাক্তার যুক্ত নেই।')}</p>;
  const p = cur?.patient;
  const rx = f.rx;
  const setMed = (i, o) => patch({ rx: rx.map((m, j) => (j === i ? { ...m, ...o } : m)) });
  const addMed = (name) => {
    const n = name.trim(); if (!n || rx.some((m) => m.name.toLowerCase() === n.toLowerCase())) return;
    const hit = meds.find((x) => x.name.toLowerCase() === n.toLowerCase());
    patch({ rx: [...rx, { ...blankMed, name: hit ? hit.name : n }] });
    setAddName('');
  };
  const recent = [...new Set((cur?.history || []).flatMap((h) => h.rx))];
  const term = addName.trim().toLowerCase();
  const suggestions = term
    ? meds.filter((m) => `${m.name} ${m.generic}`.toLowerCase().includes(term)).slice(0, 10)
    : [...recent.map((n, i) => ({ id: 'r' + i, name: n, generic: L('used before for this patient', 'এই রোগীকে আগে দেওয়া') })), ...meds].slice(0, 12);
  const addLine = (k, t) => { if (!lines(f[k]).includes(t)) patch({ [k]: f[k] ? `${f[k].replace(/\s+$/, '')}\n${t}` : t }); };
  const cat = (k) => (s.catalog?.[k] || []).filter((x) => x.active);
  const testItems = (() => {
    const seen = new Set(cat('test').map((x) => x.name.toLowerCase()));
    const lab = Object.entries(TESTS).filter(([, t]) => t.active).map(([code, t]) => ({ id: 'lab-' + code, name: t.name || code, nameBn: '' })).filter((x) => !seen.has(x.name.toLowerCase()));
    return [...lab, ...cat('test')];
  })();
  const setDuration = (dur) => {   // the duration applies to the last symptom line
    const ls = f.complaint.replace(/\s+$/, '').split('\n');
    if (!ls[ls.length - 1].trim()) return;
    ls[ls.length - 1] = `${ls[ls.length - 1].replace(DUR_END, '')} ${f.lang === 'en' ? dur[1] : dur[2]}`;
    patch({ complaint: ls.join('\n') });
  };
  const applyTemplate = (t) => {
    const x = t.data || {};
    const merged = rx.filter((m) => m.name.trim());
    for (const m of x.rx || []) if (!merged.some((y) => y.name.toLowerCase() === m.name.toLowerCase())) merged.push({ ...blankMed, ...m });
    patch({ rx: merged, ...Object.fromEntries(['complaint', 'exam', 'diagnosis', 'invest', 'advice'].filter((k) => x[k]).map((k) => [k, f[k] ? `${f[k]}\n${x[k]}` : x[k]])) });
  };
  const copyFrom = (old) => patch({ rx: old.rx.map((m) => ({ ...blankMed, ...m })), advice: f.advice || old.advice, invest: f.invest || old.invest, diagnosis: f.diagnosis || old.diagnosis });
  const sec = (k) => ({ active: speech.on && section === k, onFocus: () => setSection(k) });
  const followDay = f.followupDays ? addDays(s.today, f.followupDays) : '';
  const templates = (s.rxTemplates || []).filter((t) => t.active);
  const previous = cur?.previous || [];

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
            <div className="form-row">
              {d.curVideo && <a className="btn" href={d.curVideo} target="_blank" rel="noreferrer">🎥 {L('Start video call', 'ভিডিও কল শুরু')}</a>}
              {p && <button className={`btn o${showSum ? ' on' : ''}`} onClick={() => setShowSum(!showSum)} aria-pressed={showSum}>🩺 {L('Health summary', 'স্বাস্থ্য সারাংশ')}</button>}
              <Link className="btn o" to="/rx/sample">{L('Sample prescription', 'নমুনা প্রেসক্রিপশন')}</Link>
              <button className="btn g" onClick={async () => { if (dirty) await saveDraft(); A.next(d.id); }}>{L('Next patient', 'পরের রোগী')} ▶</button>
            </div>
          </div>
          {(p?.allergies || p?.chronic) && (
            <div className="form-row" style={{ marginTop: 8 }}>
              {p.allergies && <div className="allergy" style={{ margin: 0 }}>⚠ {L('Allergy', 'অ্যালার্জি')}: {p.allergies}</div>}
              {p.chronic && <span className="badge warn">{L('Long-term', 'দীর্ঘমেয়াদি')}: {p.chronic}</span>}
            </div>
          )}
          {p && <p style={{ fontSize: 13.5, marginTop: 8 }}><VitalsLine v={cur.vitals} /></p>}
          {d.videoNos?.length > 0 && <p className="note">🎥 {L('Video serials today', 'আজকের ভিডিও সিরিয়াল')}: {d.videoNos.map((n) => L.n(n)).join(', ')}</p>}
        </Panel>

        {p && showSum && (
          <Panel title={L('Health summary: everything on record', 'স্বাস্থ্য সারাংশ: রেকর্ডের সবকিছু')} right={<button className="btn o" onClick={() => setShowSum(false)}>{L('Hide', 'লুকান')}</button>}>
            {sum ? <HealthSummary data={sum} /> : <p className="muted">{L('Loading…', 'লোড হচ্ছে…')}</p>}
          </Panel>
        )}

        {p && (
          <div className="rx-edit">
            <datalist id="med-list">{meds.map((m) => <option key={m.id} value={m.name}>{m.generic}</option>)}</datalist>
            <datalist id="dose-list">{DOSES.map((x) => <option key={x} value={x} />)}</datalist>

            <div className="rx-bar">
              {!editable ? (
                <span className={`badge ${final ? 'ok' : 'warn'}`}>{final ? L(`Approved · v${c.version}`, `অনুমোদিত · v${L.n(c.version)}`) : L('Draft', 'ড্রাফট')}</span>
              ) : !online ? (
                <span className="offline-note"><b>{L('Offline', 'অফলাইন')}</b> {L('Voice needs internet. Pick from the lists below and type the rest.', 'ভয়েসের জন্য ইন্টারনেট লাগে। নিচের তালিকা থেকে বেছে নিন, বাকিটা লিখুন।')}</span>
              ) : speech.supported ? (
                <div className="voice">
                  <button className={`mic${speech.on ? ' on' : ''}`} onClick={speech.toggle} aria-pressed={speech.on}>
                    <Icon name="mic" />{speech.on ? L('Listening… tap to stop', 'শুনছি… থামাতে চাপুন') : L('Speak prescription', 'বলে প্রেসক্রিপশন লিখুন')}
                  </button>
                  <div className="segbtn" role="group" aria-label={L('Voice language', 'ভয়েসের ভাষা')}>
                    <button className={vlang === 'bn' ? 'on' : ''} onClick={() => setVlang('bn')}>বাংলা</button>
                    <button className={vlang === 'en' ? 'on' : ''} onClick={() => setVlang('en')}>English</button>
                  </div>
                  {speech.on && (
                    <div className="voice-secs">
                      {SECTIONS.map(([k]) => <button key={k} className={section === k ? 'on' : ''} onClick={() => setSection(k)}>{L.p(SEC_LABEL[k])}</button>)}
                    </div>
                  )}
                </div>
              ) : <span className="note" style={{ margin: 0 }}>{L('Voice typing needs Chrome or Edge. The lists and typing work everywhere.', 'ভয়েস টাইপিংয়ের জন্য Chrome বা Edge লাগবে। তালিকা ও টাইপ সব জায়গায় চলে।')}</span>}
              <div className="form-row rx-actions">
                {editable && templates.length > 0 && (
                  <select className="inp" value="" onChange={(e) => { const t = templates.find((x) => x.id === Number(e.target.value)); if (t) applyTemplate(t); }}>
                    <option value="">{L('Template…', 'টেমপ্লেট…')}</option>
                    {templates.map((t) => <option key={t.id} value={t.id}>{t.doc ? '★ ' : ''}{t.name}</option>)}
                  </select>
                )}
                {editable && previous.length > 0 && (
                  <select className="inp" value="" onChange={(e) => { const o = previous.find((x) => x.id === Number(e.target.value)); if (o) copyFrom(o); }}>
                    <option value="">{L('Repeat old Rx…', 'আগের Rx কপি…')}</option>
                    {previous.map((o) => <option key={o.id} value={o.id}>{rxDate(o.at)} · {o.diagnosis || o.rx.map((m) => m.name).join(', ').slice(0, 40)}</option>)}
                  </select>
                )}
                <div className="segbtn" role="group" aria-label={L('Prescription language', 'প্রেসক্রিপশনের ভাষা')} title={L('Language of the dose lines on paper', 'কাগজে ডোজের ভাষা')}>
                  <button className={f.lang === 'bn' ? 'on' : ''} disabled={ro} onClick={() => patch({ lang: 'bn' })}>Rx বাংলা</button>
                  <button className={f.lang === 'en' ? 'on' : ''} disabled={ro} onClick={() => patch({ lang: 'en' })}>Rx English</button>
                </div>
              </div>
            </div>
            {speech.on && (
              <div className="voice-live">
                <b>{L('Now writing in', 'এখন লেখা হচ্ছে')}: {L.p(SEC_LABEL[section])}</b>
                <span>{heard.slice(-2).join(' · ')} <i>{speech.interim}</i></span>
                <small>{L('Say a heading to switch: "symptoms", "tests", "medicine", "advice", "follow up 7 days". Say "next" between medicines.', 'অংশ বদলাতে বলুন: "সমস্যা", "টেস্ট", "ওষুধ", "উপদেশ", "ফলো আপ ৭ দিন"। দুই ওষুধের মাঝে বলুন "তারপর"।')}</small>
              </div>
            )}
            {speech.error && <div className="allergy">{speech.error === 'mic' ? L('Microphone permission is blocked. Allow it from the address bar.', 'মাইক্রোফোনের অনুমতি বন্ধ। অ্যাড্রেস বার থেকে অনুমতি দিন।') : L('Voice needs an internet connection. You can still type or pick from the lists.', 'ভয়েসের জন্য ইন্টারনেট লাগে। টাইপ করে বা তালিকা থেকে বেছে লেখা যাবে।')}</div>}

            <div className="rx-cols">
              <div className="rx-col-left">
                <div className="rx-field">
                  <div className="rx-field-head"><b>{L('Vitals', 'ভাইটালস')}</b>{cur.vitals && !c?.vitals && <span className="muted" style={{ fontSize: 12 }}>{L('from the last reading', 'শেষ মাপ থেকে')}</span>}</div>
                  <div className="rxv">
                    {VITALS.map(([k, label, ph]) => (
                      <label key={k} className="rxv-in"><span>{label}</span><input value={f.vitals[k] || ''} placeholder={ph} disabled={ro} onChange={(e) => { setVitTouched(true); patch({ vitals: { ...f.vitals, [k]: e.target.value } }); }} /></label>
                    ))}
                  </div>
                </div>
                <Area label={L('Symptoms (C/C)', 'সমস্যা (C/C)')} value={f.complaint} onChange={(v) => patch({ complaint: v })} ro={ro} rows={4} {...sec('complaint')}>
                  {!ro && <>
                    <Picker items={cat('symptom')} value={f.complaint} lang={f.lang} onAdd={(t) => addLine('complaint', t)} />
                    {f.complaint.trim() && <div className="quick dur"><span>{L('For', 'কতদিন')}:</span>{DURATIONS.map((x) => <button key={x[0]} onClick={() => setDuration(x)}>{L(x[1], x[2])}</button>)}</div>}
                  </>}
                </Area>
                <Area label={L('History', 'ইতিহাস')} value={f.history} onChange={(v) => patch({ history: v })} ro={ro} rows={2} {...sec('history')} />
                <Area label={L('Examination (O/E)', 'পরীক্ষা (O/E)')} value={f.exam} onChange={(v) => patch({ exam: v })} ro={ro} rows={2} {...sec('exam')} />
                <Area label={L('Diagnosis', 'রোগ নির্ণয়')} value={f.diagnosis} onChange={(v) => patch({ diagnosis: v })} ro={ro} rows={2} {...sec('diagnosis')}>
                  {!ro && <Picker items={cat('diagnosis')} value={f.diagnosis} lang={f.lang} onAdd={(t) => addLine('diagnosis', t)} />}
                </Area>
                <Area label={L('Tests (Investigations)', 'টেস্ট (Investigation)')} value={f.invest} onChange={(v) => patch({ invest: v })} ro={ro} rows={4} {...sec('invest')}>
                  {!ro && <Picker items={testItems} value={f.invest} lang="en" onAdd={(t) => addLine('invest', t)} />}
                </Area>
              </div>

              <div className="rx-col-right">
                <div className={`rx-field${speech.on && section === 'rx' ? ' listening' : ''}`}>
                  <div className="rx-field-head"><b className="rx-big">℞</b><span className="muted">{L(`${rx.filter((m) => m.name).length} medicines`, `${L.n(rx.filter((m) => m.name).length)}টি ওষুধ`)}</span></div>
                  {rx.map((m, i) => (
                    <MedRow key={i} m={m} i={i} ro={ro} set={(o) => setMed(i, o)} remove={() => patch({ rx: rx.filter((_, j) => j !== i) })}
                      move={(dd) => { const a = [...rx]; const j = i + dd; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; patch({ rx: a }); }} />
                  ))}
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
                  {!ro && (
                    <div className="med-add">
                      <input className="inp" value={addName} onChange={(e) => setAddName(e.target.value)} onFocus={() => setSection('rx')}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addMed(term && suggestions[0] ? suggestions[0].name : addName); } }}
                        placeholder={L('Add medicine: type a brand or generic, Enter to add', 'ওষুধ যোগ: ব্র্যান্ড বা জেনেরিক লিখে Enter')} />
                      <div className="quick">{suggestions.filter((m) => !rx.some((x) => x.name === m.name)).map((m) => <button key={m.id} onClick={() => addMed(m.name)} title={m.generic}>{String(m.id).startsWith('r') ? '↺' : '+'} {m.name}</button>)}</div>
                    </div>
                  )}
                </div>
                <Area label={L('Advice', 'উপদেশ')} value={f.advice} onChange={(v) => patch({ advice: v })} ro={ro} rows={4} {...sec('advice')}>
                  {!ro && <Picker items={cat('advice')} value={f.advice} lang={f.lang} onAdd={(t) => addLine('advice', t)} />}
                </Area>
                <div className="rx-field">
                  <div className="rx-field-head"><b>{L('Next visit', 'পরবর্তী সাক্ষাৎ')}</b></div>
                  <div className="form-row">
                    {FOLLOW.map(([n, en, bn]) => (
                      <button key={n} className={`btn o${f.followupDays === n ? ' on' : ''}`} disabled={ro} onClick={() => patch({ followupDays: n })}>{L(en, bn)}</button>
                    ))}
                    <input type="date" className="inp" value={followDay} min={addDays(s.today, 1)} disabled={ro} onChange={(e) => patch({ followupDays: e.target.value ? Math.max(0, daysBetween(s.today, e.target.value)) : 0 })} />
                    {f.followupDays > 0 && !ro && <button className="btn o" onClick={() => patch({ followupDays: 0 })}>{L('None', 'নেই')}</button>}
                  </div>
                </div>
              </div>
            </div>

            {override !== null && (
              <div className="allergy">
                {L('Allergy warning. To prescribe anyway, type the reason (it is recorded):', 'অ্যালার্জি সতর্কতা। তবুও দিতে চাইলে কারণ লিখুন (রেকর্ড থাকবে):')}
                <input className="inp" style={{ display: 'block', width: '100%', marginTop: 6 }} value={override} onChange={(e) => setOverride(e.target.value)} />
              </div>
            )}

            <div className="rx-footbar">
              {!final && <>
                {isDoctor && <button className="btn lg g" onClick={finalize}>✓ {L('Approve & send to patient', 'অনুমোদন ও রোগীকে পাঠান')}</button>}
                <button className="btn lg o" onClick={preview} disabled={!c}><Icon name="print" />{L('Preview', 'প্রিভিউ')}</button>
                <button className="btn o" onClick={saveDraft}>{L('Save draft', 'ড্রাফট সেভ')}</button>
              </>}
              {final && amend === null && <>
                <button className="btn lg" onClick={() => printRx(c.id)}><Icon name="print" />{L('Print', 'প্রিন্ট')}</button>
                <button className="btn o" onClick={preview}>{L('Preview / paper size', 'প্রিভিউ / কাগজের মাপ')}</button>
                {d.l > d.c && <button className="btn lg g" onClick={() => A.next(d.id)}>{L('Next patient', 'পরের রোগী')} →</button>}
                {isDoctor && <button className="btn o" onClick={() => setAmend('')}>{L('Amend', 'সংশোধন')}</button>}
                {c.dispensed && <span className="badge ok">{L('Dispensed by pharmacy', 'ফার্মেসি দিয়েছে')}</span>}
              </>}
              {final && amend !== null && <>
                <input className="inp" style={{ flex: 1, minWidth: 160 }} placeholder={L('Reason for the change (required)', 'পরিবর্তনের কারণ (আবশ্যক)')} value={amend} onChange={(e) => setAmend(e.target.value)} />
                <button className="btn lg g" onClick={saveAmend}>{L('Save amendment', 'সংশোধন সেভ')}</button>
                <button className="btn o" onClick={() => { setAmend(null); setF(fromConsult(c, cur?.vitals)); setOverride(null); }}>{L('Cancel', 'বাতিল')}</button>
              </>}
              {editable && <button className="btn o" onClick={saveTemplate}>★ {L('Save as template', 'টেমপ্লেট হিসেবে সেভ')}</button>}
              <span className="save-state" style={{ margin: 0 }}>
                {final ? L(`Approved by ${c.finalizedBy}`, `অনুমোদন করেছেন ${c.finalizedBy}`)
                  : dirty ? L('Saving…', 'সেভ হচ্ছে…') : savedAt ? `${L('Draft saved', 'ড্রাফট সেভ হয়েছে')} ${clock(savedAt, L)}` : ''}
                {!final && !isDoctor && <> {L('Only the doctor’s own account can approve a prescription.', 'শুধু ডাক্তারের নিজের অ্যাকাউন্ট থেকে প্রেসক্রিপশন অনুমোদন করা যায়।')}</>}
              </span>
            </div>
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
