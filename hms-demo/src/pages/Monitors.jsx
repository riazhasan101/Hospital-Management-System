import { Link } from 'react-router-dom';
import { useStore, useL } from '../store.js';
import { Page, Panel } from './ui.jsx';

export default function Monitors() {
  const s = useStore();
  const L = useL();
  return (
    <Page title={L('Chamber monitors', 'চেম্বার মনিটর ম্যানেজমেন্ট')} sub={L('One screen per chamber, showing the live serial only.', 'প্রতি চেম্বারে একটি স্ক্রিন — শুধু লাইভ সিরিয়াল।')}>
      <div className="stack">
        <Panel>
          <div className="scroll-x">
            <table>
              <thead><tr><th>{L('Device', 'ডিভাইস')}</th><th>{L('Chamber', 'চেম্বার')}</th><th>{L('Doctor', 'ডাক্তার')}</th><th>{L('Status', 'অবস্থা')}</th><th /></tr></thead>
              <tbody>
                {s.doctors.filter((d) => d.active).map((d, i) => (
                  <tr key={d.id}>
                    <td className="mono">MON-0{i + 1}</td><td>{L('Room', 'রুম')} {L.n(d.room)}</td><td>{d.n}</td>
                    <td><span className="badge ok">{L('Online', 'অনলাইন')}</span></td>
                    <td><div className="form-row">
                      <Link className="btn g" to={`/monitor/${d.token}`}>▶ {L('Run fullscreen', 'ফুলস্ক্রিন চালান')}</Link>
                      <a className="btn o" href={`/monitor/${d.token}`} target="_blank" rel="noreferrer">{L('New window', 'নতুন উইন্ডো')}</a>
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title={L('How a monitor works', 'মনিটর কীভাবে কাজ করে')}>
          <ul className="note" style={{ margin: 0, paddingLeft: 18 }}>
            <li>{L("Each monitor is paired to one chamber by a secret link and cannot see another doctor's data.", 'প্রতিটি মনিটর গোপন টোকেন দিয়ে একটি চেম্বারের সাথে পেয়ার করা, অন্য ডাক্তারের ডেটা দেখতে পারে না।')}</li>
            <li>{L('Fullscreen shows only: now serving, next three, and delay/emergency status. No menu, no login, no clinical data.', 'ফুলস্ক্রিনে শুধু লাইভ সিরিয়াল: এখন চলছে, পরবর্তী ৩টি, আর দেরি/জরুরি স্ট্যাটাস। মেনু, লগইন, ক্লিনিক্যাল তথ্য কিছুই নেই।')}</li>
            <li>{L('Closing it needs the admin PIN (demo: 1234). Open it in a new window on the chamber TV and it follows this screen live.', 'বন্ধ করতে অ্যাডমিন PIN লাগে (ডেমো: 1234)। চেম্বারের টিভিতে নতুন উইন্ডোতে খুললে এই স্ক্রিনের সাথে লাইভ আপডেট হয়।')}</li>
          </ul>
        </Panel>
      </div>
    </Page>
  );
}
