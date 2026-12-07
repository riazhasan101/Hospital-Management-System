"""Well-known risky medicine pairs, matched by generic name.

A warning only: the doctor decides. The list is short on purpose and covers pairs that standard references
(BNF, FDA labels) mark as serious or that come up often in general practice in Bangladesh. It never suggests
another medicine.
"""
import re

NSAID = ('ibuprofen', 'diclofenac', 'naproxen', 'aceclofenac', 'ketorolac', 'etoricoxib', 'mefenamic', 'indomethacin',
         'piroxicam', 'celecoxib', 'ketoprofen', 'tenoxicam', 'lornoxicam', 'meloxicam', 'nimesulide')
ASPIRIN = ('aspirin', 'acetylsalicylic')
ANTICOAG = ('warfarin', 'rivaroxaban', 'apixaban', 'dabigatran', 'acenocoumarol', 'edoxaban')
ANTIPLATELET = ('clopidogrel', 'ticagrelor', 'prasugrel')
ACEI = ('enalapril', 'lisinopril', 'ramipril', 'captopril', 'perindopril', 'fosinopril')
ARB = ('losartan', 'valsartan', 'telmisartan', 'olmesartan', 'irbesartan', 'candesartan', 'azilsartan')
K_UP = ('spironolactone', 'eplerenone', 'amiloride', 'potassium chloride', 'triamterene')
STRONG_3A4 = ('clarithromycin', 'erythromycin', 'ketoconazole', 'itraconazole', 'voriconazole', 'ritonavir')
STATIN_3A4 = ('simvastatin', 'lovastatin')
SSRI = ('fluoxetine', 'sertraline', 'escitalopram', 'citalopram', 'paroxetine', 'fluvoxamine', 'venlafaxine', 'duloxetine')
OPIOID = ('tramadol', 'codeine', 'morphine', 'tapentadol', 'pethidine', 'oxycodone', 'nalbuphine', 'buprenorphine')
BENZO = ('clonazepam', 'diazepam', 'alprazolam', 'lorazepam', 'midazolam', 'bromazepam', 'chlordiazepoxide', 'zolpidem')
QT = ('azithromycin', 'clarithromycin', 'erythromycin', 'levofloxacin', 'moxifloxacin', 'domperidone', 'ondansetron',
      'haloperidol', 'amiodarone', 'citalopram', 'escitalopram', 'hydroxychloroquine', 'chloroquine')
PDE5 = ('sildenafil', 'tadalafil', 'vardenafil')
NITRATE = ('nitroglycerin', 'glyceryl trinitrate', 'isosorbide', 'nicorandil')
QUINOLONE = ('ciprofloxacin', 'levofloxacin', 'moxifloxacin', 'ofloxacin', 'norfloxacin')
TETRACYCLINE = ('doxycycline', 'tetracycline', 'minocycline')
CATION = ('calcium', 'antacid', 'aluminium', 'aluminum', 'magnesium hydroxide', 'ferrous', 'iron', 'zinc', 'sucralfate')
BETA = ('atenolol', 'bisoprolol', 'metoprolol', 'propranolol', 'carvedilol', 'nebivolol')
RATE_CCB = ('verapamil', 'diltiazem')
WARFARIN_UP = ('metronidazole', 'fluconazole', 'cotrimoxazole', 'co-trimoxazole', 'sulfamethoxazole', 'ciprofloxacin',
               'clarithromycin', 'erythromycin', 'amiodarone')
SULFONYLUREA = ('glimepiride', 'gliclazide', 'glibenclamide', 'glipizide')
TRIMETHOPRIM = ('trimethoprim', 'cotrimoxazole', 'co-trimoxazole')

