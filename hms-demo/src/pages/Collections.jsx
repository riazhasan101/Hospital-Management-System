import { useState } from 'react';
import { A, useStore, useL, clock } from '../store.js';
import { Page, Panel } from './ui.jsx';

/** Cash drawer: what this user should be holding since their last close, and the admin's view of everyone today. */
export default function Collections() {
  const s = useStore();
  const L = useL();
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const diff = counted === '' ? null : +counted - s.shift.expected;
  async function close() {
    if (counted === '') return A.say('Type the cash you counted', 'গোনা টাকার পরিমাণ লিখুন');
    if ((await A.shiftClose(+counted, note)) !== false) { setCounted(''); setNote(''); }
  }
  return (
    <Page title={L('Cash & shift closing', 'ক্যাশ ও শিফট ক্লোজ')} sub={L('Money you took since your last closing, minus refunds you gave.', 'শেষ ক্লোজের পর থেকে আপনার নেওয়া টাকা, ফেরত দেওয়া টাকা বাদে।')}>
      <div className="stack">
        <Panel title={L('My drawer', 'আমার ক্যাশ')}>
          <div className="kpi-row" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
            <div className="kpi"><span>{L('Should be in the drawer', 'ক্যাশে থাকার কথা')}</span><b>{L.money(s.shift.expected)}</b><em>{s.shift.since ? `${L('since', 'শুরু')} ${clock(s.shift.since, L)}` : L('no closing yet', 'এখনো ক্লোজ হয়নি')}</em></div>
            <div className="kpi"><span>{L('Counted', 'গোনা টাকা')}</span><b>{counted === '' ? '—' : L.money(+counted)}</b></div>
            <div className={`kpi tone-${diff ? 'alert' : 'signal'}`}><span>{L('Difference', 'পার্থক্য')}</span><b>{diff == null ? '—' : L.money(diff)}</b><em>{diff == null ? '' : diff === 0 ? L('matches', 'মিলেছে') : diff < 0 ? L('short', 'কম') : L('over', 'বেশি')}</em></div>
          </div>
          <div className="form-row">
            <input className="inp" type="number" placeholder={L('Cash counted (৳)', 'গোনা টাকা (৳)')} value={counted} onChange={(e) => setCounted(e.target.value)} />
            <input style={{ flex: 1, minWidth: 160 }} placeholder={L('Note (optional)', 'নোট (ঐচ্ছিক)')} value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="btn g" onClick={close}>{L('Close my shift', 'আমার শিফট ক্লোজ করুন')}</button>
          </div>
          <p className="note">{L('Closing writes the expected amount, the counted amount and the difference to the audit log, then starts your drawer again from zero.', 'ক্লোজ করলে হিসাবের টাকা, গোনা টাকা ও পার্থক্য অডিট লগে লেখা হয়, তারপর আপনার ক্যাশ শূন্য থেকে শুরু হয়।')}</p>
        </Panel>

        {s.role === 'admin' && (
          <div className="grid-2">
            <Panel title={L('Today by user', 'আজ ইউজার অনুযায়ী')}>
              <table>
                <thead><tr><th>{L('User', 'ইউজার')}</th><th>{L('Received', 'গৃহীত')}</th><th>{L('Refunded', 'ফেরত')}</th><th>{L('Pharmacy', 'ফার্মেসি')}</th><th>{L('Net', 'নিট')}</th></tr></thead>
                <tbody>
                  {s.collections.map((r) => <tr key={r.who}><td>{r.who}</td><td className="mono">{L.money(r.received)}</td><td className="mono">{L.money(r.refunded)}</td><td className="mono">{L.money(r.pharmacy)}</td><td className="mono"><b>{L.money(r.received - r.refunded + r.pharmacy)}</b></td></tr>)}
                  {!s.collections.length && <tr><td colSpan="5" className="muted">{L('No money taken today.', 'আজ কোনো টাকা নেওয়া হয়নি।')}</td></tr>}
                </tbody>
              </table>
            </Panel>
            <Panel title={L("Today's closings", 'আজকের ক্লোজিং')}>
              <table>
                <thead><tr><th>{L('User', 'ইউজার')}</th><th>{L('Time', 'সময়')}</th><th>{L('Expected', 'হিসাবে')}</th><th>{L('Counted', 'গোনা')}</th><th>{L('Diff.', 'পার্থক্য')}</th></tr></thead>
                <tbody>
                  {s.closes.map((r, i) => <tr key={i}><td>{r.who}{r.note && <div className="muted" style={{ fontSize: 11.5 }}>{r.note}</div>}</td><td>{clock(r.at, L)}</td><td className="mono">{L.money(r.expected)}</td><td className="mono">{L.money(r.counted)}</td><td className="mono">{r.counted - r.expected ? <span className="badge bad">{L.money(r.counted - r.expected)}</span> : '✓'}</td></tr>)}
                  {!s.closes.length && <tr><td colSpan="5" className="muted">{L('Nobody has closed yet.', 'এখনো কেউ ক্লোজ করেননি।')}</td></tr>}
                </tbody>
              </table>
            </Panel>
          </div>
        )}
      </div>
    </Page>
  );
}
