import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useStore, useL } from './store.js';

/** Shows the newest notification for a few seconds. Never shown on monitors or printable pages. */
export default function Toast() {
  const { log, flash, user } = useStore();
  const L = useL();
  const { pathname } = useLocation();
  const top = log[0];
  const seen = useRef({ user: user?.id, log: top?.id });
  const [show, setShow] = useState(null);
  useEffect(() => {
    if (seen.current.user !== user?.id) { seen.current = { user: user?.id, log: top?.id }; return; } // a new sign-in is not news
    if (!top || top.id === seen.current.log) return;
    seen.current.log = top.id; setShow(top);
  }, [top, user]);
  useEffect(() => { if (flash) setShow(flash); }, [flash]);
  useEffect(() => { if (!show) return; const h = setTimeout(() => setShow(null), 3800); return () => clearTimeout(h); }, [show]);
  if (!show || /^\/(monitor|report|receipt|labels|rx|admission|r)\//.test(pathname)) return null;
  return <div className="toast" role="status">{show.ch === '!' ? '⚠️' : show.ch === 'ok' ? '✓' : `📲 [${show.ch}]`} {L.p(show.m)}</div>;
}
