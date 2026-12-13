// Nirog client store: a cache of what the API lets this user see, plus thin wrappers that call server actions.
// All rules (serial integrity, permissions, audit) run on the server — see api/app.py.
import { useSyncExternalStore } from 'react';

const PREFS = 'nirog-prefs';
const EMPTY = { referrers: [], doctors: [], log: [], inv: [], dx: [], med: [], beds: [], prio: [], aud: [], rec: [], alerts: [], home: [], meVideo: {}, users: [], me: {}, tests: {}, served: 0, phSales: 0, kpi: { today: 0, due: 0 }, channel: 'App', shift: { expected: 0, since: 0 }, collections: [], closes: [], consults: {}, stock: [], stockUse: [], analyserQ: [], analysers: [], rxq: [], followups: [], today: '', admissions: [], ot: [], discharged: [], sms: { enabled: false, url: '', method: 'GET', hasKey: false, okText: '', lang: 'bn', kinds: [], log: [] } };

let prefs = { lang: 'bn', big: false, thermal: false, rail: false, theme: typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' };
try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(PREFS)) }; } catch { /* first run */ }
const paint = () => { if (typeof document !== 'undefined') document.documentElement.dataset.theme = prefs.theme === 'dark' ? 'dark' : 'light'; };
paint();
let server = null;        // last state the API sent
let status = 'loading';   // loading | anon | ready
let meta = { demo: false, demoUsers: [] };
let flash = null;         // local message (validation, server refusal)
let simTimer = null;

// live bindings: components read these at render time, after every state update
export let TESTS = {};
export let HOSPITAL = { name: ['Nirog', 'নিরোগ'], short: ['Nirog', 'নিরোগ'], address: ['', ''] };

const build = () => ({ ...EMPTY, ...(server || {}), ...prefs, status, meta, flash, sim: !!simTimer, role: server?.user?.role });
let snap = build();
const subs = new Set();
function emit() { snap = build(); subs.forEach((f) => f()); }
const subscribe = (cb) => { subs.add(cb); return () => subs.delete(cb); };
export function useStore() { return useSyncExternalStore(subscribe, () => snap); }

function accept(st) {
  server = st; status = 'ready'; TESTS = st.tests || {}; HOSPITAL = st.hospital || HOSPITAL; emit();
}
function signedOut() {
  if (simTimer) { clearInterval(simTimer); simTimer = null; }
  server = null; status = 'anon'; emit();
}
function say(en, bn, good = false) { flash = { id: Date.now() + Math.random(), ch: good ? 'ok' : '!', m: [en, bn ?? en] }; emit(); }

