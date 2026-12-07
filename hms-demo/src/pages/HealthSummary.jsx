import { useState } from 'react';
import { useL } from '../store.js';

const WHEN = { after: ['after food', 'খাবারের পরে'], before: ['before food', 'খাবারের আগে'] };
const STATE = { ready: ['Ready', 'রেডি', 'ok'], due: ['Bill due', 'বিল বাকি', 'pending'], pending: ['Being prepared', 'তৈরি হচ্ছে', 'processing'], cancelled: ['Cancelled', 'বাতিল', 'bad'] };
const split = (t) => String(t || '').split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

/**
 * A patient's whole history on one screen: allergies, current medicines, diagnoses, results out of range,
 * every prescription and every report. Used by the doctor (consult page, patient record) and by the patient (patient app).
 * It only lists what was written; it suggests nothing.
 */
export default function HealthSummary({ data, who = 'doctor', compact = false }) {
  const L = useL();
  const [allRx, setAllRx] = useState(false);
  if (!data) return null;
  const p = data.patient;
  const day = (d) => (d ? new Date(d.length === 10 ? d + 'T00:00' : d).toLocaleDateString(L.lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const ms = (t) => new Date(t).toLocaleDateString(L.lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const rxs = allRx ? data.prescriptions : data.prescriptions.slice(0, compact ? 2 : 4);
  return (
    <div className="hs">
      <div className="hs-head">
        <div>
          <b>{p.name}</b> <span className="mono muted">{p.code}</span>
          <div className="muted">{p.age ? `${L.n(p.age)} ${L('y', 'বছর')} · ` : ''}{p.sex === 'f' ? L('Female', 'নারী') : L('Male', 'পুরুষ')}{p.blood ? ` · ${p.blood}` : ''}</div>
        </div>
        <div className="hs-counts">
          <span><b>{L.n(data.counts.visits)}</b>{L('visits', 'ভিজিট')}</span>
          <span><b>{L.n(data.counts.consults)}</b>{L('prescriptions', 'প্রেসক্রিপশন')}</span>
          <span><b>{L.n(data.counts.reports)}</b>{L('reports', 'রিপোর্ট')}</span>
          {data.nextFollowup && <span className="fu"><b>{day(data.nextFollowup)}</b>{L('next follow-up', 'পরবর্তী ফলো-আপ')}</span>}
        </div>
      </div>

      {(p.allergies || p.chronic) && (
        <div className="hs-tags">
          {split(p.allergies).map((a) => <span key={'a' + a} className="hs-tag bad">⚠ {L('Allergy', 'অ্যালার্জি')}: {a}</span>)}
          {split(p.chronic).map((c) => <span key={'c' + c} className="hs-tag">{c}</span>)}
        </div>
      )}

      <div className={compact ? 'hs-cols one' : 'hs-cols'}>
        <section>
          <h4>{L('Current medicines', 'বর্তমান ওষুধ')} {data.medsFrom && <small>· {L('from', 'প্রেসক্রিপশন')} {day(data.medsFrom)}</small>}</h4>
          {data.meds.length ? (
            <ul className="hs-meds">{data.meds.map((m, i) => <li key={i}><b>{m.name}</b> <span className="mono">{m.dose}</span> {m.when && WHEN[m.when] ? L.p(WHEN[m.when]) : ''}{m.days ? ` · ${L.n(m.days)} ${L('days', 'দিন')}` : ''}</li>)}</ul>
          ) : <p className="muted">{L('No prescription yet.', 'এখনো কোনো প্রেসক্রিপশন নেই।')}</p>}
        </section>
        <section>
          <h4>{L('Diagnoses so far', 'এ পর্যন্ত রোগনির্ণয়')}</h4>
          {data.diagnoses.length ? (
            <ul className="hs-list">{data.diagnoses.map((d, i) => <li key={i}>{d.d}<small>{day(d.day)} · {d.doctor}</small></li>)}</ul>
          ) : <p className="muted">—</p>}
        </section>
        <section>
          <h4>{L('Results outside the normal range', 'স্বাভাবিক সীমার বাইরে রেজাল্ট')}</h4>
          {data.abnormal.length ? (
            <ul className="hs-list">{data.abnormal.map((a, i) => <li key={i}><span className={`badge ${a.high ? 'H' : 'L'}`}>{a.high ? '▲' : '▼'}</span> {a.name} <b>{a.v}</b> {a.unit}<small>{L('normal', 'স্বাভাবিক')} {a.ref[0]}–{a.ref[1]} · {a.test} · {ms(a.at)}</small></li>)}</ul>
          ) : <p className="muted">{L('None.', 'নেই।')}</p>}
        </section>
        {data.vitals && (
          <section>
            <h4>{L('Last vitals', 'শেষ ভাইটালস')} <small>· {ms(data.vitals.at)}</small></h4>
            <div className="hs-vitals">
              {data.vitals.bpSys && <span>BP <b>{data.vitals.bpSys}/{data.vitals.bpDia}</b></span>}
              {data.vitals.pulse && <span>{L('Pulse', 'পালস')} <b>{data.vitals.pulse}</b></span>}
              {data.vitals.weight && <span>{L('Weight', 'ওজন')} <b>{data.vitals.weight}</b> kg</span>}
              {data.vitals.bmi && <span>BMI <b>{data.vitals.bmi}</b></span>}
              {data.vitals.spo2 && <span>SpO₂ <b>{data.vitals.spo2}%</b></span>}
            </div>
          </section>
        )}
      </div>

      <section className="hs-block">
        <h4>{L('Prescriptions', 'প্রেসক্রিপশন')}</h4>
        {rxs.map((c) => (
          <details key={c.id} className="hs-rx">
            <summary><b>{day(c.day)}</b> · {c.doctor}{c.diagnosis ? ` · ${c.diagnosis}` : ''} <span className="muted">· {L.n(c.rx.length)} {L('medicines', 'ওষুধ')}</span></summary>
            {c.complaint && <p><small>{L('Complaints', 'সমস্যা')}:</small> {c.complaint}</p>}
            <ul className="hs-meds">{c.rx.map((m, i) => <li key={i}><b>{m.name}</b> <span className="mono">{m.dose}</span> {m.when && WHEN[m.when] ? L.p(WHEN[m.when]) : ''}{m.days ? ` · ${L.n(m.days)} ${L('days', 'দিন')}` : ''}{m.note ? ` · ${m.note}` : ''}</li>)}</ul>
            {c.invest && <p><small>{L('Tests', 'পরীক্ষা')}:</small> {c.invest}</p>}
            {c.advice && <p><small>{L('Advice', 'পরামর্শ')}:</small> {c.advice}</p>}
            {c.followup && <p><small>{L('Follow-up', 'ফলো-আপ')}:</small> {day(c.followup)}</p>}
          </details>
        ))}
        {!data.prescriptions.length && <p className="muted">{L('None yet.', 'এখনো নেই।')}</p>}
        {data.prescriptions.length > rxs.length && <button className="btn o" onClick={() => setAllRx(true)}>{L(`Show all ${data.prescriptions.length}`, `সব ${L.n(data.prescriptions.length)}টি দেখুন`)}</button>}
      </section>

      <section className="hs-block">
        <h4>{L('Test reports', 'টেস্ট রিপোর্ট')}</h4>
        <ul className="hs-list">
          {data.reports.slice(0, compact ? 4 : 20).map((r) => (
            <li key={r.id}>
              <span className="mono">{r.id}</span> {r.tests.join(', ')} <span className={`badge ${STATE[r.state][2]}`}>{L(STATE[r.state][0], STATE[r.state][1])}</span>
              {r.link && <a className="hs-link" href={r.link} target="_blank" rel="noreferrer">{who === 'patient' ? L('Open & graph', 'খুলুন ও গ্রাফ') : L('Open', 'খুলুন')} ↗</a>}
              <small>{ms(r.at)}</small>
            </li>
          ))}
          {!data.reports.length && <li className="muted">{L('None yet.', 'এখনো নেই।')}</li>}
        </ul>
      </section>
    </div>
  );
}
