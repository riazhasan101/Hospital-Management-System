import { useState } from 'react';
import { ROLES } from '../data.js';
import { A, useStore, useL } from '../store.js';
import { Page, Panel } from './ui.jsx';

export default function Account() {
  const s = useStore();
  const L = useL();
  const [f, setF] = useState({ current: '', password: '', again: '' });
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save() {
    if (f.password !== f.again) return A.say('The two new passwords do not match', 'নতুন পাসওয়ার্ড দুটি মিলছে না');
    if (await A.passwordChange(f.current, f.password)) { setF({ current: '', password: '', again: '' }); A.say('Password changed', 'পাসওয়ার্ড বদলানো হয়েছে', true); }
  }
  return (
    <Page title={L('My account', 'আমার অ্যাকাউন্ট')} sub={`${s.user.name} · ${s.user.username} · ${L.p(ROLES[s.role])}`}>
      <Panel title={L('Change password', 'পাসওয়ার্ড বদলান')}>
        <div className="form-row">
          <input type="password" autoComplete="current-password" placeholder={L('Current password', 'বর্তমান পাসওয়ার্ড')} value={f.current} onChange={up('current')} />
          <input type="password" autoComplete="new-password" placeholder={L('New password (8+ characters)', 'নতুন পাসওয়ার্ড (৮+ অক্ষর)')} value={f.password} onChange={up('password')} />
          <input type="password" autoComplete="new-password" placeholder={L('New password again', 'নতুন পাসওয়ার্ড আবার')} value={f.again} onChange={up('again')} />
          <button className="btn g" onClick={save}>{L('Save', 'সেভ')}</button>
        </div>
        <p className="note">{L('Changing it signs you out on every other device.', 'বদলালে অন্য সব ডিভাইস থেকে সাইন আউট হয়ে যাবে।')}</p>
      </Panel>
    </Page>
  );
}
