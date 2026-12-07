import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { A, useStore, useL } from '../store.js';
import { Page, Panel } from './ui.jsx';

const ROLE = { all: ['Everyone', 'সবাই'], mgr: ['Reception', 'রিসেপশন'], asst: ['Assistant', 'সহকারী'], doc: ['Doctor', 'ডাক্তার'], lab: ['Lab', 'ল্যাব'], cons: ['Consultant', 'কনসালট্যান্ট'], ph: ['Pharmacy', 'ফার্মেসি'] };

/** Tasks for each role, the shift handover checklist, and alerts the system raises by itself. */
export default function Workflow() {
  const s = useStore();
  const L = useL();
  const [d, setD] = useState(null);
  const [t, setT] = useState({ title: '', role: 'all', due: '' });
  const [ticks, setTicks] = useState([]);
  const [note, setNote] = useState('');
  const [edit, setEdit] = useState(null);
  const load = () => A.workflow().then((r) => r && setD(r));
  useEffect(() => { load(); const h = setInterval(load, 15000); return () => clearInterval(h); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <Page title={L('Tasks & handover', 'কাজ ও হ্যান্ডওভার')} />;
  const boss = ['admin', 'mgr'].includes(s.role);
  const open = d.tasks.filter((x) => x.status === 'open');
  const done = d.tasks.filter((x) => x.status === 'done');
  const when = (ms) => new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <Page title={L('Tasks & handover', 'কাজ ও হ্যান্ডওভার')} sub={L('Alerts appear by themselves; tasks go to a role; each shift ends with the checklist.', 'অ্যালার্ট নিজে থেকেই আসে; কাজ একটি রোলকে দেওয়া হয়; প্রতি শিফট চেকলিস্ট দিয়ে শেষ হয়।')}>
      <div className="stack">
        {d.alerts.length > 0 && (
          <Panel title={L('Needs attention', 'নজর দিন')} right={<span className="badge bad">{L.n(d.alerts.length)}</span>}>
            {d.alerts.map((a) => <div key={a.k} className="form-row" style={{ justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid var(--line)' }}><span>{L(a.en, a.bn)}</span><Link className="btn o" to={a.to}>{L('Open', 'খুলুন')}</Link></div>)}
          </Panel>
        )}

        <div className="grid-2">
          <Panel title={L('Tasks', 'কাজ')} right={<span className="badge">{L.n(open.length)} {L('open', 'বাকি')}</span>}>
            {boss && (
              <div className="form-row" style={{ marginBottom: 10 }}>
                <input style={{ flex: 1, minWidth: 160 }} placeholder={L('New task…', 'নতুন কাজ…')} value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} />
                <select value={t.role} onChange={(e) => setT({ ...t, role: e.target.value })} aria-label={L('For', 'কার জন্য')}>{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{L.p(v)}</option>)}</select>
                <input type="date" aria-label={L('Due', 'তারিখ')} value={t.due} onChange={(e) => setT({ ...t, due: e.target.value })} />
                <button className="btn g" disabled={!t.title.trim()} onClick={async () => { if (await A.taskAdd(t)) { setT({ title: '', role: t.role, due: '' }); load(); } }}>{L('Add', 'যোগ')}</button>
              </div>
            )}
            {open.map((x) => (
              <label key={x.id} className="form-row" style={{ padding: '6px 0', borderTop: '1px solid var(--line)', alignItems: 'center' }}>
                <input type="checkbox" checked={false} onChange={async () => { if (await A.taskDone(x.id)) load(); }} />
                <span style={{ flex: 1 }}>{x.title}<span className="muted" style={{ fontSize: 12 }}> · {L.p(ROLE[x.role])}{x.due ? ` · ${x.due}` : ''} · {x.by}</span></span>
                {x.late && <span className="badge bad">{L('Late', 'দেরি')}</span>}
              </label>
            ))}
            {!open.length && <p className="muted" style={{ fontSize: 13.5 }}>{L('Nothing open.', 'কোনো কাজ বাকি নেই।')}</p>}
            {done.length > 0 && <details style={{ marginTop: 10 }}><summary className="muted">{L('Done in the last 3 days', 'গত ৩ দিনে সম্পন্ন')} ({L.n(done.length)})</summary>
              {done.map((x) => <label key={x.id} className="form-row muted" style={{ padding: '4px 0' }}><input type="checkbox" checked onChange={async () => { if (await A.taskDone(x.id, true)) load(); }} /><s>{x.title}</s> — {x.doneBy}</label>)}
            </details>}
          </Panel>

          <Panel title={L('Shift handover', 'শিফট হ্যান্ডওভার')}>
            {d.items.map((i) => <label key={i} className="form-row" style={{ padding: '5px 0' }}><input type="checkbox" checked={ticks.includes(i)} onChange={() => setTicks(ticks.includes(i) ? ticks.filter((x) => x !== i) : [...ticks, i])} />{i}</label>)}
            <input style={{ width: '100%', marginTop: 8 }} placeholder={L('Note for the next shift (optional)', 'পরের শিফটের জন্য নোট (ঐচ্ছিক)')} value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="btn g" style={{ marginTop: 10 }} onClick={async () => { if (await A.handoverSave({ checks: ticks, note })) { setTicks([]); setNote(''); load(); } }}>{L('Record handover', 'হ্যান্ডওভার সেভ')}</button>
            {d.last && <p className="note">{L('Last handover', 'শেষ হ্যান্ডওভার')}: {when(d.last.at)} · {d.last.by} · {d.last.checks.filter((c) => c.ok).length}/{d.last.checks.length}{d.last.note ? ` — ${d.last.note}` : ''}</p>}
            {s.role === 'admin' && (
              edit === null
                ? <button className="btn o" onClick={() => setEdit(d.items.join('\n'))}>{L('Edit checklist', 'চেকলিস্ট বদলান')}</button>
                : <div><textarea className="area" rows={5} value={edit} onChange={(e) => setEdit(e.target.value)} /><div className="form-row"><button className="btn g" onClick={async () => { if (await A.handoverItems(edit.split('\n'))) { setEdit(null); load(); } }}>{L('Save', 'সেভ')}</button><button className="btn o" onClick={() => setEdit(null)}>{L('Cancel', 'বাতিল')}</button></div><p className="note">{L('One line per check.', 'প্রতি লাইনে একটি।')}</p></div>
            )}
          </Panel>
        </div>

        {d.history.length > 0 && (
          <Panel title={L('Handover history', 'হ্যান্ডওভারের ইতিহাস')}>
            <div className="timeline">{d.history.map((h, i) => <div key={i}><time>{when(h.at)}</time><span>{h.by} · {h.done}/{h.of}{h.note ? ` — ${h.note}` : ''}</span></div>)}</div>
          </Panel>
        )}
      </div>
    </Page>
  );
}
