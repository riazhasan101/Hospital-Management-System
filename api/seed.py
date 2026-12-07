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


# ---------- a fuller demo: a year of made-up patients, reports, prescriptions and money ----------
FIRST_M = ['Abdul', 'Md. Rafiqul', 'Kamal', 'Shahidul', 'Mizanur', 'Habibur', 'Anisur', 'Jahangir', 'Faruk', 'Sohel', 'Monir', 'Rashed', 'Tanvir', 'Imran', 'Sabbir',
           'Arif', 'Nazmul', 'Shafiqul', 'Delwar', 'Kabir', 'Mamun', 'Rubel', 'Shamim', 'Alamgir', 'Belal', 'Nurul', 'Zahid', 'Riyad', 'Ayaan', 'Rayhan', 'Mostafa', 'Harun']
LAST_M = ['Hossain', 'Islam', 'Rahman', 'Ahmed', 'Mia', 'Uddin', 'Sarkar', 'Chowdhury', 'Molla', 'Sheikh', 'Talukder', 'Khan', 'Bhuiyan', 'Haque', 'Alam']
FIRST_F = ['Rokeya', 'Nasrin', 'Shahnaz', 'Taslima', 'Rehana', 'Fatema', 'Morium', 'Salma', 'Jesmin', 'Sharmin', 'Nazma', 'Rumana', 'Sabina', 'Lovely', 'Shirin',
           'Parvin', 'Tahmina', 'Sumaiya', 'Nusrat', 'Mitu', 'Rina', 'Laila', 'Hasina', 'Anjuman', 'Ayesha', 'Tania', 'Rupa', 'Sadia', 'Jannatul', 'Moushumi']
LAST_F = ['Begum', 'Akter', 'Khatun', 'Sultana', 'Parvin', 'Islam', 'Rahman', 'Jahan', 'Nesa', 'Ferdousi']
KIDS_M, KIDS_F = ['Ayaan', 'Rafsan', 'Tahmid', 'Arian', 'Zarif', 'Nabil', 'Fahim'], ['Raisa', 'Nabila', 'Ariba', 'Samiha', 'Tasnim', 'Mehjabin', 'Anika']
AREAS = ['Birulia, Savar', 'Akran, Savar', 'Ashulia', 'Mirpur-1, Dhaka', 'Mirpur-10, Dhaka', 'Uttara, Dhaka', 'Gabtoli, Dhaka', 'Hemayetpur, Savar',
         'Bank Town, Savar', 'Diabari, Mirpur', 'Kalshi, Mirpur', 'Zirabo, Ashulia', 'Baipail, Ashulia', 'Rupnagar, Mirpur']
BLOODS = ['B+', 'B+', 'O+', 'O+', 'O+', 'A+', 'A+', 'AB+', 'O-', 'B-', 'A-']
ALLERGIES = ['Penicillin', 'Sulfa drugs', 'Aspirin', 'Ibuprofen', 'Ciprofloxacin']

RICH_MEDICINES = (  # name, generic, stock, price, low-stock mark
    ('Glucomet 500mg', 'Metformin', 300, 4, 40), ('Secrin 2mg', 'Glimepiride', 150, 8, 30), ('Amdocal 5mg', 'Amlodipine', 240, 5, 40),
    ('Osartil 50mg', 'Losartan', 180, 10, 30), ('Rosuva 10mg', 'Rosuvastatin', 120, 18, 20), ('Ecosprin 75mg', 'Aspirin', 400, 1, 50),
    ('Clopid 75mg', 'Clopidogrel', 90, 10, 20), ('Bisocor 2.5mg', 'Bisoprolol', 70, 8, 20), ('Nitrocard spray', 'Glyceryl trinitrate', 6, 380, 5),
    ('Thyrox 50mcg', 'Levothyroxine', 160, 2, 30), ('Folison 5mg', 'Folic acid', 250, 2, 30), ('Calbo-D', 'Calcium + Vitamin D', 300, 8, 40),
    ('Hemofix FZ', 'Ferrous fumarate + Folic acid', 140, 4, 30), ('Lasix 40mg', 'Furosemide', 60, 3, 15), ('Sodibic 500mg', 'Sodium bicarbonate', 9, 3, 20),
    ('Azmasol inhaler', 'Salbutamol', 12, 280, 5), ('Ticamet 250 inhaler', 'Fluticasone + Salmeterol', 4, 650, 5), ('Monas 10mg', 'Montelukast', 200, 16, 30),
    ('Fexo 120mg', 'Fexofenadine', 180, 9, 30), ('Maxpro 20mg', 'Esomeprazole', 260, 7, 40), ('Motigut 10mg', 'Domperidone', 150, 3, 30),
    ('Antacid Plus suspension', 'Antacid', 25, 110, 8), ('Napa syrup 60ml', 'Paracetamol', 40, 35, 10), ('Moxacil 125mg syrup', 'Amoxicillin', 0, 95, 8),
    ('Zinc syrup', 'Zinc', 30, 70, 8), ('ORSaline-N', 'Oral rehydration salts', 500, 6, 60), ('Azithrocin 500mg', 'Azithromycin', 7, 45, 15),
    ('Ciprocin 500mg', 'Ciprofloxacin', 80, 15, 20), ('Cef-3 200mg', 'Cefixime', 60, 35, 15), ('Tufnil 200mg', 'Tolfenamic acid', 100, 6, 20),
    ('Losectil 20mg', 'Omeprazole', 220, 5, 40), ('Mixtard 30 insulin', 'Insulin (human, premixed)', 8, 520, 10), ('Neuro-B', 'Vitamin B1 + B6 + B12', 300, 8, 40),
    ('Diclofen 50mg', 'Diclofenac', 120, 2, 30), ('Drospa', 'Drospirenone + Ethinylestradiol', 20, 180, 6), ('Fenadin 60mg', 'Fexofenadine', 0, 6, 20),
)


