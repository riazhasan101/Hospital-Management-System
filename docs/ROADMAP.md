# Nirog (নিরোগ) – Unified Solution Roadmap

One project that merges three sources into a single **Hospital & Diagnostic Management System**: usable as the full software of a diagnostic centre (registration to printed report), a doctor's chamber, a clinic or a hospital.

| Source | What it is today | What it contributes |
|---|---|---|
| `hms-demo/` | React 19 + Vite SPA ("Meridian Health OS"). Landing, login, app shell, dashboard and appointments page on seeded data; 12 other modules are "planned" placeholder pages. Docker + nginx ready. | The **application base and visual design**: shell, navigation, design tokens, deployment. |
| `prototypes/nirog-patient-management.html` | Single-file Bangla demo with working in-memory logic for 10 screens and 7 roles. | The **operational behaviour**: live serial queue, patient tracker, priority lane, chamber monitor, lab, pharmacy POS, beds, billing, admin and audit. |
| `docs/srs/Nirog-SRS-Clinical-Platform-Gap-Closure.pdf` | SRS dated 3 Nov 2026, 107 requirements plus 5 access rules. | The **clinical and platform layer**: EMR, notes, prescriptions, AI scribe, follow-up, documents, lab flags, tenancy, roles, audit, onboarding. |

## 0a. Latest: FitX branding and clinical/lab additions (15 Nov 2026)

FitX Diagnostic & Consultation Centre branding and logo (web and PDF), green admin-panel look, Bangladeshi letterhead prescription with a prescription maker and a sample, full-page lab report with signatures at the foot, doctor profile (degrees, BMDC, chamber), generic-based allergy check, duplicate-patient merge, referral commission, result trends, patient document upload, reagent stock with auto-consumption, analyser result intake (JSON/ASTM over HTTP plus `tools/analyser_bridge.py`, see `docs/ANALYSER.md`), ward notes and an OT list on admissions.

**Not done (honest list):** AI scribe, WhatsApp, self-service signup, PostgreSQL multi-tenant, bidirectional analyser worklists / HL7, a full emergency department module (use admit with an "emergency" ward note for now), pad designer, ICD-10 list. The bridge script is untested against a real machine.

## 0. Earlier: design and report portal (14 Nov 2026)

New visual identity (violet and pink from the pathology slide, Anek Bangla + Hind Siliguri, light and dark mode), collapsible drawer menu with icons, a dashboard built around the report pipeline with week charts, a redesigned lab report with range markers and QR code, a real PDF of the report, and a public page where patients download their report. 22 API tests and 88 browser checks pass. Decision 2 below (keep the hms-demo look) is superseded by this.

## 1. Decisions taken (change these if wrong)

1. **`hms-demo` is the codebase that survives.** The HTML prototype is a behaviour reference; its logic is ported, the file is not extended.
2. **Design = the hms-demo design system** (ink/paper/signal tokens, Newsreader + Inter + JetBrains Mono, sidebar shell), with Noto Sans Bengali added for Bangla. The prototype's orange LED serial display is kept only for the patient tracker and chamber monitor, where it is the point.
3. **Product name is Nirog (নিরোগ).** "Meridian" branding is replaced everywhere.
4. **Bangla and English from day one** (LG-01). Prototype strings become the `bn` locale, hms-demo strings the `en` locale.
5. **Backend: Python (Flask) + SQLite**, one `api` container beside the `web` container. Chosen over the earlier NestJS + PostgreSQL proposal because it could be run and tested end to end while it was written, and one centre on its own server does not need more. Every table already carries `tenant_id`; moving to PostgreSQL is planned for the multi-tenant cloud version (Phase 4), not before. Live updates are a 2-second poll, not WebSocket.
6. **The SRS is an input, not the boundary.** Product judgment decides scope; section 6 records each call where the sources disagree.
7. **Diagnostic centre is the first sellable product.** It needs no doctor adoption, earns from day one and reuses the queue, billing and lab already in the prototype. A fourth tenant type, *Diagnostic centre*, joins Chamber, Clinic and Hospital.
8. **No existing backend.** Everything outside this folder starts from zero, so Phase 1 builds the operational core rather than migrating it.

## 2. Unified module map

