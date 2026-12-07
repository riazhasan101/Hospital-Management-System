// The front page (/): a diagnostic-lab photo hero, what Nirog runs, and the way in for staff and patients.
import { Link } from 'react-router-dom';
import { A, useL } from './store.js';
import Icon from './icons.jsx';
import './landing.css';

export default function Landing() {
  const L = useL();

  const features = [
    ['reception', L('Serial & live queue', 'সিরিয়াল ও লাইভ কিউ'), L('Walk-in, phone and WhatsApp bookings land in one queue per department, with only the serial on the waiting-room screen.', 'ওয়াক-ইন, ফোন আর হোয়াটসঅ্যাপের বুকিং বিভাগভিত্তিক এক কিউতে; ওয়েটিং রুমের স্ক্রিনে শুধু সিরিয়াল।')],
    ['tests', L('Test billing', 'টেস্ট বিলিং'), L('Pick tests from the price list, apply discounts and take payment; the receipt and sample labels print together.', 'প্রাইস লিস্ট থেকে টেস্ট বাছুন, ডিসকাউন্ট দিন, টাকা নিন; রিসিট আর স্যাম্পল লেবেল একসাথে প্রিন্ট।')],
    ['samples', L('Barcoded samples', 'বারকোড স্যাম্পল'), L('Every tube carries a barcode from collection to the analyser, so no sample is mixed up.', 'কালেকশন থেকে অ্যানালাইজার পর্যন্ত প্রতিটি টিউবে বারকোড, তাই স্যাম্পল গুলিয়ে যায় না।')],
    ['laboratory', L('Results with flags', 'ফ্ল্যাগসহ রেজাল্ট'), L('Result entry with reference ranges and High/Low flags; a doctor verifies before anything is released.', 'রেফারেন্স রেঞ্জ আর High/Low ফ্ল্যাগসহ রেজাল্ট এন্ট্রি; ডাক্তার যাচাই করলে তবেই রিলিজ।')],
    ['reports', L('Reports on your pad', 'নিজের প্যাডে রিপোর্ট'), L('Verified reports print on your own letterhead, and patients download them online with the invoice number and mobile.', 'যাচাই করা রিপোর্ট আপনার প্যাডে প্রিন্ট হয়, রোগী ইনভয়েস নম্বর আর মোবাইল দিয়ে অনলাইনে ডাউনলোড করেন।')],
    ['home', L('Sample collection at home', 'বাসা থেকে স্যাম্পল'), L('Patients book online; a collector comes at the chosen time and the SMS keeps them informed.', 'রোগী অনলাইনে বুক করেন; পছন্দের সময়ে কালেক্টর বাসায় যান, SMS-এ সব খবর পান।')],
    ['analytics', L('Report graphs & safety checks', 'রিপোর্টের গ্রাফ ও নিরাপত্তা চেক'), L('Patients see their sugar, HbA1c or creatinine over time; critical values and sudden jumps are caught before release.', 'রোগী দেখেন সুগার, HbA1c বা ক্রিয়েটিনিন সময়ের সাথে কেমন; ক্রিটিক্যাল ভ্যালু আর হঠাৎ বড় পরিবর্তন রিলিজের আগেই ধরা পড়ে।')],
    ['billing', L('Pharmacy, beds & billing', 'ফার্মেসি, বেড ও বিলিং'), L('Pharmacy sales, admissions and the final bill share one ledger with consults and tests.', 'ফার্মেসি বিক্রি, ভর্তি আর ফাইনাল বিল, কনসাল্ট ও টেস্টের সাথে একই হিসাবে।')],
  ];
  const steps = [
    [L('Register and bill', 'রেজিস্ট্রেশন ও বিল'), L('Reception enters the patient once and bills the tests in a minute.', 'রিসেপশন একবার রোগীর তথ্য তোলে, এক মিনিটে টেস্টের বিল।')],
    [L('Collect and test', 'স্যাম্পল ও টেস্ট'), L('Barcoded samples go to the lab; results come in with flags.', 'বারকোড স্যাম্পল ল্যাবে যায়; রেজাল্ট আসে ফ্ল্যাগসহ।')],
    [L('Verify and deliver', 'যাচাই ও ডেলিভারি'), L('The report is verified, printed and ready to download online.', 'রিপোর্ট যাচাই হয়, প্রিন্ট হয়, অনলাইনে ডাউনলোডের জন্য তৈরি থাকে।')],
  ];

  return (
    <div className="ld">
      <header className="ld-nav">
        <Link to="/" className="ld-logo"><span className="ld-mark"><Icon name="laboratory" /></span>Nirog<small>{L('', 'নিরোগ')}</small></Link>
        <nav>
          <a href="#features">{L('Features', 'সুবিধা')}</a>
          <a href="#how">{L('How it works', 'কীভাবে চলে')}</a>
          <Link to="/home-collection">{L('Home collection', 'হোম কালেকশন')}</Link>
          <Link to="/reports">{L('Download report', 'রিপোর্ট ডাউনলোড')}</Link>
        </nav>
        <div className="ld-nav-end">
          <button className="ld-lang" onClick={() => A.set({ lang: L.lang === 'bn' ? 'en' : 'bn' })}>{L('বাংলা', 'English')}</button>
          <Link className="ld-btn ghost sm" to="/login">{L('Sign in', 'লগইন')}</Link>
          <Link className="ld-btn sm ld-hide-sm" to="/reports">{L('My report', 'আমার রিপোর্ট')}</Link>
        </div>
      </header>

      <section className="ld-hero">
        <div className="ld-hero-in">
          <div className="ld-copy">
            <span className="ld-pill"><span className="ld-dot" />{L('Hospital & diagnostic centre management system', 'হাসপাতাল ও ডায়াগনস্টিক সেন্টার ম্যানেজমেন্ট সিস্টেম')}</span>
            <h1>{L(<>The serial, the report and the bill,<br /><em>in one system.</em></>, <>সিরিয়াল, রিপোর্ট আর বিল,<br /><em>সব এক সিস্টেমে।</em></>)}</h1>
            <p className="ld-lead">{L('Nirog runs the live queue, test billing, sample collection, lab results and report printing, pharmacy and beds from one core, for a diagnostic centre or a hospital.', 'লাইভ কিউ, টেস্ট বিলিং, স্যাম্পল কালেকশন, ল্যাব রেজাল্ট আর রিপোর্ট প্রিন্ট, ফার্মেসি ও বেড, সব চলে এক জায়গা থেকে; ডায়াগনস্টিক সেন্টার বা হাসপাতালের জন্য।')}</p>
            <div className="ld-cta">
              <Link className="ld-btn" to="/login">{L('Staff sign in', 'স্টাফ লগইন')} →</Link>
              <Link className="ld-btn ghost" to="/reports">{L('Download your report', 'আপনার রিপোর্ট ডাউনলোড')}</Link>
              <Link className="ld-btn ghost" to="/home-collection">{L('Sample from home', 'বাসা থেকে স্যাম্পল')}</Link>
            </div>
            <div className="ld-tiles">
              <div><b>{L('12', '১২')}</b><span>{L('Connected modules', 'যুক্ত মডিউল')}</span></div>
              <div><b>{L('Live', 'লাইভ')}</b><span>{L('Serial queue', 'সিরিয়াল কিউ')}</span></div>
              <div><b>{L('Online', 'অনলাইন')}</b><span>{L('Report download', 'রিপোর্ট ডাউনলোড')}</span></div>
              <div><b>{L('1', '১')}</b><span>{L('Ledger for all', 'সবকিছুর এক হিসাব')}</span></div>
            </div>
          </div>
        </div>
      </section>

      <section className="ld-sec" id="features">
        <div className="ld-head">
          <span className="ld-eyebrow">{L('Why Nirog', 'কেন নিরোগ')}</span>
          <h2>{L('Everything a busy diagnostic centre needs', 'ব্যস্ত ডায়াগনস্টিক সেন্টারের যা যা দরকার')}</h2>
        </div>
        <div className="ld-features">
          {features.map(([icon, t, s]) => (
            <article key={icon} className="ld-feat"><span className="ld-ic"><Icon name={icon} /></span><h3>{t}</h3><p>{s}</p></article>
          ))}
        </div>
      </section>

      <section className="ld-sec" id="how">
        <div className="ld-head">
          <span className="ld-eyebrow">{L('How it works', 'কীভাবে চলে')}</span>
          <h2>{L('From sample to report in three steps', 'তিন ধাপে স্যাম্পল থেকে রিপোর্ট')}</h2>
        </div>
        <ol className="ld-steps">
          {steps.map(([t, s], i) => <li key={i}><span className="ld-num">{L.n(i + 1)}</span><h3>{t}</h3><p>{s}</p></li>)}
        </ol>
      </section>

      <section className="ld-sec">
        <div className="ld-band">
          <div>
            <h2>{L('Waiting for a test report?', 'টেস্ট রিপোর্টের অপেক্ষায়?')}</h2>
            <p>{L('Enter the invoice number and mobile from your money receipt and download the verified report. No account needed.', 'মানি রিসিটের ইনভয়েস নম্বর আর মোবাইল দিয়ে যাচাই করা রিপোর্ট ডাউনলোড করুন। কোনো অ্যাকাউন্ট লাগবে না।')}</p>
          </div>
          <Link className="ld-btn light" to="/reports">{L('Download your report', 'রিপোর্ট ডাউনলোড')} →</Link>
        </div>
      </section>

      <section className="ld-sec">
        <div className="ld-band">
          <div>
            <h2>{L('Give your sample at home', 'বাসায় বসে স্যাম্পল দিন')}</h2>
            <p>{L('Book a home collection in a minute: pick the day and time, and our collector comes to you.', 'এক মিনিটে হোম কালেকশন বুক করুন: দিন আর সময় বাছুন, কালেক্টর আপনার বাসায় আসবেন।')}</p>
          </div>
          <Link className="ld-btn light" to="/home-collection">{L('Book home collection', 'হোম কালেকশন বুক')} →</Link>
        </div>
      </section>

      <footer className="ld-foot">
        <div className="ld-logo"><span className="ld-mark sm"><Icon name="laboratory" /></span>Nirog</div>
        <nav>
          <Link to="/reports">{L('Download report', 'রিপোর্ট ডাউনলোড')}</Link>
          <Link to="/login">{L('Staff sign in', 'স্টাফ লগইন')}</Link>
        </nav>
        <small>© {new Date().getFullYear()} <a className="ld-rz" href="https://rizotic.com" target="_blank" rel="noreferrer">Rizotic Technology</a> · {L('Patient data stays private.', 'রোগীর তথ্য গোপন থাকে।')}</small>
      </footer>
    </div>
  );
}
