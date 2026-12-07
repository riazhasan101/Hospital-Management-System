import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ROLES, homeFor } from './data.js';
import { A, useL, useStore, HOSPITAL } from './store.js';
import Icon from './icons.jsx';
import './login.css';

/** Staff sign-in: a diagnostic-lab photo on the left, the form on a deep green panel on the right. */
export default function Login() {
  const { meta } = useStore();
  const [f, setF] = useState({ username: '', password: '' });
  const [show, setShow] = useState(false);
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
    <div className="lg-page">
      <aside className="lg-photo">
        <Link to="/" className="lg-brand">
          {HOSPITAL.logo
            ? <img className="lg-logo" src={HOSPITAL.logo} alt={L.p(HOSPITAL.name)} />
            : <><span className="lg-mark"><Icon name="laboratory" /></span><span>Nirog<small>{L('Hospital & diagnostic centre', 'হাসপাতাল ও ডায়াগনস্টিক সেন্টার')}</small></span></>}
        </Link>
        <blockquote>
          {L('“The serial, the report and the bill finally read from the same record.”', '“সিরিয়াল, রিপোর্ট আর বিল, সব এক রেকর্ড থেকে।”')}
          <cite>{meta.demo ? L('Demo environment, sample data', 'ডেমো, নমুনা ডেটা') : L.p(HOSPITAL.name)}</cite>
        </blockquote>
      </aside>

      <main className="lg-panel">
        <div className="lg-top">
          <Link to="/" className="lg-back">← {L('Back to home', 'হোমে ফিরুন')}</Link>
          <button type="button" className="lg-lang" onClick={() => A.set({ lang: L.lang === 'bn' ? 'en' : 'bn' })}>{L('বাংলা', 'EN')}</button>
        </div>

        <form className="lg-form" onSubmit={handleSubmit}>
          <h1>{L('Welcome back', 'আবার স্বাগতম')}</h1>
          <p className="lg-sub">{meta.demo ? L('Demo: pick a role to fill in its sample account.', 'ডেমো: একটি রোল বেছে নিলে তার নমুনা অ্যাকাউন্ট বসে যাবে।') : L('Use the account your admin gave you.', 'অ্যাডমিনের দেওয়া অ্যাকাউন্ট ব্যবহার করুন।')}</p>

          {meta.demo && (
            <div className="lg-roles">
              {(meta.demoUsers || []).map((u) => (
                <button type="button" key={u.username} className={f.username === u.username ? 'on' : ''} onClick={() => setF({ username: u.username, password: 'demo1234' })}>
                  {L.p(ROLES[u.role])}<small>{u.username}</small>
                </button>
              ))}
            </div>
          )}

          <label className="lg-field">{L('Username', 'ইউজারনেম')}
            <input type="text" autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
          </label>
          <label className="lg-field">{L('Password', 'পাসওয়ার্ড')}
            <span className="lg-pw">
              <input type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
              <button type="button" onClick={() => setShow(!show)}>{show ? L('Hide', 'লুকান') : L('Show', 'দেখান')}</button>
            </span>
          </label>
          <button type="submit" className="lg-submit" disabled={busy || !f.username || !f.password}>{busy ? L('Signing in…', 'সাইন ইন হচ্ছে…') : L('Sign in to dashboard', 'ড্যাশবোর্ডে প্রবেশ')} →</button>

          <div className="lg-pat">
            <span>{L('Patients (no password needed)', 'রোগী (পাসওয়ার্ড লাগবে না)')}</span>
            <div>
              <Link to="/reports">{L('Download your report', 'রিপোর্ট ডাউনলোড করুন')}</Link>
              <Link to="/home-collection">{L('Book home sample collection', 'হোম স্যাম্পল কালেকশন বুক')}</Link>
            </div>
          </div>
        </form>
        <p className="lg-foot">© {new Date().getFullYear()} <a href="https://rizotic.com" target="_blank" rel="noreferrer">Rizotic Technology</a></p>
      </main>
    </div>
  );
}
