import { useEffect, useState } from 'react';
import { A, useStore, useL, testOf, flagOf, refRange, withCalc } from '../store.js';
import { Page, Panel, Spark } from './ui.jsx';
import ResultFiles from './ResultFiles.jsx';

const clockOf = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const refText = (p, sex) => { const r = refRange(p, sex); return r ? `${r[0]} – ${r[1]}` : ''; };

/** Lab worklist: technologist enters the result, consultant verifies. Only verified results print as final. */
export default function Laboratory() {
  const s = useStore();
  const L = useL();
  const [sel, setSel] = useState(null); // barcode
  const [val, setVal] = useState({});
  const rows = s.dx.filter((x) => !x.delivered && !x.cancelled).flatMap((x) => x.items.filter((i) => i.st === 'collected').map((i) => ({ x, i })));
  const open = rows.find((r) => r.i.bc === sel);
  const canEnter = ['admin', 'lab'].includes(s.role);
  const canVerify = ['admin', 'cons'].includes(s.role);

  function pick(r) {
    const t = testOf(r.i); const v = { ...r.i.val };
    t.params.forEach((p) => { if (p.type === 'text' && v[p.k] == null) v[p.k] = p.def; });
    setSel(r.i.bc); setVal(v);
  }
  const live = open ? withCalc(testOf(open.i), val) : {};
  const [prev, setPrev] = useState([]);
  useEffect(() => { let on = true; setPrev([]); if (sel) A.trendFor(sel).then((r) => on && r && setPrev(r.points)); return () => { on = false; }; }, [sel]);
  const shortDay = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  // critical values and the delta check, as the server sees the saved result; the verify button asks before releasing
  const [flags, setFlags] = useState(null);
  const [ask, setAsk] = useState(null);       // { critNote, deltaOk } while the release needs a confirmation
  const savedKey = open ? `${open.x.id}/${open.i.bc}/${JSON.stringify(open.i.val)}/${open.i.entered}` : '';
  useEffect(() => {
    let on = true; setFlags(null); setAsk(null);
    if (open?.i.entered) A.dxCheck(open.x.id, open.i.bc).then((f) => on && setFlags(f));
    return () => { on = false; };
  }, [savedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const critOf = (p) => (s.tests[open?.i.code]?.params || []).find((q) => q.k === p.k)?.crit;
  const isCrit = (p, v) => { const c = critOf(p); const n = Number(v); return !!c && v !== '' && v != null && Number.isFinite(n) && ((c[0] != null && n < c[0]) || (c[1] != null && n > c[1])); };
  async function verify() {
    const f = flags || await A.dxCheck(open.x.id, open.i.bc);
    if (f && (f.critical.length || f.delta.length) && !ask) { setFlags(f); setAsk({ critNote: '', deltaOk: false }); return; }
    if (await A.dxVerify(open.x.id, open.i.bc, ask || {})) setAsk(null);
  }
  const recent = (s.alerts || []).filter((a) => a.kind === 'critical').slice(0, 5);

  return (
    <Page title={L('Lab worklist', 'ল্যাব ওয়ার্কলিস্ট')} sub={L('Collected samples and imaging orders waiting for a result or verification.', 'সংগ্রহ করা স্যাম্পল ও ইমেজিং অর্ডার — রেজাল্ট বা ভেরিফিকেশনের অপেক্ষায়।')}>
      {s.analyserQ?.length > 0 && (
        <Panel title={L('From the analyser — review before taking in', 'অ্যানালাইজার থেকে — নেওয়ার আগে দেখে নিন')} right={<span className="badge processing">{L.n(s.analyserQ.length)}</span>}>
          <div className="scroll-x">
            <table style={{ minWidth: 0 }}>
              <thead><tr><th>{L('Machine', 'মেশিন')}</th><th>{L('Sample', 'স্যাম্পল')}</th><th>{L('Values', 'মান')}</th><th /></tr></thead>
              <tbody>
                {s.analyserQ.map((r) => (
                  <tr key={r.id}>
                    <td>{r.machine}<div className="muted" style={{ fontSize: 11.5 }}>{clockOf(r.at)}</div></td>
                    <td><span className="mono">{r.bc}</span>{r.match ? <div className="muted" style={{ fontSize: 12 }}>{r.match.patient} · {r.match.code}</div> : <div className="badge bad">{L('No such sample', 'এই স্যাম্পল নেই')}</div>}</td>
                    <td className="mono" style={{ fontSize: 12.5 }}>{Object.entries(r.vals).map(([k, v]) => `${k} ${v}`).join(' · ')}</td>
                    <td><div className="form-row">
                      <button className="btn g" disabled={!r.match?.open || !canEnter} onClick={() => A.analyserApply(r.id)}>{L('Take in', 'নিন')}</button>
                      <button className="btn o" disabled={!canEnter} onClick={() => A.analyserIgnore(r.id)}>{L('Ignore', 'বাদ')}</button>
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="note">{L('Nothing the machine sends reaches a report until a technologist takes it in; verification stays with the consultant.', 'মেশিন যা পাঠায় টেকনোলজিস্ট না নেওয়া পর্যন্ত তা রিপোর্টে যায় না; ভেরিফিকেশন কনসালটেন্টের হাতেই থাকে।')}</p>
        </Panel>
      )}
      {recent.length > 0 && (
        <Panel title={L('Critical values released (last 7 days)', 'রিলিজ হওয়া ক্রিটিক্যাল ভ্যালু (গত ৭ দিন)')} className="crit-panel">
          <ul className="crit-list">
            {recent.map((a) => (
              <li key={a.id}><b>{a.patient}</b> <span className="mono">{a.dx}</span> · {a.detail.map((d) => `${d.name} ${d.v} ${d.unit}`).join(', ')}
                <small>{L('Told', 'জানানো হয়েছে')}: {a.note} · {a.by} · {clockOf(a.at)}</small></li>
            ))}
          </ul>
        </Panel>
      )}
      <div className="grid-2">
        <Panel title={L('Worklist', 'ওয়ার্কলিস্ট')}>
          <div className="scroll-x">
            <table>
              <thead><tr><th>{L('Barcode', 'বারকোড')}</th><th>{L('Patient', 'রোগী')}</th><th>{L('Test', 'টেস্ট')}</th><th>{L('Status', 'অবস্থা')}</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.i.bc} className={sel === r.i.bc ? 'sel' : ''}>
                    <td className="mono">{r.i.bc}</td><td>{r.x.patient}</td>
                    <td>{r.i.code}<div className="muted" style={{ fontSize: 11.5 }}>{testOf(r.i).dept}</div></td>
                    <td>{r.i.verified ? <span className="badge verified">{L('Verified', 'ভেরিফাইড')}</span> : r.i.entered ? <span className="badge processing">{L('To verify', 'ভেরিফাই বাকি')}</span> : <span className="badge pending">{L('Result pending', 'রেজাল্ট বাকি')}</span>}</td>
                    <td><button className="btn o" onClick={() => pick(r)}>{L('Open', 'খুলুন')}</button></td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan="5" className="muted">{L('Nothing waiting.', 'কিছু বাকি নেই')}</td></tr>}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title={open ? testOf(open.i).name : L('Result entry', 'রেজাল্ট এন্ট্রি')}>
          {!open ? <p className="muted" style={{ fontSize: 13.5 }}>{L('Open a row from the worklist.', 'ওয়ার্কলিস্ট থেকে একটি সারি খুলুন।')}</p> : (
            <>
              <p className="muted" style={{ fontSize: 13, marginBottom: 12 }}>{open.x.patient} · {L.n(open.x.age)} {L('y', 'বছর')} · {open.x.sex === 'f' ? L('Female', 'নারী') : L('Male', 'পুরুষ')} · <span className="mono">{open.i.bc}</span></p>
              {testOf(open.i).params.map((p) => {
                const fl = flagOf(p, live[p.k], open.x.sex);
                return p.type === 'text' ? (
                  <div key={p.k} style={{ marginBottom: 10 }}>
                    <label style={{ fontSize: 12.5 }} className="muted">{p.name}</label>
                    <textarea className="inp" rows={p.def.length > 60 ? 3 : 1} style={{ width: '100%', display: 'block' }} disabled={open.i.verified || !canEnter} value={val[p.k] ?? ''} onChange={(e) => setVal({ ...val, [p.k]: e.target.value })} />
                  </div>
                ) : (
                  <div className="total-line" key={p.k} style={{ alignItems: 'center', gap: 8 }}>
                    <span style={{ flex: 1 }}>{p.name}<div className="muted" style={{ fontSize: 11.5 }}>{refText(p, open.x.sex)} {p.unit}</div></span>
                    {prev.length > 0 && (() => {
                      const hist = prev.map((q) => Number(q.val[p.k])).filter((x) => Number.isFinite(x));
                      const last = prev[prev.length - 1]; const lv = last.val[p.k];
                      return lv == null || lv === '' ? null : <span className="muted" style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 4 }} title={L('Earlier results', 'আগের রেজাল্ট')}>{L('Before', 'আগে')} {lv} <small>({shortDay(last.at)})</small><Spark values={[...hist, Number(live[p.k])]} bad={!!fl} /></span>;
                    })()}
                    {isCrit(p, live[p.k]) ? <span className="badge crit">{L('Critical', 'ক্রিটিক্যাল')}</span>
                      : fl && <span className={`badge ${fl}`}>{fl === 'H' ? L('High', 'বেশি') : L('Low', 'কম')}</span>}
                    {(() => {
                      const last = prev.length ? Number(prev[prev.length - 1].val[p.k]) : NaN; const v = Number(live[p.k]);
                      if (!last || !Number.isFinite(last) || live[p.k] === '' || live[p.k] == null || !Number.isFinite(v)) return null;
                      const pct = Math.round(((v - last) / Math.abs(last)) * 100);
                      return Math.abs(pct) >= 50 ? <span className="badge delta" title={L('Big change since the last report: check the sample', 'আগের রিপোর্টের তুলনায় বড় পরিবর্তন: স্যাম্পল মিলিয়ে দেখুন')}>Δ {pct > 0 ? '+' : ''}{L.n(pct)}%</span> : null;
                    })()}
                    <input className="inp sm" type="number" step="any" disabled={!!p.calc || open.i.verified || !canEnter} value={live[p.k] ?? ''} onChange={(e) => setVal({ ...val, [p.k]: e.target.value })} />
                  </div>
                );
              })}
              <ResultFiles x={open.x} i={open.i} canAttach={['admin', 'lab', 'cons'].includes(s.role)} admin={s.role === 'admin'} />
              {flags && !open.i.verified && (flags.critical.length > 0 || flags.delta.length > 0) && (
                <div className="lab-warn">
                  {flags.critical.length > 0 && <p><b>⚠ {L('Critical value', 'ক্রিটিক্যাল ভ্যালু')}:</b> {flags.critical.map((c) => `${c.name} ${c.v} ${c.unit} (${c.high ? '>' : '<'} ${c.high ? c.hi : c.lo})`).join(', ')}. {L('Tell the doctor or the patient at once.', 'এখনই ডাক্তার বা রোগীকে জানান।')}</p>}
                  {flags.delta.length > 0 && <p><b>Δ {L('Delta check', 'ডেল্টা চেক')}:</b> {flags.delta.map((d) => `${d.name} ${d.prev} → ${d.v} (${d.pct > 0 ? '+' : ''}${d.pct}%)`).join(', ')}{flags.prevAt ? ` · ${L('last report', 'আগের রিপোর্ট')} ${shortDay(flags.prevAt)}` : ''}. {L('Make sure this is the right patient\'s sample.', 'নিশ্চিত হোন এটা সঠিক রোগীর স্যাম্পল।')}</p>}
                  {ask && (
                    <div className="lab-ask">
                      {flags.critical.length > 0 && <label>{L('Whom did you tell? (name, by phone or in person)', 'কাকে জানিয়েছেন? (নাম, ফোনে না সরাসরি)')}
                        <input className="inp" value={ask.critNote} onChange={(e) => setAsk({ ...ask, critNote: e.target.value })} placeholder={L('e.g. Dr. Kamrul, by phone 4:10 pm', 'যেমন: ডা. কামরুল, ফোনে বিকাল ৪:১০')} /></label>}
                      {flags.delta.length > 0 && <label className="chk"><input type="checkbox" checked={ask.deltaOk} onChange={(e) => setAsk({ ...ask, deltaOk: e.target.checked })} /> {L('I checked the sample and the patient: the result is right', 'স্যাম্পল ও রোগী মিলিয়ে দেখেছি: রেজাল্ট সঠিক')}</label>}
                    </div>
                  )}
                </div>
              )}
              <div className="form-row" style={{ marginTop: 14 }}>
                {canEnter && !open.i.verified && testOf(open.i).params.length > 0 && <button className="btn" onClick={() => A.dxResult(open.x.id, open.i.bc, val)}>{L('Save result', 'রেজাল্ট সেভ')}</button>}
                {canVerify && open.i.entered && !open.i.verified && <button className="btn g" disabled={!!ask && ((flags?.critical.length && !ask.critNote.trim()) || (flags?.delta.length && !ask.deltaOk))} onClick={verify}>✓ {ask ? L('Release with this note', 'এই নোটসহ রিলিজ') : L('Verify & release', 'ভেরিফাই ও রিলিজ')}</button>}
                {ask && <button className="btn o" onClick={() => setAsk(null)}>{L('Not now', 'এখন না')}</button>}
                {open.i.verified && <span className="badge verified">{L('Verified by', 'ভেরিফাই করেছেন')} {open.i.by}</span>}
              </div>
              <p className="note">{L('The technologist saves; only the consultant can verify and release. An unverified report prints only with a DRAFT watermark.', 'টেকনোলজিস্ট সেভ করেন; শুধু কনসালট্যান্ট ভেরিফাই ও রিলিজ করতে পারেন। ভেরিফাই ছাড়া রিপোর্ট শুধু DRAFT ওয়াটারমার্কসহ প্রিন্ট হয়।')}</p>
            </>
          )}
        </Panel>
      </div>
    </Page>
  );
}
