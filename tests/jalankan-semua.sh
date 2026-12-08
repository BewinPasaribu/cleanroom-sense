#!/bin/bash
# Seluruh uji CleanRoom Sense terhadap ../proyek:
#   1. 234 uji aplikasi (22 kelompok)  — logika aplikasi & mesin baca, dengan penyimpanan tiruan
#   2.  37 uji aturan keamanan         — langsung ke API server sungguhan (database sementara)
#   3.  39 uji ujung-ke-ujung          — browser + server sungguhan (database sementara)
#   4.  16 uji AI pemeriksa             — latihan & ujian otomatis di server (data tiruan, tanpa browser; AIP16: 2 tahun data)
#   5.   7 uji cadangan bertahap        — alat/cadangkan.mjs (database + foto, tautan ke cadangan sebelumnya, sidik SHA-256)
#   6.  13 uji masa simpan & keutuhan   — foto 5 tahun tanpa jalur hapus, sidik, pemeriksaan bulanan, kapasitas (v149)
#   (v150: t_lcd = thermohygro digital dibaca profil + pembaca tulisan, 8 uji, termasuk di kelompok 1)
#   (v151: t_led +3 uji = foto pabrik dua controller dan foto kamera aplikasi yang angkanya terlalu terang)
#   (v152: t_bahasa = saklar bahasa Indonesia / English, 11 uji; formulir & ekspor tetap bahasa Indonesia)
# Proyek lain: PROYEK=/jalur/ke/proyek bash jalankan-semua.sh
cd "$(dirname "$0")"; touch img/*.jpg
export PROYEK="${PROYEK:-$(cd ../proyek && pwd)}"; export APP="${APP:-$PROYEK/public}"
echo "Proyek yang diuji: $PROYEK"; lulus=0; gagal=0
jalan() { # nama, perintah...
  local t="$1"; shift; echo "### $t"; out=$(timeout 1200 "$@" 2>&1); echo "$out" | grep -E '^(GAGAL|==)|ERR'
  l=$(echo "$out" | grep -c '^LULUS'); g=$(echo "$out" | grep -c '^GAGAL'); lulus=$((lulus+l)); gagal=$((gagal+g))
  echo "$out" | grep -q '^==' || { echo "GAGAL  $t tidak selesai. Keluaran terakhir:"; echo "$out" | tail -8; gagal=$((gagal+1)); }
}
for t in t_akses t_master t_catat t_ttd t_jam t_cam t_lig t_hack t_wel t_foto t_kal t_baca t_aman t_ai t_ai2 t_ai3 t_latih t_paraf t_led t_lcd t_layar t_bahasa; do jalan $t node $t.js; done
jalan t_aturan node --disable-warning=ExperimentalWarning t_aturan.mjs
jalan t_server node t_server.js
jalan t_pemeriksa node --disable-warning=ExperimentalWarning t_pemeriksa.mjs
jalan t_cadang node --disable-warning=ExperimentalWarning t_cadang.mjs
jalan t_simpan node --disable-warning=ExperimentalWarning t_simpan.mjs
echo; echo "JUMLAH: $lulus lulus, $gagal gagal"; [ "$gagal" = 0 ]
