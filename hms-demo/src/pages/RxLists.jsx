import { useState } from 'react';
import { A, useStore, useL } from '../store.js';
import { Page, Panel } from './ui.jsx';

const LIST_KINDS = [['symptom', 'Symptoms', 'সমস্যা'], ['test', 'Tests', 'টেস্ট'], ['diagnosis', 'Diagnoses', 'রোগ নির্ণয়'], ['advice', 'Advice', 'উপদেশ']];

/** The pick lists used to write a prescription without voice (offline). Items are switched off, never deleted. */
function Lists() {
  const s = useStore();
  const L = useL();
  const [kind, setKind] = useState('symptom');
  const [f, setF] = useState({ name: '', nameBn: '' });
  const [edit, setEdit] = useState(null);
  const [q, setQ] = useState('');
  const all = s.catalog?.[kind] || [];
  const term = q.trim().toLowerCase();
  const list = term ? all.filter((x) => `${x.name} ${x.nameBn}`.toLowerCase().includes(term)) : all;
  const bnToo = kind !== 'test' && kind !== 'diagnosis';
  async function add() { if (await A.catalogSave({ kind, ...f })) setF({ name: '', nameBn: '' }); }
  async function save() { if (await A.catalogSave({ kind, ...edit })) setEdit(null); }
  return (
    <Panel title={L('Lists for writing a prescription', 'প্রেসক্রিপশন লেখার তালিকা')}>
      <p className="note" style={{ marginTop: 0 }}>{L('Without internet the prescription is written by picking from these lists. Items used most come first; new tests and diagnoses that are written are added by themselves.',
        'ইন্টারনেট ছাড়া এই তালিকা থেকে বেছে প্রেসক্রিপশন লেখা হয়। বেশি ব্যবহার করা জিনিস আগে আসে; নতুন টেস্ট ও রোগ নির্ণয় লিখলে নিজে থেকেই যোগ হয়।')}</p>
      <div className="segbtn" role="tablist" style={{ marginBottom: 12 }}>
        {LIST_KINDS.map(([k, en, bn]) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setEdit(null); setQ(''); }}>{L(en, bn)} ({L.n((s.catalog?.[k] || []).length)})</button>)}
      </div>
      <div className="form-row" style={{ marginBottom: 10 }}>
        <input className="inp" placeholder={L('Name (English)', 'নাম (ইংরেজি)')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} />
        {bnToo && <input className="inp" placeholder={L('Name (Bangla)', 'নাম (বাংলা)')} value={f.nameBn} onChange={(e) => setF({ ...f, nameBn: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} />}
        <button className="btn g" onClick={add}>+ {L('Add', 'যোগ')}</button>
      </div>
      <input className="inp" style={{ width: '100%', marginBottom: 8 }} placeholder={L('Search the list', 'তালিকায় খুঁজুন')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="scroll-x">
        <table>
          <thead><tr><th>{L('English', 'ইংরেজি')}</th>{bnToo && <th>{L('Bangla', 'বাংলা')}</th>}<th>{L('Used', 'ব্যবহার')}</th><th /></tr></thead>
          <tbody>
            {list.map((x) => (edit?.id === x.id ? (
              <tr key={x.id}>
                <td><input className="inp" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></td>
                {bnToo && <td><input className="inp" value={edit.nameBn} onChange={(e) => setEdit({ ...edit, nameBn: e.target.value })} /></td>}
                <td />
                <td className="form-row"><button className="btn g" onClick={save}>{L('Save', 'সেভ')}</button><button className="btn o" onClick={() => setEdit(null)}>{L('Cancel', 'বাতিল')}</button></td>
              </tr>
            ) : (
              <tr key={x.id} className={x.active ? '' : 'off'}>
                <td><b>{x.name}</b></td>{bnToo && <td>{x.nameBn}</td>}<td className="mono">{L.n(x.used)}</td>
                <td className="form-row">
                  <button className="btn o" onClick={() => setEdit({ id: x.id, name: x.name, nameBn: x.nameBn, active: x.active })}>{L('Edit', 'বদলান')}</button>
                  <button className="btn o" onClick={() => A.catalogSave({ kind, id: x.id, name: x.name, nameBn: x.nameBn, active: !x.active })}>{x.active ? L('Switch off', 'বন্ধ') : L('Switch on', 'চালু')}</button>
                </td>
              </tr>
            )))}
            {!list.length && <tr><td colSpan="4" className="muted">{L('Nothing here yet.', 'এখানে এখনো কিছু নেই।')}</td></tr>}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** Templates: a shared one (made by the admin) is for every doctor; a doctor's own is marked ★. */
function Templates() {
  const s = useStore();
  const L = useL();
  const [tpl, setTpl] = useState(null);
  const list = s.rxTemplates || [];
  const mine = (t) => s.role === 'admin' || t.doc;
  async function saveTpl() {
    const rx = tpl.rxText.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [name, dose = '', when = 'after', days = '0'] = l.split('|').map((x) => x.trim()); return { name, dose, when, days: Number(days) || 0 }; });
    const data = { complaint: tpl.complaint, diagnosis: tpl.diagnosis, invest: tpl.invest, advice: tpl.advice, rx };
    if (await A.rxTemplateSave({ id: tpl.id, name: tpl.name, data, active: true })) setTpl(null);
  }
  const editTpl = (t) => setTpl({ id: t?.id, name: t?.name || '', complaint: t?.data.complaint || '', diagnosis: t?.data.diagnosis || '', invest: t?.data.invest || '', advice: t?.data.advice || '', rxText: (t?.data.rx || []).map((m) => [m.name, m.dose, m.when, m.days].join(' | ')).join('\n') });
  return (
    <Panel title={L('Prescription templates', 'প্রেসক্রিপশন টেমপ্লেট')} right={!tpl && <button className="btn" onClick={() => editTpl(null)}>+ {L('New template', 'নতুন টেমপ্লেট')}</button>}>
      <p className="note" style={{ marginTop: 0 }}>{L('Pick a template on the doctor screen to fill the prescription at once, then change what is needed. “Save as template” there also adds one.',
        'ডাক্তারের স্ক্রিনে টেমপ্লেট বাছলে প্রেসক্রিপশন একবারে ভরে যায়, তারপর দরকারমতো বদলান। সেখানে “টেমপ্লেট হিসেবে সেভ” দিয়েও যোগ করা যায়।')}</p>
      {tpl && (
        <div className="stack" style={{ gap: 10, marginBottom: 14 }}>
          <div className="grid-2">
            <label className="field">{L('Template name', 'টেমপ্লেটের নাম')}<input value={tpl.name} onChange={(e) => setTpl({ ...tpl, name: e.target.value })} placeholder="Viral fever" /></label>
            <label className="field">{L('Diagnosis', 'রোগ নির্ণয়')}<input value={tpl.diagnosis} onChange={(e) => setTpl({ ...tpl, diagnosis: e.target.value })} /></label>
            <label className="field">{L('Symptoms', 'সমস্যা')}<textarea className="area" rows="3" value={tpl.complaint} onChange={(e) => setTpl({ ...tpl, complaint: e.target.value })} /></label>
            <label className="field">{L('Tests', 'টেস্ট')}<textarea className="area" rows="3" value={tpl.invest} onChange={(e) => setTpl({ ...tpl, invest: e.target.value })} /></label>
            <label className="field">{L('Medicines: one per line, name | dose | after/before | days', 'ওষুধ: প্রতি লাইনে একটি, নাম | ডোজ | after/before | দিন')}<textarea className="area" rows="4" value={tpl.rxText} onChange={(e) => setTpl({ ...tpl, rxText: e.target.value })} placeholder="Tab. Napa 500mg | 1+1+1 | after | 3" /></label>
            <label className="field">{L('Advice', 'উপদেশ')}<textarea className="area" rows="4" value={tpl.advice} onChange={(e) => setTpl({ ...tpl, advice: e.target.value })} /></label>
          </div>
          <div className="form-row"><button className="btn g" onClick={saveTpl}>{L('Save template', 'টেমপ্লেট সেভ')}</button><button className="btn o" onClick={() => setTpl(null)}>{L('Cancel', 'বাতিল')}</button></div>
        </div>
      )}
      <table>
        <tbody>
          {list.map((t) => (
            <tr key={t.id} className={t.active ? '' : 'off'}>
              <td><b>{t.doc ? '★ ' : ''}{t.name}</b><div className="muted" style={{ fontSize: 12.5 }}>{t.data.rx.map((m) => m.name).join(', ') || '—'}</div></td>
              <td className="form-row" style={{ justifyContent: 'flex-end' }}>
                {mine(t) ? <>
                  <button className="btn o" onClick={() => editTpl(t)}>{L('Edit', 'বদলান')}</button>
                  <button className="btn o" onClick={() => A.rxTemplateSave({ id: t.id, name: t.name, active: !t.active })}>{t.active ? L('Switch off', 'বন্ধ') : L('Switch on', 'চালু')}</button>
                </> : <span className="muted" style={{ fontSize: 12.5 }}>{L('Shared (admin)', 'সবার জন্য (অ্যাডমিন)')}</span>}
              </td>
            </tr>
          ))}
          {!list.length && <tr><td className="muted">{L('No templates yet.', 'এখনো কোনো টেমপ্লেট নেই।')}</td></tr>}
        </tbody>
      </table>
    </Panel>
  );
}

export default function RxLists() {
  const L = useL();
  return (
    <Page title={L('Prescription lists & templates', 'প্রেসক্রিপশনের তালিকা ও টেমপ্লেট')} sub={L('What the doctor picks from when writing without voice or internet', 'ভয়েস বা ইন্টারনেট ছাড়া লেখার সময় ডাক্তার যেখান থেকে বেছে নেন')}>
      <div className="stack">
        <Templates />
        <Lists />
      </div>
    </Page>
  );
}
