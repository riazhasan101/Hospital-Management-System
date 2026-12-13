import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { A, useStore, useL, TESTS } from '../store.js';
import { Page, Panel } from './ui.jsx';

export const REF_KINDS = { doctor: ['Doctor', 'ডাক্তার'], agent: ['Agent', 'এজেন্ট'], clinic: ['Clinic / hospital', 'ক্লিনিক / হাসপাতাল'], other: ['Other', 'অন্যান্য'] };
const METHODS = { cash: ['Cash', 'নগদ'], bkash: ['bKash', 'বিকাশ'], nagad: ['Nagad', 'নগদ (মোবাইল)'], bank: ['Bank', 'ব্যাংক'], other: ['Other', 'অন্যান্য'] };
const blank = { id: null, name: '', kind: 'doctor', mobile: '', degrees: '', address: '', rate: '', active: true };

/** Rules for one referrer: a rate for one department or one test, beating the referrer's own %. */
function Rules({ r, reload }) {
  const L = useL();
  const depts = [...new Set(Object.values(TESTS).map((t) => t.dept))].sort();
  const [f, setF] = useState({ scope: 'test', k: '', mode: 'pct', value: '' });
  const label = (x) => (x.scope === 'test' ? `${x.k} · ${TESTS[x.k]?.name || ''}` : `${L('Department', 'ডিপার্টমেন্ট')}: ${x.k}`);
  const save = async (o) => { if ((await A.referralRuleSave({ referrer: r.id, ...o })) !== false) { setF({ ...f, k: '', value: '' }); reload(); } };
  return (
    <>
      <table style={{ minWidth: 0 }}>
        <tbody>
          {r.rules.map((x) => (
            <tr key={x.scope + x.k}>
              <td>{label(x)}</td>
              <td className="mono" style={{ textAlign: 'right' }}>{x.mode === 'fixed' ? `${L.money(x.value)} ${L('per test', 'প্রতি টেস্ট')}` : `${L.n(x.value)}%`}</td>
              <td style={{ textAlign: 'right' }}><button className="btn o" onClick={() => save({ scope: x.scope, k: x.k, value: '' })}>{L('Remove', 'বাদ দিন')}</button></td>
            </tr>
          ))}
          {!r.rules.length && <tr><td className="muted">{L(`No rules: every test earns ${r.rate}%.`, `কোনো নিয়ম নেই: সব টেস্টে ${L.n(r.rate)}%।`)}</td></tr>}
        </tbody>
      </table>
      <div className="form-row" style={{ marginTop: 10 }}>
        <select value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value, k: '' })} aria-label={L('Rule for', 'নিয়ম কিসের জন্য')}>
          <option value="test">{L('One test', 'একটি টেস্ট')}</option><option value="dept">{L('A department', 'একটি ডিপার্টমেন্ট')}</option>
        </select>
        <select value={f.k} onChange={(e) => setF({ ...f, k: e.target.value })} aria-label={L('Test or department', 'টেস্ট বা ডিপার্টমেন্ট')}>
          <option value="">{L('Pick…', 'বাছুন…')}</option>
          {f.scope === 'test' ? Object.entries(TESTS).map(([c, t]) => <option key={c} value={c}>{c} · {t.name}</option>) : depts.map((d) => <option key={d}>{d}</option>)}
        </select>
        <select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })} aria-label={L('Kind of commission', 'কমিশনের ধরন')}>
          <option value="pct">%</option><option value="fixed">{L('৳ per test', '৳ প্রতি টেস্ট')}</option>
        </select>
        <input className="inp sm" type="number" min="0" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} placeholder={f.mode === 'pct' ? '%' : '৳'} />
        <button className="btn" disabled={!f.k || f.value === ''} onClick={() => save(f)}>{L('Save rule', 'নিয়ম সেভ')}</button>
      </div>
    </>
  );
}

