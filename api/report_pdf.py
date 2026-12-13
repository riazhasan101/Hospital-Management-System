"""Lab report as a PDF (A4). Used by the patient report portal and by staff "Download PDF".

Latin text only: reportlab does not shape Bangla, so a name typed in Bangla prints as boxes here
(the on-screen/print version in the web app handles Bangla).
"""
import io
import os
import time

from reportlab.graphics.barcode import qrencoder
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

VIOLET, PINK, INK, SOFT, TINT, LINE = '#0b6b3a', '#b4301f', '#0f2219', '#5a6d62', '#f3f6f2', '#dbe3dc'
DEEP, LIME = '#05301c', '#8cc63f'
LOGO = os.path.join(os.path.dirname(__file__), 'assets', 'logo.png')
if not os.path.exists(LOGO):
    LOGO = None
REG, BOLD = 'Helvetica', 'Helvetica-Bold'
PLAIN = str.maketrans({'⁹': '^9', '⁶': '^6', '³': '^3', '²': '^2', '₂': '2', '–': '-', '—': '-', '’': "'", '“': '"', '”': '"', '≥': '>=', '≤': '<=', '৳': 'Tk '})
for d in ('/usr/share/fonts/truetype/dejavu', os.path.join(os.path.dirname(__file__), 'fonts')):
    try:  # a Unicode font, when the server has one, keeps signs like ⁹ and µ exact
        pdfmetrics.registerFont(TTFont('NirogSans', os.path.join(d, 'DejaVuSans.ttf')))
        pdfmetrics.registerFont(TTFont('NirogSans-Bold', os.path.join(d, 'DejaVuSans-Bold.ttf')))
        REG, BOLD, PLAIN = 'NirogSans', 'NirogSans-Bold', {}
        break
    except Exception:
        pass


def tx(v):
    return str(v if v is not None else '').translate(PLAIN)


def qr_matrix(data):
    q = qrencoder.QRCode(None, qrencoder.QRErrorCorrectLevel.M)
    q.addData(data)
    q.make()
    n = q.getModuleCount()
    return [''.join('1' if q.isDark(r, c) else '0' for c in range(n)) for r in range(n)]


def flag(p, value, sex):
    if p.get('type') == 'text':
        return ''
    try:
        v = float(value)
    except (TypeError, ValueError):
        return ''
    lo, hi = p['ref']['f' if sex == 'f' else 'm']
    return 'L' if v < lo else 'H' if v > hi else ''


