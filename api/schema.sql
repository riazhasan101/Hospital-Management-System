-- Nirog database schema (SQLite). Every business table carries tenant_id (MT-01).
CREATE TABLE IF NOT EXISTS meta (tenant_id INTEGER NOT NULL, k TEXT NOT NULL, v TEXT NOT NULL, PRIMARY KEY (tenant_id, k));
CREATE TABLE IF NOT EXISTS tenant (id INTEGER PRIMARY KEY, type TEXT NOT NULL DEFAULT 'hospital', name_en TEXT, name_bn TEXT, short_en TEXT, short_bn TEXT, addr_en TEXT, addr_bn TEXT, pin_hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS patient (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, age INTEGER, sex TEXT, mobile TEXT, created_at INTEGER NOT NULL, address TEXT NOT NULL DEFAULT '', blood TEXT NOT NULL DEFAULT '', allergies TEXT NOT NULL DEFAULT '', chronic TEXT NOT NULL DEFAULT '', sms_optout INTEGER NOT NULL DEFAULT 0, UNIQUE (tenant_id, code));
CREATE INDEX IF NOT EXISTS patient_mobile ON patient (tenant_id, mobile);
CREATE TABLE IF NOT EXISTS doctor (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, name TEXT NOT NULL, spec_en TEXT, spec_bn TEXT, room TEXT, fee INTEGER NOT NULL, cur INTEGER NOT NULL DEFAULT 0, last INTEGER NOT NULL DEFAULT 0, late INTEGER NOT NULL DEFAULT 0, px INTEGER NOT NULL DEFAULT 0, pin_name TEXT NOT NULL DEFAULT '', token TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1, degrees TEXT NOT NULL DEFAULT '', desig TEXT NOT NULL DEFAULT '', reg TEXT NOT NULL DEFAULT '', chamber TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', photo BLOB, photo_at INTEGER);
CREATE TABLE IF NOT EXISTS user (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL, pw_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, doctor_id INTEGER REFERENCES doctor(id), patient_id INTEGER REFERENCES patient(id));
CREATE TABLE IF NOT EXISTS session (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES user(id), created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL);
-- one row per booked serial; `no` is never changed after insert (serial integrity)
CREATE TABLE IF NOT EXISTS serial (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, doctor_id INTEGER NOT NULL REFERENCES doctor(id), day TEXT NOT NULL, no INTEGER NOT NULL, patient_id INTEGER REFERENCES patient(id), name TEXT NOT NULL, at INTEGER NOT NULL, video INTEGER NOT NULL DEFAULT 0, room TEXT, UNIQUE (doctor_id, day, no));
CREATE TRIGGER IF NOT EXISTS serial_no_fixed BEFORE UPDATE OF no, doctor_id, day ON serial BEGIN SELECT RAISE(ABORT, 'serial numbers cannot be changed'); END;
CREATE TABLE IF NOT EXISTS priority (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, doctor_id INTEGER NOT NULL REFERENCES doctor(id), day TEXT NOT NULL, name TEXT NOT NULL, why TEXT NOT NULL, st TEXT NOT NULL DEFAULT 'wait', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS invoice (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, patient_id INTEGER REFERENCES patient(id), patient TEXT NOT NULL, it_en TEXT NOT NULL, it_bn TEXT NOT NULL, amount INTEGER NOT NULL, received INTEGER NOT NULL DEFAULT 0, dx_id TEXT, at INTEGER NOT NULL, cancelled INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS payment (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, invoice_id INTEGER NOT NULL REFERENCES invoice(id), amount INTEGER NOT NULL, user_id INTEGER, day TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'pay');
CREATE TABLE IF NOT EXISTS test (tenant_id INTEGER NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, dept TEXT NOT NULL, price INTEGER NOT NULL, sample TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (tenant_id, code));
CREATE TABLE IF NOT EXISTS test_param (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, code TEXT NOT NULL, k TEXT NOT NULL, name TEXT NOT NULL, unit TEXT NOT NULL DEFAULT '', type TEXT NOT NULL DEFAULT 'num', def TEXT NOT NULL DEFAULT '', lo_m REAL, hi_m REAL, lo_f REAL, hi_f REAL, calc TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0, crit_lo REAL, crit_hi REAL);
-- crit_lo / crit_hi: a result beyond these is a critical value; it cannot be released until someone writes who was told
CREATE TABLE IF NOT EXISTS dx_order (id TEXT NOT NULL, tenant_id INTEGER NOT NULL, invoice_id INTEGER REFERENCES invoice(id), patient_id INTEGER REFERENCES patient(id), patient TEXT NOT NULL, age INTEGER, sex TEXT NOT NULL DEFAULT 'm', mobile TEXT, ref TEXT, discount INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, delivered_to TEXT, delivered_at INTEGER, prints INTEGER NOT NULL DEFAULT 0, cancelled_at INTEGER, cancel_reason TEXT, token TEXT, referrer_id INTEGER, PRIMARY KEY (tenant_id, id));
CREATE TABLE IF NOT EXISTS dx_item (bc TEXT NOT NULL, tenant_id INTEGER NOT NULL, order_id TEXT NOT NULL, code TEXT NOT NULL, st TEXT NOT NULL, val TEXT NOT NULL DEFAULT '{}', entered INTEGER NOT NULL DEFAULT 0, verified INTEGER NOT NULL DEFAULT 0, entered_by INTEGER, verified_by INTEGER, verified_name TEXT NOT NULL DEFAULT '', spec TEXT, verified_at INTEGER, comm INTEGER, PRIMARY KEY (tenant_id, bc));
-- spec: the test's name, price and reference ranges as they were when the invoice was made, so later catalogue edits never change an old receipt or report
CREATE TABLE IF NOT EXISTS medicine (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, name TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL, low INTEGER NOT NULL DEFAULT 10, active INTEGER NOT NULL DEFAULT 1, generic TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS sale (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, total INTEGER NOT NULL, user_id INTEGER, day TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bed (tenant_id INTEGER NOT NULL, no INTEGER NOT NULL, patient TEXT, ward TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, rate INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (tenant_id, no));
CREATE TABLE IF NOT EXISTS shift_close (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, user_id INTEGER NOT NULL, who TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL, expected INTEGER NOT NULL, counted INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS record (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, patient_id INTEGER NOT NULL REFERENCES patient(id), at INTEGER NOT NULL, t_en TEXT NOT NULL, t_bn TEXT NOT NULL);
-- kind: q = queue broadcast, p = addressed to one patient (pid), s = staff only
CREATE TABLE IF NOT EXISTS notification (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, at INTEGER NOT NULL, ch TEXT NOT NULL, kind TEXT NOT NULL, pid INTEGER, en TEXT NOT NULL, bn TEXT NOT NULL);
-- append-only (AU-02): no user, including admin, can change or delete an entry
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, at INTEGER NOT NULL, user_id INTEGER, who TEXT NOT NULL, role TEXT NOT NULL, ip TEXT NOT NULL DEFAULT '', en TEXT NOT NULL, bn TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'event');
-- kind: event = something changed; view = someone opened a patient record (AU-01)
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
-- clinical layer
CREATE TABLE IF NOT EXISTS vitals (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, patient_id INTEGER NOT NULL REFERENCES patient(id), at INTEGER NOT NULL, by_name TEXT NOT NULL, bp_sys INTEGER, bp_dia INTEGER, pulse INTEGER, temp REAL, weight REAL, height REAL, spo2 INTEGER);
CREATE INDEX IF NOT EXISTS vitals_patient ON vitals (patient_id, at);
-- one consultation per serial. status: draft | final. A final one is changed only through consultAmend, which keeps the old text in consult_version.
CREATE TABLE IF NOT EXISTS consult (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, patient_id INTEGER NOT NULL REFERENCES patient(id), doctor_id INTEGER NOT NULL REFERENCES doctor(id), serial_id INTEGER NOT NULL UNIQUE REFERENCES serial(id), day TEXT NOT NULL, at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'draft', complaint TEXT NOT NULL DEFAULT '', exam TEXT NOT NULL DEFAULT '', diagnosis TEXT NOT NULL DEFAULT '', advice TEXT NOT NULL DEFAULT '', rx TEXT NOT NULL DEFAULT '[]', invest TEXT NOT NULL DEFAULT '', followup_day TEXT, version INTEGER NOT NULL DEFAULT 1, finalized_at INTEGER, finalized_by TEXT NOT NULL DEFAULT '', allergy_override TEXT NOT NULL DEFAULT '', dispensed_at INTEGER, dispensed_by TEXT NOT NULL DEFAULT '', history TEXT NOT NULL DEFAULT '', vitals TEXT NOT NULL DEFAULT '{}', lang TEXT NOT NULL DEFAULT 'bn');
CREATE INDEX IF NOT EXISTS consult_patient ON consult (patient_id, at);
CREATE INDEX IF NOT EXISTS consult_followup ON consult (tenant_id, followup_day);
-- pick lists for writing a prescription without voice or internet (kind: symptom | test | diagnosis | advice); switched off, never deleted
CREATE TABLE IF NOT EXISTS catalog (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, name_bn TEXT NOT NULL DEFAULT '', used INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, UNIQUE (tenant_id, kind, name));
-- prescription templates: doctor_id NULL = shared with every doctor
CREATE TABLE IF NOT EXISTS rx_template (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, doctor_id INTEGER, name TEXT NOT NULL, data TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS consult_version (id INTEGER PRIMARY KEY, consult_id INTEGER NOT NULL REFERENCES consult(id), version INTEGER NOT NULL, at INTEGER NOT NULL, by_name TEXT NOT NULL, reason TEXT NOT NULL, snapshot TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS consult_version_no_update BEFORE UPDATE ON consult_version BEGIN SELECT RAISE(ABORT, 'history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS consult_version_no_delete BEFORE DELETE ON consult_version BEGIN SELECT RAISE(ABORT, 'history is append-only'); END;
-- inpatient
CREATE TABLE IF NOT EXISTS admission (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, patient_id INTEGER REFERENCES patient(id), patient TEXT NOT NULL, bed_no INTEGER NOT NULL, doctor_id INTEGER REFERENCES doctor(id), invoice_id INTEGER REFERENCES invoice(id), day_in TEXT NOT NULL, admitted_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'in', day_out TEXT, discharged_at INTEGER, discharged_by TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '{}');
CREATE INDEX IF NOT EXISTS admission_open ON admission (tenant_id, status);
CREATE TABLE IF NOT EXISTS admission_charge (id INTEGER PRIMARY KEY, admission_id INTEGER NOT NULL REFERENCES admission(id), at INTEGER NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, label TEXT NOT NULL, amount INTEGER NOT NULL, by_name TEXT NOT NULL DEFAULT '');
-- outgoing text messages. status: queued | sent | failed | off (gateway switched off, kept as a log of what would have gone)
CREATE TABLE IF NOT EXISTS sms (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, at INTEGER NOT NULL, patient_id INTEGER, mobile TEXT NOT NULL, body TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT '', sent_at INTEGER);
CREATE INDEX IF NOT EXISTS sms_status ON sms (status, id);
CREATE TABLE IF NOT EXISTS expense (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL, head TEXT NOT NULL, amount INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', by_name TEXT NOT NULL DEFAULT '');

-- scanned papers and outside reports kept with the patient's record. Never deleted; the file itself is stored in the database so one backup holds everything.
CREATE TABLE IF NOT EXISTS document (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, patient_id INTEGER NOT NULL REFERENCES patient(id), label TEXT NOT NULL, filename TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL, by_name TEXT NOT NULL, data BLOB NOT NULL);
CREATE INDEX IF NOT EXISTS document_patient ON document (patient_id, at);
CREATE TRIGGER IF NOT EXISTS document_no_update BEFORE UPDATE ON document BEGIN SELECT RAISE(ABORT, 'documents are never changed'); END;
CREATE TRIGGER IF NOT EXISTS document_no_delete BEFORE DELETE ON document BEGIN SELECT RAISE(ABORT, 'documents are never deleted'); END;

-- reagents, tubes, films and other consumables (D2 inventory). Moves are append-only; the quantity on the item is their running total.
CREATE TABLE IF NOT EXISTS stock_item (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, name TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'pcs', qty INTEGER NOT NULL DEFAULT 0, low INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS stock_move (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, item_id INTEGER NOT NULL REFERENCES stock_item(id), at INTEGER NOT NULL, delta INTEGER NOT NULL, reason TEXT NOT NULL DEFAULT '', by_name TEXT NOT NULL DEFAULT '', lot TEXT NOT NULL DEFAULT '', expiry TEXT);
CREATE TRIGGER IF NOT EXISTS stock_move_no_update BEFORE UPDATE ON stock_move BEGIN SELECT RAISE(ABORT, 'stock history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS stock_move_no_delete BEFORE DELETE ON stock_move BEGIN SELECT RAISE(ABORT, 'stock history is append-only'); END;
-- how much of an item one test uses; taken from stock when the result is verified
CREATE TABLE IF NOT EXISTS stock_use (tenant_id INTEGER NOT NULL, code TEXT NOT NULL, item_id INTEGER NOT NULL REFERENCES stock_item(id), per INTEGER NOT NULL, PRIMARY KEY (tenant_id, code, item_id));

-- lab analysers send results here (JSON or ASTM text) with a key; nothing reaches a report until a technologist applies it
CREATE TABLE IF NOT EXISTS analyser (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, name TEXT NOT NULL, token TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1, last_at INTEGER, auto INTEGER NOT NULL DEFAULT 0);
-- auto = 1: results that match an open sample go straight into result entry; a consultant still verifies every report
CREATE TABLE IF NOT EXISTS analyser_result (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, analyser_id INTEGER NOT NULL REFERENCES analyser(id), at INTEGER NOT NULL, bc TEXT NOT NULL, vals TEXT NOT NULL, st TEXT NOT NULL DEFAULT 'new', by_name TEXT NOT NULL DEFAULT '');

CREATE TABLE IF NOT EXISTS ward_note (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, admission_id INTEGER NOT NULL REFERENCES admission(id), at INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'nursing', body TEXT NOT NULL, by_name TEXT NOT NULL DEFAULT '');
CREATE TRIGGER IF NOT EXISTS ward_note_no_update BEFORE UPDATE ON ward_note BEGIN SELECT RAISE(ABORT, 'ward notes are append-only'); END;
CREATE TRIGGER IF NOT EXISTS ward_note_no_delete BEFORE DELETE ON ward_note BEGIN SELECT RAISE(ABORT, 'ward notes are append-only'); END;
CREATE TABLE IF NOT EXISTS ot_case (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, admission_id INTEGER REFERENCES admission(id), patient TEXT NOT NULL, procedure TEXT NOT NULL, surgeon TEXT NOT NULL DEFAULT '', day TEXT NOT NULL, at_time TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'planned', note TEXT NOT NULL DEFAULT '', by_name TEXT NOT NULL DEFAULT '');

-- critical values and delta-check warnings seen when a report was released (who released it, and who was told)
CREATE TABLE IF NOT EXISTS lab_alert (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, order_id TEXT NOT NULL, bc TEXT NOT NULL, code TEXT NOT NULL, patient TEXT NOT NULL, detail TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', by_name TEXT NOT NULL DEFAULT '');
CREATE TRIGGER IF NOT EXISTS lab_alert_no_update BEFORE UPDATE ON lab_alert BEGIN SELECT RAISE(ABORT, 'lab alerts are append-only'); END;
CREATE TRIGGER IF NOT EXISTS lab_alert_no_delete BEFORE DELETE ON lab_alert BEGIN SELECT RAISE(ABORT, 'lab alerts are append-only'); END;
-- home sample collection booked online. status: new | assigned | collected | cancelled
CREATE TABLE IF NOT EXISTS home_visit (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, ref TEXT NOT NULL, at INTEGER NOT NULL, name TEXT NOT NULL, mobile TEXT NOT NULL, address TEXT NOT NULL, area TEXT NOT NULL DEFAULT '', day TEXT NOT NULL, slot TEXT NOT NULL, tests TEXT NOT NULL DEFAULT '[]', note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'new', staff TEXT NOT NULL DEFAULT '', dx_id TEXT, by_name TEXT NOT NULL DEFAULT '', updated_at INTEGER);
CREATE INDEX IF NOT EXISTS home_visit_day ON home_visit (tenant_id, day);
CREATE TABLE IF NOT EXISTS task (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, title TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'all', due TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open', made_by TEXT NOT NULL DEFAULT '', made_at INTEGER NOT NULL, done_by TEXT NOT NULL DEFAULT '', done_at INTEGER);
CREATE TABLE IF NOT EXISTS handover (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL, by_name TEXT NOT NULL, checks TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE TRIGGER IF NOT EXISTS handover_no_update BEFORE UPDATE ON handover BEGIN SELECT RAISE(ABORT, 'handover records are append-only'); END;
CREATE TRIGGER IF NOT EXISTS handover_no_delete BEFORE DELETE ON handover BEGIN SELECT RAISE(ABORT, 'handover records are append-only'); END;
-- lookups that reports and analytics make over a year of rows
CREATE INDEX IF NOT EXISTS dx_item_order ON dx_item (tenant_id, order_id);
CREATE INDEX IF NOT EXISTS dx_order_at ON dx_order (tenant_id, at);
CREATE INDEX IF NOT EXISTS dx_order_patient ON dx_order (tenant_id, patient_id, at);
CREATE INDEX IF NOT EXISTS serial_day ON serial (tenant_id, day);
CREATE INDEX IF NOT EXISTS payment_day ON payment (tenant_id, day);
CREATE INDEX IF NOT EXISTS sale_day ON sale (tenant_id, day);
CREATE INDEX IF NOT EXISTS expense_day ON expense (tenant_id, day);
CREATE INDEX IF NOT EXISTS invoice_at ON invoice (tenant_id, at);
CREATE INDEX IF NOT EXISTS patient_created ON patient (tenant_id, created_at);

-- referral accounting (D2): doctors and agents who send patients for tests, their commission rules, and what was paid to them.
-- rate: the default percent; referral_rule overrides it for one department or one test (mode pct = percent of the test's billed price after its share of the discount, fixed = taka per test).
CREATE TABLE IF NOT EXISTS referrer (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'doctor', mobile TEXT NOT NULL DEFAULT '', degrees TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', rate REAL NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, at INTEGER NOT NULL, UNIQUE (tenant_id, name));
CREATE TABLE IF NOT EXISTS referral_rule (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, referrer_id INTEGER NOT NULL REFERENCES referrer(id), scope TEXT NOT NULL, k TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'pct', value REAL NOT NULL, UNIQUE (referrer_id, scope, k));
-- dx_item.comm is the commission worked out when the invoice was made, so a later change of rate never changes an old statement (referralRecalc redoes it on purpose, with a reason)
CREATE TABLE IF NOT EXISTS referral_payout (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, referrer_id INTEGER NOT NULL REFERENCES referrer(id), day TEXT NOT NULL, at INTEGER NOT NULL, amount INTEGER NOT NULL, method TEXT NOT NULL DEFAULT 'cash', note TEXT NOT NULL DEFAULT '', by_name TEXT NOT NULL DEFAULT '', expense_id INTEGER);
CREATE INDEX IF NOT EXISTS referral_payout_ref ON referral_payout (tenant_id, referrer_id, at);
CREATE TRIGGER IF NOT EXISTS referral_payout_no_update BEFORE UPDATE ON referral_payout BEGIN SELECT RAISE(ABORT, 'payouts are append-only'); END;
CREATE TRIGGER IF NOT EXISTS referral_payout_no_delete BEFORE DELETE ON referral_payout BEGIN SELECT RAISE(ABORT, 'payouts are append-only'); END;

-- result files kept with one test of an invoice: X-ray and USG images, ECG tracings, CT/MRI reports, an outside lab's PDF.
-- Never deleted or changed; a wrong file is withdrawn (with who and why) before the result is verified, and stays in the database.
CREATE TABLE IF NOT EXISTS result_file (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, order_id TEXT NOT NULL, bc TEXT NOT NULL, label TEXT NOT NULL, filename TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL, by_name TEXT NOT NULL, data BLOB NOT NULL, withdrawn_at INTEGER, withdrawn_by TEXT NOT NULL DEFAULT '', withdrawn_reason TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS result_file_order ON result_file (tenant_id, order_id);
CREATE TRIGGER IF NOT EXISTS result_file_fixed BEFORE UPDATE OF tenant_id, order_id, bc, label, filename, mime, size, at, by_name, data ON result_file BEGIN SELECT RAISE(ABORT, 'result files are never changed'); END;
CREATE TRIGGER IF NOT EXISTS result_file_withdraw_once BEFORE UPDATE OF withdrawn_at ON result_file WHEN OLD.withdrawn_at IS NOT NULL BEGIN SELECT RAISE(ABORT, 'already withdrawn'); END;
CREATE TRIGGER IF NOT EXISTS result_file_no_delete BEFORE DELETE ON result_file BEGIN SELECT RAISE(ABORT, 'result files are never deleted'); END;