| # | Module (route) | hms-demo | Prototype | SRS | Phase |
|---|---|---|---|---|---|
| 1 | Dashboard / admin overview (`/app`) | Built (seeded) | Admin tab: income, served, occupancy, low stock, weekly chart, system log | – | 0 |
| 2 | Reception: registration, serial, live queue (`/app/appointments`) | Built (read-only tables) | Reception tab: register + fee, per-doctor queue, next patient, doctor-late broadcast | PR-02, IN-01, IN-02 | 0 → 1 |
| 3 | Priority / emergency lane + admin approval | – | Request by manager, admin PIN approval, original serials never change, audit entry | IN-02, FU-04 | 0 → 1 |
| 4 | Doctor's assistant panel (`/app/assistant`) | – | Next patient, new entry only | Role not in SRS matrix (see 7) | 0 |
| 5 | Patient tracker, mobile (`/patient`) | Described only | Own serial, now serving, people ahead, ETA, notifications, my records, voice read-out, large font, channel choice, ambulance call | AR-5, IN-07, NF-09 | 0 → 1 |
| 6 | Chamber monitor (`/monitor/:id`) + device management | – | Fullscreen now/next-3/status, paired per chamber, PIN to exit | IN-01, IN-07 | 0 → 1 |
| 7 | Doctor workspace + consultation (`/app/doctor`) | Placeholder | Current patient, quick Rx, test order, follow-up reminder | CN-*, IN-01 | 0 → 2 |
| 8 | EMR / patient record (`/app/emr`) | Placeholder | "My records" list only | PR-* | 1 |
| 9 | Prescriptions + pad designer | – | Button-based Rx sent to phone | RX-* | 2 |
| 10 | Pharmacy (`/app/pharmacy`) | Placeholder | Stock, low-stock tag, cart, POS sale | RX-11, IN-03 | 0 → 2 |
| 11 | Laboratory (`/app/laboratory`) | Placeholder | Order list, report upload, push to patient | LR-*, IN-04 | 0 → 3 |
| 12 | Admissions and beds (`/app/beds`) | KPI only | 20-bed grid, admit, discharge + final bill | IN-06 | 0 → 3 |
| 13 | Billing (`/app/billing`) | Placeholder | Invoices, collected/due, take payment | IN-05 | 0 → 3 |
| 14 | Follow-up (`/app/followup`) | Placeholder | One reminder button | FU-*, NT-* | 3 |
| 15 | Documents and uploads | – | – | DC-* | 3 |
| 16 | AI scribe | Mentioned ("ambient note drafting") | – | SC-* | 4 |
| 17 | Audit log and versioning | – | Append-only audit list in admin tab | AU-*, CN-04, RX-10 | 0 (UI) → 1 |
| 18 | Tenancy, roles, sessions | 3 fake login roles | 7 demo roles with screen filter | MT-*, AC-*, AR-* | 1 |
| 19 | Onboarding, trial, manual billing, super-admin | – | – | SB-* | 4 |
| 20 | Management analytics (`/app/analytics`) | Placeholder | Basic charts | – | 0 basic, 6 full |
| 21 | WhatsApp chatbot, AI patient support, AI call centre, workflow automation, clinical AI tools | Placeholders | – | Only FU-06 (WhatsApp reminders) | 6 |

## 3. Target structure

```
Hospital Management System/
├── apps/
│   ├── web/        # today's hms-demo (moved in Phase 1)
│   └── api/        # NestJS backend (Phase 1)
├── packages/shared # types, role matrix, i18n keys, validation
├── docs/           # ROADMAP.md, srs/, ADRs
├── prototypes/     # nirog-patient-management.html (reference only)
└── docker-compose.yml  # web, api, postgres, redis, minio
```

## 4. Phases

Phases 1–5 follow SRS section 9.1 and keep its gates. Phase 0 is added in front (the merge itself), Phase 6 behind (hms-demo modules the SRS does not cover), and three new phases carry what the SRS never specified: **D1 and D2** (diagnostic centre) and **H1** (inpatient hospital). Sprint counts are rough estimates for one developer in 2-week sprints.

**Build order:** 0 → 1 → **D1** → *first diagnostic-centre pilot* → **D2** → 2 → 3 → **H1** → 4 → 5 → 6.

### Phase 0 – Merge: Nirog fully operational inside hms-demo (frontend only, ~2 sprints)

**Status: built on 10 Nov 2026**, including a demo of the D1 flow (test billing → sample → result → verify → report print → delivery). Checked by a scripted browser walk-through against a test bundle; the real `npm run build` / Docker build has not been run yet. Plain React store instead of Zustand, so no dependency was added.

