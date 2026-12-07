// Voice dictation for the prescription. The browser turns speech into text (Chrome / Edge, Web Speech API);
// this file decides which part of the prescription each sentence belongs to and reads medicine lines
// ("Napa 500, 1+0+1, after meal, 7 days") into name, dose, timing and days. It only writes what was said:
// it never suggests a diagnosis or a medicine.
import { useEffect, useRef, useState } from 'react';

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const toAscii = (s) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

const WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fourteen: 14,
  fifteen: 15, twenty: 20, thirty: 30, sixty: 60, ninety: 90, half: 0.5,
  শূন্য: 0, এক: 1, একটা: 1, একটি: 1, দুই: 2, দুটো: 2, দুইটা: 2, দু: 2, তিন: 3, তিনটা: 3, চার: 4, পাঁচ: 5, ছয়: 6, সাত: 7, আট: 8,
  নয়: 9, দশ: 10, বারো: 12, চোদ্দ: 14, চৌদ্দ: 14, পনেরো: 15, পনের: 15, বিশ: 20, কুড়ি: 20, ত্রিশ: 30, তিরিশ: 30, ষাট: 60, নব্বই: 90, আধা: 0.5, হাফ: 0.5,
};
// \b does not see Bangla letters as word characters, so whole words are found with look-arounds
const NUM = new RegExp(`(?<![\\p{L}\\p{M}\\d])(${Object.keys(WORDS).sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{M}])`, 'giu');
/** words to digits, Bangla digits to ASCII */
export function numerals(s) {
  return toAscii(s).replace(NUM, (w) => String(WORDS[w.toLowerCase()] ?? w));
}

// Spoken headings that move dictation to a part of the prescription.
export const SECTIONS = [
  ['complaint', /\b(chief complaints?|complaints?|symptoms?|problems?|c\s?\/\s?c)\b|সমস্যা|উপসর্গ|লক্ষণ|অভিযোগ/i],
  ['history', /\b(history|past history)\b|ইতিহাস|হিস্ট্রি/i],
  ['exam', /\b(on examination|examination|o\s?\/\s?e|vitals?)\b|শারীরিক পরীক্ষা|এক্সামিনেশন/i],
  ['diagnosis', /\b(diagnosis|provisional diagnosis|d\s?\/\s?x)\b|রোগ নির্ণয়|ডায়াগনোসিস|ডায়াগনসিস/i],
  ['invest', /\b(investigations?|tests?|lab tests?)\b|টেস্ট|ইনভেস্টিগেশন|পরীক্ষা করাতে|পরীক্ষাগুলো/i],
  ['rx', /\b(medicines?|medications?|prescription|r\s?x|drugs?)\b|ওষুধ|ঔষধ|মেডিসিন/i],
  ['advice', /\b(advice|advise|instructions?)\b|উপদেশ|পরামর্শ|এডভাইস/i],
  ['followup', /\b(follow[\s-]?up|next visit|come back)\b|ফলো ?আপ|আবার আসবেন|পরবর্তী সাক্ষাৎ/i],
];

/** Splits one spoken chunk at section headings: [[section | null, text], …] */
export function route(chunk) {
  const out = [];
  let rest = chunk.trim();
  let cur = null;
  for (let guard = 0; rest && guard < 12; guard += 1) {
    let best = null;
    for (const [key, re] of SECTIONS) {
      const m = re.exec(rest);
      if (m && (!best || m.index < best.index)) best = { key, index: m.index, len: m[0].length };
    }
    if (!best) { out.push([cur, rest]); break; }
    const before = rest.slice(0, best.index).trim();
    if (before) out.push([cur, before]);
    cur = best.key;
    rest = rest.slice(best.index + best.len).replace(/^[\s:,.।-]+/, '');
    if (!rest) out.push([cur, '']);
  }
  return out;
}

