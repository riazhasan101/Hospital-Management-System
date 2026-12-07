import { useState } from 'react';
import { A, useStore, useL } from '../store.js';
import { Page, Panel } from './ui.jsx';

export default function Pharmacy() {
  const s = useStore();
  const L = useL();
  const [cart, setCart] = useState([]); // medicine ids
  const byId = Object.fromEntries(s.med.map((m) => [m.id, m]));
  const total = cart.reduce((a, id) => a + (byId[id]?.p || 0), 0);
  const inCart = (id) => cart.filter((x) => x === id).length;
  return (
    <Page title={L('Pharmacy', 'ফার্মেসি')} sub={L('Prescriptions from the doctors, stock and counter sale.', 'ডাক্তারের প্রেসক্রিপশন, স্টক ও কাউন্টার বিক্রি।')}>
      <Panel title={L('Prescriptions to dispense', 'ডিসপেন্স করার প্রেসক্রিপশন')} className="rxq">
        {!s.rxq.length && <p className="muted" style={{ fontSize: 13.5 }}>{L('No approved prescriptions waiting.', 'কোনো অনুমোদিত প্রেসক্রিপশন অপেক্ষায় নেই।')}</p>}
        {s.rxq.map((r) => (
          <div className="rx-card" key={r.id}>
            <div className="form-row" style={{ justifyContent: 'space-between' }}>
              <b>{r.patient} <span className="mono muted">{r.code}</span></b>
              <span className="muted" style={{ fontSize: 12.5 }}>{r.doctor}</span>
            </div>
            {r.allergies && <div className="allergy">⚠ {L('Allergy', 'অ্যালার্জি')}: {r.allergies}</div>}
            <ol>{r.rx.map((m) => <li key={m.name}>{m.name} — {m.dose || '—'}{m.days ? ` × ${L.n(m.days)} ${L('days', 'দিন')}` : ''}</li>)}</ol>
            <div className="form-row">
              {r.dispensed ? <span className="badge ok">{L('Dispensed', 'দেওয়া হয়েছে')}</span> : <button className="btn g" onClick={() => A.consultDispense(r.id)}>{L('Mark dispensed', 'দেওয়া হয়েছে')}</button>}
              <a className="btn o" href={`/rx/${r.id}`} target="_blank" rel="noreferrer">{L('Open prescription', 'প্রেসক্রিপশন খুলুন')}</a>
            </div>
          </div>
        ))}
      </Panel>
      <div style={{ height: 20 }} />
      <div className="grid-2">
        <Panel title={L('Stock', 'স্টক')}>
          <table>
            <thead><tr><th>{L('Medicine', 'ওষুধ')}</th><th>{L('Qty', 'পরিমাণ')}</th><th>{L('Price', 'দাম')}</th><th /></tr></thead>
            <tbody>
              {s.med.map((m) => (
                <tr key={m.id}>
                  <td>{m.n}</td>
                  <td className="mono">{L.n(m.q)} {m.q < m.low && <span className="badge bad">{L('Low stock', 'কম স্টক')}</span>}</td>
                  <td className="mono">{L.money(m.p)}</td>
                  <td><button className="btn o" disabled={m.q - inCart(m.id) < 1} onClick={() => setCart([...cart, m.id])}>+ {L('Cart', 'কার্ট')}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel title={L('Sale (POS)', 'বিক্রি (POS)')}>
          <p style={{ fontSize: 13.5 }}>{cart.length ? cart.map((id) => byId[id]?.n).join(', ') : <span className="muted">{L('Cart is empty', 'কার্ট খালি')}</span>}</p>
          <div className="kpi" style={{ padding: '10px 0' }}><b>{L.money(total)}</b></div>
          <div className="form-row">
            <button className="btn g" disabled={!cart.length} onClick={async () => { if (await A.sell(cart)) setCart([]); }}>{L('Complete sale', 'বিক্রি সম্পন্ন')}</button>
            {cart.length > 0 && <button className="btn o" onClick={() => setCart([])}>{L('Clear', 'মুছুন')}</button>}
          </div>
          <p className="note">{L("Today's pharmacy sales", 'আজকের ফার্মেসি বিক্রি')}: {L.money(s.phSales)}</p>
        </Panel>
      </div>
    </Page>
  );
}