def _m(name, dose, when='after', days=0, note='', cont=False):
    return {'name': name, 'dose': dose, 'when': when, 'days': days, 'note': note, 'cont': cont}


# what each kind of patient looks like: who they see, which tests, how the results go over the visits, what is written
KINDS = {
    'dm': dict(w=14, age=(38, 72), chronic='Type 2 diabetes', doc=2, tests=['RBS', 'HBA1C', 'LIPID', 'CREAT', 'URINE'], follow=['RBS', 'HBA1C'], visits=(3, 7), gap=(35, 70),
               abn={'glu': (14.2, 8.1), 'hba1c': (9.6, 7.1), 'tc': (232, 192), 'tg': (215, 158), 'hdl': (37, 41)}, txt={'URINE': {'sug': '++', 'alb': 'Trace'}},
               cc=['বেশি পিপাসা ও ঘন ঘন প্রস্রাব', 'হাত-পা জ্বালাপোড়া', 'দুর্বলতা, ওজন কমে যাচ্ছে'], dx='Type 2 diabetes mellitus', hist='Diabetic for {n} years. Family H/O DM.',
               exam='Foot: pulses present, no ulcer', rx=[_m('Tab. Metformin 500mg', '1+0+1', cont=True), _m('Tab. Glimepiride 2mg', '1+0+0', 'before', cont=True), _m('Tab. Atorvastatin 10mg', '0+0+1', cont=True)],
               adv='মিষ্টি ও ভাত কম খাবেন\nপ্রতিদিন ৩০–৪৫ মিনিট হাঁটবেন\nপায়ের যত্ন নিন, খালি পায়ে হাঁটবেন না\nমাসে একবার সুগার মাপবেন', bp=(138, 128), pulse=82, wt=(78, 73)),
    'htn': dict(w=12, age=(42, 75), chronic='Hypertension', doc=0, tests=['LIPID', 'ECG', 'CREAT', 'RBS'], follow=['LIPID'], visits=(3, 6), gap=(40, 75),
                abn={'tc': (258, 188), 'tg': (196, 142), 'hdl': (36, 43)}, txt={'ECG': {'f': 'Sinus rhythm. LVH by voltage criteria.', 'c': 'Left ventricular hypertrophy.'}},
                cc=['মাথা ব্যথা ও ঘাড় ভার', 'মাথা ঘোরা', 'বুক ধড়ফড় করে'], dx='Essential hypertension', hist='H/O hypertension {n} years, irregular medication.',
                exam='Heart: S1 + S2 normal\nLungs: clear', rx=[_m('Tab. Amlodipine 5mg', '1+0+0', cont=True), _m('Tab. Losartan 50mg', '0+0+1', cont=True), _m('Tab. Rosuvastatin 10mg', '0+0+1', days=30)],
                adv='লবণ ও তেল-চর্বি কম খাবেন\nধূমপান বাদ দিন\nনিয়মিত প্রেসার মাপবেন', bp=(165, 135), pulse=86, wt=(72, 70)),
    'ihd': dict(w=6, age=(48, 76), male=0.8, chronic='Ischaemic heart disease', doc=0, tests=['ECG', 'ECHO', 'LIPID', 'CBC'], follow=['LIPID', 'ECG'], visits=(3, 6), gap=(30, 60),
                abn={'tc': (272, 168), 'tg': (225, 150), 'hdl': (33, 39)},
                txt={'ECG': {'f': 'Sinus rhythm. Q waves in II, III, aVF.', 'c': 'Old inferior wall MI.'}, 'ECHO': {'f': 'Hypokinetic inferior wall. Mild MR. LVEF 45%.', 'c': 'Ischaemic heart disease with mild LV systolic dysfunction.'}},
                cc=['হাঁটলে বুকে চাপ ব্যথা', 'অল্প পরিশ্রমে শ্বাসকষ্ট', 'বুকে ব্যথা বাম হাতে ছড়ায়'], dx='Ischaemic heart disease (stable angina)', hist='Old MI {n} years back. Ex-smoker.',
                exam='Heart: S1 + S2 normal, no murmur\nNo pedal oedema', rx=[_m('Tab. Aspirin 75mg', '0+1+0', cont=True), _m('Tab. Clopidogrel 75mg', '0+1+0', cont=True), _m('Tab. Bisoprolol 2.5mg', '1+0+0', cont=True),
                                                                           _m('Tab. Rosuvastatin 20mg', '0+0+1', cont=True), _m('Nitroglycerin spray', 'SOS', '', note='বুকে ব্যথা হলে জিহ্বার নিচে')],
                adv='ভারী কাজ করবেন না\nবুকে ব্যথা ১৫ মিনিটের বেশি থাকলে সাথে সাথে হাসপাতালে যাবেন\nতেল-চর্বি কম খাবেন', bp=(148, 128), pulse=78, wt=(70, 69)),
    'anc': dict(w=9, age=(19, 34), male=0, chronic='Pregnancy (ANC)', doc=1, tests=['CBC', 'URINE', 'RBS', 'USG', 'TSH'], follow=['CBC', 'USG'], visits=(3, 6), gap=(28, 35),
                abn={'hb': (9.8, 11.2), 'glu': (6.4, 7.4)}, txt={'USG': {'f': 'Single live intrauterine fetus. FHR 146 bpm. Placenta fundo-anterior. Liquor adequate.', 'c': 'Single live intrauterine pregnancy of about {w} weeks.'}},
                cc=['নিয়মিত চেকআপ (গর্ভাবস্থা)', 'বমি বমি ভাব ও দুর্বলতা', 'কোমর ব্যথা'], dx='Pregnancy ({w} weeks), mild anaemia', hist='G2P1. Previous delivery normal.',
                exam='Fundal height corresponds to dates\nFHS present', rx=[_m('Tab. Folic acid 5mg', '0+1+0', cont=True), _m('Tab. Calcium + Vitamin D 500mg', '1+0+1', cont=True), _m('Cap. Ferrous fumarate + Folic acid', '0+0+1', cont=True)],
                adv='আয়রন সমৃদ্ধ খাবার খাবেন (শাক, ডিম, কলিজা)\nভারী কাজ করবেন না\nরক্তপাত বা পানি ভাঙলে সাথে সাথে আসবেন', bp=(110, 118), pulse=88, wt=(54, 61)),
    'gyn': dict(w=5, age=(18, 36), male=0, chronic='PCOS', doc=1, tests=['USG', 'TSH', 'RBS'], follow=['RBS'], visits=(2, 4), gap=(45, 80),
                abn={'glu': (7.6, 6.2)}, txt={'USG': {'f': 'Both ovaries bulky with multiple peripheral follicles.', 'c': 'Polycystic ovaries.'}},
                cc=['অনিয়মিত মাসিক', 'ওজন বেড়ে যাচ্ছে', 'মুখে অবাঞ্ছিত লোম'], dx='Polycystic ovary syndrome', hist='Irregular cycles for {n} years.',
                exam='BMI raised\nAcanthosis present', rx=[_m('Tab. Metformin 500mg', '0+0+1', cont=True), _m('Tab. Drospirenone + Ethinylestradiol', '0+0+1', days=21, note='মাসিকের ৫ম দিন থেকে')],
                adv='ওজন কমানোর চেষ্টা করবেন\nনিয়মিত ব্যায়াম করবেন\nচিনি ও ফাস্টফুড এড়িয়ে চলবেন', bp=(118, 116), pulse=80, wt=(72, 67)),
    'thy': dict(w=6, age=(24, 58), male=0.15, chronic='Hypothyroidism', doc=2, tests=['TSH', 'CBC', 'LIPID'], follow=['TSH'], visits=(3, 6), gap=(45, 75),
                abn={'tsh': (9.8, 2.6), 'tc': (224, 190)}, txt={},
                cc=['ক্লান্তি, ঠান্ডা সহ্য হয় না', 'ওজন বাড়ছে', 'চুল পড়ছে'], dx='Primary hypothyroidism', hist='Hypothyroid for {n} years, on treatment.',
                exam='Thyroid: not enlarged\nSkin dry', rx=[_m('Tab. Levothyroxine 50mcg', '1+0+0', 'empty', cont=True, note='নাস্তার ৩০ মিনিট আগে')],
                adv='ওষুধ প্রতিদিন একই সময়ে খাবেন\n৬–৮ সপ্তাহ পর TSH করাবেন', bp=(120, 118), pulse=66, wt=(64, 61)),
    'ckd': dict(w=4, age=(52, 76), chronic='Chronic kidney disease', doc=2, tests=['CREAT', 'CBC', 'URINE', 'RBS', 'USG'], follow=['CREAT', 'CBC'], visits=(3, 6), gap=(30, 50),
                abn={'cr': (1.8, 3.2), 'hb': (10.6, 9.3), 'glu': (8.5, 8.0)},
                txt={'URINE': {'alb': '++', 'pus': '4–6 /HPF'}, 'USG': {'f': 'Both kidneys reduced in size with raised cortical echogenicity. Poor corticomedullary differentiation.', 'c': 'Bilateral medical renal disease (CKD).'}},
                cc=['পা ও মুখ ফুলে যাওয়া', 'প্রস্রাব কমে গেছে', 'ক্ষুধামন্দা ও বমি ভাব'], dx='Chronic kidney disease (stage 3)', hist='Diabetic & hypertensive for {n} years.',
                exam='Pallor +\nBilateral pitting pedal oedema', rx=[_m('Tab. Amlodipine 10mg', '1+0+0', cont=True), _m('Tab. Furosemide 40mg', '1+0+0', cont=True, note='সকালে'),
                                                                   _m('Tab. Sodium bicarbonate 500mg', '1+0+1', cont=True), _m('Tab. Calcium carbonate 500mg', '1+1+1', 'with', cont=True)],
                adv='লবণ ও পানি মেপে খাবেন (দিনে ১ লিটার)\nব্যথার ওষুধ নিজে খাবেন না\nমাসে একবার ক্রিয়েটিনিন করাবেন', bp=(158, 146), pulse=84, wt=(66, 64)),
    'asthma': dict(w=6, age=(12, 65), chronic='Bronchial asthma', doc=2, tests=['CBC', 'XRAY'], follow=[], visits=(2, 4), gap=(40, 90),
                   abn={'esr': (24, 14), 'wbc': (10.2, 8.4)}, txt={'XRAY': {'f': 'Both lung fields are hyperinflated. No consolidation.', 'c': 'Features suggestive of obstructive airway disease.'}},
                   cc=['শ্বাসকষ্ট, বুকে সাঁই সাঁই শব্দ', 'রাতে কাশি বাড়ে', 'ধুলায় হাঁচি-কাশি'], dx='Bronchial asthma', hist='Asthmatic for {n} years. Dust allergy.',
                   exam='Chest: bilateral rhonchi', rx=[_m('Salbutamol inhaler', 'SOS', '', note='২ পাফ, শ্বাসকষ্ট হলে'), _m('Fluticasone + Salmeterol inhaler', '1+0+1', '', cont=True, note='২ পাফ'), _m('Tab. Montelukast 10mg', '0+0+1', days=30)],
                   adv='ধুলা ও ধোঁয়া এড়িয়ে চলবেন\nইনহেলার সবসময় সাথে রাখবেন\nঠান্ডা পানি খাবেন না', bp=(122, 120), pulse=96, wt=(58, 58), spo2=(94, 98)),
    # walk-ins: one or two visits, a new patient each time
    'fever': dict(w=18, walk=True, age=(6, 62), chronic='', doc=2, tests=['CBC', 'URINE'], follow=['CBC'], visits=(1, 2), gap=(3, 6),
                  abn={'wbc': (13.8, 8.2), 'esr': (42, 20)}, txt={},
                  cc=['জ্বর ৩ দিন, শরীর ব্যথা', 'জ্বর ও মাথা ব্যথা', 'জ্বর, গায়ে র‍্যাশ'], dx='Viral fever', hist='', exam='Temp raised\nThroat congested',
                  rx=[_m('Tab. Paracetamol 500mg', '1+1+1', days=5, note='জ্বর থাকলে'), _m('ORS (saline)', 'SOS', '', days=3, note='প্রতিবার পাতলা পায়খানার পর')],
                  adv='প্রচুর পানি ও তরল খাবার খাবেন\nপূর্ণ বিশ্রাম নিন\nরক্তপাত, পেটে ব্যথা বা বমি হলে সাথে সাথে আসবেন', bp=(112, 116), pulse=102, wt=(60, 60), temp=(102.2, 99.0)),
    'gastric': dict(w=8, walk=True, age=(18, 60), chronic='', doc=2, tests=['USG', 'CBC'], follow=[], visits=(1, 2), gap=(14, 21),
                    abn={}, txt={'USG': {'f': 'Liver mildly enlarged with increased echogenicity. Gall bladder, pancreas, spleen and kidneys normal.', 'c': 'Fatty liver (Grade I).'}},
                    cc=['পেটে জ্বালাপোড়া ও ব্যথা', 'টক ঢেকুর, পেট ফাঁপা', 'খাবারের পর বুক জ্বালা'], dx='Gastritis (APD); fatty liver', hist='', exam='Epigastric tenderness +',
                    rx=[_m('Cap. Esomeprazole 20mg', '1+0+1', 'before', days=30), _m('Tab. Domperidone 10mg', '1+1+1', 'before', days=14), _m('Antacid suspension', '1+1+1', days=14, note='২ চামচ করে')],
                    adv='ঝাল, তেল ও ভাজা খাবার এড়িয়ে চলুন\nসময়মতো খাবার খাবেন\nরাতে খাওয়ার পর সাথে সাথে শোবেন না', bp=(120, 118), pulse=80, wt=(66, 66)),
    'child': dict(w=7, walk=True, age=(1, 12), chronic='', doc=2, tests=['CBC', 'URINE'], follow=[], visits=(1, 2), gap=(5, 10),
                  abn={'hb': (10.6, 11.4), 'wbc': (12.4, 8.6)}, txt={},
                  cc=['জ্বর ও সর্দি-কাশি', 'পাতলা পায়খানা', 'খাবারে অরুচি'], dx='Upper respiratory tract infection', hist='', exam='Throat congested\nChest: clear',
                  rx=[_m('Syp. Paracetamol 120mg/5ml', '1+1+1', days=3, note='১ চামচ করে, জ্বর থাকলে'), _m('Syp. Amoxicillin 125mg/5ml', '1+1+1', days=7, note='১ চামচ করে'), _m('Syp. Zinc', '0+0+1', days=10, note='১ চামচ')],
                  adv='শিশুকে বেশি করে পানি ও তরল খাবার দিন\nজ্বর ১০২°F এর বেশি হলে মাথা ধুয়ে দিন', bp=None, pulse=110, wt=(18, 18), temp=(101.4, 98.8)),
    'checkup': dict(w=12, walk=True, nocons=True, age=(25, 65), chronic='', doc=0, tests=['CBC', 'LIPID', 'RBS', 'CREAT', 'URINE', 'TSH', 'XRAY', 'USG', 'ECG'], follow=[], visits=(1, 1), gap=(1, 1), abn={}, txt={}),
}
DEC = {'cr': 2, 'tsh': 2, 'hb': 1, 'glu': 1, 'hba1c': 1, 'wbc': 1}