Goal: everything the HTML prototype does works in the React app, in the hms-demo design, with no backend.

- Rebrand to Nirog; add Noto Sans Bengali; add i18n (`bn`/`en`) with a language switch remembered per user.
- One client store (Zustand, persisted to localStorage) porting the prototype's state `S` and actions `A`: doctors, serials, priority requests, invoices, lab orders, medicines, cart, beds, records, notification log, audit log.
- Replace the placeholder pages with working screens: reception, assistant, doctor, laboratory, pharmacy, beds, billing, monitors, admin; add `/patient` and fullscreen `/monitor/:id`.
- Role-based navigation from login: Admin, Reception manager, Doctor's assistant, Doctor, Lab, Pharmacy, Patient (the prototype's `ROLES` map).
- Keep the prototype rules exactly: serial numbers never change; priority goes through a separate lane with admin PIN and an audit entry; ETA = people ahead × 8 min + late + priority delay; "3 ahead – leave now" and "your turn" alerts; doctor-late broadcast; low-stock alerts; discharge creates the final bill; monitor exit needs PIN.
- Keep "auto simulation" as a demo toggle. Keep large-font and voice read-out (NF-09).
- Dashboard KPIs computed from the store instead of hard-coded numbers.
- **Gate:** a scripted walk-through of every prototype action passes in hms-demo at 360 px and desktop, in both languages.

### Phase 1 – Foundation (~4 sprints)

**Status (10 Nov 2026): 1A and 1B mostly built, 1C barely started.** Checked with 8 API tests and a browser walk-through with six signed-in roles against the real API; the Docker images themselves have not been built yet.

Built: real sign-in with per-user accounts and sessions (30-minute idle sign-out), user management, permissions enforced on the server for every action and for what each role's screen data contains (AR-1), append-only audit log at database level (AU-02) recording sign-ins, refusals, approvals, discounts, verifications, prints and user changes, serial numbers that the database refuses to change, priority lane with server-checked PIN, daily queue rollover, chamber monitors paired by secret link with no login and no names, payments recorded per user and day, stable patient IDs (`PAT-000001`), technologist-enters / consultant-verifies split, all Phase 0 screens moved onto the API.

Not built yet from this phase: SMS one-time-code sign-in (AC-01 — username and password for now), patient record screens (timeline, allergies, vitals, search, duplicate merge: PR-02 to PR-08), version history for amended results, tenant feature switches and the cross-tenant isolation test (MT-03, MT-04 — single tenant today), import of old data (MT-05, IN-08), encryption at rest and central logs (NF-04, NF-12), written API docs (NF-13).

#### Added 13 Nov 2026 — ready for a diagnostic-centre pilot, on paper

Built and tested (14 API tests, 51 browser checks): **Admin panel** (hospital details, PIN, doctors, test catalogue with per-sex reference ranges, medicines and stock, beds, users), every change audited and nothing with history deletable; old invoices keep their own price and ranges when the catalogue changes; **invoice cancel with refund** (admin, reason required); **cash drawer and shift closing** per user with the admin's daily view; **barcode labels** (Interleaved 2 of 5) and **80 mm thermal receipt**; change-own-password; **first start without demo data** with real credentials; in-place database upgrade; **scheduled checked backups**; security headers. Install guide: `docs/DEPLOY.md`.

Still to prove on real equipment before a centre depends on it: the Docker build itself, a barcode scanner reading the labels, the thermal printer, a full restore.

### Phase D1 – Diagnostic core: registration to printed report (~4 sprints)

**Status (13 Nov 2026): built** except QR verification, the secure online report link and real SMS (no gateway yet), combined envelope label, and department-wise daily summary.

Goal: a diagnostic centre can run its whole day on Nirog.

