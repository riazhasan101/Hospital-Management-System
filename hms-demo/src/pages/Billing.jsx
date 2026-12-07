import { Link } from 'react-router-dom';
import { A, useStore, useL, invDue } from '../store.js';
import { Page, Panel } from './ui.jsx';

export default function Billing() {
  const s = useStore();
  const L = useL();
  const paid = s.kpi.today;
  const due = s.kpi.due;
  return (
    <Page title={L('Billing', 'বিলিং')} sub={L('One ledger for consultation, diagnostics and admission.', 'কনসালটেশন, ডায়াগনস্টিক ও ভর্তি — এক খাতায়।')}>
      <div className="kpi-row" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
        <div className="kpi tone-signal"><span>{L('Collected today', 'আজকের আদায়')}</span><b>{L.money(paid)}</b></div>
        <div className="kpi tone-alert"><span>{L('Total due', 'মোট বাকি')}</span><b>{L.money(due)}</b></div>
        <div className="kpi"><span>{L('Pharmacy sales', 'ফার্মেসি বিক্রি')}</span><b>{L.money(s.phSales)}</b></div>
      </div>
      <Panel title={L('Invoices', 'ইনভয়েস')}>
        <div className="scroll-x">
          <table>
            <thead><tr><th>#</th><th>{L('Patient', 'রোগী')}</th><th>{L('Details', 'বিবরণ')}</th><th>{L('Amount', 'টাকা')}</th><th>{L('Due', 'বাকি')}</th><th /></tr></thead>
            <tbody>
              {s.inv.slice(0, 40).map((x) => (
                <tr key={x.id}>
                  <td className="mono">{L.n(x.id)}</td><td>{x.p}</td><td>{L.p(x.it)}</td><td className="mono">{L.money(x.a)}</td>
                  <td className="mono">{!x.cancelled && invDue(x) ? L.money(invDue(x)) : x.rcv > x.a ? <span className="muted">{L('advance', 'অগ্রিম')} {L.money(x.rcv - x.a)}</span> : '—'}</td>
                  <td><div className="form-row">
                    {x.cancelled ? <span className="badge cancelled">{L('Cancelled', 'বাতিল')}</span> : invDue(x) ? <button className="btn g" onClick={() => A.pay(x.id)}>{L('Take payment', 'পেমেন্ট নিন')}</button> : <span className="badge ok">{L('Paid', 'পরিশোধিত')}</span>}
                    {x.dx && <Link className="btn o" to={`/receipt/${x.dx}`}>{L('Receipt', 'রিসিট')}</Link>}
                    {x.adm && <Link className="btn o" to={`/admission/${x.adm}`}>{L('Bill', 'বিল')}</Link>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </Page>
  );
}
