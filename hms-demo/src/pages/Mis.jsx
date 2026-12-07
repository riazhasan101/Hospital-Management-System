import { useEffect, useState } from 'react';
import { A, useStore, useL } from '../store.js';
import { Page, Panel } from './ui.jsx';

function csv(name, rows) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const text = '﻿' + [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Admin: commission rate per referrer and what is owed for the period. */
function RefRates({ rows, reload }) {
  const L = useL();
  const [v, setV] = useState({});
  const list = rows.filter((x) => x.ref !== 'Self');
  if (!list.length) return null;
  const total = list.reduce((n, x) => n + (x.commission || 0), 0);
  return (
    <Panel title={L('Referral commission', 'রেফারেল কমিশন')} right={<b className="mono">{L.money(total)}</b>}>
      <div className="scroll-x">
        <table style={{ minWidth: 0 }}>
          <thead><tr><th>{L('Referrer', 'রেফারার')}</th><th style={{ textAlign: 'right' }}>{L('Billed less discount', 'বিল − ডিসকাউন্ট')}</th><th>{L('Rate %', 'হার %')}</th><th style={{ textAlign: 'right' }}>{L('Commission', 'কমিশন')}</th></tr></thead>
          <tbody>
            {list.map((x) => (
              <tr key={x.ref}>
                <td>{x.ref}</td><td className="mono" style={{ textAlign: 'right' }}>{L.money(x.gross - x.discount)}</td>
                <td><input className="inp sm" type="number" min="0" max="100" step="0.5" style={{ width: 80 }} value={v[x.ref] ?? x.rate} onChange={(e) => setV({ ...v, [x.ref]: e.target.value })}
                  onBlur={async () => { if (v[x.ref] !== undefined && +v[x.ref] !== x.rate && await A.referralRate(x.ref, v[x.ref])) { setV({}); reload(); } }} /></td>
                <td className="mono" style={{ textAlign: 'right' }}>{L.money(x.commission)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">{L('Set the rate once; it applies to every period. Visible to the admin only.', 'হার একবার ঠিক করুন; সব সময়ের জন্য প্রযোজ্য। শুধু অ্যাডমিন দেখেন।')}</p>
    </Panel>
  );
}

function Table({ title, rows, cols, file }) {
  const L = useL();
  return (
    <Panel title={title} right={rows.length > 0 && <a href="#csv" onClick={(e) => { e.preventDefault(); csv(file, rows); }}>CSV ↓</a>}>
      <div className="scroll-x">
        <table style={{ minWidth: 0 }}>
          <thead><tr>{cols.map(([k, label, kind]) => <th key={k} style={kind ? { textAlign: 'right' } : null}>{label}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => <tr key={i}>{cols.map(([k, , kind]) => <td key={k} className={kind ? 'mono' : ''} style={kind ? { textAlign: 'right' } : null}>{kind === 'money' ? L.money(r[k]) : kind === 'num' ? L.n(r[k]) : r[k]}</td>)}</tr>)}
            {!rows.length && <tr><td colSpan={cols.length} className="muted">{L('Nothing in this period.', 'এই সময়ে কিছু নেই।')}</td></tr>}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** Management report for a date range: money in and out, departments, referrals, dues, expenses. */
export default function Mis() {
  const s = useStore();
  const L = useL();
  const [from, setFrom] = useState(s.today);
  const [to, setTo] = useState(s.today);
  const [r, setR] = useState(null);
  const [e, setE] = useState({ head: '', amount: '', note: '' });
  const load = () => A.reports(from, to).then((x) => x && setR(x));
  useEffect(() => { if (from && to) load(); }, [from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const month = () => { setFrom(s.today.slice(0, 8) + '01'); setTo(s.today); };
  const t = r?.totals;
  return (
    <Page title={L('Reports & accounts', 'রিপোর্ট ও হিসাব')} sub={L('Money actually received and paid out, by the day it happened.', 'যেদিন টাকা আসল বা গেল, সেদিনের হিসাবে।')}>
      <div className="form-row" style={{ marginBottom: 18 }}>
        <label className="field sm" style={{ flex: '0 0 160px' }}>{L('From', 'শুরু')}<input type="date" value={from} onChange={(x) => setFrom(x.target.value)} /></label>
        <label className="field sm" style={{ flex: '0 0 160px' }}>{L('To', 'শেষ')}<input type="date" value={to} onChange={(x) => setTo(x.target.value)} /></label>
        <button className="btn o" style={{ alignSelf: 'flex-end' }} onClick={() => { setFrom(s.today); setTo(s.today); }}>{L('Today', 'আজ')}</button>
        <button className="btn o" style={{ alignSelf: 'flex-end' }} onClick={month}>{L('This month', 'এই মাস')}</button>
      </div>
      {t && (
        <>
          <div className="kpi-row five">
            <div className="kpi tone-signal"><span>{L('Received', 'গৃহীত')}</span><b>{L.money(t.received)}</b></div>
            <div className="kpi"><span>{L('Refunded', 'ফেরত')}</span><b>{L.money(t.refunded)}</b></div>
            <div className="kpi"><span>{L('Pharmacy sales', 'ফার্মেসি বিক্রি')}</span><b>{L.money(t.pharmacy)}</b></div>
            <div className="kpi tone-amber"><span>{L('Expenses', 'খরচ')}</span><b>{L.money(t.expense)}</b></div>
            <div className={`kpi tone-${t.net < 0 ? 'alert' : 'signal'}`}><span>{L('Net cash', 'নিট ক্যাশ')}</span><b>{L.money(t.net)}</b><em>{L('Total due now', 'এখন মোট বাকি')} {L.money(r.dueTotal)}</em></div>
          </div>
          <div className="stack">
            <div className="grid-2">
              <Table title={L('By day', 'দিন অনুযায়ী')} file="nirog-by-day.csv" rows={r.days} cols={[['day', L('Day', 'দিন')], ['received', L('Received', 'গৃহীত'), 'money'], ['refunded', L('Refunded', 'ফেরত'), 'money'], ['pharmacy', L('Pharmacy', 'ফার্মেসি'), 'money'], ['expense', L('Expense', 'খরচ'), 'money']]} />
              <Panel title={L('Add an expense', 'খরচ যোগ করুন')}>
                <div className="form-row">
                  <input placeholder={L('Head (rent, reagent, salary…)', 'খাত (ভাড়া, রিএজেন্ট, বেতন…)')} value={e.head} onChange={(x) => setE({ ...e, head: x.target.value })} />
                  <input className="inp sm" type="number" min="0" placeholder="৳" value={e.amount} onChange={(x) => setE({ ...e, amount: x.target.value })} />
                  <input style={{ flex: 1, minWidth: 120 }} placeholder={L('Note', 'নোট')} value={e.note} onChange={(x) => setE({ ...e, note: x.target.value })} />
                  <button className="btn" onClick={async () => { if (await A.expenseAdd(e.head, +e.amount || 0, e.note)) { setE({ head: '', amount: '', note: '' }); load(); } }}>{L('Add', 'যোগ করুন')}</button>
                </div>
                <p className="note">{L('An expense is dated today and cannot be edited afterwards; it is written to the audit log.', 'খরচ আজকের তারিখে লেখা হয় এবং পরে বদলানো যায় না; অডিট লগে থাকে।')}</p>
              </Panel>
            </div>
            <div className="grid-2">
              <Table title={L('Tests by department', 'ডিপার্টমেন্ট অনুযায়ী টেস্ট')} file="nirog-departments.csv" rows={r.depts} cols={[['dept', L('Department', 'ডিপার্টমেন্ট')], ['tests', L('Tests', 'টেস্ট'), 'num'], ['amount', L('Billed', 'বিল'), 'money']]} />
              <Table title={L('Referred by', 'রেফার করেছেন')} file="nirog-referrals.csv" rows={r.referrals} cols={[['ref', L('Referrer', 'রেফারার')], ['invoices', L('Invoices', 'ইনভয়েস'), 'num'], ['gross', L('Billed', 'বিল'), 'money'], ['discount', L('Discount', 'ডিসকাউন্ট'), 'money']]} />
              {s.role === 'admin' && <RefRates rows={r.referrals} reload={load} />}
            </div>
            <div className="grid-2">
              <Table title={L('Tests', 'টেস্ট')} file="nirog-tests.csv" rows={r.tests} cols={[['code', L('Code', 'কোড')], ['name', L('Name', 'নাম')], ['count', L('Count', 'সংখ্যা'), 'num'], ['amount', L('Billed', 'বিল'), 'money']]} />
              <Table title={L('Patients by doctor', 'ডাক্তার অনুযায়ী রোগী')} file="nirog-doctors.csv" rows={r.doctors} cols={[['doctor', L('Doctor', 'ডাক্তার')], ['patients', L('Serials', 'সিরিয়াল'), 'num']]} />
            </div>
            <div className="grid-2">
              <Table title={`${L('Outstanding dues (all dates)', 'বকেয়া (সব তারিখ)')} · ${L.money(r.dueTotal)}`} file="nirog-dues.csv" rows={r.dues.map((d) => ({ ...d, at: new Date(d.at).toLocaleDateString('en-GB') }))} cols={[['id', '#'], ['patient', L('Patient', 'রোগী')], ['item', L('For', 'বিবরণ')], ['at', L('Date', 'তারিখ')], ['due', L('Due', 'বাকি'), 'money']]} />
              <Table title={L('Expenses', 'খরচ')} file="nirog-expenses.csv" rows={r.expenses} cols={[['day', L('Day', 'দিন')], ['head', L('Head', 'খাত')], ['note', L('Note', 'নোট')], ['by', L('By', 'কে')], ['amount', '৳', 'money']]} />
            </div>
          </div>
        </>
      )}
    </Page>
  );
}
