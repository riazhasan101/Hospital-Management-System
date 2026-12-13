// Navigation. `roles` decides who sees a screen in the menu; the API enforces the same rights on every call.
// label: [English, Bangla]
export const ROLES = {
  admin: ['Admin', 'অ্যাডমিন'], mgr: ['Reception manager', 'রিসেপশন ম্যানেজার'], asst: ["Doctor's assistant", 'ডাক্তারের সহকারী'],
  doc: ['Doctor', 'ডাক্তার'], lab: ['Lab technologist', 'ল্যাব টেকনোলজিস্ট'], cons: ['Consultant (reports)', 'কনসালট্যান্ট (রিপোর্ট)'], ph: ['Pharmacy', 'ফার্মেসি'], pat: ['Patient (mobile)', 'রোগী (মোবাইল)'],
};
export const NAV_GROUPS = [
  { label: ['Overview', 'সারসংক্ষেপ'], items: [
    { key: 'dashboard', label: ['Dashboard & analytics', 'ড্যাশবোর্ড ও অ্যানালিটিক্স'], path: '/app', roles: ['admin'] },
    { key: 'analytics', label: ['Analytics report', 'অ্যানালিটিক্স রিপোর্ট'], path: '/app/analytics', roles: ['admin'] },
  ] },
  { label: ['Front desk', 'ফ্রন্ট ডেস্ক'], items: [
    { key: 'reception', label: ['Reception & Queue', 'রিসেপশন ও সিরিয়াল'], path: '/app/reception', roles: ['admin', 'mgr'] },
    { key: 'assistant', label: ['Assistant panel', 'সহকারী প্যানেল'], path: '/app/assistant', roles: ['admin', 'asst'] },
    { key: 'monitors', label: ['Chamber monitors', 'চেম্বার মনিটর'], path: '/app/monitors', roles: ['admin'] },
    { key: 'patient', label: ['Patient app', 'রোগী অ্যাপ'], path: '/app/patient', roles: ['admin', 'mgr', 'pat'] },
  ] },
  { label: ['Doctor', 'ডাক্তার'], items: [
    { key: 'doctor', label: ['Prescription', 'প্রেসক্রিপশন'], path: '/app/doctor', roles: ['admin', 'doc'] },
    { key: 'patients', label: ['Patients, history & results', 'রোগী, ইতিহাস ও রিপোর্ট'], path: '/app/patients', roles: ['admin', 'mgr', 'doc', 'asst', 'lab', 'cons', 'ph'] },
    { key: 'followups', label: ['Follow-ups', 'ফলো-আপ'], path: '/app/followups', roles: ['admin', 'mgr', 'doc'] },
    { key: 'rxlists', label: ['Prescription lists', 'প্রেসক্রিপশনের তালিকা'], path: '/app/rxlists', roles: ['admin', 'doc'] },
    { key: 'beds', label: ['Admission & beds', 'ভর্তি ও বেড'], path: '/app/beds', roles: ['admin', 'mgr', 'doc'] },
  ] },
  { label: ['Lab & diagnostics', 'ল্যাব ও ডায়াগনস্টিক'], items: [
    { key: 'tests', label: ['Test billing', 'টেস্ট বিলিং'], path: '/app/tests', roles: ['admin', 'mgr'] },
    { key: 'samples', label: ['Sample collection', 'স্যাম্পল কালেকশন'], path: '/app/samples', roles: ['admin', 'lab'] },
    { key: 'home', label: ['Home collection', 'হোম কালেকশন'], path: '/app/home', roles: ['admin', 'mgr', 'lab'] },
    { key: 'laboratory', label: ['Lab worklist & results', 'ল্যাব ওয়ার্কলিস্ট ও রেজাল্ট'], path: '/app/laboratory', roles: ['admin', 'lab', 'cons'] },
    { key: 'reports', label: ['Reports & delivery', 'রিপোর্ট ও ডেলিভারি'], path: '/app/reports', roles: ['admin', 'mgr', 'lab', 'cons'] },
  ] },
  { label: ['Pharmacy', 'ফার্মেসি'], items: [
    { key: 'pharmacy', label: ['Pharmacy', 'ফার্মেসি'], path: '/app/pharmacy', roles: ['admin', 'ph'] },
  ] },
  { label: ['Accounts', 'হিসাব'], items: [
    { key: 'billing', label: ['Billing', 'বিলিং'], path: '/app/billing', roles: ['admin', 'mgr'] },
    { key: 'collections', label: ['Cash & shift closing', 'ক্যাশ ও শিফট ক্লোজ'], path: '/app/collections', roles: ['admin', 'mgr', 'ph'] },
    { key: 'mis', label: ['Reports & accounts', 'রিপোর্ট ও হিসাব'], path: '/app/mis', roles: ['admin'] },
    { key: 'referrals', label: ['Referral commission', 'রেফারেল কমিশন'], path: '/app/referrals', roles: ['admin'] },
  ] },
  { label: ['Administration', 'প্রশাসন'], items: [
    { key: 'workflow', label: ['Tasks & handover', 'কাজ ও হ্যান্ডওভার'], path: '/app/workflow', roles: ['admin', 'mgr', 'asst', 'doc', 'lab', 'cons', 'ph'] },
    { key: 'settings', label: ['Admin panel', 'অ্যাডমিন প্যানেল'], path: '/app/settings', roles: ['admin'] },
    { key: 'users', label: ['Users', 'ইউজার'], path: '/app/users', roles: ['admin'] },
  ] },
  { label: ['Planned', 'পরবর্তী ধাপ'], items: [
    { key: 'whatsapp', label: ['WhatsApp AI Chatbot', 'WhatsApp AI চ্যাটবট'], path: '/app/whatsapp', roles: ['admin'] },
    { key: 'call-center', label: ['AI Call Center & Voice', 'AI কল সেন্টার'], path: '/app/call-center', roles: ['admin'] },
    { key: 'ai-support', label: ['AI Patient Support', 'AI রোগী সহায়তা'], path: '/app/ai-support', roles: ['admin'] },
  ] },
];
const HOME = { lab: '/app/samples', cons: '/app/laboratory', ph: '/app/pharmacy' };   // each role's first screen after sign-in
export const homeFor = (role) => HOME[role] || NAV_GROUPS.flatMap((g) => g.items).find((i) => i.roles.includes(role)).path;

