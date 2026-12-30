"""Vytvorí tri návrhy tlačených kartičiek Talira: tlačové PDF (CMYK, spadávka 3 mm) a náhľady PNG.

    python -m pip install segno zxing-cpp pymupdf pillow reportlab
    python marketing/karticky/vytvor-karticky.py

QR kód vzniká lokálne (segno) a po vykreslení sa prečíta z hotového PDF (zxing-cpp).
Dianine napísané slová: ulož pismo/podpis.png, pismo/nalepka.png alebo pismo/odkaz.png
(čierne na priehľadnom pozadí, aspoň 1200 px na šírku) a spusti znova. Miesta ukazujú obrázky *-miesto-na-pismo.png.
"""
import io, re, sys, tempfile, urllib.request
from pathlib import Path

import pymupdf, segno, zxingcpp
from PIL import Image, ImageDraw
from reportlab.lib.colors import CMYKColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

TU = Path(__file__).resolve().parent
KOREN = TU.parent.parent
ADRESA = 'https://talira.sk/prihlasenie?ref=karticka'
MM = 72 / 25.4
SPAD = 3

# Farby z bloku DIZAJN TALIRA (web/index.html), približne prevedené do CMYK
CIERNA = CMYKColor(0, 0, 0, 1)
BIELA = CMYKColor(0, 0, 0, 0)
MAGENTA = CMYKColor(0, 1, .15, 0)      # #E4016F
RUZOVA = CMYKColor(0, .6, 0, 0)        # #FF80BD
LIMETKA = CMYKColor(.38, 0, .75, 0)    # #A8FD63

PISMA = {
    'U300': 'Unbounded:wght@300', 'U600': 'Unbounded:wght@600',
    'F400': 'Figtree:wght@400', 'F600': 'Figtree:wght@600',
    'P400i': 'Playfair+Display:ital,wght@1,400',
}


def nacitaj_pisma():
    sklad = Path(tempfile.gettempdir()) / 'talira-pisma'
    sklad.mkdir(exist_ok=True)
    for meno, rodina in PISMA.items():
        subor = sklad / f'{meno}.ttf'
        if not subor.exists():
            css = urllib.request.urlopen('https://fonts.googleapis.com/css2?family=' + rodina, timeout=30).read().decode()
            subor.write_bytes(urllib.request.urlopen(re.search(r'https://[^)]+\.ttf', css)[0], timeout=30).read())
        pdfmetrics.registerFont(TTFont(meno, str(subor)))


def nacitaj_logo():
    svg = (KOREN / 'docs/logo/talira-logo.svg').read_text(encoding='utf8')
    vx, vy, vs, vv = map(float, re.search(r'viewBox="([^"]+)"', svg)[1].split())
    cesty = []
    for g in re.finditer(r'<g transform="([^"]+)">(.*?)</g>', svg, re.S):
        a, e, d, f = 1, 0, 1, 0
        for druh, hodnoty in re.findall(r'(translate|scale)\(([^)]+)\)', g[1]):
            x, y = map(float, hodnoty.split())
            if druh == 'translate':
                e, f = e + a * x, f + d * y
            else:
                a, d = a * x, d * y
        for p in re.findall(r'\sd="([^"]+)"', g[2]):
            prikazy = []
            for pismeno, cisla in re.findall(r'([A-Za-z])([^A-Za-z]*)', p):
                assert pismeno in 'MLCZ', f'neznámy príkaz v logu: {pismeno}'
                n = [float(c) for c in re.findall(r'-?\d*\.?\d+', cisla)]
                prikazy.append((pismeno, [(a * n[i] + e - vx, d * n[i + 1] + f - vy) for i in range(0, len(n), 2)]))
            cesty.append(prikazy)
    return cesty, vs, vv