// ---------- medicine lines ----------
const AFTER = /\b(after (meal|meals|food|eating)|after food)\b|খাবারের পরে|খাওয়ার পরে|খাবার পরে|ভরা পেটে|খেয়ে/i;
const BEFORE = /\b(before (meal|meals|food|eating)|empty stomach)\b|খাবারের আগে|খাওয়ার আগে|খাবার আগে|খালি পেটে/i;
const SOS = /\b(sos|if needed|when needed|as needed|prn)\b|প্রয়োজনে|প্রয়োজন হলে|দরকার হলে|ব্যথা হলে|জ্বর হলে/i;
const CONT = /\b(continue|continued|regular|long term)\b|চলবে|চালিয়ে যাবেন|নিয়মিত/i;
const FORMS = [
  ['Tab.', /\b(tab|tablet|tablets)\b|ট্যাবলেট|ট্যাব/i], ['Cap.', /\b(cap|capsule|capsules)\b|ক্যাপসুল|ক্যাপ/i], ['Syr.', /\b(syrup|syr)\b|সিরাপ/i],
  ['Susp.', /\b(suspension|susp)\b|সাসপেনশন/i], ['Inj.', /\b(injection|inj)\b|ইনজেকশন/i], ['Drops', /\b(drops?)\b|ড্রপ/i], ['Oint.', /\b(ointment|oint|cream)\b|মলম|ক্রিম/i],
  ['Inh.', /\b(inhaler)\b|ইনহেলার/i],
];

function dose(s) {
  const t = numerals(s.toLowerCase());
  let m = t.match(/(?<![\d.])(\d(?:\.5)?)\s*(?:\+|plus|প্লাস|-|\s)\s*(\d(?:\.5)?)\s*(?:\+|plus|প্লাস|-|\s)\s*(\d(?:\.5)?)(?:\s*(?:\+|plus|প্লাস)\s*(\d))?(?![\d.])/);
  if (m) {
    const parts = m.slice(1).filter((x) => x != null).map((x) => (x === '0.5' ? '½' : x));
    return { dose: parts.join('+'), used: m[0] };
  }
  const slots = [/\b(morning)\b|সকাল/i, /\b(noon|afternoon|lunch)\b|দুপুর/i, /\b(night|bedtime|evening)\b|রাত|সন্ধ্যা/i];
  const hit = slots.map((re) => re.test(s));
  if (hit.some(Boolean)) return { dose: hit.map((h) => (h ? '1' : '0')).join('+'), used: '' };
  if (/\b(thrice|three times)\b|তিনবার|৩ বার|3 বার/i.test(s)) return { dose: '1+1+1', used: '' };
  if (/\b(twice|two times)\b|দুইবার|দুবার|২ বার|2 বার/i.test(s)) return { dose: '1+0+1', used: '' };
  if (/\b(once|one time|daily)\b|একবার|১ বার|1 বার|প্রতিদিন/i.test(s)) return { dose: '1+0+0', used: '' };
  if (SOS.test(s)) return { dose: 'SOS', used: '' };
  return { dose: '', used: '' };
}

function days(s) {
  const t = numerals(s.toLowerCase());
  const m = t.match(/(\d+)\s*(days?|দিন|weeks?|সপ্তাহ|months?|মাস)/);
  if (!m) return 0;
  const n = Number(m[1]);
  return /week|সপ্তাহ/.test(m[2]) ? n * 7 : /month|মাস/.test(m[2]) ? n * 30 : n;
}

// rough Bangla → Latin, only to compare a spoken brand name with the medicine list
const TR = { অ: 'o', আ: 'a', ই: 'i', ঈ: 'i', উ: 'u', ঊ: 'u', এ: 'e', ঐ: 'oi', ও: 'o', ঔ: 'ou', ক: 'k', খ: 'kh', গ: 'g', ঘ: 'gh', ঙ: 'ng', চ: 'c', ছ: 'ch', জ: 'j', ঝ: 'jh',
  ঞ: 'n', ট: 't', ঠ: 'th', ড: 'd', ঢ: 'dh', ণ: 'n', ত: 't', থ: 'th', দ: 'd', ধ: 'dh', ন: 'n', প: 'p', ফ: 'f', ব: 'b', ভ: 'v', ম: 'm', য: 'j', র: 'r', ল: 'l', শ: 's', ষ: 's',
  স: 's', হ: 'h', ড়: 'r', ঢ়: 'r', য়: 'y', ৎ: 't', 'ং': 'ng', 'ঃ': '', 'ঁ': '', 'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u', 'ৃ': 'ri', 'ে': 'e',
  'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou', '্': '', 'ক্স': 'x' };
