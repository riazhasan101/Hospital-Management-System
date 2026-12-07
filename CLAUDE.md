# CLAUDE.md

Nirog (নিরোগ): a hospital/clinic management system for Bangladesh (chamber, clinic, 150-bed hospital). This repo merges three sources; read `docs/ROADMAP.md` before any feature work.

## Layout

- `hms-demo/` – web app. React 19, Vite 8, react-router-dom 7, plain CSS (tokens in `src/index.css`, additions in `src/nirog.css`). `src/store.js` is only a cache of `GET /api/state` plus wrappers around `POST /api/act/<name>`; it holds no business rules. Menu and roles in `src/data.js`. UI strings are inline pairs `L('English', 'বাংলা')` from `useL()`.
- `api/` – Flask + SQLite. `app.py` (actions, permissions, state per role, `MIGRATE` list for new columns), `schema.sql`, `seed.py` (starter catalogue, demo data), `backup.py`, `tests/test_api.py`.
- `docs/DEPLOY.md` – installing for a real centre. `.env.example` – settings.
- `prototypes/nirog-patient-management.html` – original prototype; behaviour reference only.
- `docs/srs/…pdf` – requirements (IDs like PR-01, RX-04, AR-1). `docs/ROADMAP.md` – phases, decisions, open questions.

## Commands

- `docker compose up --build` (project root) – web on :8080, api behind `/api`
- `cd api && python -m pytest -q` – API tests; keep them passing
- `cd api && flask --app app run --port 8000` and `cd hms-demo && npm run dev` – development
- `cd hms-demo && npm run build` / `npm run lint`

## Rules

- Build order: 0 → 1 → D1 → D2 → 2 → 3 → H1 → 4 → 5 → 6. Phase 0 and the first part of Phase 1 are built; status is in `docs/ROADMAP.md`.
- The SRS is an input, not the boundary; the diagnostic-centre flow (D1) is the first sellable product.
- A new feature is an `@action` in `api/app.py` with its allowed roles, a test in `api/tests`, then the UI. Never put a rule only in the browser.
- `build_state()` must send a role only what that role may see (AR-1). Add a test when you add a field.
- A new column goes in `schema.sql` AND in `MIGRATE` in `app.py`, so existing databases get it on start. Never drop or rename a column.
- Master data is never deleted, only switched off (`active`). An invoice keeps its own copy of each test (`dx_item.spec`: name, price, ranges); read that, not the live catalogue, for anything already billed.
- Every table carries `tenant_id` and every query filters on it. The audit table is append-only (database triggers); serial numbers cannot be updated.
- Patient lists and records are not in `/api/state`; they come from `GET /api/patients`, `/api/patients/<id>` and `/api/consult/<id>`, each trimmed per role and logged as a `view` in the audit table.
- A finalized consultation changes only through `consultAmend` (reason required, old text kept in `consult_version`). Only the doctor's own account approves a prescription.
- Monitors, patient pages and SMS never show names of other patients, diagnoses or medicine names (IN-07, NT-03).
- AI features never propose a diagnosis or a medicine (NF-14).
- Design tokens live in `hms-demo/src/index.css` (light and dark; violet `--brand`, pink `--accent`), components in `src/nirog.css`. Use the tokens, never a hard-coded colour, except inside `.doc` (printed pages stay paper-white). Fonts: Anek Bangla for headings and figures, Hind Siliguri for text. Icons are the inline set in `src/icons.jsx`.
- Every user-facing string in both languages; printed reports and receipts are English. The lab report has two renderings that must stay alike: `pages/ReportSheet.jsx` (screen/print) and `api/report_pdf.py` (PDF).
- Public, no-login routes: `/reports`, `/r/<token>` and `/api/public/*`. They may reveal a report only when it is fully verified and paid.
- No new npm dependency without updating `package-lock.json` (the web Docker build runs `npm ci`).
- Cite SRS requirement IDs in commits and PRs when implementing them.