export const MODULE_PREVIEWS = {
  followup: {
    title: 'Automated Patient Follow-up',
    summary: 'Rule-based and AI-drafted check-ins after discharge, procedures, and prescriptions — sent by SMS, WhatsApp, or voice call, with escalation to a human when a response indicates concern.',
    bullets: ['Post-discharge recovery check-ins on day 1, 3, and 7', 'Medication-adherence nudges tied to the pharmacy record', 'Auto-escalation to the care team on a flagged reply'],
  },
  'doctor-dashboard': {
    title: 'Doctor & Patient Dashboard',
    summary: 'A shared view of the care plan: doctors see census, pending results, and notes to sign; patients see appointments, prescriptions, and messages from their care team.',
    bullets: ['Per-doctor daily census with pending sign-offs', 'Patient-facing portal for records, results, and messaging', 'Shared timeline of visits, orders, and notes'],
  },
  emr: {
    title: 'Electronic Medical Record',
    summary: 'A structured, longitudinal chart: encounters, diagnoses, medications, allergies, and results, versioned and shared across every department that touches a patient.',
    bullets: ['Structured encounter notes with coded diagnoses', 'Unified allergy and medication history', 'Audit trail across departments and providers'],
  },
  pharmacy: {
    title: 'Pharmacy',
    summary: 'Prescription intake from EMR, stock and expiry tracking, and dispensing records tied to billing — with low-stock and interaction alerts.',
    bullets: ['E-prescriptions routed straight from the doctor\u2019s note', 'Batch and expiry tracking with reorder alerts', 'Dispensing tied to billing in one pass'],
  },
  laboratory: {
    title: 'Laboratory',
    summary: 'Order-to-result tracking for lab tests, with reagent stock and turnaround-time monitoring feeding directly into the patient chart.',
    bullets: ['Test orders routed from the doctor\u2019s dashboard', 'Turnaround-time tracking by test type', 'Results posted straight to the EMR'],
  },
  billing: {
    title: 'Billing Integration',
    summary: 'One ledger across consultation, pharmacy, and lab charges, with outstanding-balance tracking per patient and corporate credit clients.',
    bullets: ['Unified invoice across departments', 'Corporate client credit statements', 'Outstanding-balance alerts before discharge'],
  },
  'ai-support': {
    title: 'AI-powered Patient Support System',
    summary: 'A conversational layer patients can reach from any channel to ask about appointments, queue position, bills, or report status — answering directly or routing to a human.',
    bullets: ['Symptoms are always handed to a human — the AI never advises on them', 'Answers on appointments, bills, and prescriptions', 'Handoff to a human agent with full context'],
  },
  whatsapp: {
    title: 'WhatsApp AI Chatbot',
    summary: 'Booking, reminders, and Q&A over WhatsApp — the channel most patients already use — synced with the appointment and queue system.',
    bullets: ['Book, reschedule, or cancel by chat', 'Automatic appointment and follow-up reminders', 'Live queue position on request'],
  },
  'call-center': {
    title: 'AI Call Center & Voice Assistant',
    summary: 'Voice-based booking and triage for patients who call in, with transcripts and outcomes logged against the patient record.',
    bullets: ['Natural-language booking and rescheduling by phone', 'Call transcripts logged to the patient record', 'Escalation to a live agent on request or risk signal'],
  },
  analytics: {
    title: 'Management Analytics Dashboard',
    summary: 'Facility-wide reporting for administrators: occupancy, revenue, staff load, and AI-channel performance in one view.',
    bullets: ['Occupancy and revenue trends by department', 'Staff workload and appointment-fulfillment rates', 'AI-channel resolution and escalation rates'],
  },
  workflow: {
    title: 'Internal Workflow Automation',
    summary: 'Routing and reminders for internal tasks — approvals, shift handovers, supply reorders — so nothing depends on someone remembering.',
    bullets: ['Task routing by role and department', 'Shift handover checklists', 'Automatic reorder triggers from stock thresholds'],
  },
  'clinical-ai': {
    title: 'AI-based Clinical & Operational Tools',
    summary: 'Decision support at the point of care: risk flags from vitals trends, documentation assistance, and capacity forecasting for administrators.',
    bullets: ['Early-warning flags from vitals trends', 'Ambient note drafting from the encounter', 'Bed and staffing demand forecasts'],
  },
};
