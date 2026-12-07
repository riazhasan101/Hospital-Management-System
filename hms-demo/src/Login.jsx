import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ROLES, homeFor } from './data.js';
import { A, useL, useStore, HOSPITAL } from './store.js';
import './auth.css';

export default function Login() {
  const { meta } = useStore();
  const [f, setF] = useState({ username: '', password: '' });
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const L = useL();

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    const role = await A.login(f.username.trim(), f.password);
    setBusy(false);
    if (role) navigate(homeFor(role));
  }

  return (
    <div className="auth">
      <div className="auth-side">
        <div className="auth-brand">{HOSPITAL.logo ? <img src={HOSPITAL.logo} alt={HOSPITAL.name[0]} style={{ height: 54, background: '#fff', borderRadius: 12, padding: '6px 12px' }} /> : <><span className="auth-brand-mark" />Nirog · নিরোগ</>}</div>
        <div className="auth-quote">
          <h2>{L('"The serial, the report and the bill finally read from the same record."', '“সিরিয়াল, রিপোর্ট আর বিল — সব এক রেকর্ড থেকে।”')}</h2>
          {meta.demo && <span>{L('DEMO ENVIRONMENT — SAMPLE DATA', 'ডেমো — নমুনা ডেটা')}</span>}
        </div>
        <div className="auth-side-foot">{L.p(HOSPITAL.name)}</div>
      </div>
      <div className="auth-form-wrap">
        <form className="auth-form" onSubmit={handleSubmit}>
          <h1>{L('Sign in', 'সাইন ইন')}</h1>
          <p className="auth-form-sub">{meta.demo ? L('Demo: pick a role to fill in its sample account.', 'ডেমো: একটি রোল বেছে নিলে তার নমুনা অ্যাকাউন্ট বসে যাবে।') : L('Use the account your admin gave you.', 'অ্যাডমিনের দেওয়া অ্যাকাউন্ট ব্যবহার করুন।')}</p>

          {meta.demo && (
            <div className="auth-role-row" style={{ flexWrap: 'wrap' }}>
              {(meta.demoUsers || []).map((u) => (
                <button type="button" key={u.username} style={{ flex: '1 1 30%' }} className={`auth-role${f.username === u.username ? ' active' : ''}`}
                  onClick={() => setF({ username: u.username, password: 'demo1234' })}>
                  {L.p(ROLES[u.role])}
                </button>
              ))}
            </div>
          )}

          <div className="auth-field">
            <label htmlFor="un">{L('Username', 'ইউজারনেম')}</label>
            <input id="un" type="text" autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
          </div>
          <div className="auth-field">
            <label htmlFor="pw">{L('Password', 'পাসওয়ার্ড')}</label>
            <input id="pw" type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          </div>
          <button type="submit" className="auth-submit" disabled={busy || !f.username || !f.password}>{L('Sign in', 'সাইন ইন')}</button>
          <div className="form-row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
            <Link to="/reports" className="auth-back" style={{ margin: 0 }}>{L('Patient? Download your report', 'রোগী? রিপোর্ট ডাউনলোড করুন')}</Link>
            <button type="button" className="btn o" onClick={() => A.set({ lang: L.lang === 'bn' ? 'en' : 'bn' })}>{L('বাংলা', 'English')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