- **Test catalogue:** departments (haematology, biochemistry, serology, urine/stool, microbiology, histopathology, X-ray, USG, ECG, Echo), tests and profiles/panels, price, sample type and container, method, unit, reference range by age and sex, turnaround time, report template.
- **Front desk billing:** search or register patient, pick tests by code/name, referring doctor, discount with approval limit per role, paid/due/advance, promised delivery time, money receipt on A5 and 80 mm thermal paper, invoice cancel/refund with reason and approval.
- **Sample collection:** barcode label per tube, collected/received/rejected status, recollection request, collection-room serial using the Nirog queue and monitor.
- **Worklist and result entry:** per-department pending list, scan barcode to open, numeric results with auto High/Low flags and calculated fields (LDL, A/G ratio, eGFR, indices), text and template results, previous result beside the new one.
- **Two-step release:** technologist enters, pathologist/consultant verifies; only verified reports print as final. Amendments create a new version with a reason.
- **Report print:** department-wise layouts, centre letterhead or pre-printed pad with margin offsets, Bangla-safe PDF, technologist and consultant signature blocks, QR verification, combined print of all ready reports, envelope label, reprint log.
- **Delivery:** ready/printed/delivered status with receiver name, due must be cleared (or overridden with reason) before delivery, SMS when ready, secure link to download the PDF.
- **Daily money:** user-wise collection, due collection, shift closing, daily summary by department and test.
- **Before any real patient data:** daily encrypted backup with a tested restore, TLS, and the tenant-isolation test (pulled forward from Phase 5).
- **Gate:** one real centre's price list is loaded and a full day is replayed: 50 invoices, all reports printed on its own pad and matching preview, cash closing balances to the taka.

### Phase D2 – Diagnostic advanced (~5 sprints)

**Status (13 Nov 2026): reporting part built.** Date-range management report (money received, refunds, pharmacy, expenses, net cash; tests by department and by test; referrer totals; patients by doctor; outstanding dues) with CSV export, and an expense book. Not built: analyser interface, culture/histopathology/imaging templates, QC, send-out tests, referral commission rules and payments, doctor shares, reagent inventory, corporate clients and packages, home collection, on-premise sync.

- **Analyser interface:** results flow from machines over ASTM/HL7 (serial or TCP) through a small on-site bridge service; technologist reviews before saving.
- **Special report types:** culture and sensitivity with antibiotic panels, histopathology/cytology narrative, imaging reports from per-modality templates with image attach; typist drafts, reporting doctor approves.
- **Quality control:** daily QC values per analyser with Levey-Jennings chart; delta check against the previous result; critical-value call log.
- **Send-out tests:** tests outsourced to a partner lab, tracking, cost and incoming report.
- **Referral accounting:** referring doctors and agents, rules per test or department, statements and payments, visible only to Admin and Accounts.
- **Doctor shares:** reporting-doctor fee per report and consultant share of chamber fees, with statements.
- **Inventory:** reagents, tubes, films and consumables with lot and expiry, purchase and supplier dues, per-test consumption, reorder alerts.
- **Accounts:** expenses, bank deposits, income/expense statement, VAT/tax settings on invoices.
- **Corporate and packages:** health-check packages, corporate clients on credit with monthly statements.
- **Home collection:** booking, collector assignment, sample hand-over.
- **MIS:** test-wise and referral-wise income, due ageing, turnaround time, cancelled/discounted invoices.
- **Offline-safe deployment:** optional on-premise server on the centre's LAN that keeps working without internet and syncs to the cloud.
- **Gate:** one analyser posts results end to end with no retyping; month-end referral and accounts statements match a hand check.

### Phase 2 – Core clinical (~4 sprints)

**Status (13 Nov 2026): first working version built** (20 API tests and 75 browser checks cover the whole system as of this date).

Built: patient search and record with stable ID, allergy banner on every clinical screen, vitals with BMI, timeline cut down per role, every record open logged and shown to the admin (PR-01 to PR-05, PR-07, AU-01); consultation note opened from the live queue with Draft/Finalized, 5-second autosave, amendments that need a reason and keep earlier versions (CN-01, CN-02, CN-04, CN-06); prescription builder with `1+0+1` dosing, Bangla instructions on the print, allergy and duplicate warnings, typed-reason override written to the audit log, DRAFT watermark, approval by the prescribing doctor's own account only, pre-printed pad mode (RX-01, RX-03, RX-04, RX-07, RX-08, RX-10, LG-03); approved prescriptions land in the pharmacy with the allergy shown and dispensing flows back (RX-11, IN-03); follow-up date on the note, due/overdue list, booking through the ordinary queue (FU-01, FU-02, FU-04); the doctor reads lab reports.

Not built: Bangladeshi medicine catalogue with generic names, so the allergy check matches the typed name only and cannot see that a brand contains an allergen (RX-02, RX-05 partly); note templates and shortcuts (CN-03, CN-07); pad designer (RX-06); favourites and voice (RX-12); ICD-10 (CN-05); duplicate-patient merge (PR-08); document upload (PR-06, DC-*); offline continue (NF-08); reminder SMS (FU-03, NT-*); lab result trends (LR-03).