class Strana:
    """Kreslenie v milimetroch, začiatok v ľavom hornom rohu orezanej kartičky."""

    def __init__(self, c, sirka, vyska):
        self.c, self.s, self.v = c, sirka, vyska
        self.miesta = []

    def x(self, x): return (x + SPAD) * MM
    def y(self, y): return (self.v + SPAD - y) * MM

    def blok(self, x, y, s, v, farba):
        self.c.setFillColor(farba)
        self.c.rect(self.x(x), self.y(y + v), s * MM, v * MM, stroke=0, fill=1)

    def kruh(self, x, y, r, farba):
        self.c.setFillColor(farba)
        self.c.circle(self.x(x), self.y(y), r * MM, stroke=0, fill=1)

    def ciara(self, x1, x2, y):
        self.c.setStrokeColor(CIERNA); self.c.setLineWidth(.5)
        self.c.line(self.x(x1), self.y(y), self.x(x2), self.y(y))

    def sirka_textu(self, casti, pt):
        return sum(pdfmetrics.stringWidth(t, f, pt) for t, f in casti) / MM

    def text(self, x, y, casti, pt, farba=CIERNA, zarovnaj='vlavo'):
        """casti = text (Figtree) alebo zoznam (text, písmo); y je účiarie."""
        if isinstance(casti, str): casti = [(casti, 'F400')]
        sirka = self.sirka_textu(casti, pt)
        x -= {'vlavo': 0, 'stred': sirka / 2, 'vpravo': sirka}[zarovnaj]
        self.c.setFillColor(farba)
        for t, f in casti:
            self.c.setFont(f, pt)
            self.c.drawString(self.x(x), self.y(y), t)
            x += self.sirka_textu([(t, f)], pt)

    def logo(self, x, y, sirka):
        cesty, vs, _ = LOGO
        k = sirka / vs
        self.c.setFillColor(CIERNA)
        for prikazy in cesty:
            p = self.c.beginPath()
            for pismeno, body in prikazy:
                b = [(self.x(x + bx * k), self.y(y + by * k)) for bx, by in body]
                if pismeno == 'M':
                    p.moveTo(*b[0])
                    for q in b[1:]: p.lineTo(*q)
                elif pismeno == 'L':
                    for q in b: p.lineTo(*q)
                elif pismeno == 'C':
                    for i in range(0, len(b), 3): p.curveTo(*b[i], *b[i + 1], *b[i + 2])
                else:
                    p.close()
            self.c.drawPath(p, stroke=0, fill=1, fillMode=1)

    def qr(self, x, y, velkost):
        """velkost bez tichej zóny; okolo musí ostať biela aspoň 4 moduly."""
        m = [list(r) for r in QR.matrix]
        k = velkost / len(m)
        p = self.c.beginPath()
        for r, riadok in enumerate(m):
            s = 0
            while s < len(riadok):
                if riadok[s]:
                    z = s
                    while s < len(riadok) and riadok[s]: s += 1
                    p.rect(self.x(x + z * k), self.y(y + (r + 1) * k), (s - z) * k * MM, k * MM)
                else:
                    s += 1
        self.c.setFillColor(CIERNA)
        self.c.drawPath(p, stroke=0, fill=1, fillMode=1)

    def rukou(self, meno, x, y, s, v):
        """Miesto na Dianine napísané slová. Vráti True, keď už sú dodané."""
        self.miesta.append((x, y, s, v))
        subor = TU / 'pismo' / f'{meno}.png'
        if not subor.exists(): return False
        obr = Image.open(subor).convert('RGBA')
        obr = obr.crop(obr.getchannel('A').getbbox())
        k = min(s / obr.width, v / obr.height)
        biely = Image.new('L', obr.size, 255)
        biely.paste(obr.convert('L'), mask=obr.getchannel('A'))
        self.c.drawImage(ImageReader(biely), self.x(x), self.y(y + obr.height * k), obr.width * k * MM, obr.height * k * MM)
        return True


# ---------------------------------------------------------------- návrhy

def podpis_predna(k):
    k.logo(12.5, 7.5, 60)
    pt, y = 8.5, 46
    pred, zvyr, po = [('Zľavy  ', 'F400')], [('od 40 %', 'F600')], [('  zo slovenských e-shopov', 'F400')]
    x = (85 - k.sirka_textu(pred + zvyr + po, pt)) / 2
    zx = x + k.sirka_textu(pred, pt)
    k.blok(zx - .7, y - 3, k.sirka_textu(zvyr, pt) + 1.4, 4.1, LIMETKA)
    k.text(x, y, pred + zvyr + po, pt)


def podpis_zadna(k):
    k.qr(7, 11, 33)
    k.text(47, 14.2, [('Zľavy,', 'U300')], 12)
    k.text(47, 19.8, [('ktoré by ti', 'U300')], 12)
    k.text(47, 25.4, [('inak ', 'U300'), ('unikli.', 'P400i')], 12)
    k.rukou('podpis', 47, 29, 32, 10)
    k.text(47, 44, [('talira.sk', 'F600')], 10)


def nalepka_predna(k):
    k.kruh(67.5, 40, 25.5, MAGENTA)
    c = k.c
    c.saveState()
    c.translate(k.x(63.5), k.y(37)); c.rotate(6)
    c.setFillColor(BIELA)
    c.setFont('U300', 13); c.drawString(-15.5 * MM, 6.2 * MM, 'od')
    c.setFont('U600', 25); c.drawCentredString(0, -3.6 * MM, '40 %')
    c.restoreState()
    k.logo(5, 5.5, 38)
    k.rukou('nalepka', 6, 28, 32, 11)
    k.text(6, 45, 'Zľavy zo slovenských', 8.5)
    k.text(6, 49, 'e-shopov', 8.5)


def nalepka_zadna(k):
    k.qr(45, 11, 33)
    k.text(6, 14.2, [('Netreba', 'U300')], 10.5)
    k.text(6, 19.2, [('hľadať po', 'U300')], 10.5)
    k.text(6, 24.2, [('jednom.', 'P400i')], 12.5)
    k.kruh(13, 53, 23, RUZOVA)
    k.text(6, 44, [('talira.sk', 'F600')], 11)


