import { Link } from 'react-router-dom';
import './landing.css';

const FEATURE_GROUPS = [
  {
    group: 'Care Operations',
    items: [
      { title: 'Appointment & Queue Management', text: 'Live queue position by department, synced across walk-in, WhatsApp, app, and call-center bookings.' },
      { title: 'Automated Patient Follow-up', text: 'Discharge and prescription check-ins that escalate to a human the moment a reply signals concern.' },
      { title: 'Doctor & Patient Dashboard', text: 'One shared timeline of visits, orders, and notes for the care team and the patient.' },
    ],
  },
  {
    group: 'Clinical Records',
    items: [
      { title: 'Electronic Medical Record', text: 'A structured, versioned chart shared across every department that touches a patient.' },
      { title: 'Pharmacy, Lab & Billing', text: 'Prescriptions, test orders, and charges tied together end to end, not three separate ledgers.' },
      { title: 'Hospital Management System', text: 'Beds, staffing, and admissions run from the same operational core as the chart.' },
    ],
  },
  {
    group: 'AI & Patient Engagement',
    items: [
      { title: 'Diagnostic Centre', text: 'Test billing, barcoded samples, result entry with High/Low flags, verified reports printed on your own pad.' },
      { title: 'WhatsApp AI Chatbot', text: 'Booking and reminders on the channel patients already have open.' },
      { title: 'AI Call Center & Voice Assistant', text: 'Phone bookings and triage, transcribed straight into the patient record.' },
    ],
  },
];

function VitalsPanel() {
  return (
    <div className="lnd-vitals">
      <div className="lnd-vitals-head">
        <span>WARD 4 · BED 214</span>
        <span className="lnd-vitals-live">● LIVE</span>
      </div>
      <svg viewBox="0 0 320 90" preserveAspectRatio="none">
        <polyline
          fill="none"
          stroke="#2fbf94"
          strokeWidth="1.6"
          points="0,45 30,45 40,45 46,20 52,70 58,10 64,45 90,45 120,45 130,45 136,25 142,60 148,12 154,45 180,45 210,45 220,45 226,22 232,66 238,14 244,45 270,45 300,45 320,45"
        />
      </svg>
      <div className="lnd-vitals-row">
        <div className="lnd-vitals-stat"><b>78</b><span>bpm heart rate</span></div>
        <div className="lnd-vitals-stat"><b>118/76</b><span>mmHg blood pressure</span></div>
        <div className="lnd-vitals-stat"><b>97%</b><span>SpO₂</span></div>
      </div>
    </div>
  );
}

export default function Landing() {
  return (
    <div className="landing">
      <nav className="lnd-nav">
        <div className="lnd-brand"><span className="lnd-brand-mark" />Nirog · নিরোগ</div>
        <div className="lnd-nav-links">
          <a href="#platform">Platform</a>
          <a href="#ai">AI & Automation</a>
          <a href="#operations">Operations</a>
        </div>
        <Link to="/reports" style={{ marginRight: 14, fontSize: 14 }}>Download your report</Link>
        <Link to="/login" className="lnd-cta">Sign in</Link>
      </nav>

      <header className="lnd-hero">
        <div>
          <div className="lnd-eyebrow">HOSPITAL & DIAGNOSTIC MANAGEMENT SYSTEM</div>
          <h1>The serial, the report, and the <em>bill</em>, in one system.</h1>
          <p className="lnd-hero-sub">
            Nirog runs the live serial queue, test billing, sample collection, lab results and report printing,
            pharmacy, beds and billing — from a single operational core, for a chamber, a diagnostic centre or a hospital.
          </p>
          <div className="lnd-hero-actions">
            <Link to="/login" className="lnd-btn-primary">View the demo</Link>
            <a href="#platform" className="lnd-btn-ghost">See what's inside</a>
          </div>
        </div>
        <VitalsPanel />
      </header>

      <section className="lnd-band">
        <div className="lnd-band-stat"><b>12</b><span>connected modules, one patient record</span></div>
        <div className="lnd-band-stat"><b>3</b><span>patient channels: app, WhatsApp, voice</span></div>
        <div className="lnd-band-stat"><b>24/7</b><span>AI front line, human escalation always on</span></div>
        <div className="lnd-band-stat"><b>1</b><span>ledger across consult, pharmacy, and lab</span></div>
      </section>

      <section className="lnd-section" id="platform">
        <div className="lnd-section-head">
          <h2>Twelve systems, one record</h2>
          <p>
            Most hospitals run their front desk, chart, pharmacy, and patient messaging as separate
            products that don't agree with each other by evening. Nirog keeps them on one core,
            so a booking made over WhatsApp shows up in the same queue as a walk-in.
          </p>
        </div>
        <div className="lnd-grid">
          {FEATURE_GROUPS.flatMap((g) =>
            g.items.map((item) => (
              <div className="lnd-card" key={item.title}>
                <div className="lnd-card-group">{g.group.toUpperCase()}</div>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="lnd-cta-section" id="operations">
        <h2>Sign in to walk through the operational view.</h2>
        <Link to="/login" className="lnd-btn-primary">View the demo</Link>
      </section>

      <footer className="lnd-footer">
        <span>Nirog (নিরোগ) — demo environment</span>
        <span>Not connected to a live hospital system</span>
      </footer>
    </div>
  );
}