- Consultation opened from the live queue; structured note with Draft/Finalized, versions with reason, 5-second autosave with offline continue; templates and shortcuts.
- Prescription builder: Bangladeshi medicine catalog, `1+0+1` notation, allergy and duplicate-ingredient warnings, typed-reason override, Draft watermark, approval by prescribing doctor only, pad designer with live preview, Bangla-embedded PDF, favourites, voice search.
- Hand-off: approved prescription lands in the pharmacy queue with allergy banner; dispensing status flows back.
- Requirements: CN-01 CN-02 CN-03 CN-04 CN-05 CN-06 CN-07, RX-01 RX-02 RX-03 RX-04 RX-05 RX-06 RX-07 RX-08 RX-10 RX-11 RX-12, PR-06, AR-2 AR-3, IN-01 IN-03, LG-03, NF-08 NF-11 NF-14.
- **Gate (SRS):** three doctors each complete 20 sample consultations in a sandbox tenant; printed pad matches preview.

### Phase 3 – Continuity (~3 sprints)

**Status (13 Nov 2026): SMS and follow-up parts built.** A generic HTTP SMS gateway is set in the Admin panel (URL with `{to}` `{text}` `{key}`, GET or POST, success text, language, which events send); a background sender retries three times; messages carry serial numbers, times and report IDs only (NT-01 to NT-04, FU-03 as a day-before reminder). Not built: confirm/reschedule link (FU-05), WhatsApp (FU-06), document upload (DC-*), lab trends and outside reports (LR-03, LR-05, LR-06). No real provider has been tried — only a local stand-in gateway.

- Follow-up date books a normal serial; overdue list; SMS reminders with confirm/reschedule link; swappable SMS gateway with templates, delivery status, cost and opt-out.
- Document upload (camera/file, 20 MB, type tags, signed expiring links, inline preview).
- Lab: numeric results with reference ranges, High/Low/critical flags, trends, orders from the note, outside reports.
- Remaining hand-offs: consultation charge to billing, admission request to beds.
- Requirements: FU-01 FU-02 FU-03 FU-04 FU-05 FU-06, NT-01 NT-02 NT-03 NT-04, DC-01 DC-02 DC-03 DC-04 DC-05, LR-01 LR-02 LR-03 LR-04 LR-05 LR-06, IN-04 IN-05 IN-06.
- **Gate (SRS):** reminders deliver on a live SMS gateway; overdue list correct on test data.

### Phase H1 – Inpatient hospital (~4 sprints)

**Status (13 Nov 2026): admission and billing built.** Bed board by ward with daily rates, admission of an existing or new patient under a doctor, automatic bed charge for every admitted day (also for days the server was off), service/medicine/OT charges, deposits, bed transfer, discharge blocked by a due unless a reason is typed, automatic refund of unused deposit, discharge summary written by the doctor, printable interim and final bill. The doctor sees patients and summaries but no amounts. Not built: nursing station, medication chart, OT scheduling, emergency triage, certificates, pharmacy purchase and indoor requisition, staff attendance.

- **Admission:** wards, cabins and beds with daily rates, advance deposits, transfer between beds, attendant details.
- **Running bill:** daily bed charge posted automatically, services, medicines from pharmacy, investigations, doctor visits; interim bill any time; final bill with discount approval; discharge blocked until settled or overridden.
- **Nursing station:** vitals chart, medication chart with given/missed, nursing notes, intake/output.
- **Operation theatre:** booking, team, OT note, consumables used, OT and surgeon charges.
- **Emergency:** quick registration without full details, triage level, convert to admission.
- **Discharge:** discharge summary in Bangla or English, certificates (birth, death, medical), follow-up booked into the queue.
- **Pharmacy completion:** purchase, supplier dues, batch and expiry, returns, indoor requisitions against a patient's bill.
- **Staff:** shifts and attendance, with device attendance import as an option.
- **Gate:** a patient is taken from emergency through admission, OT and discharge with a final bill that matches manual calculation.

### Phase 4 – Intelligence and growth (~4 sprints)

