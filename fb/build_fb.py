"""Rakit proyek Firebase CleanRoom Sense dari file artifact satu-berkas.
Pemakaian: python3 build_fb.py <versi> <keluaran/gsense-firebase>
- pustaka CDN diganti berkas lokal (vendor/)
- kode dipecah: index.html, css/, js/app/01..16, assets/
- setiap berkas lokal diberi ?v=<sidik isi> agar HP tidak memakai versi lama dari cache
"""
import sys, re, os, base64, json, hashlib, shutil, subprocess

SRC = os.environ.get("GS_SRC", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "pemantauan-ruang.html"))
HERE = os.path.dirname(os.path.abspath(__file__))
NM = os.path.join(HERE, "..", "node_modules")
VER, OUT = sys.argv[1], os.path.abspath(sys.argv[2])
PUB = os.path.join(OUT, "public")
if os.path.exists(OUT): shutil.rmtree(OUT)
os.makedirs(PUB)
s = open(SRC, encoding="utf-8").read()

def w(rel, data, binary=False):
    p = os.path.join(PUB, rel); os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, "wb" if binary else "w", **({} if binary else {"encoding": "utf-8"})).write(data)

# ---------- 1. pustaka CDN -> lokal, judul, versi ----------
for a, b in [("https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js", "vendor/exceljs.min.js"),
             ("https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js", "vendor/pdf-lib.min.js"),
             ("https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js", "vendor/pdf.min.js"),
             ("https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js", "vendor/pdf.worker.min.js")]:
    assert a in s, a; s = s.replace(a, b)
assert "const FBM = !!window.GSFB" in s, "kode mode Firebase belum ada"
s = re.sub(r"<title>.*?</title>", "<title>CleanRoom Sense</title>", s, count=1)
s = s.replace("<head>", '<head>\n<meta name="gsense-version" content="%s">' % VER, 1)

# ---------- 2. gambar tertanam ----------
fav = re.search(r'<link rel="icon" type="image/svg\+xml" href="data:image/svg\+xml;base64,([A-Za-z0-9+/=]+)">', s)
if fav:
    w("assets/img/favicon.svg", base64.b64decode(fav.group(1)), True)
    s = s.replace(fav.group(0), '<link rel="icon" type="image/svg+xml" href="assets/img/favicon.svg">')

# ---------- 3. CSS ----------
styles = re.findall(r"<style>(.*?)</style>", s, re.S)
assert len(styles) == 1, len(styles)
css = styles[0]
imgs = list(re.finditer(r'url\("data:image/(jpeg|webp|png);base64,([A-Za-z0-9+/=]+)"\)', css))
names = []
for m in imgs:
    ctx = css[max(0, m.start() - 400):m.start()]
    if "hero-pic" in ctx: n = "catat-banner"
    elif "header.top::before" in ctx: n = "dashboard-banner"
    elif "lg-photo" in ctx or "rgba(10,13,17" in ctx: n = "login-foto"
    else: n = "gambar-%d" % len(names)
    fn = "%s.%s" % (n, {"jpeg": "jpg"}.get(m.group(1), m.group(1)))
    if fn in names: fn = fn.replace(".", "-%d." % len(names))
    w("assets/img/" + fn, base64.b64decode(m.group(2)), True); names.append(fn)
for m, fn in reversed(list(zip(imgs, names))):
    css = css[:m.start()] + 'url("../assets/img/%s")' % fn + css[m.end():]
s = s.replace("<style>" + styles[0] + "</style>", '<link rel="stylesheet" href="css/gsense.css">')

# ---------- 4. formulir asli ----------
TPL = {"tpl-xlsx": "CRS-F01.xlsx", "tpl-rekap": "CRS-F02-rekap-tahunan.xlsx", "tpl-pdf": "CRS-F01.pdf"}
for tid, fn in TPL.items():
    m = re.search(r'<script type="text/plain" id="%s">(.*?)</script>' % tid, s, re.S); assert m, tid
    w("assets/templates/" + fn, base64.b64decode(m.group(1).strip()), True)
    s = s.replace(m.group(0), '<script type="text/plain" id="%s" data-src="assets/templates/%s"></script>' % (tid, fn))

# ---------- 5. skrip ----------
small = re.search(r"<script>(try\{var __t=localStorage.*?)</script>", s, re.S)
w("js/tema-awal.js", "/* pasang tema (terang/gelap) sebelum halaman tampil, agar tidak berkedip */\n" + small.group(1).strip() + "\n")
s = s.replace(small.group(0), '<script src="js/tema-awal.js"></script>')
bh = re.search(r'<script id="gs-i18n">(.*?)</script>', s, re.S)
if bh:
    w("js/bahasa.js", "/* bahasa tampilan Indonesia / English */\n" + bh.group(1).strip().replace('<\\/script', '</script') + "\n")
    s = s.replace(bh.group(0), '<script src="js/bahasa.js"></script>')
