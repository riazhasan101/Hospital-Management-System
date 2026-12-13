"""Run: cd api && python -m pytest -q   (uses a throwaway database)"""
import os
import sqlite3
import sys
import tempfile

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
os.environ['NIROG_DB'] = os.path.join(tempfile.mkdtemp(), 'test.db')
os.environ['NIROG_DEMO'] = '1'
os.environ['NIROG_SMS_WORKER'] = '0'
os.environ['NIROG_RICH_DEMO'] = '0'
import app as nirog  # noqa: E402


@pytest.fixture()
def fresh():
    nirog.init_db(reset=True)
    nirog.fails.clear()


def client(username=None):
    c = nirog.app.test_client()
    if username:
        assert c.post('/api/login', json={'username': username, 'password': 'demo1234'}).status_code == 200
    return c


def act(c, action, **args):
    return c.post(f"/api/act/{action}", json=args)


def state(c):
    return c.get('/api/state').get_json()


def test_login_required_and_wrong_password(fresh):
    assert client().get('/api/state').status_code == 401
    assert client().post('/api/login', json={'username': 'admin', 'password': 'nope'}).status_code == 401
    assert client().post('/api/act/next', json={'doc': 1}).status_code == 401


def test_roles_are_enforced_on_the_server(fresh):
    """AR-1: hiding a button is not enough."""
    lab, mgr, asst, pat = client('lab'), client('manager'), client('assistant'), client('patient')
    assert act(lab, 'pay', id=1).status_code == 403
    assert act(lab, 'next', doc=1).status_code == 403
    assert act(mgr, 'dxResult', id='D-0001', bc='000101', val={}).status_code == 403
    assert act(mgr, 'approvePriority', id=1, ok=True, pin='1234').status_code == 403
    assert act(asst, 'next', doc=2).status_code == 403          # not this assistant's doctor
    assert act(asst, 'late', doc=1, minutes=30).status_code == 403
    assert act(pat, 'book', doc=1, name='x').status_code == 403
    s = state(lab)
    assert 'inv' not in s and 'aud' not in s and 'beds' not in s and 'users' not in s
    s = state(pat)
    assert 'dx' not in s and 'inv' not in s and 'tests' not in s and 'med' not in s
    assert all('token' not in d and 'curName' not in d for d in s['doctors'])
    s = state(client('doctor'))
    assert 'dx' in s and 'inv' not in s and 'aud' not in s                                              # results yes, money no
    assert act(client('doctor'), 'dxResult', id='D-0001', bc='000101', val={}).status_code == 403


def test_priority_lane_keeps_serials_and_needs_pin(fresh):
    admin, mgr = client('admin'), client('manager')
    assert act(mgr, 'requestPriority', doc=1, name='Emer Gency', why='emergency').status_code == 200
    pid = state(admin)['prio'][0]['id']
    assert act(admin, 'approvePriority', id=pid, ok=True, pin='0000').status_code == 403
    assert state(admin)['prio'][0]['st'] == 'wait'
    assert act(admin, 'approvePriority', id=pid, ok=True, pin='1234').status_code == 200
    before = state(admin)['doctors'][0]
    assert act(mgr, 'next', doc=1).status_code == 200
    after = state(admin)['doctors'][0]
    assert after['c'] == before['c'] and after['pin'] and after['px'] == 8
    assert act(mgr, 'next', doc=1).status_code == 200
    assert state(admin)['doctors'][0]['c'] == before['c'] + 1
    texts = ' | '.join(a['m'][0] for a in state(admin)['aud'])
    assert 'Wrong PIN' in texts and 'Approved' in texts and 'went in on priority' in texts


def test_serial_numbers_and_audit_cannot_be_changed(fresh):
    """Serial integrity and AU-02, enforced by the database itself."""
    client('admin')  # writes a login entry, so the audit table is not empty
    c = sqlite3.connect(os.environ['NIROG_DB'], isolation_level=None)
    try:
        for sql in ('UPDATE serial SET no=1 WHERE no=5', "UPDATE audit SET en='x'", 'DELETE FROM audit'):
            with pytest.raises(sqlite3.DatabaseError):
                c.execute(sql)
    finally:
        c.close()


def test_diagnostic_flow(fresh):
    mgr, lab, cons = client('manager'), client('lab'), client('consultant')
    r = act(mgr, 'dxCreate', patient='Lab Patient', age=40, sex='f', mobile='01800000000', codes=['CBC', 'LIPID'], discount=100, paid=500)
    dx = r.get_json()['result']
    x = next(d for d in state(mgr)['dx'] if d['id'] == dx)
    assert x['due'] == 1200 and x['paid'] == 500
    cbc, lipid = x['items'][0]['bc'], x['items'][1]['bc']
    assert act(lab, 'dxResult', id=dx, bc=cbc, val={'hb': '10'}).status_code == 400      # not collected yet
    for bc in (cbc, lipid):
        assert act(lab, 'dxSample', id=dx, bc=bc, st='collected').status_code == 200
    assert act(lab, 'dxResult', id=dx, bc=cbc, val={'hb': 'abc'}).status_code == 400     # not a number
    assert act(lab, 'dxResult', id=dx, bc=cbc, val={'hb': '10.5', 'wbc': '7', 'plt': '500', 'esr': '10'}).status_code == 200
    assert act(lab, 'dxResult', id=dx, bc=lipid, val={'tc': '240', 'tg': '200', 'hdl': '45', 'ldl': '1'}).status_code == 200
    x = next(d for d in state(lab)['dx'] if d['id'] == dx)
    assert x['items'][1]['val']['ldl'] == '155'                                           # calculated on the server
    assert act(lab, 'dxVerify', id=dx, bc=cbc).status_code == 403                         # technologist cannot release
    assert act(mgr, 'dxDeliver', id=dx).status_code == 400                                # not verified
    for bc in (cbc, lipid):
        assert act(cons, 'dxVerify', id=dx, bc=bc).status_code == 200
    assert act(lab, 'dxResult', id=dx, bc=cbc, val={'hb': '14'}).status_code == 400      # verified result is frozen
    assert act(mgr, 'dxDeliver', id=dx).status_code == 400                                # due
    assert act(mgr, 'pay', id=x['inv']).status_code == 200
    assert act(mgr, 'dxDeliver', id=dx, to='Brother').status_code == 200
    x = next(d for d in state(mgr)['dx'] if d['id'] == dx)
    assert x['delivered']['to'] == 'Brother' and x['due'] == 0


def test_queue_and_patient_view(fresh):
    mgr, pat, doc = client('manager'), client('patient'), client('doctor')
    assert state(pat)['me'] == {'1': 21}
    no = act(mgr, 'book', doc=1, name='New One', mobile='01900000000').get_json()['result']
    assert no == 25 and state(mgr)['inv'][0]['rcv'] == 800
    assert act(pat, 'bookSelf', doc=1).status_code == 400                                 # already has a serial
    assert act(pat, 'bookSelf', doc=2).get_json()['result'] == 13
    for _ in range(4):
        act(mgr, 'next', doc=1)
    assert any('3 ahead' in n['m'][0] for n in state(pat)['log'])                         # serial 21, now 18
    assert not any('Bill' in n['m'][0] or 'Pharmacy' in n['m'][0] for n in state(pat)['log'])
    for _ in range(3):
        act(mgr, 'next', doc=1)
    assert state(doc)['doctors'][0]['curName'] == 'Rokeya Begum'
    assert act(doc, 'orderTest', doc=1, code='ECG').status_code == 200
    assert state(mgr)['dx'][0]['patient'] == 'Rokeya Begum'


def test_monitor_is_paired_and_shows_no_names(fresh):
    admin, anon = client('admin'), client()
    token = state(admin)['doctors'][0]['token']
    m = anon.get(f'/api/monitor/{token}').get_json()
    assert m['c'] == 14 and set(m) == {'hospital', 'n', 's', 'room', 'c', 'l', 'late', 'pin', 'degrees', 'photo', 'perMin'}
    assert m['photo'].startswith(f'/api/monitor/{token}/photo') and m['perMin'] == 8      # the demo's first doctor has a picture
    assert anon.get('/api/monitor/wrong').status_code == 404
    assert anon.post(f'/api/monitor/{token}/exit', json={'pin': '1234'}).get_json()['ok'] is True
    for _ in range(5):
        assert anon.post(f'/api/monitor/{token}/exit', json={'pin': '1'}).get_json()['ok'] is False
    assert anon.post(f'/api/monitor/{token}/exit', json={'pin': '1234'}).status_code == 429


def test_users_and_pharmacy_and_beds(fresh):
    admin = client('admin')
    assert act(admin, 'userSave', username='newlab', name='New Lab', role='lab', password='short').status_code == 400
    assert act(admin, 'userSave', username='newlab', name='New Lab', role='lab', password='longenough').status_code == 200
    c = nirog.app.test_client()
    assert c.post('/api/login', json={'username': 'newlab', 'password': 'longenough'}).status_code == 200
    uid = next(u['id'] for u in state(admin)['users'] if u['username'] == 'newlab')
    assert act(admin, 'userActive', id=uid, active=False).status_code == 200
    assert c.get('/api/state').status_code == 401                                         # session ended at once
    ph = client('pharmacy')
    med = next(m for m in state(ph)['med'] if m['n'] == 'Seclo 20mg')
    assert act(ph, 'sell', ids=[med['id']]).status_code == 200
    s = state(ph)
    assert next(m for m in s['med'] if m['id'] == med['id'])['q'] == med['q'] - 1 and s['phSales'] == med['p']
    assert s['shift']['expected'] == med['p']


def test_admin_panel_is_admin_only_and_audited(fresh):
    admin, mgr = client('admin'), client('manager')
    for name, args in (('settingsSave', dict(nameEn='X', nameBn='', shortEn='X', shortBn='', addrEn='', addrBn='')), ('doctorSave', dict(name='Dr. X', fee=100)),
                       ('testSave', dict(code='X', name='X', dept='X', price=1, params=[], isNew=True)), ('medSave', dict(name='X', price=1)),
                       ('bedSave', dict(ward='A')), ('pinChange', dict(password='demo1234', pin='9999')), ('dxCancel', dict(id='D-0001', reason='test'))):
        assert act(mgr, name, **args).status_code == 403, name
    assert act(admin, 'settingsSave', nameEn='City Diagnostic', nameBn='সিটি ডায়াগনস্টিক', shortEn='City Dx', shortBn='', addrEn='Dhaka', addrBn='').status_code == 200
    assert client().get('/api/meta').get_json()['hospital']['name'] == ['City Diagnostic', 'সিটি ডায়াগনস্টিক']
    assert act(admin, 'pinChange', password='wrong', pin='9999').status_code == 403
    assert act(admin, 'pinChange', password='demo1234', pin='99').status_code == 400
    assert act(admin, 'pinChange', password='demo1234', pin='9999').status_code == 200
    token = state(admin)['doctors'][0]['token']
    assert client().post(f'/api/monitor/{token}/exit', json={'pin': '1234'}).get_json()['ok'] is False
    assert client().post(f'/api/monitor/{token}/exit', json={'pin': '9999'}).get_json()['ok'] is True
    # doctors
    assert act(admin, 'doctorSave', name='Dr. New', specEn='ENT', room='301', fee=600).status_code == 200
    new = state(admin)['doctors'][-1]
    assert new['n'] == 'Dr. New' and new['fee'] == 600 and new['token']
    assert act(mgr, 'book', doc=new['id'], name='First', mobile='').get_json()['result'] == 1
    assert act(admin, 'doctorSave', id=new['id'], name='Dr. New', fee=600, active=False).status_code == 400   # a patient is waiting
    assert act(mgr, 'next', doc=new['id']).status_code == 200
    assert act(admin, 'doctorSave', id=new['id'], name='Dr. New', fee=600, active=False).status_code == 200
    assert all(d['id'] != new['id'] for d in state(mgr)['doctors'])
    assert act(mgr, 'book', doc=new['id'], name='Second').status_code == 400
    assert act(admin, 'doctorToken', id=1).status_code == 200
    assert client().get(f'/api/monitor/{token}').status_code == 404                                    # old link is dead
    # medicines and beds
    assert act(admin, 'medSave', name='Zimax 500mg', price=35, low=5, qty=20).status_code == 200
    z = next(m for m in state(admin)['med'] if m['n'] == 'Zimax 500mg')
    assert act(admin, 'medStock', id=z['id'], delta=-25).status_code == 400
    assert act(admin, 'medStock', id=z['id'], delta=30, reason='purchase').status_code == 200
    assert next(m for m in state(admin)['med'] if m['id'] == z['id'])['q'] == 50
    assert act(admin, 'medSave', id=z['id'], name='Zimax 500mg', price=35, active=False).status_code == 200
    assert all(m['id'] != z['id'] for m in state(client('pharmacy'))['med'])
    no = act(admin, 'bedSave', ward='Cabin').get_json()['result']
    assert no == 21 and state(mgr)['beds'][-1] == {'no': 21, 'ward': 'Cabin', 'patient': None, 'active': True, 'rate': 0}
    assert act(admin, 'bedSave', no=1, active=False).status_code == 400                                 # occupied
    texts = ' | '.join(a['m'][0] for a in state(admin)['aud'])
    for word in ('Hospital details changed', 'Admin PIN changed', 'Doctor added', 'New monitor link', 'Medicine added', 'Stock Zimax', 'Bed 21 saved', 'Refused: settingsSave'):
        assert word in texts, word


