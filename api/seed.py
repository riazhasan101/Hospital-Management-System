"""First-run data. With NIROG_DEMO=1 it also loads sample doctors, patients and invoices."""
import json
import secrets

from werkzeug.security import generate_password_hash

WHY = {'emergency': ['Medical emergency', 'জরুরি চিকিৎসা'], 'known': ["Doctor's acquaintance", 'ডাক্তারের পরিচিত']}
NAMES = ['Abdul Karim', 'Shirin Akter', 'Jamal Uddin', 'Nasima Khatun', 'Rafiq Ahmed', 'Farhana Yasmin', 'Mizanur Rahman', 'Sultana Razia',
         'Kamal Hossain', 'Tania Islam', 'Rehana Aktar', 'Shamim Reza']
DEMO_PASSWORD = 'demo1234'

# Reference ranges are illustrative only — each centre must load its own validated ranges before real use.
# (code, name, dept, price, sample, params); numeric param: (k, name, unit, male range, female range or None, calc)
N, TXT = 'num', 'text'
TESTS = [
    ('CBC', 'Complete Blood Count (CBC)', 'Haematology', 600, 'EDTA blood', [
        (N, 'hb', 'Haemoglobin', 'g/dL', (13, 17), (12, 15)), (N, 'wbc', 'Total WBC', '×10⁹/L', (4, 11), None),
        (N, 'plt', 'Platelet count', '×10⁹/L', (150, 450), None), (N, 'esr', 'ESR', 'mm/1st hr', (0, 15), (0, 20))]),
    ('LIPID', 'Lipid Profile', 'Biochemistry', 1200, 'Serum', [
        (N, 'tc', 'Total cholesterol', 'mg/dL', (0, 200), None), (N, 'tg', 'Triglycerides', 'mg/dL', (0, 150), None),
        (N, 'hdl', 'HDL cholesterol', 'mg/dL', (40, 100), None), (N, 'ldl', 'LDL cholesterol (calculated)', 'mg/dL', (0, 130), None, 'ldl')]),
    ('RBS', 'Random Blood Sugar', 'Biochemistry', 150, 'Fluoride blood', [(N, 'glu', 'Glucose (random)', 'mmol/L', (4, 7.8), None)]),
    ('CREAT', 'Serum Creatinine', 'Biochemistry', 400, 'Serum', [(N, 'cr', 'Creatinine', 'mg/dL', (0.7, 1.3), (0.6, 1.1))]),
    ('TSH', 'TSH', 'Hormone', 900, 'Serum', [(N, 'tsh', 'TSH', 'µIU/mL', (0.4, 4), None)]),
    ('URINE', 'Urine R/M/E', 'Clinical Pathology', 250, 'Urine', [
        (TXT, 'alb', 'Albumin', 'Nil'), (TXT, 'sug', 'Sugar', 'Nil'), (TXT, 'pus', 'Pus cells', '0–2 /HPF'), (TXT, 'rbc', 'RBC', 'Nil')]),
    ('ECG', 'ECG', 'Cardiology', 400, '', [(TXT, 'f', 'Findings', 'Sinus rhythm. Normal axis. No ST-T change.'), (TXT, 'c', 'Comment', 'Normal ECG.')]),
    ('XRAY', 'X-Ray Chest P/A view', 'Radiology & Imaging', 500, '', [
        (TXT, 'f', 'Findings', 'Both lung fields are clear. Cardiac size is within normal limits. Both costophrenic angles are clear.'), (TXT, 'c', 'Impression', 'Normal study.')]),
    ('USG', 'USG of Whole Abdomen', 'Radiology & Imaging', 1200, '', [
        (TXT, 'f', 'Findings', 'Liver, gall bladder, pancreas, spleen and both kidneys appear normal in size and echotexture.'), (TXT, 'c', 'Impression', 'Normal study.')]),
    ('ECHO', 'Echocardiogram (Colour Doppler)', 'Cardiology', 2000, '', [
        (TXT, 'f', 'Findings', 'Chamber dimensions normal. No regional wall motion abnormality. LVEF 62%.'), (TXT, 'c', 'Comment', 'Normal study.')]),
]


