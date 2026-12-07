import { useState } from 'react';
import { A, useStore, useL, HOSPITAL } from '../store.js';
import { Page, Panel } from './ui.jsx';

/**
 * Admin panel: the centre's own master data. The server allows these actions to the admin role only
 * and writes each change to the audit log. Nothing that has history is deleted — it is switched off.
 */
const TABS = [['hospital', ['Hospital', 'হাসপাতাল']], ['doctors', ['Doctors', 'ডাক্তার']], ['tests', ['Test catalogue', 'টেস্ট ক্যাটালগ']], ['meds', ['Medicines', 'ওষুধ']], ['beds', ['Beds', 'বেড']], ['stock', ['Reagents & stock', 'রিএজেন্ট ও স্টক']], ['analyser', ['Analysers', 'অ্যানালাইজার']], ['sms', ['SMS', 'SMS']], ['smart', ['Smart features', 'স্মার্ট ফিচার']]];

function Field({ label, sm, children }) {
  return <label className={`field${sm ? ' sm' : ''}`}>{label}{children}</label>;
}
function Status({ on }) {
  const L = useL();
  return <span className={`badge ${on ? 'ok' : 'off'}`}>{on ? L('Active', 'চালু') : L('Off', 'বন্ধ')}</span>;
}

function HospitalTab() {
  const L = useL();
  const [f, setF] = useState({ nameEn: HOSPITAL.name[0], nameBn: HOSPITAL.name[1], shortEn: HOSPITAL.short[0], shortBn: HOSPITAL.short[1], addrEn: HOSPITAL.address[0], addrBn: HOSPITAL.address[1], publicUrl: HOSPITAL.publicUrl || '', phone: HOSPITAL.phone || '', email: HOSPITAL.email || '', hours: HOSPITAL.hours || '', tagline: HOSPITAL.tagline || '', logo: !!HOSPITAL.logo });
  const [p, setP] = useState({ password: '', pin: '' });
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="stack">
      <Panel title={L('Name and address', 'নাম ও ঠিকানা')}>
        <div className="form-row">
          <Field label={L('Full name (English) — printed on reports and receipts', 'পুরো নাম (ইংরেজি) — রিপোর্ট ও রিসিটে ছাপা হয়')}><input value={f.nameEn} onChange={up('nameEn')} /></Field>
          <Field label={L('Full name (Bangla)', 'পুরো নাম (বাংলা)')}><input value={f.nameBn} onChange={up('nameBn')} /></Field>
        </div>
        <div className="form-row">
          <Field label={L('Short name (English) — monitors and menu', 'ছোট নাম (ইংরেজি) — মনিটর ও মেনু')}><input value={f.shortEn} onChange={up('shortEn')} /></Field>
          <Field label={L('Short name (Bangla)', 'ছোট নাম (বাংলা)')}><input value={f.shortBn} onChange={up('shortBn')} /></Field>
        </div>
        <div className="form-row">
          <Field label={L('Address and hotline (English)', 'ঠিকানা ও হটলাইন (ইংরেজি)')}><input value={f.addrEn} onChange={up('addrEn')} /></Field>
          <Field label={L('Address and hotline (Bangla)', 'ঠিকানা ও হটলাইন (বাংলা)')}><input value={f.addrBn} onChange={up('addrBn')} /></Field>
        </div>
        <div className="form-row">
          <Field label={L('Phone / hotline — printed in the footer of reports and prescriptions', 'ফোন / হটলাইন — রিপোর্ট ও প্রেসক্রিপশনের ফুটারে ছাপা হয়')}><input value={f.phone} onChange={up('phone')} placeholder="16219" /></Field>
          <Field label={L('Email', 'ইমেইল')}><input value={f.email} onChange={up('email')} placeholder="info@fitxhealthcare.com" /></Field>
        </div>
        <div className="form-row">
          <Field label={L('Opening hours', 'খোলার সময়')}><input value={f.hours} onChange={up('hours')} placeholder="Daily 8:00 AM – 10:00 PM" /></Field>
          <Field label={L('Tagline under the name', 'নামের নিচের ট্যাগলাইন')}><input value={f.tagline} onChange={up('tagline')} placeholder="Accurate tests. Caring doctors." /></Field>
        </div>
        <label className="form-row" style={{ gap: 8, alignItems: 'center' }}><input type="checkbox" checked={f.logo} onChange={(e) => setF({ ...f, logo: e.target.checked })} /> {L('Print the centre logo on reports and prescriptions (file: public/logo.png)', 'রিপোর্ট ও প্রেসক্রিপশনে সেন্টারের লোগো ছাপুন (ফাইল: public/logo.png)')}</label>
        <div className="form-row">
          <Field label={L('Public address of this system, for report links and the QR code (leave empty to switch them off)', 'এই সিস্টেমের পাবলিক ঠিকানা — রিপোর্ট লিংক ও QR কোডের জন্য (ফাঁকা রাখলে বন্ধ)')}><input value={f.publicUrl} onChange={up('publicUrl')} placeholder="https://report.yourcentre.com" /></Field>
        </div>
        <p className="note">{L('Patients open this address + /reports to download a report with their invoice number and mobile number. With it set, the report-ready SMS carries a private link and every report prints a QR code.', 'রোগীরা এই ঠিকানা + /reports খুলে ইনভয়েস নম্বর ও মোবাইল নম্বর দিয়ে রিপোর্ট ডাউনলোড করেন। এটি দিলে রিপোর্ট-রেডি SMS-এ ব্যক্তিগত লিংক যায় এবং প্রতিটি রিপোর্টে QR কোড ছাপা হয়।')}</p>
        <div className="form-row"><button className="btn g" onClick={async () => { if (await A.settingsSave(f)) A.say('Saved', 'সেভ হয়েছে', true); }}>{L('Save', 'সেভ')}</button></div>
      </Panel>
      <Panel title={L('Admin PIN', 'অ্যাডমিন PIN')}>
        <div className="form-row">
          <input type="password" autoComplete="current-password" placeholder={L('Your password', 'আপনার পাসওয়ার্ড')} value={p.password} onChange={(e) => setP({ ...p, password: e.target.value })} />
          <input type="password" inputMode="numeric" autoComplete="off" placeholder={L('New PIN (4–8 digits)', 'নতুন PIN (৪–৮ সংখ্যা)')} value={p.pin} onChange={(e) => setP({ ...p, pin: e.target.value })} />
          <button className="btn g" onClick={async () => { if (await A.pinChange(p.password, p.pin)) { setP({ password: '', pin: '' }); A.say('PIN changed', 'PIN বদলানো হয়েছে', true); } }}>{L('Change PIN', 'PIN বদলান')}</button>
        </div>
        <p className="note">{L('The PIN approves priority serials and closes a chamber monitor. Share it only with people who may do both.', 'এই PIN দিয়ে অগ্রাধিকার সিরিয়াল অনুমোদন ও চেম্বার মনিটর বন্ধ করা হয়। যাঁরা দুটোই করতে পারবেন শুধু তাঁদের দিন।')}</p>
      </Panel>
    </div>
  );
}