def build(r, images=None):
    """r: the dict made by app.report_data(); images: {file id: bytes} of pictures attached as results, printed on pages after the report."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    c.setTitle(f"Report {r['id']} - {tx(r['patient'])}")
    c.setAuthor(tx(r['hospital']['name'][0]))
    W, H = A4
    L, R = 42, W - 42
    page = [1]

    def stamp(ms):
        return time.strftime('%d %b %Y, %I:%M %p', time.gmtime(ms / 1000 + r['utcOffsetMin'] * 60)) if ms else '-'

    def footer():
        h = r['hospital']
        c.setFillColor(VIOLET); c.rect(0, 0, W, 40, stroke=0, fill=1)
        c.setFillColor(LIME); c.rect(0, 40, W * 0.4, 3, stroke=0, fill=1)
        c.setFillColor('#4ea340'); c.rect(W * 0.4, 40, W * 0.3, 3, stroke=0, fill=1)
        c.setFillColor('#0b6b3a'); c.rect(W * 0.7, 40, W * 0.3, 3, stroke=0, fill=1)
        bits = [f"Tel {h['phone']}" if h.get('phone') else '', h.get('email', ''), h['address'][0]]
        line = tx('     |     '.join(b for b in bits if b))
        size = 8
        while size > 5.5 and pdfmetrics.stringWidth(line, REG, size) > W - 100:
            size -= 0.25
        c.setFillColor('#ffffff'); c.setFont(REG, size); c.drawCentredString(W / 2, 22, line)
        c.setFont(REG, 7)
        if h.get('hours'):
            c.drawCentredString(W / 2, 11, tx(h['hours']))
        c.drawRightString(R, 4, f'Page {page[0]}'); c.drawString(L, 4, f"Verification code {r['code']}")

    def header():
        h = r['hospital']
        c.setFillColor(LIME); c.rect(0, H - 9, W * 0.4, 9, stroke=0, fill=1)
        c.setFillColor('#4ea340'); c.rect(W * 0.4, H - 9, W * 0.3, 9, stroke=0, fill=1)
        c.setFillColor(VIOLET); c.rect(W * 0.7, H - 9, W * 0.3, 9, stroke=0, fill=1)
        if LOGO and h.get('logo'):
            lw = 150; lh_ = lw * 332 / 1000
            c.drawImage(LOGO, L, H - 22 - lh_, width=lw, height=lh_, mask='auto')
        else:
            c.setFillColor(VIOLET); c.roundRect(L, H - 62, 42, 42, 9, stroke=0, fill=1)
            c.setFillColor('#d6f08a'); c.setFont(BOLD, 22); c.drawCentredString(L + 21, H - 49, tx((h.get('short') or h['name'])[0])[:1].upper())
            name, size = tx(h['name'][0]), 17
            room = (R - (L + 54)) - (150 if r.get('url') else 130)
            while size > 9.5 and pdfmetrics.stringWidth(name, BOLD, size) > room:
                size -= 0.5
            c.setFillColor(VIOLET); c.setFont(BOLD, size); c.drawString(L + 54, H - 38, name)
            c.setFont(REG, 8.5); c.setFillColor(SOFT)
            if h.get('tagline'):
                c.drawString(L + 54, H - 52, tx(h['tagline'])[:80])
        right = R - (60 if r.get('url') else 0)
        c.setFont(REG, 8); c.setFillColor(SOFT)
        yy = H - 30
        for ln in simpleSplit(tx(h['address'][0]), REG, 8, 150)[:3]:
            c.drawRightString(right, yy, ln); yy -= 10
        if h.get('phone'):
            c.setFont(BOLD, 8.5); c.setFillColor(INK); c.drawRightString(right, yy, tx(f"Hotline: {h['phone']}")); yy -= 10
        if h.get('email'):
            c.setFont(REG, 8); c.setFillColor(SOFT); c.drawRightString(right, yy, tx(h['email']))
        y = H - 74
        if r.get('url'):
            m = qr_matrix(r['url']); n = len(m); s = 48 / n
            c.setFillColor(INK)
            for i, row in enumerate(m):
                for j, ch in enumerate(row):
                    if ch == '1':
                        c.rect(R - 48 + j * s, H - 20 - (i + 1) * s, s + 0.05, s + 0.05, stroke=0, fill=1)
            c.setFont(REG, 6); c.setFillColor(SOFT); c.drawRightString(R, H - 72, 'Scan to verify')
        c.setStrokeColor(VIOLET); c.setLineWidth(1.4); c.line(L, y - 4, R, y - 4)
        return y - 18

    def patient_box(y):
        c.setFillColor(TINT); c.roundRect(L, y - 62, R - L, 62, 6, stroke=0, fill=1)
        rows = (('Patient', r['patient'], 'Invoice', r['id']), ('Age / Sex', f"{r['age'] or '-'} Y / {'Female' if r['sex'] == 'f' else 'Male'}", 'Received', stamp(r['at'])),
                ('Referred by', r['ref'] or 'Self', 'Reported', stamp(r['reportedAt'])))
        for i, (a, b, d, e) in enumerate(rows):
            yy = y - 17 - i * 17
            c.setFont(REG, 8); c.setFillColor(SOFT); c.drawString(L + 12, yy, a); c.drawString(L + 300, yy, d)
            c.setFont(BOLD if i == 0 else REG, 9.5); c.setFillColor(INK); c.drawString(L + 78, yy, tx(b)[:44]); c.drawString(L + 350, yy, tx(e)[:30])
        return y - 78

    def new_page():
        footer(); c.showPage(); page[0] += 1
        return header()

    y = patient_box(header())
    col = (L, L + 190, L + 262, L + 322, L + 420)   # test, result, unit, reference, range bar
    depts = []
    for it in r['items']:
        if it['t']['dept'] not in depts:
            depts.append(it['t']['dept'])
    for dept in depts:
        if y < 170:
            y = new_page()
        c.setFillColor(VIOLET); c.roundRect(L, y - 16, R - L, 18, 4, stroke=0, fill=1)
        c.setFillColor('#ffffff'); c.setFont(BOLD, 9.5); c.drawString(L + 10, y - 11, tx(dept))
        y -= 30
        for it in (i for i in r['items'] if i['t']['dept'] == dept):
            t = it['t']
            if y < 150:
                y = new_page()
            c.setFillColor(INK); c.setFont(BOLD, 10.5); c.drawString(L, y, tx(t['name']))
            c.setFont(REG, 7.5); c.setFillColor(SOFT)
            c.drawRightString(R, y, tx(f"{'Sample: ' + t['sample'] + '   ' if t['sample'] else ''}No. {it['bc']}"))
            y -= 14
            numeric = [p for p in t['params'] if p.get('type') != 'text']
            if numeric:
                c.setFont(REG, 7.5); c.setFillColor(SOFT)
                for x, h in zip(col, ('Test', 'Result', 'Unit', 'Reference range', '')):
                    c.drawString(x, y, h)
                c.setStrokeColor(LINE); c.setLineWidth(0.6); c.line(L, y - 4, R, y - 4)
                y -= 17
            for p in t['params']:
                val = it['val'].get(p['k'], '')
                if p.get('type') == 'text':
                    lines = simpleSplit(tx(val) or '-', REG, 9.5, R - L - 96)
                    if y - 13 * len(lines) < 75:
                        y = new_page()
                    c.setFont(BOLD, 9); c.setFillColor(INK); c.drawString(L, y, tx(p['name']))
                    c.setFont(REG, 9.5)
                    for ln in lines:
                        c.drawString(L + 96, y, ln); y -= 13
                    y -= 3
                    continue
                if y < 75:
                    y = new_page()
                f = flag(p, val, r['sex'])
                lo, hi = p['ref']['f' if r['sex'] == 'f' else 'm']
                c.setFont(REG, 9.5); c.setFillColor(INK); c.drawString(col[0], y, tx(p['name'])[:38])
                c.setFont(BOLD if f else REG, 10); c.setFillColor(PINK if f else INK)
                c.drawString(col[1], y, tx(val) + (f'  {f}' if f else ''))
                c.setFont(REG, 8.5); c.setFillColor(SOFT); c.drawString(col[2], y, tx(p.get('unit', '')))
                c.drawString(col[3], y, f'{lo:g} - {hi:g}')
                try:  # where the value sits: the shaded middle third is the reference range
                    v = float(val); bw = R - col[4]; span = (hi - lo) or 1
                    pos = min(max((v - (lo - span)) / (3 * span), 0), 1)
                    c.setFillColor(LINE); c.roundRect(col[4], y + 1, bw, 4, 2, stroke=0, fill=1)
                    c.setFillColor('#bcd9a6'); c.rect(col[4] + bw / 3, y + 1, bw / 3, 4, stroke=0, fill=1)
                    c.setFillColor(PINK if f else VIOLET); c.circle(col[4] + pos * bw, y + 3, 3.2, stroke=0, fill=1)
                except (TypeError, ValueError):
                    pass
                c.setStrokeColor('#e9eee9'); c.setLineWidth(0.5); c.line(L, y - 5, R, y - 5)
                y -= 17
            for fa in it.get('files', []):          # the same lines as ReportSheet.jsx
                if y < 90:
                    y = new_page()
                kind = 'PDF, given with this report' if fa['mime'] == 'application/pdf' else 'picture, on a page after this report'
                c.setFont(BOLD, 9); c.setFillColor(VIOLET); c.drawString(L, y, 'Attached')
                c.setFont(REG, 9); c.setFillColor(INK); c.drawString(L + 60, y, tx(f"{fa['label']}  ({kind})")[:100])
                y -= 15
            y -= 10
    if y < 170:
        y = new_page()
    y = 112                                   # signatures sit at the very end of the last page, just above the footer
    c.setStrokeColor(INK); c.setLineWidth(0.6)
    c.line(L, y, L + 150, y); c.line(R - 170, y, R, y)
    c.setFont(REG, 8.5); c.setFillColor(INK)
    c.drawString(L, y - 12, 'Medical technologist')
    c.setFont(BOLD, 9); c.drawString(R - 170, y - 12, tx(r['verifiedBy'] or 'Consultant')[:36])
    c.setFont(REG, 8.5); c.drawString(R - 170, y - 24, 'Consultant pathologist')
    c.setFont(REG, 7); c.setFillColor(SOFT)
    c.drawString(L, y - 44, 'H = above the reference range, L = below it. Results should be read together with the clinical picture.')
    c.drawString(L, y - 54, 'This report was approved electronically; its authenticity can be checked with the verification code.')
    footer()
    for it in r['items']:
        for fa in it.get('files', []):
            data = (images or {}).get(fa['id'])
            if not data:
                continue
            c.showPage(); page[0] += 1
            y = header()
            c.setFont(BOLD, 10.5); c.setFillColor(INK); c.drawString(L, y, tx(f"{it['t']['name']} - {fa['label']}")[:80])
            c.setFont(REG, 7.5); c.setFillColor(SOFT); c.drawRightString(R, y, tx(f"{r['patient']} | Invoice {r['id']} | No. {it['bc']}")[:70])
            try:
                img = ImageReader(io.BytesIO(data))
                iw, ih = img.getSize()
                bw, bh = R - L, y - 14 - 60
                sc = min(bw / iw, bh / ih)
                w, h = iw * sc, ih * sc
                c.drawImage(img, L + (bw - w) / 2, y - 14 - h, width=w, height=h)
            except Exception:
                c.setFont(REG, 9); c.setFillColor(INK); c.drawString(L, y - 30, 'This picture could not be printed here; it is in the download with this report.')
            footer()
    c.save()
    return buf.getvalue()
