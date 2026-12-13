"""Nirog API (roadmap Phase 1): Flask + SQLite.

- Every rule that used to live in the browser store now runs here, inside one transaction per action.
- Access is decided on the server by role (AR-1); the UI only hides what the server would refuse anyway.
- The audit table is append-only at database level (AU-02).
"""
import datetime
import io
import json
import re
import os
import secrets
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from flask import Flask, Response, g, jsonify, request
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash, generate_password_hash

import report_pdf
import interactions
import seed

DB = os.environ.get('NIROG_DB', str(Path(__file__).parent / 'nirog.db'))
DEMO = os.environ.get('NIROG_DEMO', '1') == '1'
RICH_DEMO = DEMO and os.environ.get('NIROG_RICH_DEMO', '1') == '1'   # a year of made-up activity in the demo centre (off in tests)
UTC_OFFSET_MIN = int(os.environ.get('NIROG_UTC_OFFSET_MIN', '360'))  # Bangladesh
IDLE_MIN = int(os.environ.get('NIROG_SESSION_IDLE_MIN', '30'))       # AC-03
COOKIE = 'nirog_s'
MIN_PER_PATIENT = 8
ROLES = ('admin', 'mgr', 'asst', 'doc', 'lab', 'cons', 'ph', 'pat')
STAFF = tuple(r for r in ROLES if r != 'pat')
T = 1  # single tenant for now; every query still filters by tenant_id

app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)  # nginx sits in front: real client address and https flag
app.config['MAX_CONTENT_LENGTH'] = 8 * 1024 * 1024        # room for a 5 MB document sent as base64
write_lock = threading.Lock()
BN = str.maketrans('0123456789', '০১২৩৪৫৬৭৮৯')


def bn(n):
    return str(n).translate(BN)


def now():
    return int(time.time() * 1000)


def today():
    return time.strftime('%Y-%m-%d', time.gmtime(time.time() + UTC_OFFSET_MIN * 60))


class Refuse(Exception):
    def __init__(self, en, bn_=None, code=400):
        self.pair, self.code = [en, bn_ or en], code


# ---------- database ----------
def connect():
    c = sqlite3.connect(DB, timeout=10, isolation_level=None)
    c.row_factory = sqlite3.Row
    c.execute('PRAGMA foreign_keys=ON')
    c.execute('PRAGMA journal_mode=WAL')
    return c


def db():
    if 'db' not in g:
        g.db = connect()
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    c = g.pop('db', None)
    if c is not None:
        c.close()


def q(sql, *a):
    return db().execute(sql, a).fetchall()


def one(sql, *a):
    return db().execute(sql, a).fetchone()


def run(sql, *a):
    return db().execute(sql, a)


def meta(k, default=''):
    r = one('SELECT v FROM meta WHERE tenant_id=? AND k=?', T, k)
    return r['v'] if r else default


def set_meta(k, v):
    run('INSERT INTO meta (tenant_id,k,v) VALUES (?,?,?) ON CONFLICT (tenant_id,k) DO UPDATE SET v=excluded.v', T, k, str(v))


def next_seq(k):
    n = int(meta(k, '0')) + 1
    set_meta(k, n)
    return n


# columns added after the first release; an older database gets them on start, nothing is dropped
MIGRATE = (
    ('doctor', 'active', 'INTEGER NOT NULL DEFAULT 1'), ('test', 'active', 'INTEGER NOT NULL DEFAULT 1'),
    ('medicine', 'active', 'INTEGER NOT NULL DEFAULT 1'), ('medicine', 'low', 'INTEGER NOT NULL DEFAULT 10'),
    ('bed', 'active', 'INTEGER NOT NULL DEFAULT 1'), ('bed', 'ward', "TEXT NOT NULL DEFAULT ''"),
    ('dx_order', 'cancelled_at', 'INTEGER'), ('dx_order', 'cancel_reason', 'TEXT'), ('dx_item', 'spec', 'TEXT'),
    ('invoice', 'cancelled', 'INTEGER NOT NULL DEFAULT 0'), ('payment', 'kind', "TEXT NOT NULL DEFAULT 'pay'"),
    ('patient', 'address', "TEXT NOT NULL DEFAULT ''"), ('patient', 'blood', "TEXT NOT NULL DEFAULT ''"), ('patient', 'allergies', "TEXT NOT NULL DEFAULT ''"),
    ('patient', 'chronic', "TEXT NOT NULL DEFAULT ''"), ('audit', 'kind', "TEXT NOT NULL DEFAULT 'event'"),
    ('bed', 'rate', 'INTEGER NOT NULL DEFAULT 0'), ('patient', 'sms_optout', 'INTEGER NOT NULL DEFAULT 0'),
    ('dx_order', 'token', 'TEXT'), ('dx_item', 'verified_at', 'INTEGER'), ('consult', 'invest', "TEXT NOT NULL DEFAULT ''"),
    ('patient', 'merged_into', 'INTEGER'), ('medicine', 'generic', "TEXT NOT NULL DEFAULT ''"), ('doctor', 'degrees', "TEXT NOT NULL DEFAULT ''"), ('doctor', 'desig', "TEXT NOT NULL DEFAULT ''"), ('doctor', 'reg', "TEXT NOT NULL DEFAULT ''"), ('doctor', 'chamber', "TEXT NOT NULL DEFAULT ''"), ('doctor', 'phone', "TEXT NOT NULL DEFAULT ''"),
    ('doctor', 'photo', 'BLOB'), ('doctor', 'photo_at', 'INTEGER'),
    ('test_param', 'crit_lo', 'REAL'), ('test_param', 'crit_hi', 'REAL'), ('serial', 'video', 'INTEGER NOT NULL DEFAULT 0'), ('serial', 'room', 'TEXT'),
    ('analyser', 'auto', 'INTEGER NOT NULL DEFAULT 0'),
    ('consult', 'history', "TEXT NOT NULL DEFAULT ''"), ('consult', 'vitals', "TEXT NOT NULL DEFAULT '{}'"), ('consult', 'lang', "TEXT NOT NULL DEFAULT 'bn'"),
    ('dx_order', 'referrer_id', 'INTEGER'), ('dx_item', 'comm', 'INTEGER'),
)

# critical limits filled in once for the usual tests (by parameter key); the admin changes them in Settings → Tests
CRIT_DEFAULTS = (('hb', 7, 20), ('wbc', 2, 30), ('plt', 20, 1000), ('glu', 2.5, 25), ('cr', None, 5), ('k', 2.8, 6.2), ('na', 120, 160))
DELTA_PCT = 50          # a result this much (%) above or below the patient's last one is a delta-check warning
DELTA_DAYS = 180        # ... when that last one is this recent


def init_db(reset=False):
    c = connect()
    try:
        if reset:
            c.execute('PRAGMA foreign_keys=OFF')
            for r in c.execute("SELECT type, name FROM sqlite_master WHERE type IN ('trigger','table') AND name NOT LIKE 'sqlite_%' ORDER BY type DESC").fetchall():
                c.execute(f'DROP {r["type"]} IF EXISTS "{r["name"]}"')
        c.executescript((Path(__file__).parent / 'schema.sql').read_text(encoding='utf8'))
        for table, col, ddl in MIGRATE:
            if col not in [r['name'] for r in c.execute(f'PRAGMA table_info({table})')]:
                c.execute(f'ALTER TABLE {table} ADD COLUMN {col} {ddl}')
        c.execute('CREATE INDEX IF NOT EXISTS dx_order_referrer ON dx_order (tenant_id, referrer_id, at)')
        if not c.execute('SELECT 1 FROM tenant').fetchone():
            c.execute('BEGIN')
            for line in seed.run(c, T, today(), now(), demo=DEMO, admin_password=os.environ.get('NIROG_ADMIN_PASSWORD'), admin_pin=os.environ.get('NIROG_ADMIN_PIN')):
                print(line, flush=True)
            c.execute('COMMIT')
        if not c.execute("SELECT 1 FROM meta WHERE tenant_id=? AND k='crit_defaults'", (T,)).fetchone():
            for k, lo, hi in CRIT_DEFAULTS:
                c.execute('UPDATE test_param SET crit_lo=?, crit_hi=? WHERE tenant_id=? AND k=? AND crit_lo IS NULL AND crit_hi IS NULL', (lo, hi, T, k))
            c.execute("INSERT INTO meta (tenant_id,k,v) VALUES (?,'crit_defaults','1')", (T,))
        if DEMO and not c.execute("SELECT 1 FROM test WHERE tenant_id=? AND code='HBA1C'", (T,)).fetchone():
            c.execute("INSERT INTO test (tenant_id,code,name,dept,price,sample,sort,active) VALUES (?,'HBA1C','HbA1c (glycated haemoglobin)','Biochemistry',900,'EDTA blood',(SELECT coalesce(max(sort),0)+1 FROM test),1)", (T,))
            c.execute("INSERT INTO test_param (tenant_id,code,k,name,unit,type,def,lo_m,hi_m,lo_f,hi_f,calc,sort) VALUES (?,'HBA1C','hba1c','HbA1c','%','num','',4,5.6,4,5.6,'',0)", (T,))
        for b in c.execute("SELECT * FROM bed WHERE patient IS NOT NULL AND NOT EXISTS (SELECT 1 FROM admission a WHERE a.bed_no=bed.no AND a.tenant_id=bed.tenant_id AND a.status='in')").fetchall():
            iid = c.execute('INSERT INTO invoice (tenant_id,patient,it_en,it_bn,amount,received,at) VALUES (?,?,?,?,0,0,?)', (b['tenant_id'], b['patient'], f"Admission – bed {b['no']}", f"ভর্তি – বেড {bn(b['no'])}", now())).lastrowid
            c.execute('INSERT INTO admission (tenant_id,patient,bed_no,invoice_id,day_in,admitted_at) VALUES (?,?,?,?,?,?)', (b['tenant_id'], b['patient'], b['no'], iid, today(), now()))
        # the old demo centre name becomes the FitX centre (one time; the admin can still change it in Settings)
        c.execute("UPDATE tenant SET name_en='FitX Diagnostic & Consultation Centre', name_bn='ফিটএক্স ডায়াগনস্টিক অ্যান্ড কনসালটেশন সেন্টার', short_en='FitX Diagnostic', short_bn='ফিটএক্স ডায়াগনস্টিক', addr_en='Akran Shopping Center, Akran Bazar, Birulia, Savar', addr_bn='আকরান শপিং সেন্টার, আকরান বাজার, বিরুলিয়া, সাভার' WHERE name_en LIKE 'Shimultala General Hospital%'")
        c.execute("UPDATE tenant SET addr_en='Akran Shopping Center, Akran Bazar, Birulia, Savar', addr_bn='আকরান শপিং সেন্টার, আকরান বাজার, বিরুলিয়া, সাভার' WHERE name_en LIKE 'FitX%' AND addr_en LIKE '%Hotline 16219%'")
        demo_pic = Path(__file__).parent / 'assets' / 'demo-doctor.jpg'
        if DEMO and demo_pic.is_file() and not c.execute("SELECT 1 FROM meta WHERE tenant_id=? AND k='demo_photo'", (T,)).fetchone():   # once: the demo's first doctor gets a face
            first = c.execute('SELECT id FROM doctor WHERE tenant_id=? AND photo_at IS NULL ORDER BY id LIMIT 1', (T,)).fetchone()
            if first:
                c.execute('UPDATE doctor SET photo=?, photo_at=? WHERE id=?', (demo_pic.read_bytes(), now(), first['id']))
            c.execute("INSERT INTO meta (tenant_id,k,v) VALUES (?,'demo_photo','1')", (T,))
        if c.execute("SELECT 1 FROM tenant WHERE name_en LIKE 'FitX%'").fetchone():      # the FitX centre's own details, only where nothing was typed yet
            for k, v in (('h_phone', '01616959576'), ('h_email', 'fitxdiagnostic@gmail.com'), ('h_tag', 'সুস্থতার প্রত্যয়ে...'), ('h_logo', '1')):
                c.execute('INSERT OR IGNORE INTO meta (tenant_id,k,v) VALUES (?,?,?)', (T, k, v))
                c.execute("UPDATE meta SET v=? WHERE tenant_id=? AND k=? AND v=''", (v, T, k))
        if DEMO:
            for mn, gn in (('Napa 500mg', 'Paracetamol'), ('Seclo 20mg', 'Omeprazole'), ('Ace 100mg', 'Paracetamol'), ('Saline 500ml', 'Sodium chloride'), ('Atova 10mg', 'Atorvastatin'), ('Penicillin V 250mg', 'Penicillin')):
                c.execute("UPDATE medicine SET generic=? WHERE name=? AND generic=''", (gn, mn))
        if DEMO:
            for nm, pr in (('Dr. Kamrul Islam', ('MBBS, FCPS (Medicine), MD (Cardiology)', 'Associate Professor & Consultant, Department of Cardiology', 'A-45012', 'শনি, সোম, বুধ: বিকাল ৪টা – রাত ৮টা', '01711-000001')),
                           ('Dr. Nusrat Jahan', ('MBBS, FCPS (Obs & Gynae), MS', 'Consultant, Obstetrics & Gynaecology', 'A-51877', 'রবি, মঙ্গল, বৃহস্পতি: বিকাল ৩টা – সন্ধ্যা ৭টা', '01711-000002')),
                           ('Dr. Habib Rahman', ('MBBS, BCS (Health), MD (Internal Medicine)', 'Assistant Professor & Consultant, Medicine', 'A-60234', 'প্রতিদিন (শুক্র বাদে): সকাল ১০টা – দুপুর ২টা', '01711-000003'))):
                c.execute("UPDATE doctor SET degrees=?, desig=?, reg=?, chamber=?, phone=? WHERE name=? AND degrees=''", (*pr, nm))
        for r in c.execute('SELECT tenant_id, id FROM dx_order WHERE token IS NULL').fetchall():
            c.execute('UPDATE dx_order SET token=? WHERE tenant_id=? AND id=?', (secrets.token_urlsafe(18), r['tenant_id'], r['id']))
        if not c.execute('SELECT 1 FROM catalog WHERE tenant_id=? LIMIT 1', (T,)).fetchone():   # pick lists for writing a prescription without voice
            seed.catalog(c, T)
        if not c.execute('SELECT 1 FROM rx_template WHERE tenant_id=? LIMIT 1', (T,)).fetchone():
            seed.templates(c, T)
        if RICH_DEMO and c.execute("SELECT 1 FROM tenant WHERE id=? AND name_en LIKE 'FitX%'", (T,)).fetchone() and not c.execute("SELECT 1 FROM meta WHERE tenant_id=? AND k='demo_rich'", (T,)).fetchone():
            cat = catalogue(c)      # once: patients, reports, prescriptions and money for the past year, so every screen has something to show
            c.execute('BEGIN')
            try:
                seed.rich(c, T, today(), now(), day_ms, lambda code: spec_json(cat[code]))
                c.execute("INSERT INTO meta (tenant_id,k,v) VALUES (?,'demo_rich','1')", (T,))
                c.execute('COMMIT')
            except Exception:
                c.execute('ROLLBACK')
                raise
        cat = catalogue(c)
        for r in c.execute('SELECT bc, code FROM dx_item WHERE spec IS NULL').fetchall():
            c.execute('UPDATE dx_item SET spec=? WHERE bc=?', (spec_json(cat[r['code']]), r['bc']))
        if not c.execute("SELECT 1 FROM meta WHERE tenant_id=? AND k='referrers_v1'", (T,)).fetchone():
            c.execute('BEGIN')
            try:
                rich = RICH_DEMO and c.execute("SELECT 1 FROM meta WHERE tenant_id=? AND k='demo_rich'", (T,)).fetchone()
                referrers_from_names(c, demo_rate=10 if rich else 0)     # the made-up year in the demo shows commission at 10%
                c.execute("INSERT INTO meta (tenant_id,k,v) VALUES (?,'referrers_v1','1')", (T,))
                c.execute('COMMIT')
            except Exception:
                c.execute('ROLLBACK')
                raise
    finally:
        c.close()


# ---------- notifications and audit ----------
def note(en, bn_=None, kind='s', pid=None):
    run('INSERT INTO notification (tenant_id,at,ch,kind,pid,en,bn) VALUES (?,?,?,?,?,?,?)', T, now(), meta('channel', 'App'), kind, pid, en, bn_ or en)


def audit(en, bn_=None, user=None, kind='event'):
    u = user or getattr(g, 'user', None)
    run('INSERT INTO audit (tenant_id,at,user_id,who,role,ip,en,bn,kind) VALUES (?,?,?,?,?,?,?,?,?)', T, now(),
        u['id'] if u else None, u['name'] if u else '-', u['role'] if u else '-', request.remote_addr or '', en, bn_ or en, kind)


# ---------- sessions ----------
fails = {}


def current_user(touch):
    tok = request.cookies.get(COOKIE)
    if not tok:
        return None
    r = one('SELECT u.*, s.last_seen FROM session s JOIN user u ON u.id=s.user_id WHERE s.token=? AND u.active=1', tok)
    if not r:
        return None
    idle = 12 * 60 if r['role'] == 'pat' else IDLE_MIN
    if now() - r['last_seen'] > idle * 60000:
        run('DELETE FROM session WHERE token=?', tok)
        return None
    if touch:  # background polling does not count as activity
        run('UPDATE session SET last_seen=? WHERE token=?', now(), tok)
    return dict(r)


@app.post('/api/login')
def login():
    b = request.get_json(silent=True) or {}
    name, pw = str(b.get('username', '')).strip().lower(), str(b.get('password', ''))
    f = fails.get(name, [0, 0])
    if f[0] >= 5 and time.time() - f[1] < 300:
        return jsonify(error=['Too many attempts. Try again in 5 minutes.', 'অনেকবার ভুল হয়েছে। ৫ মিনিট পর চেষ্টা করুন।']), 429
    u = one('SELECT * FROM user WHERE username=? AND active=1', name)
    if not u or not check_password_hash(u['pw_hash'], pw):
        fails[name] = [f[0] + 1, time.time()]
        audit(f'Login failed: {name}', f'লগইন ব্যর্থ: {name}', user={'id': None, 'name': name or '-', 'role': '-'})
        return jsonify(error=['Wrong username or password', 'ইউজারনেম বা পাসওয়ার্ড ভুল']), 401
    fails.pop(name, None)
    run('DELETE FROM session WHERE last_seen<?', now() - 14 * 3600000)
    tok = secrets.token_urlsafe(32)
    run('INSERT INTO session (token,user_id,created_at,last_seen) VALUES (?,?,?,?)', tok, u['id'], now(), now())
    audit('Login', 'লগইন', user=dict(u))
    g.user = dict(u)
    resp = jsonify(ok=True, state=build_state())
    resp.set_cookie(COOKIE, tok, httponly=True, samesite='Lax', max_age=14 * 3600, secure=request.is_secure)
    return resp


@app.post('/api/logout')
def logout():
    run('DELETE FROM session WHERE token=?', request.cookies.get(COOKIE, ''))
    resp = jsonify(ok=True)
    resp.delete_cookie(COOKIE)
    return resp


@app.get('/api/meta')
def public_meta():
    t = one('SELECT * FROM tenant WHERE id=?', T)
    out = {'demo': DEMO, 'hospital': hospital(t)}
    if DEMO:  # the login page offers these only while the demo flag is on
        out['demoUsers'] = [{'username': r['username'], 'role': r['role']} for r in q('SELECT username, role FROM user WHERE tenant_id=? AND active=1 ORDER BY id LIMIT 8', T)]
    return jsonify(out)


def public_url():
    """The address patients open report links on: Settings first, else the server's own address (NIROG_PUBLIC_URL)."""
    return (meta('public_url') or os.environ.get('NIROG_PUBLIC_URL', '')).rstrip('/')


def hospital(t):
    return {'name': [t['name_en'], t['name_bn']], 'short': [t['short_en'], t['short_bn']], 'address': [t['addr_en'], t['addr_bn']], 'publicUrl': public_url(),
            'phone': meta('h_phone'), 'email': meta('h_email'), 'hours': meta('h_hours'), 'tagline': meta('h_tag'), 'logo': '/logo.png' if meta('h_logo') == '1' else ''}


# ---------- queue helpers ----------
def rollover():
    """A new day starts every doctor's serial from zero. Old serial rows stay in the table."""
    if meta('day') != today():
        run("UPDATE doctor SET cur=0, last=0, late=0, px=0, pin_name='' WHERE tenant_id=?", T)
        set_meta('day', today())
        post_bed_days()
        for c in q('''SELECT c.patient_id, c.followup_day fd, d.name dn FROM consult c JOIN doctor d ON d.id=c.doctor_id
                      WHERE c.tenant_id=? AND c.status='final' AND c.followup_day=?''', T, day_plus(1)):
            sms(c['patient_id'], 'followup', f"Reminder: your follow-up with {c['dn']} is tomorrow ({c['fd']}). {sms_sign()}", f"মনে করিয়ে দিচ্ছি: আগামীকাল ({c['fd']}) {c['dn']}-এর কাছে আপনার ফলো-আপ। {sms_sign()}")
        bump()


def bump():
    set_meta('version', int(meta('version', '0')) + 1)


def doctor(doc_id, need_active=False):
    d = one('SELECT * FROM doctor WHERE tenant_id=? AND id=?', T, doc_id)
    if not d:
        raise Refuse('Doctor not found', 'ডাক্তার পাওয়া যায়নি', 404)
    u = g.user
    if u['role'] in ('asst', 'doc') and u['doctor_id'] != d['id']:
        raise Refuse("Not your doctor's queue", 'এটি আপনার ডাক্তারের সিরিয়াল নয়', 403)
    if need_active and not d['active']:
        raise Refuse(f"{d['name']} is not taking serials", f"{d['name']} এখন সিরিয়াল নিচ্ছেন না")
    return d


def serial_at(doc_id, no):
    return one('SELECT * FROM serial WHERE doctor_id=? AND day=? AND no=?', doc_id, today(), no)


def find_patient(name, mobile='', age=None, sex=None):
    name, mobile = name.strip(), (mobile or '').strip()
    if mobile:
        r = one('SELECT * FROM patient WHERE tenant_id=? AND mobile=? AND lower(name)=lower(?)', T, mobile, name)
        if r:
            return r['id']
    code = 'PAT-%06d' % next_seq('pat_seq')  # never reused (PR-01)
    return run('INSERT INTO patient (tenant_id,code,name,age,sex,mobile,created_at) VALUES (?,?,?,?,?,?,?)', T, code, name, age, sex, mobile, now()).lastrowid


def add_invoice(pid, patient, it_en, it_bn, amount, received=0, dx_id=None):
    iid = run('INSERT INTO invoice (tenant_id,patient_id,patient,it_en,it_bn,amount,received,dx_id,at) VALUES (?,?,?,?,?,?,0,?,?)', T, pid, patient, it_en, it_bn, amount, dx_id, now()).lastrowid
    if received:
        take_payment(iid, received)
    return iid


def take_payment(iid, amount, kind='pay'):
    run('UPDATE invoice SET received=received+? WHERE id=?', amount, iid)
    run('INSERT INTO payment (tenant_id,invoice_id,amount,user_id,day,at,kind) VALUES (?,?,?,?,?,?,?)', T, iid, amount, g.user['id'], today(), now(), kind)


def video_link(room):
    """A private video room for one serial. Jitsi Meet by default; Settings can point to the centre's own Jitsi server."""
    return f"{(meta('video_base') or 'https://meet.jit.si').rstrip('/')}/Nirog-{room}" if room else ''


def book_serial(d, name, pid, paid, video=False):
    if video and meta('video_on', '1') != '1':
        raise Refuse('Video consultation is switched off', 'ভিডিও কনসালটেশন বন্ধ আছে')
    no = d['last'] + 1
    room = secrets.token_urlsafe(12).replace('_', 'x').replace('-', 'y') if video else None
    run('UPDATE doctor SET last=? WHERE id=?', no, d['id'])
    run('INSERT INTO serial (tenant_id,doctor_id,day,no,patient_id,name,at,video,room) VALUES (?,?,?,?,?,?,?,?,?)', T, d['id'], today(), no, pid, name, now(), 1 if video else 0, room)
    if video:
        sms(pid, 'video', f"Video consultation with {d['name']}, serial {no}. Join at your turn: {video_link(room)} {sms_sign()}",
            f"{d['name']}-এর সাথে ভিডিও কনসালটেশন, সিরিয়াল {bn(no)}। পালা এলে যোগ দিন: {video_link(room)} {sms_sign()}")
    add_invoice(pid, name, f"Doctor fee – {d['name']}", f"ডাক্তার ফি – {d['name']}", d['fee'], d['fee'] if paid else 0)
    note(f"Serial {no} booked ({name}) · {d['name']}", f"সিরিয়াল {bn(no)} বুক হয়েছে ({name}) · {d['name']}", 'p', pid)
    sms(pid, 'serial', f"Your serial is {no} with {d['name']}, room {d['room']}. Now serving {d['cur']}. {sms_sign()}", f"{d['name']}-এর কাছে আপনার সিরিয়াল {bn(no)}, রুম {bn(d['room'])}। এখন চলছে {bn(d['cur'])}। {sms_sign()}")
    return no


def viewer_patient():
    """The patient whose tracker is shown: the logged-in patient, or the demo patient for staff previews."""
    u = g.user
    if u['role'] == 'pat':
        return u['patient_id']
    r = one("SELECT patient_id FROM user WHERE tenant_id=? AND role='pat' AND active=1 ORDER BY id LIMIT 1", T)
    return r['patient_id'] if r else None


# ---------- diagnostics helpers ----------
def catalogue(c=None):
    """All tests, active or not. Old invoices keep their own copy (dx_item.spec)."""
    ex = (lambda sql: c.execute(sql, (T,)).fetchall()) if c else (lambda sql: q(sql, T))
    out = {}
    for t in ex('SELECT * FROM test WHERE tenant_id=? ORDER BY sort, code'):
        out[t['code']] = {'name': t['name'], 'dept': t['dept'], 'price': t['price'], 'sample': t['sample'], 'active': bool(t['active']), 'params': []}
    for p in ex('SELECT * FROM test_param WHERE tenant_id=? ORDER BY sort, id'):
        d = {'k': p['k'], 'name': p['name'], 'unit': p['unit']}
        if p['type'] == 'text':
            d.update(type='text', **{'def': p['def']})
        else:
            d['ref'] = {'m': [p['lo_m'], p['hi_m']], 'f': [p['lo_f'], p['hi_f']]}
            if p['calc']:
                d['calc'] = p['calc']
            if p['crit_lo'] is not None or p['crit_hi'] is not None:
                d['crit'] = [p['crit_lo'], p['crit_hi']]
        if p['code'] in out:
            out[p['code']]['params'].append(d)
    return out


def spec_json(test):
    return json.dumps({k: v for k, v in test.items() if k != 'active'}, ensure_ascii=False)


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


CALC = {'ldl': lambda v: None if None in (num(v.get('tc')), num(v.get('hdl')), num(v.get('tg'))) else num(v['tc']) - num(v['hdl']) - num(v['tg']) / 5}


def clean_result(test, val):
    out = {}
    for p in test['params']:
        if p.get('calc'):
            continue
        v = str(val.get(p['k'], '')).strip()[:2000]
        if p.get('type') != 'text' and v and num(v) is None:
            raise Refuse(f"{p['name']}: not a number", f"{p['name']}: সংখ্যা নয়")
        out[p['k']] = v
    for p in test['params']:
        if p.get('calc'):
            r = CALC[p['calc']](out)
            out[p['k']] = '' if r is None else ('%.1f' % r).rstrip('0').rstrip('.')
    return out


def dx_get(dx_id, allow_cancelled=False):
    x = one('SELECT * FROM dx_order WHERE tenant_id=? AND id=?', T, dx_id)
    if not x:
        raise Refuse('Test invoice not found', 'টেস্ট ইনভয়েস পাওয়া যায়নি', 404)
    if x['cancelled_at'] and not allow_cancelled:
        raise Refuse('This invoice is cancelled', 'এই ইনভয়েস বাতিল করা হয়েছে')
    return x


def dx_item(dx_id, bc):
    dx_get(dx_id)
    it = one('SELECT * FROM dx_item WHERE tenant_id=? AND order_id=? AND bc=?', T, dx_id, bc)
    if not it:
        raise Refuse('Sample not found', 'স্যাম্পল পাওয়া যায়নি', 404)
    return it


