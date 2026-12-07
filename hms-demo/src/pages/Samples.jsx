import { A, useStore, useL, testOf } from '../store.js';
import { Page, Panel } from './ui.jsx';

const ST = { pending: ['To collect', 'নিতে হবে'], collected: ['Collected', 'নেওয়া হয়েছে'], rejected: ['Rejected', 'বাতিল'] };

export default function Samples() {
  const s = useStore();
  const L = useL();
  const rows = s.dx.filter((x) => !x.delivered && !x.cancelled).flatMap((x) => x.items.filter((i) => testOf(i).sample).map((i) => ({ x, i })));
  const todo = rows.filter((r) => r.i.st !== 'collected').length;
  return (
    <Page title={L('Sample collection', 'স্যাম্পল কালেকশন')} sub={L(`${todo} sample(s) waiting. Each tube carries its own barcode.`, `${L.n(todo)} টি স্যাম্পল বাকি। প্রতিটি টিউবে নিজস্ব বারকোড।`)}>
      <Panel>
        <div className="scroll-x">
          <table>
            <thead><tr><th>{L('Barcode', 'বারকোড')}</th><th>{L('Patient', 'রোগী')}</th><th>{L('Test', 'টেস্ট')}</th><th>{L('Sample', 'স্যাম্পল')}</th><th>{L('Status', 'অবস্থা')}</th><th /></tr></thead>
            <tbody>
              {rows.map(({ x, i }) => (
                <tr key={i.bc}>
                  <td><span className="barcode">{i.bc}</span></td>
                  <td>{x.patient}<div className="muted mono">{x.id}</div></td>
                  <td>{testOf(i).name}</td><td>{testOf(i).sample}</td>
                  <td><span className={`badge ${i.st}`}>{L.p(ST[i.st])}</span></td>
                  <td><div className="form-row">
                    {i.st !== 'collected' && <button className="btn g" onClick={() => A.dxSample(x.id, i.bc, 'collected')}>{i.st === 'rejected' ? L('Recollected', 'আবার নেওয়া হয়েছে') : L('Collected', 'নেওয়া হয়েছে')}</button>}
                    {i.st === 'collected' && !i.entered && <button className="btn o" onClick={() => A.dxSample(x.id, i.bc, 'rejected')}>{L('Reject sample', 'স্যাম্পল বাতিল')}</button>}
                  </div></td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan="6" className="muted">{L('No samples.', 'কোনো স্যাম্পল নেই')}</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </Page>
  );
}