/** Admin: who refers patients, what each test earns them, what has been paid, and what is owed. */
export default function Referrals() {
  const s = useStore();
  const L = useL();
  const [from, setFrom] = useState(s.today.slice(0, 8) + '01');
  const [to, setTo] = useState(s.today);
  const [d, setD] = useState(null);
  const [pick, setPick] = useState(null);           // { id, tab }
  const [edit, setEdit] = useState(blank);
  const [add, setAdd] = useState(blank);
  const [pay, setPay] = useState({ amount: '', method: 'cash', note: '' });
  const [recalc, setRecalc] = useState('');
  const load = () => A.referrals(from, to).then((x) => x && setD(x));
  useEffect(() => { if (from && to) load(); }, [from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = d?.referrers.find((x) => x.id === pick?.id);
  const open = (x, tab) => {
    setPick({ id: x.id, tab });
    if (tab === 'edit') setEdit({ ...x, rate: String(x.rate) });
    if (tab === 'pay') setPay({ amount: String(Math.max(x.balance, 0)), method: 'cash', note: '' });
    setRecalc('');
  };
  async function saveRef(f, done) {
    const { name, kind, mobile, degrees, address, active, id } = f;
    if ((await A.referrerSave({ name, kind, mobile, degrees, address, active, rate: +f.rate || 0, id: id || undefined })) !== false) { done(); load(); }
  }
  const t = d?.totals;
  const tabs = [['edit', L('Details', 'বিবরণ')], ['rules', L('Rules', 'নিয়ম')], ['pay', L('Pay', 'পরিশোধ')], ['recalc', L('Recalculate', 'আবার হিসাব')]];
  return (
    <Page title={L('Referral commission', 'রেফারেল কমিশন')} sub={L('Each test earns its referrer a commission when it is billed. Visible to the admin only.', 'প্রতিটি টেস্ট বিল হলে রেফারারের কমিশন হয়। শুধু অ্যাডমিন দেখেন।')}>
      <div className="form-row" style={{ marginBottom: 18 }}>
        <label className="field sm" style={{ flex: '0 0 160px' }}>{L('From', 'শুরু')}<input type="date" value={from} onChange={(x) => setFrom(x.target.value)} /></label>
        <label className="field sm" style={{ flex: '0 0 160px' }}>{L('To', 'শেষ')}<input type="date" value={to} onChange={(x) => setTo(x.target.value)} /></label>
        <button className="btn o" style={{ alignSelf: 'flex-end' }} onClick={() => { setFrom(s.today); setTo(s.today); }}>{L('Today', 'আজ')}</button>
        <button className="btn o" style={{ alignSelf: 'flex-end' }} onClick={() => { setFrom(s.today.slice(0, 8) + '01'); setTo(s.today); }}>{L('This month', 'এই মাস')}</button>
      </div>
      {t && (
        <div className="kpi-row">
          <div className="kpi"><span>{L('Referred invoices', 'রেফার করা ইনভয়েস')}</span><b>{L.n(t.invoices)}</b></div>
          <div className="kpi tone-signal"><span>{L('Commission earned', 'অর্জিত কমিশন')}</span><b>{L.money(t.earned)}</b></div>
          <div className="kpi"><span>{L('Paid in this period', 'এই সময়ে পরিশোধ')}</span><b>{L.money(t.paid)}</b></div>
          <div className="kpi tone-amber"><span>{L('Owed now (all dates)', 'এখন পাওনা (সব তারিখ)')}</span><b>{L.money(t.balance)}</b></div>
        </div>
      )}
      <div className="stack">
        <Panel title={L('Referrers', 'রেফারার')}>
          <div className="scroll-x">
            <table style={{ minWidth: 0 }}>
              <thead><tr>
                <th>{L('Referrer', 'রেফারার')}</th><th style={{ textAlign: 'right' }}>{L('Own rate', 'নিজস্ব হার')}</th><th style={{ textAlign: 'right' }}>{L('Invoices', 'ইনভয়েস')}</th>
                <th style={{ textAlign: 'right' }}>{L('Billed less discount', 'বিল − ডিসকাউন্ট')}</th><th style={{ textAlign: 'right' }}>{L('Earned', 'অর্জিত')}</th>
                <th style={{ textAlign: 'right' }}>{L('Paid', 'পরিশোধ')}</th><th style={{ textAlign: 'right' }}>{L('Owed now', 'এখন পাওনা')}</th><th />
              </tr></thead>
              <tbody>
                {(d?.referrers || []).map((x) => (
                  <tr key={x.id} style={x.active ? null : { opacity: 0.55 }}>
                    <td><b>{x.name}</b><div className="muted" style={{ fontSize: 12 }}>{L.p(REF_KINDS[x.kind])}{x.mobile && ` · ${x.mobile}`}{x.rules.length > 0 && ` · ${L.n(x.rules.length)} ${L('rules', 'নিয়ম')}`}{!x.active && ` · ${L('switched off', 'বন্ধ')}`}</div></td>
                    <td className="mono" style={{ textAlign: 'right' }}>{L.n(x.rate)}%</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{L.n(x.invoices)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{L.money(x.gross - x.discount)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{L.money(x.earned)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{L.money(x.paid)}</td>
                    <td className="mono" style={{ textAlign: 'right', color: x.balance > 0 ? 'var(--alert)' : undefined }}>{L.money(x.balance)}</td>
                    <td><div className="form-row" style={{ flexWrap: 'nowrap' }}>
                      <button className="btn o" onClick={() => open(x, 'edit')}>{L('Open', 'খুলুন')}</button>
                      <Link className="btn o" to={`/referral/${x.id}?from=${from}&to=${to}`}>{L('Statement', 'স্টেটমেন্ট')}</Link>
                    </div></td>
                  </tr>
                ))}
                {d && !d.referrers.length && <tr><td colSpan={8} className="muted">{L('No referrers yet. Add one below, or type a name at test billing.', 'এখনো কোনো রেফারার নেই। নিচে যোগ করুন, বা টেস্ট বিলিংয়ে নাম লিখুন।')}</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="note">{L('A rate change counts for new invoices; earlier invoices keep the commission they were billed with, unless you recalculate them.', 'হার বদলালে নতুন ইনভয়েসে প্রযোজ্য; আগের ইনভয়েস আগের কমিশনেই থাকে, যদি না আবার হিসাব করেন।')}</p>
        </Panel>

        {r && (
          <Panel title={r.name} right={<button className="btn o" onClick={() => setPick(null)}>{L('Close', 'বন্ধ')}</button>}>
            <div className="form-row" style={{ marginBottom: 12 }}>
              {tabs.map(([k, label]) => <button key={k} className={`btn o${pick.tab === k ? ' on' : ''}`} onClick={() => open(r, k)}>{label}</button>)}
            </div>
            {pick.tab === 'edit' && <RefForm f={edit} setF={setEdit} onSave={() => saveRef(edit, () => setPick(null))} />}
            {pick.tab === 'rules' && <Rules r={r} reload={load} />}
            {pick.tab === 'pay' && (
              <>
                <p>{L('Owed now', 'এখন পাওনা')}: <b className="mono">{L.money(r.balance)}</b></p>
                <div className="form-row">
                  <input className="inp sm" type="number" min="1" max={Math.max(r.balance, 0)} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} placeholder="৳" aria-label={L('Amount', 'পরিমাণ')} />
                  <select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })} aria-label={L('Paid by', 'পরিশোধের মাধ্যম')}>
                    {Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{L.p(v)}</option>)}
                  </select>
                  <input style={{ flex: 1, minWidth: 140 }} placeholder={L('Note (month, reference no.)', 'নোট (মাস, রেফারেন্স নং)')} value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} />
                  <button className="btn g" disabled={!(+pay.amount > 0)} onClick={async () => { if ((await A.referralPay({ referrer: r.id, amount: +pay.amount, method: pay.method, noteText: pay.note })) !== false) { setPay({ amount: '', method: 'cash', note: '' }); load(); } }}>{L('Record payment', 'পরিশোধ লিখুন')}</button>
                </div>
                <p className="note">{L('A payment is kept for ever and shows as a "Referral commission" expense of today.', 'পরিশোধ স্থায়ীভাবে থাকে এবং আজকের "Referral commission" খরচ হিসেবে দেখায়।')}</p>
              </>
            )}
            {pick.tab === 'recalc' && (
              <>
                <p>{L(`Works the commission out again with today's rate and rules for ${r.name}'s invoices from ${from} to ${to}.`, `${r.name}-এর ${from} থেকে ${to} পর্যন্ত ইনভয়েসের কমিশন আজকের হার ও নিয়মে আবার হিসাব হবে।`)}</p>
                <div className="form-row">
                  <input style={{ flex: 1, minWidth: 200 }} placeholder={L('Reason (required)', 'কারণ (আবশ্যক)')} value={recalc} onChange={(e) => setRecalc(e.target.value)} />
                  <button className="btn" onClick={async () => { const x = await A.referralRecalc({ referrer: r.id, frm: from, to, reason: recalc }); if (x) { A.say(`${x.invoices} invoices: ৳${x.before} → ৳${x.after}`, `${L.n(x.invoices)} ইনভয়েস: ৳${L.n(x.before)} → ৳${L.n(x.after)}`, true); setRecalc(''); load(); } }}>{L('Recalculate', 'আবার হিসাব')}</button>
                </div>
                <p className="note">{L('The old and new totals and your reason go to the audit log.', 'আগের ও নতুন মোট এবং কারণ অডিট লগে যায়।')}</p>
              </>
            )}
          </Panel>
        )}

        <Panel title={L('Add a referrer', 'রেফারার যোগ করুন')}>
          <RefForm f={add} setF={setAdd} onSave={() => saveRef(add, () => setAdd(blank))} />
        </Panel>
      </div>
    </Page>
  );
}