def dx_create(patient, age, sex, mobile, ref, codes, discount, paid, pid=None, referrer_id=None):
    cat = catalogue()
    codes = list(dict.fromkeys(codes))
    if not patient.strip() or not codes or any(c not in cat or not cat[c]['active'] for c in codes):
        raise Refuse('Patient name and at least one valid test are needed', 'রোগীর নাম ও অন্তত একটি সঠিক টেস্ট দরকার')
    gross = sum(cat[c]['price'] for c in codes)
    discount = max(0, min(int(discount or 0), gross))
    net = gross - discount
    paid = max(0, min(int(paid or 0), net))
    rr, ref = resolve_referrer(ref, referrer_id)
    n = next_seq('dx_seq')
    dx_id = 'D-%04d' % n
    pid = pid or find_patient(patient, mobile, age, sex)
    iid = add_invoice(pid, patient.strip(), 'Diagnostics: ' + ', '.join(codes), 'ডায়াগনস্টিক: ' + ', '.join(codes), net, paid, dx_id)
    run('INSERT INTO dx_order (id,tenant_id,invoice_id,patient_id,patient,age,sex,mobile,ref,referrer_id,discount,at,token) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        dx_id, T, iid, pid, patient.strip(), int(age or 0), 'f' if sex == 'f' else 'm', mobile or '', ref, rr['id'] if rr else None, discount, now(), secrets.token_urlsafe(18))
    for i, c in enumerate(codes):
        run('INSERT INTO dx_item (bc,tenant_id,order_id,code,st,spec) VALUES (?,?,?,?,?,?)', '%04d%02d' % (n, i + 1), T, dx_id, c, 'pending' if cat[c]['sample'] else 'collected', spec_json(cat[c]))
    snapshot_commission(q, run, dx_id, rr['id'] if rr else None, discount)
    if discount:
        audit(f'Discount ৳{discount} on {dx_id} ({patient})', f'ডিসকাউন্ট ৳{bn(discount)} · {dx_id} ({patient})')
    note(f"Test invoice {dx_id} created ({patient}) · {', '.join(codes)}", f"টেস্ট ইনভয়েস {dx_id} তৈরি ({patient}) · {', '.join(codes)}")
    return dx_id


# ---------- actions ----------
ACTIONS = {}


def action(name, *roles):
    def deco(fn):
        ACTIONS[name] = (fn, roles)
        return fn
    return deco


@action('next', 'admin', 'mgr', 'asst', 'doc')
def a_next(doc):
    d = doctor(doc)
    pr = one("SELECT * FROM priority WHERE tenant_id=? AND doctor_id=? AND day=? AND st='ok' ORDER BY id LIMIT 1", T, d['id'], today())
    if pr:  # approved priority goes in through its own lane; no serial number changes
        run("UPDATE priority SET st='done' WHERE id=?", pr['id'])
        run('UPDATE doctor SET pin_name=?, px=px+? WHERE id=?', pr['name'], MIN_PER_PATIENT, d['id'])
        why = seed.WHY[pr['why']]
        audit(f"{pr['name']} ({why[0]}) went in on priority — {d['name']}", f"{pr['name']} ({why[1]}) অগ্রাধিকারে ভেতরে গেছেন — {d['name']}")
        note(f"{d['name']}: emergency patient inside — everyone's estimate moved ~8 min", f"{d['name']}: জরুরি রোগী ভেতরে — বাকি সবার আনুমানিক সময় ~৮ মিনিট বাড়ল", 'q')
        return
    if d['cur'] >= d['last']:
        run("UPDATE doctor SET pin_name='' WHERE id=?", d['id'])
        raise Refuse(f"{d['name']}: queue is empty", f"{d['name']}: কিউ ফাঁকা আছে")
    cur = d['cur'] + 1
    run("UPDATE doctor SET cur=?, pin_name='' WHERE id=?", cur, d['id'])
    s3, s0 = serial_at(d['id'], cur + 3), serial_at(d['id'], cur)
    if s3 and s3['patient_id']:
        note('Only 3 ahead of you — leave now!', 'আপনার আগে আর ৩ জন — এখন রওনা দিন!', 'p', s3['patient_id'])
        sms(s3['patient_id'], 'ahead3', f"Only 3 patients ahead of you with {d['name']}. Please come now. {sms_sign()}", f"{d['name']}-এর কাছে আপনার আগে আর ৩ জন। এখনই চলে আসুন। {sms_sign()}")
    if s0 and s0['patient_id']:
        note(f"It is your turn — go to chamber {d['room']}", f"এখন আপনার পালা — চেম্বার {bn(d['room'])}-এ যান", 'p', s0['patient_id'])


@action('late', 'admin', 'mgr')
def a_late(doc, minutes):
    d, m = doctor(doc), max(0, min(int(minutes), 240))
    run('UPDATE doctor SET late=? WHERE id=?', m, d['id'])
    left = d['last'] - d['cur']
    if m:
        note(f"{d['name']} will be {m} min late — sent to {left} patients' phones", f"{d['name']} {bn(m)} মিনিট দেরিতে আসবেন — {bn(left)} জন রোগীর ফোনে পাঠানো হয়েছে", 'q')
        for w in q('SELECT DISTINCT patient_id FROM serial WHERE doctor_id=? AND day=? AND no>? AND patient_id IS NOT NULL', d['id'], today(), d['cur']):
            sms(w['patient_id'], 'late', f"{d['name']} will be about {m} minutes late today. {sms_sign()}", f"{d['name']} আজ প্রায় {bn(m)} মিনিট দেরিতে আসবেন। {sms_sign()}")
    else:
        note(f"{d['name']} has arrived", f"{d['name']} চেম্বারে এসেছেন", 'q')


@action('book', 'admin', 'mgr', 'asst')
def a_book(doc, name, mobile='', video=False):
    d, name = doctor(doc, need_active=True), str(name).strip()[:80]
    if not name:
        raise Refuse('Enter the patient name', 'রোগীর নাম দিন')
    paid = g.user['role'] != 'asst'  # the assistant only adds the serial; money is taken at the counter
    return book_serial(d, name, find_patient(name, str(mobile)[:20]), paid, bool(video))


@action('bookSelf', 'pat', 'admin', 'mgr')
def a_book_self(doc, video=False):
    d, pid = doctor(doc, need_active=True), viewer_patient()
    if not pid:
        raise Refuse('No patient profile', 'রোগীর প্রোফাইল নেই')
    if one('SELECT 1 FROM serial WHERE doctor_id=? AND day=? AND patient_id=?', d['id'], today(), pid):
        raise Refuse('You already have a serial with this doctor today', 'আজ এই ডাক্তারের কাছে আপনার সিরিয়াল আছে')
    p = one('SELECT name FROM patient WHERE id=?', pid)
    return book_serial(d, p['name'], pid, False, bool(video))


@action('videoSettings', 'admin')
def a_video_settings(on, base=''):
    base = text(base, 200).rstrip('/')
    if base and not base.lower().startswith('https://'):
        raise Refuse('The video server address must start with https://', 'ভিডিও সার্ভারের ঠিকানা https:// দিয়ে শুরু হবে')
    set_meta('video_on', '1' if on else '0')
    set_meta('video_base', base)
    audit(f"Video consultation {'on' if on else 'off'}", f"ভিডিও কনসালটেশন {'চালু' if on else 'বন্ধ'}")


@action('requestPriority', 'admin', 'mgr')
def a_request_priority(doc, name, why):
    d, name = doctor(doc), str(name).strip()[:80]
    if not name or why not in seed.WHY:
        raise Refuse('Enter the patient name', 'রোগীর নাম দিন')
    run('INSERT INTO priority (tenant_id,doctor_id,day,name,why,at) VALUES (?,?,?,?,?,?)', T, d['id'], today(), name, why, now())
    w = seed.WHY[why]
    audit(f"Request: {name} ({w[0]}) → {d['name']} · waiting for admin approval", f"অনুরোধ: {name} ({w[1]}) → {d['name']} · অ্যাডমিনের অনুমোদনের অপেক্ষায়")
    note('Priority request sent to admin', 'অগ্রাধিকার অনুরোধ অ্যাডমিনের কাছে গেছে')


def check_pin(pin):
    return check_password_hash(one('SELECT pin_hash FROM tenant WHERE id=?', T)['pin_hash'], str(pin or ''))


@action('approvePriority', 'admin')
def a_approve_priority(id, ok, pin):
    if not check_pin(pin):
        audit('Wrong PIN on priority approval', 'অগ্রাধিকার অনুমোদনে ভুল PIN')
        raise Refuse('Wrong PIN — not approved', 'ভুল PIN — অনুমোদন হয়নি', 403)
    x = one("SELECT * FROM priority WHERE tenant_id=? AND id=? AND st='wait'", T, id)
    if not x:
        raise Refuse('Request not found', 'অনুরোধ পাওয়া যায়নি', 404)
    run('UPDATE priority SET st=? WHERE id=?', 'ok' if ok else 'no', id)
    w = seed.WHY[x['why']]
    audit(f"{'Approved' if ok else 'Rejected'}: {x['name']} ({w[0]})", f"{'অনুমোদিত' if ok else 'বাতিল'}: {x['name']} ({w[1]})")
    note('Approved — goes in first on the next call' if ok else 'Request rejected', 'অনুমোদিত — “পরের রোগী” চাপলে আগে ভেতরে যাবে' if ok else 'অনুরোধ বাতিল')
    return True


def current_patient(d):
    s = serial_at(d['id'], d['cur'])
    if not s or not s['patient_id']:
        raise Refuse('No patient in the chamber', 'চেম্বারে কোনো রোগী নেই')
    return s


@action('orderTest', 'admin', 'doc')
def a_order_test(doc, code):
    d = doctor(doc)
    s = current_patient(d)
    p = one('SELECT * FROM patient WHERE id=?', s['patient_id'])
    return dx_create(s['name'], p['age'], p['sex'], p['mobile'], d['name'], [code], 0, 0, pid=p['id'])


# ---------- patient record ----------
def day_plus(n):
    return time.strftime('%Y-%m-%d', time.gmtime(time.time() + UTC_OFFSET_MIN * 60 + n * 86400))


def patient_row(pid):
    p = one('SELECT * FROM patient WHERE tenant_id=? AND id=?', T, pid)
    if not p:
        raise Refuse('Patient not found', 'রোগী পাওয়া যায়নি', 404)
    return p


def patient_brief(p):
    return {'id': p['id'], 'code': p['code'], 'name': p['name'], 'age': p['age'], 'sex': p['sex'], 'mobile': p['mobile'] or '',
            'address': p['address'], 'blood': p['blood'], 'allergies': p['allergies'], 'chronic': p['chronic'], 'smsOptout': bool(p['sms_optout'])}


def vitals_row(v):
    bmi = round(v['weight'] / (v['height'] / 100) ** 2, 1) if v['weight'] and v['height'] else None
    return {'at': v['at'], 'by': v['by_name'], 'bpSys': v['bp_sys'], 'bpDia': v['bp_dia'], 'pulse': v['pulse'], 'temp': v['temp'],
            'weight': v['weight'], 'height': v['height'], 'spo2': v['spo2'], 'bmi': bmi}


@action('patientSave', 'admin', 'mgr', 'doc')
def a_patient_save(name, age=None, sex='m', mobile='', address='', blood='', allergies=None, chronic=None, id=None, smsOptout=False):
    name = text(name, 80)
    if not name:
        raise Refuse('Enter the patient name', 'রোগীর নাম দিন')
    try:
        age = None if age in (None, '') else max(0, min(int(age), 130))
    except (TypeError, ValueError):
        raise Refuse('Age is not a number', 'বয়স সংখ্যা নয়')
    sex = 'f' if sex == 'f' else 'm'
    clinical_ok = g.user['role'] in ('admin', 'doc')   # reception sees allergies but does not edit them
    if id:
        p = patient_row(id)
        al = text(allergies, 300) if clinical_ok and allergies is not None else p['allergies']
        ch = text(chronic, 300) if clinical_ok and chronic is not None else p['chronic']
        run('UPDATE patient SET name=?, age=?, sex=?, mobile=?, address=?, blood=?, allergies=?, chronic=?, sms_optout=? WHERE id=?', name, age, sex, text(mobile, 20), text(address, 200), text(blood, 5), al, ch, 1 if smsOptout else 0, p['id'])
        if al != p['allergies']:
            audit(f"Allergies changed for {p['code']}: \"{p['allergies']}\" → \"{al}\"", f"{p['code']}-এর অ্যালার্জি বদল: \"{p['allergies']}\" → \"{al}\"")
        else:
            audit(f"Patient details changed: {p['code']}", f"রোগীর তথ্য বদল: {p['code']}")
        return p['id']
    pid = find_patient(name, text(mobile, 20), age, sex)
    run('UPDATE patient SET address=?, blood=?, allergies=?, chronic=? WHERE id=?', text(address, 200), text(blood, 5),
        text(allergies, 300) if clinical_ok else '', text(chronic, 300) if clinical_ok else '', pid)
    return pid


def opt_num(v, lo, hi, name):
    if v in (None, ''):
        return None
    n = num(v)
    if n is None or not lo <= n <= hi:
        raise Refuse(f'{name}: {v} is out of range ({lo}–{hi})', f'{name}: {v} সীমার বাইরে ({lo}–{hi})')
    return n


@action('vitalsAdd', 'admin', 'mgr', 'doc')
def a_vitals_add(patient, bpSys=None, bpDia=None, pulse=None, temp=None, weight=None, height=None, spo2=None):
    p = patient_row(patient)
    vals = (opt_num(bpSys, 40, 300, 'BP systolic'), opt_num(bpDia, 20, 200, 'BP diastolic'), opt_num(pulse, 20, 250, 'Pulse'),
            opt_num(temp, 90, 110, 'Temperature °F'), opt_num(weight, 0.5, 400, 'Weight kg'), opt_num(height, 20, 250, 'Height cm'), opt_num(spo2, 30, 100, 'SpO2'))
    if all(v is None for v in vals):
        raise Refuse('Enter at least one measurement', 'অন্তত একটি মাপ দিন')
    run('INSERT INTO vitals (tenant_id,patient_id,at,by_name,bp_sys,bp_dia,pulse,temp,weight,height,spo2) VALUES (?,?,?,?,?,?,?,?,?,?,?)', T, p['id'], now(), g.user['name'], *vals)


@app.get('/api/patients')
def patients_search():
    g.user = current_user(touch=True)
    if not g.user or g.user['role'] == 'pat':
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403 if g.user else 401
    term = request.args.get('q', '').strip()[:60]
    if len(term) < 2:
        rows = q('SELECT * FROM patient WHERE tenant_id=? AND merged_into IS NULL ORDER BY id DESC LIMIT 25', T)
    else:
        like = '%' + term.replace('%', '').replace('_', '') + '%'
        rows = q('SELECT * FROM patient WHERE tenant_id=? AND merged_into IS NULL AND (name LIKE ? OR mobile LIKE ? OR code LIKE ?) ORDER BY id DESC LIMIT 25', T, like, like, like)
    keep = ('id', 'code', 'name', 'age', 'sex', 'mobile') + (('allergies',) if g.user['role'] != 'asst' else ())
    return jsonify(patients=[{k: v for k, v in patient_brief(p).items() if k in keep} for p in rows])


@app.get('/api/trend')
def result_trend():
    """Earlier verified results of one patient. ?bc=<barcode> gives the earlier results of the same test (shown beside a new result);
    ?patient=<id> gives every test the patient has had, for the trend panel on the record."""
    g.user = current_user(touch=True)
    if not g.user:
        return jsonify(error=['Please sign in', 'সাইন ইন করুন']), 401
    if g.user['role'] not in ('admin', 'lab', 'cons', 'doc'):
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403
    base = ('SELECT i.bc, i.code, i.val, o.at FROM dx_item i JOIN dx_order o ON o.tenant_id=i.tenant_id AND o.id=i.order_id '
            'WHERE i.tenant_id=? AND i.verified=1 AND o.cancelled_at IS NULL')
    if request.args.get('bc'):
        it = one('SELECT i.code, o.patient_id, o.patient FROM dx_item i JOIN dx_order o ON o.tenant_id=i.tenant_id AND o.id=i.order_id WHERE i.tenant_id=? AND i.bc=?', T, request.args['bc'])
        if not it:
            return jsonify(points=[])
        who, arg = ('o.patient_id=?', it['patient_id']) if it['patient_id'] else ('o.patient=?', it['patient'])
        rows = q(base + f' AND {who} AND i.code=? AND i.bc!=? ORDER BY o.at DESC LIMIT 6', T, arg, it['code'], request.args['bc'])
        return jsonify(points=[{'at': r['at'], 'val': json.loads(r['val'])} for r in reversed(rows)])
    try:
        pid = int(request.args.get('patient', 0))
    except ValueError:
        pid = 0
    out = {}
    for r in q(base + ' AND o.patient_id=? ORDER BY o.at', T, pid):
        out.setdefault(r['code'], []).append({'at': r['at'], 'val': json.loads(r['val'])})
    audit(f'Opened result trends of patient #{pid}', f'রোগী #{bn(pid)}-এর রেজাল্ট ট্রেন্ড খোলা হয়েছে', kind='view')
    return jsonify(tests={k: v[-8:] for k, v in out.items()})


DOC_TYPES = {'application/pdf': b'%PDF', 'image/png': b'\x89PNG', 'image/jpeg': b'\xff\xd8\xff'}
DOC_MAX = 5 * 1024 * 1024


def read_upload(filename, mime, data):
    """A file sent as base64 (PDF, PNG or JPEG, up to 5 MB) → (name, bytes); the content must match the type."""
    import base64
    import binascii
    if mime not in DOC_TYPES:
        raise Refuse('Only PDF, PNG or JPEG files can be kept', 'শুধু PDF, PNG বা JPEG ফাইল রাখা যায়')
    try:
        raw = base64.b64decode(str(data), validate=True)
    except (binascii.Error, ValueError):
        raise Refuse('The file could not be read', 'ফাইলটি পড়া যায়নি')
    if not raw or len(raw) > DOC_MAX:
        raise Refuse('The file must be between 1 byte and 5 MB', 'ফাইল ১ বাইট থেকে ৫ MB-এর মধ্যে হতে হবে')
    if not raw.startswith(DOC_TYPES[mime]):
        raise Refuse('The file content does not match its type', 'ফাইলের ভেতরের ধরন মেলেনি')
    return text(filename, 120) or 'document', raw


@action('docUpload', 'admin', 'mgr', 'doc')
def a_doc_upload(patient, filename, mime, data, label=''):
    """A scanned paper or an outside report, sent as base64 (PDF, PNG or JPEG, up to 5 MB)."""
    p = patient_row(int(patient))
    name, raw = read_upload(filename, mime, data)
    did = run('INSERT INTO document (tenant_id,patient_id,label,filename,mime,size,at,by_name,data) VALUES (?,?,?,?,?,?,?,?,?)', T, p['id'], text(label, 80) or name, name, mime, len(raw), now(), g.user['name'], raw).lastrowid
    audit(f"Document added to {p['code']}: {text(label, 80) or name}", f"{p['code']}-এর নথি যোগ: {text(label, 80) or name}")
    return did


# ---------- result files: a report that is a picture or a PDF (X-ray, USG, ECG, echo, histopathology, an outside lab's report) ----------
FILE_EXT = {'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg'}
FILES_PER_TEST = 10


def file_meta(f):
    out = {'id': f['id'], 'label': f['label'], 'name': f['filename'], 'mime': f['mime'], 'size': f['size'], 'at': f['at'], 'by': f['by_name']}
    if f['withdrawn_at']:
        out['withdrawn'] = {'at': f['withdrawn_at'], 'reason': f['withdrawn_reason']}
    return out


def live_files(order_id, bc=None):
    return q('SELECT * FROM result_file WHERE tenant_id=? AND order_id=? AND (? IS NULL OR bc=?) AND withdrawn_at IS NULL ORDER BY bc, id', T, order_id, bc, bc)


@action('resultFileAdd', 'admin', 'lab', 'cons')
def a_result_file_add(id, bc, filename, mime, data, label=''):
    """Attaches the report file to one test. A test with no parameters is a file report: the file is its result."""
    x, it = dx_get(id), dx_item(id, bc)
    if it['st'] != 'collected':
        raise Refuse('Sample is not collected yet', 'স্যাম্পল এখনো নেওয়া হয়নি')
    if it['verified']:
        raise Refuse('A verified report cannot be changed', 'ভেরিফাইড রিপোর্ট বদলানো যায় না')
    if len(live_files(id, bc)) >= FILES_PER_TEST:
        raise Refuse(f'Up to {FILES_PER_TEST} files per test', f'প্রতি টেস্টে সর্বোচ্চ {bn(FILES_PER_TEST)}টি ফাইল')
    name, raw = read_upload(filename, mime, data)
    spec = json.loads(it['spec'])
    label = text(label, 80) or spec['name']
    fid = run('INSERT INTO result_file (tenant_id,order_id,bc,label,filename,mime,size,at,by_name,data) VALUES (?,?,?,?,?,?,?,?,?,?)',
              T, id, bc, label, name, mime, len(raw), now(), g.user['name'], raw).lastrowid
    if not spec['params']:
        run('UPDATE dx_item SET entered=1, entered_by=? WHERE tenant_id=? AND bc=?', g.user['id'], T, bc)
    audit(f"Result file added: {it['code']} · {id} ({x['patient']}) · {label}", f"রেজাল্ট ফাইল যোগ: {it['code']} · {id} ({x['patient']}) · {label}")
    return fid


@action('resultFileWithdraw', 'admin', 'lab', 'cons')
def a_result_file_withdraw(id, bc, file, reason):
    """Takes a wrong file off the report before it is verified. The file is kept (never deleted), marked withdrawn with the reason."""
    x, it = dx_get(id), dx_item(id, bc)
    f = one('SELECT * FROM result_file WHERE tenant_id=? AND id=? AND order_id=? AND bc=?', T, int(file), id, bc)
    if not f or f['withdrawn_at']:
        raise Refuse('File not found', 'ফাইল পাওয়া যায়নি', 404)
    if it['verified']:
        raise Refuse('A verified report cannot be changed', 'ভেরিফাইড রিপোর্ট বদলানো যায় না')
    reason = text(reason, 200)
    if len(reason) < 3:
        raise Refuse('Type why the file is taken off', 'ফাইল সরানোর কারণ লিখুন')
    run('UPDATE result_file SET withdrawn_at=?, withdrawn_by=?, withdrawn_reason=? WHERE tenant_id=? AND id=?', now(), g.user['name'], reason, T, f['id'])
    if not json.loads(it['spec'])['params'] and not live_files(id, bc):
        run('UPDATE dx_item SET entered=0 WHERE tenant_id=? AND bc=?', T, bc)
    audit(f"Result file withdrawn: {it['code']} · {id} ({x['patient']}) · {f['label']}. Reason: {reason}", f"রেজাল্ট ফাইল সরানো: {it['code']} · {id} ({x['patient']}) · {f['label']}। কারণ: {reason}")


def file_response(f, download):
    resp = app.response_class(bytes(f['data']), mimetype=f['mime'])
    safe = ''.join(ch if ch.isalnum() or ch in '-_' else '-' for ch in f"{f['order_id']}-{f['bc']}-{f['id']}")
    resp.headers['Content-Disposition'] = f"{'attachment' if download else 'inline'}; filename=\"{safe}.{FILE_EXT[f['mime']]}\""
    resp.headers['X-Content-Type-Options'] = 'nosniff'
    resp.headers['Content-Security-Policy'] = "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'"
    resp.headers['Cache-Control'] = 'no-store'
    return resp


@app.get('/api/result-file/<int:fid>')
def result_file(fid):
    """Staff open a result file; a signed-in patient opens their own once the report is ready. Every opening is logged."""
    g.user = current_user(touch=True)
    if not g.user:
        return jsonify(error=['Please sign in', 'সাইন ইন করুন']), 401
    f = one('SELECT * FROM result_file WHERE tenant_id=? AND id=?', T, fid)
    x = f and one('SELECT * FROM dx_order WHERE tenant_id=? AND id=?', T, f['order_id'])
    role = g.user['role']
    ok = x and (role in ('admin', 'mgr', 'lab', 'cons', 'doc') or
                (role == 'pat' and g.user['patient_id'] and g.user['patient_id'] == x['patient_id'] and report_state(x) == 'ready' and not f['withdrawn_at']))
    if not ok or (f['withdrawn_at'] and role != 'admin'):
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403 if f else 404
    audit(f"Result file opened: {f['label']} · {x['id']}", f"রেজাল্ট ফাইল খোলা: {f['label']} · {x['id']}", kind='view')
    return file_response(f, request.args.get('download') == '1')


@app.get('/api/documents/<int:did>')
def document_file(did):
    g.user = current_user(touch=True)
    if not g.user:
        return jsonify(error=['Please sign in', 'সাইন ইন করুন']), 401
    d = one('SELECT * FROM document WHERE tenant_id=? AND id=?', T, did)
    u, role = g.user, g.user['role']
    if not d or not (role in ('admin', 'mgr', 'doc') or (role == 'pat' and u['patient_id'] == d['patient_id'])):
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403
    audit(f"Opened document {d['id']} of patient #{d['patient_id']}", f"নথি {bn(d['id'])} খোলা হয়েছে", kind='view')
    resp = app.response_class(bytes(d['data']), mimetype=d['mime'])
    resp.headers['Content-Disposition'] = 'inline; filename="document-%d.%s"' % (d['id'], {'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg'}[d['mime']])
    resp.headers['X-Content-Type-Options'] = 'nosniff'
    resp.headers['Content-Security-Policy'] = "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'"
    return resp


@app.get('/api/patients/duplicates')
def patient_duplicates():
    """Pairs that look like one person registered twice: same mobile number and the same first name (PR-08)."""
    g.user = current_user(touch=True)
    if not g.user or g.user['role'] != 'admin':
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403 if g.user else 401
    rows = q("SELECT id, code, name, age, sex, mobile FROM patient WHERE tenant_id=? AND merged_into IS NULL AND mobile!='' ORDER BY id", T)
    by, out = {}, []
    for p in rows:
        by.setdefault(p['mobile'], []).append(p)
    for group in by.values():
        for i, a in enumerate(group):
            for b in group[i + 1:]:
                if a['name'].split()[0].lower() == b['name'].split()[0].lower():
                    out.append({'keep': {k: a[k] for k in ('id', 'code', 'name', 'age', 'sex', 'mobile')}, 'drop': {k: b[k] for k in ('id', 'code', 'name', 'age', 'sex', 'mobile')}})
    return jsonify(pairs=out[:30])


# ---------- referral commission (admin only; billing staff see referrer names) ----------
REF_KINDS = ('doctor', 'agent', 'clinic', 'other')


def ref_rules(ex, rid):
    """{('test', code) | ('dept', name): (mode, value)} for one referrer."""
    return {(r['scope'], r['k']): (r['mode'], r['value']) for r in ex('SELECT scope, k, mode, value FROM referral_rule WHERE tenant_id=? AND referrer_id=?', T, rid)}


def calc_commissions(rate, rules, items, discount):
    """items: [(code, spec)]. The invoice discount is shared over the tests by price; a test rule beats a department rule beats the referrer's own %.
    Commission is worked out per test, never more than what that test brought in."""
    gross = sum(sp['price'] for _, sp in items)
    out = []
    for code, sp in items:
        share = sp['price'] - (discount * sp['price'] / gross if gross else 0)
        mode, v = rules.get(('test', code)) or rules.get(('dept', sp['dept'])) or ('pct', rate or 0)
        amt = min(v, share) if mode == 'fixed' else share * v / 100
        out.append(max(0, int(amt + 0.5)))
    return out


def snapshot_commission(ex, run_, order_id, referrer_id, discount):
    """Writes each test's commission into dx_item.comm (the amount stays as billed when rates change later)."""
    items = ex('SELECT bc, code, spec FROM dx_item WHERE tenant_id=? AND order_id=? ORDER BY bc', T, order_id)
    if referrer_id:
        r = ex('SELECT rate FROM referrer WHERE tenant_id=? AND id=?', T, referrer_id)
        comms = calc_commissions(r[0]['rate'] if r else 0, ref_rules(ex, referrer_id), [(i['code'], json.loads(i['spec'])) for i in items], discount)
    else:
        comms = [0] * len(items)
    for i, c_ in zip(items, comms):
        run_('UPDATE dx_item SET comm=? WHERE tenant_id=? AND bc=?', c_, T, i['bc'])
    return sum(comms)


def referrers_from_names(c, demo_rate=0):
    """Once: every name typed as 'referred by' becomes a referrer, the old per-name % becomes its rate, and old invoices get their commission."""
    ex = lambda sql, *a: c.execute(sql, a).fetchall()   # noqa: E731
    run_ = lambda sql, *a: c.execute(sql, a)            # noqa: E731
    rates = {}
    for m in ex("SELECT k, v FROM meta WHERE tenant_id=? AND k LIKE 'refpct:%'", T):
        try:
            rates[m['k'][7:]] = float(m['v'])
        except ValueError:
            pass
    names = {r['ref'].strip() for r in ex("SELECT DISTINCT ref FROM dx_order WHERE tenant_id=? AND ref IS NOT NULL", T)} | set(rates)
    for n in sorted(x for x in names if x and x.lower() != 'self'):
        if not ex('SELECT 1 FROM referrer WHERE tenant_id=? AND lower(name)=lower(?)', T, n):
            run_('INSERT INTO referrer (tenant_id,name,kind,rate,at) VALUES (?,?,?,?,?)', T, n[:80], 'doctor', rates.get(n, demo_rate), now())
    for r in ex('SELECT id, name FROM referrer WHERE tenant_id=?', T):
        run_('UPDATE dx_order SET referrer_id=? WHERE tenant_id=? AND referrer_id IS NULL AND lower(trim(ref))=lower(?)', r['id'], T, r['name'])
    for x in ex('SELECT DISTINCT o.id, o.referrer_id, o.discount FROM dx_order o JOIN dx_item i ON i.tenant_id=o.tenant_id AND i.order_id=o.id WHERE o.tenant_id=? AND i.comm IS NULL', T):
        snapshot_commission(ex, run_, x['id'], x['referrer_id'], x['discount'])


def referrer_get(rid, need_active=False):
    r = one('SELECT * FROM referrer WHERE tenant_id=? AND id=?', T, rid)
    if not r:
        raise Refuse('Referrer not found', 'রেফারার পাওয়া যায়নি', 404)
    if need_active and not r['active']:
        raise Refuse(f"{r['name']} is switched off as a referrer", f"{r['name']} রেফারার হিসেবে বন্ধ আছেন")
    return r


def resolve_referrer(ref, referrer_id=None):
    """(referrer row or None, the name printed on the report). A new name typed at the counter becomes a referrer at 0% for the admin to set."""
    if referrer_id:
        r = referrer_get(int(referrer_id), need_active=True)
        return r, r['name']
    name = ' '.join(text(ref, 80).split())
    if not name or name.lower() == 'self':
        return None, 'Self'
    r = one('SELECT * FROM referrer WHERE tenant_id=? AND lower(name)=lower(?)', T, name)
    if r and not r['active']:
        raise Refuse(f"{r['name']} is switched off as a referrer", f"{r['name']} রেফারার হিসেবে বন্ধ আছেন")
    if not r:
        rid = run('INSERT INTO referrer (tenant_id,name,kind,rate,at) VALUES (?,?,?,?,?)', T, name, 'doctor', 0, now()).lastrowid
        audit(f'New referrer added at billing: {name} (0% until the admin sets it)', f'বিলিংয়ে নতুন রেফারার: {name} (অ্যাডমিন না বসানো পর্যন্ত ০%)')
        r = one('SELECT * FROM referrer WHERE id=?', rid)
    return r, r['name']


def pct(v, name=('Commission', 'কমিশন')):
    try:
        v = float(v)
    except (TypeError, ValueError):
        v = -1
    if not 0 <= v <= 100:
        raise Refuse(f'{name[0]}: a percentage from 0 to 100', f'{name[1]}: ০ থেকে ১০০ এর মধ্যে শতাংশ')
    return round(v, 2)


@action('referrerSave', 'admin')
def a_referrer_save(name, kind='doctor', mobile='', degrees='', address='', rate=0, active=True, id=None):
    name = ' '.join(text(name, 80).split())
    if not name or name.lower() == 'self':
        raise Refuse("Type the referrer's name", 'রেফারারের নাম লিখুন')
    if kind not in REF_KINDS:
        raise Refuse('Unknown kind of referrer', 'অজানা ধরনের রেফারার')
    rate = pct(rate)
    same = one('SELECT id FROM referrer WHERE tenant_id=? AND lower(name)=lower(?) AND id!=?', T, name, int(id or 0))
    if same:
        raise Refuse(f'{name} is already in the list', f'{name} আগে থেকেই তালিকায় আছেন')
    vals = (name, kind, text(mobile, 20), text(degrees, 120), text(address, 160), rate, 1 if active else 0)
    if id:
        old = referrer_get(int(id))
        run('UPDATE referrer SET name=?, kind=?, mobile=?, degrees=?, address=?, rate=?, active=? WHERE tenant_id=? AND id=?', *vals, T, old['id'])
        if old['name'] != name:   # invoices already made keep the name they were printed with
            audit(f"Referrer renamed: {old['name']} → {name}", f"রেফারারের নাম বদল: {old['name']} → {name}")
        if old['rate'] != rate:
            audit(f"Referral commission for {name}: {old['rate']:g}% → {rate:g}% (new invoices)", f"{name}-এর রেফারেল কমিশন: {bn(old['rate'])}% → {bn(rate)}% (নতুন ইনভয়েস)")
        if bool(old['active']) != bool(active):
            audit(f"Referrer {name} switched {'on' if active else 'off'}", f"রেফারার {name} {'চালু' if active else 'বন্ধ'}")
        return old['id']
    rid = run('INSERT INTO referrer (tenant_id,name,kind,mobile,degrees,address,rate,active,at) VALUES (?,?,?,?,?,?,?,?,?)', T, *vals, now()).lastrowid
    audit(f'Referrer added: {name} at {rate:g}%', f'রেফারার যোগ: {name}, {bn(rate)}%')
    return rid


@action('referralRuleSave', 'admin')
def a_referral_rule_save(referrer, scope, k, mode='pct', value=None):
    """A rate for one test or one department for this referrer. An empty value removes the rule."""
    r = referrer_get(int(referrer))
    cat = catalogue()
    if scope == 'test':
        k = str(k or '').upper()
        if k not in cat:
            raise Refuse('Test not found', 'টেস্ট পাওয়া যায়নি', 404)
        what = f"{k} ({cat[k]['name']})"
    elif scope == 'dept':
        k = text(k, 60)
        if k not in {t['dept'] for t in cat.values()}:
            raise Refuse('Department not found', 'ডিপার্টমেন্ট পাওয়া যায়নি', 404)
        what = f'department {k}'
    else:
        raise Refuse('A rule is for one test or one department', 'নিয়ম একটি টেস্ট বা একটি ডিপার্টমেন্টের জন্য')
    if value is None or str(value).strip() == '':
        if run('DELETE FROM referral_rule WHERE tenant_id=? AND referrer_id=? AND scope=? AND k=?', T, r['id'], scope, k).rowcount:
            audit(f"Referral rule removed for {r['name']}: {what}", f"{r['name']}-এর রেফারেল নিয়ম বাদ: {what}")
        return None
    if mode == 'pct':
        v, shown = pct(value), f'{float(value):g}%'
    elif mode == 'fixed':
        v, shown = money(value, ('Commission', 'কমিশন')), f'৳{int(value)} per test'
    else:
        raise Refuse('Commission is a percentage or a fixed amount', 'কমিশন শতাংশ বা নির্দিষ্ট টাকা')
    run('INSERT INTO referral_rule (tenant_id,referrer_id,scope,k,mode,value) VALUES (?,?,?,?,?,?) ON CONFLICT (referrer_id,scope,k) DO UPDATE SET mode=excluded.mode, value=excluded.value',
        T, r['id'], scope, k, mode, v)
    audit(f"Referral rule for {r['name']}: {what} = {shown} (new invoices)", f"{r['name']}-এর রেফারেল নিয়ম: {what} = {shown} (নতুন ইনভয়েস)")
    return True


@action('referralRate', 'admin')
def a_referral_rate(ref, rate):
    """Older screens: sets one referrer's own % by name (new invoices only)."""
    r, name = resolve_referrer(ref)
    if not r:
        raise Refuse('The commission is between 0 and 100 percent', 'কমিশন ০ থেকে ১০০ শতাংশের মধ্যে হবে')
    rate = pct(rate)
    run('UPDATE referrer SET rate=? WHERE tenant_id=? AND id=?', rate, T, r['id'])
    audit(f'Referral commission for {name} set to {rate:g}% (new invoices)', f'{name}-এর রেফারেল কমিশন {bn(rate)}% (নতুন ইনভয়েস)')


def ref_earned(rid, lo=None, hi=None):
    return one('SELECT coalesce(sum(i.comm),0) n FROM dx_item i JOIN dx_order o ON o.tenant_id=i.tenant_id AND o.id=i.order_id '
               'WHERE o.tenant_id=? AND o.referrer_id=? AND o.cancelled_at IS NULL AND (? IS NULL OR o.at>=?) AND (? IS NULL OR o.at<?)', T, rid, lo, lo, hi, hi)['n']


def ref_paid(rid, lo=None, hi=None):
    return one('SELECT coalesce(sum(amount),0) n FROM referral_payout WHERE tenant_id=? AND referrer_id=? AND (? IS NULL OR at>=?) AND (? IS NULL OR at<?)', T, rid, lo, lo, hi, hi)['n']


@action('referralPay', 'admin')
def a_referral_pay(referrer, amount, method='cash', noteText=''):
    """Pays out commission. Kept for ever (no edit, no delete) and counted as an expense of the day."""
    r = referrer_get(int(referrer))
    amount = money(amount)
    balance = ref_earned(r['id']) - ref_paid(r['id'])
    if amount <= 0:
        raise Refuse('Type the amount paid', 'পরিশোধের পরিমাণ লিখুন')
    if amount > balance:
        raise Refuse(f"Only ৳{max(balance, 0)} is owed to {r['name']}", f"{r['name']}-এর পাওনা মাত্র ৳{bn(max(balance, 0))}")
    method = method if method in ('cash', 'bkash', 'nagad', 'bank', 'other') else 'other'
    nt = text(noteText, 200)
    eid = run('INSERT INTO expense (tenant_id,day,at,head,amount,note,by_name) VALUES (?,?,?,?,?,?,?)', T, today(), now(), 'Referral commission', amount,
              f"{r['name']} · {method}{' · ' + nt if nt else ''}", g.user['name']).lastrowid
    pid = run('INSERT INTO referral_payout (tenant_id,referrer_id,day,at,amount,method,note,by_name,expense_id) VALUES (?,?,?,?,?,?,?,?,?)',
              T, r['id'], today(), now(), amount, method, nt, g.user['name'], eid).lastrowid
    audit(f"Referral commission paid to {r['name']}: ৳{amount} ({method})", f"{r['name']}-কে রেফারেল কমিশন পরিশোধ: ৳{bn(amount)} ({method})")
    return pid


def range_args():
    """from/to in the query string → (from, to, lo ms, hi ms), or an error response."""
    try:
        d1 = datetime.date.fromisoformat(request.args.get('from') or today())
        d2 = datetime.date.fromisoformat(request.args.get('to') or today())
    except ValueError:
        return None, (jsonify(error=['Dates must look like 2026-11-13', 'তারিখ 2026-11-13 এভাবে দিন']), 400)
    if d2 < d1 or (d2 - d1).days > 366:
        return None, (jsonify(error=['Pick a range of up to one year', 'সর্বোচ্চ এক বছরের সময় বেছে নিন']), 400)
    a, b = d1.isoformat(), d2.isoformat()
    return (a, b, day_ms(a), day_ms(b) + 86400000), None


@action('referralRecalc', 'admin')
def a_referral_recalc(referrer, frm, to, reason):
    """Works the commission out again with today's rates for one referrer's invoices in a date range (for example after setting the rate late)."""
    r = referrer_get(int(referrer))
    reason = text(reason, 200)
    if len(reason) < 3:
        raise Refuse('Type the reason for recalculating', 'আবার হিসাবের কারণ লিখুন')
    try:
        d1, d2 = datetime.date.fromisoformat(frm), datetime.date.fromisoformat(to)
    except (TypeError, ValueError):
        raise Refuse('Dates must look like 2026-11-13', 'তারিখ 2026-11-13 এভাবে দিন')
    if d2 < d1 or (d2 - d1).days > 366:
        raise Refuse('Pick a range of up to one year', 'সর্বোচ্চ এক বছরের সময় বেছে নিন')
    lo, hi = day_ms(d1.isoformat()), day_ms(d2.isoformat()) + 86400000
    before = ref_earned(r['id'], lo, hi)
    xs = q('SELECT id, discount FROM dx_order WHERE tenant_id=? AND referrer_id=? AND cancelled_at IS NULL AND at>=? AND at<?', T, r['id'], lo, hi)
    for x in xs:
        snapshot_commission(q, run, x['id'], r['id'], x['discount'])
    after = ref_earned(r['id'], lo, hi)
    audit(f"Referral commission recalculated for {r['name']}, {d1} to {d2} ({len(xs)} invoices): ৳{before} → ৳{after}. Reason: {reason}",
          f"{r['name']}-এর রেফারেল কমিশন আবার হিসাব, {d1} থেকে {d2} ({bn(len(xs))} ইনভয়েস): ৳{bn(before)} → ৳{bn(after)}। কারণ: {reason}")
    return {'invoices': len(xs), 'before': before, 'after': after}


@action('dxReferrer', 'admin')
def a_dx_referrer(id, ref='', reason='', referrerId=None):
    """Corrects who referred an invoice; its commission is worked out again for the new referrer."""
    x = dx_get(id)
    reason = text(reason, 200)
    if len(reason) < 3:
        raise Refuse('Type the reason for the change', 'পরিবর্তনের কারণ লিখুন')
    r, name = resolve_referrer(ref, referrerId)
    run('UPDATE dx_order SET ref=?, referrer_id=? WHERE tenant_id=? AND id=?', name, r['id'] if r else None, T, x['id'])
    comm = snapshot_commission(q, run, x['id'], r['id'] if r else None, x['discount'])
    audit(f"Referrer of {x['id']} changed: {x['ref'] or 'Self'} → {name} (commission ৳{comm}). Reason: {reason}",
          f"{x['id']}-এর রেফারার বদল: {x['ref'] or 'Self'} → {name} (কমিশন ৳{bn(comm)})। কারণ: {reason}")
    return comm


def admin_only():
    g.user = current_user(touch=True)
    if not g.user or g.user['role'] != 'admin':
        return (jsonify(error=['Not allowed', 'অনুমতি নেই']), 403 if g.user else 401)
    return None


@app.get('/api/referrals')
def referrals():
    """Every referrer with rules, what they earned and were paid in the range, and what is owed now."""
    bad = admin_only()
    if bad:
        return bad
    rng, err = range_args()
    if err:
        return err
    a, b, lo, hi = rng
    rules = {}
    for x in q('SELECT * FROM referral_rule WHERE tenant_id=? ORDER BY scope, k', T):
        rules.setdefault(x['referrer_id'], []).append({'scope': x['scope'], 'k': x['k'], 'mode': x['mode'], 'value': x['value']})
    stats = {x['referrer_id']: x for x in q("SELECT o.referrer_id, count(DISTINCT o.id) invoices, coalesce(sum(json_extract(i.spec, '$.price')),0) gross, coalesce(sum(i.comm),0) earned "
                                            "FROM dx_order o JOIN dx_item i ON i.tenant_id=o.tenant_id AND i.order_id=o.id WHERE o.tenant_id=? AND o.cancelled_at IS NULL AND o.at>=? AND o.at<? "
                                            "AND o.referrer_id IS NOT NULL GROUP BY o.referrer_id", T, lo, hi)}
    disc = {x['referrer_id']: x['d'] for x in q('SELECT referrer_id, sum(discount) d FROM dx_order WHERE tenant_id=? AND cancelled_at IS NULL AND at>=? AND at<? AND referrer_id IS NOT NULL GROUP BY referrer_id', T, lo, hi)}
    out = []
    for r in q('SELECT * FROM referrer WHERE tenant_id=? ORDER BY active DESC, name', T):
        st = stats.get(r['id'])
        earned_all, paid_all = ref_earned(r['id']), ref_paid(r['id'])
        out.append({'id': r['id'], 'name': r['name'], 'kind': r['kind'], 'mobile': r['mobile'], 'degrees': r['degrees'], 'address': r['address'], 'rate': r['rate'],
                    'active': bool(r['active']), 'rules': rules.get(r['id'], []), 'invoices': st['invoices'] if st else 0, 'gross': st['gross'] if st else 0,
                    'discount': disc.get(r['id'], 0), 'earned': st['earned'] if st else 0, 'paid': ref_paid(r['id'], lo, hi), 'balance': earned_all - paid_all})
    tot = {k: sum(r[k] for r in out) for k in ('invoices', 'gross', 'discount', 'earned', 'paid', 'balance')}
    return jsonify({'from': a, 'to': b, 'referrers': out, 'totals': tot})


@app.get('/api/referrals/<int:rid>')
def referral_statement(rid):
    """One referrer's statement for a range: balance brought forward, each invoice and its commission, payouts, balance carried."""
    bad = admin_only()
    if bad:
        return bad
    rng, err = range_args()
    if err:
        return err
    a, b, lo, hi = rng
    r = one('SELECT * FROM referrer WHERE tenant_id=? AND id=?', T, rid)
    if not r:
        return jsonify(error=['Referrer not found', 'রেফারার পাওয়া যায়নি']), 404
    lines = []
    for x in q('SELECT o.*, v.amount, v.received FROM dx_order o LEFT JOIN invoice v ON v.id=o.invoice_id WHERE o.tenant_id=? AND o.referrer_id=? AND o.cancelled_at IS NULL '
               'AND o.at>=? AND o.at<? ORDER BY o.at, o.id', T, rid, lo, hi):
        its = q('SELECT code, spec, comm FROM dx_item WHERE tenant_id=? AND order_id=? ORDER BY bc', T, x['id'])
        gross = sum(json.loads(i['spec'])['price'] for i in its)
        lines.append({'id': x['id'], 'at': x['at'], 'patient': x['patient'], 'tests': [{'code': i['code'], 'name': json.loads(i['spec'])['name'], 'comm': i['comm'] or 0} for i in its],
                      'gross': gross, 'discount': x['discount'], 'net': gross - x['discount'], 'commission': sum(i['comm'] or 0 for i in its),
                      'due': (x['amount'] or 0) - (x['received'] or 0)})
    pays = [{'id': p['id'], 'day': p['day'], 'at': p['at'], 'amount': p['amount'], 'method': p['method'], 'note': p['note'], 'by': p['by_name']}
            for p in q('SELECT * FROM referral_payout WHERE tenant_id=? AND referrer_id=? AND at>=? AND at<? ORDER BY at, id', T, rid, lo, hi)]
    opening = ref_earned(rid, None, lo) - ref_paid(rid, None, lo)
    earned, paid = sum(x['commission'] for x in lines), sum(p['amount'] for p in pays)
    audit(f"Referral statement opened: {r['name']} ({a} to {b})", f"রেফারেল স্টেটমেন্ট খোলা: {r['name']} ({a} থেকে {b})", kind='view')
    return jsonify({'from': a, 'to': b, 'referrer': {'id': r['id'], 'name': r['name'], 'kind': r['kind'], 'mobile': r['mobile'], 'degrees': r['degrees'], 'address': r['address'], 'rate': r['rate']},
                    'opening': opening, 'invoices': lines, 'payouts': pays, 'earned': earned, 'paid': paid, 'closing': opening + earned - paid,
                    'hospital': hospital(one('SELECT * FROM tenant WHERE id=?', T))})


@action('patientMerge', 'admin')
def a_patient_merge(keep, drop, reason=''):
    """Move everything of one patient record to the other. The merged record stays (hidden) so no history is lost."""
    keep, drop = int(keep), int(drop)
    reason = text(reason, 200)
    if keep == drop:
        raise Refuse('Pick two different patients', 'দুজন আলাদা রোগী বাছুন')
    if len(reason) < 5:
        raise Refuse('Type the reason for the merge', 'মার্জের কারণ লিখুন')
    pk, pd = patient_row(keep), patient_row(drop)
    if pk['merged_into'] or pd['merged_into']:
        raise Refuse('One of these records was already merged', 'এদের একটি আগেই মার্জ হয়েছে')
    if one("SELECT 1 FROM admission WHERE tenant_id=? AND patient_id=? AND status='in'", T, drop):
        raise Refuse('That patient is admitted now. Discharge first.', 'রোগী এখন ভর্তি আছেন। আগে ডিসচার্জ করুন।')
    for table in ('user', 'serial', 'invoice', 'record', 'vitals', 'consult', 'admission', 'sms'):
        run(f'UPDATE {table} SET patient_id=? WHERE patient_id=?', keep, drop)
    def union(a, b):
        parts = [x.strip() for x in (a + ',' + b).split(',') if x.strip()]
        return ', '.join(dict.fromkeys(parts))
    run('UPDATE patient SET allergies=?, chronic=?, mobile=COALESCE(NULLIF(mobile,\'\'), ?), address=COALESCE(NULLIF(address,\'\'), ?), blood=COALESCE(NULLIF(blood,\'\'), ?) WHERE id=?',
        union(pk['allergies'], pd['allergies']), union(pk['chronic'], pd['chronic']), pd['mobile'], pd['address'], pd['blood'], keep)
    run('UPDATE patient SET merged_into=? WHERE id=?', keep, drop)
    audit(f"Patients merged: {pd['code']} into {pk['code']}. Reason: {reason}", f"রোগী মার্জ: {pd['code']} → {pk['code']}। কারণ: {reason}")


@app.get('/api/patients/<int:pid>')
def patient_record(pid):
    """One patient's record, cut down to what the role may see (SRS section 3). Every open is logged (AU-01)."""
    g.user = current_user(touch=True)
    if not g.user or g.user['role'] == 'pat':
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403 if g.user else 401
    p = one('SELECT * FROM patient WHERE tenant_id=? AND id=?', T, pid)
    if not p:
        return jsonify(error=['Patient not found', 'রোগী পাওয়া যায়নি']), 404
    role = g.user['role']
    audit(f"Opened record {p['code']}", f"রেকর্ড খোলা হয়েছে {p['code']}", kind='view')
    out = {'patient': patient_brief(p), 'can': {'edit': role in ('admin', 'mgr', 'doc'), 'clinical': role in ('admin', 'doc'), 'vitals': role in ('admin', 'mgr', 'doc')}}
    if role == 'asst':
        out['patient'] = {k: out['patient'][k] for k in ('id', 'code', 'name', 'age', 'sex', 'mobile')}
        return jsonify(out)
    if role in ('admin', 'mgr', 'doc'):
        out['vitals'] = [vitals_row(v) for v in q('SELECT * FROM vitals WHERE patient_id=? ORDER BY at DESC LIMIT 20', pid)]
    events = []
    if role in ('admin', 'mgr', 'doc'):
        for s in q('SELECT s.*, d.name dn FROM serial s JOIN doctor d ON d.id=s.doctor_id WHERE s.patient_id=? ORDER BY s.at DESC LIMIT 30', pid):
            events.append({'at': s['at'], 'type': 'visit', 'text': [f"Visit · {s['dn']} · serial {s['no']}", f"ভিজিট · {s['dn']} · সিরিয়াল {bn(s['no'])}"]})
    if role in ('admin', 'doc', 'ph'):
        for c in q("SELECT c.*, d.name dn FROM consult c JOIN doctor d ON d.id=c.doctor_id WHERE c.patient_id=? AND c.status='final' ORDER BY c.at DESC LIMIT 30", pid):
            meds = ', '.join(m['name'] for m in json.loads(c['rx']))
            head = f"{c['dn']} · {c['diagnosis'] or '—'}" if role != 'ph' else c['dn']
            events.append({'at': c['finalized_at'] or c['at'], 'type': 'consult', 'consult': c['id'], 'text': [f"Consultation · {head} · Rx: {meds or '—'}", f"কনসালটেশন · {head} · Rx: {meds or '—'}"]})
    if role in ('admin', 'mgr', 'doc', 'lab', 'cons'):
        for x in q('SELECT * FROM dx_order WHERE tenant_id=? AND patient_id=? ORDER BY at DESC LIMIT 30', T, pid):
            codes = ', '.join(r['code'] for r in q('SELECT code FROM dx_item WHERE tenant_id=? AND order_id=?', T, x['id']))
            st = 'cancelled' if x['cancelled_at'] else 'delivered' if x['delivered_at'] else 'in progress'
            events.append({'at': x['at'], 'type': 'tests', 'dx': x['id'], 'text': [f"Tests {x['id']} · {codes} · {st}", f"টেস্ট {x['id']} · {codes} · {st}"]})
    out['timeline'] = sorted(events, key=lambda e: -e['at'])[:60]
    if role in ('admin', 'mgr', 'doc'):
        out['documents'] = [{'id': d['id'], 'label': d['label'], 'filename': d['filename'], 'mime': d['mime'], 'size': d['size'], 'at': d['at'], 'by': d['by_name']} for d in q('SELECT id,label,filename,mime,size,at,by_name FROM document WHERE tenant_id=? AND patient_id=? ORDER BY at DESC', T, pid)]
    if role == 'admin':
        out['views'] = [{'at': a['at'], 'who': a['who']} for a in q("SELECT * FROM audit WHERE tenant_id=? AND kind='view' AND en=? ORDER BY id DESC LIMIT 10", T, f"Opened record {p['code']}")]
    return jsonify(out)


# ---------- consultation and prescription ----------
DOSES = ('1+0+1', '1+1+1', '1+0+0', '0+0+1', '0+1+0', '1+1+0', '0+1+1', '1+1+1+1', '½+0+½', 'SOS')
WHEN = ('after', 'before', 'with', 'empty', '')


def clean_rx(rx):
    out, seen = [], set()
    for m in (rx or [])[:30]:
        name = text(m.get('name'), 80)
        if not name:
            continue
        if name.lower() in seen:
            raise Refuse(f'{name} is on the prescription twice', f'{name} প্রেসক্রিপশনে দুবার আছে')
        seen.add(name.lower())
        try:
            days = max(0, min(int(m.get('days') or 0), 365))
        except (TypeError, ValueError):
            days = 0
        out.append({'name': name, 'dose': text(m.get('dose'), 20), 'when': m.get('when') if m.get('when') in WHEN else '', 'days': days, 'cont': bool(m.get('cont')), 'note': text(m.get('note'), 120)})
    return out


FORM_PREFIX = re.compile(r'^(tab|cap|syr|inj|drops?|oint|susp)\.?\s+', re.I)


def allergy_hits(allergies, rx):
    """A medicine is flagged when its brand name or its generic (from the medicine catalogue) matches a listed allergy."""
    words = [w.strip().lower() for w in allergies.replace(';', ',').split(',') if len(w.strip()) >= 3]
    if not words:
        return []
    generics = {m['name'].lower(): (m['generic'] or '').lower() for m in q('SELECT name, generic FROM medicine WHERE tenant_id=?', T)}

    def hit(name):
        n = FORM_PREFIX.sub('', name.lower()).strip()
        g = generics.get(n, '') or generics.get(name.lower(), '')
        first = n.split()[0] if n else ''
        return any(w in n or (len(first) >= 4 and first in w) or (g and (w in g or g in w)) for w in words)
    return [m['name'] for m in rx if hit(m['name'])]


def my_consult(d, create):
    s = current_patient(d)
    c = one('SELECT * FROM consult WHERE serial_id=?', s['id'])
    if not c and create:
        cid = run('INSERT INTO consult (tenant_id,patient_id,doctor_id,serial_id,day,at) VALUES (?,?,?,?,?,?)', T, s['patient_id'], d['id'], s['id'], today(), now()).lastrowid
        c = one('SELECT * FROM consult WHERE id=?', cid)
    return c


VITAL_KEYS = ('bp', 'pulse', 'temp', 'weight', 'height', 'spo2', 'rbs')
CONSULT_COLS = 'complaint=?, exam=?, diagnosis=?, advice=?, rx=?, followup_day=?, invest=?, history=?, vitals=?, lang=?'


def consult_fields(complaint, exam, diagnosis, advice, rx, followupDays, invest='', history='', vitals=None, lang='bn'):
    try:
        fu = max(0, min(int(followupDays or 0), 365))
    except (TypeError, ValueError):
        fu = 0
    vit = {k: text(str(v), 12) for k, v in (vitals or {}).items() if k in VITAL_KEYS and str(v or '').strip()} if isinstance(vitals, dict) else {}
    return (text(complaint, 2000), text(exam, 2000), text(diagnosis, 500), text(advice, 2000), json.dumps(clean_rx(rx), ensure_ascii=False), day_plus(fu) if fu else None,
            text(invest, 1000), text(history, 2000), json.dumps(vit, ensure_ascii=False), 'en' if lang == 'en' else 'bn')


@action('consultSave', 'admin', 'doc')
def a_consult_save(doc, complaint='', exam='', diagnosis='', advice='', rx=None, followupDays=0, invest='', history='', vitals=None, lang='bn'):
    """Autosave of the draft for the patient now in the chamber."""
    d = doctor(doc)
    c = my_consult(d, create=True)
    if c['status'] == 'final':
        raise Refuse('This consultation is finalized — use Amend', 'এই কনসালটেশন ফাইনাল — বদলাতে Amend ব্যবহার করুন')
    run(f'UPDATE consult SET {CONSULT_COLS} WHERE id=?', *consult_fields(complaint, exam, diagnosis, advice, rx, followupDays, invest, history, vitals, lang), c['id'])
    return c['id']


@action('consultFinalize', 'doc')
def a_consult_finalize(doc, allergyOverride=''):
    """Only the prescribing doctor can approve (RX-08)."""
    d = doctor(doc)
    c = my_consult(d, create=False)
    if not c or c['status'] == 'final':
        raise Refuse('Nothing to finalize', 'ফাইনাল করার কিছু নেই')
    rx = json.loads(c['rx'])
    if not rx and not c['diagnosis'] and not c['advice']:
        raise Refuse('Write a diagnosis, advice or a medicine first', 'আগে ডায়াগনসিস, পরামর্শ বা ওষুধ লিখুন')
    p = patient_row(c['patient_id'])
    hits, why = allergy_hits(p['allergies'], rx), text(allergyOverride, 200)
    if hits and len(why) < 5:
        raise Refuse(f"ALLERGY: patient is allergic to {p['allergies']} — {', '.join(hits)}. Type a reason to continue.", f"অ্যালার্জি: রোগীর {p['allergies']}-এ অ্যালার্জি — {', '.join(hits)}। চালিয়ে যেতে কারণ লিখুন।", 409)
    if hits:
        audit(f"Allergy warning overridden for {p['code']} ({', '.join(hits)}). Reason: {why}", f"{p['code']}-এর অ্যালার্জি সতর্কতা উপেক্ষা ({', '.join(hits)})। কারণ: {why}")
    warn = interaction_hits([m['name'] for m in rx])
    if warn:
        pairs = '; '.join(f"{w['a']} + {w['b']} ({w['sev']})" for w in warn)
        audit(f"Interaction warning seen for {p['code']}: {pairs}", f"{p['code']}-এর প্রেসক্রিপশনে ওষুধের পারস্পরিক ঝুঁকির সতর্কতা দেখানো হয়েছে: {pairs}")
    run("UPDATE consult SET status='final', finalized_at=?, finalized_by=?, allergy_override=? WHERE id=?", now(), g.user['name'], why if hits else '', c['id'])
    learn_catalog(c)
    t = f"{d['name']} ({', '.join(m['name'] for m in rx) or 'advice only'})"
    run('INSERT INTO record (tenant_id,patient_id,at,t_en,t_bn) VALUES (?,?,?,?,?)', T, p['id'], now(), f'Prescription – {t}', f'প্রেসক্রিপশন – {t}')
    note(f"Digital prescription sent to {p['name']}'s phone", f"ডিজিটাল প্রেসক্রিপশন {p['name']}-এর ফোনে গেছে", 'p', p['id'])
    audit(f"Prescription approved for {p['code']} by {g.user['name']}", f"{p['code']}-এর প্রেসক্রিপশন অনুমোদন করেছেন {g.user['name']}")
    return c['id']


@action('consultAmend', 'doc')
def a_consult_amend(id, reason, complaint='', exam='', diagnosis='', advice='', rx=None, followupDays=0, allergyOverride='', invest='', history='', vitals=None, lang='bn'):
    c = one('SELECT * FROM consult WHERE tenant_id=? AND id=?', T, id)
    if not c or c['status'] != 'final':
        raise Refuse('Only a finalized consultation can be amended', 'শুধু ফাইনাল কনসালটেশন amend করা যায়')
    d = doctor(c['doctor_id'])
    reason = text(reason, 200)
    if len(reason) < 5:
        raise Refuse('Type the reason for the change', 'পরিবর্তনের কারণ লিখুন')
    fields = consult_fields(complaint, exam, diagnosis, advice, rx, followupDays, invest, history, vitals, lang)
    p = patient_row(c['patient_id'])
    hits, why = allergy_hits(p['allergies'], json.loads(fields[4])), text(allergyOverride, 200)
    if hits and len(why) < 5:
        raise Refuse(f"ALLERGY: patient is allergic to {p['allergies']} — {', '.join(hits)}. Type a reason to continue.", f"অ্যালার্জি: রোগীর {p['allergies']}-এ অ্যালার্জি — {', '.join(hits)}। চালিয়ে যেতে কারণ লিখুন।", 409)
    if hits:
        audit(f"Allergy warning overridden for {p['code']} ({', '.join(hits)}). Reason: {why}", f"{p['code']}-এর অ্যালার্জি সতর্কতা উপেক্ষা ({', '.join(hits)})। কারণ: {why}")
    snap = {k: c[k] for k in ('complaint', 'exam', 'diagnosis', 'advice', 'rx', 'followup_day', 'invest', 'history', 'vitals', 'lang')}
    run('INSERT INTO consult_version (consult_id,version,at,by_name,reason,snapshot) VALUES (?,?,?,?,?,?)', c['id'], c['version'], now(), g.user['name'], reason, json.dumps(snap, ensure_ascii=False))
    run(f'UPDATE consult SET {CONSULT_COLS}, version=version+1, allergy_override=?, dispensed_at=NULL WHERE id=?', *fields, why if hits else '', c['id'])
    audit(f"Consultation amended for {p['code']} (version {c['version'] + 1}) by {d['name']}. Reason: {reason}", f"{p['code']}-এর কনসালটেশন সংশোধন (ভার্সন {bn(c['version'] + 1)})। কারণ: {reason}")


# ---------- pick lists (symptom, test, diagnosis, advice) and prescription templates ----------
CAT_KINDS = ('symptom', 'test', 'diagnosis', 'advice')


@action('catalogSave', 'admin', 'doc')
def a_catalog_save(kind, name, nameBn='', active=True, id=None):
    """Master data: items are renamed or switched off, never deleted."""
    if kind not in CAT_KINDS:
        raise Refuse('Unknown list', 'অজানা তালিকা')
    name, name_bn = text(name, 80), text(nameBn, 80)
    if not name:
        raise Refuse('Enter the name', 'নাম দিন')
    other = one('SELECT id FROM catalog WHERE tenant_id=? AND kind=? AND lower(name)=lower(?)', T, kind, name)
    if other and other['id'] != id:
        raise Refuse(f'{name} is already in the list', f'{name} তালিকায় আগেই আছে', 409)
    if id:
        if not one('SELECT 1 FROM catalog WHERE tenant_id=? AND id=? AND kind=?', T, id, kind):
            raise Refuse('Not found', 'পাওয়া যায়নি', 404)
        run('UPDATE catalog SET name=?, name_bn=?, active=? WHERE id=?', name, name_bn, 1 if active else 0, id)
        return id
    return run('INSERT INTO catalog (tenant_id,kind,name,name_bn) VALUES (?,?,?,?)', T, kind, name, name_bn).lastrowid


def learn_catalog(c):
    """Every use of a list item counts, so the doctor's usual ones come first. New tests and diagnoses join the lists."""
    for kind, field in (('symptom', 'complaint'), ('test', 'invest'), ('diagnosis', 'diagnosis'), ('advice', 'advice')):
        for line in (c[field] or '').splitlines():
            line = line.strip(' \t-•.')
            if not line:
                continue
            hit = one("SELECT id FROM catalog WHERE tenant_id=? AND kind=? AND (lower(name)=lower(?) OR (name_bn!='' AND name_bn=?) "
                      "OR ? LIKE name || ' %' OR (name_bn!='' AND ? LIKE name_bn || ' %')) ORDER BY length(name) DESC LIMIT 1",
                      T, kind, line, line, line, line)
            if hit:
                run('UPDATE catalog SET used=used+1 WHERE id=?', hit['id'])
            elif kind in ('test', 'diagnosis') and len(line) <= 60:
                run('INSERT OR IGNORE INTO catalog (tenant_id,kind,name,used) VALUES (?,?,?,1)', T, kind, line)


@action('rxTemplateSave', 'admin', 'doc')
def a_rx_template_save(name, data=None, active=True, id=None):
    """A doctor's own template (shared ones, made by the admin, are for every doctor). Switched off, never deleted."""
    name = text(name, 60)
    if not name:
        raise Refuse('Give the template a name', 'টেমপ্লেটের নাম দিন')
    owner = g.user['doctor_id'] if g.user['role'] == 'doc' else None
    js = None
    if data is not None:
        d = data if isinstance(data, dict) else {}
        js = json.dumps({'rx': clean_rx(d.get('rx')), **{k: text(d.get(k), 1000) for k in ('complaint', 'exam', 'diagnosis', 'invest', 'advice')}}, ensure_ascii=False)
    if id:
        t = one('SELECT * FROM rx_template WHERE tenant_id=? AND id=?', T, id)
        if not t or (owner and t['doctor_id'] != owner):
            raise Refuse('Not found', 'পাওয়া যায়নি', 404)
        run('UPDATE rx_template SET name=?, data=?, active=? WHERE id=?', name, js or t['data'], 1 if active else 0, id)
        return id
    return run('INSERT INTO rx_template (tenant_id,doctor_id,name,data) VALUES (?,?,?,?)', T, owner, name, js or '{"rx":[]}').lastrowid


@action('consultDispense', 'admin', 'ph')
def a_consult_dispense(id):
    c = one("SELECT * FROM consult WHERE tenant_id=? AND id=? AND status='final'", T, id)
    if not c or c['dispensed_at']:
        raise Refuse('Nothing to dispense', 'ডিসপেন্স করার কিছু নেই')
    run('UPDATE consult SET dispensed_at=?, dispensed_by=? WHERE id=?', now(), g.user['name'], id)


@action('followupBook', 'admin', 'mgr')
def a_followup_book(id):
    """A follow-up takes a normal serial in the normal queue (FU-04)."""
    c = one('SELECT * FROM consult WHERE tenant_id=? AND id=? AND followup_day IS NOT NULL', T, id)
    if not c:
        raise Refuse('Follow-up not found', 'ফলো-আপ পাওয়া যায়নি', 404)
    d, p = doctor(c['doctor_id'], need_active=True), patient_row(c['patient_id'])
    if one('SELECT 1 FROM serial WHERE doctor_id=? AND day=? AND patient_id=?', d['id'], today(), p['id']):
        raise Refuse('This patient already has a serial with the doctor today', 'আজ এই ডাক্তারের কাছে রোগীর সিরিয়াল আছে')
    return book_serial(d, p['name'], p['id'], True)


def consult_view(c, full=True):
    out = {'id': c['id'], 'status': c['status'], 'version': c['version'], 'day': c['day'], 'at': c['at'], 'rx': json.loads(c['rx']), 'advice': c['advice'], 'invest': c['invest'],
           'followupDay': c['followup_day'], 'finalizedAt': c['finalized_at'], 'finalizedBy': c['finalized_by'], 'dispensed': bool(c['dispensed_at']), 'lang': c['lang'] or 'bn'}
    if full:
        out.update(complaint=c['complaint'], exam=c['exam'], diagnosis=c['diagnosis'], history=c['history'], vitals=json.loads(c['vitals'] or '{}'))
    return out


@app.get('/api/consult/<int:cid>')
def consult_print(cid):
    """Data for the printable prescription."""
    g.user = current_user(touch=True)
    if not g.user:
        return jsonify(error=['Please sign in', 'সাইন ইন করুন']), 401
    c = one('SELECT * FROM consult WHERE tenant_id=? AND id=?', T, cid)
    u, role = g.user, g.user['role']
    ok = c and (role == 'admin' or (role == 'doc' and u['doctor_id'] == c['doctor_id']) or (role == 'ph' and c['status'] == 'final') or (role == 'pat' and u['patient_id'] == c['patient_id'] and c['status'] == 'final'))
    if not ok:
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403
    p, d = patient_row(c['patient_id']), one('SELECT * FROM doctor WHERE id=?', c['doctor_id'])
    audit(f"Opened prescription of {p['code']}", f"{p['code']}-এর প্রেসক্রিপশন খোলা হয়েছে", kind='view')
    out = consult_view(c, full=role in ('admin', 'doc'))
    out.update(hospital=hospital(one('SELECT * FROM tenant WHERE id=?', T)), doctor={'name': d['name'], 'spec': [d['spec_en'], d['spec_bn']], 'room': d['room'], 'degrees': d['degrees'], 'desig': d['desig'], 'reg': d['reg'], 'chamber': d['chamber'], 'phone': d['phone']},
               patient={k: patient_brief(p)[k] for k in ('code', 'name', 'age', 'sex')})
    if role in ('admin', 'doc'):
        out['versions'] = [{'version': v['version'], 'at': v['at'], 'by': v['by_name'], 'reason': v['reason']} for v in q('SELECT * FROM consult_version WHERE consult_id=? ORDER BY version DESC', cid)]
    return jsonify(out)


@action('ambulance', 'pat', 'admin', 'mgr')
def a_ambulance():
    note('🚑 Ambulance called — about 10 minutes', '🚑 অ্যাম্বুলেন্স কল গেছে — আনুমানিক ১০ মিনিট', 'p', viewer_patient())


@action('channel', *ROLES)
def a_channel(v):
    if v not in ('App', 'SMS', 'WhatsApp'):
        raise Refuse('Unknown channel')
    set_meta('channel', v)
    note(f'Notification channel changed: {v}', f'নোটিফিকেশন মাধ্যম বদলেছে: {v}', 'p', viewer_patient())


@action('sell', 'admin', 'ph')
def a_sell(ids):
    total = 0
    for mid in (ids or [])[:200]:
        m = one('SELECT * FROM medicine WHERE tenant_id=? AND id=?', T, mid)
        if m and m['active'] and m['qty'] > 0:
            run('UPDATE medicine SET qty=qty-1 WHERE id=?', m['id'])
            total += m['price']
    if not total:
        raise Refuse('Cart is empty', 'কার্ট খালি')
    run('INSERT INTO sale (tenant_id,total,user_id,day,at) VALUES (?,?,?,?,?)', T, total, g.user['id'], today(), now())
    note(f'Pharmacy sale ৳{total} done', f'ফার্মেসি বিক্রি ৳{bn(total)} সম্পন্ন')
    for m in q('SELECT * FROM medicine WHERE tenant_id=? AND active=1 AND qty<low', T):
        note(f"{m['name']} low stock ({m['qty']})", f"{m['name']} স্টক কম ({bn(m['qty'])})")


# ---------- SMS: never any clinical content (NT-03) ----------
SMS_KINDS = ('serial', 'ahead3', 'late', 'report', 'followup', 'home', 'video')


def sms_sign():
    return '- ' + one('SELECT short_en FROM tenant WHERE id=?', T)['short_en']


def sms_number(mobile):
    digits = ''.join(ch for ch in str(mobile or '') if ch.isdigit())
    return '88' + digits if len(digits) == 11 and digits.startswith('01') else digits


def sms(pid, kind, en, bn_, mobile=None):
    """Queue one message. With the gateway off it is stored as 'off', so the admin can see what would have gone."""
    if kind not in meta('sms_kinds', ','.join(SMS_KINDS)).split(','):
        return
    if pid:
        p = one('SELECT mobile, sms_optout FROM patient WHERE id=?', pid)
        if p and p['sms_optout']:
            return
        mobile = (p['mobile'] if p else '') or mobile
    digits = sms_number(mobile)
    if len(digits) < 10:
        return
    body = bn_ if meta('sms_lang', 'bn') == 'bn' else en
    run('INSERT INTO sms (tenant_id,at,patient_id,mobile,body,kind,status) VALUES (?,?,?,?,?,?,?)', T, now(), pid, digits, body, kind, 'queued' if meta('sms_enabled') == '1' else 'off')


def sms_send_one(cfg, mobile, body):
    """Returns '' on success, otherwise the reason. Generic HTTP gateway: placeholders {to} {text} {key}."""
    url = cfg['url']
    for k, v in (('{to}', mobile), ('{text}', body), ('{key}', cfg['key'])):
        url = url.replace(k, urllib.parse.quote(v, safe=''))
    if not url.lower().startswith(('http://', 'https://')):
        return 'gateway URL is not set'
    data = None
    if cfg['method'] == 'POST':
        url, _, query = url.partition('?')
        data = query.encode()
    try:
        req = urllib.request.Request(url, data=data, headers={'User-Agent': 'Nirog/1'} | ({'Content-Type': 'application/x-www-form-urlencoded'} if data is not None else {}))
        with urllib.request.urlopen(req, timeout=10) as r:
            reply = r.read(2000).decode('utf8', 'replace')
    except urllib.error.HTTPError as e:
        return f'HTTP {e.code}'
    except Exception as e:
        return type(e).__name__ + ': ' + str(e)[:120]
    if cfg['ok'] and cfg['ok'] not in reply:
        return 'gateway replied: ' + reply[:150]
    return ''


def sms_process(limit=20):
    """Send queued messages. Runs in a background thread with its own connection; up to three tries each."""
    c = connect()
    try:
        cfg = {r['k']: r['v'] for r in c.execute("SELECT k, v FROM meta WHERE tenant_id=? AND k LIKE 'sms_%'", (T,))}
        if cfg.get('sms_enabled') != '1':
            return 0
        cfg = {'url': cfg.get('sms_url', ''), 'key': cfg.get('sms_key', ''), 'method': cfg.get('sms_method', 'GET'), 'ok': cfg.get('sms_ok', '')}
        done = 0
        for m in c.execute("SELECT * FROM sms WHERE status='queued' ORDER BY id LIMIT ?", (limit,)).fetchall():
            err = sms_send_one(cfg, m['mobile'], m['body'])
            if not err:
                c.execute("UPDATE sms SET status='sent', sent_at=?, attempts=attempts+1, error='' WHERE id=?", (now(), m['id']))
            else:
                c.execute('UPDATE sms SET status=?, attempts=attempts+1, error=? WHERE id=?', ('failed' if m['attempts'] >= 2 else 'queued', err[:200], m['id']))
            done += 1
        if done:
            c.execute("UPDATE meta SET v=CAST(v AS INTEGER)+1 WHERE tenant_id=? AND k='version'", (T,))
        return done
    finally:
        c.close()


def sms_worker():
    while True:
        time.sleep(5)
        try:
            daily_tick()
            sms_process()
        except Exception as e:  # the next round may work
            print('sms worker:', repr(e), flush=True)


def daily_summary(day):
    """The owner's end-of-day numbers. Money and counts only: no patient names, no results (NT-03)."""
    lo = day_ms(day)

    def n(sql, *a):
        return one(sql, *a)['n'] or 0
    paid = n('SELECT coalesce(sum(amount),0) n FROM payment WHERE tenant_id=? AND day=?', T, day)
    lab = n('SELECT coalesce(sum(p.amount),0) n FROM payment p JOIN invoice i ON i.id=p.invoice_id WHERE p.tenant_id=? AND p.day=? AND i.dx_id IS NOT NULL', T, day)
    ph = n('SELECT coalesce(sum(total),0) n FROM sale WHERE tenant_id=? AND day=?', T, day)
    r = {'income': paid + ph, 'lab': lab, 'pharmacy': ph, 'expense': n('SELECT coalesce(sum(amount),0) n FROM expense WHERE tenant_id=? AND day=?', T, day),
         'due': n('SELECT coalesce(sum(amount-received),0) n FROM invoice WHERE tenant_id=? AND at>=? AND cancelled=0 AND amount>received', T, lo),
         'patients': n('SELECT count(*) n FROM serial WHERE tenant_id=? AND day=?', T, day),
         'invoices': n('SELECT count(*) n FROM dx_order WHERE tenant_id=? AND at>=? AND cancelled_at IS NULL', T, lo),
         'reports': n('SELECT count(*) n FROM dx_item WHERE tenant_id=? AND verified_at>=?', T, lo),
         'pending': n("SELECT count(*) n FROM dx_item i JOIN dx_order o ON o.tenant_id=i.tenant_id AND o.id=i.order_id WHERE i.tenant_id=? AND i.st!='rejected' AND i.verified=0 AND o.cancelled_at IS NULL AND o.at>=?", T, lo - 6 * 86400000),
         'critical': n("SELECT count(*) n FROM lab_alert WHERE tenant_id=? AND kind='critical' AND at>=?", T, lo)}
    t = one('SELECT short_en, short_bn FROM tenant WHERE id=?', T)
    tk = lambda v: f'{v:,}'  # noqa: E731
    r['en'] = (f"{t['short_en']} {day}: income Tk {tk(r['income'])} (lab {tk(r['lab'])}, pharmacy {tk(r['pharmacy'])}), expense {tk(r['expense'])}, "
               f"unpaid today {tk(r['due'])}. Patients {r['patients']}, test invoices {r['invoices']}, reports ready {r['reports']}, pending {r['pending']}"
               + (f", critical {r['critical']}" if r['critical'] else '') + '.')
    r['bn'] = (f"{t['short_bn']} {bn(day)}: আয় ৳{bn(tk(r['income']))} (ল্যাব {bn(tk(r['lab']))}, ফার্মেসি {bn(tk(r['pharmacy']))}), খরচ {bn(tk(r['expense']))}, "
               f"আজকের বাকি {bn(tk(r['due']))}। রোগী {bn(r['patients'])}, টেস্ট ইনভয়েস {bn(r['invoices'])}, রিপোর্ট রেডি {bn(r['reports'])}, বাকি {bn(r['pending'])}"
               + (f", ক্রিটিক্যাল {bn(r['critical'])}" if r['critical'] else '') + '।')
    return r


def send_daily(day):
    s = daily_summary(day)
    body = s['bn'] if meta('sms_lang', 'bn') == 'bn' else s['en']
    st = 'queued' if meta('sms_enabled') == '1' else 'off'
    for m in meta('daily_mobile').split(','):
        if len(sms_number(m)) >= 10:
            run('INSERT INTO sms (tenant_id,at,mobile,body,kind,status) VALUES (?,?,?,?,?,?)', T, now(), sms_number(m), body, 'daily', st)
    return s


def daily_tick():
    """Once a day, at the hour the owner picked, the summary goes to the owner's mobile."""
    with app.app_context():
        if meta('daily_on') != '1' or not meta('daily_mobile') or meta('daily_sent') == today():
            return False
        if time.gmtime(time.time() + UTC_OFFSET_MIN * 60).tm_hour < int(meta('daily_hour', '22') or 22):
            return False
        with write_lock:
            run('BEGIN IMMEDIATE')
            try:
                send_daily(today())
                set_meta('daily_sent', today())
                bump()
                run('COMMIT')
            except Exception:
                run('ROLLBACK')
                raise
        return True


@action('dailySettings', 'admin')
def a_daily_settings(on, mobile='', hour=22):
    nums = [m.strip() for m in str(mobile or '').split(',') if m.strip()][:3]
    if any(len(sms_number(m)) != 13 for m in nums):
        raise Refuse('Enter mobile numbers like 01711000000 (up to three, with commas)', 'মোবাইল নম্বর 01711000000 এভাবে দিন (কমা দিয়ে সর্বোচ্চ তিনটি)')
    if on and not nums:
        raise Refuse("Enter the owner's mobile number", 'মালিকের মোবাইল নম্বর দিন')
    try:
        hour = int(hour)
    except (TypeError, ValueError):
        hour = -1
    if not 0 <= hour <= 23:
        raise Refuse('Pick an hour between 0 and 23', '০ থেকে ২৩-এর মধ্যে সময় দিন')
    set_meta('daily_on', '1' if on else '0')
    set_meta('daily_mobile', ','.join(nums))
    set_meta('daily_hour', hour)
    audit(f"Daily summary SMS {'on' if on else 'off'} ({hour}:00)", f"দিনশেষের সারাংশ SMS {'চালু' if on else 'বন্ধ'} ({bn(hour)}টা)")


@action('dailySend', 'admin')
def a_daily_send():
    if not meta('daily_mobile'):
        raise Refuse("Save the owner's mobile number first", 'আগে মালিকের মোবাইল নম্বর সেভ করুন')
    s = send_daily(today())
    return [s['en'], s['bn']]


@action('smsSettings', 'admin')
def a_sms_settings(enabled, url='', method='GET', key=None, okText='', lang='bn', kinds=None):
    url = text(url, 500)
    if enabled and not url.lower().startswith(('http://', 'https://')):
        raise Refuse('The gateway URL must start with http:// or https://', 'গেটওয়ে URL অবশ্যই http:// বা https:// দিয়ে শুরু হবে')
    if enabled and '{to}' not in url or enabled and '{text}' not in url:
        raise Refuse('The URL needs the placeholders {to} and {text}', 'URL-এ {to} ও {text} থাকতে হবে')
    set_meta('sms_enabled', '1' if enabled else '0')
    set_meta('sms_url', url)
    set_meta('sms_method', 'POST' if method == 'POST' else 'GET')
    set_meta('sms_ok', text(okText, 60))
    set_meta('sms_lang', 'en' if lang == 'en' else 'bn')
    set_meta('sms_kinds', ','.join(k for k in SMS_KINDS if k in (kinds if kinds is not None else SMS_KINDS)))
    if key:   # an empty key keeps the stored one
        set_meta('sms_key', text(key, 200))
    audit(f"SMS settings changed (gateway {'on' if enabled else 'off'})", f"SMS সেটিংস বদল (গেটওয়ে {'চালু' if enabled else 'বন্ধ'})")


@action('smsTest', 'admin')
def a_sms_test(mobile):
    digits = ''.join(ch for ch in str(mobile) if ch.isdigit())
    if len(digits) == 11 and digits.startswith('01'):
        digits = '88' + digits
    cfg = {'url': meta('sms_url'), 'key': meta('sms_key'), 'method': meta('sms_method', 'GET'), 'ok': meta('sms_ok')}
    err = sms_send_one(cfg, digits, f'Test message. {sms_sign()}')
    run('INSERT INTO sms (tenant_id,at,mobile,body,kind,status,attempts,error,sent_at) VALUES (?,?,?,?,?,?,1,?,?)', T, now(), digits, f'Test message. {sms_sign()}', 'test', 'failed' if err else 'sent', err[:200], None if err else now())
    if err:
        raise_after = Refuse(f'Test failed: {err}', f'টেস্ট ব্যর্থ: {err}')
        raise_after.keep = True
        raise raise_after
    return True


# ---------- inpatient: admission, running bill, discharge ----------
def post_bed_days():
    """One bed charge per admitted day, including days the server was off."""
    end = datetime.date.fromisoformat(today())
    for a in q("SELECT a.*, b.rate, b.ward FROM admission a JOIN bed b ON b.tenant_id=a.tenant_id AND b.no=a.bed_no WHERE a.tenant_id=? AND a.status='in'", T):
        if not a['rate']:
            continue
        last = one("SELECT max(day) d FROM admission_charge WHERE admission_id=? AND kind='bed'", a['id'])['d']
        d = datetime.date.fromisoformat(last) + datetime.timedelta(days=1) if last else datetime.date.fromisoformat(a['day_in'])
        while d <= end:
            adm_charge(a, 'bed', f"Bed {a['bed_no']}{' · ' + a['ward'] if a['ward'] else ''} ({d.isoformat()})", a['rate'], d.isoformat(), by='auto')
            d += datetime.timedelta(days=1)


def adm_charge(a, kind, label, amount, day=None, by=None):
    run('INSERT INTO admission_charge (admission_id,at,day,kind,label,amount,by_name) VALUES (?,?,?,?,?,?,?)', a['id'], now(), day or today(), kind, label, amount, by or g.user['name'])
    run('UPDATE invoice SET amount=amount+? WHERE id=?', amount, a['invoice_id'])


def adm_get(aid, open_only=True):
    a = one('SELECT * FROM admission WHERE tenant_id=? AND id=?', T, aid)
    if not a or (open_only and a['status'] != 'in'):
        raise Refuse('Admission not found', 'ভর্তির তথ্য পাওয়া যায়নি', 404)
    return a


def free_bed(no):
    b = one('SELECT * FROM bed WHERE tenant_id=? AND no=?', T, no)
    if not b or not b['active']:
        raise Refuse('This bed is not available', 'এই বেড পাওয়া যাবে না', 404 if not b else 400)
    if b['patient']:
        raise Refuse('This bed is occupied', 'এই বেডে রোগী আছেন')
    return b


@action('admit', 'admin', 'mgr')
def a_admit(bed, patient=None, name='', mobile='', age=None, sex='m', doc=None, deposit=0):
    b = free_bed(bed)
    if patient:
        p = patient_row(patient)
        pid, name = p['id'], p['name']
    else:
        name = text(name, 80)
        if not name:
            raise Refuse('Enter the patient name', 'রোগীর নাম দিন')
        pid = find_patient(name, text(mobile, 20), age, 'f' if sex == 'f' else 'm')
    if one("SELECT 1 FROM admission WHERE tenant_id=? AND patient_id=? AND status='in'", T, pid):
        raise Refuse('This patient is already admitted', 'এই রোগী আগে থেকেই ভর্তি আছেন')
    doc_id = doctor(doc)['id'] if doc else None
    iid = add_invoice(pid, name, f"Admission – bed {b['no']}", f"ভর্তি – বেড {bn(b['no'])}", 0)
    aid = run('INSERT INTO admission (tenant_id,patient_id,patient,bed_no,doctor_id,invoice_id,day_in,admitted_at) VALUES (?,?,?,?,?,?,?,?)', T, pid, name, b['no'], doc_id, iid, today(), now()).lastrowid
    run('UPDATE bed SET patient=? WHERE tenant_id=? AND no=?', name, T, b['no'])
    post_bed_days()
    dep = money(deposit, ('Deposit', 'জমা'))
    if dep:
        take_payment(iid, dep, 'deposit')
    note(f"{name} admitted to bed {b['no']}", f"{name} বেড {bn(b['no'])}-এ ভর্তি")
    return aid


@action('admCharge', 'admin', 'mgr', 'ph')
def a_adm_charge(id, label, amount, kind='service'):
    a, label, amount = adm_get(id), text(label, 100), money(amount)
    if not label or not amount:
        raise Refuse('Type what the charge is for and its amount', 'চার্জের বিবরণ ও পরিমাণ লিখুন')
    adm_charge(a, kind if kind in ('service', 'medicine', 'doctor', 'ot', 'other') else 'service', label, amount)


@action('admDeposit', 'admin', 'mgr')
def a_adm_deposit(id, amount):
    a, amount = adm_get(id), money(amount, ('Deposit', 'জমা'))
    if not amount:
        raise Refuse('Type the amount', 'পরিমাণ লিখুন')
    take_payment(a['invoice_id'], amount, 'deposit')
    note(f"Deposit ৳{amount} from {a['patient']} (bed {a['bed_no']})", f"{a['patient']}-এর জমা ৳{bn(amount)} (বেড {bn(a['bed_no'])})")


@action('admTransfer', 'admin', 'mgr')
def a_adm_transfer(id, bed):
    a, b = adm_get(id), free_bed(bed)
    run('UPDATE bed SET patient=NULL WHERE tenant_id=? AND no=?', T, a['bed_no'])
    run('UPDATE bed SET patient=? WHERE tenant_id=? AND no=?', a['patient'], T, b['no'])
    run('UPDATE admission SET bed_no=? WHERE id=?', b['no'], a['id'])
    audit(f"{a['patient']} moved from bed {a['bed_no']} to bed {b['no']}", f"{a['patient']} বেড {bn(a['bed_no'])} থেকে বেড {bn(b['no'])}-এ")


@action('admSummary', 'admin', 'doc')
def a_adm_summary(id, diagnosis='', treatment='', condition='', advice=''):
    a = adm_get(id)
    run('UPDATE admission SET summary=? WHERE id=?', json.dumps({'diagnosis': text(diagnosis, 500), 'treatment': text(treatment, 3000), 'condition': text(condition, 300), 'advice': text(advice, 2000), 'by': g.user['name']}, ensure_ascii=False), a['id'])


@action('wardNote', 'admin', 'mgr', 'doc')
def a_ward_note(id, body, kind='nursing'):
    a, body = adm_get(id), text(body, 1500)
    if not body:
        raise Refuse('Write the note', 'নোট লিখুন')
    kind = kind if kind in ('nursing', 'vitals', 'doctor', 'emergency') else 'nursing'
    run('INSERT INTO ward_note (tenant_id,admission_id,at,kind,body,by_name) VALUES (?,?,?,?,?,?)', T, a['id'], now(), kind, body, g.user['name'])


@action('otSave', 'admin', 'mgr', 'doc')
def a_ot_save(procedure, day, id=None, adm=None, patient='', surgeon='', time='', status='planned', note_=''):
    procedure, day = text(procedure, 120), text(day, 10)
    if not procedure or not day:
        raise Refuse('Enter the procedure and the date', 'অপারেশনের নাম ও তারিখ দিন')
    try:
        datetime.date.fromisoformat(day)
    except ValueError:
        raise Refuse('Date must look like 2026-12-31', 'তারিখ ২০২৬-১২-৩১ ধরনের হতে হবে')
    status = status if status in ('planned', 'done', 'cancelled') else 'planned'
    aid = None
    if adm:
        a = adm_get(adm)
        aid, patient = a['id'], a['patient']
    patient = text(patient, 80)
    if not patient:
        raise Refuse('Choose the patient', 'রোগী বাছাই করুন')
    if id:
        if not one('SELECT 1 FROM ot_case WHERE tenant_id=? AND id=?', T, id):
            raise Refuse('Case not found', 'কেস পাওয়া যায়নি', 404)
        run('UPDATE ot_case SET procedure=?, surgeon=?, day=?, at_time=?, status=?, note=? WHERE id=? AND tenant_id=?', procedure, text(surgeon, 80), day, text(time, 8), status, text(note_, 300), id, T)
    else:
        run('INSERT INTO ot_case (tenant_id,admission_id,patient,procedure,surgeon,day,at_time,status,note,by_name) VALUES (?,?,?,?,?,?,?,?,?,?)', T, aid, patient, procedure, text(surgeon, 80), day, text(time, 8), status, text(note_, 300), g.user['name'])
    audit(f"OT {status}: {procedure} for {patient} on {day}", f"ওটি {status}: {patient}-এর {procedure}, {day}")


# ---- Management analytics (admin) ------------------------------------------------------------------
def local_day(ms):
    return (datetime.datetime.fromtimestamp(ms / 1000, datetime.timezone.utc) + datetime.timedelta(minutes=UTC_OFFSET_MIN)).date()


def daily_stats(d1, d2):
    """Per day between two dates: income (collected net of refunds, plus pharmacy), expense, lab invoices, consultations."""
    a, b = d1.isoformat(), d2.isoformat()
    out = {}
    def slot(day):
        return out.setdefault(day, {'income': 0, 'expense': 0, 'orders': 0, 'patients': 0})
    for r in q('SELECT day, sum(amount) n FROM payment WHERE tenant_id=? AND day BETWEEN ? AND ? GROUP BY day', T, a, b):
        slot(r['day'])['income'] += r['n'] or 0
    for r in q('SELECT day, sum(total) n FROM sale WHERE tenant_id=? AND day BETWEEN ? AND ? GROUP BY day', T, a, b):
        slot(r['day'])['income'] += r['n'] or 0
    for r in q('SELECT day, sum(amount) n FROM expense WHERE tenant_id=? AND day BETWEEN ? AND ? GROUP BY day', T, a, b):
        slot(r['day'])['expense'] += r['n'] or 0
    for r in q('SELECT day, count(*) n FROM serial WHERE tenant_id=? AND day BETWEEN ? AND ? GROUP BY day', T, a, b):
        slot(r['day'])['patients'] += r['n']
    lo, hi = day_ms(a), day_ms(b) + 86400000
    for r in q('SELECT at FROM dx_order WHERE tenant_id=? AND cancelled_at IS NULL AND at>=? AND at<?', T, lo, hi):
        slot(local_day(r['at']).isoformat())['orders'] += 1
    return out


def make_buckets(d1, d2, by):
    """[(start, end, label)] covering d1..d2. Week buckets are 7-day chunks from d1; month buckets are calendar months clipped to the range."""
    out, cur = [], d1
    while cur <= d2:
        if by == 'day':
            end = cur
            label = cur.isoformat()
        elif by == 'week':
            end = min(cur + datetime.timedelta(days=6), d2)
            label = cur.isoformat()
        else:
            nxt = (cur.replace(day=1) + datetime.timedelta(days=32)).replace(day=1)
            end = min(nxt - datetime.timedelta(days=1), d2)
            label = cur.strftime('%Y-%m')
        out.append((cur, end, label))
        cur = end + datetime.timedelta(days=1)
    return out


def bucketed(stats, buckets):
    res = {k: [] for k in ('income', 'expense', 'orders', 'patients')}
    for s0, e0, _ in buckets:
        tot = dict.fromkeys(res, 0)
        d = s0
        while d <= e0:
            for k, v in stats.get(d.isoformat(), {}).items():
                tot[k] += v
            d += datetime.timedelta(days=1)
        for k in res:
            res[k].append(tot[k])
    return res


def dept_income(d1, d2):
    lo, hi = day_ms(d1.isoformat()), day_ms(d2.isoformat()) + 86400000
    out = {}
    for x in q('SELECT id FROM dx_order WHERE tenant_id=? AND cancelled_at IS NULL AND at>=? AND at<?', T, lo, hi):
        for i in q('SELECT spec FROM dx_item WHERE tenant_id=? AND order_id=?', T, x['id']):
            sp = json.loads(i['spec'])
            out[sp['dept']] = out.get(sp['dept'], 0) + sp['price']
    return out


def one_year_back(d):
    try:
        return d.replace(year=d.year - 1)
    except ValueError:
        return d.replace(year=d.year - 1, day=28)


def interaction_hits(names):
    known = {m['name'].lower(): m['generic'].lower() for m in q("SELECT name, generic FROM medicine WHERE tenant_id=? AND generic!=''", T)}
    # the prescription writes 'Tab. Napa 500mg' for the pharmacy's 'Napa 500mg'
    generics = {n.lower(): known.get(n.lower()) or known.get(interactions.FORM.sub('', n.lower()).strip()) for n in names}
    return interactions.check(names, {k: v for k, v in generics.items() if v})


@app.post('/api/rxcheck')
def rxcheck():
    """Known risky pairs among the medicines on a prescription. A warning only; it never suggests a medicine (NF-14)."""
    g.user = current_user(touch=True)
    if not g.user:
        return jsonify(error=['Please sign in', 'সাইন ইন করুন']), 401
    if g.user['role'] not in ('doc', 'admin'):
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403
    names = (request.get_json(silent=True) or {}).get('rx')
    if not isinstance(names, list):
        return jsonify(error=['Bad request', 'ভুল অনুরোধ']), 400
    return jsonify(warnings=interaction_hits([str(n)[:120] for n in names[:40]]))


@app.get('/api/analytics')
def analytics():
    g.user = current_user(touch=True)
    if not g.user or g.user['role'] != 'admin':
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403 if g.user else 401
    bad = jsonify(error=['Dates must look like 2026-11-13 and the range cannot exceed 3 years', 'তারিখ 2026-11-13 এভাবে দিন; সর্বোচ্চ ৩ বছর']), 400
    try:
        d2 = datetime.date.fromisoformat(request.args.get('to') or today())
        if request.args.get('from'):
            d1 = datetime.date.fromisoformat(request.args['from'])
        else:
            d1 = d2 - datetime.timedelta(days=min(max(int(request.args.get('days') or 30), 1), 1100) - 1)
    except ValueError:
        return bad
    if d2 < d1 or (d2 - d1).days > 1100:
        return bad
    n = (d2 - d1).days + 1
    by = request.args.get('by')
    if by not in ('day', 'week', 'month'):
        by = 'day' if n <= 45 else 'week' if n <= 200 else 'month'
    cmp_ = request.args.get('cmp', 'none')
    pc = None
    try:
        if cmp_ == 'prev':
            pc = (d1 - datetime.timedelta(days=n), d1 - datetime.timedelta(days=1))
        elif cmp_ == 'year':
            pc = (one_year_back(d1), one_year_back(d2))
        elif cmp_ == 'custom':
            pc = (datetime.date.fromisoformat(request.args.get('cfrom', '')), datetime.date.fromisoformat(request.args.get('cto', '')))
            if pc[1] < pc[0] or (pc[1] - pc[0]).days > 1100:
                return bad
    except ValueError:
        return bad
    cur_stats = daily_stats(d1, d2)
    bk = make_buckets(d1, d2, by)
    cur = bucketed(cur_stats, bk)
    out = {'from': d1.isoformat(), 'to': d2.isoformat(), 'by': by, 'labels': [b[2] for b in bk], 'cur': cur}

    def totals(stats, r1, r2):
        t = {k: sum(v[k] for v in stats.values()) for k in ('income', 'expense', 'orders', 'patients')}
        t['newPatients'] = one('SELECT count(*) n FROM patient WHERE tenant_id=? AND created_at>=? AND created_at<?', T, day_ms(r1.isoformat()), day_ms(r2.isoformat()) + 86400000)['n']
        t['perInvoice'] = round(t['income'] / t['orders']) if t['orders'] else 0
        t['net'] = t['income'] - t['expense']
        return t
    out['totals'] = totals(cur_stats, d1, d2)
    dep_cur = dept_income(d1, d2)
    dep_prev = {}
    if pc:
        prev_stats = daily_stats(*pc)
        pb = make_buckets(pc[0], pc[1], by)
        out['cmp'] = {'from': pc[0].isoformat(), 'to': pc[1].isoformat(), 'mode': cmp_, 'labels': [b[2] for b in pb], 'series': bucketed(prev_stats, pb), 'totals': totals(prev_stats, *pc)}
        dep_prev = dept_income(*pc)
    else:
        out['cmp'] = None
    out['depts'] = sorted([{'dept': k, 'cur': dep_cur.get(k, 0), 'prev': dep_prev.get(k, 0)} for k in set(dep_cur) | set(dep_prev)], key=lambda r: -(r['cur'] or r['prev']))
    # Operations over the chosen range: report turnaround, waiting work, busy times, beds.
    lo, hi = day_ms(d1.isoformat()), day_ms(d2.isoformat()) + 86400000
    tat, dept_tat, waiting, by_hour, by_wd = [], {}, [], [0] * 24, [0] * 7
    for x in q('SELECT * FROM dx_order WHERE tenant_id=? AND cancelled_at IS NULL AND at>=? AND at<?', T, lo, hi):
        dt = datetime.datetime.fromtimestamp(x['at'] / 1000, datetime.timezone.utc) + datetime.timedelta(minutes=UTC_OFFSET_MIN)
        by_hour[dt.hour] += 1
        by_wd[dt.weekday()] += 1
        for i in q("SELECT verified, verified_at, spec FROM dx_item WHERE tenant_id=? AND order_id=? AND st!='rejected'", T, x['id']):
            sp = json.loads(i['spec'])
            if i['verified'] and i['verified_at']:
                m = max((i['verified_at'] - x['at']) // 60000, 0)
                tat.append(m)
                dept_tat.setdefault(sp['dept'], []).append(m)
            else:
                waiting.append(now() - x['at'])
    avg = lambda v: round(sum(v) / len(v)) if v else 0
    within = lambda v, h: round(100 * sum(1 for m in v if m <= h * 60) / len(v)) if v else 0
    out['tat'] = {'avgMin': avg(tat), 'within24': within(tat, 24), 'within6': within(tat, 6), 'done': len(tat), 'waiting': len(waiting), 'oldestH': round(max(waiting) / 3600000) if waiting else 0,
                  'depts': sorted([{'dept': k, 'avgMin': avg(v), 'count': len(v)} for k, v in dept_tat.items()], key=lambda r: -r['avgMin'])}
    out['byHour'], out['byWeekday'] = by_hour, by_wd
    out['beds'] = {'total': one('SELECT count(*) n FROM bed WHERE tenant_id=? AND active=1', T)['n'], 'occupied': one("SELECT count(*) n FROM admission WHERE tenant_id=? AND status='in'", T)['n']}
    return jsonify(out)


# ---- Workflow: tasks by role, shift handover, automatic alerts ------------------------------------------
HANDOVER_DEFAULT = ['Cash counted and drawer closed', 'All verified reports delivered or noted', 'Pending samples handed to the next shift', 'Reagents and consumables checked', 'Machines cleaned and switched as per rule']


def handover_items():
    try:
        v = json.loads(meta('handover_items') or '[]')
    except ValueError:
        v = []
    return v or HANDOVER_DEFAULT


def workflow_alerts(role):
    out = []
    if role in ('admin', 'mgr', 'lab'):
        for s_ in q('SELECT name, qty, low FROM stock_item WHERE tenant_id=? AND active=1 AND qty<=low', T):
            out.append({'k': 'stock', 'en': f"Low stock: {s_['name']} ({s_['qty']} left)", 'bn': f"স্টক কম: {s_['name']} (বাকি {s_['qty']})", 'to': '/app/settings'})
    if role in ('admin', 'cons'):
        old = one("SELECT count(*) n FROM dx_item WHERE tenant_id=? AND entered=1 AND verified=0 AND st!='rejected'", T)['n']
        if old:
            out.append({'k': 'verify', 'en': f"{old} result(s) wait for verification", 'bn': f"{old}টি রেজাল্ট ভেরিফিকেশনের অপেক্ষায়", 'to': '/app/laboratory'})
    if role in ('admin', 'mgr'):
        cut = now() - 3 * 86400000
        d = one('SELECT count(*) n, sum(amount-received) s FROM invoice WHERE tenant_id=? AND cancelled=0 AND amount>received AND at<?', T, cut)
        if d['n']:
            out.append({'k': 'due', 'en': f"{d['n']} invoice(s) unpaid for over 3 days (৳{d['s']})", 'bn': f"{d['n']}টি বিল ৩ দিনের বেশি বাকি (৳{d['s']})", 'to': '/app/billing'})
        und = one("SELECT count(*) n FROM dx_order o WHERE tenant_id=? AND cancelled_at IS NULL AND delivered_at IS NULL AND at<? AND NOT EXISTS (SELECT 1 FROM dx_item i WHERE i.tenant_id=o.tenant_id AND i.order_id=o.id AND i.st!='rejected' AND i.verified=0) AND EXISTS (SELECT 1 FROM dx_item i WHERE i.tenant_id=o.tenant_id AND i.order_id=o.id AND i.verified=1)", T, now() - 2 * 86400000)['n']
        if und:
            out.append({'k': 'deliver', 'en': f"{und} ready report(s) not collected for 2+ days", 'bn': f"{und}টি রিপোর্ট ২ দিনের বেশি নেওয়া হয়নি", 'to': '/app/reports'})
    return out


@app.get('/api/workflow')
def workflow():
    g.user = current_user(touch=True)
    role = g.user['role'] if g.user else None
    if role not in ('admin', 'mgr', 'asst', 'lab', 'cons', 'ph', 'doc'):
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403 if g.user else 401
    tasks = q("SELECT * FROM task WHERE tenant_id=? AND (status='open' OR done_at>?) ORDER BY status DESC, due='' , due, id DESC LIMIT 200", T, now() - 3 * 86400000)
    mine = [t for t in tasks if role == 'admin' or t['role'] in ('all', role)]
    last = one('SELECT * FROM handover WHERE tenant_id=? ORDER BY id DESC LIMIT 1', T)
    return jsonify({'today': today(), 'alerts': workflow_alerts(role), 'items': handover_items(),
                    'tasks': [{'id': t['id'], 'title': t['title'], 'role': t['role'], 'due': t['due'], 'status': t['status'], 'by': t['made_by'], 'doneBy': t['done_by'], 'late': t['status'] == 'open' and bool(t['due']) and t['due'] < today()} for t in mine],
                    'last': {'day': last['day'], 'at': last['at'], 'by': last['by_name'], 'checks': json.loads(last['checks']), 'note': last['note']} if last else None,
                    'history': [{'day': h['day'], 'at': h['at'], 'by': h['by_name'], 'done': sum(1 for c in json.loads(h['checks']) if c['ok']), 'of': len(json.loads(h['checks'])), 'note': h['note']}
                                for h in q('SELECT * FROM handover WHERE tenant_id=? ORDER BY id DESC LIMIT 14', T)]})


@action('taskAdd', 'admin', 'mgr')
def a_task_add(title, role='all', due=''):
    title, due = text(title, 160), text(due, 10)
    if not title:
        raise Refuse('Write the task', 'কাজটি লিখুন')
    if due:
        try:
            datetime.date.fromisoformat(due)
        except ValueError:
            raise Refuse('Date must look like 2026-12-31', 'তারিখ ২০২৬-১২-৩১ ধরনের হতে হবে')
    role = role if role in ('all', 'mgr', 'asst', 'doc', 'lab', 'cons', 'ph') else 'all'
    run('INSERT INTO task (tenant_id,title,role,due,made_by,made_at) VALUES (?,?,?,?,?,?)', T, title, role, due, g.user['name'], now())


@action('taskDone', 'admin', 'mgr', 'asst', 'doc', 'lab', 'cons', 'ph')
def a_task_done(id, undo=False):
    t = one('SELECT * FROM task WHERE tenant_id=? AND id=?', T, id)
    if not t or (g.user['role'] != 'admin' and t['role'] not in ('all', g.user['role'])):
        raise Refuse('Task not found', 'কাজ পাওয়া যায়নি', 404)
    if undo:
        run("UPDATE task SET status='open', done_by='', done_at=NULL WHERE id=?", t['id'])
    else:
        run("UPDATE task SET status='done', done_by=?, done_at=? WHERE id=?", g.user['name'], now(), t['id'])


@action('handoverSave', 'admin', 'mgr', 'asst', 'lab', 'cons', 'ph')
def a_handover_save(checks, note=''):
    items = handover_items()
    ticked = set(checks or [])
    rows = [{'t': i, 'ok': i in ticked} for i in items]
    run('INSERT INTO handover (tenant_id,day,at,by_name,checks,note) VALUES (?,?,?,?,?,?)', T, today(), now(), g.user['name'], json.dumps(rows, ensure_ascii=False), text(note, 500))
    audit(f"Shift handover recorded ({sum(r['ok'] for r in rows)}/{len(rows)} done)", f"শিফট হ্যান্ডওভার ({sum(r['ok'] for r in rows)}/{len(rows)} সম্পন্ন)")


@action('handoverItems', 'admin')
def a_handover_items(items):
    v = [text(i, 120) for i in (items or []) if text(i, 120)][:20]
    if not v:
        raise Refuse('Keep at least one checklist line', 'অন্তত একটি লাইন রাখুন')
    set_meta('handover_items', json.dumps(v, ensure_ascii=False))


@action('discharge', 'admin', 'mgr')
def a_discharge(id, reason=''):
    a = adm_get(id)
    post_bed_days()
    inv = one('SELECT * FROM invoice WHERE id=?', a['invoice_id'])
    due, reason = inv['amount'] - inv['received'], text(reason, 200)
    if due > 0 and len(reason) < 3:
        raise Refuse(f'Due ৳{due} — take payment, or type why the patient leaves with a due', f'বাকি ৳{bn(due)} — পেমেন্ট নিন, অথবা বাকি রেখে ছাড়ার কারণ লিখুন')
    if due > 0:
        audit(f"{a['patient']} discharged with due ৳{due}. Reason: {reason}", f"{a['patient']} বাকি ৳{bn(due)} রেখে ডিসচার্জ। কারণ: {reason}")
    if due < 0:
        take_payment(inv['id'], due, 'refund')
        note(f"Refund ৳{-due} of unused deposit to {a['patient']}", f"{a['patient']}-কে অব্যবহৃত জমা ৳{bn(-due)} ফেরত")
    run("UPDATE admission SET status='out', day_out=?, discharged_at=?, discharged_by=? WHERE id=?", today(), now(), g.user['name'], a['id'])
    run('UPDATE bed SET patient=NULL WHERE tenant_id=? AND no=?', T, a['bed_no'])
    if a['patient_id']:
        run('INSERT INTO record (tenant_id,patient_id,at,t_en,t_bn) VALUES (?,?,?,?,?)', T, a['patient_id'], now(), f"Discharged (admitted {a['day_in']})", f"ডিসচার্জ (ভর্তি {a['day_in']})")
    note(f"{a['patient']} discharged — final bill ৳{inv['amount']}", f"{a['patient']} ডিসচার্জ — ফাইনাল বিল ৳{bn(inv['amount'])}")
    return -due if due < 0 else 0


def admission_view(a, money_ok=True):
    inv = one('SELECT * FROM invoice WHERE id=?', a['invoice_id'])
    p = one('SELECT * FROM patient WHERE id=?', a['patient_id']) if a['patient_id'] else None
    d = one('SELECT name FROM doctor WHERE id=?', a['doctor_id']) if a['doctor_id'] else None
    b = one('SELECT ward FROM bed WHERE tenant_id=? AND no=?', T, a['bed_no'])
    end = datetime.date.fromisoformat(a['day_out'] or today())
    out = {'id': a['id'], 'bed': a['bed_no'], 'ward': b['ward'] if b else '', 'patient': a['patient'], 'pid': a['patient_id'], 'code': p['code'] if p else '', 'age': p['age'] if p else None,
           'sex': p['sex'] if p else '', 'allergies': p['allergies'] if p else '', 'doctor': d['name'] if d else '', 'dayIn': a['day_in'], 'dayOut': a['day_out'],
           'days': (end - datetime.date.fromisoformat(a['day_in'])).days + 1, 'status': a['status'], 'summary': json.loads(a['summary']),
           'notes': [{'at': n['at'], 'kind': n['kind'], 'body': n['body'], 'by': n['by_name']} for n in q('SELECT * FROM ward_note WHERE admission_id=? ORDER BY id DESC LIMIT 60', a['id'])]}
    if money_ok:
        out.update(inv=inv['id'], total=inv['amount'], paid=inv['received'],
                   charges=[{'day': c['day'], 'kind': c['kind'], 'label': c['label'], 'amount': c['amount'], 'by': c['by_name']} for c in q('SELECT * FROM admission_charge WHERE admission_id=? ORDER BY id', a['id'])],
                   payments=[{'day': x['day'], 'amount': x['amount'], 'kind': x['kind']} for x in q('SELECT * FROM payment WHERE invoice_id=? ORDER BY id', inv['id'])])
    return out


@app.get('/api/admission/<int:aid>')
def admission_print(aid):
    g.user = current_user(touch=True)
    if not g.user or g.user['role'] not in ('admin', 'mgr', 'doc'):
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403 if g.user else 401
    a = one('SELECT * FROM admission WHERE tenant_id=? AND id=?', T, aid)
    if not a:
        return jsonify(error=['Admission not found', 'ভর্তির তথ্য পাওয়া যায়নি']), 404
    out = admission_view(a, money_ok=g.user['role'] != 'doc')
    out['hospital'] = hospital(one('SELECT * FROM tenant WHERE id=?', T))
    return jsonify(out)


# ---------- expenses and the management report ----------
@action('expenseAdd', 'admin', 'mgr')
def a_expense_add(head, amount, noteText=''):
    head, amount = text(head, 60), money(amount)
    if not head or not amount:
        raise Refuse('Type the expense head and the amount', 'খরচের খাত ও পরিমাণ লিখুন')
    run('INSERT INTO expense (tenant_id,day,at,head,amount,note,by_name) VALUES (?,?,?,?,?,?,?)', T, today(), now(), head, amount, text(noteText, 200), g.user['name'])
    audit(f'Expense ৳{amount}: {head}', f'খরচ ৳{bn(amount)}: {head}')


def day_ms(day):
    d = datetime.datetime.strptime(day, '%Y-%m-%d').replace(tzinfo=datetime.timezone.utc)
    return int(d.timestamp() * 1000) - UTC_OFFSET_MIN * 60000


@app.get('/api/reports')
def reports():
    g.user = current_user(touch=True)
    if not g.user or g.user['role'] != 'admin':
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403 if g.user else 401
    try:
        d1 = datetime.date.fromisoformat(request.args.get('from') or today())
        d2 = datetime.date.fromisoformat(request.args.get('to') or today())
    except ValueError:
        return jsonify(error=['Dates must look like 2026-11-13', 'তারিখ 2026-11-13 এভাবে দিন']), 400
    if d2 < d1 or (d2 - d1).days > 366:
        return jsonify(error=['Pick a range of up to one year', 'সর্বোচ্চ এক বছরের সময় বেছে নিন']), 400
    a, b = d1.isoformat(), d2.isoformat()
    lo, hi = day_ms(a), day_ms(b) + 86400000
    days = {}
    def slot(day):
        return days.setdefault(day, {'day': day, 'received': 0, 'refunded': 0, 'pharmacy': 0, 'expense': 0})
    for r in q('SELECT day, sum(CASE WHEN amount>0 THEN amount ELSE 0 END) r, sum(CASE WHEN amount<0 THEN -amount ELSE 0 END) f FROM payment WHERE tenant_id=? AND day BETWEEN ? AND ? GROUP BY day', T, a, b):
        slot(r['day']).update(received=r['r'], refunded=r['f'])
    for r in q('SELECT day, sum(total) n FROM sale WHERE tenant_id=? AND day BETWEEN ? AND ? GROUP BY day', T, a, b):
        slot(r['day'])['pharmacy'] = r['n']
    for r in q('SELECT day, sum(amount) n FROM expense WHERE tenant_id=? AND day BETWEEN ? AND ? GROUP BY day', T, a, b):
        slot(r['day'])['expense'] = r['n']
    depts, tests, refs = {}, {}, {}
    for x in q('SELECT * FROM dx_order WHERE tenant_id=? AND cancelled_at IS NULL AND at>=? AND at<?', T, lo, hi):
        gross, comm = 0, 0
        for i in q('SELECT code, spec, comm FROM dx_item WHERE tenant_id=? AND order_id=?', T, x['id']):
            sp = json.loads(i['spec'])
            gross += sp['price']
            comm += i['comm'] or 0
            dd = depts.setdefault(sp['dept'], {'dept': sp['dept'], 'tests': 0, 'amount': 0})
            dd['tests'] += 1
            dd['amount'] += sp['price']
            tt = tests.setdefault(i['code'], {'code': i['code'], 'name': sp['name'], 'count': 0, 'amount': 0})
            tt['count'] += 1
            tt['amount'] += sp['price']
        rr = refs.setdefault(x['referrer_id'] or 0, {'ref': x['ref'] or 'Self', 'referrerId': x['referrer_id'], 'invoices': 0, 'gross': 0, 'discount': 0, 'commission': 0})
        rr['invoices'] += 1
        rr['gross'] += gross
        rr['discount'] += x['discount']
        rr['commission'] += comm          # as worked out when each invoice was made (referral rules can change later)
    rates = {r['id']: r for r in q('SELECT id, name, rate FROM referrer WHERE tenant_id=?', T)}
    for rr in refs.values():
        r = rates.get(rr['referrerId'])
        rr['rate'] = r['rate'] if r else 0
        if r:
            rr['ref'] = r['name']
    doctors = [{'doctor': r['name'], 'patients': r['n']} for r in q('SELECT d.name, count(*) n FROM serial s JOIN doctor d ON d.id=s.doctor_id WHERE s.tenant_id=? AND s.day BETWEEN ? AND ? GROUP BY d.id ORDER BY n DESC', T, a, b)]
    dues = [{'id': r['id'], 'patient': r['patient'], 'item': r['it_en'], 'due': r['amount'] - r['received'], 'at': r['at']}
            for r in q('SELECT * FROM invoice WHERE tenant_id=? AND cancelled=0 AND amount>received ORDER BY at LIMIT 300', T)]
    rows = sorted(days.values(), key=lambda r: r['day'])
    tot = {k: sum(r[k] for r in rows) for k in ('received', 'refunded', 'pharmacy', 'expense')}
    tot['net'] = tot['received'] - tot['refunded'] + tot['pharmacy'] - tot['expense']
    return jsonify({'from': a, 'to': b, 'days': rows, 'totals': tot, 'depts': sorted(depts.values(), key=lambda r: -r['amount']), 'tests': sorted(tests.values(), key=lambda r: -r['amount']),
                    'referrals': sorted(refs.values(), key=lambda r: -r['gross']), 'doctors': doctors, 'dues': dues, 'dueTotal': sum(r['due'] for r in dues),
                    'expenses': [{'day': r['day'], 'head': r['head'], 'amount': r['amount'], 'note': r['note'], 'by': r['by_name']} for r in q('SELECT * FROM expense WHERE tenant_id=? AND day BETWEEN ? AND ? ORDER BY id DESC LIMIT 300', T, a, b)]})


@action('pay', 'admin', 'mgr')
def a_pay(id, amount=None):
    x = one('SELECT * FROM invoice WHERE tenant_id=? AND id=?', T, id)
    if not x:
        raise Refuse('Bill not found', 'বিল পাওয়া যায়নি', 404)
    if x['cancelled']:
        raise Refuse('This bill is cancelled', 'এই বিল বাতিল করা হয়েছে')
    due = x['amount'] - x['received']
    amt = due if amount is None else max(0, min(int(amount), due))
    if amt <= 0:
        raise Refuse('Nothing is due on this bill', 'এই বিলে কিছু বাকি নেই')
    take_payment(x['id'], amt)
    note(f"Bill #{x['id']}: ৳{amt} received", f"বিল #{bn(x['id'])}: ৳{bn(amt)} গ্রহণ করা হয়েছে")


@action('dxCreate', 'admin', 'mgr')
def a_dx_create(patient, codes, age=0, sex='m', mobile='', ref='Self', discount=0, paid=0, referrerId=None):
    return dx_create(str(patient)[:80], age, sex, str(mobile)[:20], str(ref)[:80], list(codes or []), discount, paid, referrer_id=referrerId)


@action('dxSample', 'admin', 'lab')
def a_dx_sample(id, bc, st):
    it = dx_item(id, bc)
    if st not in ('collected', 'rejected') or it['entered']:
        raise Refuse('This sample already has a result', 'এই স্যাম্পলের রেজাল্ট দেওয়া হয়েছে')
    run('UPDATE dx_item SET st=? WHERE tenant_id=? AND bc=?', st, T, bc)
    if st == 'rejected':
        note(f'Sample {bc} rejected — recollection needed', f'স্যাম্পল {bc} বাতিল — আবার নিতে হবে')


@action('dxResult', 'admin', 'lab')
def a_dx_result(id, bc, val):
    it = dx_item(id, bc)
    if it['st'] != 'collected':
        raise Refuse('Sample is not collected yet', 'স্যাম্পল এখনো নেওয়া হয়নি')
    if it['verified']:
        raise Refuse('A verified result cannot be changed', 'ভেরিফাইড রেজাল্ট বদলানো যায় না')
    spec = json.loads(it['spec'])
    if not spec['params']:
        raise Refuse('This test is reported as a file: attach the report', 'এই টেস্টের রিপোর্ট ফাইল হিসেবে দেওয়া হয়: রিপোর্ট ফাইল যোগ করুন')
    out = clean_result(spec, val or {})
    run('UPDATE dx_item SET val=?, entered=1, entered_by=? WHERE tenant_id=? AND bc=?', json.dumps(out, ensure_ascii=False), g.user['id'], T, bc)


def fmt_num(v):
    return ('%.2f' % v).rstrip('0').rstrip('.') if v is not None else ''


def result_flags(x, it):
    """Critical values (beyond the test's critical limits) and delta-check hits (a big jump from the patient's last
    verified result of the same test), so a mixed-up or spoilt sample is caught before the report goes out."""
    spec = json.loads(it['spec'])
    now_cat = catalogue().get(it['code']) or spec          # limits as set today, also for invoices made before they existed
    crit = {p['k']: p['crit'] for p in now_cat['params'] if p.get('crit')}
    val = json.loads(it['val'])
    out = {'critical': [], 'delta': [], 'prevAt': None}
    prev = None
    if x['patient_id']:
        prev = one('SELECT i.val, o.at FROM dx_item i JOIN dx_order o ON o.tenant_id=i.tenant_id AND o.id=i.order_id WHERE i.tenant_id=? AND o.patient_id=? '
                   'AND i.code=? AND i.verified=1 AND i.bc!=? AND o.cancelled_at IS NULL AND o.at>=? ORDER BY o.at DESC LIMIT 1',
                   T, x['patient_id'], it['code'], it['bc'], x['at'] - DELTA_DAYS * 86400000)
    pv = json.loads(prev['val']) if prev else {}
    if prev:
        out['prevAt'] = prev['at']
    for p in spec['params']:
        if p.get('type') == 'text':
            continue
        v = num(val.get(p['k']))
        if v is None:
            continue
        c = crit.get(p['k'])
        if c and ((c[0] is not None and v < c[0]) or (c[1] is not None and v > c[1])):
            out['critical'].append({'k': p['k'], 'name': p['name'], 'unit': p.get('unit', ''), 'v': v, 'lo': c[0], 'hi': c[1], 'high': c[1] is not None and v > c[1]})
        old = num(pv.get(p['k']))
        if old and abs(v - old) / abs(old) * 100 >= DELTA_PCT:
            out['delta'].append({'k': p['k'], 'name': p['name'], 'unit': p.get('unit', ''), 'v': v, 'prev': old, 'pct': round((v - old) / abs(old) * 100)})
    return out


@app.get('/api/dxcheck/<dx_id>/<bc>')
def dx_check(dx_id, bc):
    """The warnings the result entry and the verify button show."""
    g.user = current_user(touch=True)
    if not g.user or g.user['role'] not in ('admin', 'lab', 'cons', 'doc'):
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403 if g.user else 401
    x = one('SELECT * FROM dx_order WHERE tenant_id=? AND id=?', T, dx_id)
    it = x and one('SELECT * FROM dx_item WHERE tenant_id=? AND order_id=? AND bc=?', T, dx_id, bc)
    if not it:
        return jsonify(error=['Sample not found', 'স্যাম্পল পাওয়া যায়নি']), 404
    return jsonify(result_flags(x, it))


@action('dxVerify', 'admin', 'cons')
def a_dx_verify(id, bc, critNote='', deltaOk=False):
    x, it = dx_get(id), dx_item(id, bc)
    if not it['entered'] or it['verified']:
        raise Refuse('Nothing to verify', 'ভেরিফাই করার কিছু নেই')
    if not json.loads(it['spec'])['params'] and not live_files(id, bc):
        raise Refuse('Attach the report file before verifying', 'ভেরিফাইয়ের আগে রিপোর্ট ফাইল যোগ করুন')
    f, critNote = result_flags(x, it), text(critNote, 300)
    if f['critical'] and not critNote:
        e = Refuse('Critical value: write whom you told (doctor or patient) before releasing', 'ক্রিটিক্যাল ভ্যালু: রিলিজের আগে কাকে জানিয়েছেন (ডাক্তার বা রোগী) লিখুন', 409)
        e.flags = f
        raise e
    if f['delta'] and not deltaOk:
        e = Refuse('Big change since the last report: check the sample, then confirm', 'আগের রিপোর্টের তুলনায় বড় পরিবর্তন: স্যাম্পল মিলিয়ে দেখে নিশ্চিত করুন', 409)
        e.flags = f
        raise e
    run('UPDATE dx_item SET verified=1, verified_by=?, verified_name=?, verified_at=? WHERE tenant_id=? AND bc=?', g.user['id'], g.user['name'], now(), T, bc)
    take_test_stock(it['code'], id)
    audit(f"Report verified: {it['code']} · {id} ({x['patient']})", f"রিপোর্ট ভেরিফাইড: {it['code']} · {id} ({x['patient']})")
    for kind in ('critical', 'delta'):
        if f[kind]:
            run('INSERT INTO lab_alert (tenant_id,at,kind,order_id,bc,code,patient,detail,note,by_name) VALUES (?,?,?,?,?,?,?,?,?,?)',
                T, now(), kind, id, bc, it['code'], x['patient'], json.dumps(f[kind], ensure_ascii=False), critNote if kind == 'critical' else '', g.user['name'])
    if f['critical']:
        what = ', '.join(f"{c['name']} {fmt_num(c['v'])} {c['unit']}".strip() for c in f['critical'])
        audit(f"CRITICAL value released: {it['code']} · {id} ({x['patient']}) · {what} · told: {critNote}", f"ক্রিটিক্যাল ভ্যালু রিলিজ: {it['code']} · {id} ({x['patient']}) · {what} · জানানো হয়েছে: {critNote}")
        note(f"Critical value: {x['patient']} ({id}) · {what}", f"ক্রিটিক্যাল ভ্যালু: {x['patient']} ({id}) · {what}")
    if f['delta']:
        audit(f"Delta check confirmed: {it['code']} · {id} ({x['patient']})", f"ডেল্টা চেক নিশ্চিত: {it['code']} · {id} ({x['patient']})")
    left = one("SELECT count(*) n FROM dx_item WHERE tenant_id=? AND order_id=? AND st!='rejected' AND verified=0", T, id)['n']
    if not left:
        note(f"Reports ready for {x['patient']} ({id})", f"{x['patient']}-এর রিপোর্ট রেডি ({id})", 'p', x['patient_id'])
        link = f" {public_url()}/r/{x['token']}" if public_url() else ''
        sms(x['patient_id'], 'report', f"Your report {id} is ready.{link or ' Please collect it with your receipt.'} {sms_sign()}", f"আপনার রিপোর্ট {id} রেডি।{link or ' রিসিট নিয়ে সংগ্রহ করুন।'} {sms_sign()}", mobile=x['mobile'])
        codes = ', '.join(r['code'] for r in q('SELECT code FROM dx_item WHERE tenant_id=? AND order_id=?', T, id))
        if x['patient_id']:
            run('INSERT INTO record (tenant_id,patient_id,at,t_en,t_bn) VALUES (?,?,?,?,?)', T, x['patient_id'], now(), f'Report – {codes}', f'রিপোর্ট – {codes}')


@action('dxDeliver', 'admin', 'mgr', 'lab')
def a_dx_deliver(id, to='', reason=''):
    x = dx_get(id)
    if x['delivered_at']:
        raise Refuse('Already delivered', 'আগেই ডেলিভারি হয়েছে')
    if one("SELECT count(*) n FROM dx_item WHERE tenant_id=? AND order_id=? AND st!='rejected' AND verified=0", T, id)['n']:
        raise Refuse('Report is not verified yet', 'রিপোর্ট এখনো ভেরিফাই হয়নি')
    inv = one('SELECT * FROM invoice WHERE id=?', x['invoice_id'])
    due, reason = inv['amount'] - inv['received'], str(reason).strip()[:200]
    if due > 0 and not reason:
        raise Refuse(f'Due ৳{due} — collect payment before delivery', f'বাকি ৳{bn(due)} — ডেলিভারির আগে পেমেন্ট নিন')
    if due > 0:
        audit(f'Delivered {id} with due ৳{due}. Reason: {reason}', f'বাকি ৳{bn(due)} রেখে {id} ডেলিভারি। কারণ: {reason}')
    to = str(to).strip()[:80] or x['patient']
    run('UPDATE dx_order SET delivered_to=?, delivered_at=? WHERE tenant_id=? AND id=?', to, now(), T, id)
    note(f'Report {id} delivered to {to}', f'রিপোর্ট {id} ডেলিভারি হয়েছে — {to}')
    return True


@action('dxPrinted', 'admin', 'mgr', 'lab', 'cons', 'doc')
def a_dx_printed(id):
    x = dx_get(id, allow_cancelled=True)
    run('UPDATE dx_order SET prints=prints+1 WHERE tenant_id=? AND id=?', T, id)
    audit(f"Report printed: {id} (copy {x['prints'] + 1})", f"রিপোর্ট প্রিন্ট: {id} (কপি {bn(x['prints'] + 1)})")


@action('userSave', 'admin')
def a_user_save(username, name, role, password='', doctorId=None, id=None):
    username, name = str(username).strip().lower()[:40], str(name).strip()[:80]
    if not username or not name or role not in STAFF:
        raise Refuse('Username, name and a staff role are needed', 'ইউজারনেম, নাম ও রোল দরকার')
    if password and len(password) < 8:
        raise Refuse('Password needs at least 8 characters', 'পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে')
    doc_id = doctor(doctorId)['id'] if role in ('asst', 'doc') and doctorId else None
    if id:
        if not one('SELECT 1 FROM user WHERE tenant_id=? AND id=?', T, id):
            raise Refuse('User not found', 'ইউজার পাওয়া যায়নি', 404)
        run('UPDATE user SET name=?, role=?, doctor_id=? WHERE id=?', name, role, doc_id, id)
        if password:
            run('UPDATE user SET pw_hash=? WHERE id=?', generate_password_hash(password), id)
            run('DELETE FROM session WHERE user_id=?', id)
        audit(f"User updated: {username} ({role}){' · password reset' if password else ''}", f"ইউজার আপডেট: {username} ({role}){' · পাসওয়ার্ড রিসেট' if password else ''}")
    else:
        if not password:
            raise Refuse('Set a password for the new user', 'নতুন ইউজারের পাসওয়ার্ড দিন')
        if one('SELECT 1 FROM user WHERE username=?', username):
            raise Refuse('Username is taken', 'এই ইউজারনেম আগে থেকেই আছে')
        run('INSERT INTO user (tenant_id,username,name,role,pw_hash,doctor_id) VALUES (?,?,?,?,?,?)', T, username, name, role, generate_password_hash(password), doc_id)
        audit(f'User created: {username} ({role})', f'ইউজার তৈরি: {username} ({role})')


@action('userActive', 'admin')
def a_user_active(id, active):
    u = one('SELECT * FROM user WHERE tenant_id=? AND id=?', T, id)
    if not u or u['id'] == g.user['id']:
        raise Refuse('You cannot switch off your own account', 'নিজের অ্যাকাউন্ট বন্ধ করা যায় না')
    run('UPDATE user SET active=? WHERE id=?', 1 if active else 0, id)
    run('DELETE FROM session WHERE user_id=?', id)
    audit(f"User {'enabled' if active else 'disabled'}: {u['username']}", f"ইউজার {'চালু' if active else 'বন্ধ'}: {u['username']}")


# ---------- diagnostics: cancel and refund ----------
@action('dxCancel', 'admin')
def a_dx_cancel(id, reason):
    x, reason = dx_get(id), str(reason).strip()[:200]
    if x['delivered_at']:
        raise Refuse('A delivered report cannot be cancelled', 'ডেলিভারি হওয়া রিপোর্ট বাতিল করা যায় না')
    if len(reason) < 3:
        raise Refuse('Type the reason for cancelling', 'বাতিলের কারণ লিখুন')
    inv = one('SELECT * FROM invoice WHERE id=?', x['invoice_id'])
    refund = inv['received'] if inv else 0
    if refund:
        take_payment(inv['id'], -refund, 'refund')
    if inv:
        run('UPDATE invoice SET cancelled=1 WHERE id=?', inv['id'])
    run('UPDATE dx_order SET cancelled_at=?, cancel_reason=? WHERE tenant_id=? AND id=?', now(), reason, T, id)
    audit(f"Cancelled {id} ({x['patient']}), refund ৳{refund}. Reason: {reason}", f"{id} বাতিল ({x['patient']}), ফেরত ৳{bn(refund)}। কারণ: {reason}")
    note(f'Test invoice {id} cancelled — refund ৳{refund}', f'টেস্ট ইনভয়েস {id} বাতিল — ফেরত ৳{bn(refund)}')
    return refund


# ---------- cash: shift closing ----------
def shift_expected(uid):
    last = one('SELECT coalesce(max(at),0) n FROM shift_close WHERE tenant_id=? AND user_id=?', T, uid)['n']
    pay = one('SELECT coalesce(sum(amount),0) n FROM payment WHERE tenant_id=? AND user_id=? AND at>?', T, uid, last)['n']
    sale = one('SELECT coalesce(sum(total),0) n FROM sale WHERE tenant_id=? AND user_id=? AND at>?', T, uid, last)['n']
    return pay + sale, last


@action('shiftClose', 'admin', 'mgr', 'ph')
def a_shift_close(counted, noteText=""):
    try:
        counted = int(counted)
    except (TypeError, ValueError):
        raise Refuse('Type the cash you counted', 'গোনা টাকার পরিমাণ লিখুন')
    expected, _ = shift_expected(g.user['id'])
    run('INSERT INTO shift_close (tenant_id,user_id,who,day,at,expected,counted,note) VALUES (?,?,?,?,?,?,?,?)', T, g.user['id'], g.user['name'], today(), now(), expected, counted, str(noteText).strip()[:200])
    diff = counted - expected
    audit(f'Shift closed: expected ৳{expected}, counted ৳{counted}, difference ৳{diff}', f'শিফট ক্লোজ: হিসাবে ৳{bn(expected)}, গোনা ৳{bn(counted)}, পার্থক্য ৳{bn(diff)}')
    return diff


# ---------- admin panel: master data. Nothing with history is ever deleted, only switched off. ----------
def text(v, n=120):
    return str(v or '').strip()[:n]


def money(v, name=('Amount', 'টাকা')):
    try:
        n = int(v)
    except (TypeError, ValueError):
        n = -1
    if n < 0 or n > 10_000_000:
        raise Refuse(f'{name[0]}: not a valid amount', f'{name[1]}: সঠিক পরিমাণ নয়')
    return n


@action('settingsSave', 'admin')
def a_settings_save(nameEn, nameBn, shortEn, shortBn, addrEn, addrBn, publicUrl='', phone='', email='', hours='', tagline='', logo=None):
    publicUrl = text(publicUrl, 200).rstrip('/')
    if publicUrl and not publicUrl.lower().startswith(('http://', 'https://')):
        raise Refuse('The public address must start with http:// or https://', 'পাবলিক ঠিকানা http:// বা https:// দিয়ে শুরু হবে')
    set_meta('public_url', publicUrl)
    if logo is not None:
        set_meta('h_logo', '1' if logo else '0')
    for k, v, n in (('h_phone', phone, 80), ('h_email', email, 80), ('h_hours', hours, 120), ('h_tag', tagline, 120)):
        set_meta(k, text(v, n))
    if not text(nameEn) or not text(shortEn):
        raise Refuse('The English name is needed (it prints on reports)', 'ইংরেজি নাম দরকার (রিপোর্টে ছাপা হয়)')
    run('UPDATE tenant SET name_en=?, name_bn=?, short_en=?, short_bn=?, addr_en=?, addr_bn=? WHERE id=?',
        text(nameEn), text(nameBn) or text(nameEn), text(shortEn, 60), text(shortBn, 60) or text(shortEn, 60), text(addrEn, 200), text(addrBn, 200) or text(addrEn, 200), T)
    audit('Hospital details changed', 'হাসপাতালের তথ্য বদলানো হয়েছে')


@action('pinChange', 'admin')
def a_pin_change(password, pin):
    pin = str(pin or '')
    if not check_password_hash(one('SELECT pw_hash FROM user WHERE id=?', g.user['id'])['pw_hash'], str(password or '')):
        raise Refuse('Your password is wrong', 'আপনার পাসওয়ার্ড ভুল', 403)
    if not pin.isdigit() or not 4 <= len(pin) <= 8:
        raise Refuse('The PIN needs 4 to 8 digits', 'PIN ৪ থেকে ৮ সংখ্যার হতে হবে')
    run('UPDATE tenant SET pin_hash=? WHERE id=?', generate_password_hash(pin), T)
    audit('Admin PIN changed', 'অ্যাডমিন PIN বদলানো হয়েছে')


@action('passwordChange', *ROLES)
def a_password_change(current, password):
    u = one('SELECT * FROM user WHERE id=?', g.user['id'])
    if not check_password_hash(u['pw_hash'], str(current or '')):
        raise Refuse('Your current password is wrong', 'বর্তমান পাসওয়ার্ড ভুল', 403)
    if len(str(password or '')) < 8:
        raise Refuse('Password needs at least 8 characters', 'পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে')
    run('UPDATE user SET pw_hash=? WHERE id=?', generate_password_hash(password), u['id'])
    run('DELETE FROM session WHERE user_id=? AND token!=?', u['id'], request.cookies.get(COOKIE, ''))
    audit('Password changed', 'পাসওয়ার্ড বদলানো হয়েছে')


@action('doctorSave', 'admin')
def a_doctor_save(name, specEn='', specBn='', room='', fee=0, active=True, id=None, degrees=None, desig=None, reg=None, chamber=None, phone=None):
    name, fee = text(name, 80), money(fee, ('Fee', 'ফি'))
    if not name:
        raise Refuse('Enter the doctor\'s name', 'ডাক্তারের নাম দিন')
    vals = (name, text(specEn, 60), text(specBn, 60) or text(specEn, 60), text(room, 12), fee, 1 if active else 0)
    if id:
        d = doctor(id)
        if not active and d['last'] > d['cur']:
            raise Refuse('Patients are still waiting for this doctor today', 'আজ এই ডাক্তারের রোগী এখনো অপেক্ষায় আছেন')
        run('UPDATE doctor SET name=?, spec_en=?, spec_bn=?, room=?, fee=?, active=? WHERE id=?', *vals, d['id'])
        for col, v, n in (('degrees', degrees, 200), ('desig', desig, 200), ('reg', reg, 40), ('chamber', chamber, 200), ('phone', phone, 40)):
            if v is not None:
                run(f'UPDATE doctor SET {col}=? WHERE id=?', text(v, n), d['id'])
        audit(f'Doctor updated: {name} (fee ৳{fee})', f'ডাক্তার আপডেট: {name} (ফি ৳{bn(fee)})')
    else:
        run('INSERT INTO doctor (tenant_id,name,spec_en,spec_bn,room,fee,active,token,degrees,desig,reg,chamber,phone) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', T, *vals, secrets.token_urlsafe(12),
            text(degrees, 200), text(desig, 200), text(reg, 40), text(chamber, 200), text(phone, 40))
        audit(f'Doctor added: {name} (fee ৳{fee})', f'ডাক্তার যোগ: {name} (ফি ৳{bn(fee)})')


@action('doctorPhoto', 'admin', 'doc')
def a_doctor_photo(id, data=''):
    """The doctor's picture for the waiting-room monitor: a square JPEG (the browser crops it), sent as base64; empty takes it off.
    A doctor may change only their own picture."""
    import base64
    import binascii
    d = doctor(id)
    if not data:
        run('UPDATE doctor SET photo=NULL, photo_at=NULL WHERE id=?', d['id'])
        audit(f"Photo removed: {d['name']}", f"ছবি সরানো হয়েছে: {d['name']}")
        return
    try:
        raw = base64.b64decode(str(data), validate=True)
    except (binascii.Error, ValueError):
        raise Refuse('The picture could not be read', 'ছবিটি পড়া যায়নি')
    if not raw.startswith(DOC_TYPES['image/jpeg']) or len(raw) > 600 * 1024:
        raise Refuse('Send a JPEG picture under 600 KB', '৬০০ KB-এর কম JPEG ছবি দিন')
    run('UPDATE doctor SET photo=?, photo_at=? WHERE id=?', raw, now(), d['id'])
    audit(f"Photo changed: {d['name']}", f"ছবি বদলানো হয়েছে: {d['name']}")


@action('doctorToken', 'admin')
def a_doctor_token(id):
    d = doctor(id)
    run('UPDATE doctor SET token=? WHERE id=?', secrets.token_urlsafe(12), d['id'])
    audit(f"New monitor link for {d['name']} — the old link stopped working", f"{d['name']}-এর মনিটরের নতুন লিংক — পুরোনো লিংক বন্ধ")


@action('testSave', 'admin')
def a_test_save(code, name, dept, price, sample='', active=True, params=None, isNew=False):
    code = ''.join(ch for ch in str(code or '').upper() if ch.isalnum() or ch in '-_')[:16]
    name, dept, price = text(name, 80), text(dept, 60), money(price, ('Price', 'দাম'))
    if not code or not name or not dept:
        raise Refuse('Code, name and department are needed', 'কোড, নাম ও ডিপার্টমেন্ট দরকার')
    rows, seen = [], set()
    for p in (params or [])[:60]:
        k = ''.join(ch for ch in str(p.get('k') or '').lower() if ch.isalnum() or ch == '_')[:16]
        pname = text(p.get('name'), 80)
        if not k or not pname or k in seen:
            raise Refuse(f'Parameter "{pname or k}": needs a name and a unique short key', f'প্যারামিটার "{pname or k}": নাম ও আলাদা key দরকার')
        seen.add(k)
        if p.get('type') == 'text':
            rows.append((k, pname, '', 'text', text(p.get('def'), 2000), None, None, None, None, '', None, None))
            continue
        lo_m, hi_m = num(p.get('loM')), num(p.get('hiM'))
        lo_f, hi_f = num(p.get('loF')), num(p.get('hiF'))
        if lo_f is None and hi_f is None:
            lo_f, hi_f = lo_m, hi_m
        if None in (lo_m, hi_m, lo_f, hi_f) or lo_m > hi_m or lo_f > hi_f:
            raise Refuse(f'{pname}: reference range needs a low and a high number', f'{pname}: রেফারেন্স রেঞ্জে সর্বনিম্ন ও সর্বোচ্চ সংখ্যা দরকার')
        calc = p.get('calc') or ''
        if calc and calc not in CALC:
            raise Refuse(f'{pname}: unknown calculation', f'{pname}: অজানা ক্যালকুলেশন')
        c_lo, c_hi = num(p.get('critLo')), num(p.get('critHi'))
        if (c_lo is not None and c_lo >= min(lo_m, lo_f)) or (c_hi is not None and c_hi <= max(hi_m, hi_f)):
            raise Refuse(f'{pname}: critical limits must lie outside the normal range', f'{pname}: ক্রিটিক্যাল সীমা স্বাভাবিক রেঞ্জের বাইরে হতে হবে')
        rows.append((k, pname, text(p.get('unit'), 20), 'num', '', lo_m, hi_m, lo_f, hi_f, calc, c_lo, c_hi))
    # no parameters: a file report (X-ray, USG, ECG, outside lab): the lab attaches the PDF or picture as the result
    exists = one('SELECT * FROM test WHERE tenant_id=? AND code=?', T, code)
    if isNew and exists:
        raise Refuse(f'Code {code} is already used', f'{code} কোড আগে থেকেই আছে')
    if not isNew and not exists:
        raise Refuse('Test not found', 'টেস্ট পাওয়া যায়নি', 404)
    if exists:
        run('UPDATE test SET name=?, dept=?, price=?, sample=?, active=? WHERE tenant_id=? AND code=?', name, dept, price, text(sample, 40), 1 if active else 0, T, code)
        run('DELETE FROM test_param WHERE tenant_id=? AND code=?', T, code)
        if exists['price'] != price:
            audit(f"Price changed: {code} ৳{exists['price']} → ৳{price}", f"দাম বদল: {code} ৳{bn(exists['price'])} → ৳{bn(price)}")
    else:
        sort = one('SELECT coalesce(max(sort),0)+1 n FROM test WHERE tenant_id=?', T)['n']
        run('INSERT INTO test (tenant_id,code,name,dept,price,sample,sort,active) VALUES (?,?,?,?,?,?,?,?)', T, code, name, dept, price, text(sample, 40), sort, 1 if active else 0)
    for i, r in enumerate(rows):
        run('INSERT INTO test_param (tenant_id,code,k,name,unit,type,def,lo_m,hi_m,lo_f,hi_f,calc,crit_lo,crit_hi,sort) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', T, code, *r, i)
    audit(f"Test {'added' if not exists else 'updated'}: {code} – {name}", f"টেস্ট {'যোগ' if not exists else 'আপডেট'}: {code} – {name}")


@action('medSave', 'admin')
def a_med_save(name, price, low=10, active=True, qty=0, id=None, generic=None):
    name, price, low = text(name, 80), money(price, ('Price', 'দাম')), money(low, ('Low-stock level', 'কম স্টকের সীমা'))
    if not name:
        raise Refuse('Enter the medicine name', 'ওষুধের নাম দিন')
    if id:
        if not one('SELECT 1 FROM medicine WHERE tenant_id=? AND id=?', T, id):
            raise Refuse('Medicine not found', 'ওষুধ পাওয়া যায়নি', 404)
        run('UPDATE medicine SET name=?, price=?, low=?, active=? WHERE id=?', name, price, low, 1 if active else 0, id)
        if generic is not None:
            run('UPDATE medicine SET generic=? WHERE id=?', text(generic, 80), id)
    else:
        run('INSERT INTO medicine (tenant_id,name,qty,price,low,active,generic) VALUES (?,?,?,?,?,?,?)', T, name, money(qty, ('Stock', 'স্টক')), price, low, 1 if active else 0, text(generic, 80))
    audit(f"Medicine {'updated' if id else 'added'}: {name} (৳{price})", f"ওষুধ {'আপডেট' if id else 'যোগ'}: {name} (৳{bn(price)})")


@action('medStock', 'admin')
def a_med_stock(id, delta, reason=''):
    m = one('SELECT * FROM medicine WHERE tenant_id=? AND id=?', T, id)
    try:
        delta = int(delta)
    except (TypeError, ValueError):
        delta = 0
    if not m or not delta or m['qty'] + delta < 0:
        raise Refuse('Stock change is not valid', 'স্টকের পরিবর্তন সঠিক নয়')
    run('UPDATE medicine SET qty=qty+? WHERE id=?', delta, id)
    audit(f"Stock {m['name']}: {m['qty']} → {m['qty'] + delta}. {text(reason, 100)}", f"স্টক {m['name']}: {bn(m['qty'])} → {bn(m['qty'] + delta)}। {text(reason, 100)}")


# ---------- reagents and consumables ----------
def stock_move(item, delta, reason, lot='', expiry=None, by=None):
    run('UPDATE stock_item SET qty=qty+? WHERE id=?', delta, item['id'])
    run('INSERT INTO stock_move (tenant_id,item_id,at,delta,reason,by_name,lot,expiry) VALUES (?,?,?,?,?,?,?,?)', T, item['id'], now(), delta, text(reason, 100), by or g.user['name'], text(lot, 40), expiry or None)


@action('stockSave', 'admin')
def a_stock_save(name, unit='pcs', low=0, active=True, qty=0, id=None):
    name, low = text(name, 80), money(low, ('Reorder level', 'রিঅর্ডার সীমা'))
    if not name:
        raise Refuse('Enter the item name', 'আইটেমের নাম দিন')
    if id:
        it = one('SELECT * FROM stock_item WHERE tenant_id=? AND id=?', T, id)
        if not it:
            raise Refuse('Item not found', 'আইটেম পাওয়া যায়নি', 404)
        run('UPDATE stock_item SET name=?, unit=?, low=?, active=? WHERE id=?', name, text(unit, 12) or 'pcs', low, 1 if active else 0, id)
    else:
        iid = run('INSERT INTO stock_item (tenant_id,name,unit,low,active) VALUES (?,?,?,?,?)', T, name, text(unit, 12) or 'pcs', low, 1 if active else 0).lastrowid
        if int(qty or 0) > 0:
            stock_move(one('SELECT * FROM stock_item WHERE id=?', iid), int(qty), 'opening stock')
    audit(f"Stock item {'updated' if id else 'added'}: {name}", f"স্টক আইটেম {'আপডেট' if id else 'যোগ'}: {name}")


@action('stockMove', 'admin', 'lab')
def a_stock_move(id, delta, reason='', lot='', expiry=''):
    it = one('SELECT * FROM stock_item WHERE tenant_id=? AND id=?', T, id)
    try:
        delta = int(delta)
    except (TypeError, ValueError):
        delta = 0
    if not it or not delta or it['qty'] + delta < 0:
        raise Refuse('Stock change is not valid', 'স্টকের পরিবর্তন সঠিক নয়')
    expiry = text(expiry, 10)
    if expiry:
        try:
            datetime.date.fromisoformat(expiry)
        except ValueError:
            raise Refuse('Expiry must be a date', 'মেয়াদ একটি তারিখ হতে হবে')
    stock_move(it, delta, reason or ('stock in' if delta > 0 else 'stock out'), lot, expiry or None)
    audit(f"Stock {it['name']}: {it['qty']} → {it['qty'] + delta}. {text(reason, 100)}", f"স্টক {it['name']}: {bn(it['qty'])} → {bn(it['qty'] + delta)}। {text(reason, 100)}")


@action('stockUse', 'admin')
def a_stock_use(code, item, per):
    """How much of an item one test uses. 0 removes the rule."""
    if not one('SELECT 1 FROM test WHERE tenant_id=? AND code=?', T, code) or not one('SELECT 1 FROM stock_item WHERE tenant_id=? AND id=?', T, item):
        raise Refuse('Pick a test and an item', 'টেস্ট ও আইটেম বাছুন', 404)
    per = money(per, ('Quantity', 'পরিমাণ'))
    if per:
        run('INSERT OR REPLACE INTO stock_use (tenant_id,code,item_id,per) VALUES (?,?,?,?)', T, code, item, per)
    else:
        run('DELETE FROM stock_use WHERE tenant_id=? AND code=? AND item_id=?', T, code, item)


def take_test_stock(code, ref):
    """Called when a result is verified. Never blocks the release; stock simply stops at zero and the reorder alert shows it."""
    for u in q('SELECT u.per, s.* FROM stock_use u JOIN stock_item s ON s.id=u.item_id WHERE u.tenant_id=? AND u.code=?', T, code):
        use = min(u['per'], u['qty'])
        if use > 0:
            stock_move(u, -use, f'used for {code} · {ref}')


# ---------- analyser interface ----------
def parse_analyser(body, ctype):
    """JSON {"barcode": "...", "results": {"hb": "12.3"}} or ASTM E1394 text (O record = sample id, R records = results)."""
    if 'json' in (ctype or ''):
        b = json.loads(body or '{}')
        return [(str(b.get('barcode', '')).strip(), {str(k): str(v) for k, v in (b.get('results') or {}).items()})]
    out, bc, vals = [], '', {}
    for line in re.split(r'[\r\n]+', body or ''):
        f = line.strip('\x02\x03').split('|')
        if f[0][-1:] == 'O' and len(f) > 3:
            if bc and vals:
                out.append((bc, vals))
            bc, vals = (f[2] or f[3]).split('^')[0].strip(), {}
        elif f[0][-1:] == 'R' and len(f) > 3:
            code = [x for x in f[2].split('^') if x]
            if code and f[3].strip():
                vals[code[-1]] = f[3].strip()
    if bc and vals:
        out.append((bc, vals))
    return out


@app.post('/api/analyser/<token>')
def analyser_post(token):
    """Called by the on-site bridge. No sign-in: the long key in the address is the credential."""
    if limited('an:' + token[:12], 600, 60):
        return jsonify(error=['Too many requests', 'অনেক বেশি অনুরোধ']), 429
    a = one('SELECT * FROM analyser WHERE token=? AND active=1', token)
    if not a:
        return jsonify(error=['Unknown analyser key', 'অজানা অ্যানালাইজার কী']), 404
    try:
        rows = parse_analyser(request.get_data(as_text=True), request.content_type)
    except (ValueError, TypeError):
        return jsonify(error=['Could not read the message', 'বার্তা পড়া যায়নি']), 400
    rows = [(bc[:20], {k[:30]: v[:40] for k, v in vals.items()}) for bc, vals in rows if bc and vals][:50]
    if not rows:
        return jsonify(error=['No sample and results found', 'কোনো স্যাম্পল ও রেজাল্ট পাওয়া যায়নি']), 400
    taken = 0
    with write_lock:
        run('BEGIN IMMEDIATE')
        try:
            for bc, vals in rows:
                rid = run('INSERT INTO analyser_result (tenant_id,analyser_id,at,bc,vals) VALUES (?,?,?,?,?)', T, a['id'], now(), bc, json.dumps(vals, ensure_ascii=False)).lastrowid
                if a['auto']:
                    try:
                        analyser_take(one('SELECT * FROM analyser_result WHERE id=?', rid), None, a['name'])
                        taken += 1
                    except Refuse:
                        pass   # no open sample with this barcode yet: it waits in the queue for the technologist
            run('UPDATE analyser SET last_at=? WHERE id=?', now(), a['id'])
            audit(f"Analyser {a['name']} sent {len(rows)} result set(s)", f"অ্যানালাইজার {a['name']} থেকে {bn(len(rows))}টি রেজাল্ট এসেছে", user={'id': None, 'name': a['name'], 'role': 'analyser'})
            bump()
            run('COMMIT')
        except Exception:
            run('ROLLBACK')
            raise
    return jsonify(ok=True, received=len(rows), applied=taken)


@action('analyserSave', 'admin')
def a_analyser_save(name, id=None, active=True, auto=False):
    name = text(name, 60)
    if not name:
        raise Refuse('Enter the analyser name', 'অ্যানালাইজারের নাম দিন')
    if id:
        if not one('SELECT 1 FROM analyser WHERE tenant_id=? AND id=?', T, id):
            raise Refuse('Analyser not found', 'অ্যানালাইজার পাওয়া যায়নি', 404)
        run('UPDATE analyser SET name=?, active=?, auto=? WHERE id=?', name, 1 if active else 0, 1 if auto else 0, id)
    else:
        run('INSERT INTO analyser (tenant_id,name,token,auto) VALUES (?,?,?,?)', T, name, secrets.token_urlsafe(24), 1 if auto else 0)
    audit(f"Analyser {'updated' if id else 'added'}: {name}", f"অ্যানালাইজার {'আপডেট' if id else 'যোগ'}: {name}")


@action('analyserApply', 'admin', 'lab')
def a_analyser_apply(id):
    """The technologist reviews what the machine sent and takes it into the result entry. Verification is still the consultant's."""
    r = one("SELECT * FROM analyser_result WHERE tenant_id=? AND id=? AND st='new'", T, id)
    if not r:
        raise Refuse('Nothing to apply', 'প্রয়োগ করার কিছু নেই')
    analyser_take(r, g.user['id'], g.user['name'])


def analyser_take(r, by_id, by_name):
    """Put one machine message into the sample's result entry (by hand, or by itself when the analyser is set to automatic)."""
    it = one('SELECT * FROM dx_item WHERE tenant_id=? AND bc=?', T, r['bc'])
    if not it:
        raise Refuse('No sample with this barcode', 'এই বারকোডের কোনো স্যাম্পল নেই', 404)
    if it['st'] != 'collected' or it['verified']:
        raise Refuse('This sample is not open for a result', 'এই স্যাম্পলে এখন রেজাল্ট দেওয়া যায় না')
    spec = json.loads(it['spec'])
    keys = {p['k'].lower(): p['k'] for p in spec['params'] if p.get('type') != 'text' and not p.get('calc')}
    cur = json.loads(it['val'])
    got = {keys[k.lower()]: v for k, v in json.loads(r['vals']).items() if k.lower() in keys}
    if not got:
        raise Refuse('None of the machine codes match this test', 'মেশিনের কোনো কোড এই টেস্টের সাথে মেলেনি')
    out = clean_result(spec, {**cur, **got})
    run('UPDATE dx_item SET val=?, entered=1, entered_by=? WHERE tenant_id=? AND bc=?', json.dumps(out, ensure_ascii=False), by_id, T, r['bc'])
    run("UPDATE analyser_result SET st='applied', by_name=? WHERE id=?", by_name, r['id'])
    audit(f"Analyser result applied: {it['code']} · sample {r['bc']} ({len(got)} values)", f"অ্যানালাইজার রেজাল্ট প্রয়োগ: {it['code']} · স্যাম্পল {r['bc']}",
          user=None if by_id else {'id': None, 'name': by_name, 'role': 'analyser'})


@action('analyserIgnore', 'admin', 'lab')
def a_analyser_ignore(id):
    if not one("SELECT 1 FROM analyser_result WHERE tenant_id=? AND id=? AND st='new'", T, id):
        raise Refuse('Nothing to ignore', 'বাদ দেওয়ার কিছু নেই')
    run("UPDATE analyser_result SET st='ignored', by_name=? WHERE id=?", g.user['name'], id)


@action('bedSave', 'admin')
def a_bed_save(ward='', active=True, no=None, rate=0):
    rate = money(rate, ('Daily rate', 'দৈনিক ভাড়া'))
    if no:
        b = one('SELECT * FROM bed WHERE tenant_id=? AND no=?', T, no)
        if not b:
            raise Refuse('Bed not found', 'বেড পাওয়া যায়নি', 404)
        if not active and b['patient']:
            raise Refuse('A patient is in this bed', 'এই বেডে রোগী আছেন')
        run('UPDATE bed SET ward=?, active=?, rate=? WHERE tenant_id=? AND no=?', text(ward, 40), 1 if active else 0, rate, T, no)
    else:
        no = one('SELECT coalesce(max(no),0)+1 n FROM bed WHERE tenant_id=?', T)['n']
        run('INSERT INTO bed (tenant_id,no,ward,active,rate) VALUES (?,?,?,1,?)', T, no, text(ward, 40), rate)
    audit(f'Bed {no} saved ({text(ward, 40) or "no ward"})', f'বেড {bn(no)} সেভ হয়েছে')
    return no


@app.post('/api/act/<name>')
def act(name):
    if name not in ACTIONS:
        return jsonify(error=['Unknown action', 'অজানা কাজ']), 404
    fn, roles = ACTIONS[name]
    args = request.get_json(silent=True)
    if not isinstance(args, dict):
        return jsonify(error=['Bad request', 'ভুল অনুরোধ']), 400
    with write_lock:
        g.user = current_user(touch=True)
        if not g.user:
            return jsonify(error=['Please sign in again', 'আবার সাইন ইন করুন']), 401
        if g.user['role'] not in roles:
            run('BEGIN IMMEDIATE')
            audit(f'Refused: {name}', f'প্রত্যাখ্যাত: {name}')
            run('COMMIT')
            return jsonify(error=['You are not allowed to do this', 'এই কাজের অনুমতি আপনার নেই']), 403
        rollover()
        run('BEGIN IMMEDIATE')
        try:
            result = fn(**args)
            bump()
            run('COMMIT')
        except Refuse as e:
            # audit entries written before the refusal (for example a wrong PIN) are kept
            if name == 'approvePriority' or getattr(e, 'keep', False):
                run('COMMIT')
            else:
                run('ROLLBACK')
            return jsonify(error=e.pair, **({'flags': e.flags} if getattr(e, 'flags', None) else {})), e.code
        except TypeError:
            run('ROLLBACK')
            return jsonify(error=['Bad request', 'ভুল অনুরোধ']), 400
        except Exception:
            run('ROLLBACK')
            raise
    return jsonify(ok=True, result=result, state=build_state())


@app.post('/api/demo/reset')
def demo_reset():
    g.user = current_user(touch=True)
    if not DEMO or not g.user or g.user['role'] != 'admin':
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403
    with write_lock:
        close_db(None)
        init_db(reset=True)
    return jsonify(ok=True)


# ---------- state for the UI ----------
MONTHS_BN = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর']


def day_label(ms):
    t = time.gmtime(ms / 1000 + UTC_OFFSET_MIN * 60)
    if time.strftime('%Y-%m-%d', t) == today():
        return ['Today', 'আজ']
    return [time.strftime('%d %b', t).lstrip('0'), f'{bn(t.tm_mday)} {MONTHS_BN[t.tm_mon - 1]}']


def build_state():
    """Everything the signed-in role may see, and nothing else (AR-1)."""
    u, role, day = g.user, g.user['role'], today()
    staff = role != 'pat'
    see = lambda *roles: role in roles  # noqa: E731
    t = one('SELECT * FROM tenant WHERE id=?', T)
    s = {'v': int(meta('version', '0')), 'hospital': hospital(t), 'channel': meta('channel', 'App'), 'demo': DEMO,
         'user': {'id': u['id'], 'name': u['name'], 'username': u['username'], 'role': role, 'doctorId': u['doctor_id']}}
    s['doctors'] = []
    for d in q('SELECT * FROM doctor WHERE tenant_id=? ORDER BY id', T):
        if not d['active'] and role != 'admin':
            continue
        row = {'active': bool(d['active']), 'id': d['id'], 'n': d['name'], 's': [d['spec_en'], d['spec_bn']], 'room': d['room'], 'c': d['cur'], 'l': d['last'],
               'late': d['late'], 'px': d['px'], 'pin': bool(d['pin_name']), 'fee': d['fee'],
               'degrees': d['degrees'], 'desig': d['desig'], 'reg': d['reg'], 'chamber': d['chamber'], 'phone': d['phone'],
               'photo': f"/api/doctor-photo/{d['id']}?v={d['photo_at']}" if d['photo_at'] else ''}
        if see('admin'):
            row['token'] = d['token']
        if see('admin', 'doc', 'asst') and (role == 'admin' or u['doctor_id'] == d['id']):
            cur = serial_at(d['id'], d['cur'])
            row['curName'] = cur['name'] if cur else ''
            row['curVideo'] = video_link(cur['room']) if cur and cur['video'] else ''
            row['videoNos'] = [r['no'] for r in q('SELECT no FROM serial WHERE doctor_id=? AND day=? AND video=1 ORDER BY no', d['id'], day)]
        s['doctors'].append(row)
    s['served'] = sum(d['c'] for d in s['doctors'])

    pid = viewer_patient() if see('pat', 'admin', 'mgr') else None
    s['me'], s['rec'] = {}, []
    if pid:
        for r in q('SELECT doctor_id, max(no) no FROM serial WHERE tenant_id=? AND day=? AND patient_id=? GROUP BY doctor_id', T, day, pid):
            s['me'][str(r['doctor_id'])] = r['no']
        s['meVideo'] = {str(r['doctor_id']): video_link(r['room']) for r in q('SELECT doctor_id, room FROM serial WHERE tenant_id=? AND day=? AND patient_id=? AND video=1', T, day, pid)}
        s['rec'] = [{'d': day_label(r['at']), 't': [r['t_en'], r['t_bn']]} for r in q('SELECT * FROM record WHERE tenant_id=? AND patient_id=? ORDER BY at DESC, id DESC LIMIT 10', T, pid)]

    if staff:
        notes = q('SELECT * FROM notification WHERE tenant_id=? ORDER BY id DESC LIMIT 40', T)
    else:
        notes = q("SELECT * FROM notification WHERE tenant_id=? AND (kind='q' OR pid=?) ORDER BY id DESC LIMIT 40", T, pid)
    s['log'] = [{'id': n['id'], 'at': n['at'], 'ch': n['ch'], 'm': [n['en'], n['bn']]} for n in notes]

    if staff:
        s['tests'] = catalogue()
    if see('admin', 'mgr'):
        s['prio'] = [{'id': p['id'], 'doc': p['doctor_id'], 'docName': p['dn'], 'name': p['name'], 'why': seed.WHY[p['why']], 'st': p['st']}
                     for p in q('SELECT p.*, d.name dn FROM priority p JOIN doctor d ON d.id=p.doctor_id WHERE p.tenant_id=? AND p.day=? ORDER BY p.id DESC LIMIT 30', T, day)]
        s['inv'] = [{'id': x['id'], 'p': x['patient'], 'it': [x['it_en'], x['it_bn']], 'a': x['amount'], 'rcv': x['received'], 'dx': x['dx_id'], 'cancelled': bool(x['cancelled']), 'adm': x['adm']}
                    for x in q('SELECT i.*, (SELECT a.id FROM admission a WHERE a.invoice_id=i.id) adm FROM invoice i WHERE i.tenant_id=? ORDER BY i.id DESC LIMIT 100', T)]
        s['beds'] = [{'no': b['no'], 'ward': b['ward'], 'patient': b['patient'], 'active': bool(b['active']), 'rate': b['rate']}
                     for b in q('SELECT * FROM bed WHERE tenant_id=? ORDER BY no', T) if b['active'] or role == 'admin']
        s['kpi'] = {
            'today': one('SELECT coalesce(sum(amount),0) n FROM payment WHERE tenant_id=? AND day=?', T, day)['n'],
            'due': one('SELECT coalesce(sum(amount-received),0) n FROM invoice WHERE tenant_id=? AND cancelled=0 AND amount>received', T)['n'],
        }
    if see('admin', 'mgr', 'ph'):
        s['phSales'] = one('SELECT coalesce(sum(total),0) n FROM sale WHERE tenant_id=? AND day=?', T, day)['n']
    s['today'] = day
    if see('admin', 'lab'):
        s['stock'] = [{'id': i['id'], 'n': i['name'], 'unit': i['unit'], 'q': i['qty'], 'low': i['low'], 'active': bool(i['active']),
                       'exp': (one('SELECT min(expiry) e FROM stock_move WHERE item_id=? AND delta>0 AND expiry IS NOT NULL AND expiry>=?', i['id'], day) or {'e': None})['e']}
                      for i in q('SELECT * FROM stock_item WHERE tenant_id=? ORDER BY name', T) if i['active'] or role == 'admin']
        s['analyserQ'] = []
        for r in q("SELECT r.*, a.name an FROM analyser_result r JOIN analyser a ON a.id=r.analyser_id WHERE r.tenant_id=? AND r.st='new' ORDER BY r.id DESC LIMIT 40", T):
            it = one('SELECT i.code, i.st, i.verified, o.patient FROM dx_item i JOIN dx_order o ON o.tenant_id=i.tenant_id AND o.id=i.order_id WHERE i.tenant_id=? AND i.bc=?', T, r['bc'])
            s['analyserQ'].append({'id': r['id'], 'at': r['at'], 'machine': r['an'], 'bc': r['bc'], 'vals': json.loads(r['vals']),
                                   'match': {'patient': it['patient'], 'code': it['code'], 'open': it['st'] == 'collected' and not it['verified']} if it else None})
        if role == 'admin':
            s['analysers'] = [{'id': x['id'], 'n': x['name'], 'token': x['token'], 'active': bool(x['active']), 'last': x['last_at'], 'auto': bool(x['auto'])} for x in q('SELECT * FROM analyser WHERE tenant_id=? ORDER BY id', T)]
        s['stockUse'] = [{'code': u['code'], 'item': u['item_id'], 'per': u['per']} for u in q('SELECT * FROM stock_use WHERE tenant_id=? ORDER BY code', T)]
    if see('admin', 'ph', 'doc'):
        s['med'] = [{'id': m['id'], 'n': m['name'], 'q': m['qty'], 'p': m['price'], 'low': m['low'], 'active': bool(m['active']), 'g': m['generic']}
                    for m in q('SELECT * FROM medicine WHERE tenant_id=? ORDER BY name', T) if m['active'] or role == 'admin']
        if role == 'doc':  # the doctor picks names; stock and price belong to the pharmacy
            s['med'] = [{'id': m['id'], 'n': m['n'], 'g': m['g']} for m in s['med']]
    if see('admin', 'mgr', 'lab', 'cons', 'doc'):   # the doctor reads results; entering and releasing stay with the lab
        items, files = {}, {}
        for f in q('SELECT id, bc, label, filename, mime, size, at, by_name, withdrawn_at, withdrawn_reason FROM result_file WHERE tenant_id=? '
                   'AND order_id IN (SELECT id FROM dx_order WHERE tenant_id=? ORDER BY at DESC, id DESC LIMIT 100) ORDER BY id', T, T):
            if f['withdrawn_at'] and role != 'admin':
                continue
            files.setdefault(f['bc'], []).append(file_meta(f))
        for i in q('SELECT * FROM dx_item WHERE tenant_id=? AND order_id IN (SELECT id FROM dx_order WHERE tenant_id=? ORDER BY at DESC, id DESC LIMIT 100) ORDER BY bc', T, T):
            row = {'bc': i['bc'], 'code': i['code'], 'st': i['st'], 'val': json.loads(i['val']), 'entered': bool(i['entered']), 'verified': bool(i['verified']),
                   'by': i['verified_name'], 't': json.loads(i['spec']), 'files': files.get(i['bc'], [])}
            if role == 'admin':           # referral money is for the admin only
                row['comm'] = i['comm'] or 0
            items.setdefault(i['order_id'], []).append(row)
        s['dx'] = []
        for x in q('SELECT o.*, i.amount, i.received FROM dx_order o LEFT JOIN invoice i ON i.id=o.invoice_id WHERE o.tenant_id=? ORDER BY o.at DESC, o.id DESC LIMIT 100', T):
            s['dx'].append({'id': x['id'], 'inv': x['invoice_id'], 'patient': x['patient'], 'age': x['age'], 'sex': x['sex'], 'mobile': x['mobile'], 'ref': x['ref'],
                            'discount': x['discount'], 'at': x['at'], 'prints': x['prints'], 'paid': x['received'] or 0, 'due': (x['amount'] or 0) - (x['received'] or 0),
                            'delivered': {'to': x['delivered_to'], 'at': x['delivered_at']} if x['delivered_at'] else None,
                            'cancelled': {'at': x['cancelled_at'], 'reason': x['cancel_reason']} if x['cancelled_at'] else None, 'items': items.get(x['id'], []),
                            'code': verify_code(x), 'token': x['token'] if role != 'doc' else None, 'referrerId': x['referrer_id']})
    if see('admin', 'mgr'):            # billing picks the referrer by name; rates and money stay with the admin (/api/referrals)
        s['referrers'] = [{'id': r['id'], 'name': r['name'], 'kind': r['kind'], 'active': bool(r['active']), **({'rate': r['rate']} if role == 'admin' else {})}
                          for r in q('SELECT * FROM referrer WHERE tenant_id=? ORDER BY name', T) if r['active'] or role == 'admin']
    if see('admin', 'mgr', 'doc'):
        s['admissions'] = [admission_view(a, money_ok=role != 'doc') for a in q("SELECT * FROM admission WHERE tenant_id=? AND status='in' ORDER BY bed_no", T)]
        s['ot'] = [dict(id=o['id'], adm=o['admission_id'], patient=o['patient'], procedure=o['procedure'], surgeon=o['surgeon'], day=o['day'], time=o['at_time'], status=o['status'], note=o['note'])
                   for o in q("SELECT * FROM ot_case WHERE tenant_id=? AND (status='planned' OR day>=?) ORDER BY day, at_time LIMIT 100", T, (datetime.date.today() - datetime.timedelta(days=14)).isoformat())]
        s['discharged'] = [{'id': a['id'], 'patient': a['patient'], 'bed': a['bed_no'], 'dayIn': a['day_in'], 'dayOut': a['day_out']}
                           for a in q("SELECT * FROM admission WHERE tenant_id=? AND status='out' ORDER BY discharged_at DESC LIMIT 15", T)]
    s['videoOn'] = meta('video_on', '1') == '1'
    if see('admin', 'lab', 'cons', 'doc'):
        s['alerts'] = [{'id': a['id'], 'at': a['at'], 'kind': a['kind'], 'dx': a['order_id'], 'bc': a['bc'], 'code': a['code'], 'patient': a['patient'],
                        'detail': json.loads(a['detail']), 'note': a['note'], 'by': a['by_name']}
                       for a in q('SELECT * FROM lab_alert WHERE tenant_id=? AND at>=? ORDER BY id DESC LIMIT 30', T, day_ms(day_plus(-7)))]
    if see('admin', 'mgr', 'lab'):
        s['home'] = [{'id': h['id'], 'ref': h['ref'], 'at': h['at'], 'name': h['name'], 'mobile': h['mobile'], 'address': h['address'], 'area': h['area'], 'day': h['day'],
                      'slot': h['slot'], 'tests': json.loads(h['tests']), 'note': h['note'], 'status': h['status'], 'staff': h['staff'], 'dx': h['dx_id'], 'by': h['by_name']}
                     for h in q("SELECT * FROM home_visit WHERE tenant_id=? AND (status IN ('new','assigned') OR day>=?) ORDER BY day, CASE slot WHEN 'morning' THEN 0 WHEN 'noon' THEN 1 ELSE 2 END, id LIMIT 80", T, day_plus(-3))]
    if see('admin'):
        s['dash'] = dashboard(day)
        s['daily'] = {'on': meta('daily_on') == '1', 'mobile': meta('daily_mobile'), 'hour': int(meta('daily_hour', '22') or 22), 'last': meta('daily_sent'), 'preview': daily_summary(day)}
        s['video'] = {'on': meta('video_on', '1') == '1', 'base': meta('video_base')}
        s['homeFee'] = int(meta('home_fee', '0') or 0)
        s['sms'] = {'enabled': meta('sms_enabled') == '1', 'url': meta('sms_url'), 'method': meta('sms_method', 'GET'), 'hasKey': bool(meta('sms_key')), 'okText': meta('sms_ok'),
                    'lang': meta('sms_lang', 'bn'), 'kinds': meta('sms_kinds', ','.join(SMS_KINDS)).split(','),
                    'log': [{'at': m['at'], 'to': m['mobile'], 'body': m['body'], 'kind': m['kind'], 'status': m['status'], 'error': m['error']} for m in q('SELECT * FROM sms WHERE tenant_id=? ORDER BY id DESC LIMIT 40', T)]}
    if see('admin', 'doc'):
        s['consults'] = {}
        for d in q('SELECT * FROM doctor WHERE tenant_id=? AND active=1', T):
            if role == 'doc' and u['doctor_id'] != d['id']:
                continue
            cur = serial_at(d['id'], d['cur'])
            if not cur or not cur['patient_id']:
                continue
            p = one('SELECT * FROM patient WHERE id=?', cur['patient_id'])
            c = one('SELECT * FROM consult WHERE serial_id=?', cur['id'])
            v = one('SELECT * FROM vitals WHERE patient_id=? ORDER BY at DESC LIMIT 1', p['id'])
            past = q("SELECT * FROM consult WHERE patient_id=? AND status='final' AND serial_id!=? ORDER BY at DESC LIMIT 5", p['id'], cur['id'])
            s['consults'][str(d['id'])] = {
                'patient': patient_brief(p), 'vitals': vitals_row(v) if v else None, 'consult': consult_view(c) if c else None,
                'history': [{'id': h['id'], 'day': h['day'], 'diagnosis': h['diagnosis'], 'rx': [m['name'] for m in json.loads(h['rx'])]} for h in past],
                'previous': [{'id': h['id'], 'day': h['day'], 'at': h['finalized_at'] or h['at'], 'diagnosis': h['diagnosis'], 'rx': json.loads(h['rx']), 'advice': h['advice'], 'invest': h['invest']} for h in past]}
        s['catalog'] = {k: [] for k in CAT_KINDS}
        for r in q('SELECT * FROM catalog WHERE tenant_id=? ORDER BY active DESC, used DESC, id', T):
            s['catalog'][r['kind']].append({'id': r['id'], 'name': r['name'], 'nameBn': r['name_bn'], 'used': r['used'], 'active': bool(r['active'])})
        mine = u['doctor_id'] if role == 'doc' else None
        s['rxTemplates'] = [{'id': t['id'], 'name': t['name'], 'data': json.loads(t['data']), 'active': bool(t['active']), 'doc': t['doctor_id']}
                            for t in q('SELECT * FROM rx_template WHERE tenant_id=? AND (? IS NULL OR doctor_id IS NULL OR doctor_id=?) ORDER BY active DESC, name', T, mine, mine)]
    if see('admin', 'ph'):
        s['rxq'] = []
        for c in q("SELECT c.*, p.name pn, p.code pc, p.allergies pa, d.name dn FROM consult c JOIN patient p ON p.id=c.patient_id JOIN doctor d ON d.id=c.doctor_id WHERE c.tenant_id=? AND c.status='final' AND c.day>=? ORDER BY c.dispensed_at IS NOT NULL, c.finalized_at DESC LIMIT 40", T, day_plus(-2)):
            if json.loads(c['rx']):
                s['rxq'].append({'id': c['id'], 'patient': c['pn'], 'code': c['pc'], 'allergies': c['pa'], 'doctor': c['dn'], 'rx': json.loads(c['rx']), 'at': c['finalized_at'], 'dispensed': bool(c['dispensed_at'])})
    if see('admin', 'mgr', 'doc'):
        s['followups'] = []
        for c in q('''SELECT c.id, c.followup_day fd, c.doctor_id, p.id pid, p.name pn, p.code pc, p.mobile pm, d.name dn,
                      EXISTS (SELECT 1 FROM serial s WHERE s.patient_id=c.patient_id AND s.doctor_id=c.doctor_id AND s.day>=c.followup_day) came
                      FROM consult c JOIN patient p ON p.id=c.patient_id JOIN doctor d ON d.id=c.doctor_id
                      WHERE c.tenant_id=? AND c.status='final' AND c.followup_day BETWEEN ? AND ? ORDER BY c.followup_day''', T, day_plus(-60), day_plus(14)):
            if role == 'doc' and u['doctor_id'] != c['doctor_id']:
                continue
            st = 'done' if c['came'] else 'overdue' if c['fd'] < day else 'today' if c['fd'] == day else 'upcoming'
            s['followups'].append({'id': c['id'], 'day': c['fd'], 'status': st, 'patient': c['pn'], 'pid': c['pid'], 'code': c['pc'], 'mobile': c['pm'] or '', 'doctor': c['dn']})
    if see('admin', 'mgr', 'ph'):
        expected, last = shift_expected(u['id'])
        s['shift'] = {'expected': expected, 'since': last}
    if see('admin'):
        s['collections'] = [dict(r) for r in q('''SELECT u.name who, u.role role,
            coalesce((SELECT sum(amount) FROM payment p WHERE p.user_id=u.id AND p.day=? AND p.amount>0),0) received,
            coalesce((SELECT -sum(amount) FROM payment p WHERE p.user_id=u.id AND p.day=? AND p.amount<0),0) refunded,
            coalesce((SELECT sum(total) FROM sale x WHERE x.user_id=u.id AND x.day=?),0) pharmacy
            FROM user u WHERE u.tenant_id=? ORDER BY u.id''', day, day, day, T) if r['received'] or r['refunded'] or r['pharmacy']]
        s['closes'] = [{'who': r['who'], 'at': r['at'], 'expected': r['expected'], 'counted': r['counted'], 'note': r['note']}
                       for r in q('SELECT * FROM shift_close WHERE tenant_id=? AND day=? ORDER BY id DESC', T, day)]
        s['aud'] = [{'at': a['at'], 'who': a['who'], 'm': [f"{a['who']} · {a['en']}", f"{a['who']} · {a['bn']}"]} for a in q("SELECT * FROM audit WHERE tenant_id=? AND kind='event' ORDER BY id DESC LIMIT 40", T)]
        s['users'] = [{'id': r['id'], 'username': r['username'], 'name': r['name'], 'role': r['role'], 'active': bool(r['active']), 'doctorId': r['doctor_id']}
                      for r in q('SELECT * FROM user WHERE tenant_id=? ORDER BY id', T)]
    return s


@app.get('/api/state')
def state():
    g.user = current_user(touch=False)
    if not g.user:
        return jsonify(error=['Please sign in', 'সাইন ইন করুন']), 401
    if meta('day') != today():
        with write_lock:
            rollover()
    v = int(meta('version', '0'))
    if request.args.get('v') == str(v):
        return jsonify(v=v, unchanged=True)
    return jsonify(build_state())


# ---------- chamber monitor: paired by secret token, shows no names and no clinical data (IN-07) ----------
@app.get('/api/monitor/<token>')
def monitor(token):
    d = one('SELECT * FROM doctor WHERE token=?', token)
    if not d:
        return jsonify(error=['Monitor not paired', 'মনিটর পেয়ার করা নেই']), 404
    t = one('SELECT * FROM tenant WHERE id=?', d['tenant_id'])
    return jsonify(hospital=hospital(t), n=d['name'], s=[d['spec_en'], d['spec_bn']], room=d['room'], c=d['cur'], l=d['last'], late=d['late'], pin=bool(d['pin_name']),
                   degrees=d['degrees'], photo=f"/api/monitor/{token}/photo?v={d['photo_at']}" if d['photo_at'] else '', perMin=minutes_per_patient(d))


def minutes_per_patient(d):
    """Average minutes between finished consultations of this doctor today, for the wait shown on the monitor (8 when unknown)."""
    lo = day_ms(today())
    ts = [r['finalized_at'] for r in q('SELECT finalized_at FROM consult WHERE tenant_id=? AND doctor_id=? AND finalized_at>=? ORDER BY finalized_at', d['tenant_id'], d['id'], lo)]
    gaps = [(b - a) / 60000 for a, b in zip(ts, ts[1:]) if 0 < b - a < 3600000]
    return max(3, min(30, round(sum(gaps) / len(gaps)))) if len(gaps) >= 2 else 8


@app.get('/api/monitor/<token>/photo')
def monitor_photo(token):
    d = one('SELECT photo FROM doctor WHERE token=?', token)
    if not d or not d['photo']:
        return jsonify(error=['No photo', 'ছবি নেই']), 404
    return Response(d['photo'], mimetype='image/jpeg', headers={'Cache-Control': 'max-age=86400'})


@app.get('/api/doctor-photo/<int:did>')
def doctor_photo(did):
    g.user = current_user(touch=False)
    if not g.user:
        return jsonify(error=['Please sign in', 'সাইন ইন করুন']), 401
    d = one('SELECT photo FROM doctor WHERE tenant_id=? AND id=?', T, did)
    if not d or not d['photo']:
        return jsonify(error=['No photo', 'ছবি নেই']), 404
    return Response(d['photo'], mimetype='image/jpeg', headers={'Cache-Control': 'private, max-age=86400'})


@app.post('/api/monitor/<token>/exit')
def monitor_exit(token):
    if not one('SELECT 1 FROM doctor WHERE token=?', token):
        return jsonify(ok=False), 404
    f = fails.get('pin:' + token, [0, 0])  # a 4-digit PIN must not be guessable from the TV
    if f[0] >= 5 and time.time() - f[1] < 300:
        return jsonify(ok=False, error=['Too many attempts. Try again in 5 minutes.', 'অনেকবার ভুল হয়েছে। ৫ মিনিট পর চেষ্টা করুন।']), 429
    ok = check_pin((request.get_json(silent=True) or {}).get('pin'))
    if ok:
        fails.pop('pin:' + token, None)
    else:
        fails['pin:' + token] = [f[0] + 1, time.time()]
    return jsonify(ok=ok)


# ---------- reports as PDF, and the public report portal ----------
def verify_code(x):
    return f"{x['id']}-{str(x['at'])[-6:]}"


def report_data(x):
    """One test invoice as the printed report shows it."""
    files = {}
    for f in live_files(x['id']):
        files.setdefault(f['bc'], []).append({'id': f['id'], 'label': f['label'], 'name': f['filename'], 'mime': f['mime'], 'size': f['size']})
    items = [{'bc': i['bc'], 'code': i['code'], 'val': json.loads(i['val']), 't': json.loads(i['spec']), 'by': i['verified_name'], 'verifiedAt': i['verified_at'],
              'files': files.get(i['bc'], [])}
             for i in q("SELECT * FROM dx_item WHERE tenant_id=? AND order_id=? AND st!='rejected' AND entered=1 ORDER BY bc", T, x['id'])]
    pub = public_url()
    return {'id': x['id'], 'patient': x['patient'], 'age': x['age'], 'sex': x['sex'], 'ref': x['ref'], 'at': x['at'], 'items': items, 'code': verify_code(x),
            'reportedAt': max((i['verifiedAt'] or 0 for i in items), default=0) or None, 'verifiedBy': next((i['by'] for i in items if i['by']), ''),
            'hospital': hospital(one('SELECT * FROM tenant WHERE id=?', T)), 'url': f"{pub.rstrip('/')}/r/{x['token']}" if pub else '', 'utcOffsetMin': UTC_OFFSET_MIN}


def report_state(x):
    """ready | pending | due | cancelled — a report leaves the building only when every result is verified and the bill is paid."""
    if x['cancelled_at']:
        return 'cancelled'
    if one("SELECT count(*) n FROM dx_item WHERE tenant_id=? AND order_id=? AND st!='rejected' AND verified=0", T, x['id'])['n'] or \
            not one("SELECT count(*) n FROM dx_item WHERE tenant_id=? AND order_id=? AND st!='rejected'", T, x['id'])['n']:
        return 'pending'
    inv = one('SELECT amount, received FROM invoice WHERE id=?', x['invoice_id'])
    return 'due' if inv and inv['amount'] > inv['received'] else 'ready'


def report_pdf_bytes(x):
    """The report PDF; pictures attached as results are printed on pages after it, PDF attachments are listed by name."""
    images = {f['id']: bytes(f['data']) for f in live_files(x['id']) if f['mime'] != 'application/pdf'}
    return report_pdf.build(report_data(x), images)


def report_zip(x):
    """The report PDF and every attached file, in one ZIP for the patient to keep."""
    import zipfile
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr(f"Report-{x['id']}.pdf", report_pdf_bytes(x))
        n = {}
        for f in live_files(x['id']):
            n[f['bc']] = n.get(f['bc'], 0) + 1
            label = ''.join(ch if ch.isalnum() or ch in '-_' else '-' for ch in f['label'])[:40].strip('-') or 'file'
            z.writestr(f"{f['bc']}-{label}-{n[f['bc']]}.{FILE_EXT[f['mime']]}", bytes(f['data']))
    return Response(buf.getvalue(), mimetype='application/zip',
                    headers={'Content-Disposition': f"attachment; filename=\"Report-{x['id']}.zip\"", 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'})


def pdf_response(x, download):
    name = f"Report-{x['id']}.pdf"
    return Response(report_pdf_bytes(x), mimetype='application/pdf',
                    headers={'Content-Disposition': f"{'attachment' if download else 'inline'}; filename=\"{name}\"", 'Cache-Control': 'no-store'})


@app.get('/api/report/<dx_id>/pdf')
def staff_report_pdf(dx_id):
    g.user = current_user(touch=True)
    if not g.user or g.user['role'] not in ('admin', 'mgr', 'lab', 'cons', 'doc'):
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403 if g.user else 401
    x = one('SELECT * FROM dx_order WHERE tenant_id=? AND id=?', T, dx_id)
    if not x:
        return jsonify(error=['Report not found', 'রিপোর্ট পাওয়া যায়নি']), 404
    if report_state(x) in ('pending', 'cancelled'):
        return jsonify(error=['Only a fully verified report can be downloaded', 'শুধু পুরো ভেরিফাইড রিপোর্ট ডাউনলোড করা যায়']), 409
    audit(f"Report PDF downloaded: {x['id']}", f"রিপোর্ট PDF ডাউনলোড: {x['id']}", kind='view')
    return pdf_response(x, request.args.get('download') == '1')


@app.get('/api/report/<dx_id>/zip')
def staff_report_zip(dx_id):
    g.user = current_user(touch=True)
    if not g.user or g.user['role'] not in ('admin', 'mgr', 'lab', 'cons', 'doc'):
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403 if g.user else 401
    x = one('SELECT * FROM dx_order WHERE tenant_id=? AND id=?', T, dx_id)
    if not x:
        return jsonify(error=['Report not found', 'রিপোর্ট পাওয়া যায়নি']), 404
    if report_state(x) in ('pending', 'cancelled'):
        return jsonify(error=['Only a fully verified report can be downloaded', 'শুধু পুরো ভেরিফাইড রিপোর্ট ডাউনলোড করা যায়']), 409
    audit(f"Report with files downloaded (ZIP): {x['id']}", f"রিপোর্ট ও ফাইল ডাউনলোড (ZIP): {x['id']}", kind='view')
    return report_zip(x)


@app.get('/api/report/<dx_id>/qr')
def staff_report_qr(dx_id):
    g.user = current_user(touch=False)
    x = g.user and g.user['role'] != 'pat' and one('SELECT * FROM dx_order WHERE tenant_id=? AND id=?', T, dx_id)
    if not x or not public_url():
        return jsonify(qr=None, url='')
    url = f"{public_url()}/r/{x['token']}"
    return jsonify(qr=report_pdf.qr_matrix(url), url=url)


def limited(key, tries, seconds):
    """True when this key has used up its tries. Counts every call."""
    f = fails.get(key, [0, 0])
    if time.time() - f[1] > seconds:
        f = [0, time.time()]
    f[0] += 1
    fails[key] = f
    return f[0] > tries


def digits_of(v):
    d = ''.join(ch for ch in str(v or '') if ch.isdigit())
    return d[-10:]   # 017… and 88017… compare equal


@app.post('/api/public/report/find')
def public_report_find():
    """Invoice number + the mobile number given at the counter → the report's private link. Wrong guesses are limited per address."""
    if limited('find:' + (request.remote_addr or ''), 8, 300):
        return jsonify(error=['Too many attempts. Try again in 5 minutes.', 'অনেকবার চেষ্টা হয়েছে। ৫ মিনিট পর আবার চেষ্টা করুন।']), 429
    b = request.get_json(silent=True) or {}
    dx_id, mob = str(b.get('id', '')).strip().upper()[:12], digits_of(b.get('mobile'))
    if dx_id and not dx_id.startswith('D-') and dx_id.isdigit():
        dx_id = 'D-%04d' % int(dx_id)
    x = one('SELECT * FROM dx_order WHERE tenant_id=? AND id=?', T, dx_id)
    if not x or len(mob) < 10 or digits_of(x['mobile']) != mob:
        return jsonify(error=['No report matches this invoice number and mobile number', 'এই ইনভয়েস নম্বর ও মোবাইল নম্বরে কোনো রিপোর্ট মেলেনি']), 404
    fails.pop('find:' + (request.remote_addr or ''), None)
    return jsonify(token=x['token'])


def public_order(token):
    if limited('tok:' + (request.remote_addr or ''), 60, 300) or len(token) < 16:
        return None
    return one('SELECT * FROM dx_order WHERE tenant_id=? AND token=?', T, token)


def public_view(x, en, bn_):
    run("INSERT INTO audit (tenant_id,at,who,role,ip,en,bn,kind) VALUES (?,?,'Patient link','public',?,?,?,'view')", T, now(), request.remote_addr or '', en, bn_)


@app.get('/api/public/report/<token>')
def public_report(token):
    x = public_order(token)
    if not x:
        return jsonify(error=['This link is not valid', 'এই লিংকটি সঠিক নয়']), 404
    st = report_state(x)
    out = {'state': st, 'id': x['id'], 'patient': x['patient'], 'hospital': hospital(one('SELECT * FROM tenant WHERE id=?', T))}
    if st == 'ready':
        r = report_data(x)
        out.update(report=r, qr=report_pdf.qr_matrix(r['url']) if r['url'] else None, trend=report_trend(x))
        public_view(x, f"Report opened by link: {x['id']}", f"লিংক দিয়ে রিপোর্ট খোলা: {x['id']}")
    return jsonify(out)


def report_trend(x):
    """This patient's earlier verified values of the tests on this report (up to this report's date), for the graph on the report page."""
    if not x['patient_id']:
        return []
    out = []
    for code in [r['code'] for r in q('SELECT DISTINCT code FROM dx_item WHERE tenant_id=? AND order_id=? AND verified=1', T, x['id'])]:
        rows = q('SELECT i.val, i.spec, o.at FROM dx_item i JOIN dx_order o ON o.tenant_id=i.tenant_id AND o.id=i.order_id WHERE i.tenant_id=? AND o.patient_id=? '
                 'AND i.code=? AND i.verified=1 AND o.cancelled_at IS NULL AND o.at<=? ORDER BY o.at DESC LIMIT 8', T, x['patient_id'], code, x['at'])
        if len(rows) < 2:
            continue
        spec, params = json.loads(rows[0]['spec']), []
        for p in spec['params']:
            if p.get('type') == 'text':
                continue
            pts = [{'at': r['at'], 'v': num(json.loads(r['val']).get(p['k']))} for r in reversed(rows)]
            pts = [pt for pt in pts if pt['v'] is not None]
            if len(pts) >= 2:
                params.append({'k': p['k'], 'name': p['name'], 'unit': p.get('unit', ''), 'ref': (p.get('ref') or {}).get(x['sex'] or 'm'), 'points': pts})
        if params:
            out.append({'code': code, 'name': spec['name'], 'params': params})
    return out


# ---------- home sample collection, booked from the public page ----------
SLOTS = {'morning': ['8–11 am', 'সকাল ৮–১১টা'], 'noon': ['11 am–2 pm', 'বেলা ১১–২টা'], 'evening': ['4–7 pm', 'বিকাল ৪–৭টা']}
HOME_STATUS = ('new', 'assigned', 'collected', 'cancelled')


@app.get('/api/public/tests')
def public_tests():
    """Test names and prices for the booking page (no patient data)."""
    return jsonify(tests=[{'code': c, 't': t['name'], 'dept': t['dept'], 'price': t['price'], 'sample': t['sample']} for c, t in catalogue().items() if t['active']],
                   slots=SLOTS, fee=int(meta('home_fee', '0') or 0), today=today(), last=day_plus(14), hospital=hospital(one('SELECT * FROM tenant WHERE id=?', T)))


@app.post('/api/public/home')
def public_home():
    if limited('home:' + (request.remote_addr or ''), 5, 600):
        return jsonify(error=['Too many bookings from here. Please call us.', 'এখান থেকে অনেক বুকিং হয়েছে। অনুগ্রহ করে ফোন করুন।']), 429
    b = request.get_json(silent=True) or {}
    name, address, area, note_ = text(b.get('name'), 80), text(b.get('address'), 300), text(b.get('area'), 60), text(b.get('note'), 300)
    mobile, day, slot = sms_number(b.get('mobile')), str(b.get('day') or ''), str(b.get('slot') or '')
    cat = catalogue()
    tests = [c for c in dict.fromkeys(b.get('tests') or []) if isinstance(c, str) and c in cat and cat[c]['active']][:20]
    if not name or not address:
        return jsonify(error=['Enter your name and full address', 'নাম ও পূর্ণ ঠিকানা দিন']), 400
    if len(mobile) != 13 or not mobile.startswith('8801'):
        return jsonify(error=['Enter a mobile number like 01711000000', 'মোবাইল নম্বর 01711000000 এভাবে দিন']), 400
    if not today() <= day <= day_plus(14) or slot not in SLOTS:
        return jsonify(error=['Pick a day within the next two weeks and a time', 'আগামী দুই সপ্তাহের মধ্যে একটি দিন ও সময় বেছে নিন']), 400
    with write_lock:
        run('BEGIN IMMEDIATE')
        try:
            ref = 'H-%04d' % next_seq('home_seq')
            run('INSERT INTO home_visit (tenant_id,ref,at,name,mobile,address,area,day,slot,tests,note) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
                T, ref, now(), name, mobile, address, area, day, slot, json.dumps(tests), note_)
            note(f"Home collection booked online: {ref} · {name} · {day} {SLOTS[slot][0]}", f"অনলাইনে হোম কালেকশন বুকিং: {ref} · {name} · {bn(day)} {SLOTS[slot][1]}")
            sms(None, 'home', f"Home sample collection booked ({ref}) for {day}, {SLOTS[slot][0]}. We will call to confirm. {sms_sign()}",
                f"হোম স্যাম্পল কালেকশন বুকিং হয়েছে ({ref}), {bn(day)}, {SLOTS[slot][1]}। নিশ্চিত করতে আমরা ফোন করব। {sms_sign()}", mobile=mobile)
            bump()
            run('COMMIT')
        except Exception:
            run('ROLLBACK')
            raise
    return jsonify(ok=True, ref=ref)


@action('homeVisit', 'admin', 'mgr', 'lab')
def a_home_visit(id, status, staff='', noteText=None, dxId=''):
    h = one('SELECT * FROM home_visit WHERE tenant_id=? AND id=?', T, id)
    if not h:
        raise Refuse('Booking not found', 'বুকিং পাওয়া যায়নি', 404)
    if status not in HOME_STATUS:
        raise Refuse('Unknown status', 'অজানা অবস্থা')
    staff = text(staff, 60) or h['staff']
    if status == 'assigned' and not staff:
        raise Refuse('Enter who will collect the sample', 'কে স্যাম্পল নিতে যাবেন তার নাম দিন')
    dxId = text(dxId, 12).upper() or h['dx_id']
    if dxId and not one('SELECT 1 FROM dx_order WHERE tenant_id=? AND id=?', T, dxId):
        raise Refuse('No test invoice with this number', 'এই নম্বরে কোনো টেস্ট ইনভয়েস নেই')
    run('UPDATE home_visit SET status=?, staff=?, note=?, dx_id=?, by_name=?, updated_at=? WHERE id=?',
        status, staff, h['note'] if noteText is None else text(noteText, 300), dxId or None, g.user['name'], now(), id)
    if status == 'assigned' and h['status'] != 'assigned':
        sms(None, 'home', f"{staff} will come to collect your sample on {h['day']}, {SLOTS[h['slot']][0]} ({h['ref']}). {sms_sign()}",
            f"{staff} {bn(h['day'])}, {SLOTS[h['slot']][1]} আপনার স্যাম্পল নিতে আসবেন ({h['ref']})। {sms_sign()}", mobile=h['mobile'])
    audit(f"Home collection {h['ref']} ({h['name']}): {status}" + (f' · {staff}' if staff else ''), f"হোম কালেকশন {h['ref']} ({h['name']}): {status}" + (f' · {staff}' if staff else ''))


@action('homeFee', 'admin')
def a_home_fee(fee):
    set_meta('home_fee', money(fee, ('Fee', 'ফি')))


# ---------- one place for a patient's whole history: prescriptions, reports, medicines, results out of range ----------
def out_of_range(val, spec, sex):
    hits = []
    for p in spec['params']:
        v, ref = num(val.get(p['k'])), (p.get('ref') or {}).get(sex or 'm')
        if p.get('type') == 'text' or v is None or not ref or None in ref:
            continue
        if v < ref[0] or v > ref[1]:
            hits.append({'k': p['k'], 'name': p['name'], 'unit': p.get('unit', ''), 'v': v, 'ref': ref, 'high': v > ref[1]})
    return hits


def health_summary(pid, for_patient):
    p = one('SELECT * FROM patient WHERE tenant_id=? AND id=?', T, pid)
    if not p:
        return None
    finals = q("SELECT c.*, d.name dn FROM consult c JOIN doctor d ON d.id=c.doctor_id WHERE c.tenant_id=? AND c.patient_id=? AND c.status='final' ORDER BY c.at DESC LIMIT 30", T, pid)
    rx = [{'id': c['id'], 'day': c['day'], 'doctor': c['dn'], 'diagnosis': c['diagnosis'], 'complaint': c['complaint'], 'advice': c['advice'], 'invest': c['invest'],
           'followup': c['followup_day'], 'rx': json.loads(c['rx'])} for c in finals]
    dx_seen, diagnoses = set(), []
    for c in rx:
        for d in [x.strip() for x in re.split(r'[,;\n]', c['diagnosis'] or '') if x.strip()]:
            if d.lower() not in dx_seen:
                dx_seen.add(d.lower())
                diagnoses.append({'d': d, 'day': c['day'], 'doctor': c['doctor']})
    reports, abnormal, series, seen_param = [], [], {}, set()
    for x in q('SELECT * FROM dx_order WHERE tenant_id=? AND patient_id=? AND cancelled_at IS NULL ORDER BY at DESC LIMIT 30', T, pid):
        items = q("SELECT * FROM dx_item WHERE tenant_id=? AND order_id=? AND st!='rejected' ORDER BY bc", T, x['id'])
        st = report_state(x)
        reports.append({'id': x['id'], 'at': x['at'], 'tests': [json.loads(i['spec'])['name'] for i in items], 'state': st,
                        'link': f"/r/{x['token']}" if st == 'ready' else '', 'files': len(live_files(x['id'])) if st == 'ready' else 0})
        for i in items:
            if not i['verified']:
                continue
            spec = json.loads(i['spec'])
            for h in out_of_range(json.loads(i['val']), spec, x['sex']):
                if (i['code'], h['k']) not in seen_param:     # the latest value of each result only
                    abnormal.append({**h, 'test': spec['name'], 'at': x['at']})
            seen_param.update((i['code'], p['k']) for p in spec['params'])
            series[i['code']] = series.get(i['code'], 0) + 1
    v = one('SELECT * FROM vitals WHERE patient_id=? ORDER BY at DESC LIMIT 1', pid)
    out = {'patient': patient_brief(p), 'vitals': vitals_row(v) if v else None, 'meds': rx[0]['rx'] if rx else [], 'medsFrom': rx[0]['day'] if rx else None,
           'diagnoses': diagnoses[:10], 'prescriptions': rx[:20], 'reports': reports[:20], 'abnormal': abnormal[:12],
           'trendTests': [c for c, n in series.items() if n >= 2],
           'counts': {'visits': one('SELECT count(*) n FROM serial WHERE patient_id=?', pid)['n'], 'consults': len(finals), 'reports': len(reports)},
           'nextFollowup': next((c['followup'] for c in rx if c['followup'] and c['followup'] >= today()), None)}
    if for_patient:
        out['patient'] = {k: out['patient'][k] for k in out['patient'] if k in ('id', 'code', 'name', 'age', 'sex', 'mobile', 'blood', 'allergies', 'chronic')}
    return out


@app.get('/api/summary/<int:pid>')
def patient_summary(pid):
    """The doctor's one-screen view of a patient. Logged as a view (AU-01)."""
    g.user = current_user(touch=True)
    if not g.user or g.user['role'] not in ('admin', 'doc'):
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403 if g.user else 401
    out = health_summary(pid, False)
    if not out:
        return jsonify(error=['Patient not found', 'রোগী পাওয়া যায়নি']), 404
    audit(f"Opened health summary {out['patient']['code']}", f"স্বাস্থ্য সারাংশ খোলা হয়েছে {out['patient']['code']}", kind='view')
    return jsonify(out)


@app.get('/api/my/summary')
def my_summary():
    """The signed-in patient's own prescriptions, reports and medicines."""
    g.user = current_user(touch=True)
    if not g.user or g.user['role'] not in ('pat', 'admin'):
        return jsonify(error=['Not allowed', 'অনুমতি নেই']), 403 if g.user else 401
    pid = viewer_patient()
    out = pid and health_summary(pid, True)
    if not out:
        return jsonify(error=['No patient profile', 'রোগীর প্রোফাইল নেই']), 404
    audit('Patient opened own health summary', 'রোগী নিজের স্বাস্থ্য সারাংশ খুলেছেন', kind='view')
    return jsonify(out)


@app.get('/api/public/report/<token>/pdf')
def public_report_pdf(token):
    x = public_order(token)
    if not x or report_state(x) != 'ready':
        return jsonify(error=['This report is not available for download yet', 'এই রিপোর্ট এখনো ডাউনলোডের জন্য প্রস্তুত নয়']), 404
    public_view(x, f"Report PDF downloaded by link: {x['id']}", f"লিংক দিয়ে রিপোর্ট PDF ডাউনলোড: {x['id']}")
    return pdf_response(x, True)


@app.get('/api/public/report/<token>/zip')
def public_report_zip(token):
    x = public_order(token)
    if not x or report_state(x) != 'ready':
        return jsonify(error=['This report is not available for download yet', 'এই রিপোর্ট এখনো ডাউনলোডের জন্য প্রস্তুত নয়']), 404
    public_view(x, f"Report with files downloaded by link (ZIP): {x['id']}", f"লিংক দিয়ে রিপোর্ট ও ফাইল ডাউনলোড (ZIP): {x['id']}")
    return report_zip(x)


@app.get('/api/public/report/<token>/file/<int:fid>')
def public_report_file(token, fid):
    """One attached result file, only once the whole report is verified and paid (same rule as the PDF)."""
    x = public_order(token)
    f = x and report_state(x) == 'ready' and one('SELECT * FROM result_file WHERE tenant_id=? AND id=? AND order_id=? AND withdrawn_at IS NULL', T, fid, x['id'])
    if not f:
        return jsonify(error=['This file is not available', 'এই ফাইলটি পাওয়া যাচ্ছে না']), 404
    public_view(x, f"Result file opened by link: {f['label']} · {x['id']}", f"লিংক দিয়ে রেজাল্ট ফাইল খোলা: {f['label']} · {x['id']}")
    return file_response(f, request.args.get('download') == '1')


@app.after_request
def public_cors(resp):
    """Lets the centre's own website call the public report API from the browser, when its address is listed."""
    origin = request.headers.get('Origin', '')
    if request.path.startswith('/api/public/') and origin and origin in [o.strip() for o in os.environ.get('NIROG_PUBLIC_ORIGINS', '').split(',')]:
        resp.headers['Access-Control-Allow-Origin'] = origin
        resp.headers['Access-Control-Allow-Headers'] = 'Content-Type'
        resp.headers['Vary'] = 'Origin'
    return resp


def dashboard(day):
    """Numbers for the admin dashboard."""
    days = [day_plus(-i) for i in range(6, -1, -1)]
    money_in = {r['day']: r['n'] for r in q('SELECT day, sum(amount) n FROM payment WHERE tenant_id=? AND day>=? GROUP BY day', T, days[0])}
    sales = {r['day']: r['n'] for r in q('SELECT day, sum(total) n FROM sale WHERE tenant_id=? AND day>=? GROUP BY day', T, days[0])}
    visits = {r['day']: r['n'] for r in q('SELECT day, count(*) n FROM serial WHERE tenant_id=? AND day>=? GROUP BY day', T, days[0])}
    lo = day_ms(day)
    pipe = {'sample': 0, 'lab': 0, 'ready': 0, 'delivered': 0}
    depts, tests_today = {}, 0
    for x in q('SELECT * FROM dx_order WHERE tenant_id=? AND cancelled_at IS NULL AND (at>=? OR delivered_at IS NULL)', T, lo - 6 * 86400000):
        items = q("SELECT st, entered, verified, spec FROM dx_item WHERE tenant_id=? AND order_id=? AND st!='rejected'", T, x['id'])
        if x['delivered_at']:
            if x['delivered_at'] >= lo:
                pipe['delivered'] += 1
        elif items and all(i['verified'] for i in items):
            pipe['ready'] += 1
        elif any(i['st'] == 'pending' for i in items) and not any(i['entered'] for i in items):
            pipe['sample'] += 1
        else:
            pipe['lab'] += 1
        if x['at'] >= lo:
            for i in items:
                d = json.loads(i['spec'])['dept']
                depts[d] = depts.get(d, 0) + 1
                tests_today += 1

    def n(sql, *a):
        return one(sql, *a)['n']
    overdue = ("SELECT count(*) n FROM consult c WHERE c.tenant_id=? AND c.status='final' AND c.followup_day BETWEEN ? AND ? "
               "AND NOT EXISTS (SELECT 1 FROM serial s WHERE s.patient_id=c.patient_id AND s.doctor_id=c.doctor_id AND s.day>=c.followup_day)")
    return {
        'days': days, 'revenue': [money_in.get(d, 0) + sales.get(d, 0) for d in days], 'visits': [visits.get(d, 0) for d in days],
        'pipe': pipe, 'depts': sorted(({'dept': k, 'n': v} for k, v in depts.items()), key=lambda r: -r['n']), 'testsToday': tests_today,
        'newPatients': n('SELECT count(*) n FROM patient WHERE tenant_id=? AND created_at>=?', T, lo),
        'invoicesToday': n('SELECT count(*) n FROM invoice WHERE tenant_id=? AND at>=? AND cancelled=0', T, lo),
        'consultsToday': n("SELECT count(*) n FROM consult WHERE tenant_id=? AND day=? AND status='final'", T, day),
        'rxWaiting': n("SELECT count(*) n FROM consult WHERE tenant_id=? AND status='final' AND dispensed_at IS NULL AND day>=? AND rx!='[]'", T, day_plus(-2)),
        'followupsOverdue': n(overdue, T, day_plus(-60), day_plus(-1)),
        'smsToday': n("SELECT count(*) n FROM sms WHERE tenant_id=? AND at>=? AND status='sent'", T, lo),
        'refundsToday': n('SELECT coalesce(-sum(amount),0) n FROM payment WHERE tenant_id=? AND day=? AND amount<0', T, day),
        'expenseToday': n('SELECT coalesce(sum(amount),0) n FROM expense WHERE tenant_id=? AND day=?', T, day),
        'criticalToday': n("SELECT count(*) n FROM lab_alert WHERE tenant_id=? AND kind='critical' AND at>=?", T, lo),
        'deltaToday': n("SELECT count(*) n FROM lab_alert WHERE tenant_id=? AND kind='delta' AND at>=?", T, lo),
        'homeToday': n("SELECT count(*) n FROM home_visit WHERE tenant_id=? AND day=? AND status IN ('new','assigned')", T, day),
        'homeNew': n("SELECT count(*) n FROM home_visit WHERE tenant_id=? AND status='new'", T),
    }


@app.get('/api/health')
def health():
    return jsonify(ok=True, day=today())


init_db()
if os.environ.get('NIROG_SMS_WORKER', '1') == '1':
    threading.Thread(target=sms_worker, daemon=True).start()