# (group A, group B, severity, English, Bangla). Severity: 'major' = avoid or watch closely; 'moderate' = take care.
RULES = (
    (NSAID, ANTICOAG, 'major', 'Bleeding risk', 'রক্তক্ষরণের ঝুঁকি'),
    (ASPIRIN, ANTICOAG, 'major', 'Bleeding risk', 'রক্তক্ষরণের ঝুঁকি'),
    (ANTIPLATELET, ANTICOAG, 'major', 'Bleeding risk', 'রক্তক্ষরণের ঝুঁকি'),
    (('warfarin', 'acenocoumarol'), WARFARIN_UP, 'major', 'Raises INR: bleeding risk; check INR', 'INR বাড়ে: রক্তক্ষরণের ঝুঁকি; INR দেখুন'),
    (('clopidogrel',), ('omeprazole', 'esomeprazole'), 'moderate', 'Weaker clopidogrel effect', 'ক্লোপিডোগ্রেলের কাজ কমে যায়'),
    (NSAID, ASPIRIN, 'moderate', 'Stomach bleeding; may blunt aspirin\'s heart protection', 'পাকস্থলীতে রক্তক্ষরণ; অ্যাসপিরিনের কাজ কমতে পারে'),
    (NSAID, ACEI + ARB, 'moderate', 'Kidney strain and higher BP', 'কিডনির ক্ষতি ও প্রেসার বাড়তে পারে'),
    (ACEI, ARB, 'major', 'Double RAS block: kidney injury, high potassium', 'দ্বিগুণ RAS ব্লক: কিডনির ক্ষতি, পটাশিয়াম বাড়ে'),
    (K_UP, ACEI + ARB, 'major', 'High potassium', 'পটাশিয়াম বেড়ে যায়'),
    (STATIN_3A4, STRONG_3A4, 'major', 'Muscle damage (myopathy)', 'মাংসপেশির ক্ষতি (মায়োপ্যাথি)'),
    (('atorvastatin',), STRONG_3A4, 'moderate', 'Muscle damage at high doses', 'বেশি ডোজে মাংসপেশির ক্ষতি'),
    (('colchicine',), STRONG_3A4, 'major', 'Colchicine toxicity', 'কোলচিসিনের বিষক্রিয়া'),
    (('domperidone',), STRONG_3A4, 'major', 'Heart rhythm (QT) risk', 'হৃদস্পন্দনের ঝুঁকি (QT)'),
    (SSRI, OPIOID, 'major', 'Serotonin syndrome, fits', 'সেরোটোনিন সিনড্রোম, খিঁচুনি'),
    (SSRI, NSAID + ASPIRIN, 'moderate', 'Stomach bleeding', 'পাকস্থলীতে রক্তক্ষরণ'),
    (BENZO, OPIOID, 'major', 'Breathing slows, heavy sedation', 'শ্বাস ধীর হয়, অতিরিক্ত ঘুম'),
    (PDE5, NITRATE, 'major', 'Severe low BP', 'প্রেসার অনেক কমে যায়'),
    (BETA, RATE_CCB, 'major', 'Slow heart, heart block', 'হৃদস্পন্দন খুব ধীর, হার্ট ব্লক'),
    (('digoxin',), ('amiodarone', 'verapamil', 'clarithromycin'), 'major', 'Digoxin level rises', 'ডিগক্সিনের মাত্রা বাড়ে'),
    (('theophylline', 'aminophylline'), ('ciprofloxacin', 'clarithromycin', 'erythromycin'), 'major', 'Theophylline level rises', 'থিওফাইলিনের মাত্রা বাড়ে'),
    (('methotrexate',), TRIMETHOPRIM, 'major', 'Methotrexate toxicity (blood counts)', 'মেথোট্রেক্সেটের বিষক্রিয়া'),
    (('methotrexate',), NSAID, 'moderate', 'Methotrexate level rises', 'মেথোট্রেক্সেটের মাত্রা বাড়ে'),
    (('allopurinol',), ('azathioprine', 'mercaptopurine'), 'major', 'Bone-marrow toxicity', 'অস্থিমজ্জার ক্ষতি'),
    (SULFONYLUREA, ('fluconazole', 'clarithromycin', 'cotrimoxazole', 'co-trimoxazole'), 'moderate', 'Low blood sugar', 'সুগার কমে যেতে পারে'),
    (QUINOLONE + TETRACYCLINE, CATION, 'moderate', 'Absorption falls: keep 2 hours apart', 'শোষণ কমে: ২ ঘণ্টা ব্যবধানে দিন'),
    (('levothyroxine', 'thyroxine'), CATION, 'moderate', 'Absorption falls: keep 4 hours apart', 'শোষণ কমে: ৪ ঘণ্টা ব্যবধানে দিন'),
    (QT, QT, 'moderate', 'Both prolong QT: heart rhythm risk', 'দুটোই QT বাড়ায়: হৃদস্পন্দনের ঝুঁকি'),
    (NSAID, NSAID, 'moderate', 'Two NSAID painkillers', 'দুটি NSAID ব্যথানাশক একসাথে'),
)

FORM = re.compile(r'^(tab|cap|syr|susp|inj|drops?|oint|cream|gel|inh|sach|supp)\.?\s+', re.I)


def _has(text, group):
    return any(re.search(r'(?<![a-z])' + re.escape(w), text) for w in group)


def check(rx, generics):
    """rx: list of medicine names. generics: {lower name: lower generic}. Returns warnings, each pair once."""
    meds = []
    for name in rx:
        name = (name or '').strip()
        if name:
            meds.append((name, (FORM.sub('', name.lower()) + ' ' + generics.get(name.lower(), '')).strip()))
    found = {}

    def add(a, b, sev, en, bn):
        key = tuple(sorted((a, b)))
        if key not in found or (sev == 'major' and found[key]['sev'] != 'major'):
            found[key] = {'a': key[0], 'b': key[1], 'sev': sev, 'en': en, 'bn': bn}

    for i, (na, ta) in enumerate(meds):
        for j, (nb, tb) in enumerate(meds):
            if i == j:
                continue
            ga, gb = generics.get(na.lower()), generics.get(nb.lower())
            if i < j and ga and ga == gb:
                add(na, nb, 'major', 'Same medicine twice (same generic)', 'একই ওষুধ দুবার (একই জেনেরিক)')
            for A, B, sev, en, bn in RULES:
                if _has(ta, A) and _has(tb, B):
                    add(na, nb, sev, en, bn)
    return sorted(found.values(), key=lambda w: w['sev'] != 'major')