# Starter pick lists for writing without voice. The doctor adds, renames or switches off items under Settings → Prescription lists.
CATALOG = {
    'symptom': [
        ('Fever', 'জ্বর'), ('Cough', 'কাশি'), ('Dry cough', 'শুকনো কাশি'), ('Cold / runny nose', 'সর্দি'), ('Sore throat', 'গলা ব্যথা'),
        ('Headache', 'মাথা ব্যথা'), ('Dizziness', 'মাথা ঘোরা'), ('Chest pain', 'বুকে ব্যথা'), ('Palpitation', 'বুক ধড়ফড়'),
        ('Shortness of breath', 'শ্বাসকষ্ট'), ('Abdominal pain', 'পেটে ব্যথা'), ('Heartburn / acidity', 'বুক জ্বালা'),
        ('Nausea', 'বমি বমি ভাব'), ('Vomiting', 'বমি'), ('Loose motion', 'পাতলা পায়খানা'), ('Constipation', 'কোষ্ঠকাঠিন্য'),
        ('Loss of appetite', 'ক্ষুধামন্দা'), ('Weakness', 'দুর্বলতা'), ('Body ache', 'শরীর ব্যথা'), ('Joint pain', 'গিঁটে ব্যথা'),
        ('Back pain', 'কোমর ব্যথা'), ('Neck pain', 'ঘাড় ব্যথা'), ('Burning urination', 'প্রস্রাবে জ্বালা'), ('Frequent urination', 'ঘন ঘন প্রস্রাব'),
        ('Itching', 'চুলকানি'), ('Skin rash', 'চামড়ায় র‍্যাশ'), ('Leg swelling', 'পা ফোলা'), ('Sleeplessness', 'ঘুম কম'),
        ('Weight loss', 'ওজন কমে যাওয়া'), ('Excess thirst', 'বেশি পিপাসা'), ('Numbness', 'ঝিঁঝিঁ ধরা'), ('Ear pain', 'কানে ব্যথা'),
        ('Toothache', 'দাঁতে ব্যথা'), ('Eye redness', 'চোখ লাল'), ('Irregular menstruation', 'অনিয়মিত মাসিক'), ('Anxiety', 'দুশ্চিন্তা'),
    ],
    'test': [(t, '') for t in (
        'CBC', 'ESR', 'RBS', 'FBS', '2HABF', 'HbA1c', 'Lipid profile', 'S. Creatinine', 'S. Urea', 'S. Electrolytes', 'SGPT', 'SGOT',
        'S. Bilirubin', 'S. Uric acid', 'TSH', 'FT4', 'Urine R/M/E', 'Urine C/S', 'Stool R/M/E', 'CRP', 'Widal test', 'Dengue NS1',
        'Malaria ICT', 'HBsAg', 'Anti-HCV', 'S. Calcium', 'Vitamin D', 'S. Ferritin', 'Troponin I', 'ECG', 'Echocardiogram', 'ETT',
        'Chest X-ray P/A view', 'USG of whole abdomen', 'X-ray L/S spine', 'CT scan of brain', 'MRI of L/S spine', 'Pregnancy test')],
    'diagnosis': [(d, '') for d in (
        'Viral fever', 'Common cold', 'Acute pharyngitis', 'Acute bronchitis', 'Pneumonia', 'Bronchial asthma', 'COPD', 'Hypertension',
        'Type 2 diabetes mellitus', 'Dyslipidaemia', 'Ischaemic heart disease', 'Unstable angina', 'Heart failure', 'Gastritis', 'GERD',
        'Peptic ulcer disease', 'Irritable bowel syndrome', 'Acute gastroenteritis', 'Enteric fever', 'Dengue fever', 'UTI',
        'Hypothyroidism', 'Iron deficiency anaemia', 'Osteoarthritis', 'Low back pain', 'Migraine', 'Tension headache', 'Allergic rhinitis',
        'Urticaria', 'Fungal skin infection', 'Anxiety disorder', 'Insomnia')],
    'advice': [
        ('Drink plenty of water', 'প্রচুর পানি পান করুন'), ('Take adequate rest', 'পর্যাপ্ত বিশ্রাম নিন'),
        ('Take medicines regularly', 'ওষুধ নিয়মিত খাবেন'), ('Avoid oily, spicy and fast food', 'ঝাল, তেল ও ভাজা খাবার এড়িয়ে চলুন'),
        ('Eat less salt', 'লবণ কম খাবেন'), ('Walk 30 minutes daily', 'প্রতিদিন ৩০ মিনিট হাঁটবেন'), ('Avoid sugar and sweets', 'চিনি ও মিষ্টি খাবেন না'),
        ('Stop smoking', 'ধূমপান বন্ধ করুন'), ('Do not skip meals', 'খাবার বাদ দেবেন না'), ('Sleep 7–8 hours', '৭–৮ ঘণ্টা ঘুমাবেন'),
        ('Check blood pressure regularly', 'নিয়মিত প্রেশার মাপবেন'), ('Check blood sugar regularly', 'নিয়মিত সুগার মাপবেন'),
        ('Come with the test reports', 'রিপোর্টসহ দেখা করবেন'), ('Come at once if it gets worse', 'অবস্থা খারাপ হলে সাথে সাথে আসবেন'),
    ],
}