scripts = list(re.finditer(r"<script>(.*?)</script>", s, re.S)); assert len(scripts) == 1, len(scripts)
L = scripts[0].group(1).split("\n")
while L and not L[0].strip(): L.pop(0)
while L and not L[-1].strip(): L.pop()
assert L[0].strip() == "(() => {" and L[-1].strip() == "})();", (L[0], L[-1])
code = "\n".join(L[1:-1])
for a, b in [('const tplBytes = id => Uint8Array.from(atob($("#" + id).textContent.trim()), c => c.charCodeAt(0));',
              'const tplBytes = async id => { const el = $("#" + id), t = el.textContent.trim(); if (t) return Uint8Array.from(atob(t), c => c.charCodeAt(0)); const r = await fetch(el.dataset.src); if (!r.ok) throw new Error("template " + id); return new Uint8Array(await r.arrayBuffer()); };'),
             ('await wb.xlsx.load(tplBytes("tpl-rekap"))', 'await wb.xlsx.load(await tplBytes("tpl-rekap"))'),
             ('const buf = tplBytes("tpl-xlsx")', 'const buf = await tplBytes("tpl-xlsx")'),
             ('await PDFDocument.load(tplBytes("tpl-pdf"))', 'await PDFDocument.load(await tplBytes("tpl-pdf"))')]:
    assert code.count(a) == 1, a; code = code.replace(a, b)
# versi server hanya memakai antarmuka GSHOST (disediakan js/firebase-adapter.js)
a = 'const HOSTAPI = window.GSHOST || window.GSPRATINJAU; // antarmuka penyimpanan: GSHOST (server) atau penyimpanan halaman pratinjau'
assert code.count(a) == 1, "HOSTAPI"; code = code.replace(a, 'const HOSTAPI = window.GSHOST; // antarmuka penyimpanan, disediakan js/firebase-adapter.js')
body = code.split("\n")
PARTS = [(None, "01-dasar.js", "fungsi bantu umum & status aplikasi"),
    ("READING ENGINE (offline)", "02-mesin-baca-ai.js", "AI pembaca foto: thermohygro digital & jarum, termometer kaca, Magnehelic"),
    ("tabs / helpers", "03-menu-dan-ruangan.js", "perpindahan menu, kartu ruangan"),
    ("validation & save", "04-simpan-catatan.js", "validasi nilai, batas Alert/Action, simpan catatan"),
    ("CAMERA + READER", "05-kamera.js", "kamera, zoom, pelurusan foto & pembacaan langsung"),
    ("learning store", "06-belajar-ai.js", "AI belajar dari koreksi operator"),
    ("devices (profiles)", "07-alat-dan-ruangan.js", "profil alat (kalibrasi) & pengaturan ruangan"),
    ("history", "08-riwayat-ekspor.js", "riwayat, ekspor Excel/PDF/CSV, rekap tahunan"),
    ("operator: login, sesi, paraf", "09-akun-login.js", "login, sesi, password, operator, paraf"),
    ("dashboard Dept Head", "10-dashboard.js", "dashboard & kehadiran online"),
    ("SPX: baca lembar spesimen paraf", "11-paraf-tanda-tangan.js", "impor spesimen paraf & tanda tangan bulanan"),
    ("tema tampilan", "12-tema-avatar-log.js", "tema, avatar, log aktivitas"),
    ("gerak sentuh", "13-efek-tampilan.js", "animasi & efek tampilan"),
    ("departemen: pemisahan data", "14-departemen.js", "pemisahan data per departemen"),
    ("boot", "15-mulai.js", "memulai aplikasi: sambung penyimpanan & muat data"),
    ("dashboard super admin", "16-super-admin-dan-kaca.js", "ringkasan semua departemen, bar asisten, transisi & kartu kaca")]
idx = [0]
for mark, fn, _ in PARTS[1:]:
    hit = [i for i, l in enumerate(body) if re.match(r"\s*/\* ?=+ ?" + re.escape(mark), l)]
    assert len(hit) == 1, (mark, hit); idx.append(hit[0])
assert idx == sorted(idx); idx.append(len(body))
files = []
for k, (mark, fn, desc) in enumerate(PARTS):
    w("js/app/" + fn, "/* CleanRoom Sense — %s\n   Bagian %d dari %d skrip aplikasi; urutan pemuatan diatur di index.html. */\n%s\n" % (desc, k + 1, len(PARTS), "\n".join(body[idx[k]:idx[k + 1]])))
    files.append("js/app/" + fn)
s = s.replace(scripts[0].group(0), "\n".join('<script src="%s"></script>' % f for f in files))
# Firebase dimuat sebelum skrip aplikasi
first = s.index('<script src="js/app/01-dasar.js">')
s = s[:first] + '<script src="js/firebase-config.js"></script>\n<script src="vendor/firebase-sdk.js"></script>\n<script src="js/firebase-adapter.js"></script>\n' + s[first:]

