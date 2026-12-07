import { useState } from 'react';
import { ROLES } from '../data.js';
import { A, useStore, useL } from '../store.js';
import { Page, Panel } from './ui.jsx';

const blank = { id: null, username: '', name: '', role: 'mgr', password: '', doctorId: '' };
const STAFF = Object.keys(ROLES).filter((r) => r !== 'pat');

/** Admin: staff accounts. Every change is written to the audit log. */
export default function Users() {
  const s = useStore();
  const L = useL();
  const [f, setF] = useState(blank);
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const needsDoctor = ['asst', 'doc'].includes(f.role);

  async function save() {
    const ok = await A.userSave({ id: f.id, username: f.username, name: f.name, role: f.role, password: f.password, doctorId: needsDoctor && f.doctorId ? +f.doctorId : null });
    if (ok) setF(blank);
  }
  return (
    <Page title={L('Users', 'ইউজার')} sub={L('Each person signs in with their own account; what they can do is decided by role on the server.', 'প্রত্যেকে নিজের অ্যাকাউন্টে সাইন ইন করেন; কে কী করতে পারবেন তা সার্ভারে রোল দিয়ে ঠিক হয়।')}>
      <div className="stack">
        <Panel title={f.id ? `${L('Edit', 'এডিট')}: ${f.username}` : L('New user', 'নতুন ইউজার')}>
          <div className="form-row">
            <input placeholder={L('Username', 'ইউজারনেম')} value={f.username} disabled={!!f.id} onChange={up('username')} autoComplete="off" />
            <input placeholder={L('Full name', 'পুরো নাম')} value={f.name} onChange={up('name')} />
            <select value={f.role} onChange={up('role')} aria-label={L('Role', 'রোল')}>{STAFF.map((r) => <option key={r} value={r}>{L.p(ROLES[r])}</option>)}</select>
            {needsDoctor && <select value={f.doctorId} onChange={up('doctorId')} aria-label={L('Doctor', 'ডাক্তার')}><option value="">{L('— doctor —', '— ডাক্তার —')}</option>{s.doctors.map((d) => <option key={d.id} value={d.id}>{d.n}</option>)}</select>}
            <input type="password" autoComplete="new-password" placeholder={f.id ? L('New password (optional)', 'নতুন পাসওয়ার্ড (ঐচ্ছিক)') : L('Password (8+ characters)', 'পাসওয়ার্ড (৮+ অক্ষর)')} value={f.password} onChange={up('password')} />
            <button className="btn g" onClick={save}>{L('Save', 'সেভ')}</button>
            {f.id && <button className="btn o" onClick={() => setF(blank)}>{L('Cancel', 'বাতিল')}</button>}
          </div>
        </Panel>
        <Panel>
          <div className="scroll-x">
            <table>
              <thead><tr><th>{L('Username', 'ইউজারনেম')}</th><th>{L('Name', 'নাম')}</th><th>{L('Role', 'রোল')}</th><th>{L('Status', 'অবস্থা')}</th><th /></tr></thead>
              <tbody>
                {s.users.map((u) => (
                  <tr key={u.id}>
                    <td className="mono">{u.username}</td><td>{u.name}</td><td>{L.p(ROLES[u.role])}</td>
                    <td><span className={`badge ${u.active ? 'ok' : 'bad'}`}>{u.active ? L('Active', 'চালু') : L('Disabled', 'বন্ধ')}</span></td>
                    <td><div className="form-row">
                      {u.role !== 'pat' && <button className="btn o" onClick={() => setF({ id: u.id, username: u.username, name: u.name, role: u.role, password: '', doctorId: u.doctorId || '' })}>{L('Edit / reset password', 'এডিট / পাসওয়ার্ড রিসেট')}</button>}
                      {u.id !== s.user.id && <button className="btn o" onClick={() => A.userActive(u.id, !u.active)}>{u.active ? L('Disable', 'বন্ধ করুন') : L('Enable', 'চালু করুন')}</button>}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </Page>
  );
}