/** The doctor's picture for the waiting-room monitor: click to choose a photo, it is cropped square in the browser. */
export function DoctorPhoto({ d, size = 44 }) {
  const L = useL();
  const initial = (d.n || '').replace(/^(dr\.?|ডা\.?)\s*/i, '').slice(0, 1) || '?';
  return (
    <span className="doc-photo" style={{ width: size, height: size }}>
      <label title={L('Change photo (shown on the waiting-room monitor)', 'ছবি বদলান (ওয়েটিং রুমের মনিটরে দেখায়)')}>
        {d.photo ? <img src={d.photo} alt="" /> : <b>{initial}</b>}
        <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) A.doctorPhoto(d.id, f); }} />
      </label>
      {d.photo && <button type="button" aria-label={L('Remove photo', 'ছবি সরান')} onClick={() => A.doctorPhoto(d.id, null)}>✕</button>}
    </span>
  );
}

const noDoc = { id: null, name: '', specEn: '', specBn: '', room: '', fee: '', active: true, degrees: '', desig: '', reg: '', chamber: '', phone: '' };
function DoctorsTab() {
  const s = useStore();
  const L = useL();
  const [f, setF] = useState(noDoc);
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (o) => { if (await A.doctorSave({ ...o, fee: +o.fee || 0 })) setF(noDoc); };
  return (
    <div className="stack">
      <Panel title={f.id ? `${L('Edit', 'এডিট')}: ${f.name}` : L('New doctor', 'নতুন ডাক্তার')}>
        <div className="form-row">
          <Field label={L('Name', 'নাম')}><input value={f.name} onChange={up('name')} placeholder="Dr. …" /></Field>
          <Field label={L('Specialty (English)', 'বিশেষত্ব (ইংরেজি)')}><input value={f.specEn} onChange={up('specEn')} /></Field>
          <Field label={L('Specialty (Bangla)', 'বিশেষত্ব (বাংলা)')}><input value={f.specBn} onChange={up('specBn')} /></Field>
          <Field sm label={L('Room', 'রুম')}><input value={f.room} onChange={up('room')} /></Field>
          <Field sm label={L('Fee (৳)', 'ফি (৳)')}><input type="number" min="0" value={f.fee} onChange={up('fee')} /></Field>
        </div>
        <div className="form-row">
          <Field label={L('Degrees (printed under the name)', 'ডিগ্রি (নামের নিচে ছাপা হয়)')}><input value={f.degrees} onChange={up('degrees')} placeholder="MBBS, FCPS (Medicine)" /></Field>
          <Field label={L('Designation', 'পদবি')}><input value={f.desig} onChange={up('desig')} placeholder="Associate Professor & Consultant" /></Field>
        </div>
        <div className="form-row">
          <Field sm label={L('BMDC reg. no.', 'বিএমডিসি রেজি. নং')}><input value={f.reg} onChange={up('reg')} /></Field>
          <Field sm label={L('Mobile', 'মোবাইল')}><input value={f.phone} onChange={up('phone')} /></Field>
          <Field label={L('Chamber days and time', 'চেম্বারের দিন ও সময়')}><input value={f.chamber} onChange={up('chamber')} placeholder="শনি–বুধ: বিকাল ৪টা – রাত ৮টা" /></Field>
        </div>
        <div className="form-row">
          <button className="btn g" onClick={() => save(f)}>{L('Save', 'সেভ')}</button>
          {f.id && <button className="btn o" onClick={() => setF(noDoc)}>{L('Cancel', 'বাতিল')}</button>}
        </div>
      </Panel>
      <Panel>
        <div className="scroll-x">
          <table>
            <thead><tr><th>{L('Doctor', 'ডাক্তার')}</th><th>{L('Room', 'রুম')}</th><th>{L('Fee', 'ফি')}</th><th>{L('Status', 'অবস্থা')}</th><th /></tr></thead>
            <tbody>
              {s.doctors.map((d) => (
                <tr key={d.id} className={d.active ? '' : 'off'}>
                  <td><div className="doc-cell"><DoctorPhoto d={d} /><span>{d.n}<div className="muted" style={{ fontSize: 12 }}>{L.p(d.s)}</div></span></div></td><td>{d.room}</td><td className="mono">{L.money(d.fee)}</td><td><Status on={d.active} /></td>
                  <td><div className="form-row">
                    <button className="btn o" onClick={() => setF({ id: d.id, name: d.n, specEn: d.s[0] || '', specBn: d.s[1] || '', room: d.room || '', fee: d.fee, active: d.active, degrees: d.degrees || '', desig: d.desig || '', reg: d.reg || '', chamber: d.chamber || '', phone: d.phone || '' })}>{L('Edit', 'এডিট')}</button>
                    <button className="btn o" onClick={() => A.doctorSave({ id: d.id, name: d.n, specEn: d.s[0], specBn: d.s[1], room: d.room, fee: d.fee, active: !d.active, degrees: d.degrees, desig: d.desig, reg: d.reg, chamber: d.chamber, phone: d.phone })}>{d.active ? L('Switch off', 'বন্ধ করুন') : L('Switch on', 'চালু করুন')}</button>
                    <button className="btn o" onClick={() => A.doctorToken(d.id)}>{L('New monitor link', 'মনিটরের নতুন লিংক')}</button>
                  </div></td>
                </tr>
              ))}
              {!s.doctors.length && <tr><td colSpan="5" className="muted">{L('No doctors yet.', 'এখনো কোনো ডাক্তার নেই।')}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="note">{L('A new monitor link stops the old one at once — use it if a link was shared by mistake. A doctor with patients still waiting today cannot be switched off.', 'মনিটরের নতুন লিংক দিলে পুরোনোটি সাথে সাথে বন্ধ হয় — লিংক ভুল করে শেয়ার হলে ব্যবহার করুন। আজ রোগী অপেক্ষায় থাকলে ডাক্তারকে বন্ধ করা যায় না।')}</p>
      </Panel>
    </div>
  );
}

const noParam = { k: '', name: '', type: 'num', unit: '', loM: '', hiM: '', loF: '', hiF: '', critLo: '', critHi: '', def: '', calc: '' };
const noTest = { isNew: true, code: '', name: '', dept: '', price: '', sample: '', active: true, params: [{ ...noParam }] };
const fromCatalogue = (code, t) => ({
  isNew: false, code, name: t.name, dept: t.dept, price: t.price, sample: t.sample, active: t.active,
  params: t.params.map((p) => (p.type === 'text' ? { ...noParam, k: p.k, name: p.name, type: 'text', def: p.def }
    : { ...noParam, k: p.k, name: p.name, unit: p.unit, loM: p.ref.m[0], hiM: p.ref.m[1], loF: p.ref.f[0], hiF: p.ref.f[1], critLo: p.crit?.[0] ?? '', critHi: p.crit?.[1] ?? '', calc: p.calc || '' })),
});
function TestsTab() {
  const s = useStore();
  const L = useL();
  const [f, setF] = useState(null);
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setP = (i, k, v) => setF({ ...f, params: f.params.map((p, j) => (j === i ? { ...p, [k]: v } : p)) });
  const depts = [...new Set(Object.values(s.tests).map((t) => t.dept))];
  async function save() {
    const params = f.params.map((p) => ({ ...p, k: p.k || p.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 16) }));
    if (await A.testSave({ ...f, price: +f.price || 0, params })) setF(null);
  }
  if (f) {
    return (
      <Panel title={f.isNew ? L('New test', 'নতুন টেস্ট') : `${L('Edit', 'এডিট')}: ${f.code}`}>
        <div className="form-row">
          <Field sm label={L('Code', 'কোড')}><input value={f.code} disabled={!f.isNew} onChange={up('code')} placeholder="CBC" /></Field>
          <Field label={L('Name (printed on the report)', 'নাম (রিপোর্টে ছাপা হয়)')}><input value={f.name} onChange={up('name')} /></Field>
          <Field label={L('Department', 'ডিপার্টমেন্ট')}><input value={f.dept} onChange={up('dept')} list="depts" /><datalist id="depts">{depts.map((d) => <option key={d} value={d} />)}</datalist></Field>
          <Field sm label={L('Price (৳)', 'দাম (৳)')}><input type="number" min="0" value={f.price} onChange={up('price')} /></Field>
          <Field label={L('Sample (leave empty for imaging/ECG)', 'স্যাম্পল (ইমেজিং/ECG হলে ফাঁকা)')}><input value={f.sample} onChange={up('sample')} placeholder="Serum" /></Field>
        </div>
        <h2 style={{ fontSize: 13, fontFamily: 'var(--font-body)', fontWeight: 600, margin: '18px 0 6px' }}>{L('Parameters', 'প্যারামিটার')}</h2>
        <div className="scroll-x">
          <table className="param-table" style={{ minWidth: 920 }}>
            <thead><tr><th>{L('Name', 'নাম')}</th><th>{L('Type', 'ধরন')}</th><th>{L('Unit', 'ইউনিট')}</th><th>{L('Male low', 'পুরুষ নিম্ন')}</th><th>{L('Male high', 'পুরুষ উচ্চ')}</th><th>{L('Female low', 'নারী নিম্ন')}</th><th>{L('Female high', 'নারী উচ্চ')}</th><th className="crit-th">{L('Critical below', 'ক্রিটিক্যাল এর নিচে')}</th><th className="crit-th">{L('Critical above', 'ক্রিটিক্যাল এর উপরে')}</th><th>{L('Calculated', 'ক্যালকুলেটেড')}</th><th /></tr></thead>
            <tbody>
              {f.params.map((p, i) => (
                <tr key={i}>
                  <td style={{ minWidth: 150 }}><input value={p.name} onChange={(e) => setP(i, 'name', e.target.value)} /></td>
                  <td><select value={p.type} onChange={(e) => setP(i, 'type', e.target.value)}><option value="num">{L('Number', 'সংখ্যা')}</option><option value="text">{L('Text', 'লেখা')}</option></select></td>
                  {p.type === 'text' ? (
                    <td colSpan="8"><input value={p.def} onChange={(e) => setP(i, 'def', e.target.value)} placeholder={L('Default text for a normal result', 'নরমাল রেজাল্টের ডিফল্ট লেখা')} /></td>
                  ) : (
                    <>
                      <td><input value={p.unit} onChange={(e) => setP(i, 'unit', e.target.value)} /></td>
                      {['loM', 'hiM', 'loF', 'hiF', 'critLo', 'critHi'].map((k) => <td key={k}><input type="number" step="any" value={p[k]} onChange={(e) => setP(i, k, e.target.value)} placeholder={k.endsWith('F') ? L('same', 'একই') : k.startsWith('crit') ? '—' : ''} /></td>)}
                      <td><select value={p.calc} onChange={(e) => setP(i, 'calc', e.target.value)}><option value="">—</option><option value="ldl">LDL = TC − HDL − TG/5</option></select></td>
                    </>
                  )}
                  <td><button className="btn o" disabled={f.params.length < 2} onClick={() => setF({ ...f, params: f.params.filter((_, j) => j !== i) })}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="form-row" style={{ marginTop: 12 }}>
          <button className="btn o" onClick={() => setF({ ...f, params: [...f.params, { ...noParam }] })}>+ {L('Parameter', 'প্যারামিটার')}</button>
          <label style={{ fontSize: 13 }}><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {L('Offered for new invoices', 'নতুন ইনভয়েসে দেওয়া যাবে')}</label>
          <button className="btn g" onClick={save}>{L('Save test', 'টেস্ট সেভ')}</button>
          <button className="btn o" onClick={() => setF(null)}>{L('Cancel', 'বাতিল')}</button>
        </div>
        <p className="note">{L('Changes apply to new invoices only. Receipts and reports already made keep the price and the reference ranges they were made with. Leave the female range empty to use the male range for both. A result beyond a critical limit is flagged, and the consultant must write whom they told before releasing it.', 'পরিবর্তন শুধু নতুন ইনভয়েসে প্রযোজ্য। আগের রিসিট ও রিপোর্টে তখনকার দাম ও রেফারেন্স রেঞ্জই থাকে। নারী রেঞ্জ ফাঁকা রাখলে পুরুষ রেঞ্জই দুজনের জন্য ধরা হবে। ক্রিটিক্যাল সীমার বাইরের রেজাল্ট লাল হয়ে দেখায়, আর রিলিজের আগে কনসালট্যান্টকে লিখতে হয় কাকে জানিয়েছেন।')}</p>
      </Panel>
    );
  }
  return (
    <Panel title={L('Test catalogue', 'টেস্ট ক্যাটালগ')} right={<button className="btn g" onClick={() => setF(noTest)}>+ {L('New test', 'নতুন টেস্ট')}</button>}>
      <div className="scroll-x">
        <table>
          <thead><tr><th>{L('Code', 'কোড')}</th><th>{L('Name', 'নাম')}</th><th>{L('Department', 'ডিপার্টমেন্ট')}</th><th>{L('Sample', 'স্যাম্পল')}</th><th>{L('Price', 'দাম')}</th><th>{L('Status', 'অবস্থা')}</th><th /></tr></thead>
          <tbody>
            {Object.entries(s.tests).map(([code, t]) => (
              <tr key={code} className={t.active ? '' : 'off'}>
                <td className="mono">{code}</td><td>{t.name}<div className="muted" style={{ fontSize: 11.5 }}>{L.n(t.params.length)} {L('parameter(s)', 'টি প্যারামিটার')}</div></td><td>{t.dept}</td><td>{t.sample || '—'}</td><td className="mono">{L.money(t.price)}</td><td><Status on={t.active} /></td>
                <td><button className="btn o" onClick={() => setF(fromCatalogue(code, t))}>{L('Edit', 'এডিট')}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">{L('Reference ranges here are examples. Replace them with ranges validated by your own laboratory before issuing reports.', 'এখানকার রেফারেন্স রেঞ্জগুলো উদাহরণ। রিপোর্ট দেওয়ার আগে নিজের ল্যাবের যাচাই করা রেঞ্জ বসিয়ে নিন।')}</p>
    </Panel>
  );
}

/** Lab machines. Each gets a private key; the on-site bridge posts its results to that address. */
function AnalyserTab() {
  const s = useStore();
  const L = useL();
  const [name, setName] = useState('');
  const [auto, setAuto] = useState(false);
  const origin = window.location.origin;
  return (
    <div className="stack">
      <Panel title={L('New analyser', 'নতুন অ্যানালাইজার')}>
        <div className="form-row">
          <Field label={L('Machine name', 'মেশিনের নাম')}><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Sysmex XN-1000" /></Field>
          <label style={{ fontSize: 13, alignSelf: 'flex-end', paddingBottom: 8 }}><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> {L('Take results in automatically', 'রেজাল্ট নিজে থেকে নেবে')}</label>
          <button className="btn g" style={{ alignSelf: 'flex-end' }} disabled={!name.trim()} onClick={async () => { if (await A.analyserSave({ name, auto })) setName(''); }}>{L('Add', 'যোগ')}</button>
        </div>
      </Panel>
      <Panel>
        {s.analysers.map((a) => (
          <div key={a.id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0' }}>
            <div className="form-row" style={{ justifyContent: 'space-between' }}>
              <b>{a.n} {!a.active && <span className="badge">{L('off', 'বন্ধ')}</span>} {a.auto && <span className="badge ok">{L('automatic', 'অটোমেটিক')}</span>}</b>
              <div className="form-row">
                <label style={{ fontSize: 13 }}><input type="checkbox" checked={a.auto} onChange={(e) => A.analyserSave({ id: a.id, name: a.n, active: a.active, auto: e.target.checked })} /> {L('Automatic take-in', 'অটোমেটিক নেওয়া')}</label>
                <button className="btn o" onClick={() => A.analyserSave({ id: a.id, name: a.n, active: !a.active, auto: a.auto })}>{a.active ? L('Switch off', 'বন্ধ করুন') : L('Switch on', 'চালু করুন')}</button>
              </div>
            </div>
            <code style={{ display: 'block', wordBreak: 'break-all', fontSize: 12.5, marginTop: 6 }}>{origin}/api/analyser/{a.token}</code>
            <p className="note">{a.last ? `${L('Last message', 'শেষ বার্তা')}: ${new Date(a.last).toLocaleString('en-GB')}` : L('Nothing received yet.', 'এখনো কিছু আসেনি।')}</p>
          </div>
        ))}
        {!s.analysers.length && <p className="muted" style={{ fontSize: 13.5 }}>{L('No analysers yet.', 'এখনো কোনো অ্যানালাইজার নেই।')}</p>}
        <p className="note">{L('The machine\u2019s sample ID must be the tube barcode. Result codes (for example hb, wbc) must match the parameter codes of the test in the catalogue. JSON {"barcode": "...", "results": {"hb": "12.3"}} or ASTM text are accepted. See docs/ANALYSER.md for the bridge script. Automatic: results that match a collected sample go straight into result entry; a consultant still verifies every report.', 'মেশিনের স্যাম্পল আইডি টিউবের বারকোড হতে হবে। রেজাল্ট কোড (যেমন hb, wbc) ক্যাটালগের প্যারামিটার কোডের সাথে মিলতে হবে। JSON বা ASTM টেক্সট নেওয়া হয়। ব্রিজ স্ক্রিপ্টের জন্য docs/ANALYSER.md দেখুন। অটোমেটিক: সংগ্রহ করা স্যাম্পলের সাথে মিললে রেজাল্ট সরাসরি এন্ট্রিতে বসে যায়; প্রতিটি রিপোর্ট তবুও কনসালট্যান্ট ভেরিফাই করেন।')}</p>
      </Panel>
    </div>
  );
}

const noItem = { id: null, name: '', unit: 'pcs', low: 0, qty: '', active: true };
/** Reagents, tubes, films and other consumables: stock in and out, reorder alerts, and how much each test uses. */
function StockTab() {
  const s = useStore();
  const L = useL();
  const [f, setF] = useState(noItem);
  const [mv, setMv] = useState({});
  const [rule, setRule] = useState({ code: '', item: '', per: 1 });
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const codes = Object.entries(s.tests || {}).filter(([, t]) => t.active).map(([c]) => c);
  const byId = Object.fromEntries(s.stock.map((i) => [i.id, i]));
  const soon = (d) => d && (new Date(d) - new Date(s.today)) / 864e5 <= 60;
  return (
    <div className="stack">
      <Panel title={f.id ? `${L('Edit', 'এডিট')}: ${f.name}` : L('New item', 'নতুন আইটেম')}>
        <div className="form-row">
          <Field label={L('Name', 'নাম')}><input value={f.name} onChange={up('name')} placeholder="CBC reagent pack" /></Field>
          <Field sm label={L('Unit', 'একক')}><input value={f.unit} onChange={up('unit')} /></Field>
          <Field sm label={L('Reorder level', 'রিঅর্ডার সীমা')}><input type="number" min="0" value={f.low} onChange={up('low')} /></Field>
          {!f.id && <Field sm label={L('Opening stock', 'শুরুর স্টক')}><input type="number" min="0" value={f.qty} onChange={up('qty')} /></Field>}
        </div>
        <div className="form-row">
          <button className="btn g" onClick={async () => { if (await A.stockSave({ ...f, low: +f.low || 0, qty: +f.qty || 0 })) setF(noItem); }}>{L('Save', 'সেভ')}</button>
          {f.id && <button className="btn o" onClick={() => setF(noItem)}>{L('Cancel', 'বাতিল')}</button>}
        </div>
      </Panel>
      <Panel>
        <div className="scroll-x">
          <table>
            <thead><tr><th>{L('Item', 'আইটেম')}</th><th>{L('In stock', 'স্টকে')}</th><th>{L('Nearest expiry', 'কাছের মেয়াদ')}</th><th>{L('Stock in / out', 'স্টক যোগ / বিয়োগ')}</th><th /></tr></thead>
            <tbody>
              {s.stock.map((i) => (
                <tr key={i.id} className={i.active ? '' : 'off'}>
                  <td>{i.n}</td>
                  <td className="mono">{L.n(i.q)} {i.unit} {i.active && i.q <= i.low && <span className="badge bad">{L('Reorder', 'অর্ডার করুন')}</span>}</td>
                  <td className="mono">{i.exp || '—'} {soon(i.exp) && <span className="badge warn">{L('Soon', 'শীঘ্রই')}</span>}</td>
                  <td><div className="form-row">
                    <input className="inp sm" type="number" placeholder="+50 / -5" value={mv[i.id]?.d ?? ''} onChange={(e) => setMv({ ...mv, [i.id]: { ...mv[i.id], d: e.target.value } })} />
                    <input className="inp sm" placeholder={L('Lot', 'লট')} value={mv[i.id]?.lot ?? ''} onChange={(e) => setMv({ ...mv, [i.id]: { ...mv[i.id], lot: e.target.value } })} />
                    <input className="inp sm" type="date" aria-label={L('Expiry', 'মেয়াদ')} value={mv[i.id]?.exp ?? ''} onChange={(e) => setMv({ ...mv, [i.id]: { ...mv[i.id], exp: e.target.value } })} />
                    <button className="btn o" disabled={!+mv[i.id]?.d} onClick={async () => { const m = mv[i.id]; if (await A.stockMove({ id: i.id, delta: +m.d, lot: m.lot || '', expiry: m.exp || '' })) setMv({ ...mv, [i.id]: {} }); }}>{L('Apply', 'প্রয়োগ')}</button>
                  </div></td>
                  <td><div className="form-row">
                    <button className="btn o" onClick={() => setF({ id: i.id, name: i.n, unit: i.unit, low: i.low, qty: '', active: i.active })}>{L('Edit', 'এডিট')}</button>
                    <button className="btn o" onClick={() => A.stockSave({ id: i.id, name: i.n, unit: i.unit, low: i.low, active: !i.active })}>{i.active ? L('Switch off', 'বন্ধ করুন') : L('Switch on', 'চালু করুন')}</button>
                  </div></td>
                </tr>
              ))}
              {!s.stock.length && <tr><td colSpan="5" className="muted">{L('No items yet.', 'এখনো কোনো আইটেম নেই।')}</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title={L('What each test uses', 'প্রতিটি টেস্টে কত লাগে')}>
        <div className="form-row">
          <select value={rule.code} onChange={(e) => setRule({ ...rule, code: e.target.value })}><option value="">{L('Test…', 'টেস্ট…')}</option>{codes.map((c) => <option key={c}>{c}</option>)}</select>
          <select value={rule.item} onChange={(e) => setRule({ ...rule, item: e.target.value })}><option value="">{L('Item…', 'আইটেম…')}</option>{s.stock.filter((i) => i.active).map((i) => <option key={i.id} value={i.id}>{i.n}</option>)}</select>
          <input className="inp sm" type="number" min="0" value={rule.per} onChange={(e) => setRule({ ...rule, per: e.target.value })} />
          <button className="btn g" disabled={!rule.code || !rule.item} onClick={async () => { if (await A.stockUse(rule.code, +rule.item, +rule.per || 0)) setRule({ code: '', item: '', per: 1 }); }}>{L('Save rule', 'নিয়ম সেভ')}</button>
        </div>
        {s.stockUse.map((u) => <div key={`${u.code}-${u.item}`} className="form-row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line)', paddingTop: 6, marginTop: 6 }}><span><b>{u.code}</b> → {u.per} × {byId[u.item]?.n}</span><button className="btn o" onClick={() => A.stockUse(u.code, u.item, 0)}>{L('Remove', 'মুছুন')}</button></div>)}
        <p className="note">{L('When a result of that test is verified, this amount is taken from stock. A shortage never blocks a report; it shows as a reorder alert here.', 'ওই টেস্টের রেজাল্ট ভেরিফাই হলে এই পরিমাণ স্টক থেকে কমে। স্টক কম থাকলেও রিপোর্ট আটকায় না; এখানে অর্ডারের সতর্কতা দেখায়।')}</p>
      </Panel>
    </div>
  );
}

const noMed = { id: null, name: '', generic: '', price: '', low: 10, qty: '', active: true };
function MedsTab() {
  const s = useStore();
  const L = useL();
  const [f, setF] = useState(noMed);
  const [adj, setAdj] = useState({});
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (o) => { if (await A.medSave({ ...o, price: +o.price || 0, low: +o.low || 0, qty: +o.qty || 0 })) setF(noMed); };
  return (
    <div className="stack">
      <Panel title={f.id ? `${L('Edit', 'এডিট')}: ${f.name}` : L('New medicine', 'নতুন ওষুধ')}>
        <div className="form-row">
          <Field label={L('Brand name and strength', 'ব্র্যান্ড নাম ও মাত্রা')}><input value={f.name} onChange={up('name')} placeholder="Napa 500mg" /></Field>
          <Field label={L('Generic name (used for the allergy check)', 'জেনেরিক নাম (অ্যালার্জি চেকে ব্যবহার হয়)')}><input value={f.generic} onChange={up('generic')} placeholder="Paracetamol" /></Field>
          <Field sm label={L('Price (৳)', 'দাম (৳)')}><input type="number" min="0" value={f.price} onChange={up('price')} /></Field>
          <Field sm label={L('Low-stock level', 'কম স্টকের সীমা')}><input type="number" min="0" value={f.low} onChange={up('low')} /></Field>
          {!f.id && <Field sm label={L('Opening stock', 'শুরুর স্টক')}><input type="number" min="0" value={f.qty} onChange={up('qty')} /></Field>}
        </div>
        <div className="form-row">
          <button className="btn g" onClick={() => save(f)}>{L('Save', 'সেভ')}</button>
          {f.id && <button className="btn o" onClick={() => setF(noMed)}>{L('Cancel', 'বাতিল')}</button>}
        </div>
      </Panel>
      <Panel>
        <div className="scroll-x">
          <table>
            <thead><tr><th>{L('Medicine', 'ওষুধ')}</th><th>{L('Stock', 'স্টক')}</th><th>{L('Price', 'দাম')}</th><th>{L('Status', 'অবস্থা')}</th><th>{L('Stock in / out', 'স্টক যোগ / বিয়োগ')}</th><th /></tr></thead>
            <tbody>
              {s.med.map((m) => (
                <tr key={m.id} className={m.active ? '' : 'off'}>
                  <td>{m.n}{m.g && <div className="muted" style={{ fontSize: 12 }}>{m.g}</div>}</td><td className="mono">{L.n(m.q)} {m.active && m.q < m.low && <span className="badge bad">{L('Low', 'কম')}</span>}</td><td className="mono">{L.money(m.p)}</td><td><Status on={m.active} /></td>
                  <td><div className="form-row">
                    <input className="inp sm" type="number" placeholder="+50 / -5" value={adj[m.id] ?? ''} onChange={(e) => setAdj({ ...adj, [m.id]: e.target.value })} />
                    <button className="btn o" disabled={!+adj[m.id]} onClick={async () => { if (await A.medStock(m.id, +adj[m.id], +adj[m.id] > 0 ? 'stock in' : 'stock out')) setAdj({ ...adj, [m.id]: '' }); }}>{L('Apply', 'প্রয়োগ')}</button>
                  </div></td>
                  <td><div className="form-row">
                    <button className="btn o" onClick={() => setF({ id: m.id, name: m.n, generic: m.g || '', price: m.p, low: m.low, qty: m.q, active: m.active })}>{L('Edit', 'এডিট')}</button>
                    <button className="btn o" onClick={() => A.medSave({ id: m.id, name: m.n, generic: m.g, price: m.p, low: m.low, active: !m.active })}>{m.active ? L('Switch off', 'বন্ধ করুন') : L('Switch on', 'চালু করুন')}</button>
                  </div></td>
                </tr>
              ))}
              {!s.med.length && <tr><td colSpan="6" className="muted">{L('No medicines yet.', 'এখনো কোনো ওষুধ নেই।')}</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function BedsTab() {
  const s = useStore();
  const L = useL();
  const [ward, setWard] = useState('');
  const [count, setCount] = useState(1);
  const [rate, setRate] = useState('');
  const [rates, setRates] = useState({});
  async function add() {
    for (let i = 0; i < Math.min(Math.max(+count || 1, 1), 50); i++) if ((await A.bedSave({ ward, rate: +rate || 0 })) === false) return;
  }
  return (
    <div className="stack">
      <Panel title={L('Add beds', 'বেড যোগ করুন')}>
        <div className="form-row">
          <Field label={L('Ward or cabin name', 'ওয়ার্ড বা কেবিনের নাম')}><input value={ward} onChange={(e) => setWard(e.target.value)} placeholder={L('Male ward', 'পুরুষ ওয়ার্ড')} /></Field>
          <Field sm label={L('Rate per day (৳)', 'দৈনিক ভাড়া (৳)')}><input type="number" min="0" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
          <Field sm label={L('How many', 'কয়টি')}><input type="number" min="1" max="50" value={count} onChange={(e) => setCount(e.target.value)} /></Field>
          <button className="btn g" style={{ alignSelf: 'flex-end' }} onClick={add}>{L('Add', 'যোগ করুন')}</button>
        </div>
      </Panel>
      <Panel>
        <div className="scroll-x">
          <table>
            <thead><tr><th>{L('Bed', 'বেড')}</th><th>{L('Ward', 'ওয়ার্ড')}</th><th>{L('Rate per day', 'দৈনিক ভাড়া')}</th><th>{L('Patient', 'রোগী')}</th><th>{L('Status', 'অবস্থা')}</th><th /></tr></thead>
            <tbody>
              {s.beds.map((b) => (
                <tr key={b.no} className={b.active ? '' : 'off'}>
                  <td className="mono">{L.n(b.no)}</td><td>{b.ward || '—'}</td>
                  <td><div className="form-row"><input className="inp sm" type="number" min="0" aria-label={L('Rate', 'ভাড়া')} value={rates[b.no] ?? b.rate} onChange={(e) => setRates({ ...rates, [b.no]: e.target.value })} />{rates[b.no] != null && +rates[b.no] !== b.rate && <button className="btn o" onClick={async () => { if (await A.bedSave({ no: b.no, ward: b.ward, active: b.active, rate: +rates[b.no] || 0 })) setRates({ ...rates, [b.no]: undefined }); }}>{L('Save', 'সেভ')}</button>}</div></td><td>{b.patient || '—'}</td><td><Status on={b.active} /></td>
                  <td><button className="btn o" disabled={!!b.patient} onClick={() => A.bedSave({ no: b.no, ward: b.ward, active: !b.active, rate: b.rate })}>{b.active ? L('Switch off', 'বন্ধ করুন') : L('Switch on', 'চালু করুন')}</button></td>
                </tr>
              ))}
              {!s.beds.length && <tr><td colSpan="6" className="muted">{L('No beds yet.', 'এখনো কোনো বেড নেই।')}</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

const KINDS = { serial: ['Serial booked', 'সিরিয়াল বুক'], ahead3: ['3 patients ahead', 'আগে ৩ জন'], late: ['Doctor late', 'ডাক্তার দেরি'], report: ['Report ready (with link)', 'রিপোর্ট রেডি (লিংকসহ)'], followup: ['Follow-up tomorrow', 'আগামীকাল ফলো-আপ'], home: ['Home collection', 'হোম কালেকশন'], video: ['Video call link', 'ভিডিও কলের লিংক'] };
const SMS_ST = { sent: 'ok', queued: 'warn', failed: 'bad', off: 'off' };
function SmsTab() {
  const s = useStore();
  const L = useL();
  const [f, setF] = useState({ enabled: s.sms.enabled, url: s.sms.url, method: s.sms.method, key: '', okText: s.sms.okText, lang: s.sms.lang, kinds: s.sms.kinds });
  const [to, setTo] = useState('');
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const toggle = (k) => setF({ ...f, kinds: f.kinds.includes(k) ? f.kinds.filter((x) => x !== k) : [...f.kinds, k] });
  return (
    <div className="stack">
      <Panel title={L('SMS gateway', 'SMS গেটওয়ে')}>
        <div className="form-row"><label style={{ fontSize: 13.5 }}><input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> {L('Send SMS through the gateway below', 'নিচের গেটওয়ে দিয়ে SMS পাঠান')}</label></div>
        <div className="form-row">
          <Field label={L('Gateway URL with {to}, {text} and {key}', 'গেটওয়ে URL — {to}, {text} ও {key} সহ')}><input value={f.url} onChange={up('url')} placeholder="https://sms.example.com/api/send?api_key={key}&to={to}&msg={text}" /></Field>
        </div>
        <div className="form-row">
          <Field sm label={L('Method', 'মেথড')}><select value={f.method} onChange={up('method')}><option>GET</option><option>POST</option></select></Field>
          <Field label={L('API key', 'API key')}><input type="password" autoComplete="off" value={f.key} onChange={up('key')} placeholder={s.sms.hasKey ? L('stored — leave empty to keep', 'সংরক্ষিত — ফাঁকা রাখলে আগেরটাই থাকবে') : ''} /></Field>
          <Field label={L('Reply must contain (optional)', 'উত্তরে যা থাকতে হবে (ঐচ্ছিক)')}><input value={f.okText} onChange={up('okText')} placeholder="SUCCESS" /></Field>
          <Field sm label={L('Language', 'ভাষা')}><select value={f.lang} onChange={up('lang')}><option value="bn">বাংলা</option><option value="en">English</option></select></Field>
        </div>
        <div className="form-row" style={{ fontSize: 13 }}>{Object.entries(KINDS).map(([k, v]) => <label key={k}><input type="checkbox" checked={f.kinds.includes(k)} onChange={() => toggle(k)} /> {L.p(v)}</label>)}</div>
        <div className="form-row">
          <button className="btn g" onClick={async () => { if (await A.smsSettings(f)) { setF({ ...f, key: '' }); A.say('Saved', 'সেভ হয়েছে', true); } }}>{L('Save', 'সেভ')}</button>
          <input placeholder={L('Mobile for a test', 'টেস্টের মোবাইল নম্বর')} value={to} onChange={(e) => setTo(e.target.value)} />
          <button className="btn o" disabled={!to} onClick={async () => { if (await A.smsTest(to)) A.say('Test SMS accepted by the gateway', 'গেটওয়ে টেস্ট SMS গ্রহণ করেছে', true); }}>{L('Send test', 'টেস্ট পাঠান')}</button>
        </div>
        <p className="note">{L('Messages carry serial numbers, times and report IDs only — never a diagnosis, a test name or a medicine. Bangla text costs more per SMS than English. With the gateway off, messages are only listed below.', 'বার্তায় শুধু সিরিয়াল, সময় ও রিপোর্ট আইডি থাকে — রোগ, টেস্ট বা ওষুধের নাম কখনো নয়। বাংলা SMS-এ ইংরেজির চেয়ে খরচ বেশি। গেটওয়ে বন্ধ থাকলে বার্তা শুধু নিচের তালিকায় থাকে।')}</p>
      </Panel>
      <Panel title={L('Last 40 messages', 'শেষ ৪০টি বার্তা')}>
        <div className="scroll-x">
          <table>
            <thead><tr><th>{L('Time', 'সময়')}</th><th>{L('To', 'প্রাপক')}</th><th>{L('Message', 'বার্তা')}</th><th>{L('Status', 'অবস্থা')}</th></tr></thead>
            <tbody>
              {s.sms.log.map((m, i) => <tr key={i}><td className="mono">{new Date(m.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td className="mono">{m.to}</td><td style={{ maxWidth: 420 }}>{m.body}{m.error && <div className="muted" style={{ fontSize: 11.5 }}>{m.error}</div>}</td><td><span className={`badge ${SMS_ST[m.status]}`}>{m.status}</span></td></tr>)}
              {!s.sms.log.length && <tr><td colSpan="4" className="muted">{L('No messages yet.', 'এখনো কোনো বার্তা নেই।')}</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

/** Owner's end-of-day SMS, video consultation and the home-collection fee. */
function SmartTab() {
  const s = useStore();
  const L = useL();
  const dl = s.daily || { on: false, mobile: '', hour: 22, preview: { en: '', bn: '' } };
  const [f, setF] = useState({ on: dl.on, mobile: dl.mobile, hour: dl.hour });
  const [v, setV] = useState({ on: s.video?.on ?? true, base: s.video?.base || '' });
  const [fee, setFee] = useState(s.homeFee ?? 0);
  return (
    <div className="stack">
      <Panel title={L("Owner's end-of-day SMS", 'মালিকের দিনশেষের SMS')}>
        <div className="form-row"><label style={{ fontSize: 13.5 }}><input type="checkbox" checked={f.on} onChange={(e) => setF({ ...f, on: e.target.checked })} /> {L('Send the day\u2019s summary every evening', 'প্রতি রাতে দিনের সারাংশ পাঠান')}</label></div>
        <div className="form-row">
          <Field label={L('Owner mobile (up to 3, with commas)', 'মালিকের মোবাইল (কমা দিয়ে সর্বোচ্চ ৩টি)')}><input value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} placeholder="01711000000" inputMode="tel" /></Field>
          <Field sm label={L('At', 'সময়')}><select value={f.hour} onChange={(e) => setF({ ...f, hour: +e.target.value })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select></Field>
          <button className="btn g" style={{ alignSelf: 'flex-end' }} onClick={async () => { if (await A.dailySettings(f)) A.say('Saved', 'সেভ হয়েছে', true); }}>{L('Save', 'সেভ')}</button>
          <button className="btn o" style={{ alignSelf: 'flex-end' }} disabled={!dl.mobile} onClick={async () => { if (await A.dailySend()) A.say('Queued: see the SMS list', 'পাঠানো হয়েছে: SMS তালিকা দেখুন', true); }}>{L('Send now', 'এখনই পাঠান')}</button>
        </div>
        <div className="sms-preview"><small>{L("Today's message so far", 'আজকের বার্তা (এখন পর্যন্ত)')}</small>{L(dl.preview.en, dl.preview.bn)}</div>
        <p className="note">{dl.last ? `${L('Last sent', 'শেষ পাঠানো')}: ${dl.last}. ` : ''}{L('Money and counts only, no patient names. It goes through the SMS gateway (SMS tab).', 'শুধু টাকা আর সংখ্যা, কোনো রোগীর নাম নয়। SMS গেটওয়ে দিয়ে যায় (SMS ট্যাব)।')}</p>
      </Panel>

      <Panel title={L('Video consultation', 'ভিডিও কনসালটেশন')}>
        <div className="form-row"><label style={{ fontSize: 13.5 }}><input type="checkbox" checked={v.on} onChange={(e) => setV({ ...v, on: e.target.checked })} /> {L('Patients may book a video consultation', 'রোগী ভিডিও কনসালটেশন বুক করতে পারবেন')}</label></div>
        <div className="form-row">
          <Field label={L('Video server (empty = meet.jit.si)', 'ভিডিও সার্ভার (ফাঁকা = meet.jit.si)')}><input value={v.base} onChange={(e) => setV({ ...v, base: e.target.value })} placeholder="https://meet.jit.si" /></Field>
          <button className="btn g" style={{ alignSelf: 'flex-end' }} onClick={async () => { if (await A.videoSettings(v.on, v.base)) A.say('Saved', 'সেভ হয়েছে', true); }}>{L('Save', 'সেভ')}</button>
        </div>
        <p className="note">{L('Each video serial gets its own private room link, sent to the patient by SMS and shown in the patient app. The doctor opens it with "Start video call" on the Doctor screen. meet.jit.si is a free outside service; it asks the first person in a room (the doctor) to sign in with Google or GitHub. A self-hosted Jitsi server avoids that.', 'প্রতিটি ভিডিও সিরিয়ালের আলাদা প্রাইভেট রুম লিংক হয়, যা রোগীকে SMS-এ ও রোগী অ্যাপে দেওয়া হয়। ডাক্তার Doctor স্ক্রিনে "ভিডিও কল শুরু" চেপে খোলেন। meet.jit.si একটি ফ্রি বাইরের সার্ভিস; রুমে প্রথম ঢোকা মানুষকে (ডাক্তার) Google বা GitHub দিয়ে সাইন ইন করতে বলে। নিজের Jitsi সার্ভার থাকলে সেটা লাগে না।')}</p>
      </Panel>

      <Panel title={L('Home sample collection', 'হোম স্যাম্পল কালেকশন')}>
        <div className="form-row">
          <Field sm label={L('Visit fee (৳)', 'ভিজিট ফি (৳)')}><input type="number" min="0" value={fee} onChange={(e) => setFee(e.target.value)} /></Field>
          <button className="btn g" style={{ alignSelf: 'flex-end' }} onClick={async () => { if (await A.homeFee(+fee || 0)) A.say('Saved', 'সেভ হয়েছে', true); }}>{L('Save', 'সেভ')}</button>
        </div>
        <p className="note">{L('Patients book on the public page', 'রোগীরা পাবলিক পেজে বুক করেন')}: <a href="/home-collection" target="_blank" rel="noreferrer">{window.location.origin}/home-collection</a>. {L('Bookings appear under Diagnostics → Home collection.', 'বুকিং দেখা যায় ডায়াগনস্টিক → হোম কালেকশন-এ।')}</p>
      </Panel>
    </div>
  );
}

export default function Settings() {
  const L = useL();
  const [tab, setTab] = useState('hospital');
  return (
    <Page title={L('Admin panel', 'অ্যাডমিন প্যানেল')} sub={L('Your centre’s own data. Every change here is written to the audit log.', 'আপনার সেন্টারের নিজস্ব তথ্য। এখানকার প্রতিটি পরিবর্তন অডিট লগে লেখা হয়।')}>
      <div className="tabs" role="tablist">{TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{L.p(label)}</button>)}</div>
      {tab === 'hospital' && <HospitalTab />}
      {tab === 'doctors' && <DoctorsTab />}
      {tab === 'tests' && <TestsTab />}
      {tab === 'meds' && <MedsTab />}
      {tab === 'beds' && <BedsTab />}
      {tab === 'stock' && <StockTab />}
      {tab === 'analyser' && <AnalyserTab />}
      {tab === 'sms' && <SmsTab />}
      {tab === 'smart' && <SmartTab />}
    </Page>
  );
}