def catalog(c, T):
    """Fills the pick lists once, for a new database and for one made before the lists existed."""
    for kind, items in CATALOG.items():
        for name, name_bn in items:
            c.execute('INSERT OR IGNORE INTO catalog (tenant_id,kind,name,name_bn) VALUES (?,?,?,?)', (T, kind, name, name_bn))


STARTER_TEMPLATES = [
    ('Fever', {'rx': [{'name': 'Tab. Paracetamol 500mg', 'dose': '1+1+1', 'when': 'after', 'days': 3, 'note': 'জ্বর থাকলে'}], 'diagnosis': 'Viral fever',
               'advice': 'প্রচুর পানি পান করুন\nপর্যাপ্ত বিশ্রাম নিন\n৩ দিনে জ্বর না কমলে আবার দেখা করুন'}),
    ('Gastritis', {'rx': [{'name': 'Cap. Omeprazole 20mg', 'dose': '1+0+1', 'when': 'before', 'days': 14, 'note': ''},
                          {'name': 'Tab. Antacid', 'dose': '1+1+1', 'when': 'after', 'days': 7, 'note': 'চিবিয়ে খাবেন'}],
                   'diagnosis': 'Gastritis', 'advice': 'ঝাল, তেল ও ভাজা খাবার এড়িয়ে চলুন\nখাবার বাদ দেবেন না'}),
    ('Cold & allergy', {'rx': [{'name': 'Tab. Fexofenadine 120mg', 'dose': '0+0+1', 'when': 'after', 'days': 5, 'note': ''},
                               {'name': 'Tab. Montelukast 10mg', 'dose': '0+0+1', 'when': 'after', 'days': 7, 'note': ''}],
                        'diagnosis': 'Allergic rhinitis', 'advice': 'ধুলা ও ঠান্ডা এড়িয়ে চলুন'}),
    ('Diarrhoea', {'rx': [{'name': 'ORS (saline)', 'dose': 'SOS', 'when': '', 'days': 3, 'note': 'প্রতিবার পাতলা পায়খানার পর এক গ্লাস'}],
                   'diagnosis': 'Acute gastroenteritis', 'advice': 'প্রচুর পানি পান করুন\nঅবস্থা খারাপ হলে সাথে সাথে আসবেন'}),
]


def templates(c, T):
    """Shared starting points; each doctor edits every line before approving."""
    import json
    for name, data in STARTER_TEMPLATES:
        c.execute('INSERT INTO rx_template (tenant_id,doctor_id,name,data) VALUES (?,NULL,?,?)', (T, name, json.dumps(data, ensure_ascii=False)))


