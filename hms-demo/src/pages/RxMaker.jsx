import { useState } from 'react';
import { useL, TESTS } from '../store.js';
import { DOSES, WHEN } from './RxSheet.jsx';

export const noRx = { name: '', dose: '1+0+1', when: 'after', days: 7, note: '' };
const FORMS = ['', 'Tab.', 'Cap.', 'Syr.', 'Inj.', 'Drops', 'Oint.', 'Susp.'];
const DAYS = [3, 5, 7, 10, 14, 30];
const formOf = (n) => FORMS.find((x) => x && n.startsWith(x + ' ')) || '';
const bare = (n) => { const f = formOf(n); return f ? n.slice(f.length + 1) : n; };

// Starting points only. The doctor edits every line before approving.
const STARTERS = [
  { name: 'Fever', rx: [['Tab. Paracetamol 500mg', '1+1+1', 'after', 3, 'জ্বর থাকলে']], advice: 'প্রচুর পানি ও তরল খাবার খান। বিশ্রাম নিন। ৩ দিনে জ্বর না কমলে আবার দেখা করুন।' },
  { name: 'Gastritis', rx: [['Cap. Omeprazole 20mg', '1+0+1', 'before', 14, ''], ['Tab. Antacid', '1+1+1', 'after', 7, 'চিবিয়ে খাবেন']], advice: 'ঝাল, তেল-মসলা ও ভাজা খাবার এড়িয়ে চলুন। অল্প অল্প করে বারবার খান।' },
  { name: 'Cold & allergy', rx: [['Tab. Fexofenadine 120mg', '0+0+1', 'after', 5, ''], ['Tab. Montelukast 10mg', '0+0+1', 'after', 7, '']], advice: 'ধুলা ও ঠান্ডা এড়িয়ে চলুন। কুসুম গরম পানি পান করুন।' },
  { name: 'Diarrhoea', rx: [['ORS (saline)', 'SOS', '', 3, 'প্রতিবার পাতলা পায়খানার পর এক গ্লাস']], advice: 'প্রচুর তরল খান। পায়খানায় রক্ত বা প্রস্রাব কমে গেলে সাথে সাথে যোগাযোগ করুন।' },
];
const ADVICE = ['প্রচুর পানি পান করুন', 'পর্যাপ্ত বিশ্রাম নিন', 'ওষুধ নিয়মিত খান', 'ঝাল ও ভাজা খাবার এড়িয়ে চলুন', 'সমস্যা বাড়লে সাথে সাথে যোগাযোগ করুন'];

const tplKey = (id) => `nirog-rx-tpl-${id}`;
function loadTpl(id) { try { return JSON.parse(localStorage.getItem(tplKey(id)) || '[]'); } catch { return []; } }
function saveTpl(id, list) { try { localStorage.setItem(tplKey(id), JSON.stringify(list)); } catch { /* storage blocked */ } }

