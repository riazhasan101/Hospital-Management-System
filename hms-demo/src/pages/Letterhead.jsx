/** Shared letterhead pieces for every full-page document (lab report, prescription). */
export function Mark({ hospital }) {
  return <span className="lh-mark" aria-hidden="true">{(hospital.short?.[0] || hospital.name[0] || 'N').slice(0, 1)}</span>;
}

/** Top of the page: the centre's logo (or name), and contact details. */
export function PageHead({ hospital, children }) {
  const bn = hospital.name[1] && hospital.name[1] !== hospital.name[0] ? hospital.name[1] : '';
  return (
    <header className="lh-head">
      <div className="lh-band" />
      <div className="lh-row">
        {hospital.logo ? <img className="lh-logo" src={hospital.logo} alt={hospital.name[0]} /> : (
          <>
            <Mark hospital={hospital} />
            <div className="lh-name">
              <h1>{hospital.name[0]}</h1>
              {bn && <p className="lh-bn">{bn}</p>}
              {hospital.tagline && <p className="lh-tag">{hospital.tagline}</p>}
            </div>
          </>
        )}
        <div className="lh-contact">
          {hospital.address[0] && <p>{hospital.address[0]}</p>}
          {hospital.phone && <p>Hotline: <b>{hospital.phone}</b></p>}
          {hospital.email && <p>{hospital.email}</p>}
          {children}
        </div>
      </div>
    </header>
  );
}

/** Bottom of the page: hospital information. Repeats on every printed page. */
export function PageFoot({ hospital }) {
  const bits = [hospital.phone && `☎ ${hospital.phone}`, hospital.email && `✉ ${hospital.email}`, hospital.address[0] && `⌖ ${hospital.address[0]}`].filter(Boolean);
  return (
    <footer className="lh-foot">
      <span>{bits.join('      ')}</span>
      {(hospital.tagline || hospital.hours) && <i>{[hospital.hours, hospital.tagline].filter(Boolean).join('   ·   ')}</i>}
    </footer>
  );
}