def test_catalogue_edits_never_change_old_invoices(fresh):
    admin, mgr, lab = client('admin'), client('manager'), client('lab')
    dx = act(mgr, 'dxCreate', patient='Old Price', sex='f', codes=['CBC'], paid=600).get_json()['result']
    cbc = state(admin)['tests']['CBC']
    params = [dict(k=p['k'], name=p['name'], unit=p['unit'], loM=p['ref']['m'][0], hiM=p['ref']['m'][1], loF=p['ref']['f'][0], hiF=p['ref']['f'][1]) for p in cbc['params']]
    params[0].update(loF=5, hiF=9)                                                                      # move the haemoglobin range
    assert act(admin, 'testSave', code='CBC', name='CBC (new)', dept=cbc['dept'], price=750, sample=cbc['sample'], params=params).status_code == 200
    old = next(d for d in state(mgr)['dx'] if d['id'] == dx)
    assert old['items'][0]['t']['price'] == 600 and old['items'][0]['t']['params'][0]['ref']['f'] == [12, 15] and old['due'] == 0
    new = act(mgr, 'dxCreate', patient='New Price', sex='f', codes=['CBC'], paid=0).get_json()['result']
    x = next(d for d in state(mgr)['dx'] if d['id'] == new)
    assert x['due'] == 750 and x['items'][0]['t']['name'] == 'CBC (new)' and x['items'][0]['t']['params'][0]['ref']['f'] == [5, 9]
    # a new test with a text and a numeric parameter, then switched off
    ok = act(admin, 'testSave', isNew=True, code='a1cx', name='HbA1c', dept='Biochemistry', price=1000, sample='EDTA blood',
             params=[dict(k='a1c', name='HbA1c', unit='%', loM=4, hiM=5.6), dict(k='note', name='Comment', type='text', **{'def': 'Good control.'})])
    assert ok.status_code == 200 and state(mgr)['tests']['A1CX']['params'][0]['ref'] == {'m': [4, 5.6], 'f': [4, 5.6]}
    assert act(admin, 'testSave', isNew=True, code='A1CX', name='x', dept='x', price=1, params=params).status_code == 400   # code taken
    assert act(admin, 'testSave', code='RBS', name='RBS', dept='Biochemistry', price=150, params=[dict(k='glu', name='Glucose', loM=9, hiM=4)]).status_code == 400
    dx3 = act(mgr, 'dxCreate', patient='A1c', codes=['A1CX'], paid=1000).get_json()['result']
    assert act(admin, 'testSave', code='A1CX', name='HbA1c', dept='Biochemistry', price=1000, active=False, sample='EDTA blood',
               params=[dict(k='a1c', name='HbA1c', unit='%', loM=4, hiM=5.6)]).status_code == 200
    assert act(mgr, 'dxCreate', patient='B', codes=['A1CX']).status_code == 400                         # switched off for new invoices
    bc = next(d for d in state(lab)['dx'] if d['id'] == dx3)['items'][0]['bc']
    assert act(lab, 'dxSample', id=dx3, bc=bc, st='collected').status_code == 200                       # the old one still goes through
    assert act(lab, 'dxResult', id=dx3, bc=bc, val={'a1c': '6.1', 'note': 'ok'}).status_code == 200


def test_cancel_refund_and_shift_close(fresh):
    admin, mgr, lab = client('admin'), client('manager'), client('lab')
    base = state(admin)['kpi']
    dx = act(mgr, 'dxCreate', patient='Cancel Me', codes=['CBC', 'ECG'], paid=700).get_json()['result']
    assert state(mgr)['shift']['expected'] == 700 and state(admin)['kpi']['due'] == base['due'] + 300
    assert act(admin, 'dxCancel', id=dx, reason='').status_code == 400
    assert act(admin, 'dxCancel', id=dx, reason='Patient left').get_json()['result'] == 700
    s = state(admin)
    x = next(d for d in s['dx'] if d['id'] == dx)
    assert x['cancelled']['reason'] == 'Patient left' and x['paid'] == 0
    assert s['kpi'] == base                                                                              # money and dues are back where they were
    assert act(mgr, 'pay', id=x['inv']).status_code == 400
    assert act(lab, 'dxSample', id=dx, bc=x['items'][0]['bc'], st='collected').status_code == 400
    assert act(admin, 'dxCancel', id=dx, reason='again').status_code == 400
    assert s['shift']['expected'] == -700 and state(mgr)['shift']['expected'] == 700                    # the refund left the admin's drawer
    assert act(mgr, 'shiftClose', counted=650, noteText='50 short').get_json()['result'] == -50
    assert state(mgr)['shift']['expected'] == 0
    s = state(admin)
    assert s['closes'][0]['counted'] == 650 and s['closes'][0]['expected'] == 700
    rows = {r['who']: r for r in s['collections']}
    assert rows['Reception Manager']['received'] == 700 and rows['Admin']['refunded'] == 700
    assert 'collections' not in state(mgr) and 'closes' not in state(mgr)


def test_password_change(fresh):
    lab, other = client('lab'), client('lab')
    assert act(lab, 'passwordChange', current='nope', password='newpassword1').status_code == 403
    assert act(lab, 'passwordChange', current='demo1234', password='short').status_code == 400
    assert act(lab, 'passwordChange', current='demo1234', password='newpassword1').status_code == 200
    assert lab.get('/api/state').status_code == 200 and other.get('/api/state').status_code == 401     # other sessions end
    c = nirog.app.test_client()
    assert c.post('/api/login', json={'username': 'lab', 'password': 'demo1234'}).status_code == 401
    assert c.post('/api/login', json={'username': 'lab', 'password': 'newpassword1'}).status_code == 200


def test_old_database_is_upgraded_in_place(fresh, tmp_path):
    """A database made by the first release gains the new columns and keeps every row."""
    old = os.environ.get('NIROG_OLD_DB')
    if not old or not os.path.exists(old):
        pytest.skip('no old database to test with')
    import shutil
    path = str(tmp_path / 'up.db')
    shutil.copy(old, path)
    before = sqlite3.connect(path).execute('SELECT count(*) FROM serial').fetchone()[0]
    keep = nirog.DB
    nirog.DB = path
    try:
        nirog.init_db()
        c = client('manager')
        s = state(c)
        assert len(s['dx']) == 2 and s['dx'][0]['items'][0]['t']['price'] > 0 and s['beds'][0]['active'] is True
        assert sqlite3.connect(path).execute('SELECT count(*) FROM serial').fetchone()[0] == before
        assert act(c, 'dxCreate', patient='After Upgrade', codes=['RBS'], paid=150).status_code == 200
    finally:
        nirog.DB = keep


def test_first_start_without_demo_data(tmp_path, monkeypatch):
    keep = (nirog.DB, nirog.DEMO)
    nirog.DB, nirog.DEMO = str(tmp_path / 'prod.db'), False
    monkeypatch.setenv('NIROG_ADMIN_PASSWORD', 'a-real-password')
    monkeypatch.setenv('NIROG_ADMIN_PIN', '482913')
    try:
        nirog.init_db()
        nirog.fails.clear()
        anon = nirog.app.test_client()
        assert 'demoUsers' not in anon.get('/api/meta').get_json()
        assert anon.post('/api/login', json={'username': 'admin', 'password': 'demo1234'}).status_code == 401
        assert anon.post('/api/login', json={'username': 'manager', 'password': 'demo1234'}).status_code == 401
        assert anon.post('/api/login', json={'username': 'admin', 'password': 'a-real-password'}).status_code == 200
        s = anon.get('/api/state').get_json()
        assert s['doctors'] == [] and s['beds'] == [] and s['med'] == [] and len(s['tests']) == 10 and len(s['users']) == 1
        assert anon.post('/api/demo/reset').status_code == 403
        assert act(anon, 'approvePriority', id=1, ok=True, pin='1234').status_code == 403               # demo PIN does not work
    finally:
        nirog.DB, nirog.DEMO = keep
        nirog.init_db()


def to_rokeya(mgr):
    for _ in range(7):
        act(mgr, 'next', doc=1)                                                                          # serial 21 = Rokeya Begum