/** Prescription maker: build the medicine list with taps, reuse templates, add investigations and advice. */
export default function RxMaker({ f, patch, editable, meds, doctorId, recent }) {
  const L = useL();
  const [q, setQ] = useState('');
  const [tplName, setTplName] = useState('');
  const [mine, setMine] = useState(() => loadTpl(doctorId));
  const list = f.rx.filter((m) => m.name.trim());
  const setRx = (i, o) => patch({ rx: f.rx.map((m, j) => (j === i ? { ...m, ...o } : m)) });
  const has = (name) => f.rx.some((m) => m.name.trim().toLowerCase() === name.trim().toLowerCase());
  const addMed = (name, extra = {}) => {
    const n = name.trim();
    if (!n || has(n)) return;
    const base = f.rx.filter((m) => m.name.trim());
    patch({ rx: [...base, { ...noRx, ...extra, name: n }] });
  };
  const move = (i, d) => { const a = [...f.rx]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; patch({ rx: a }); };
  const remove = (i) => patch({ rx: f.rx.length > 1 ? f.rx.filter((_, j) => j !== i) : [{ ...noRx }] });
  const setForm = (i, form) => { const n = bare(f.rx[i].name); setRx(i, { name: form ? `${form} ${n}` : n }); };
  const applyTpl = (t) => {
    const items = t.rx.map((r) => (Array.isArray(r) ? { name: r[0], dose: r[1], when: r[2], days: r[3], note: r[4] } : r));
    const base = f.rx.filter((m) => m.name.trim());
    const add = items.filter((m) => !has(m.name)).map((m) => ({ ...noRx, ...m }));
    patch({ rx: [...base, ...add], advice: f.advice.trim() ? f.advice : t.advice || '', invest: f.invest.trim() ? f.invest : t.invest || '' });
  };
  const addLine = (k, text) => patch({ [k]: f[k].includes(text) ? f[k] : (f[k].trim() ? `${f[k].trim()}\n` : '') + text });
  const saveMine = () => {
    const name = tplName.trim();
    if (!name || !list.length) return;
    const next = [...mine.filter((t) => t.name !== name), { name, rx: list, advice: f.advice, invest: f.invest }];
    setMine(next); saveTpl(doctorId, next); setTplName('');
  };
  const dropMine = (name) => { const next = mine.filter((t) => t.name !== name); setMine(next); saveTpl(doctorId, next); };
  const hits = q.trim().length >= 2 ? meds.filter((m) => (m.n + ' ' + (m.g || '')).toLowerCase().includes(q.trim().toLowerCase()) && !has(m.n)).slice(0, 6) : [];

  return (
    <div className="rxm">
      {editable && (
        <>
          <div className="rxm-label">{L('Templates', 'টেমপ্লেট')}</div>
          <div className="pick">
            {STARTERS.map((t) => <button key={t.name} className="btn o" onClick={() => applyTpl(t)}>{t.name}</button>)}
            {mine.map((t) => (
              <span key={t.name} className="rxm-mine"><button className="btn o" onClick={() => applyTpl(t)}>★ {t.name}</button><button className="rxm-x" aria-label={L('Remove template', 'টেমপ্লেট মুছুন')} onClick={() => dropMine(t.name)}>✕</button></span>
            ))}
          </div>

          <div className="rxm-label">{L('Add a medicine', 'ওষুধ যোগ করুন')}</div>
          <div className="rxm-add">
            <input className="inp" value={q} placeholder={L('Search the pharmacy list or type a name', 'ফার্মেসির তালিকা থেকে খুঁজুন বা নাম লিখুন')} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && q.trim()) { e.preventDefault(); addMed(hits[0]?.n || q); setQ(''); } }} />
            <button className="btn g" disabled={!q.trim()} onClick={() => { addMed(hits[0]?.n || q); setQ(''); }}>+ {L('Add', 'যোগ')}</button>
          </div>
          {(hits.length > 0 || recent.length > 0) && (
            <div className="pick" style={{ marginTop: 6 }}>
              {hits.map((m) => <button key={m.id} className="btn o on" onClick={() => { addMed(m.n); setQ(''); }}>+ {m.n}{m.g ? ` (${m.g})` : ''}</button>)}
              {!hits.length && recent.filter((n) => !has(n)).slice(0, 6).map((n) => <button key={n} className="btn o" onClick={() => addMed(n)} title={L('Used before for this patient', 'এই রোগীকে আগে দেওয়া হয়েছে')}>↺ {n}</button>)}
            </div>
          )}
        </>
      )}

      <ol className="rxm-list">
        {f.rx.map((m, i) => {
          if (!m.name.trim() && !editable) return null;
          return (
            <li key={i} className="rxm-med">
              <div className="rxm-top">
                <span className="rxm-n">{i + 1}</span>
                <input className="rxm-name" disabled={!editable} value={m.name} list="meds" placeholder={L('Medicine name', 'ওষুধের নাম')} onChange={(e) => setRx(i, { name: e.target.value })} />
                {editable && (
                  <span className="rxm-tools">
                    <select aria-label={L('Form', 'ধরন')} value={formOf(m.name)} onChange={(e) => setForm(i, e.target.value)}>{FORMS.map((x) => <option key={x} value={x}>{x || L('Form', 'ধরন')}</option>)}</select>
                    <button className="btn o" aria-label={L('Move up', 'উপরে')} onClick={() => move(i, -1)}>↑</button>
                    <button className="btn o" aria-label={L('Move down', 'নিচে')} onClick={() => move(i, 1)}>↓</button>
                    <button className="btn o" aria-label={L('Remove', 'মুছুন')} onClick={() => remove(i)}>✕</button>
                  </span>
                )}
              </div>
              <div className="rxm-row">
                <span className="rxm-k">{L('Dose', 'ডোজ')}</span>
                <div className="pick">{[...new Set([...DOSES, m.dose])].map((x) => <button key={x} disabled={!editable} className={`btn o${m.dose === x ? ' on' : ''}`} onClick={() => setRx(i, { dose: x })}>{x}</button>)}</div>
              </div>
              <div className="rxm-row">
                <span className="rxm-k">{L('When', 'কখন')}</span>
                <div className="pick">{Object.entries(WHEN).map(([k, v]) => <button key={k} disabled={!editable} className={`btn o${m.when === k ? ' on' : ''}`} onClick={() => setRx(i, { when: k })}>{L.p(v)}</button>)}</div>
              </div>
              <div className="rxm-row">
                <span className="rxm-k">{L('Days', 'দিন')}</span>
                <div className="pick">
                  {DAYS.map((n) => <button key={n} disabled={!editable} className={`btn o${+m.days === n ? ' on' : ''}`} onClick={() => setRx(i, { days: n })}>{n}</button>)}
                  <input type="number" min="0" className="rxm-days" aria-label={L('Days', 'দিন')} disabled={!editable} value={m.days} onChange={(e) => setRx(i, { days: e.target.value })} />
                </div>
              </div>
              <input className="rxm-note" disabled={!editable} value={m.note} placeholder={L('Instruction for the patient (optional)', 'রোগীর জন্য নির্দেশ (ঐচ্ছিক)')} onChange={(e) => setRx(i, { note: e.target.value })} />
            </li>
          );
        })}
      </ol>

      <div className="rxm-label">{L('Investigations advised', 'পরামর্শকৃত পরীক্ষা')}</div>
      <textarea className="area" rows={2} disabled={!editable} value={f.invest} placeholder={L('One per line. Printed on the prescription.', 'প্রতি লাইনে একটি। প্রেসক্রিপশনে ছাপা হবে।')} onChange={(e) => patch({ invest: e.target.value })} />
      {editable && (
        <div className="pick" style={{ marginTop: 6 }}>
          {Object.entries(TESTS).filter(([, t]) => t.active).map(([code, t]) => <button key={code} className="btn o" onClick={() => addLine('invest', t.name || code)}>+ {t.name || code}</button>)}
        </div>
      )}

      {editable && (
        <>
          <div className="rxm-label">{L('Quick advice', 'দ্রুত উপদেশ')}</div>
          <div className="pick">{ADVICE.map((a) => <button key={a} className="btn o" onClick={() => addLine('advice', a)}>+ {a}</button>)}</div>
          <div className="rxm-save">
            <input className="inp" value={tplName} placeholder={L('Save this prescription as my template', 'এই প্রেসক্রিপশন আমার টেমপ্লেট হিসেবে সেভ করুন')} onChange={(e) => setTplName(e.target.value)} />
            <button className="btn o" disabled={!tplName.trim() || !list.length} onClick={saveMine}>★ {L('Save template', 'টেমপ্লেট সেভ')}</button>
          </div>
        </>
      )}
    </div>
  );
}