def run(c, T, day, now, demo, admin_password=None, admin_pin=None):
    """Returns lines to print once in the server log (generated credentials)."""
    ex = c.execute
    out = []
    if demo:
        pin, name, short, addr = '1234', ('FitX Diagnostic & Consultation Centre', 'ফিটএক্স ডায়াগনস্টিক অ্যান্ড কনসালটেশন সেন্টার'), ('FitX Diagnostic', 'ফিটএক্স ডায়াগনস্টিক'), ('Akran Shopping Center, Akran Bazar, Birulia, Savar', 'আকরান শপিং সেন্টার, আকরান বাজার, বিরুলিয়া, সাভার')
    else:
        pin = admin_pin if admin_pin and admin_pin.isdigit() and 4 <= len(admin_pin) <= 8 else '%06d' % secrets.randbelow(10 ** 6)
        name, short, addr = ('Your Hospital Name', 'আপনার হাসপাতালের নাম'), ('Your Hospital', 'আপনার হাসপাতাল'), ('Address · Hotline', 'ঠিকানা · হটলাইন')
        if pin != admin_pin:
            out.append(f'NIROG FIRST START: admin PIN is {pin} (change it in Settings)')
        if not admin_password or len(admin_password) < 8:
            admin_password = secrets.token_urlsafe(9)
            out.append(f'NIROG FIRST START: sign in as "admin" with password {admin_password} (change it under My account)')
    ex('INSERT INTO tenant (id,type,name_en,name_bn,short_en,short_bn,addr_en,addr_bn,pin_hash) VALUES (?,?,?,?,?,?,?,?,?)',
       (T, 'hospital', name[0], name[1], short[0], short[1], addr[0], addr[1], generate_password_hash(pin)))
    for k, v in (('version', 1), ('day', day), ('channel', 'App'), ('pat_seq', 0), ('dx_seq', 0)):
        ex('INSERT INTO meta (tenant_id,k,v) VALUES (?,?,?)', (T, k, str(v)))
    for i, (code, name, dept, price, sample, params) in enumerate(TESTS):
        ex('INSERT INTO test (tenant_id,code,name,dept,price,sample,sort) VALUES (?,?,?,?,?,?,?)', (T, code, name, dept, price, sample, i))
        for j, p in enumerate(params):
            if p[0] == TXT:
                ex("INSERT INTO test_param (tenant_id,code,k,name,type,def,sort) VALUES (?,?,?,?,'text',?,?)", (T, code, p[1], p[2], p[3], i * 100 + j))
            else:
                m, f = p[4], p[5] or p[4]
                ex('INSERT INTO test_param (tenant_id,code,k,name,unit,lo_m,hi_m,lo_f,hi_f,calc,sort) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
                   (T, code, p[1], p[2], p[3], m[0], m[1], f[0], f[1], p[6] if len(p) > 6 else '', i * 100 + j))

    pw = generate_password_hash(admin_password or DEMO_PASSWORD)
    ex("INSERT INTO user (tenant_id,username,name,role,pw_hash) VALUES (?,?,?,'admin',?)", (T, 'admin', 'Admin', pw))
    if not demo:
        return out

    seq = {'pat': 0}

    def patient(name, age=None, sex=None, mobile=''):
        seq['pat'] += 1
        return ex('INSERT INTO patient (tenant_id,code,name,age,sex,mobile,created_at) VALUES (?,?,?,?,?,?,?)',
                  (T, 'PAT-%06d' % seq['pat'], name, age, sex, mobile, now)).lastrowid

    docs = []
    for name, se, sb, room, fee, cur, last in (('Dr. Kamrul Islam', 'Cardiologist', 'হার্ট স্পেশালিস্ট', '206', 800, 14, 24),
                                               ('Dr. Nusrat Jahan', 'Gynaecologist', 'গাইনি', '112', 700, 6, 12),
                                               ('Dr. Habib Rahman', 'Medicine', 'মেডিসিন', '104', 500, 9, 15)):
        did = ex('INSERT INTO doctor (tenant_id,name,spec_en,spec_bn,room,fee,cur,last,token) VALUES (?,?,?,?,?,?,?,?,?)',
                 (T, name, se, sb, room, fee, cur, last, secrets.token_urlsafe(12))).lastrowid
        docs.append(did)
    PROFILES = (('MBBS, FCPS (Medicine), MD (Cardiology)', 'Associate Professor & Consultant, Department of Cardiology', 'A-45012', 'শনি, সোম, বুধ: বিকাল ৪টা – রাত ৮টা', '01711-000001'),
                ('MBBS, FCPS (Obs & Gynae), MS', 'Consultant, Obstetrics & Gynaecology', 'A-51877', 'রবি, মঙ্গল, বৃহস্পতি: বিকাল ৩টা – সন্ধ্যা ৭টা', '01711-000002'),
                ('MBBS, BCS (Health), MD (Internal Medicine)', 'Assistant Professor & Consultant, Medicine', 'A-60234', 'প্রতিদিন (শুক্র বাদে): সকাল ১০টা – দুপুর ২টা', '01711-000003'))
    for did, pr in zip(docs, PROFILES):
        ex('UPDATE doctor SET degrees=?, desig=?, reg=?, chamber=?, phone=? WHERE id=?', (*pr, did))
    rokeya = patient('Rokeya Begum', 46, 'f', '01711000009')
    ex("UPDATE patient SET allergies='Penicillin', chronic='Hypertension', blood='B+' WHERE id=?", (rokeya,))
    for di, last in zip(docs, (24, 12, 15)):
        for no in range(1, last + 1):
            if di == docs[0] and no == 21:
                pid, name = rokeya, 'Rokeya Begum'
            else:
                name = NAMES[(no + di) % len(NAMES)]
                pid = patient(name, 25 + (no * 7) % 50, 'f' if (no + di) % 2 else 'm', '017110%05d' % (di * 100 + no))
            ex('INSERT INTO serial (tenant_id,doctor_id,day,no,patient_id,name,at) VALUES (?,?,?,?,?,?,?)', (T, di, day, no, pid, name, now))

    hashed = generate_password_hash(DEMO_PASSWORD)
    for username, name, role, doc, pid in (('manager', 'Reception Manager', 'mgr', None, None), ('assistant', "Doctor's Assistant", 'asst', docs[0], None),
                                           ('doctor', 'Dr. Kamrul Islam', 'doc', docs[0], None), ('lab', 'Lab Technologist', 'lab', None, None),
                                           ('consultant', 'Dr. S. Parvin', 'cons', None, None), ('pharmacy', 'Pharmacist', 'ph', None, None),
                                           ('patient', 'Rokeya Begum', 'pat', None, rokeya)):
        ex('INSERT INTO user (tenant_id,username,name,role,pw_hash,doctor_id,patient_id) VALUES (?,?,?,?,?,?,?)', (T, username, name, role, hashed, doc, pid))

    for name, qty, price, gen in (('Napa 500mg', 120, 2, 'Paracetamol'), ('Seclo 20mg', 8, 6, 'Omeprazole'), ('Ace 100mg', 60, 3, 'Paracetamol'), ('Saline 500ml', 5, 45, 'Sodium chloride'),
                                  ('Atova 10mg', 40, 12, 'Atorvastatin'), ('Penicillin V 250mg', 30, 4, 'Penicillin')):
        ex('INSERT INTO medicine (tenant_id,name,qty,price,generic) VALUES (?,?,?,?,?)', (T, name, qty, price, gen))
    for no in range(1, 21):
        ex('INSERT INTO bed (tenant_id,no,patient,ward,rate) VALUES (?,?,?,?,?)', (T, no, NAMES[(no - 1) % 8] if (no - 1) % 3 == 0 else None, 'General ward' if no <= 14 else 'Cabin', 800 if no <= 14 else 2500))
    old = now - 60 * 86400000
    for at, en, bn_ in ((old, 'Prescription – Dr. Kamrul Islam (Napa, Seclo)', 'প্রেসক্রিপশন – Dr. Kamrul Islam (Napa, Seclo)'),
                        (old - 40 * 86400000, 'Report – Lipid profile (normal)', 'রিপোর্ট – লিপিড প্রোফাইল (নরমাল)')):
        ex('INSERT INTO record (tenant_id,patient_id,at,t_en,t_bn) VALUES (?,?,?,?,?)', (T, rokeya, at, en, bn_))

    def invoice(patient_name, en, bn_, amount, received, dx=None):
        iid = ex('INSERT INTO invoice (tenant_id,patient,it_en,it_bn,amount,received,dx_id,at) VALUES (?,?,?,?,?,?,?,?)', (T, patient_name, en, bn_, amount, received, dx, now)).lastrowid
        if received:
            ex('INSERT INTO payment (tenant_id,invoice_id,amount,day,at) VALUES (?,?,?,?,?)', (T, iid, received, day, now))
        return iid

    invoice('Abdul Karim', 'Doctor fee', 'ডাক্তার ফি', 800, 800)
    invoice('Jamal Uddin', 'Admission fee (2 days)', 'ভর্তি ফি (২ দিন)', 9000, 0)
    for n, (name, age, sex, ref, codes, paid, collected) in enumerate((('Shirin Akter', 34, 'f', 'Dr. Nusrat Jahan', ['CBC'], 600, True),
                                                                      ('Rafiq Ahmed', 58, 'm', 'Dr. Kamrul Islam', ['ECG', 'LIPID'], 1000, False)), 1):
        dx = 'D-%04d' % n
        prices = {t[0]: (t[3], t[4]) for t in TESTS}
        iid = invoice(name, 'Diagnostics: ' + ', '.join(codes), 'ডায়াগনস্টিক: ' + ', '.join(codes), sum(prices[c][0] for c in codes), paid, dx)
        ex('INSERT INTO dx_order (id,tenant_id,invoice_id,patient_id,patient,age,sex,mobile,ref,at) VALUES (?,?,?,?,?,?,?,?,?,?)',
           (dx, T, iid, patient(name, age, sex, '0171100000%d' % n), name, age, sex, '0171100000%d' % n, ref, now))
        for i, code in enumerate(codes):
            st = 'collected' if collected or not prices[code][1] else 'pending'
            ex('INSERT INTO dx_item (bc,tenant_id,order_id,code,st,val) VALUES (?,?,?,?,?,?)', ('%04d%02d' % (n, i + 1), T, dx, code, st, json.dumps({})))
    # six earlier days of activity, so the dashboard's week is not empty in a demo
    import datetime
    d0 = datetime.date.fromisoformat(day)
    for back, visits, taken in ((6, 44, 31200), (5, 52, 38650), (4, 47, 29900), (3, 58, 44100), (2, 61, 40750), (1, 55, 46300)):
        past, at = (d0 - datetime.timedelta(days=back)).isoformat(), now - back * 86400000
        for i in range(visits):
            ex('INSERT INTO serial (tenant_id,doctor_id,day,no,name,at) VALUES (?,?,?,?,?,?)', (T, docs[i % 3], past, i // 3 + 1, NAMES[i % len(NAMES)], at))
        iid = ex('INSERT INTO invoice (tenant_id,patient,it_en,it_bn,amount,received,at) VALUES (?,?,?,?,?,?,?)', (T, 'Day total', f'Collections {past}', f'আদায় {past}', taken, taken, at)).lastrowid
        ex('INSERT INTO payment (tenant_id,invoice_id,amount,day,at) VALUES (?,?,?,?,?)', (T, iid, taken, past, at))
    ex("UPDATE meta SET v=? WHERE tenant_id=? AND k='pat_seq'", (str(seq['pat']), T))
    ex("UPDATE meta SET v='2' WHERE tenant_id=? AND k='dx_seq'", (T,))
    return out
