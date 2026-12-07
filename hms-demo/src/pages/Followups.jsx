import { A, useStore, useL } from '../store.js';
import { Page, Panel } from './ui.jsx';

const ST = { overdue: ['Overdue', 'সময় পেরিয়েছে', 'bad'], today: ['Due today', 'আজ', 'warn'], upcoming: ['Upcoming', 'সামনে', 'processing'], done: ['Came back', 'এসেছেন', 'ok'] };
const ORDER = ['overdue', 'today', 'upcoming', 'done'];

/** Patients a doctor asked to come back: who is overdue, who is due, who has returned. */
export default function Followups() {
  const s = useStore();
  const L = useL();
  const rows = [...s.followups].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.day.localeCompare(b.day));
  const count = (k) => rows.filter((r) => r.status === k).length;
  const canBook = ['admin', 'mgr'].includes(s.role);
  return (
    <Page title={L('Follow-ups', 'ফলো-আপ')} sub={L('From two months back to two weeks ahead. Booking gives an ordinary serial in today’s queue.', 'গত দুই মাস থেকে সামনের দুই সপ্তাহ। বুক করলে আজকের কিউতে সাধারণ সিরিয়াল পায়।')}>
      <div className="kpi-row" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
        <div className="kpi tone-alert"><span>{L.p(ST.overdue)}</span><b>{L.n(count('overdue'))}</b></div>
        <div className="kpi tone-amber"><span>{L.p(ST.today)}</span><b>{L.n(count('today'))}</b></div>
        <div className="kpi"><span>{L.p(ST.upcoming)}</span><b>{L.n(count('upcoming'))}</b></div>
        <div className="kpi tone-signal"><span>{L.p(ST.done)}</span><b>{L.n(count('done'))}</b></div>
      </div>
      <Panel>
        <div className="scroll-x">
          <table>
            <thead><tr><th>{L('Due', 'তারিখ')}</th><th>{L('Patient', 'রোগী')}</th><th>{L('Mobile', 'মোবাইল')}</th><th>{L('Doctor', 'ডাক্তার')}</th><th>{L('Status', 'অবস্থা')}</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="mono">{r.day}</td><td>{r.patient}<div className="muted mono">{r.code}</div></td><td className="mono">{r.mobile || '—'}</td><td>{r.doctor}</td>
                  <td><span className={`badge ${ST[r.status][2]}`}>{L(ST[r.status][0], ST[r.status][1])}</span></td>
                  <td>{canBook && r.status !== 'done' && r.status !== 'upcoming' && <button className="btn g" onClick={() => A.followupBook(r.id)}>{L('Book serial today', 'আজ সিরিয়াল দিন')}</button>}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan="6" className="muted">{L('No follow-ups in this period.', 'এই সময়ে কোনো ফলো-আপ নেই।')}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="note">{L('Reminder SMS is not sent yet — call overdue patients from this list until an SMS gateway is connected.', 'রিমাইন্ডার SMS এখনো যায় না — SMS গেটওয়ে যুক্ত না হওয়া পর্যন্ত এই তালিকা দেখে ফোন করুন।')}</p>
      </Panel>
    </Page>
  );
}