def test_consultation_prescription_and_allergy(fresh):
    mgr, doc, admin, pat, ph = client('manager'), client('doctor'), client('admin'), client('patient'), client('pharmacy')
    to_rokeya(mgr)
    c = state(doc)['consults']['1']
    assert c['patient']['name'] == 'Rokeya Begum' and c['patient']['allergies'] == 'Penicillin' and c['consult'] is None
    rx = [dict(name='Napa 500mg', dose='1+1+1', when='after', days=5), dict(name='Seclo 20mg', dose='1+0+1', when='before', days=14)]
    cid = act(doc, 'consultSave', doc=1, complaint='Fever 3 days', diagnosis='Viral fever', advice='Rest, fluids', invest='CBC\nCRP', rx=rx, followupDays=7).get_json()['result']
    assert state(doc)['consults']['1']['consult']['status'] == 'draft'
    assert state(doc)['consults']['1']['consult']['invest'] == 'CBC\nCRP'
    assert pat.get(f'/api/consult/{cid}').status_code == 403                                             # a draft is not the patient's yet
    assert act(admin, 'consultFinalize', doc=1).status_code == 403                                       # only the prescribing doctor approves
    assert act(doc, 'consultSave', doc=1, rx=rx + [dict(name='napa 500mg')]).status_code == 400          # duplicate medicine
    # allergy: blocked until a reason is typed
    bad = rx + [dict(name='Penicillin V 250mg', dose='1+1+1+1', days=7)]
    assert act(doc, 'consultSave', doc=1, complaint='Fever 3 days', diagnosis='Tonsillitis', rx=bad, followupDays=7).status_code == 200
    r = act(doc, 'consultFinalize', doc=1)
    assert r.status_code == 409 and 'Penicillin V 250mg' in r.get_json()['error'][0]
    assert act(doc, 'consultFinalize', doc=1, allergyOverride='ok').status_code == 409
    assert act(doc, 'consultSave', doc=1, complaint='Fever 3 days', diagnosis='Viral fever', advice='Rest, fluids', rx=rx, followupDays=7).status_code == 200
    assert act(doc, 'consultFinalize', doc=1).status_code == 200
    assert act(doc, 'consultSave', doc=1, diagnosis='changed').status_code == 400                        # final is frozen
    s = state(doc)
    assert s['consults']['1']['consult']['status'] == 'final' and s['followups'][0]['status'] == 'upcoming'
    assert 'Napa 500mg' in state(pat)['rec'][0]['t'][0]
    p = pat.get(f'/api/consult/{cid}').get_json()
    assert p['rx'][0]['dose'] == '1+1+1' and 'diagnosis' not in p and 'complaint' not in p                # the patient copy carries the medicines
    assert doc.get(f'/api/consult/{cid}').get_json()['diagnosis'] == 'Viral fever'
    assert client('lab').get(f'/api/consult/{cid}').status_code == 403
    # pharmacy queue with the allergy shown, then dispensed
    q = state(ph)['rxq']
    assert q[0]['patient'] == 'Rokeya Begum' and q[0]['allergies'] == 'Penicillin' and not q[0]['dispensed']
    assert 'consults' not in state(ph) and 'rxq' not in state(mgr)
    assert act(ph, 'consultDispense', id=cid).status_code == 200 and state(ph)['rxq'][0]['dispensed']
    # amend keeps the old version
    assert act(doc, 'consultAmend', id=cid, reason='', diagnosis='x').status_code == 400
    assert act(doc, 'consultAmend', id=cid, reason='Added antacid duration', diagnosis='Viral fever', advice='Rest', rx=rx[:1], followupDays=7).status_code == 200
    d = doc.get(f'/api/consult/{cid}').get_json()
    assert d['version'] == 2 and len(d['rx']) == 1 and d['versions'][0]['reason'] == 'Added antacid duration' and not d['dispensed']
    c = sqlite3.connect(os.environ['NIROG_DB'], isolation_level=None)
    try:
        assert 'Seclo' in c.execute('SELECT snapshot FROM consult_version').fetchone()[0]
        with pytest.raises(sqlite3.DatabaseError):
            c.execute('DELETE FROM consult_version')
    finally:
        c.close()
    # override path is audited
    assert act(doc, 'consultAmend', id=cid, reason='Needs penicillin', rx=bad, allergyOverride='Tolerated before, discussed with patient').status_code == 200
    assert any('Allergy warning overridden' in a['m'][0] for a in state(admin)['aud'])
    assert any('Consultation amended' in a['m'][0] for a in state(admin)['aud'])


def test_patient_record_by_role(fresh):
    admin, mgr, doc, lab, asst, pat = client('admin'), client('manager'), client('doctor'), client('lab'), client('assistant'), client('patient')
    assert pat.get('/api/patients?q=rok').status_code == 403 and client().get('/api/patients').status_code == 401
    found = mgr.get('/api/patients?q=rokeya').get_json()['patients']
    assert len(found) == 1 and found[0]['code'].startswith('PAT-') and found[0]['allergies'] == 'Penicillin'
    pid = found[0]['id']
    assert mgr.get('/api/patients?q=0171100000').get_json()['patients']                                  # by mobile
    assert 'allergies' not in asst.get('/api/patients?q=rokeya').get_json()['patients'][0]
    # reception: vitals yes, allergies view only, no notes
    assert act(mgr, 'vitalsAdd', patient=pid, bpSys=130, bpDia=85, weight=62, height=155).status_code == 200
    assert act(mgr, 'vitalsAdd', patient=pid, bpSys=900).status_code == 400
    assert act(mgr, 'patientSave', id=pid, name='Rokeya Begum', age=47, sex='f', mobile='01711000009', allergies='').status_code == 200
    rec = mgr.get(f'/api/patients/{pid}').get_json()
    assert rec['patient']['age'] == 47 and rec['patient']['allergies'] == 'Penicillin' and rec['vitals'][0]['bmi'] == 25.8
    assert rec['can'] == {'edit': True, 'clinical': False, 'vitals': True}
    to_rokeya(mgr)
    act(doc, 'consultSave', doc=1, diagnosis='Viral fever', rx=[dict(name='Napa 500mg')])
    act(doc, 'consultFinalize', doc=1)
    act(doc, 'orderTest', doc=1, code='CBC')
    types = lambda c: {e['type'] for e in c.get(f'/api/patients/{pid}').get_json()['timeline']}          # noqa: E731
    assert types(doc) == {'visit', 'consult', 'tests'} and types(mgr) == {'visit', 'tests'} and types(lab) == {'tests'}
    assert 'Viral fever' in ' '.join(e['text'][0] for e in doc.get(f'/api/patients/{pid}').get_json()['timeline'])
    a = asst.get(f'/api/patients/{pid}').get_json()
    assert 'timeline' not in a and 'vitals' not in a and 'allergies' not in a['patient']
    assert act(doc, 'patientSave', id=pid, name='Rokeya Begum', age=47, sex='f', allergies='Penicillin, Sulfa').status_code == 200
    assert lab.get(f'/api/patients/{pid}').get_json()['patient']['allergies'] == 'Penicillin, Sulfa'
    assert act(lab, 'patientSave', id=pid, name='X').status_code == 403 and act(lab, 'vitalsAdd', patient=pid, pulse=70).status_code == 403
    views = admin.get(f'/api/patients/{pid}').get_json()['views']
    assert {'Reception Manager', 'Dr. Kamrul Islam', 'Lab Technologist', "Doctor's Assistant"} <= {v['who'] for v in views}
    assert not any('Opened record' in x['m'][0] for x in state(admin)['aud'])                            # views do not flood the event log
    assert any('Allergies changed' in x['m'][0] for x in state(admin)['aud'])
    new = act(mgr, 'patientSave', name='Brand New', age=30, sex='m', mobile='01999999999', allergies='Should be ignored').get_json()['result']
    assert mgr.get(f'/api/patients/{new}').get_json()['patient']['allergies'] == ''


def test_follow_up_books_a_normal_serial(fresh, monkeypatch):
    mgr, doc = client('manager'), client('doctor')
    to_rokeya(mgr)
    act(doc, 'consultSave', doc=1, diagnosis='HTN', advice='Low salt', followupDays=1)
    act(doc, 'consultFinalize', doc=1)
    f = state(mgr)['followups'][0]
    assert f['patient'] == 'Rokeya Begum' and f['status'] == 'upcoming' and f['day'] > state(mgr)['today']
    assert act(mgr, 'followupBook', id=f['id']).status_code == 400                                       # she already has a serial today
    monkeypatch.setattr(nirog, 'UTC_OFFSET_MIN', nirog.UTC_OFFSET_MIN + 1440)                            # the next day
    s = state(mgr)
    assert s['today'] == f['day'] and s['doctors'][0]['l'] == 0                                          # new day, queues start again
    assert s['followups'][0]['status'] == 'today'
    assert act(client('lab'), 'followupBook', id=f['id']).status_code == 403
    assert act(mgr, 'followupBook', id=f['id']).get_json()['result'] == 1                                # an ordinary serial, no jumping
    s = state(mgr)
    assert s['followups'][0]['status'] == 'done' and s['doctors'][0]['l'] == 1 and s['inv'][0]['rcv'] == 800
    monkeypatch.setattr(nirog, 'UTC_OFFSET_MIN', nirog.UTC_OFFSET_MIN + 1440 * 3)
    act(doc, 'next', doc=1)
    assert state(mgr)['followups'][0]['status'] == 'done'


def test_inpatient_running_bill_and_discharge(fresh, monkeypatch):
    admin, mgr, doc, lab = client('admin'), client('manager'), client('doctor'), client('lab')
    s = state(mgr)
    assert len(s['admissions']) == 7 and s['beds'][1]['patient'] is None and s['beds'][1]['rate'] == 800   # seeded beds became admissions
    assert act(lab, 'admit', bed=2, name='X').status_code == 403 and 'admissions' not in state(lab)
    assert act(mgr, 'admit', bed=1, name='Taken').status_code == 400                                     # occupied
    aid = act(mgr, 'admit', bed=2, name='Salma Khatun', mobile='01812345678', age=52, sex='f', doc=1, deposit=3000).get_json()['result']
    a = next(x for x in state(mgr)['admissions'] if x['id'] == aid)
    assert a['total'] == 800 and a['paid'] == 3000 and a['days'] == 1 and a['doctor'] == 'Dr. Kamrul Islam' and a['code'].startswith('PAT-')
    assert act(mgr, 'admit', bed=3, patient=a['pid']).status_code == 400                                 # already admitted
    assert act(mgr, 'admCharge', id=aid, label='Dressing', amount=500).status_code == 200
    assert act(client('pharmacy'), 'admCharge', id=aid, label='Ceftriaxone 1g x2', amount=600, kind='medicine').status_code == 200
    assert act(mgr, 'admCharge', id=aid, label='', amount=5).status_code == 400
    assert act(mgr, 'admTransfer', id=aid, bed=15).status_code == 200                                    # to a cabin, 2500 a day
    s = state(mgr)
    assert s['beds'][1]['patient'] is None and s['beds'][14]['patient'] == 'Salma Khatun'
    monkeypatch.setattr(nirog, 'UTC_OFFSET_MIN', nirog.UTC_OFFSET_MIN + 2 * 1440)                        # two nights later
    a = next(x for x in state(mgr)['admissions'] if x['id'] == aid)
    assert a['days'] == 3 and a['total'] == 800 + 500 + 600 + 2500 * 2 and [c['kind'] for c in a['charges']].count('bed') == 3
    d = next(x for x in state(doc)['admissions'] if x['id'] == aid)
    assert 'total' not in d and 'charges' not in d                                                        # the doctor sees the patient, not the money
    assert act(mgr, 'admSummary', id=aid, diagnosis='x').status_code == 403
    assert act(doc, 'admSummary', id=aid, diagnosis='Pneumonia', treatment='IV antibiotics', condition='Stable', advice='Rest 7 days').status_code == 200
    assert act(mgr, 'discharge', id=aid).status_code == 400                                              # 3,900 still due
    assert act(mgr, 'admDeposit', id=aid, amount=5000).status_code == 200                                # now 1,100 over
    assert act(mgr, 'discharge', id=aid).get_json()['result'] == 1100                                    # the unused deposit goes back
    s = state(mgr)
    assert all(x['id'] != aid for x in s['admissions']) and s['beds'][14]['patient'] is None and s['discharged'][0]['id'] == aid
    inv = next(i for i in s['inv'] if i['adm'] == aid)
    assert inv['a'] == 6900 and inv['rcv'] == 6900
    p = mgr.get(f'/api/admission/{aid}').get_json()
    assert p['summary']['diagnosis'] == 'Pneumonia' and p['dayOut'] and [x['kind'] for x in p['payments']] == ['deposit', 'deposit', 'refund']
    assert 'charges' not in doc.get(f'/api/admission/{aid}').get_json() and lab.get(f'/api/admission/{aid}').status_code == 403
    assert act(mgr, 'admCharge', id=aid, label='late', amount=1).status_code == 404                      # closed
    # leaving with a due needs a reason and is audited
    aid2 = act(mgr, 'admit', bed=2, name='No Money').get_json()['result']
    assert act(mgr, 'discharge', id=aid2, reason='').status_code == 400
    assert act(mgr, 'discharge', id=aid2, reason='Will pay tomorrow, approved by MD').status_code == 200
    assert any('discharged with due ৳800' in x['m'][0] for x in state(admin)['aud'])