- AI scribe: tenant switch, stored consent before recording, Bangla/English/mixed transcript, section-by-section acceptance with source excerpts, 30-day audio deletion, provider as tenant setting, minutes cap, full audit.
- QR verification page for approved prescriptions.
- Self-serve signup wizard, 7-day trial, plans in BDT, manual bKash/bank transaction-ID payment, read-only after lapse, super-admin console.
- Security extras: 2FA, session list, custom roles, break-glass read, tenant export, branches, patient access history.
- Requirements: SC-01 SC-02 SC-03 SC-04 SC-05 SC-06 SC-07 SC-08 SC-09, RX-09, SB-01 SB-02 SB-03 SB-04 SB-05 SB-06, AC-02 AC-04 AC-05, AR-4, MT-06 MT-07, AU-06.
- **Gate (SRS):** scribe cannot start without stored consent; 30-day deletion job verified.

### Phase 5 – Hardening and pilot (~2 sprints + pilot)

- Performance and capacity tests, backups with restore drill, penetration test, privacy and data-location decisions, then pilot with the first five hospitals/clinics.
- Requirements: NF-01 NF-02 NF-03 NF-05 NF-06 NF-07. All eight acceptance tests in SRS 9.2 pass.

### Phase 6 – Engagement and AI operations (after pilot; outside the current SRS)

hms-demo modules with no SRS requirements yet. Each needs its own short spec before build.

- WhatsApp chatbot (book, reschedule, queue position) – extends FU-06.
- AI patient support (appointments, bills, queue questions; human hand-off).
- AI call centre and voice assistant.
- Full management analytics; internal workflow automation (handover checklists, reorder triggers).
- Operational AI tools (bed and staffing forecasts).

## 5. Roles after the merge

SRS roles: Doctor, Nurse, Receptionist, Pharmacist, Lab tech, Billing, Admin, Patient. Added from the prototype: **Doctor's assistant** (serial update and entry only) and **Reception manager** (maps to Receptionist + priority requests). Added from SRS 5.4: **Super admin** (platform owner). The SRS section 3 matrix is the single source for permissions and lives in `packages/shared`.

## 6. Conflicts found between the three sources

| Topic | hms-demo says | SRS says | Resolution |
|---|---|---|---|
| Insurance claims | Billing shows "insurance claim status" | Out of scope this release | Corporate credit clients come in D2; insurer claim filing stays out until a customer needs it |
| AI symptom triage | "Symptom triage guidance" in AI support | Product does not diagnose (NF-14); scribe never proposes diagnosis or medicine | Kept as a product rule, not only an SRS one: a wrong AI answer on symptoms is a patient-safety and liability risk. Phase 6 AI answers logistics (booking, queue, bills, report status); symptoms → human hand-off |
| Clinical AI | "Early-warning flags from vitals trends" | Same safety statement | Defer; needs clinical sign-off and its own spec |
| Patient portal with messaging | Patients see records, results and messages | Open question: login portal or SMS links only | Phase 0 keeps the tracker; decide before Phase 3 |
| Native app channel | "App" as a booking channel | Web/PWA only | "App" means the PWA |
| Call transcripts in patient record | Logged to record | SMS/clinical data rules (NT-03, IN-07) | Phase 6 spec must define what may be stored |

## 7. Open questions

From SRS 9.4: medicine catalog source; AI provider and region; plan prices in BDT; audit retention period; launch SMS gateway; patient login portal or SMS links; ICD-10 for hospital tenants; whether serial-integrity fully covers follow-ups.

New from this merge:

1. Resolved: there is no existing backend. MT-05 and IN-08 become an Excel/CSV import tool for a new customer's old patient and price lists.
2. Confirm the backend stack in decision 5.
3. Where does Doctor's assistant sit in the access matrix (can they take vitals like a receptionist)?
4. The prototype's admin PIN for priority approval and monitor exit: keep a PIN, or replace with the admin's own login/2FA?
5. Ambulance call in the patient tracker: real dispatch integration or a phone link?
6. Which analyser models do the first target centres use? That decides the D2 interface work.
7. Cloud only, or on-premise with sync, for the first diagnostic pilot?
8. Barcode label and thermal receipt printer models to support first.

## 8. SRS requirement coverage

All 107 SRS requirement IDs and AR-1 to AR-5 (112 in total) are assigned to exactly one phase above (Phase 1: 32, Phase 2: 27, Phase 3: 24, Phase 4: 23, Phase 5: 6). Phases D1, D2 and H1 have no SRS IDs; their bullet lists are the specification until a short SRS is written for each.
