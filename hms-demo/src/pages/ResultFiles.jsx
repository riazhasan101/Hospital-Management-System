import { useState } from 'react';
import { A, useL, testOf } from '../store.js';

const MAX = 5 * 1024 * 1024;
const TYPES = ['application/pdf', 'image/png', 'image/jpeg'];
export const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const dataOf = (blob) => new Promise((ok, bad) => { const rd = new FileReader(); rd.onload = () => ok(String(rd.result).split(',')[1] || ''); rd.onerror = bad; rd.readAsDataURL(blob); });

/** A phone photo of a film or a big scan is made smaller before it is sent (longest side 2400 px, JPEG), so it fits and opens fast. */
async function shrink(file) {
  if (file.type === 'application/pdf' || (file.size < 1.5 * 1048576)) return { blob: file, type: file.type };
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) return { blob: file, type: file.type };
  const k = Math.min(1, 2400 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.86));
  return blob ? { blob, type: 'image/jpeg' } : { blob: file, type: file.type };
}

/** The files attached as one test's result: X-ray film, USG pictures, an ECG tracing, an outside lab's PDF. */
export default function ResultFiles({ x, i, canAttach, admin }) {
  const L = useL();
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [off, setOff] = useState({ id: null, reason: '' });
  const files = i.files || [];
  const live = files.filter((f) => !f.withdrawn);
  const fileOnly = !testOf(i).params.length;

  async function attach(e) {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (!TYPES.includes(file.type)) return A.say('Only PDF, PNG or JPEG files', 'শুধু PDF, PNG বা JPEG ফাইল');
    setBusy(true);
    try {
      const { blob, type } = await shrink(file);
      if (blob.size > MAX) return A.say('The file must be 5 MB or less', 'ফাইল ৫ MB বা তার কম হতে হবে');
      if (await A.resultFileAdd({ id: x.id, bc: i.bc, filename: file.name, mime: type, data: await dataOf(blob), label: label.trim() })) setLabel('');
    } finally { setBusy(false); }
  }

  return (
    <div className="result-files">
      <h4 style={{ fontSize: 13, margin: '14px 0 6px' }}>{fileOnly ? L('Report file', 'রিপোর্ট ফাইল') : L('Attached files', 'সংযুক্ত ফাইল')}</h4>
      {fileOnly && !live.length && <p className="muted" style={{ fontSize: 13 }}>{L('This test is reported as a file: attach the PDF or a picture of the film, then verify.', 'এই টেস্টের রিপোর্ট ফাইল হিসেবে দেওয়া হয়: PDF বা ফিল্মের ছবি যোগ করুন, তারপর ভেরিফাই।')}</p>}
      <ul className="file-list">
        {files.filter((f) => !f.withdrawn || admin).map((f) => (
          <li key={f.id} className={f.withdrawn ? 'off' : ''}>
            {f.mime !== 'application/pdf' && !f.withdrawn && <img src={`/api/result-file/${f.id}`} alt="" loading="lazy" />}
            <span>
              <a href={`/api/result-file/${f.id}`} target="_blank" rel="noreferrer">{f.label}</a>
              <small className="muted"> · {f.mime === 'application/pdf' ? 'PDF' : L('picture', 'ছবি')} · {kb(f.size)} · {f.by}</small>
              {f.withdrawn && <small className="muted"> · {L('withdrawn', 'সরানো')}: {f.withdrawn.reason}</small>}
            </span>
            {canAttach && !i.verified && !f.withdrawn && <button className="btn o" onClick={() => setOff({ id: f.id, reason: '' })}>{L('Withdraw', 'সরান')}</button>}
          </li>
        ))}
      </ul>
      {off.id && (
        <div className="form-row" style={{ marginTop: 6 }}>
          <input style={{ flex: 1, minWidth: 160 }} placeholder={L('Why is it taken off? (required)', 'কেন সরানো হচ্ছে? (আবশ্যক)')} value={off.reason} onChange={(e) => setOff({ ...off, reason: e.target.value })} />
          <button className="btn r" onClick={async () => { if ((await A.resultFileWithdraw(x.id, i.bc, off.id, off.reason)) !== false) setOff({ id: null, reason: '' }); }}>{L('Withdraw file', 'ফাইল সরান')}</button>
          <button className="btn o" onClick={() => setOff({ id: null, reason: '' })}>{L('Keep', 'থাক')}</button>
        </div>
      )}
      {canAttach && !i.verified && (
        <div className="form-row" style={{ marginTop: 8 }}>
          <input style={{ flex: 1, minWidth: 140 }} placeholder={L('Label (e.g. Chest PA view)', 'লেবেল (যেমন: Chest PA view)')} value={label} onChange={(e) => setLabel(e.target.value)} />
          <label className={`btn o${busy ? ' disabled' : ''}`}>
            {busy ? L('Sending…', 'পাঠানো হচ্ছে…') : L('Attach PDF or picture', 'PDF বা ছবি যোগ করুন')}
            <input type="file" accept="application/pdf,image/png,image/jpeg" hidden disabled={busy} onChange={attach} />
          </label>
        </div>
      )}
    </div>
  );
}