export function latin(s) {
  return [...s.normalize('NFC')].map((ch) => TR[ch] ?? ch).join('').toLowerCase();
}
const skeleton = (s) => latin(s).replace(/[^a-z0-9]/g, '').replace(/(.)\1+/g, '$1').replace(/[aeiouy]/g, '').replace(/c/g, 'k').replace(/z/g, 'j').replace(/ph/g, 'f').replace(/w/g, 'b').replace(/v/g, 'b');
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) for (let j = 1; j <= b.length; j += 1) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const brand = (name) => name.replace(/^(tab|cap|syr|susp|inj|drops?|oint|inh)\.?\s+/i, '');

/** The closest medicine in the doctor's list to what was said, or null. A spoken strength (500) picks between Napa 500 and Napa Extra. */
export function matchMedicine(spoken, meds) {
  const words = spoken.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const strength = (numerals(spoken).match(/\b(\d{1,4}(?:\.\d)?)\s*(mg|mcg|ml|gm|g|এমজি|মিগ্রা)?\b/) || [])[1];
  let best = null;
  for (const m of meds) {
    const b = brand(m.name);
    const head = skeleton(b.split(/\s+/)[0]);
    for (let k = Math.min(3, words.length); k >= 1; k -= 1) {
      const said = skeleton(words.slice(0, k).join(''));
      if (!said || !head) continue;
      const dist = lev(said, head);
      const score = 1 - dist / Math.max(said.length, head.length);
      const bonus = (strength && b.includes(strength) ? 0.15 : 0) + Math.min(m.used || 0, 50) / 1000;
      if (score >= 0.6 && (!best || score + bonus > best.score)) best = { med: m, score: score + bonus, words: k };
    }
  }
  return best;
}

const title = (s) => s.replace(/\s+/g, ' ').trim().replace(/^\p{Ll}/u, (c) => c.toUpperCase());

/** One spoken medicine line → { name, dose, when, days, cont, note } */
export function parseMedicine(text, meds = []) {
  const raw = text.replace(/[,.।]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!raw) return null;
  const d = dose(raw);
  let when = AFTER.test(raw) ? 'after' : BEFORE.test(raw) ? 'before' : '';
  const n = days(raw);
  const cont = CONT.test(raw);
  const form = FORMS.find(([, re]) => re.test(raw));
  // the name is what comes before the first dose / timing / number word
  let head = raw;
  for (const re of [AFTER, BEFORE, SOS, CONT, /\b\d\s*(\+|plus)/i, /\b(morning|noon|night|twice|thrice|once|daily)\b|সকাল|দুপুর|রাত|একবার|দুইবার|তিনবার|প্রতিদিন/i, /\d+\s*(days?|দিন|weeks?|সপ্তাহ|months?|মাস)/i]) {
    const m = re.exec(numerals(head));
    if (m && m.index > 0) head = numerals(head).slice(0, m.index);
  }
  if (d.used) head = numerals(head).replace(d.used, ' ');
  if (form) head = head.replace(form[1], ' ');
  head = head.replace(/\b(\d)\s+(\d)\s+(\d)\b/g, ' ').trim();
  const hit = matchMedicine(head, meds);
  let name;
  if (hit) {
    name = hit.med.name;
    if (!d.dose && hit.med.dose) d.dose = hit.med.dose;
    if (!when && hit.med.when) when = hit.med.when;
  } else {
    name = title(head);
    if (form && !name.toLowerCase().startsWith(form[0].toLowerCase())) name = `${form[0]} ${name}`;
  }
  if (!name) return null;
  return { name, dose: d.dose || '1+0+1', when, days: n || (hit ? hit.med.days : 0) || 0, cont, note: SOS.test(raw) && d.dose !== 'SOS' ? 'প্রয়োজনে' : '' };
}