async function api(path, body) {
  try {
    const res = await fetch('/api' + path, body === undefined ? { credentials: 'same-origin' }
      : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    let data = {};
    try { data = await res.json(); } catch { /* empty body */ }
    return { res, data };
  } catch {
    return { res: { ok: false, status: 0 }, data: { error: ['Server not reachable', 'সার্ভারে সংযোগ হচ্ছে না'] } };
  }
}
async function refresh() {
  const { res, data } = await api('/state' + (server ? `?v=${server.v}` : ''));
  if (res.ok) { if (!data.unchanged) accept(data); } else if (res.status === 401) signedOut();
  else if (status === 'loading') { status = 'anon'; emit(); }
}
async function actFull(name, args = {}) {
  const { res, data } = await api('/act/' + name, args);
  if (res.ok) { accept(data.state); return { ok: true, result: data.result ?? true }; }
  if (res.status === 401) signedOut();
  if (data.error) say(...data.error);
  return { ok: false, status: res.status };
}
async function act(name, args) { const r = await actFull(name, args); return r.ok ? r.result : false; }
async function get(path) { const { res, data } = await api(path); if (res.status === 401) signedOut(); if (!res.ok && data.error) say(...data.error); return res.ok ? data : null; }
if (typeof window !== 'undefined') {
  api('/meta').then(({ res, data }) => { if (res.ok) { meta = data; if (status !== 'ready') HOSPITAL = data.hospital; emit(); } });
  refresh();
  setInterval(() => { if (status === 'ready' && !document.hidden) refresh(); }, 2000);
  document.addEventListener('visibilitychange', () => { if (status === 'ready' && !document.hidden) refresh(); });
}

// ---------- helpers ----------
const BN = '০১২৩৪৫৬৭৮৯';
export const bnNum = (n) => String(n).replace(/\d/g, (d) => BN[d]);
export function useL() {
  const { lang } = useStore();
  const L = (en, bn) => (lang === 'bn' ? (bn ?? en) : en);
  L.n = (n) => (lang === 'bn' ? bnNum(n) : String(n));
  L.money = (n) => '৳' + L.n(Number(n).toLocaleString('en-IN'));
  L.p = (pair) => (Array.isArray(pair) ? L(pair[0], pair[1]) : pair);
  L.lang = lang;
  return L;
}
const MIN_PER_PATIENT = 8;
export function eta(doc, my) {
  const ahead = Math.max((my || 0) - doc.c, 0);
  const mins = ahead * MIN_PER_PATIENT + doc.late + doc.px;
  return { ahead, mins, at: Date.now() + mins * 6e4 };
}
export function clock(ts, L) {
  const t = new Date(ts); let h = t.getHours(); const m = String(t.getMinutes()).padStart(2, '0');
  if (L.lang !== 'bn') return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
  const p = h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 18 ? 'বিকেল' : h < 20 ? 'সন্ধ্যা' : 'রাত';
  h = h % 12 || 12; return `${p} ${bnNum(h)}:${bnNum(m)}`;
}
export const invDue = (x) => Math.max(x.a - x.rcv, 0);
export function refRange(param, sex) {
  if (param.type === 'text') return null;
  return param.ref[sex === 'f' ? 'f' : 'm'];
}
export function flagOf(param, value, sex) {
  if (param.type === 'text' || value === '' || value == null || isNaN(Number(value))) return '';
  const [lo, hi] = refRange(param, sex); const v = Number(value);
  return v < lo ? 'L' : v > hi ? 'H' : '';
}
// preview only — the server recalculates on save
const CALC = { ldl: (v) => (v.tc && v.hdl && v.tg ? v.tc - v.hdl - v.tg / 5 : null) };
export function withCalc(test, val) {
  const out = { ...val };
  (test?.params || []).forEach((p) => { if (p.calc) { const r = CALC[p.calc]?.(out); out[p.k] = r == null || isNaN(r) ? '' : String(Math.round(r * 10) / 10); } });
  return out;
}
/** the test as it was when the invoice was made (name, price, ranges) */
export const testOf = (i) => i.t || TESTS[i.code] || { name: i.code, dept: '', price: 0, sample: '', params: [] };
export function dxStatus(x) {
  if (x.cancelled) return 'cancelled';
  if (x.delivered) return 'delivered';
  const live = x.items.filter((i) => i.st !== 'rejected');
  if (live.length && live.every((i) => i.verified)) return 'ready';
  if (x.items.some((i) => i.entered)) return 'processing';
  if (x.items.some((i) => i.st === 'pending' || i.st === 'rejected')) return 'sample';
  return 'processing';
}
export const dxTotal = (x) => x.items.reduce((a, i) => a + testOf(i).price, 0);

// ---------- actions ----------
export const A = {
  set(patch) { prefs = { ...prefs, ...patch }; paint(); try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* blocked */ } emit(); },
  say,
  async login(username, password) {
    const { res, data } = await api('/login', { username, password });
    if (res.ok) { accept(data.state); return data.state.user.role; }
    say(...(data.error || ['Sign-in failed', 'সাইন ইন হয়নি'])); return null;
  },
  async logout() { await api('/logout', {}); signedOut(); },
  async reset() { const { res } = await api('/demo/reset', {}); if (res.ok) signedOut(); },
  toggleSim() {
    if (simTimer) { clearInterval(simTimer); simTimer = null; }
    else simTimer = setInterval(() => (server?.doctors || []).forEach((d) => { if (!d.late && d.c < d.l) act('next', { doc: d.id }); }), 3000);
    emit();
  },
  channel: (v) => act('channel', { v }),
  next: (doc) => act('next', { doc }),
  late: (doc, minutes) => act('late', { doc, minutes }),
  book: (doc, name, mobile = '', video = false) => act('book', { doc, name, mobile, video }),
  bookSelf: (doc, video = false) => act('bookSelf', { doc, video }),
  videoSettings: (on, base) => act('videoSettings', { on, base }),
  requestPriority: (doc, name, why) => act('requestPriority', { doc, name, why }),
  approvePriority: (id, ok, pin) => act('approvePriority', { id, ok, pin }),
  orderTest: (doc, code) => act('orderTest', { doc, code }),
  patients: (q) => get('/patients?q=' + encodeURIComponent(q || '')),
  patient: (id) => get('/patients/' + id),
  consult: (id) => get('/consult/' + id),
  referralRate: (ref, rate) => act('referralRate', { ref, rate }),
  referrerSave: (o) => act('referrerSave', o),
  referralRuleSave: (o) => act('referralRuleSave', o),
  referralPay: (o) => act('referralPay', o),
  referralRecalc: (o) => act('referralRecalc', o),
  dxReferrer: (id, ref, reason) => act('dxReferrer', { id, ref, reason }),
  referrals: (from, to) => get(`/referrals?from=${from}&to=${to}`),
  referralStatement: (id, from, to) => get(`/referrals/${id}?from=${from}&to=${to}`),
  resultFileAdd: (o) => act('resultFileAdd', o),
  resultFileWithdraw: (id, bc, file, reason) => act('resultFileWithdraw', { id, bc, file, reason }),
  trendFor: (bc) => get('/trend?bc=' + encodeURIComponent(bc)),
  trends: (patient) => get('/trend?patient=' + patient),
  docUpload: (o) => act('docUpload', o),
  stockSave: (o) => act('stockSave', o),
  stockMove: (o) => act('stockMove', o),
  stockUse: (code, item, per) => act('stockUse', { code, item, per }),
  analyserSave: (o) => act('analyserSave', o),
  analyserApply: (id) => act('analyserApply', { id }),
  analyserIgnore: (id) => act('analyserIgnore', { id }),
  duplicates: () => get('/patients/duplicates'),
  patientMerge: (keep, drop, reason) => act('patientMerge', { keep, drop, reason }),
  patientSave: (o) => act('patientSave', o),
  vitalsAdd: (o) => act('vitalsAdd', o),
  consultSave: (o) => act('consultSave', o),
  consultFinalize: (doc, allergyOverride) => actFull('consultFinalize', { doc, allergyOverride }),
  consultAmend: (o) => actFull('consultAmend', o),
  catalogSave: (o) => act('catalogSave', o),
  rxTemplateSave: (o) => act('rxTemplateSave', o),
  consultDispense: (id) => act('consultDispense', { id }),
  followupBook: (id) => act('followupBook', { id }),
  ambulance: () => act('ambulance'),
  sell: (ids) => act('sell', { ids }),
  admit: (o) => act('admit', o),
  admCharge: (o) => act('admCharge', o),
  admDeposit: (id, amount) => act('admDeposit', { id, amount }),
  admTransfer: (id, bed) => act('admTransfer', { id, bed }),
  admSummary: (o) => act('admSummary', o),
  wardNote: (o) => act('wardNote', o),
  otSave: (o) => act('otSave', o),
  discharge: (id, reason) => act('discharge', { id, reason }),
  admission: (id) => get('/admission/' + id),
  smsSettings: (o) => act('smsSettings', o),
  smsTest: (mobile) => act('smsTest', { mobile }),
  expenseAdd: (head, amount, noteText) => act('expenseAdd', { head, amount, noteText }),
  analytics: (p) => get(`/analytics?${new URLSearchParams(p)}`),
  workflow: () => get('/workflow'),
  taskAdd: (o) => act('taskAdd', o),
  taskDone: (id, undo) => act('taskDone', { id, undo: !!undo }),
  handoverSave: (o) => act('handoverSave', o),
  handoverItems: (items) => act('handoverItems', { items }),
  reports: (from, to) => get(`/reports?from=${from}&to=${to}`),
  reportQr: async (id) => (await api(`/report/${encodeURIComponent(id)}/qr`)).data,
  // patient report portal: no sign-in, so no session handling here
  async publicFind(id, mobile) { const { res, data } = await api('/public/report/find', { id, mobile }); return res.ok ? data : { error: data.error || ['Could not reach the server', 'সার্ভারে সংযোগ হচ্ছে না'] }; },
  async publicTests() { const { res, data } = await api('/public/tests'); return res.ok ? data : null; },
  async publicHome(b) { const { res, data } = await api('/public/home', b); return res.ok ? data : { error: data.error || ['Could not reach the server', 'সার্ভারে সংযোগ হচ্ছে না'] }; },
  async publicReport(token) { const { res, data } = await api('/public/report/' + encodeURIComponent(token)); return res.ok ? data : { error: data.error || ['Could not reach the server', 'সার্ভারে সংযোগ হচ্ছে না'] }; },
  pay: (id, amount) => act('pay', amount == null ? { id } : { id, amount }),
  dxCreate: (o) => act('dxCreate', o),
  dxSample: (id, bc, st) => act('dxSample', { id, bc, st }),
  dxResult: (id, bc, val) => act('dxResult', { id, bc, val }),
  dxVerify: (id, bc, extra = {}) => act('dxVerify', { id, bc, ...extra }),
  dxCheck: (id, bc) => get(`/dxcheck/${encodeURIComponent(id)}/${encodeURIComponent(bc)}`),
  summary: (pid) => get('/summary/' + pid),
  mySummary: () => get('/my/summary'),
  homeVisit: (o) => act('homeVisit', o),
  homeFee: (fee) => act('homeFee', { fee }),
  dailySettings: (o) => act('dailySettings', o),
  dailySend: () => act('dailySend'),
  dxDeliver: (id, to, reason) => act('dxDeliver', { id, to, reason }),
  dxPrinted: (id) => act('dxPrinted', { id }),
  dxCancel: (id, reason) => act('dxCancel', { id, reason }),
  shiftClose: (counted, noteText) => act('shiftClose', { counted, noteText }),
  settingsSave: (o) => act('settingsSave', o),
  pinChange: (password, pin) => act('pinChange', { password, pin }),
  passwordChange: (current, password) => act('passwordChange', { current, password }),
  doctorSave: (o) => act('doctorSave', o),
  doctorToken: (id) => act('doctorToken', { id }),
  doctorPhoto: async (id, file) => act('doctorPhoto', { id, data: file ? await squareJpeg(file) : '' }),
  async rxCheck(rx) { const { res, data } = await api('/rxcheck', { rx }); return res.ok ? data.warnings : []; },
  testSave: (o) => act('testSave', o),
  medSave: (o) => act('medSave', o),
  medStock: (id, delta, reason) => act('medStock', { id, delta, reason }),
  bedSave: (o) => act('bedSave', o),
  userSave: (o) => act('userSave', o),
  userActive: (id, active) => act('userActive', { id, active }),
  async monitor(token) { const { res, data } = await api('/monitor/' + encodeURIComponent(token)); return res.ok ? data : null; },
  async monitorExit(token, pin) { const { data } = await api(`/monitor/${encodeURIComponent(token)}/exit`, { pin }); return !!data.ok; },
};

/** A picture cropped square (a little above the middle, where the face usually is), 480 px JPEG, as base64 without the data: prefix. */
export async function squareJpeg(file, size = 480) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = Math.max(0, Math.min((img.naturalHeight - side) / 3, img.naturalHeight - side));
    const c = document.createElement('canvas'); c.width = size; c.height = size;
    c.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.86).split(',')[1];
  } finally { URL.revokeObjectURL(url); }
}