# ---------- 6. pustaka & penghubung Firebase ----------
os.makedirs(os.path.join(PUB, "vendor"), exist_ok=True)
for a, b in [("exceljs/dist/exceljs.min.js", "exceljs.min.js"), ("pdf-lib/dist/pdf-lib.min.js", "pdf-lib.min.js"), ("pdfjs-dist/build/pdf.min.js", "pdf.min.js"), ("pdfjs-dist/build/pdf.worker.min.js", "pdf.worker.min.js")]:
    shutil.copy(os.path.join(NM, a), os.path.join(PUB, "vendor", b))
subprocess.run(["npx", "esbuild", "src/firebase-sdk-entry.js", "--bundle", "--format=iife", "--minify", "--target=es2020", "--outfile=" + os.path.join(PUB, "vendor", "firebase-sdk.js"), "--log-level=warning"], cwd=HERE, check=True)
shutil.copy(os.path.join(HERE, "src", "firebase-adapter.js"), os.path.join(PUB, "js", "firebase-adapter.js"))
shutil.copy(os.path.join(HERE, "src", "firebase-config.js"), os.path.join(PUB, "js", "firebase-config.js"))

# ---------- 7. sidik isi (?v=) untuk semua berkas lokal ----------
def vh(rel):
    return hashlib.sha256(open(os.path.join(PUB, rel), "rb").read()).hexdigest()[:10]
for fn in names:  # gambar dalam CSS
    css = css.replace('url("../assets/img/%s")' % fn, 'url("../assets/img/%s?v=%s")' % (fn, vh("assets/img/" + fn)))
w("css/gsense.css", "/* CleanRoom Sense — tampilan aplikasi (semua menu, tema terang & gelap) */\n" + css.strip() + "\n")
def bust(m):
    attr, rel = m.group(1), m.group(2)
    return '%s="%s?v=%s"' % (attr, rel, vh(rel)) if os.path.exists(os.path.join(PUB, rel)) else m.group(0)
# pustaka yang dimuat dari dalam kode (Excel/PDF) juga diberi sidik isi
for lib in ["exceljs.min.js", "pdf-lib.min.js", "pdf.min.js", "pdf.worker.min.js"]:
    tag = "vendor/%s?v=%s" % (lib, vh("vendor/" + lib))
    for jf in files:
        p = os.path.join(PUB, jf); t = open(p, encoding="utf-8").read()
        if '"vendor/%s"' % lib in t: open(p, "w", encoding="utf-8").write(t.replace('"vendor/%s"' % lib, '"%s"' % tag))
s = re.sub(r'(src|href|data-src)="((?:js|css|vendor|assets)/[^"?]+)"', bust, s)
w("index.html", s)

# ---------- 8. berkas proyek ----------
for f in ["firestore.rules", "storage.rules", "firebase.json", "firebase-dengan-storage.json", "firestore.indexes.json", ".firebaserc", "PANDUAN-DEPLOY.md", "README.md"]:
    shutil.copy(os.path.join(HERE, "deploy", f), os.path.join(OUT, f))
os.makedirs(os.path.join(OUT, "sumber"), exist_ok=True)
shutil.copy(os.path.join(HERE, "src", "firebase-sdk-entry.js"), os.path.join(OUT, "sumber", "firebase-sdk-entry.js"))
open(os.path.join(OUT, "sumber", "package.json"), "w", encoding="utf-8").write(json.dumps({"name": "gsense-firebase-sdk", "version": "1.0.0", "private": True,
    "description": "Mengemas Firebase JS SDK menjadi public/vendor/firebase-sdk.js",
    "scripts": {"build:sdk": "esbuild firebase-sdk-entry.js --bundle --format=iife --minify --target=es2020 --outfile=../public/vendor/firebase-sdk.js"},
    "dependencies": {"firebase": "12.19.0"}, "devDependencies": {"esbuild": "0.28.2"}}, indent=2) + "\n")
r = subprocess.run(["node", os.path.join(HERE, "hoist.js"), os.path.join(PUB, "js", "app")], capture_output=True, text=True)
print(r.stdout.strip() or r.stderr.strip())
leftover = [m for m in re.findall(r'"(https?://[^"]+)"', s) if "fonts.g" not in m]
print(json.dumps({"versi": VER, "js": len(files), "img": names, "url_luar": leftover}, ensure_ascii=False))

# ---------- halaman uji mesin baca baru (terpisah dari aplikasi utama) ----------
UJI = os.path.join(HERE, "uji-ai")
if os.path.isdir(UJI): shutil.copytree(UJI, os.path.join(PUB, "uji-ai"))

# ---------- mesin baca tanpa kalibrasi (PaddleOCR + ONNX Runtime) ----------
AIDIR = os.path.join(HERE, "ai")
if os.path.isdir(AIDIR): shutil.copytree(AIDIR, os.path.join(PUB, "ai"))
