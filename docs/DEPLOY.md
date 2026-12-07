# Installing Nirog on a centre's server

Needs: one always-on computer with Docker (Linux, or Windows with Docker Desktop), 2 GB RAM, on the centre's LAN.

## 1. First start

```
copy .env.example .env          (Linux: cp .env.example .env)
```

Edit `.env`: set `NIROG_DEMO=0`, an admin password and an admin PIN. Then:

```
docker compose up --build -d
docker compose logs api         # shows generated credentials if you left them empty
```

Open `http://<server-ip>:8080` from any computer on the LAN and sign in as `admin`.

## 2. Set the centre up (Admin panel)

1. **Hospital** – name, address, hotline (printed on every report and receipt).
2. **Test catalogue** – your prices, and reference ranges validated by your own laboratory. The ranges shipped are examples only.
3. **Doctors**, **Medicines**, **Beds** (with the daily rate of each bed) – whatever the centre uses.
   **SMS** – the gateway URL and key from your SMS provider, then send a test.
4. **Users** – one account per person. Reports can only be released by a `Consultant (reports)` account.
5. Print one report on the centre's pad and one receipt on its printer, and adjust the pad's top space.

## 3. Backups

The `backup` container writes a checked copy of the database to `./backups` every 6 hours and keeps 14 days.
**Copy that folder to another machine or a USB disk on a schedule** — a backup on the same disk does not survive that disk.

Restore:

```
docker compose stop api backup
docker run --rm -v hospitalmanagementsystem_nirog-data:/data -v "%cd%/backups:/backups" alpine sh -c "cp /backups/nirog-YYYYMMDD-HHMMSS.db /data/nirog.db && rm -f /data/nirog.db-wal /data/nirog.db-shm"
docker compose start api backup
```

(The volume name is `<folder name in lower case, no spaces>_nirog-data`; check with `docker volume ls`.) Practise a restore once before going live.

## 4. Updating

```
docker compose up --build -d
```

The database is upgraded in place on start; nothing is deleted. Take a backup first (`docker compose exec backup python backup.py`).

## 5. HTTPS

On a closed LAN the app works over plain http. If it is reachable from outside the building, put a TLS proxy
(Caddy, nginx with a certificate, or a Cloudflare tunnel) in front of port 8080. The app then marks its cookie
`Secure` by itself. Do not expose port 8080 to the internet directly.

## 6. Patients downloading reports from your website

The report page is part of this system: `http(s)://<this system>/reports`. A patient types the invoice number and the
mobile number given at the counter, sees the verified report and downloads it as a PDF. A report is released only when
every result is verified and the bill is fully paid.

1. Make this system reachable from the internet under its own name, for example `https://report.yourcentre.com`
   (a TLS proxy or tunnel in front of port 8080 — see section 5). On a LAN-only install the page works inside the building only.
2. Admin panel → Hospital → "Public address": enter that address. From then on the report-ready SMS carries a private
   link (`/r/<code>`), and every report prints a QR code that opens the same page.
3. On your website, link the "Download report" button to `https://report.yourcentre.com/reports`. Nothing else is needed.

The page cannot be shown inside an iframe on another site (blocked on purpose). If your web developer prefers to build
the form on the website itself, set `NIROG_PUBLIC_ORIGINS` and call:

- `POST /api/public/report/find` with `{"id": "D-0012", "mobile": "017..."}` → `{"token": "..."}`
- `GET /api/public/report/<token>` → state (`ready`, `pending`, `due`, `cancelled`) and the report
- `GET /api/public/report/<token>/pdf` → the PDF file

Wrong guesses are limited to 8 per 5 minutes per address. The PDF uses Latin letters; a patient name typed in Bangla
prints correctly on screen and paper but not in the PDF.

## 7. Not done yet — know before you sell

- The Docker build and a real barcode scanner / thermal printer have not been tried on this code yet.
- SMS works through any HTTP gateway you set under Admin panel → SMS, but it has only been tried against a stand-in, not a real provider. The api container needs internet access for it. Send a test from that screen before relying on it.
- Fonts load from Google Fonts; without internet the screens fall back to system fonts (still readable).
- One centre per installation. No penetration test has been done.
- See `docs/ROADMAP.md` for the clinical (EMR, prescriptions), inpatient and AI phases, which are not built.