def odkaz_predna(k):
    if not k.rukou('odkaz', 5.5, 9, 44, 34):
        k.text(5.5, 15, [('Toto', 'U300')], 17)
        k.text(5.5, 23, [('by sa ti', 'U300')], 17)
        k.text(5.5, 31, [('mohlo', 'U300')], 17)
        k.text(5.5, 39.4, [('páčiť.', 'P400i')], 21)
    k.blok(-SPAD, 50, 55 + 2 * SPAD, 35 + SPAD, RUZOVA)
    k.logo(6.5, 57, 42)


def odkaz_zadna(k):
    k.text(6, 12, 'Pre', 9)
    k.ciara(13, 49, 12.4)
    k.qr(10, 20, 35)
    k.text(27.5, 65.5, [('Zľavy od 40 %', 'F600')], 9.5, zarovnaj='stred')
    k.text(27.5, 69.8, 'zo slovenských e-shopov', 8.5, zarovnaj='stred')
    k.text(27.5, 77.5, [('talira.sk', 'F600')], 10, zarovnaj='stred')


NAVRHY = [
    ('1-podpis', 85, 55, podpis_predna, podpis_zadna),
    ('2-nalepka', 85, 55, nalepka_predna, nalepka_zadna),
    ('3-odkaz', 55, 85, odkaz_predna, odkaz_zadna),
]


def vytvor(meno, s, v, predna, zadna):
    pdf = TU / f'{meno}-tlac.pdf'
    c = canvas.Canvas(str(pdf), pagesize=((s + 2 * SPAD) * MM, (v + 2 * SPAD) * MM), invariant=1)
    c.setTitle(f'Talira, kartička {meno}'); c.setAuthor('Talira')
    miesta = []
    for kresli in (predna, zadna):
        k = Strana(c, s, v)
        kresli(k)
        miesta.append(k.miesta)
        c.setTrimBox((SPAD * MM, SPAD * MM, (s + SPAD) * MM, (v + SPAD) * MM))
        c.setBleedBox((0, 0, (s + 2 * SPAD) * MM, (v + 2 * SPAD) * MM))
        c.showPage()
    c.save()

    # Náhľady z hotového PDF, orezané ako po výrobe
    dpi, strany = 400, []
    dok = pymupdf.open(pdf)
    for i, strana in enumerate(dok):
        pm = strana.get_pixmap(dpi=dpi, colorspace=pymupdf.csRGB)
        o = Image.frombytes('RGB', (pm.width, pm.height), pm.samples)
        b = round(SPAD / 25.4 * dpi)
        o = o.crop((b, b, o.width - b, o.height - b))
        o.save(TU / f'{meno}-{("predna", "zadna")[i]}.png', dpi=(dpi, dpi))
        strany.append(o)

    def spolu(obrazky):
        m, w = 90, sum(o.width for o in obrazky)
        p = Image.new('RGB', (w + 3 * m, obrazky[0].height + 2 * m), '#E9E9E9')
        x = m
        for o in obrazky: p.paste(o, (x, m)); x += o.width + m
        return p
    spolu(strany).save(TU / f'{meno}-nahlad.png')
    oznacene = [o.copy() for o in strany]
    for o, zoznam in zip(oznacene, miesta):
        d = ImageDraw.Draw(o)
        for x, y, w, h in zoznam:
            q = [round(n / 25.4 * dpi) for n in (x, y, x + w, y + h)]
            for n in range(q[0], q[2], 24):
                d.line((n, q[1], min(n + 12, q[2]), q[1]), '#E4016F', 4); d.line((n, q[3], min(n + 12, q[2]), q[3]), '#E4016F', 4)
            for n in range(q[1], q[3], 24):
                d.line((q[0], n, q[0], min(n + 12, q[3])), '#E4016F', 4); d.line((q[2], n, q[2], min(n + 12, q[3])), '#E4016F', 4)
    spolu(oznacene).save(TU / f'{meno}-miesto-na-pismo.png')

    # Kontroly: rozmery, spadávka a skutočné prečítanie QR kódu
    chyby = []
    for strana in dok:
        t, m = strana.trimbox, strana.mediabox
        roz = [round(n / MM, 2) for n in (m.width, m.height, t.width, t.height)]
        if roz != [s + 6, v + 6, s, v]: chyby.append(f'rozmery {roz}')
    zadny = strany[1]
    for nazov, o in {'plná': zadny, 'malá': zadny.resize((zadny.width // 5, zadny.height // 5)),
                     'pootočená': zadny.resize((zadny.width // 3, zadny.height // 3)).rotate(17, expand=True, fillcolor='#777777')}.items():
        kody = [q.text for q in zxingcpp.read_barcodes(o)]
        if kody != [ADRESA]: chyby.append(f'QR ({nazov}): {kody}')
    print(meno, 'CHYBA ' + '; '.join(chyby) if chyby else f'v poriadku: {s} × {v} mm, spadávka {SPAD} mm, QR → {ADRESA}')
    return not chyby


sys.stdout.reconfigure(encoding='utf8')
nacitaj_pisma()
LOGO = nacitaj_logo()
QR = segno.make(ADRESA, error='m', micro=False)
sys.exit(0 if all([vytvor(*n) for n in NAVRHY]) else 1)
