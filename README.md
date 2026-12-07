# Nirog (নিরোগ) – Hospital & Diagnostic Management System

- `hms-demo/` – web app (React 19 + Vite, served by nginx).
- `api/` – backend (Python, Flask, SQLite). All rules, permissions and the audit log live here.
- `docs/ROADMAP.md` – phases, what is built, what is next.
- `docs/srs/` – SRS: Clinical & Platform Gap Closure (3 Nov 2026).
- `prototypes/nirog-patient-management.html` – the original prototype, reference only.

## Run with Docker

```
docker compose up --build
```

Open http://localhost:8080. Demo accounts (password `demo1234`): `admin`, `manager`, `assistant`, `doctor`, `lab`, `consultant`, `pharmacy`, `patient`. Everything the centre owns (name, doctors, tests and prices, medicines, beds, users) is edited under **Admin panel**. Admin PIN for priority approval and closing a monitor: `1234`.

The database is the Docker volume `nirog-data`. `docker compose down -v` deletes it.

## Run for development

```
cd api && pip install -r requirements.txt && flask --app app run --port 8000
cd hms-demo && npm install && npm run dev
```

API tests: `cd api && pip install pytest && python -m pytest -q`

## Installing for a real centre

See `docs/DEPLOY.md` (first start without demo data, admin panel set-up, backups and restore, updates, HTTPS).
