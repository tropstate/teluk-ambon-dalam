# Teluk Ambon Dalam: pertukaran air di balik ambang — Kelompok 14

Dashboard WebGIS (GitHub Pages, tanpa login) + pipeline Python + PPT untuk tugas besar Oseanografi Pantai.
**Satu sumber angka:** `scripts/pipeline.py` menulis `docs/data/*.json` → dashboard dan PPT membaca berkas yang sama.
Tidak ada angka hasil yang diketik tangan di HTML/JS/PPT.

> Saat ini repositori berisi **data DEMO (sintetis)** agar tampilan bisa diuji. Dashboard dan PPT menampilkan label
> "DEMO" sampai pipeline dijalankan dengan data asli (`python scripts/pipeline.py` tanpa `--demo`).

## Struktur

```
config/config.yaml     masukan hitungan + sumbernya (status DEMO/DATA/LIT), titik, transek ambang, poligon teluk
scripts/oceanlib.py    semua rumus (T0, prisma, flushing, U, h/U³, ρ TEOS-10, N², termoklin, Godin, spektrum, lag-korelasi)
scripts/download.py    unduh D2/D4/D6/D7 + catat manifest (produk, ID, versi, domain, periode, tanggal unduh)
scripts/pipeline.py    data/raw → docs/data/*.json   (--demo untuk data sintetis)
content/               teks tim: ringkasan (≤300 kata), uji klaim, prediksi H3, skenario H8, dataset, metode
docs/                  situs GitHub Pages (index.html, css, js, data)
ppt/build_ppt.js       PPT dari docs/data → ppt/Kelompok14_TelukAmbonDalam.pptx
data/raw/              data mentah (tidak di-commit, kecuali manifest.json)
```

## Menjalankan

```bash
pip install -r requirements.txt
python scripts/download.py all          # D6 GLORYS, D4 OSTIA, D7 ERA5 (perlu akun CMEMS & CDS)
# D1 dan D8 unduh manual dari portal BIG:
#   data/raw/D1_ambon.csv   kolom: time, sea_level (meter)   atau data/raw/D1_uhslc.csv (format UHSLC hourly)
#   data/raw/D8_batnas.tif
python scripts/pipeline.py               # menghasilkan docs/data/*.json
cd ppt && npm install && node build_ppt.js
python -m http.server -d docs 8000       # cek lokal di http://localhost:8000
```

Nama variabel/ID CMEMS dan API pyTMD bisa berubah antar versi — cek dulu dan sesuaikan `download.py`.

## Publikasi (URL tanpa login)
1. Push ke repositori **publik** GitHub.
2. Settings → Pages → Source: *Deploy from a branch* → `main` / folder `/docs`.
3. H14 pukul 23.59: `git tag v1.0-final && git push --tags`. Hanya versi ini yang dinilai.
4. H3: commit `content/predictions_h3.json` lalu `git tag proposal-h3` (bukti prediksi dikunci).

## Pemetaan aturan tugas → di mana dipenuhi

| Aturan / komponen | Di repositori |
|---|---|
| 1 Ringkasan ≤ 300 kata, tanpa rumus | `content/summary.md`; dashboard menghitung jumlah kata otomatis |
| 2 Peta: bujur–lintang, legenda, satuan, pemilih waktu | Leaflet: graticule + koordinat kursor, legenda bersatuan, slider bulan + tombol putar |
| 3 Deret waktu: mentah, terfilter, residu, harmonik, spektrum, lag-korelasi | Bagian 3 (tab) dari `tide.json`, `harmonics.json`, `spectrum.json`, `lagcorr.json` |
| 4 Prediksi vs hasil | `content/predictions_h3.json` (token → `results.json`), selisih dihitung otomatis |
| 5 Uji klaim + 2–3 bukti tertaut | `content/claim.json`; tombol bukti melompat ke peta/deret/kalkulator |
| 6 Kalkulator "bagaimana jika" | Bagian 6; nilai bawaan dari `results.json`; mode "sembunyikan hasil" untuk tanya jawab |
| 7 Skenario H8 | `content/scenario.json` |
| 8 Metode & data | `content/datasets.json`, `content/methods.json`, anggota di `config.yaml` |
| B3 empat hitungan wajib | `results.json` → bagian "Hitungan wajib B3" (rumus, satuan, masukan + sumber + status, hasil) |
| Reprodusibel | `data/raw/manifest.json` + perintah di atas; satu gambar bisa dijalankan ulang di kelas |

## Hal yang masih harus diisi tim
- Semua masukan berstatus **DEMO** di `config.yaml` (otomatis tergantikan bila `D8_batnas.tif` ada; periksa poligon & transek di QGIS).
- `content/*`: ringkasan, putusan klaim dan buktinya **setelah** melihat data asli; prediksi H3 yang sebenarnya; sitasi untuk nilai `LIT`.
- Jangan menambah referensi yang belum dibaca sendiri (−10 poin per referensi fiktif/salah kutip).
