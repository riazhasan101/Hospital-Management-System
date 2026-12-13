import { flagOf, refRange } from '../store.js';
import { PageHead, PageFoot } from './Letterhead.jsx';

const fmt = (ts) => (ts ? new Date(ts).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }) : '—');

/** Where a value sits: the darker middle third is the reference range. */
function Range({ p, value, sex }) {
  const r = refRange(p, sex); const v = Number(value);
  if (!r || value === '' || value == null || isNaN(v)) return null;
  const span = (r[1] - r[0]) || 1; const pos = Math.min(Math.max((v - (r[0] - span)) / (3 * span), 0), 1);
  return <div className="range" aria-hidden="true"><i className={flagOf(p, value, sex) ? 'abn' : ''} style={{ left: `${pos * 100}%` }} /></div>;
}
export function Qr({ matrix }) {
  if (!matrix) return null;
  const n = matrix.length;
  return (
    <svg viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" role="img" aria-label="QR code to verify this report">
      <rect width={n} height={n} fill="#fff" />
      {matrix.map((row, y) => [...row].map((c, x) => (c === '1' ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#0f2219" /> : null)))}
    </svg>
  );
}

/**
 * The lab report as it prints. One component for the staff print page and the patient portal.
 * r: { id, patient, age, sex, ref, at, reportedAt, code, verifiedBy, hospital, items: [{ bc, val, t }] }
 */
/** fileUrl(f) gives the address of an attached picture; without it the sheet lists the files but prints no picture pages. */
export default function ReportSheet({ r, qr, draft, cancelled, pad, top = 45, fileUrl }) {
  const pics = fileUrl ? r.items.flatMap((i) => (i.files || []).filter((f) => f.mime !== 'application/pdf').map((f) => ({ i, f }))) : [];
  const depts = [...new Set(r.items.map((i) => i.t.dept))];
  const h = r.hospital;
  return (
    <>
    <div className="doc page">
      {(draft || cancelled) && <div className="doc-draft">{cancelled ? 'CANCELLED' : 'DRAFT'}</div>}
      {pad ? <div className="pad-top" style={{ height: `${top}mm` }} /> : (
        <PageHead hospital={h}>{qr && <div className="rep-qr" style={{ marginTop: 4 }}><Qr matrix={qr} /><span>Scan to verify</span></div>}</PageHead>
      )}
      <div className="pg-main">
        <div className="doc-meta" style={{ marginTop: 0 }}>
          <div><span>Patient</span> &nbsp;<b>{r.patient}</b></div><div><span>Invoice</span> &nbsp;<b>{r.id}</b></div>
          <div><span>Age / Sex</span> &nbsp;{r.age || '—'} Y / {r.sex === 'f' ? 'Female' : 'Male'}</div><div><span>Received</span> &nbsp;{fmt(r.at)}</div>
          <div><span>Referred by</span> &nbsp;{r.ref || 'Self'}</div><div><span>Reported</span> &nbsp;{fmt(r.reportedAt)}</div>
        </div>

        {!r.items.length && <p style={{ textAlign: 'center', marginTop: 40 }}>No result has been entered yet.</p>}
        {depts.map((dept) => (
          <div key={dept}>
            <h3>{dept}</h3>
            {r.items.filter((i) => i.t.dept === dept).map((i) => {
              const t = i.t; const numeric = t.params.filter((p) => p.type !== 'text'); const texts = t.params.filter((p) => p.type === 'text');
              return (
                <div key={i.bc} style={{ marginBottom: 10, breakInside: 'avoid' }}>
                  <h4>{t.name} <span className="muted" style={{ fontWeight: 400, fontSize: 11.5, float: 'right' }}>{t.sample ? `Sample: ${t.sample} · ` : ''}No. {i.bc}</span></h4>
                  {numeric.length > 0 && (
                    <table>
                      <thead><tr><th>Test</th><th>Result</th><th>Unit</th><th>Reference range</th><th style={{ width: '22%' }} /></tr></thead>
                      <tbody>
                        {numeric.map((p) => {
                          const fl = flagOf(p, i.val[p.k], r.sex); const ref = refRange(p, r.sex);
                          return <tr key={p.k}><td>{p.name}</td><td className={fl ? 'abn' : ''}>{i.val[p.k] ?? ''}{fl && ` ${fl}`}</td><td className="muted">{p.unit || ''}</td><td className="muted">{ref[0]} – {ref[1]}</td><td><Range p={p} value={i.val[p.k]} sex={r.sex} /></td></tr>;
                        })}
                      </tbody>
                    </table>
                  )}
                  {texts.length > 0 && <div className="doc-text">{texts.map((p) => <p key={p.k}><b>{p.name}:</b> {i.val[p.k] || '—'}</p>)}</div>}
                  {(i.files || []).map((f) => <p key={f.id} className="doc-attached"><b>Attached</b> {f.label} ({f.mime === 'application/pdf' ? 'PDF, given with this report' : 'picture, on a page after this report'})</p>)}
                </div>
              );
            })}
          </div>
        ))}

        <div className="pg-sign">
          <div>Medical technologist</div>
          <div style={{ textAlign: 'right' }}><b>{r.verifiedBy || 'Consultant'}</b><br />Consultant pathologist</div>
        </div>
        <p className="pg-note">H = above the reference range, L = below it. Results should be read together with the clinical picture. Verification code {r.code}. This report was approved electronically.</p>
      </div>
      {pad ? <div className="pad-bottom" style={{ height: '22mm' }} /> : <PageFoot hospital={h} />}
    </div>
      {pics.map(({ i, f }) => (
        <div key={f.id} className="doc page doc-picture">
          {pad ? <div className="pad-top" style={{ height: `${top}mm` }} /> : <PageHead hospital={h} />}
          <div className="pg-main">
            <h4>{i.t.name} - {f.label} <span className="muted" style={{ fontWeight: 400, fontSize: 11.5, float: 'right' }}>{r.patient} | Invoice {r.id} | No. {i.bc}</span></h4>
            <img src={fileUrl(f)} alt={f.label} />
          </div>
          {pad ? <div className="pad-bottom" style={{ height: '22mm' }} /> : <PageFoot hospital={h} />}
        </div>
      ))}
    </>
  );
}