function RefForm({ f, setF, onSave }) {
  const L = useL();
  const up = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <>
      <div className="form-row">
        <input placeholder={L('Name', 'নাম')} value={f.name} onChange={up('name')} />
        <select value={f.kind} onChange={up('kind')} aria-label={L('Kind', 'ধরন')}>{Object.entries(REF_KINDS).map(([k, v]) => <option key={k} value={k}>{L.p(v)}</option>)}</select>
        <input placeholder={L('Mobile', 'মোবাইল')} value={f.mobile} onChange={up('mobile')} />
        <input className="inp sm" type="number" min="0" max="100" step="0.5" placeholder={L('Rate %', 'হার %')} value={f.rate} onChange={up('rate')} aria-label={L('Own rate %', 'নিজস্ব হার %')} />
      </div>
      <div className="form-row" style={{ marginTop: 8 }}>
        <input style={{ flex: 1 }} placeholder={L('Degrees / designation', 'ডিগ্রি / পদবি')} value={f.degrees} onChange={up('degrees')} />
        <input style={{ flex: 1 }} placeholder={L('Chamber / address', 'চেম্বার / ঠিকানা')} value={f.address} onChange={up('address')} />
        {f.id && <label><input type="checkbox" checked={!!f.active} onChange={up('active')} /> {L('Active', 'চালু')}</label>}
        <button className="btn g" onClick={onSave}>{f.id ? L('Save', 'সেভ') : L('Add', 'যোগ করুন')}</button>
      </div>
    </>
  );
}
