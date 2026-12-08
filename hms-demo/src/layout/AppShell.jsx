import { useEffect, useState } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { NAV_GROUPS, ROLES, homeFor } from '../data.js';
import { A, useStore, useL, HOSPITAL } from '../store.js';
import Icon from '../icons.jsx';

/** Waits for the session check, sends signed-out visitors to the login page. */
export function RequireAuth({ children }) {
  const { status } = useStore();
  const L = useL();
  if (status === 'loading') return <p className="muted" style={{ padding: 28 }}>{L('Loading…', 'লোড হচ্ছে…')}</p>;
  if (status !== 'ready') return <Navigate to="/login" replace />;
  return children;
}

function Shell() {
  const { role, big, sim, user, demo, theme } = useStore();
  const L = useL();
  const [open, setOpen] = useState(false);       // opened by a click: stays until closed
  const [peek, setPeek] = useState(false);       // opened by resting the mouse on the rail: closes when the mouse leaves
  const wide = () => window.matchMedia('(min-width:901px) and (hover:hover)').matches;
  const [term, setTerm] = useState('');
  const { pathname } = useLocation();
  const navigate = useNavigate();

  useEffect(() => { document.documentElement.classList.toggle('big', !!big); }, [big]);
  useEffect(() => { document.documentElement.lang = L.lang; }, [L.lang]);
  useEffect(() => {      // Esc closes the drawer
    if (!open) return undefined;
    const k = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]);

  // the server refuses anything outside a role's rights; this only keeps the menu honest
  const items = NAV_GROUPS.flatMap((g) => g.items);
  const here = items.find((i) => i.path === pathname) || items.find((i) => i.path !== '/app' && pathname.startsWith(i.path));
  if (here && !here.roles.includes(role)) return <Navigate to={homeFor(role)} replace />;
  const title = here ? L.p(here.label) : pathname === '/app/account' ? L('My account', 'আমার অ্যাকাউন্ট') : '';
  const initials = user.name.split(/\s+/).filter((w) => !/^dr\.?$/i.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

  return (
    <div className={`shell${open || peek ? ' open' : ''}${peek && !open ? ' peek' : ''}`}>
      {/* clicking the rail anywhere but on an icon opens the full menu */}
      <aside className="shell-sidebar" aria-label={L('Menu', 'মেনু')} onClick={(e) => { if (!open && !e.target.closest('a,button')) { setOpen(true); setPeek(false); } }}
        onMouseEnter={() => { if (!open && wide()) setPeek(true); }} onMouseLeave={() => setPeek(false)}>
        {/* the arrow on the rail's edge says the menu opens wider */}
        <button className="shell-edge" onClick={() => { setOpen(!open); setPeek(false); }} aria-expanded={open} aria-label={open ? L('Close the menu', 'মেনু বন্ধ করুন') : L('Open the full menu', 'পুরো মেনু খুলুন')} title={open ? L('Close the menu', 'মেনু বন্ধ করুন') : L('Open the full menu', 'পুরো মেনু খুলুন')}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={open || peek ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} /></svg>
        </button>
        <div className="shell-brand">{HOSPITAL.logo ? <><img className="shell-logo" src={HOSPITAL.logo} alt={HOSPITAL.short[0]} /><img className="shell-emblem" src="/emblem.png" alt="" /></> : <><span className="shell-brand-mark">{(HOSPITAL.short[0] || 'N').slice(0, 1)}</span><b>{L.p(HOSPITAL.short)}</b></>}
          {open && <button className="icon-btn shell-close" onClick={() => { setOpen(false); setPeek(false); }} aria-label={L('Close the menu', 'মেনু বন্ধ করুন')} title={L('Close the menu', 'মেনু বন্ধ করুন')}><Icon name="menu" /></button>}
        </div>
        <nav className="shell-nav">
          {NAV_GROUPS.map((group) => {
            const mine = group.items.filter((i) => i.roles.includes(role));
            if (!mine.length) return null;
            return (
              <div className="shell-group" key={group.label[0]}>
                <div className="shell-group-label">{L.p(group.label)}</div>
                {mine.map((item) => (
                  <NavLink key={item.key} to={item.path} end={item.path === '/app'} onClick={() => { setOpen(false); setPeek(false); }} title={L.p(item.label)}
                    className={({ isActive }) => `shell-link${isActive ? ' active' : ''}`}>
                    <Icon name={group.label[0] === 'Planned' ? 'planned' : item.key} /><span>{L.p(item.label)}</span>
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="shell-sidebar-foot">
          {L('Powered by Nirog', 'Nirog দ্বারা চালিত')}
          {demo && role === 'admin' && <><br />{L('Demo data', 'ডেমো ডেটা')} — <a href="#reset" onClick={(e) => { e.preventDefault(); A.reset(); }}>{L('reset everything', 'সব রিসেট')}</a></>}
        </div>
      </aside>
      <div className="shell-overlay" onClick={() => setOpen(false)} />

      <div className="shell-main">
        <header className="shell-topbar">
          <button className="icon-btn shell-menu" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={L('Open or close the menu', 'মেনু খুলুন বা বন্ধ করুন')}><Icon name="menu" /></button>
          <div className="shell-title">{title}</div>
          {role !== 'pat' && (
            <form onSubmit={(e) => { e.preventDefault(); if (term.trim()) { navigate('/app/patients?q=' + encodeURIComponent(term.trim())); setTerm(''); } }} style={{ display: 'contents' }}>
              <input className="shell-search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder={L('Find a patient: name, mobile, ID', 'রোগী খুঁজুন: নাম, মোবাইল, আইডি')} aria-label={L('Find a patient', 'রোগী খুঁজুন')} />
            </form>
          )}
          <div className="shell-tools">
            {demo && ['admin', 'mgr'].includes(role) && <button className={`btn hide-sm ${sim ? 'w' : 'o'}`} onClick={() => A.toggleSim()}>{sim ? L('⏸ Stop', '⏸ থামান') : L('▶ Auto simulation', '▶ অটো সিমুলেশন')}</button>}
            <button className="icon-btn hide-sm" onClick={() => A.set({ big: !big })} title={L('Text size', 'লেখার আকার')} aria-label={L('Text size', 'লেখার আকার')}><Icon name="text" /></button>
            <button className="icon-btn" onClick={() => A.set({ theme: theme === 'dark' ? 'light' : 'dark' })} title={theme === 'dark' ? L('Light mode', 'লাইট মোড') : L('Dark mode', 'ডার্ক মোড')} aria-label={theme === 'dark' ? L('Light mode', 'লাইট মোড') : L('Dark mode', 'ডার্ক মোড')}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
            <button className="btn o" onClick={() => A.set({ lang: L.lang === 'bn' ? 'en' : 'bn' })}>{L('বাংলা', 'English')}</button>
            <NavLink to="/app/account" className="shell-user" title={L('My account', 'আমার অ্যাকাউন্ট')}>
              <span className="shell-avatar" style={{ display: 'grid' }}>{initials}</span>
              <span>{user.name}<small className="muted" style={{ display: 'block', fontSize: 12 }}>{L.p(ROLES[role])}</small></span>
            </NavLink>
            <button className="icon-btn" onClick={async () => { await A.logout(); navigate('/login'); }} title={L('Sign out', 'সাইন আউট')} aria-label={L('Sign out', 'সাইন আউট')}><Icon name="logout" /></button>
          </div>
        </header>
        <main className="shell-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default function AppShell() {
  return <RequireAuth><Shell /></RequireAuth>;
}