def _fmt(v, k):
    return ('%.*f' % (DEC.get(k, 0), v)).rstrip('0').rstrip('.') if DEC.get(k) else str(int(round(v)))


def rich(c, T, day, now, day_ms, spec_of):
    """A year of made-up activity for the demo centre, so every screen and report has something to show: patients of many kinds,
    lab reports with results (abnormal ones, a few critical, repeat patients whose values change over the visits), finished
    prescriptions with vitals and next-visit dates, money in and out, pharmacy sales and home collections. Nothing here is real."""
    import datetime
    import random
    R = random.Random(2026)
    ex = c.execute
    meta = lambda k, d='0': (ex('SELECT v FROM meta WHERE tenant_id=? AND k=?', (T, k)).fetchone() or [d])[0]

    def set_meta(k, v):
        if ex('SELECT 1 FROM meta WHERE tenant_id=? AND k=?', (T, k)).fetchone():
            ex('UPDATE meta SET v=? WHERE tenant_id=? AND k=?', (str(v), T, k))
        else:
            ex('INSERT INTO meta (tenant_id,k,v) VALUES (?,?,?)', (T, k, str(v)))
    docs = ex('SELECT id, name, fee FROM doctor WHERE tenant_id=? AND active=1 ORDER BY id LIMIT 3', (T,)).fetchall()
    if len(docs) < 3:
        return
    uid = lambda role: ex('SELECT id, name FROM user WHERE tenant_id=? AND role=? AND active=1 ORDER BY id LIMIT 1', (T, role)).fetchone()
    lab, cons = uid('lab'), uid('cons')
    lab_id, cons_id, cons_name = lab and lab['id'], cons and cons['id'], cons['name'] if cons else 'Consultant'
    tests = {r['code']: r['price'] for r in ex('SELECT code, price FROM test WHERE tenant_id=? AND active=1', (T,))}
    sample = {r['code']: r['sample'] for r in ex('SELECT code, sample FROM test WHERE tenant_id=?', (T,))}
    params = {}
    for p in ex('SELECT * FROM test_param WHERE tenant_id=? ORDER BY sort', (T,)):
        params.setdefault(p['code'], []).append(p)
    d0 = datetime.date.fromisoformat(day)
    iso = lambda back: (d0 - datetime.timedelta(days=back)).isoformat()
    at_of = lambda back, h, m=0: day_ms(iso(back)) + (h * 60 + m) * 60000
    grow = lambda back: 0.68 + 0.32 * (1 - back / 365)                       # the centre is busier now than a year ago
    week = lambda back: {4: 0.55, 5: 1.15}.get((d0 - datetime.timedelta(days=back)).weekday(), 1.0)   # quiet Friday, busy Saturday

    for name, gen, qty, price, low in RICH_MEDICINES:
        if not ex('SELECT 1 FROM medicine WHERE tenant_id=? AND name=?', (T, name)).fetchone():
            ex('INSERT INTO medicine (tenant_id,name,qty,price,low,generic) VALUES (?,?,?,?,?,?)', (T, name, qty, price, low, gen))

    def person(kind, age=None):
        k = KINDS[kind]
        age = age if age is not None else R.randint(*k['age'])
        male = R.random() < k.get('male', 0.5)
        if age < 13:
            name = R.choice(KIDS_M if male else KIDS_F) + ' ' + R.choice(LAST_M if male else LAST_F[1:])
        else:
            name = R.choice(FIRST_M) + ' ' + R.choice(LAST_M) if male else R.choice(FIRST_F) + ' ' + R.choice(LAST_F)
        return {'name': name, 'age': age, 'sex': 'm' if male else 'f', 'mobile': '01%d%08d' % (R.choice([3, 5, 6, 7, 8, 9]), R.randrange(10 ** 8)),
                'address': R.choice(AREAS), 'blood': R.choice(BLOODS), 'allergies': R.choice(ALLERGIES) if R.random() < 0.1 else '', 'chronic': k['chronic'], 'kind': kind}

    # 1. who comes when: long-term patients come back every month or two; walk-ins are new faces every day
    visits = []      # (back, hour, minute, person, visit no, of how many)
    longterm = [k for k, v in KINDS.items() if not v.get('walk')]
    for _ in range(170):
        kind = R.choices(longterm, [KINDS[k]['w'] for k in longterm])[0]
        k, p = KINDS[kind], None
        p = person(kind)
        back, n, plan = R.randint(25, 362), R.randint(*k['visits']), []
        while back >= 1 and len(plan) < n:
            plan.append(back)
            back -= R.randint(*k['gap'])
        for i, b in enumerate(plan):
            visits.append((b, R.randint(9, 19), R.randint(0, 59), p, i, len(plan)))
    walk = [k for k, v in KINDS.items() if v.get('walk')]
    for back in range(1, 366):
        for _ in range(max(1, round(R.uniform(4, 8) * grow(back) * week(back)))):
            kind = R.choices(walk, [KINDS[k]['w'] for k in walk])[0]
            k, p = KINDS[kind], person(kind)
            n = R.randint(*k['visits'])
            for i in range(n):
                b = back - i * R.randint(*k['gap'])
                if b >= 1:
                    visits.append((b, R.randint(8, 20), R.randint(0, 59), p, i, n))
    visits.sort(key=lambda v: (-v[0], v[1], v[2]))

    # 2. patients, oldest first, so the newest registration has the highest number
    seq = int(meta('pat_seq'))
    for b, h, mi, p, i, n in visits:
        if 'id' not in p:
            seq += 1
            p['id'] = ex('INSERT INTO patient (tenant_id,code,name,age,sex,mobile,created_at,address,blood,allergies,chronic) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
                         (T, 'PAT-%06d' % seq, p['name'], p['age'], p['sex'], p['mobile'], at_of(b, h, mi), p['address'], p['blood'], p['allergies'], p['chronic'])).lastrowid
    dx_n = int(meta('dx_seq'))
    serial_no = {}
    for r in ex('SELECT doctor_id, day, max(no) n FROM serial WHERE tenant_id=? AND day>=? GROUP BY doctor_id, day', (T, iso(400))):
        serial_no[(r['doctor_id'], r['day'])] = r['n']

    def next_serial(did, d, name, pid, at):
        serial_no[(did, d)] = serial_no.get((did, d), 0) + 1
        return ex('INSERT INTO serial (tenant_id,doctor_id,day,no,patient_id,name,at) VALUES (?,?,?,?,?,?,?)', (T, did, d, serial_no[(did, d)], pid, name, at)).lastrowid

    def results(code, p, k, t, crit_plt=None):
        """One test's values: normal from the reference range, or the patient's own course for their illness."""
        out, txt = {}, k.get('txt', {}).get(code, {})
        for q in params.get(code, []):
            if q['calc']:
                continue
            if q['type'] == 'text':
                out[q['k']] = txt.get(q['k'], q['def']).replace('{w}', str(p.get('weeks', 20)))
                continue
            if q['k'] in k.get('abn', {}) or (crit_plt and q['k'] == 'plt'):
                a, b = (crit_plt, crit_plt) if crit_plt and q['k'] == 'plt' else k['abn'][q['k']]
                v = (a + (b - a) * t) * R.uniform(0.95, 1.05)
            else:
                lo, hi = (q['lo_f'], q['hi_f']) if p['sex'] == 'f' and q['lo_f'] is not None else (q['lo_m'], q['hi_m'])
                if lo is None or hi is None:
                    continue
                v = hi * R.uniform(0.55, 0.9) if not lo else lo + (hi - lo) * R.uniform(0.2, 0.8)
            out[q['k']] = _fmt(v, q['k'])
        if code == 'LIPID' and all(out.get(x) for x in ('tc', 'hdl', 'tg')):
            out['ldl'] = ('%.1f' % (float(out['tc']) - float(out['hdl']) - float(out['tg']) / 5)).rstrip('0').rstrip('.')
        return out

    def order(p, codes, at, ref, state, vals=None):
        """A test invoice with its samples. state: pending, collected, entered, verified or delivered."""
        nonlocal dx_n
        codes = [x for x in dict.fromkeys(codes) if x in tests]
        if not codes:
            return None
        dx_n += 1
        dx = 'D-%04d' % dx_n
        amount = sum(tests[x] for x in codes)
        disc = round(amount * 0.1 / 10) * 10 if amount >= 2000 and R.random() < 0.4 else 0
        net = amount - disc
        paid = net if state == 'delivered' or (state == 'verified' and R.random() < 0.7) or R.random() < 0.6 else (net // 2 // 100 * 100)   # dues only on reports not yet handed over
        d = (datetime.datetime.fromtimestamp(at / 1000, datetime.timezone.utc) + datetime.timedelta(hours=6)).date().isoformat()
        iid = ex('INSERT INTO invoice (tenant_id,patient_id,patient,it_en,it_bn,amount,received,dx_id,at) VALUES (?,?,?,?,?,?,?,?,?)',
                 (T, p['id'], p['name'], 'Diagnostics: ' + ', '.join(codes), 'ডায়াগনস্টিক: ' + ', '.join(codes), net, paid, dx, at)).lastrowid
        if paid:
            ex('INSERT INTO payment (tenant_id,invoice_id,amount,day,at) VALUES (?,?,?,?,?)', (T, iid, paid, d, at))
        ver_at = at + R.randint(90, 600) * 60000
        done = state in ('verified', 'delivered')
        ex('INSERT INTO dx_order (id,tenant_id,invoice_id,patient_id,patient,age,sex,mobile,ref,discount,at,token,delivered_to,delivered_at,prints) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
           (dx, T, iid, p['id'], p['name'], p['age'], p['sex'], p['mobile'], ref, disc, at, secrets.token_urlsafe(18),
            (p['name'] if R.random() < 0.8 else 'Relative') if state == 'delivered' else None, ver_at + R.randint(60, 1440) * 60000 if state == 'delivered' else None, 1 if state == 'delivered' else 0))
        for i, code in enumerate(codes):
            st = 'pending' if state == 'pending' and sample.get(code) else 'collected'
            entered = state in ('entered', 'verified', 'delivered')
            val = (vals or {}).get(code, {}) if entered else {}
            ex('INSERT INTO dx_item (bc,tenant_id,order_id,code,st,val,entered,verified,entered_by,verified_by,verified_name,spec,verified_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
               ('%04d%02d' % (dx_n, i + 1), T, dx, code, st, json.dumps(val, ensure_ascii=False), int(entered), int(done), lab_id if entered else None,
                cons_id if done else None, cons_name if done else '', spec_of(code), (ver_at if code not in ('ECG', 'XRAY') else at + R.randint(25, 80) * 60000) if done else None))
        return dx, iid

    def lab_alert(at, dx, code, p, k, name, unit, v, lo, hi, note):
        ex('INSERT INTO lab_alert (tenant_id,at,kind,order_id,bc,code,patient,detail,note,by_name) VALUES (?,?,?,?,?,?,?,?,?,?)',
           (T, at, 'critical', dx, '%04d01' % int(dx[2:]), code, p['name'], json.dumps([{'k': k, 'name': name, 'unit': unit, 'v': v, 'lo': lo, 'hi': hi, 'high': hi is not None and v > hi}]), note, cons_name))

    # 3. each visit: the doctor's serial, a finished prescription with vitals, and the tests asked for
    seen = {}
    for b, h, mi, p, i, n in visits:
        k, d, at = KINDS[p['kind']], iso(b), at_of(b, h, mi)
        t = i / (n - 1) if n > 1 else 0
        p['weeks'] = 12 + 5 * i
        doc = docs[k['doc']]
        crit_plt = None
        dx_text = k.get('dx', '').replace('{w}', str(p['weeks']))
        if p['kind'] == 'fever' and i == 0 and R.random() < 0.3:          # dengue season: low platelets, now and then dangerously low
            p['dengue'] = True
            crit_plt = R.uniform(15, 19) if R.random() < 0.08 else R.uniform(48, 120)
        if p.get('dengue'):
            dx_text = 'Dengue fever'
            crit_plt = crit_plt or R.uniform(130, 190)
        if not k.get('nocons'):
            sid = next_serial(doc['id'], d, p['name'], p['id'], at)
            seen[(doc['id'], d)] = seen.get((doc['id'], d), 0) + 1
            bp = None
            if k.get('bp'):
                sys_ = round(k['bp'][0] + (k['bp'][1] - k['bp'][0]) * t + R.randint(-6, 6))
                bp = (sys_, round(sys_ * R.uniform(0.6, 0.66)))
            wt = round(k['wt'][0] + (k['wt'][1] - k['wt'][0]) * t + R.uniform(-1, 1), 1) if p['age'] >= 13 else round(8 + p['age'] * 2.4, 1)
            pulse = k['pulse'] + R.randint(-6, 8)
            temp = round(k['temp'][0] + (k['temp'][1] - k['temp'][0]) * t + R.uniform(-0.4, 0.4), 1) if k.get('temp') else round(R.uniform(97.8, 98.6), 1)
            spo2 = round(k['spo2'][0] + (k['spo2'][1] - k['spo2'][0]) * t) if k.get('spo2') else R.randint(97, 99)
            ex('INSERT INTO vitals (tenant_id,patient_id,at,by_name,bp_sys,bp_dia,pulse,temp,weight,height,spo2) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
               (T, p['id'], at - 600000, 'Nurse Shapla', bp and bp[0], bp and bp[1], pulse, temp, wt, None, spo2))
            vit = {'pulse': str(pulse), 'weight': _fmt(wt, 'hb'), 'temp': _fmt(temp, 'hb')}
            if bp:
                vit['bp'] = '%d/%d' % bp
            if k.get('spo2'):
                vit['spo2'] = str(spo2)
            last = i == n - 1
            fu = d0 - datetime.timedelta(days=b) + datetime.timedelta(days=R.randint(*k['gap']))
            if last and not k.get('walk'):
                fu = d0 + datetime.timedelta(days=R.choice([0, 0, 1, 2, 3, 5, 7, 10, 14, -2, -5]))   # some are due today, a few have missed it
            want = k['tests'] if i == 0 else k['follow']
            ex('INSERT INTO consult (tenant_id,patient_id,doctor_id,serial_id,day,at,status,complaint,exam,diagnosis,advice,rx,invest,followup_day,finalized_at,finalized_by,history,vitals,lang,dispensed_at,dispensed_by) '
               "VALUES (?,?,?,?,?,?,'final',?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
               (T, p['id'], doc['id'], sid, d, at, R.choice(k['cc']) + (' ' + R.choice(['২ দিন', '৩ দিন', '১ সপ্তাহ', '২ সপ্তাহ']) if k.get('walk') else ''), k['exam'], dx_text, k['adv'],
                json.dumps(k['rx'], ensure_ascii=False), '\n'.join(want), fu.isoformat() if (not k.get('walk') or (i < n - 1)) else None, at + R.randint(6, 15) * 60000, doc['name'],
                k['hist'].replace('{n}', str(R.randint(2, 12))), json.dumps(vit), 'en' if R.random() < 0.15 else 'bn',
                *((at + 30 * 60000, 'Pharmacist') if R.random() < 0.35 else (None, ''))))
            ref = doc['name']
        else:
            want = R.sample(k['tests'], R.randint(3, 6))
            ref = 'Self'
        if want:
            vals = {code: results(code, p, k, t, crit_plt if code == 'CBC' else None) for code in want}
            if p['kind'] == 'checkup' and R.random() < 0.25:            # a check-up now and then finds something
                if 'RBS' in vals:
                    vals['RBS']['glu'] = _fmt(R.uniform(8.5, 12.5), 'glu')
                if 'LIPID' in vals:
                    vals['LIPID'].update(tc=str(R.randint(215, 260)), tg=str(R.randint(160, 240)))
                    lp = vals['LIPID']
                    lp['ldl'] = ('%.1f' % (float(lp['tc']) - float(lp['hdl']) - float(lp['tg']) / 5)).rstrip('0').rstrip('.')
            state = 'delivered' if b > 1 or R.random() < 0.5 else 'verified'
            if b <= 3 and R.random() < 0.04:
                state = 'verified'
            r = order(p, want, at + R.randint(15, 40) * 60000, ref, state, vals)
            if r and crit_plt and crit_plt < 20:
                lab_alert(at + 5 * 3600000, r[0], 'CBC', p, 'plt', 'Platelet count', '×10⁹/L', round(crit_plt), 20, 1000, f"Told {doc['name']} by phone; patient admitted")

    # 4. the rest of each day's queue (patients seen without anything else recorded) and each doctor's fees for the day
    shares = (0.38, 0.24, 0.38)
    have_days = set()
    for r in ex("SELECT y.day FROM payment y JOIN invoice i ON i.id=y.invoice_id WHERE i.tenant_id=? AND i.patient='Day total'", (T,)):
        have_days.add(r['day'])
    for back in range(1, 366):
        d = iso(back)
        if d in have_days:          # the first demo days already carry a day total
            continue
        want = round(R.uniform(36, 58) * grow(back) * week(back))
        for j, doc in enumerate(docs):
            mine = round(want * shares[j])
            while serial_no.get((doc['id'], d), 0) < mine:
                next_serial(doc['id'], d, R.choice(FIRST_M) + ' ' + R.choice(LAST_M) if R.random() < 0.5 else R.choice(FIRST_F) + ' ' + R.choice(LAST_F), None, at_of(back, R.randint(9, 20), R.randint(0, 59)))
            cnt = serial_no.get((doc['id'], d), 0)
            if cnt:
                at = at_of(back, 21, 30)
                amt = cnt * doc['fee'] - R.randint(0, 2) * doc['fee'] // 2
                iid = ex('INSERT INTO invoice (tenant_id,patient,it_en,it_bn,amount,received,at) VALUES (?,?,?,?,?,?,?)',
                         (T, 'Doctor fees', f"Consultation fees – {doc['name']} ({cnt} patients)", f"ভিজিট ফি – {doc['name']} ({cnt} জন)", amt, amt, at)).lastrowid
                ex('INSERT INTO payment (tenant_id,invoice_id,amount,day,at) VALUES (?,?,?,?,?)', (T, iid, amt, d, at))

    # 5. pharmacy counter and the centre's spending
    for back in range(0, 366):
        d = iso(back)
        for _ in range(round(R.uniform(10, 24) * grow(back) * week(back) * (0.4 if back == 0 else 1))):
            ex('INSERT INTO sale (tenant_id,total,day,at) VALUES (?,?,?,?)', (T, R.choice([40, 60, 85, 120, 150, 210, 280, 340, 450, 520, 780, 1150]), d, at_of(back, R.randint(9, 20), R.randint(0, 59))))
        dd = d0 - datetime.timedelta(days=back)
        spend = [('Tea & refreshment', R.randint(150, 600), '')]
        if dd.day == 1:
            spend.append(('Staff salary', 285000, '14 staff'))
        if dd.day == 5:
            spend.append(('Rent', 90000, 'Akran Shopping Center, 2nd floor'))
        if dd.day == 10:
            spend.append(('Electricity bill', R.randint(18000, 27000), 'DESCO'))
        if dd.day == 12:
            spend.append(('Internet & phone', 3500, ''))
        if back % 4 == 0:
            spend.append(('Lab reagents', R.randint(6000, 18000), R.choice(['CBC reagent pack', 'Biochemistry kits', 'Urine strips & slides', 'TSH kit'])))
        if dd.weekday() == 5:
            spend.append(('Cleaning & laundry', R.randint(1500, 3200), ''))
            spend.append(('X-ray film & ECG paper', R.randint(3000, 6500), ''))
        if R.random() < 0.03:
            spend.append(('Equipment maintenance', R.randint(5000, 25000), R.choice(['Analyser service', 'AC repair', 'Generator servicing', 'Printer repair'])))
        for head, amt, note_ in spend:
            ex('INSERT INTO expense (tenant_id,day,at,head,amount,note,by_name) VALUES (?,?,?,?,?,?,?)', (T, d, at_of(back, R.randint(10, 19)), head, amt, note_, 'Reception Manager'))

    # 6. today's lab work in every stage, so each lab screen has something to do
    for j, state in enumerate(('pending', 'pending', 'pending', 'collected', 'collected', 'entered', 'entered', 'verified', 'delivered', 'pending', 'collected')):
        kind = R.choice(['fever', 'checkup', 'gastric', 'child', 'fever'])
        p = person(kind)
        seq += 1
        at = now - (11 - j) * 25 * 60000
        p['id'] = ex('INSERT INTO patient (tenant_id,code,name,age,sex,mobile,created_at,address,blood,allergies,chronic) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
                     (T, 'PAT-%06d' % seq, p['name'], p['age'], p['sex'], p['mobile'], at, p['address'], p['blood'], p['allergies'], '')).lastrowid
        k = KINDS[kind]
        want = R.sample(k['tests'], min(len(k['tests']), R.randint(2, 4)))
        order(p, want, at, R.choice([docs[2]['name'], docs[0]['name'], 'Self']), state, {code: results(code, p, k, 0) for code in want})

    # 7. home sample collection requests
    hs = int(meta('home_seq'))
    for back, slot, status in ((-1, 'morning', 'new'), (-1, 'evening', 'new'), (0, 'morning', 'assigned'), (0, 'noon', 'new'), (0, 'evening', 'assigned'),
                               (1, 'morning', 'collected'), (1, 'noon', 'collected'), (2, 'evening', 'cancelled'), (3, 'morning', 'collected'), (5, 'noon', 'collected')):
        p = person(R.choice(['dm', 'htn', 'checkup', 'ckd']))
        hs += 1
        d = (d0 + datetime.timedelta(days=-back)).isoformat()
        ex('INSERT INTO home_visit (tenant_id,ref,at,name,mobile,address,area,day,slot,tests,note,status,staff,by_name,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
           (T, 'H-%04d' % hs, now - max(back, 0) * 86400000 - 3 * 3600000, p['name'], '88' + p['mobile'], f"House {R.randint(2, 90)}, Road {R.randint(1, 14)}", p['address'], d, slot,
            json.dumps(R.sample(['CBC', 'RBS', 'LIPID', 'CREAT', 'HBA1C', 'TSH'], 3)), R.choice(['', 'Elderly patient, cannot walk', 'Call before coming']), status,
            'Rafiq (phlebotomist)' if status in ('assigned', 'collected') else '', 'Reception Manager' if status != 'new' else '', now if status != 'new' else None))
    set_meta('pat_seq', seq)
    set_meta('dx_seq', dx_n)
    set_meta('home_seq', hs)
