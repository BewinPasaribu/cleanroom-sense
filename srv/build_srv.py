"""Rakit versi server-sendiri CleanRoom Sense dari hasil rakitan dasar (folder public/ aplikasi).
Pemakaian: python3 build_srv.py <public dasar> <keluaran/gsense-server>
- penghubung data diganti js/penghubung-server.js; pustaka & pengaturan layanan awan dibuang
- huruf Sora & JetBrains Mono disajikan dari situs sendiri (tidak ada permintaan ke internet)
- nama pengenal di kode disesuaikan, lalu sidik ?v= dihitung ulang
"""
import sys, os, re, shutil, hashlib, json, glob
HERE = os.path.dirname(os.path.abspath(__file__))
BASE, OUT = sys.argv[1], sys.argv[2]
PUB = os.path.join(OUT, "public")
if os.path.exists(OUT): shutil.rmtree(OUT)
shutil.copytree(BASE, PUB)
rd = lambda p: open(p, encoding="utf-8").read()
def wr(p, t): os.makedirs(os.path.dirname(p), exist_ok=True); open(p, "w", encoding="utf-8").write(t)

# 1. buang penghubung lama, pasang penghubung server
for f in ["js/firebase-config.js", "js/firebase-adapter.js", "vendor/firebase-sdk.js"]: os.remove(os.path.join(PUB, f))
shutil.copy(os.path.join(HERE, "klien", "penghubung-server.js"), os.path.join(PUB, "js", "penghubung-server.js"))
idx = rd(os.path.join(PUB, "index.html"))
tags = re.findall(r'<script src="(?:js/firebase-config|vendor/firebase-sdk|js/firebase-adapter)\.js\?v=[0-9a-f]+"></script>\n?', idx); assert len(tags) == 3, tags
idx = idx.replace(tags[0], '<script src="js/penghubung-server.js?v=0000000000"></script>\n'); idx = idx.replace(tags[1], "").replace(tags[2], "")

# 2. huruf dari situs sendiri
fd = os.path.join(PUB, "assets", "fonts"); os.makedirs(fd, exist_ok=True); css = "/* Huruf Sora dan JetBrains Mono (SIL Open Font License 1.1), disajikan dari situs sendiri */\n"
for fam, pkg, slug in [("Sora", "sora", "sora"), ("JetBrains Mono", "jetbrains-mono", "jetbrains-mono")]:
    for w in (400, 500, 600, 700):
        fn = "%s-latin-%d-normal.woff2" % (slug, w); shutil.copy(os.path.join(HERE, "fonts", "node_modules", "@fontsource", pkg, "files", fn), os.path.join(fd, fn))
        css += "@font-face{font-family:'%s';font-style:normal;font-weight:%d;font-display:swap;src:url('%s') format('woff2')}\n" % (fam, w, fn)
wr(os.path.join(fd, "huruf.css"), css)
links = re.findall(r'<link rel="preconnect" href="https://fonts\.[a-z.]+"(?: crossorigin)?>\n?|<link href="https://fonts\.googleapis\.com/[^"]+" rel="stylesheet">\n?', idx); assert len(links) == 3, links
idx = idx.replace(links[0], '<link rel="stylesheet" href="assets/fonts/huruf.css?v=0000000000">\n'); idx = idx.replace(links[1], "").replace(links[2], "")
assert "https://" not in re.sub(r'xmlns(:\w+)?="[^"]*"', "", idx).replace("http://www.w3.org", ""), [m for m in re.findall(r'https://[^"\' )]+', idx)][:5]
wr(os.path.join(PUB, "index.html"), idx)

# 3. nama pengenal di kode aplikasi
REN = [(r"window\.GSFB\b", "window.GSAKUN"), (r"\bFBM\b", "MODE_SERVER"), (r"\bS\.fbHas\b", "S.adaAkun"), (r"\bS\.fbTmpPw\b", "S.pwSementara"), (r"\bremGetFB\b", "remGetServer"), (r"\bdoLoginFB\b", "doLoginServer"),
       (r"data-fbph", "data-foto-id"), (r"dataset\.fbph\b", "dataset.fotoId"), (r"data-fbq", "data-foto-q"), (r"dataset\.fbq\b", "dataset.fotoQ"), (r"\br\.fb\b", "r.srv"), (r"\{ fb: 1,", "{ srv: 1,"),
       (r"di versi Firebase diperiksa server", "diperiksa server"), (r"\(versi Firebase: folder ai/\)", "(folder ai/)"), (r"/\* mode Firebase \(ada js/firebase-adapter\.js\); di halaman pratinjau selalu false \*/", "/* mode server: ada js/penghubung-server.js */"),
       (r"/\* versi Firebase: denyut", "/* denyut"), (r"disediakan js/firebase-adapter\.js", "disediakan js/penghubung-server.js"), (r"/\* versi Firebase: foto di Riwayat dimuat dari database/Storage", "/* foto di Riwayat dimuat dari server")]
hit = {}
for f in sorted(glob.glob(os.path.join(PUB, "js", "app", "*.js"))):
    t = rd(f)
    for a, b in REN:
        t, n = re.subn(a, b, t); hit[a] = hit.get(a, 0) + n
    wr(f, t)
assert all(hit.values()), {k: v for k, v in hit.items() if not v}
for f in glob.glob(os.path.join(PUB, "**", "*"), recursive=True):
    if os.path.isfile(f) and f.rsplit(".", 1)[-1] in ("js", "html", "css", "json", "txt", "md") and "/vendor/" not in f and not f.endswith("ort.min.js"):
        t = rd(f); bad = re.findall(r"(?i:firebase|firestore|proyek-firebase-anda|googleapis|gstatic)|\bGSFB\b|\bFBM\b", t); assert not bad, (f, bad[:3])

# 4. sidik isi ?v=
vh = lambda rel: hashlib.sha256(open(os.path.join(PUB, rel), "rb").read()).hexdigest()[:10]
def bust(file, pat):
    t = rd(file); t = re.sub(pat, lambda m: "%s%s?v=%s" % (m.group(1), m.group(2), vh(m.group(2))) if os.path.exists(os.path.join(PUB, m.group(2))) else m.group(0), t); wr(file, t)
for f in glob.glob(os.path.join(PUB, "js", "app", "*.js")): bust(f, r'(")(vendor/[^"?]+)\?v=[0-9a-f]{10}')
bust(os.path.join(PUB, "index.html"), r'((?:src|href|data-src)=")((?:js|css|vendor|assets)/[^"?]+)\?v=[0-9a-f]{10}')

# 5. server & berkas proyek
shutil.copytree(os.path.join(HERE, "server"), os.path.join(OUT, "server"))
for f in os.listdir(os.path.join(HERE, "proyek")): shutil.copy(os.path.join(HERE, "proyek", f), os.path.join(OUT, f))
ver = re.search(r'<meta name="gsense-version" content="([^"]*)"', idx).group(1)
print(json.dumps({"versi": ver, "ganti_nama": sum(hit.values()), "berkas_public": sum(len(fs) for _, _, fs in os.walk(PUB))}, ensure_ascii=False))