/** "within 7 days", "১৫ দিন পর", "1 month" → ISO date from `today` */
export function parseFollowup(text, today) {
  const n = days(text) || (/\b(a|one) week\b|এক সপ্তাহ/i.test(text) ? 7 : /\b(a|one) month\b|এক মাস/i.test(text) ? 30 : 0);
  if (!n || !today) return null;
  const d = new Date(today + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const TESTS = [['CBC', /\b(cbc|complete blood count)\b|সিবিসি/i], ['ESR', /\besr\b|ইএসআর/i], ['RBS', /\b(rbs|random (blood )?sugar)\b|আরবিএস/i],
  ['FBS', /\b(fbs|fasting (blood )?sugar)\b|এফবিএস/i], ['HbA1c', /\b(hba1c|a1c)\b/i], ['Lipid profile', /\b(lipid profile|lipid)\b|লিপিড/i],
  ['S. Creatinine', /\b(creatinine)\b|ক্রিয়েটিনিন/i], ['SGPT', /\b(sgpt|alt)\b|এসজিপিটি/i], ['TSH', /\btsh\b|টিএসএইচ/i], ['ECG', /\b(ecg|ekg)\b|ইসিজি/i],
  ['Echocardiogram', /\b(echo|echocardiogram)\b|ইকো/i], ['X-ray chest P/A', /\b(x-?ray chest|chest x-?ray)\b|বুকের এক্স ?রে/i], ['USG of whole abdomen', /\b(usg|ultrasound|ultrasonogram)\b|আল্ট্রাসনো/i],
  ['Urine R/M/E', /\b(urine( r\/?m\/?e)?|urine routine)\b|প্রস্রাব/i], ['Dengue NS1', /\b(ns1|dengue)\b|ডেঙ্গু/i], ['Widal test', /\bwidal\b|উইডাল/i],
  ['Serum electrolytes', /\b(electrolytes?)\b|ইলেক্ট্রোলাইট/i], ['Troponin I', /\btroponin\b|ট্রপোনিন/i]];

/** "CBC and ECG, lipid profile" → ["CBC", "ECG", "Lipid profile"] */
export function parseTests(text) {
  const out = [];
  for (const part of text.split(/,|;|\band\b|\bplus\b|এবং|আর|ও\s|সাথে/i).map((x) => x.trim()).filter(Boolean)) {
    const known = TESTS.filter(([, re]) => re.test(part)).map(([n]) => n);
    if (known.length) out.push(...known);
    else out.push(title(part));
  }
  return [...new Set(out)];
}

const join = (old, add) => (old && add ? `${old.replace(/\s+$/, '')}\n${add}` : old || add);

/**
 * Applies one final piece of speech to the prescription form.
 * f: the form; section: where dictation goes now. Returns { patch, section }.
 */
export function applySpeech(chunk, f, section, meds, today) {
  const patch = {};
  let sec = section;
  for (const [s, said] of route(chunk)) {
    if (s) sec = s;
    const t = said.trim();
    if (!t) continue;
    if (sec === 'rx') {
      const lines = t.split(/\b(?:next|then)\b|তারপর|এরপর|পরের ওষুধ/i).map((x) => x.trim()).filter(Boolean);
      let rx = patch.rx || f.rx.filter((m) => m.name.trim());
      for (const line of lines) {
        const m = parseMedicine(line, meds);
        if (m && !rx.some((x) => x.name.toLowerCase() === m.name.toLowerCase())) rx = [...rx, m];
      }
      patch.rx = rx;
    } else if (sec === 'invest') {
      patch.invest = join(patch.invest ?? f.invest, parseTests(t).join('\n'));
    } else if (sec === 'followup') {
      const d = parseFollowup(t, today);
      if (d) patch.followupDay = d;
    } else {
      const k = sec || 'complaint';
      patch[k] = join(patch[k] ?? f[k], title(t));
    }
  }
  return { patch, section: sec || section };
}

/** The browser's speech recogniser, restarted on its own while the doctor keeps the mic on. */
export function useSpeech({ lang, onText }) {
  const [on, setOn] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const rec = useRef(null);
  const want = useRef(false);
  const cb = useRef(onText);
  useEffect(() => { cb.current = onText; });
  const Impl = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

  useEffect(() => () => { want.current = false; rec.current?.abort(); }, []);
  useEffect(() => { if (on) { rec.current?.stop(); } }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps

  function start() {
    if (!Impl) return;
    const r = new Impl();
    r.lang = lang === 'bn' ? 'bn-BD' : 'en-IN';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let tmp = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const res = e.results[i];
        if (res.isFinal) cb.current(res[0].transcript);
        else tmp += res[0].transcript;
      }
      setInterim(tmp);
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { want.current = false; setOn(false); setError('mic'); }
      else if (e.error === 'network') setError('network');
    };
    r.onend = () => { setInterim(''); if (want.current) { try { r.start(); } catch { /* already started */ } } else setOn(false); };
    rec.current = r;
    want.current = true;
    setError('');
    try { r.start(); setOn(true); } catch { setOn(false); }
  }
  function stop() { want.current = false; rec.current?.stop(); setOn(false); setInterim(''); }
  return { supported: !!Impl, on, interim, error, start, stop, toggle: () => (on ? stop() : start()) };
}

/**
 * Offline voice: records the microphone on this computer, cuts the recording at each pause and sends every piece to
 * the clinic's own speech service (`transcribe(blob, lang)` → text). Pieces are written down in the order spoken.
 * Same shape as useSpeech, so the prescription screen can use either.
 */
export function useLocalSpeech({ lang, onText, transcribe }) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(0);        // pieces still being written down
  const [error, setError] = useState('');
  const st = useRef(null);
  const chain = useRef(Promise.resolve());
  const cb = useRef(onText); const tr = useRef(transcribe); const lg = useRef(lang);
  useEffect(() => { cb.current = onText; tr.current = transcribe; lg.current = lang; });
  const supported = typeof window !== 'undefined' && !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && window.AudioContext);

  function piece(blob) {
    if (blob.size < 1500) return;
    const l = lg.current;
    setBusy((n) => n + 1);
    chain.current = chain.current.then(async () => {
      try { const t = await tr.current(blob, l); if (t) cb.current(t); setError(''); } catch (e) { setError(Array.isArray(e) ? e : 'network'); }
      setBusy((n) => n - 1);
    });
  }

  async function start() {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch { setError('mic'); return; }
    const ctx = new AudioContext();
    const an = ctx.createAnalyser(); an.fftSize = 2048;
    ctx.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    const s = { stream, ctx, seg: null, floor: 0.01, timer: 0 };
    const begin = () => {
      const rec = new MediaRecorder(stream); const parts = [];
      const seg = { rec, voiced: false, keep: false, quietAt: 0, at: performance.now() };
      rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      rec.onstop = () => { if (seg.keep) piece(new Blob(parts, { type: rec.mimeType })); };
      rec.start(); s.seg = seg;
    };
    const cut = (next) => { const seg = s.seg; seg.keep = seg.voiced; if (seg.rec.state !== 'inactive') seg.rec.stop(); if (next) begin(); };
    s.cut = cut;
    begin();
    s.timer = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      let sum = 0; for (let i = 0; i < buf.length; i += 1) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      const loud = rms > Math.max(0.015, s.floor * 3);
      if (!loud) s.floor = s.floor * 0.98 + rms * 0.02;           // follows the room's background noise
      const seg = s.seg; const now = performance.now();
      if (loud) { seg.voiced = true; seg.quietAt = 0; }
      else if (seg.voiced && !seg.quietAt) seg.quietAt = now;
      if (seg.voiced && seg.quietAt && now - seg.quietAt > 900) cut(true);   // a pause: send what was said
      else if (now - seg.at > (seg.voiced ? 25000 : 30000)) cut(true);        // long speech, or long silence: start a new piece
    }, 100);
    st.current = s;
    setError(''); setOn(true);
  }
  function stop() {
    const s = st.current; st.current = null;
    if (s) { clearInterval(s.timer); s.cut(false); s.stream.getTracks().forEach((t) => t.stop()); s.ctx.close(); }
    setOn(false);
  }
  useEffect(() => () => { const s = st.current; if (s) { clearInterval(s.timer); s.stream.getTracks().forEach((t) => t.stop()); s.ctx.close(); } }, []);
  return { supported, on, interim: busy ? '…' : '', busy, error, start, stop, toggle: () => (on ? stop() : start()) };
}
