// Small stroke icons (24 × 24). One path string per name keeps the bundle free of an icon library.
const P = {
  dashboard: 'M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z',
  reception: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  assistant: 'M5 12l4 4L19 6',
  patient: 'M8 3h8a1 1 0 011 1v16a1 1 0 01-1 1H8a1 1 0 01-1-1V4a1 1 0 011-1zM11 18h2',
  monitors: 'M3 5h18v11H3zM8 20h8M12 16v4',
  tests: 'M7 3h10v18l-2.5-1.6L12 21l-2.5-1.6L7 21zM10 8h4M10 12h4',
  samples: 'M9 3h6M10 3v5l-5 10a2 2 0 001.8 3h10.4a2 2 0 001.8-3l-5-10V3M7.5 15h9',
  laboratory: 'M6 18h12M9 18a6 6 0 016-6M11 3l4 4-5 5-4-4zM14 6l2-2',
  reports: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5',
  doctor: 'M6 4v6a4 4 0 008 0V4M10 14v2a4 4 0 008 0v-1M18 15a2 2 0 100-4 2 2 0 000 4zM5 4h2M13 4h2',
  pharmacy: 'M10.5 20.5a5 5 0 01-7-7l7-7a5 5 0 017 7zM7 10l7 7',
  beds: 'M3 18v-8M3 14h18v4M21 14v-2a3 3 0 00-3-3h-7v5M7 12a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
  billing: 'M3 6h18v12H3zM3 10h18M7 15h3',
  collections: 'M4 7h16v11H4zM4 11h16M16 15h1M8 7V5h8v2',
  analytics: 'M3 17l5-6 4 4 8-9M15 6h5v5',
  workflow: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  mis: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3',
  referrals: 'M19 5L5 19M7.5 9.5a2 2 0 100-4 2 2 0 000 4zM16.5 18.5a2 2 0 100-4 2 2 0 000 4z',
  patients: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.3a3.5 3.5 0 010 6.4M18 14.5a6.5 6.5 0 013.5 5.5',
  followups: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  users: 'M12 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM5 20a7 7 0 0114 0',
  planned: 'M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18z',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
  moon: 'M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  logout: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h9',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  rxlists: 'M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h4',
  print: 'M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  mic: 'M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a7 7 0 0014 0M12 18v3',
  home: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6',
  video: 'M3 7h12v10H3zM15 10l6-3v10l-6-3',
  text: 'M5 7V5h14v2M12 5v14M9 19h6',
};
export default function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name] || P.planned} />
    </svg>
  );
}