def test_sms_gateway(fresh):
    import http.server
    import threading
    import urllib.parse
    got = []

    class H(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            got.append(qs)
            bad = qs.get('to', [''])[0].endswith('0000')
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'ERROR bad number' if bad else b'SUCCESS id=1')

        def log_message(self, *a):
            pass

    srv = http.server.HTTPServer(('127.0.0.1', 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{srv.server_port}/send?api_key={{key}}&to={{to}}&msg={{text}}'
    try:
        admin, mgr = client('admin'), client('manager')
        assert act(mgr, 'smsSettings', enabled=True, url=url).status_code == 403
        # gateway off: messages are logged as "off", nothing leaves
        act(mgr, 'book', doc=1, name='Sms One', mobile='01711111111')
        assert state(admin)['sms']['log'][0]['status'] == 'off' and nirog.sms_process() == 0 and not got
        assert act(admin, 'smsSettings', enabled=True, url='ftp://x').status_code == 400
        assert act(admin, 'smsSettings', enabled=True, url='http://x/send').status_code == 400              # no placeholders
        assert act(admin, 'smsSettings', enabled=True, url=url, key='SECRET', okText='SUCCESS', lang='en', kinds=['serial', 'report']).status_code == 200
        s = state(admin)['sms']
        assert s['enabled'] and s['hasKey'] and 'SECRET' not in str(s) and 'sms' not in state(mgr)
        assert act(admin, 'smsTest', mobile='01722222222').status_code == 200 and got[-1]['api_key'] == ['SECRET']
        act(mgr, 'book', doc=1, name='Sms Two', mobile='01733333333')
        act(mgr, 'book', doc=1, name='Bad Number', mobile='01700000000')
        act(mgr, 'late', doc=1, minutes=30)                                                               # "late" is not among the chosen kinds
        assert nirog.sms_process() == 2
        log = state(admin)['sms']['log']
        ok = next(m for m in log if m['to'] == '8801733333333')
        assert ok['status'] == 'sent' and 'serial is 26' in ok['body'] and got[-2]['msg'][0] == ok['body']
        bad = next(m for m in log if m['to'] == '8801700000000')
        assert bad['status'] == 'queued' and 'ERROR bad number' in bad['error']
        nirog.sms_process(); nirog.sms_process()
        assert next(m for m in state(admin)['sms']['log'] if m['to'] == '8801700000000')['status'] == 'failed'   # three tries, then stop
        assert not any(m['kind'] == 'late' for m in log)
        # no clinical words ever, and opt-out is respected
        dx = act(mgr, 'dxCreate', patient='Sms Two', mobile='01733333333', codes=['CBC'], paid=600).get_json()['result']
        lab, cons = client('lab'), client('consultant')
        bc = state(lab)['dx'][0]['items'][0]['bc']
        act(lab, 'dxSample', id=dx, bc=bc, st='collected'); act(lab, 'dxResult', id=dx, bc=bc, val={'hb': '9'}); act(cons, 'dxVerify', id=dx, bc=bc)
        body = state(admin)['sms']['log'][0]['body']
        assert dx in body and 'CBC' not in body and 'Haemoglobin' not in body and '9' not in body.replace(dx, '')
        pid = mgr.get('/api/patients?q=01733333333').get_json()['patients'][0]['id']
        assert act(mgr, 'patientSave', id=pid, name='Sms Two', mobile='01733333333', smsOptout=True).status_code == 200
        n = len(state(admin)['sms']['log'])
        act(mgr, 'book', doc=2, name='Sms Two', mobile='01733333333')
        assert len(state(admin)['sms']['log']) == n
    finally:
        srv.shutdown()


def test_management_report_and_expenses(fresh):
    admin, mgr = client('admin'), client('manager')
    assert mgr.get('/api/reports').status_code == 403
    before = admin.get('/api/reports').get_json()
    act(mgr, 'dxCreate', patient='R One', ref='Dr. Nusrat Jahan', codes=['CBC', 'LIPID'], discount=100, paid=1000)
    dx = act(mgr, 'dxCreate', patient='R Two', ref='Dr. Nusrat Jahan', codes=['ECG'], paid=400).get_json()['result']
    act(admin, 'dxCancel', id=dx, reason='duplicate')
    assert act(mgr, 'expenseAdd', head='Reagent', amount=2500, noteText='CBC kit').status_code == 200
    assert act(client('lab'), 'expenseAdd', head='x', amount=1).status_code == 403
    r = admin.get('/api/reports').get_json()
    t0, t1 = before['totals'], r['totals']
    assert t1['received'] - t0['received'] == 1400 and t1['refunded'] - t0['refunded'] == 400 and t1['expense'] == 2500
    assert t1['net'] - t0['net'] == 1000 - 2500
    ref = next(x for x in r['referrals'] if x['ref'] == 'Dr. Nusrat Jahan')
    old = next((x for x in before['referrals'] if x['ref'] == 'Dr. Nusrat Jahan'), {'invoices': 0, 'gross': 0})
    assert ref['invoices'] - old['invoices'] == 1 and ref['gross'] - old['gross'] == 1800 and ref['discount'] == 100   # the cancelled one is not counted
    assert next(x for x in r['depts'] if x['dept'] == 'Haematology')['tests'] >= 2
    assert r['dueTotal'] - before['dueTotal'] == 700 and r['expenses'][0]['head'] == 'Reagent'
    assert admin.get('/api/reports?from=2026-13-01').status_code == 400 and admin.get('/api/reports?from=2020-01-01&to=2026-01-01').status_code == 400


def test_public_report_portal_and_pdf(fresh):
    admin, mgr, lab, cons, anon = client('admin'), client('manager'), client('lab'), client('consultant'), client()
    dx = act(mgr, 'dxCreate', patient='Portal Patient', age=40, sex='f', mobile='01755555555', codes=['CBC', 'ECG'], paid=500).get_json()['result']
    x = next(d for d in state(mgr)['dx'] if d['id'] == dx)
    assert x['token'] and len(x['token']) >= 20 and next(d for d in state(client('doctor'))['dx'] if d['id'] == dx)['token'] is None
    find = lambda **b: anon.post('/api/public/report/find', json=b)                                      # noqa: E731
    assert find(id=dx, mobile='01700000000').status_code == 404 and find(id='D-9999', mobile='01755555555').status_code == 404
    token = find(id=dx.lower(), mobile='+880 1755-555555').get_json()['token']
    assert token == x['token'] and find(id=dx[2:], mobile='01755555555').get_json()['token'] == token   # "3" works as well as "D-0003"
    r = anon.get(f'/api/public/report/{token}').get_json()
    assert r['state'] == 'pending' and 'report' not in r and anon.get(f'/api/public/report/{token}/pdf').status_code == 404
    assert mgr.get(f'/api/report/{dx}/pdf').status_code == 409
    for i in x['items']:
        act(lab, 'dxSample', id=dx, bc=i['bc'], st='collected')
        act(lab, 'dxResult', id=dx, bc=i['bc'], val={'hb': '9.8', 'wbc': '7', 'plt': '500', 'esr': '10', 'f': 'Sinus rhythm.', 'c': 'Normal ECG.'})
        act(cons, 'dxVerify', id=dx, bc=i['bc'])
    r = anon.get(f'/api/public/report/{token}').get_json()
    assert r['state'] == 'due' and 'report' not in r and anon.get(f'/api/public/report/{token}/pdf').status_code == 404   # 500 still owed
    act(mgr, 'pay', id=x['inv'])
    r = anon.get(f'/api/public/report/{token}').get_json()
    assert r['state'] == 'ready' and r['report']['items'][0]['val']['hb'] == '9.8' and r['report']['verifiedBy'] == 'Dr. S. Parvin' and r['qr'] is None
    pdf = anon.get(f'/api/public/report/{token}/pdf')
    assert pdf.status_code == 200 and pdf.data[:5] == b'%PDF-' and len(pdf.data) > 2500 and 'attachment' in pdf.headers['Content-Disposition']
    assert mgr.get(f'/api/report/{dx}/pdf').data[:5] == b'%PDF-' and client('pharmacy').get(f'/api/report/{dx}/pdf').status_code == 403
    assert anon.get('/api/public/report/' + 'x' * 24).status_code == 404 and 'inv' not in r and '01755555555' not in str(r)
    # with a public address set: QR on the report and a link in the SMS
    assert act(admin, 'settingsSave', nameEn='City Dx', nameBn='', shortEn='City', shortBn='', addrEn='Dhaka', addrBn='', publicUrl='ftp://x').status_code == 400
    assert act(admin, 'settingsSave', nameEn='City Dx', nameBn='', shortEn='City', shortBn='', addrEn='Dhaka', addrBn='', publicUrl='https://report.citydx.com/').status_code == 200
    r = anon.get(f'/api/public/report/{token}').get_json()
    assert r['report']['url'] == f'https://report.citydx.com/r/{token}' and len(r['qr']) == len(r['qr'][0]) >= 21
    assert mgr.get(f'/api/report/{dx}/qr').get_json()['url'].endswith(token) and anon.get(f'/api/report/{dx}/qr').get_json()['qr'] is None
    assert anon.get(f'/api/public/report/{token}/pdf').data[:5] == b'%PDF-'
    dx2 = act(mgr, 'dxCreate', patient='Link Sms', mobile='01766666666', codes=['RBS'], paid=150).get_json()['result']
    bc = next(d for d in state(lab)['dx'] if d['id'] == dx2)['items'][0]['bc']
    act(lab, 'dxSample', id=dx2, bc=bc, st='collected'); act(lab, 'dxResult', id=dx2, bc=bc, val={'glu': '6'}); act(cons, 'dxVerify', id=dx2, bc=bc)
    assert 'https://report.citydx.com/r/' in state(admin)['sms']['log'][0]['body']
    c = sqlite3.connect(os.environ['NIROG_DB'])
    assert any('Report opened by link' in a[0] for a in c.execute("SELECT en FROM audit WHERE kind='view'"))
    c.close()
    # cancelled reports are not handed out; guessing is limited
    act(admin, 'dxCancel', id=dx2, reason='test')
    t2 = next(d for d in state(mgr)['dx'] if d['id'] == dx2)['token']
    assert anon.get(f'/api/public/report/{t2}').get_json()['state'] == 'cancelled'
    nirog.fails.clear()
    codes = [find(id='D-0001', mobile='01700000000').status_code for _ in range(9)]
    assert codes[0] == 404 and codes[-1] == 429


def test_dashboard_numbers(fresh):
    admin, mgr = client('admin'), client('manager')
    d0 = state(admin)['dash']
    assert len(d0['days']) == 7 and d0['days'][-1] == state(admin)['today'] and d0['visits'][-1] == 51 and d0['pipe'] == {'sample': 1, 'lab': 1, 'ready': 0, 'delivered': 0}
    act(mgr, 'book', doc=1, name='Dash One', mobile='01777777777')
    act(mgr, 'dxCreate', patient='Dash Two', codes=['CBC', 'ECG'], paid=1000)
    d1 = state(admin)['dash']
    assert d1['visits'][-1] == 52 and d1['revenue'][-1] - d0['revenue'][-1] == 1800 and d1['pipe']['sample'] == 2 and d1['testsToday'] - d0['testsToday'] == 2
    assert d1['newPatients'] - d0['newPatients'] == 2 and 'dash' not in state(mgr)


def test_generic_allergy_check_by_catalogue(fresh):
    mgr, doc, admin = client('manager'), client('doctor'), client('admin')
    to_rokeya(mgr)
    # Rokeya is allergic to Penicillin; a brand whose generic is Penicillin is caught even when the brand name differs
    assert act(admin, 'medSave', name='Pencil-V 250', price=5, qty=10, generic='Penicillin').status_code == 200
    act(doc, 'consultSave', doc=1, diagnosis='Tonsillitis', rx=[dict(name='Tab. Pencil-V 250', dose='1+1+1', when='after', days=5)])
    assert act(doc, 'consultFinalize', doc=1).status_code == 409
    act(doc, 'consultSave', doc=1, diagnosis='Tonsillitis', rx=[dict(name='Tab. Napa 500mg', dose='1+1+1', when='after', days=5)])
    assert act(doc, 'consultFinalize', doc=1).status_code == 200


def test_hospital_contact_and_doctor_profile(fresh):
    admin, doc = client('admin'), client('doctor')
    h = state(admin)['hospital']
    assert h['name'][0] == 'FitX Diagnostic & Consultation Centre'
    assert act(admin, 'settingsSave', nameEn=h['name'][0], nameBn=h['name'][1], shortEn='FitX', shortBn='ফিটএক্স', addrEn='Gazipur', addrBn='গাজীপুর', phone='16219', email='info@fitxhealthcare.com', hours='Daily 8-10').status_code == 200
    assert state(admin)['hospital']['phone'] == '16219' and state(doc)['hospital']['email'] == 'info@fitxhealthcare.com'
    d = state(admin)['doctors'][0]
    assert d['degrees'].startswith('MBBS') and d['reg'] and d['chamber'] and d['phone']
    assert act(admin, 'doctorSave', id=1, name=d['n'], specEn='Cardiologist', fee=800, degrees='MBBS, MD', desig='Professor', reg='A-1', chamber='Sat-Wed', phone='01700').status_code == 200
    assert state(admin)['doctors'][0]['desig'] == 'Professor'


def test_merge_duplicate_patients_and_referral_commission(fresh):
    admin, mgr = client('admin'), client('manager')
    a = act(mgr, 'dxCreate', patient='Salma Khatun', mobile='01655555555', codes=['CBC'], paid=600, ref='Dr. Nusrat Jahan').status_code
    b = act(mgr, 'dxCreate', patient='Salma Begum', mobile='01655555555', codes=['ECG'], paid=400, ref='Dr. Nusrat Jahan').status_code
    assert a == 200 and b == 200
    pairs = admin.get('/api/patients/duplicates').get_json()['pairs']
    assert pairs and mgr.get('/api/patients/duplicates').status_code == 403
    keep, drop = pairs[0]['keep'], pairs[0]['drop']
    assert act(admin, 'patientMerge', keep=keep['id'], drop=drop['id']).status_code == 400                    # reason is required
    assert act(admin, 'patientMerge', keep=keep['id'], drop=drop['id'], reason='Same person twice').status_code == 200
    assert not admin.get('/api/patients/duplicates').get_json()['pairs']
    assert all(p['id'] != drop['id'] for p in admin.get('/api/patients?q=Salma').get_json()['patients'])
    d = state(admin)
    assert admin.get(f"/api/patients/{keep['id']}").status_code == 200
    day = d['today']
    rep = admin.get(f'/api/reports?from={day}&to={day}').get_json()
    row = [x for x in rep['referrals'] if x['ref'] == 'Dr. Nusrat Jahan'][0]
    assert row['rate'] == 0 and row['commission'] == 0          # a name typed at billing becomes a referrer at 0% until the admin sets it
    assert act(admin, 'referralRate', ref='Dr. Nusrat Jahan', rate=10).status_code == 200      # new invoices only ...
    assert admin.get(f'/api/reports?from={day}&to={day}').get_json()['referrals'][0]['commission'] == 0
    rid = row['referrerId']
    assert act(admin, 'referralRecalc', referrer=rid, frm=day, to=day, reason='Rate agreed late').status_code == 200   # ... unless worked out again, with a reason
    row = [x for x in admin.get(f'/api/reports?from={day}&to={day}').get_json()['referrals'] if x['ref'] == 'Dr. Nusrat Jahan'][0]
    assert row['rate'] == 10 and row['commission'] == round((row['gross'] - row['discount']) * 0.1)
    assert client('manager').get(f'/api/reports?from={day}&to={day}').status_code == 403                    # accounts are not for the front desk


def test_result_trend_shows_earlier_verified_results(fresh):
    lab, cons, admin, mgr, doc = client('lab'), client('consultant'), client('admin'), client('manager'), client('doctor')
    ids = []
    for hb in ('10.5', '12.8'):
        assert act(mgr, 'dxCreate', patient='Trend Patient', mobile='01733333333', codes=['CBC'], paid=600).status_code == 200
        x = [d for d in state(admin)['dx'] if d['patient'] == 'Trend Patient' and d['id'] not in ids][0]
        ids.append(x['id'])
        bc = x['items'][0]['bc']
        assert act(lab, 'dxSample', id=x['id'], bc=bc, st='collected').status_code == 200
        if hb == '12.8':
            r = lab.get(f'/api/trend?bc={bc}').get_json()
            assert [p['val']['hb'] for p in r['points']] == ['10.5']                                   # the earlier one is beside the new one
        assert act(lab, 'dxResult', id=x['id'], bc=bc, val={'hb': hb}).status_code == 200
        assert act(cons, 'dxVerify', id=x['id'], bc=bc).status_code == 200
    assert mgr.get('/api/trend?bc=000101').status_code == 403
    pid = [p for p in admin.get('/api/patients?q=Trend').get_json()['patients']][0]['id']
    tr = doc.get(f'/api/trend?patient={pid}').get_json()['tests']
    assert [p['val']['hb'] for p in tr['CBC']] == ['10.5', '12.8']


def test_patient_documents(fresh):
    import base64
    admin, doc, mgr, lab = client('admin'), client('doctor'), client('manager'), client('lab')
    pdf = base64.b64encode(b'%PDF-1.4 test').decode()
    assert act(doc, 'docUpload', patient=1, filename='x.pdf', mime='application/pdf', data=pdf, label='Outside report').status_code == 200
    assert act(doc, 'docUpload', patient=1, filename='x.exe', mime='application/x-msdownload', data=pdf).status_code == 400
    assert act(doc, 'docUpload', patient=1, filename='x.png', mime='image/png', data=pdf).status_code == 400            # content is not a PNG
    assert act(lab, 'docUpload', patient=1, filename='x.pdf', mime='application/pdf', data=pdf).status_code == 403
    rec = doc.get('/api/patients/1').get_json()
    assert rec['documents'][0]['label'] == 'Outside report'
    did = rec['documents'][0]['id']
    r = mgr.get(f'/api/documents/{did}')
    assert r.status_code == 200 and r.data.startswith(b'%PDF') and r.headers['X-Content-Type-Options'] == 'nosniff'
    assert lab.get(f'/api/documents/{did}').status_code == 403 and client().get(f'/api/documents/{did}').status_code == 401


def test_reagent_inventory_and_consumption(fresh):
    admin, lab, cons, mgr = client('admin'), client('lab'), client('consultant'), client('manager')
    assert act(admin, 'stockSave', name='CBC reagent', unit='tests', low=5, qty=20).status_code == 200
    assert act(mgr, 'stockSave', name='X', unit='pcs').status_code == 403
    item = state(admin)['stock'][0]
    assert item['q'] == 20 and item['unit'] == 'tests' and state(mgr).get('stock') is None
    assert act(admin, 'stockUse', code='CBC', item=item['id'], per=2).status_code == 200
    assert act(lab, 'stockMove', id=item['id'], delta=-30).status_code == 400                         # cannot go below zero
    assert act(lab, 'stockMove', id=item['id'], delta=10, lot='L-77', expiry='2027-05-01').status_code == 200
    assert act(lab, 'stockMove', id=item['id'], delta=1, expiry='not a date').status_code == 400
    assert act(mgr, 'dxCreate', patient='Stock Patient', codes=['CBC'], paid=600).status_code == 200
    x = [d for d in state(admin)['dx'] if d['patient'] == 'Stock Patient'][0]; bc = x['items'][0]['bc']
    act(lab, 'dxSample', id=x['id'], bc=bc, st='collected'); act(lab, 'dxResult', id=x['id'], bc=bc, val={'hb': '12'})
    assert act(cons, 'dxVerify', id=x['id'], bc=bc).status_code == 200
    s = state(admin)['stock'][0]
    assert s['q'] == 28 and s['exp'] == '2027-05-01'                                                   # 20 + 10 - 2 used by the verified CBC


def test_analyser_results_need_technologist_review(fresh):
    admin, lab, mgr, cons = client('admin'), client('lab'), client('manager'), client('consultant')
    assert act(admin, 'analyserSave', name='Sysmex XN-1000').status_code == 200
    assert act(lab, 'analyserSave', name='Other').status_code == 403
    tok = state(admin)['analysers'][0]['token']
    anon = client()
    assert anon.post('/api/analyser/not-a-key', json={'barcode': '1', 'results': {'hb': '1'}}).status_code == 404
    assert act(mgr, 'dxCreate', patient='Machine Patient', codes=['CBC'], paid=600).status_code == 200
    x = [d for d in state(admin)['dx'] if d['patient'] == 'Machine Patient'][0]; bc = x['items'][0]['bc']
    assert act(lab, 'dxSample', id=x['id'], bc=bc, st='collected').status_code == 200
    astm = 'H|^&\rP|1\rO|1|' + bc + '||^^^CBC\rR|1|^^^hb|11.2|g/dL||L\rR|2|^^^wbc|7.5|x10^9/L||N\rR|3|^^^unknown|1\rL|1|N'
    r = anon.post(f'/api/analyser/{tok}', data=astm, content_type='text/plain')
    assert r.status_code == 200 and r.get_json()['received'] == 1
    q = state(lab)['analyserQ']
    assert q[0]['bc'] == bc and q[0]['vals']['hb'] == '11.2' and q[0]['match']['patient'] == 'Machine Patient' and q[0]['match']['open']
    assert state(mgr).get('analyserQ') is None
    item = lambda: [i for d in state(admin)['dx'] if d['id'] == x['id'] for i in d['items']][0]
    assert not item()['entered']                                                                        # nothing in the report yet
    assert act(lab, 'analyserApply', id=q[0]['id']).status_code == 200
    assert item()['val']['hb'] == '11.2' and item()['val']['wbc'] == '7.5' and not item()['verified']
    assert act(lab, 'analyserApply', id=q[0]['id']).status_code == 400                                 # already applied
    assert anon.post(f'/api/analyser/{tok}', json={'barcode': bc, 'results': {'hb': '12'}}).status_code == 200
    assert act(lab, 'analyserIgnore', id=state(lab)['analyserQ'][0]['id']).status_code == 200 and not state(lab)['analyserQ']


def test_ward_notes_and_ot(fresh):
    admin = client('admin')
    s = state(admin)
    bed = next(b['no'] for b in s['beds'] if b['active'] and not b['patient'])
    r = act(admin, 'admit', bed=bed, name='Ward Test', age=40, sex='m')
    assert r.status_code == 200
    aid = next(x['id'] for x in state(admin)['admissions'] if x['patient'] == 'Ward Test')
    assert act(admin, 'wardNote', id=aid, body='BP 120/80, pulse 78', kind='vitals').status_code == 200
    assert act(admin, 'otSave', procedure='Appendectomy', day='2030-01-05', adm=aid, surgeon='Dr X', time='09:30').status_code == 200
    s = state(admin)
    a = next(x for x in s['admissions'] if x['id'] == aid)
    assert a['notes'][0]['body'].startswith('BP') and a['notes'][0]['kind'] == 'vitals'
    assert any(o['procedure'] == 'Appendectomy' and o['patient'] == 'Ward Test' for o in s['ot'])
    assert act(admin, 'otSave', procedure='X', day='soon', patient='Y').status_code == 400
    assert act(client('lab'), 'wardNote', id=aid, body='x').status_code == 403


def test_analytics_and_workflow(fresh):
    admin, mgr, lab = client('admin'), client('manager'), client('lab')
    r = admin.get('/api/analytics?days=30&cmp=prev')
    assert r.status_code == 200
    d = r.get_json()
    assert len(d['labels']) == 30 and len(d['cur']['income']) == 30 and 'tat' in d and len(d['byHour']) == 24
    assert d['cmp']['totals'] is not None and len(d['cmp']['series']['income']) == 30
    y = admin.get('/api/analytics?from=2025-01-01&to=2025-12-31&cmp=year&by=month').get_json()
    assert len(y['labels']) == 12 and y['cmp']['from'] == '2024-01-01'
    c = admin.get('/api/analytics?from=2026-11-01&to=2026-11-10&cmp=custom&cfrom=2026-10-01&cfto=x')
    assert c.status_code == 400
    assert admin.get('/api/analytics?from=2020-01-01&to=2026-01-01').status_code == 400
    assert mgr.get('/api/analytics').status_code == 403
    assert act(mgr, 'taskAdd', title='Restock gloves', role='lab', due='2030-01-01').status_code == 200
    assert act(mgr, 'taskAdd', title='x', due='soon').status_code == 400
    w = lab.get('/api/workflow').get_json()
    t = next(x for x in w['tasks'] if x['title'] == 'Restock gloves')
    assert not any(x['title'] == 'Restock gloves' for x in client('assistant').get('/api/workflow').get_json()['tasks'])
    assert act(lab, 'taskDone', id=t['id']).status_code == 200
    assert act(lab, 'handoverSave', checks=[w['items'][0]], note='ok').status_code == 200
    h = lab.get('/api/workflow').get_json()
    assert h['last']['checks'][0]['ok'] and not h['last']['checks'][1]['ok']
    assert act(lab, 'handoverItems', items=['x']).status_code == 403
    assert client('patient').get('/api/workflow').status_code == 403


JPEG = bytes([0xFF, 0xD8, 0xFF, 0xE0]) + b'0' * 200


def test_doctor_photo_on_the_monitor(fresh):
    import base64
    admin, doc, anon = client('admin'), client('doctor'), client()
    d = state(admin)['doctors'][0]
    mine = state(doc)['user']['doctorId']
    other = next(x['id'] for x in state(admin)['doctors'] if x['id'] != mine)
    data = base64.b64encode(JPEG).decode()
    assert act(client('manager'), 'doctorPhoto', id=d['id'], data=data).status_code == 403
    assert act(doc, 'doctorPhoto', id=other, data=data).status_code == 403            # only their own picture
    assert act(admin, 'doctorPhoto', id=d['id'], data=base64.b64encode(b'%PDF-1.4').decode()).status_code == 400
    assert act(admin, 'doctorPhoto', id=d['id'], data=data).status_code == 200
    assert act(doc, 'doctorPhoto', id=mine, data=data).status_code == 200
    d = next(x for x in state(admin)['doctors'] if x['id'] == d['id'])
    assert d['photo'].startswith(f"/api/doctor-photo/{d['id']}?v=")
    assert anon.get(d['photo']).status_code == 401
    assert admin.get(d['photo']).data == JPEG
    m = anon.get(f"/api/monitor/{d['token']}").get_json()
    assert anon.get(m['photo']).data == JPEG and 'name' not in m
    assert act(admin, 'doctorPhoto', id=d['id'], data='').status_code == 200
    assert anon.get(f"/api/monitor/{d['token']}").get_json()['photo'] == ''


def test_interaction_warnings(fresh):
    doc = client('doctor')
    rx = ['Tab. Napa 500mg', 'Tab. Ace 100mg', 'Tab. Clonazepam 0.5mg', 'Tab. Tramadol 50mg', 'Tab. Losartan 50mg', 'Tab. Naproxen 500mg']
    assert client('manager').post('/api/rxcheck', json={'rx': rx}).status_code == 403
    assert client().post('/api/rxcheck', json={'rx': rx}).status_code == 401
    assert doc.post('/api/rxcheck', json={'rx': 'x'}).status_code == 400
    w = doc.post('/api/rxcheck', json={'rx': rx}).get_json()['warnings']
    pairs = {(x['a'], x['b']): x['sev'] for x in w}
    assert pairs[('Tab. Ace 100mg', 'Tab. Napa 500mg')] == 'major'                 # same generic (paracetamol) twice
    assert pairs[('Tab. Clonazepam 0.5mg', 'Tab. Tramadol 50mg')] == 'major'      # benzodiazepine + opioid
    assert pairs[('Tab. Losartan 50mg', 'Tab. Naproxen 500mg')] == 'moderate'     # NSAID + ARB
    assert w[0]['sev'] == 'major' and all(x['bn'] for x in w)
    assert doc.post('/api/rxcheck', json={'rx': ['Tab. Napa 500mg', 'Cap. Seclo 20mg']}).get_json()['warnings'] == []


def lab_result(mgr, lab, cons, name, mobile, code, val, **verify):
    """Bill one test, collect, enter a result and (when verify is given) release it. Returns (dx id, barcode, verify response)."""
    dx = act(mgr, 'dxCreate', patient=name, mobile=mobile, codes=[code], paid=5000).get_json()['result']
    bc = next(d for d in state(lab)['dx'] if d['id'] == dx)['items'][0]['bc']
    act(lab, 'dxSample', id=dx, bc=bc, st='collected')
    assert act(lab, 'dxResult', id=dx, bc=bc, val=val).status_code == 200
    return dx, bc, act(cons, 'dxVerify', id=dx, bc=bc, **verify)


def test_critical_values_and_delta_check(fresh):
    admin, mgr, lab, cons, doc = client('admin'), client('manager'), client('lab'), client('consultant'), client('doctor')
    hb = state(admin)['tests']['CBC']['params'][0]
    assert hb['k'] == 'hb' and hb['crit'] == [7, 20]                                            # default limits filled in once
    # a first result: nothing earlier to compare with, within limits
    dx1, _, r = lab_result(mgr, lab, cons, 'Delta Person', '01811111111', 'CBC', {'hb': '13', 'wbc': '7', 'plt': '250', 'esr': '10'})
    assert r.status_code == 200
    # the same patient two days later: haemoglobin 13 → 6 is both critical and a big jump
    dx2, bc2, r = lab_result(mgr, lab, cons, 'Delta Person', '01811111111', 'CBC', {'hb': '6', 'wbc': '7.2', 'plt': '240', 'esr': '12'})
    assert r.status_code == 409 and r.get_json()['flags']['critical'][0]['k'] == 'hb'
    chk = lab.get(f'/api/dxcheck/{dx2}/{bc2}').get_json()
    assert chk['critical'][0]['v'] == 6 and chk['delta'][0]['prev'] == 13 and chk['delta'][0]['pct'] == -54 and chk['prevAt']
    assert client('pharmacy').get(f'/api/dxcheck/{dx2}/{bc2}').status_code == 403
    assert act(cons, 'dxVerify', id=dx2, bc=bc2, critNote='Told Dr. Kamrul by phone').status_code == 409   # delta still needs a yes
    assert act(cons, 'dxVerify', id=dx2, bc=bc2, critNote='Told Dr. Kamrul by phone', deltaOk=True).status_code == 200
    al = state(doc)['alerts']
    assert {a['kind'] for a in al} == {'critical', 'delta'} and next(a for a in al if a['kind'] == 'critical')['note'] == 'Told Dr. Kamrul by phone'
    assert 'alerts' not in state(mgr) and state(admin)['dash']['criticalToday'] == 1
    assert any('CRITICAL value released' in a['m'][0] for a in state(admin)['aud'])
    # the admin can change the limits; they must lie outside the normal range
    p = dict(k='glu', name='Glucose (random)', unit='mmol/L', loM=4, hiM=7.8)
    assert act(admin, 'testSave', code='RBS', name='Random Blood Sugar', dept='Biochemistry', price=150, sample='Fluoride blood', params=[{**p, 'critLo': 5}]).status_code == 400
    assert act(admin, 'testSave', code='RBS', name='Random Blood Sugar', dept='Biochemistry', price=150, sample='Fluoride blood', params=[{**p, 'critLo': 3, 'critHi': 22}]).status_code == 200
    assert state(admin)['tests']['RBS']['params'][0]['crit'] == [3, 22]
    _, _, r = lab_result(mgr, lab, cons, 'Sugar Low', '01822222222', 'RBS', {'glu': '2.1'})
    assert r.status_code == 409
    c = sqlite3.connect(os.environ['NIROG_DB'])
    with pytest.raises(sqlite3.DatabaseError):
        c.execute('DELETE FROM lab_alert')
    c.close()


def test_report_page_trend_graph(fresh):
    admin, mgr, lab, cons, anon = client('admin'), client('manager'), client('lab'), client('consultant'), client()
    for v in ('6.9', '7.4', '8.1'):
        dx, _, r = lab_result(mgr, lab, cons, 'Sugar Trend', '01833333333', 'HBA1C', {'hba1c': v}, deltaOk=True)
        assert r.status_code == 200
    token = next(d for d in state(admin)['dx'] if d['id'] == dx)['token']
    t = anon.get(f'/api/public/report/{token}').get_json()['trend']
    assert t[0]['code'] == 'HBA1C' and [p['v'] for p in t[0]['params'][0]['points']] == [6.9, 7.4, 8.1] and t[0]['params'][0]['ref'] == [4, 5.6]


def test_home_sample_collection(fresh):
    admin, mgr, lab, doc, anon = client('admin'), client('manager'), client('lab'), client('doctor'), client()
    info = anon.get('/api/public/tests').get_json()
    assert any(t['code'] == 'CBC' for t in info['tests']) and 'morning' in info['slots']
    day = info['today']
    book = lambda **b: anon.post('/api/public/home', json={'name': 'Home Patient', 'mobile': '01844444444', 'address': 'House 5, Road 2, Savar', 'day': day, 'slot': 'morning', 'tests': ['CBC', 'NOPE'], **b})  # noqa: E731
    assert book(mobile='123').status_code == 400 and book(day='2000-01-01').status_code == 400 and book(address='').status_code == 400
    r = book()
    assert r.status_code == 200 and r.get_json()['ref'] == 'H-0001'
    h = state(lab)['home'][0]
    assert h['tests'] == ['CBC'] and h['status'] == 'new' and h['mobile'] == '8801844444444' and 'home' not in state(doc)
    assert state(admin)['dash']['homeNew'] == 1
    assert act(doc, 'homeVisit', id=h['id'], status='assigned', staff='Rafiq').status_code == 403
    assert act(mgr, 'homeVisit', id=h['id'], status='assigned').status_code == 400                       # who goes?
    assert act(mgr, 'homeVisit', id=h['id'], status='assigned', staff='Rafiq').status_code == 200
    log = state(admin)['sms']['log']
    assert 'Rafiq' in log[0]['body'] and log[0]['kind'] == 'home' and 'H-0001' in log[1]['body']
    dx = act(mgr, 'dxCreate', patient='Home Patient', mobile='01844444444', codes=['CBC'], paid=0).get_json()['result']
    assert act(lab, 'homeVisit', id=h['id'], status='collected', dxId='D-9999').status_code == 400
    assert act(lab, 'homeVisit', id=h['id'], status='collected', dxId=dx).status_code == 200
    assert state(lab)['home'][0]['dx'] == dx
    nirog.fails.clear()
    assert [book().status_code for _ in range(6)][-1] == 429


def test_owner_daily_summary_sms(fresh, monkeypatch):
    admin, mgr = client('admin'), client('manager')
    assert act(mgr, 'dailySettings', on=True, mobile='01711000000').status_code == 403
    assert act(admin, 'dailySettings', on=True, mobile='12345').status_code == 400
    assert act(admin, 'dailySettings', on=True, mobile='01711000000', hour=0).status_code == 200
    s = state(admin)['daily']
    assert s['on'] and s['hour'] == 0 and 'income' in s['preview'] and 'Patients' in s['preview']['en']
    assert nirog.daily_tick() is True and nirog.daily_tick() is False                                 # once a day
    m = state(admin)['sms']['log'][0]
    assert m['kind'] == 'daily' and m['to'] == '8801711000000' and '৳' in m['body'] and not any(p in m['body'] for p in ('Rokeya', 'Karim'))
    r = act(admin, 'dailySend')
    assert r.status_code == 200 and 'income' in r.get_json()['result'][0]


def test_video_consultation(fresh):
    admin, mgr, pat, doc = client('admin'), client('manager'), client('patient'), client('doctor')
    no = act(pat, 'bookSelf', doc=2, video=True).get_json()['result']
    link = state(pat)['meVideo']['2']
    assert link.startswith('https://meet.jit.si/Nirog-') and len(link) > 35
    assert state(admin)['doctors'][1]['videoNos'] == [no] and 'videoNos' not in state(pat)['doctors'][1]
    assert any(link in m['body'] for m in state(admin)['sms']['log'])
    assert act(admin, 'videoSettings', on=True, base='http://x').status_code == 400
    assert act(admin, 'videoSettings', on=False).status_code == 200
    assert act(mgr, 'book', doc=1, name='Video Off', mobile='01855555555', video=True).status_code == 400
    assert act(admin, 'videoSettings', on=True, base='https://video.example.org/').status_code == 200
    assert act(mgr, 'book', doc=1, name='Video On', mobile='01855555555', video=True).status_code == 200
    d1 = state(doc)['doctors'][0]
    while d1['c'] < d1['l']:
        act(mgr, 'next', doc=1)
        d1 = state(doc)['doctors'][0]
    assert d1['curVideo'].startswith('https://video.example.org/Nirog-')


def test_health_summary_for_doctor_and_patient(fresh):
    admin, doc, pat, lab, anon = client('admin'), client('doctor'), client('patient'), client('lab'), client()
    pid = next(p['id'] for p in admin.get('/api/patients?q=Rokeya').get_json()['patients'])
    s = doc.get(f'/api/summary/{pid}').get_json()
    assert s['patient']['name'] == 'Rokeya Begum' and {'meds', 'diagnoses', 'prescriptions', 'reports', 'abnormal', 'counts'} <= set(s)
    assert lab.get(f'/api/summary/{pid}').status_code == 403 and anon.get(f'/api/summary/{pid}').status_code == 401
    m = pat.get('/api/my/summary').get_json()
    assert m['patient']['code'] and 'prescriptions' in m and doc.get('/api/my/summary').status_code == 403
    c = sqlite3.connect(os.environ['NIROG_DB'])
    assert c.execute("SELECT count(*) FROM audit WHERE kind='view' AND en LIKE 'Opened health summary%'").fetchone()[0] == 1
    c.close()


def test_analyser_automatic_take_in(fresh):
    admin, lab, mgr = client('admin'), client('lab'), client('manager')
    assert act(admin, 'analyserSave', name='Auto Chem', auto=True).status_code == 200
    a = state(admin)['analysers'][0]
    assert a['auto']
    x = act(mgr, 'dxCreate', patient='Auto Patient', codes=['RBS'], paid=150).get_json()['result']
    bc = next(d for d in state(lab)['dx'] if d['id'] == x)['items'][0]['bc']
    r = client().post(f"/api/analyser/{a['token']}", json={'barcode': bc, 'results': {'GLU': '6.2'}})
    assert r.get_json()['applied'] == 0 and state(lab)['analyserQ'][0]['bc'] == bc          # sample not collected yet: waits
    act(lab, 'dxSample', id=x, bc=bc, st='collected')
    r = client().post(f"/api/analyser/{a['token']}", json={'barcode': bc, 'results': {'GLU': '6.4'}})
    assert r.get_json()['applied'] == 1
    it = next(d for d in state(lab)['dx'] if d['id'] == x)['items'][0]
    assert it['val']['glu'] == '6.4' and it['entered'] and not it['verified']                 # a consultant still releases it


def test_prescription_pick_lists_templates_and_paper_fields(fresh):
    mgr, doc, ph, lab = client('manager'), client('doctor'), client('pharmacy'), client('lab')
    to_rokeya(mgr)
    s = state(doc)
    assert any(x['name'] == 'Fever' for x in s['catalog']['symptom']) and s['rxTemplates']       # lists for writing without voice
    assert 'catalog' not in state(lab) and 'rxTemplates' not in state(ph)
    item = next(x for x in s['catalog']['symptom'] if x['name'] == 'Fever')
    assert act(doc, 'catalogSave', kind='symptom', name='Fever', nameBn='জ্বর', active=False, id=item['id']).status_code == 200
    assert act(doc, 'catalogSave', kind='symptom', name='fever').status_code == 409                    # no duplicates; switched off, never deleted
    assert act(doc, 'catalogSave', kind='nope', name='x').status_code == 400
    assert act(lab, 'catalogSave', kind='symptom', name='Thirst').status_code == 403
    tid = act(doc, 'rxTemplateSave', name='My BP', data={'rx': [{'name': 'Atova 10mg', 'dose': '0+0+1', 'when': 'after', 'days': 30}], 'advice': 'Less salt'}).get_json()['result']
    assert next(t for t in state(doc)['rxTemplates'] if t['id'] == tid)['data']['rx'][0]['name'] == 'Atova 10mg'
    rx = [dict(name='Napa 500mg', dose='1+1+1', when='with', days=0, cont=True)]
    assert act(doc, 'consultSave', doc=1, complaint='Fever 3 days\nCough', history='H/O asthma', vitals={'bp': '130/85', 'pulse': 88, 'junk': 'x'},
               diagnosis='Viral fever', invest='CBC\nMy new test', lang='en', rx=rx).status_code == 200
    c = state(doc)['consults']['1']['consult']
    assert c['history'] == 'H/O asthma' and c['vitals'] == {'bp': '130/85', 'pulse': '88'} and c['lang'] == 'en'
    assert c['rx'][0]['cont'] is True and c['rx'][0]['when'] == 'with'
    cid = c['id']
    assert act(doc, 'consultFinalize', doc=1).status_code == 200
    cat = state(doc)['catalog']
    assert any(x['name'] == 'My new test' for x in cat['test'])                                          # new tests join the list
    assert next(x for x in cat['diagnosis'] if x['name'] == 'Viral fever')['used'] >= 1
    paper = ph.get(f'/api/consult/{cid}').get_json()                                                     # the pharmacy sees medicines, not the clinical notes
    assert paper['lang'] == 'en' and 'history' not in paper and 'vitals' not in paper


def test_rich_demo_fills_every_screen(fresh):
    nirog.RICH_DEMO = True
    try:
        nirog.init_db(reset=True)
        admin, doc, lab = client('admin'), client('doctor'), client('lab')
        assert state(admin)['dx'] and state(lab)['dx']
        a = admin.get('/api/analytics?days=365').get_json()
        assert a['totals']['income'] > 0 and a['totals']['expense'] > 0 and a['totals']['orders'] > 1000 and a['depts']
        with nirog.app.app_context():
            pid = nirog.one("SELECT patient_id FROM consult WHERE status='final' GROUP BY patient_id HAVING count(*)>2 LIMIT 1")['patient_id']
        h = doc.get(f'/api/patients/{pid}').get_json()
        assert h['patient']['chronic'] and len(h['vitals']) > 2
        assert admin.get(f'/api/reports?from={nirog.day_plus(-30)}&to={nirog.today()}').status_code == 200
        nirog.init_db()                                                                # runs once only
        with nirog.app.app_context():
            assert nirog.one("SELECT count(*) n FROM meta WHERE k='demo_rich'")['n'] == 1
    finally:
        nirog.RICH_DEMO = False
        nirog.init_db(reset=True)


def test_referral_commission_rules_payouts_and_statement(fresh):
    admin, mgr, lab = client('admin'), client('manager'), client('lab')
    rid = act(admin, 'referrerSave', name='Dr. Outside Referrer', kind='doctor', mobile='01800000000', rate=10).get_json()['result']
    assert act(admin, 'referrerSave', name='dr. outside referrer').status_code == 400                       # one name, once
    assert act(admin, 'referrerSave', name='X', rate=150).status_code == 400
    assert act(mgr, 'referrerSave', name='Y').status_code == 403 and act(mgr, 'referralPay', referrer=rid, amount=1).status_code == 403
    assert act(admin, 'referralRuleSave', referrer=rid, scope='test', k='ECG', mode='fixed', value=100).status_code == 200
    assert act(admin, 'referralRuleSave', referrer=rid, scope='dept', k='Haematology', mode='pct', value=20).status_code == 200
    assert act(admin, 'referralRuleSave', referrer=rid, scope='test', k='NOPE', value=5).status_code == 404
    # the front desk picks the referrer by name and never sees rates or money
    sm = state(mgr)
    me = next(r for r in sm['referrers'] if r['id'] == rid)
    assert 'rate' not in me and next(r for r in state(admin)['referrers'] if r['id'] == rid)['rate'] == 10
    assert mgr.get('/api/referrals').status_code == 403 and mgr.get(f'/api/referrals/{rid}').status_code == 403
    dx = act(mgr, 'dxCreate', patient='Ref Patient', mobile='01811111111', codes=['CBC', 'ECG', 'RBS'], discount=115, paid=500, referrerId=rid).get_json()['result']
    # the discount is shared by price: CBC 540 x 20% = 108 (department rule), ECG fixed 100 (test rule), RBS 135 x 10% = 14 (own rate)
    items = next(d for d in state(admin)['dx'] if d['id'] == dx)['items']
    assert [i['comm'] for i in items] == [108, 100, 14]
    assert all('comm' not in i for i in next(d for d in state(mgr)['dx'] if d['id'] == dx)['items'])
    assert all('comm' not in i for i in next(d for d in state(lab)['dx'] if d['id'] == dx)['items'])
    assert next(d for d in state(mgr)['dx'] if d['id'] == dx)['ref'] == 'Dr. Outside Referrer'
    # a new rate is for new invoices; the old one keeps what it earned
    assert act(admin, 'referrerSave', id=rid, name='Dr. Outside Referrer', rate=50).status_code == 200
    day = state(admin)['today']
    rows = admin.get(f'/api/referrals?from={day}&to={day}').get_json()['referrers']
    me = next(r for r in rows if r['id'] == rid)
    assert me['earned'] == 222 and me['balance'] == 222 and me['invoices'] == 1 and me['gross'] == 1150 and me['discount'] == 115 and len(me['rules']) == 2
    # pay out: never more than owed, counted as the day's expense, kept for ever
    assert act(admin, 'referralPay', referrer=rid, amount=300).status_code == 400
    assert act(admin, 'referralPay', referrer=rid, amount=200, method='bkash', noteText='Nov').status_code == 200
    rep = admin.get(f'/api/reports?from={day}&to={day}').get_json()
    assert any(e['head'] == 'Referral commission' and e['amount'] == 200 for e in rep['expenses'])
    assert next(r for r in rep['referrals'] if r['referrerId'] == rid)['commission'] == 222
    st = admin.get(f'/api/referrals/{rid}?from={day}&to={day}').get_json()
    assert st['opening'] == 0 and st['earned'] == 222 and st['paid'] == 200 and st['closing'] == 22 and st['invoices'][0]['id'] == dx
    assert st['invoices'][0]['net'] == 1035 and st['payouts'][0]['method'] == 'bkash'
    c = sqlite3.connect(os.environ['NIROG_DB'])
    with pytest.raises(sqlite3.DatabaseError):
        c.execute('UPDATE referral_payout SET amount=1')
    with pytest.raises(sqlite3.DatabaseError):
        c.execute('DELETE FROM referral_payout')
    c.close()
    # a name typed at the counter becomes a referrer at 0%; "Self" is nobody
    dx2 = act(mgr, 'dxCreate', patient='Typed Ref', codes=['RBS'], paid=150, ref='  Dr.  Brand New ').get_json()['result']
    new = next(r for r in state(admin)['referrers'] if r['name'] == 'Dr. Brand New')
    assert new['rate'] == 0 and next(d for d in state(admin)['dx'] if d['id'] == dx2)['referrerId'] == new['id']
    dx3 = act(mgr, 'dxCreate', patient='Walk In', codes=['RBS'], paid=150, ref='self').get_json()['result']
    assert next(d for d in state(admin)['dx'] if d['id'] == dx3)['referrerId'] is None
    # correcting the referrer of an invoice needs a reason and works the commission out again
    assert act(admin, 'dxReferrer', id=dx3, referrerId=rid).status_code == 400
    assert act(admin, 'dxReferrer', id=dx3, referrerId=rid, reason='Wrong at the counter').get_json()['result'] == 75     # RBS 150 at today's 50%
    assert admin.get(f'/api/referrals?from={day}&to={day}').get_json()['referrers'][0]['balance'] >= 0
    me = next(r for r in admin.get(f'/api/referrals?from={day}&to={day}').get_json()['referrers'] if r['id'] == rid)
    assert me['earned'] == 297 and me['balance'] == 97
    # a cancelled invoice earns nothing; a switched-off referrer cannot be picked
    assert act(admin, 'dxCancel', id=dx3, reason='Duplicate').status_code == 200
    me = next(r for r in admin.get(f'/api/referrals?from={day}&to={day}').get_json()['referrers'] if r['id'] == rid)
    assert me['earned'] == 222 and me['balance'] == 22
    assert act(admin, 'referrerSave', id=rid, name='Dr. Outside Referrer', rate=50, active=False).status_code == 200
    assert act(mgr, 'dxCreate', patient='Off', codes=['RBS'], referrerId=rid).status_code == 400
    assert act(mgr, 'dxCreate', patient='Off', codes=['RBS'], ref='Dr. Outside Referrer').status_code == 400
    assert all(r['id'] != rid for r in state(mgr)['referrers'])
    # rules can be taken off, and the change is in the audit log
    assert act(admin, 'referralRuleSave', referrer=rid, scope='test', k='ECG', value='').status_code == 200
    assert len(next(r for r in admin.get('/api/referrals').get_json()['referrers'] if r['id'] == rid)['rules']) == 1
    assert any('Referral rule removed' in a['m'][0] for a in state(admin)['aud'])


def test_referrers_are_made_from_names_on_old_invoices(fresh):
    mgr = client('manager')
    dx = act(mgr, 'dxCreate', patient='Old Ref', codes=['CBC'], paid=600).get_json()['result']
    c = sqlite3.connect(os.environ['NIROG_DB'])
    c.execute("UPDATE dx_order SET ref='Dr. From Before', referrer_id=NULL WHERE id=?", (dx,))
    c.execute('UPDATE dx_item SET comm=NULL WHERE order_id=?', (dx,))
    c.execute("INSERT INTO meta (tenant_id,k,v) VALUES (1,'refpct:Dr. From Before','5')")
    c.execute("DELETE FROM meta WHERE k='referrers_v1'")
    c.commit()
    nirog.init_db()
    r = c.execute("SELECT id, rate FROM referrer WHERE name='Dr. From Before'").fetchone()
    assert r and r[1] == 5
    assert c.execute('SELECT referrer_id FROM dx_order WHERE id=?', (dx,)).fetchone()[0] == r[0]
    assert c.execute('SELECT comm FROM dx_item WHERE order_id=?', (dx,)).fetchone()[0] == 30      # 600 x 5%
    assert c.execute("SELECT count(*) FROM referrer WHERE name IN ('Dr. Nusrat Jahan', 'Dr. Kamrul Islam')").fetchone()[0] == 2   # the demo's own invoices
    c.close()


def tiny_png():
    import io
    from PIL import Image
    b = io.BytesIO()
    Image.new('RGB', (60, 40), (200, 30, 30)).save(b, 'PNG')
    return b.getvalue()


def test_results_as_files_and_patient_download(fresh):
    import base64
    import io
    import zipfile
    admin, mgr, lab, cons, doc, anon = client('admin'), client('manager'), client('lab'), client('consultant'), client('doctor'), client()
    # a test with no parameters is reported as a file (X-ray, USG, ECG tracing, an outside lab's PDF)
    assert act(admin, 'testSave', isNew=True, code='XRC', name='X-ray chest PA', dept='Radiology', price=500, sample='', params=[]).status_code == 200
    dx = act(mgr, 'dxCreate', patient='File Patient', mobile='01822222222', codes=['XRC', 'RBS'], paid=0).get_json()['result']
    x = next(d for d in state(lab)['dx'] if d['id'] == dx)
    xr, rbs = x['items'][0]['bc'], x['items'][1]['bc']
    png, pdf = tiny_png(), b'%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF'
    b64 = lambda raw: base64.b64encode(raw).decode()      # noqa: E731
    up = lambda c, bc, mime, raw, label='': act(c, 'resultFileAdd', id=dx, bc=bc, filename='scan', mime=mime, data=b64(raw), label=label)   # noqa: E731
    assert act(lab, 'dxResult', id=dx, bc=xr, val={}).status_code == 400            # its result is a file
    assert act(cons, 'dxVerify', id=dx, bc=xr).status_code == 400                   # nothing attached yet
    assert up(lab, xr, 'image/jpeg', png).status_code == 400 and up(lab, xr, 'text/html', b'<b>').status_code == 400
    assert up(mgr, xr, 'image/png', png).status_code == 403 and up(doc, xr, 'image/png', png).status_code == 403
    assert up(lab, rbs, 'application/pdf', pdf).status_code == 400                  # sample not collected yet
    wrong = up(lab, xr, 'image/png', png, 'Wrong patient').get_json()['result']
    assert next(d for d in state(lab)['dx'] if d['id'] == dx)['items'][0]['entered'] is True
    assert act(lab, 'resultFileWithdraw', id=dx, bc=xr, file=wrong, reason='').status_code == 400
    assert act(lab, 'resultFileWithdraw', id=dx, bc=xr, file=wrong, reason='Wrong patient picture').status_code == 200
    it = next(d for d in state(lab)['dx'] if d['id'] == dx)['items'][0]
    assert it['entered'] is False and it['files'] == []                              # the lab does not see withdrawn files ...
    assert next(d for d in state(admin)['dx'] if d['id'] == dx)['items'][0]['files'][0]['withdrawn']['reason'] == 'Wrong patient picture'   # ... the admin does
    assert act(cons, 'dxVerify', id=dx, bc=xr).status_code == 400
    good = up(lab, xr, 'image/png', png, 'Chest PA view').get_json()['result']
    act(lab, 'dxSample', id=dx, bc=rbs, st='collected')
    act(lab, 'dxResult', id=dx, bc=rbs, val={'glu': '6.1'})
    att = up(lab, rbs, 'application/pdf', pdf, 'Glucometer print').get_json()['result']   # any test can carry a file next to its numbers
    # staff can open files; the pharmacy cannot; a withdrawn file is the admin's only
    assert lab.get(f'/api/result-file/{good}').status_code == 200 and doc.get(f'/api/result-file/{good}').status_code == 200
    assert client('pharmacy').get(f'/api/result-file/{good}').status_code == 403 and anon.get(f'/api/result-file/{good}').status_code == 401
    assert lab.get(f'/api/result-file/{wrong}').status_code == 403 and admin.get(f'/api/result-file/{wrong}').status_code == 200
    token = x['token']
    assert anon.get(f'/api/public/report/{token}/file/{good}').status_code == 404 and anon.get(f'/api/public/report/{token}/zip').status_code == 404
    for bc in (xr, rbs):
        assert act(cons, 'dxVerify', id=dx, bc=bc).status_code == 200
    assert up(lab, xr, 'image/png', png).status_code == 400                          # verified: no more changes
    assert act(admin, 'resultFileWithdraw', id=dx, bc=xr, file=good, reason='Too late now').status_code == 400
    assert anon.get(f'/api/public/report/{token}/zip').status_code == 404             # still owed
    act(mgr, 'pay', id=x['inv'])
    r = anon.get(f'/api/public/report/{token}').get_json()
    assert r['state'] == 'ready' and [f['id'] for i in r['report']['items'] for f in i['files']] == [good, att]
    f = anon.get(f'/api/public/report/{token}/file/{good}')
    assert f.status_code == 200 and f.data == png and f.mimetype == 'image/png' and f.headers['X-Content-Type-Options'] == 'nosniff'
    assert anon.get(f'/api/public/report/{token}/file/{wrong}').status_code == 404
    assert 'attachment' in anon.get(f'/api/public/report/{token}/file/{att}?download=1').headers['Content-Disposition']
    z = zipfile.ZipFile(io.BytesIO(anon.get(f'/api/public/report/{token}/zip').data))
    names = z.namelist()
    assert names[0] == f'Report-{dx}.pdf' and len(names) == 3 and z.read(names[1]) == png and z.read(names[2]) == pdf
    assert mgr.get(f'/api/report/{dx}/zip').status_code == 200 and client('pharmacy').get(f'/api/report/{dx}/zip').status_code == 403
    rep = anon.get(f'/api/public/report/{token}/pdf').data
    assert rep.count(b'/Type /Page') - rep.count(b'/Type /Pages') == 2 and b'/Subtype /Image' in rep    # the picture is printed on a page after the report
    c = sqlite3.connect(os.environ['NIROG_DB'])
    with pytest.raises(sqlite3.DatabaseError):
        c.execute('DELETE FROM result_file')
    with pytest.raises(sqlite3.DatabaseError):
        c.execute("UPDATE result_file SET data=x'00'")
    assert any('Result file opened by link' in a[0] for a in c.execute("SELECT en FROM audit WHERE kind='view'"))
    c.close()
    pid = next(p for p in admin.get('/api/patients?q=File Patient').get_json()['patients'])['id']
    assert next(r for r in admin.get(f'/api/summary/{pid}').get_json()['reports'] if r['id'] == dx)['files'] == 2
