/* build_ppt.js — PPT presentasi H15–H16 dibangun dari docs/data/*.json (berkas yang sama dengan dashboard).
   Jalankan ulang setiap kali data berubah:  node ppt/build_ppt.js
   Keluaran: ppt/Kelompok14_TelukAmbonDalam.pptx */
const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");
let applyTheme = null;
try { applyTheme = require(process.env.APPLY_THEME || "./apply_theme.js").applyTheme; } catch (e) { /* opsional */ }

const DATA = path.join(__dirname, "..", "docs", "data");
const J = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f + ".json"), "utf8"));
const meta = J("meta"), R = J("results"), H = J("harmonics"), M = J("monthly"), P = J("profiles"),
  K = J("claim"), PR = J("predictions_h3"), DS = J("datasets"), ME = J("methods"), TD = J("tide");
const T = R.token;
const fmt = (v, d = 2) => (v === null || v === undefined) ? "–" : (typeof v === "number" ? v.toLocaleString("id-ID", { maximumFractionDigits: d }) : String(v));
const tok = (s) => s.replace(/\{\{(\w+)\}\}/g, (_, k) => fmt(T[k]));

const THEME = { name: "Teluk Ambon", headFontFace: "Arial", bodyFontFace: "Calibri",
  colors: { dk1: "12293D", lt1: "FFFFFF", dk2: "3E5366", lt2: "F3EFE7", accent1: "1E7F7A", accent2: "C65A2E",
    accent3: "1F6FB2", accent4: "7A4FA0", accent5: "00917F", accent6: "6B7A88", hlink: "1E7F7A", folHlink: "5B3F80" } };
const HEX = THEME.colors;

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";            // 13.33 x 7.5 in
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "Teluk Ambon Dalam — Kelompok 14";
const C = pres.SchemeColor;

// ---------- layouts ----------
pres.defineSlideMaster({ title: "JUDUL", background: { color: C.text1 },
  objects: [{ placeholder: { options: { name: "title", type: "title", x: 0.7, y: 2.3, w: 11.9, h: 1.6, fontSize: 44, bold: true, color: C.background1, valign: "top", align: "left" }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: 0.7, y: 4.1, w: 11.9, h: 1.2, fontSize: 18, color: "7FD3C8" }, text: "" } }] });
pres.defineSlideMaster({ title: "ISI", background: { color: C.background2 },
  objects: [{ placeholder: { options: { name: "eyebrow", type: "body", x: 0.6, y: 0.35, w: 9, h: 0.35, fontSize: 12, bold: true, color: C.accent1, charSpacing: 2 }, text: "" } },
    { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.7, w: 12.1, h: 0.9, fontSize: 30, bold: true, color: C.text1, valign: "top", align: "left" }, text: "" } }],
  slideNumber: { x: 12.4, y: 7.0, fontSize: 10, color: "6B7A88" } });
pres.defineSlideMaster({ title: "GELAP", background: { color: C.text1 },
  objects: [{ placeholder: { options: { name: "eyebrow", type: "body", x: 0.6, y: 0.35, w: 9, h: 0.35, fontSize: 12, bold: true, color: "7FD3C8", charSpacing: 2 }, text: "" } },
    { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.7, w: 12.1, h: 0.9, fontSize: 30, bold: true, color: C.background1, valign: "top", align: "left" }, text: "" } }],
  slideNumber: { x: 12.4, y: 7.0, fontSize: 10, color: "9FB0BF" } });

const demoTag = (s, dark = false) => { if (meta.demo === true) s.addText("DEMO — data sintetis, bukan hasil", { x: 9.2, y: 0.3, w: 3.6, h: 0.35, fontSize: 11, bold: true, color: "FFFFFF", fill: { color: HEX.accent2 }, align: "center", isTextBox: true, objectName: "demo-tag" }); };
const card = (s, x, y, w, h, fill = "FBF9F4", name = "card") => s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: fill }, line: { color: "DDD5C6", width: 0.75 }, objectName: name });
const stat = (s, x, y, w, value, label, color = HEX.dk1) => {
  card(s, x, y, w, 1.55);
  s.addText(value, { x: x + 0.2, y: y + 0.15, w: w - 0.4, h: 0.8, fontSize: 30, bold: true, color, fontFace: "Arial", isTextBox: true, margin: 0 });
  s.addText(label, { x: x + 0.2, y: y + 0.95, w: w - 0.4, h: 0.5, fontSize: 12, color: HEX.dk2, isTextBox: true, margin: 0, valign: "top" });
};
const chartText = { catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt", legendFontFace: "+mn-lt", titleFontFace: "+mn-lt", dataLabelFontFace: "+mn-lt",
  catAxisLabelColor: "3E5366", valAxisLabelColor: "3E5366", catAxisLabelFontSize: 11, valAxisLabelFontSize: 11, valGridLine: { color: "E6DFD2", size: 0.75 }, catGridLine: { style: "none" } };

// ---------- 1. Judul ----------
pres.addSection({ title: "Pembuka" });
let s = pres.addSlide({ masterName: "JUDUL", sectionTitle: "Pembuka" });
s.addText("Teluk Ambon Dalam: pertukaran air di balik ambang", { placeholder: "title" });
s.addText(`Kelompok 14 · Oseanografi Pantai · T1 Pasut & sirkulasi · T3 Mixing · T4 Upwelling`, { placeholder: "body" });
s.addText(meta.dashboard_url || "", { x: 0.7, y: 6.4, w: 8, h: 0.4, fontSize: 14, color: "9FB0BF", isTextBox: true, margin: 0 });
demoTag(s, true);
s.addNotes("Pembuka 30 detik. Sebutkan anggota dan bahwa semua angka di slide dibaca dari berkas yang sama dengan dashboard.");

// ---------- 2. Pertanyaan & klaim ----------
s = pres.addSlide({ masterName: "ISI", sectionTitle: "Pembuka" });
s.addText("PERTANYAAN DAN KLAIM", { placeholder: "eyebrow" });
s.addText("Apakah ambang perlu diperdalam, dan kapan budidaya paling berisiko?", { placeholder: "title" });
s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.6, y: 1.9, w: 7.0, h: 4.6, rectRadius: 0.1, fill: { color: C.text1 }, objectName: "q-card" });
s.addText([{ text: "Pemerintah Kota Ambon · kualitas air dan budidaya", options: { fontSize: 13, bold: true, color: "7FD3C8", breakLine: true } },
  { text: " ", options: { fontSize: 8, breakLine: true } },
  { text: "“Kualitas air Teluk Ambon Dalam terus memburuk. Apakah memperdalam atau melebarkan ambang akan memperbaiki pertukaran air, dan musim apa yang paling kritis bagi budidaya?”", options: { fontSize: 20, italic: true, color: "FFFFFF" } }],
{ x: 0.95, y: 2.2, w: 6.3, h: 4.0, valign: "top", isTextBox: true, margin: 0 });
card(s, 8.0, 1.9, 4.7, 4.6, "FBF9F4", "claim-card");
s.addText([{ text: "KLAIM YANG DIUJI", options: { fontSize: 12, bold: true, color: C.accent2, breakLine: true } },
  { text: " ", options: { fontSize: 8, breakLine: true } },
  { text: `“${K.klaim}”`, options: { fontSize: 18, italic: true, color: C.text1 } }], { x: 8.3, y: 2.2, w: 4.1, h: 2.6, valign: "top", isTextBox: true, margin: 0 });
s.addText(K.putusan, { x: 8.3, y: 5.4, w: 3.2, h: 0.6, fontSize: 18, bold: true, color: "8A3615", fill: { color: "F6E0D5" }, align: "center", isTextBox: true });
demoTag(s);
s.addNotes("Bacakan pertanyaan pemangku kepentingan. Sampaikan putusan di depan, buktinya menyusul.");

// ---------- 3. Mekanisme (penampang skematik) ----------
pres.addSection({ title: "Mekanisme" });
s = pres.addSlide({ masterName: "ISI", sectionTitle: "Mekanisme" });
s.addText("B1 · KONSEP", { placeholder: "eyebrow" });
s.addText("Dua jenis pertukaran: lapisan atas oleh pasut, air dasar oleh air luar yang padat", { placeholder: "title", fontSize: 26 });
const X0 = 0.6, Y0 = 2.0, W = 12.1, Hh = 3.9;
s.addShape(pres.shapes.RECTANGLE, { x: X0, y: Y0 + 0.4, w: W, h: Hh - 0.4, fill: { color: "CFE3EE" }, line: { color: "CFE3EE" }, objectName: "air" });
s.addShape(pres.shapes.RECTANGLE, { x: X0, y: Y0 + 2.4, w: 4.6, h: Hh - 2.4, fill: { color: "8FB3D6" }, line: { color: "8FB3D6" }, objectName: "air-padat-luar" });
const bed = [[0, 3.9], [0, 3.7], [4.6, 3.6], [5.3, 1.6], [6.0, 1.6], [6.6, 2.7], [10.5, 2.9], [12.1, 0.9], [12.1, 3.9]].map(([x, y]) => ({ x, y }));
s.addShape(pres.shapes.CUSTOM_GEOMETRY, { x: X0, y: Y0, w: W, h: Hh, fill: { color: "5C4A3A" }, line: { color: "5C4A3A" }, objectName: "dasar-laut",
  points: [...bed.map((p, i) => (i === 0 ? { x: p.x, y: p.y, moveTo: true } : { x: p.x, y: p.y })), { close: true }] });
s.addText("Teluk Ambon Luar / Laut Banda", { x: X0, y: Y0, w: 4.4, h: 0.35, fontSize: 14, bold: true, color: C.text1, isTextBox: true, margin: 0 });
s.addText(`Ambang Galala–Poka (~${fmt(T.h_ambang, 0)} m)`, { x: X0 + 4.1, y: Y0, w: 3.2, h: 0.35, fontSize: 14, bold: true, color: C.accent2, align: "center", isTextBox: true, margin: 0 });
s.addText("Cekungan Teluk Ambon Dalam", { x: X0 + 7.6, y: Y0, w: 4.5, h: 0.35, fontSize: 14, bold: true, color: C.text1, align: "right", isTextBox: true, margin: 0 });
s.addText("Air dingin & padat (naik saat musim timur)", { x: X0 + 0.2, y: Y0 + 2.55, w: 4.2, h: 0.6, fontSize: 13, color: "FFFFFF", bold: true, isTextBox: true, margin: 0 });
s.addShape(pres.shapes.RIGHT_ARROW, { x: X0 + 3.4, y: Y0 + 0.55, w: 5.6, h: 0.4, fill: { color: HEX.accent1 }, line: { color: HEX.accent1 }, objectName: "panah-pasut" });
s.addShape(pres.shapes.CURVED_UP_ARROW, { x: X0 + 3.3, y: Y0 + 1.1, w: 4.0, h: 0.9, fill: { color: HEX.accent2 }, line: { color: HEX.accent2 }, objectName: "panah-pembaruan" });
const ly = Y0 + Hh + 0.15;
s.addShape(pres.shapes.RECTANGLE, { x: X0, y: ly + 0.08, w: 0.35, h: 0.2, fill: { color: HEX.accent1 }, line: { color: HEX.accent1 }, objectName: "kunci-pasut" });
s.addText(`Pasut: ±${fmt(T.PV_persen, 0)}% volume per siklus, lapisan atas terbilas ≈ ${fmt(T.Tf_purnama, 1)} hari`, { x: X0 + 0.45, y: ly, w: 5.6, h: 0.36, fontSize: 13, color: C.text1, isTextBox: true, margin: 0 });
s.addShape(pres.shapes.RECTANGLE, { x: X0 + 6.3, y: ly + 0.08, w: 0.35, h: 0.2, fill: { color: HEX.accent2 }, line: { color: HEX.accent2 }, objectName: "kunci-pembaruan" });
s.addText(`Pembaruan air dasar melimpas ambang: ${T.bulan_pembaruan}`, { x: X0 + 6.75, y: ly, w: 5.4, h: 0.36, fontSize: 13, color: C.text1, isTextBox: true, margin: 0 });
s.addText("Skematik, tidak berskala", { x: X0, y: ly + 0.4, w: 4, h: 0.3, fontSize: 10, color: "6B7A88", isTextBox: true, margin: 0 });
demoTag(s);
s.addNotes("Inti cerita: pasut menukar lapisan atas dengan cepat; ambang dangkal menahan air di bawah kedalamannya. Air dasar hanya diganti ketika air luar pada kedalaman ambang cukup padat.");

// ---------- 4. Data ----------
s = pres.addSlide({ masterName: "ISI", sectionTitle: "Mekanisme" });
s.addText("B2 · DATA", { placeholder: "eyebrow" });
s.addText("Data publik yang diunduh tim, diolah dengan kode di repositori", { placeholder: "title" });
const rows = [["Kode", "Produk", "Dipakai untuk"].map((t) => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: HEX.dk1 } } })),
  ...DS.data.map((d) => [d.kode, d.produk, d.dipakai_untuk.length > 90 ? d.dipakai_untuk.slice(0, 88) + "…" : d.dipakai_untuk].map((t, i) => ({ text: t, options: { bold: i === 0 } })))];
s.addTable(rows, { x: 0.6, y: 1.85, w: 12.1, colW: [1.0, 4.3, 6.8], fontSize: 13, color: HEX.dk1, fill: { color: "FBF9F4" }, border: { type: "solid", color: "DDD5C6", pt: 0.75 }, rowH: 0.4, fontSize: 12 });
s.addText(`QC D1: ${H.qc.n_gap} jam gap, ${H.qc.n_spike} spike dibuang, datum MSL ${H.qc.mulai} s.d. ${H.qc.selesai}`, { x: 0.6, y: 6.6, w: 12, h: 0.35, fontSize: 12, color: HEX.dk2, isTextBox: true, margin: 0 });
demoTag(s);
s.addNotes("Sebut produk, ID, versi, domain, periode tercatat di dashboard bagian 8 dan di manifest.");

// ---------- 5. Pasut ----------
pres.addSection({ title: "Hasil" });
s = pres.addSlide({ masterName: "ISI", sectionTitle: "Hasil" });
s.addText("B2 · PASUT STASIUN AMBON (D1)", { placeholder: "eyebrow" });
s.addText(`Pasut ${H.tipe}, tunggang purnama ${fmt(H.tunggang_purnama)} m`, { placeholder: "title" });
const top = H.konstituen.filter((c) => c.periode_jam).slice(0, 8);
s.addChart(pres.charts.BAR, [{ name: "Amplitudo (m)", labels: top.map((c) => c.nama), values: top.map((c) => c.amp) }],
  Object.assign({ x: 0.6, y: 1.8, w: 7.4, h: 4.9, barDir: "col", chartColors: [HEX.accent3], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0.00", dataLabelFontSize: 11, dataLabelColor: "3E5366",
    showTitle: true, title: "Amplitudo konstituen (m)", titleFontSize: 13, titleColor: "12293D", showLegend: false, valAxisLabelFormatCode: "0.0", barGapWidthPct: 60 }, chartText));
stat(s, 8.4, 1.8, 4.3, fmt(H.formzahl, 2), `Formzahl F = (K1+O1)/(M2+S2) → ${H.tipe}`);
stat(s, 8.4, 3.5, 4.3, fmt(100 * H.varians_dijelaskan, 1) + "%", "varians muka laut dijelaskan analisis harmonik");
stat(s, 8.4, 5.2, 4.3, `${fmt(H.tunggang_perbani)}–${fmt(H.tunggang_purnama)} m`, "tunggang perbani–purnama: masukan prisma pasut");
demoTag(s);
s.addNotes("Tunggang dari harmonik inilah yang masuk ke hitungan prisma pasut — bukan angka literatur.");

// ---------- 6. Empat hitungan ----------
s = pres.addSlide({ masterName: "ISI", sectionTitle: "Hasil" });
s.addText("B3 · HITUNGAN WAJIB", { placeholder: "eyebrow" });
s.addText("Empat hitungan, satu kesimpulan: ambang memisahkan dua lapisan", { placeholder: "title" });
const cs = [
  [`${fmt(T.T0_dalam_menit, 1)} menit`, "T₀ teluk dalam", `vs M2 12,42 jam → tidak resonan (T₀ teluk luar ${fmt(T.T0_luar_menit, 1)} menit)`, HEX.accent3],
  [`${fmt(T.Tf_purnama, 1)} hari`, "Flushing time lapisan atas", `prisma ${fmt(T.prisma_juta, 1)} juta m³ = ${fmt(T.PV_persen, 0)}% volume (purnama); ${fmt(T.Tf_rata, 1)} hari pasut rata-rata`, HEX.accent1],
  [`${fmt(T.sh_ambang)} vs ${fmt(T.sh_cekungan)}`, "log₁₀(h/U³) ambang vs cekungan", `U ambang ≈ ${fmt(T.U_ambang)} m/s; cekungan jelas berlapis, ambang di sekitar batas 2,7 (transisi)`, HEX.accent4],
  [`${fmt(T.ztc_min, 0)} m`, `Termoklin luar terdangkal (${T.bulan_ztc_min})`, `tetap ${fmt(T.gap_tc, 0)} m di bawah ambang; air lebih padat di ${fmt(T.h_ambang, 0)} m: ${T.bulan_pembaruan}`, HEX.accent2]];
cs.forEach(([v, l, d, col], i) => {
  const x = 0.6 + (i % 2) * 6.15, y = 1.85 + Math.floor(i / 2) * 2.45;
  card(s, x, y, 5.95, 2.25);
  s.addShape(pres.shapes.OVAL, { x: x + 0.25, y: y + 0.3, w: 0.5, h: 0.5, fill: { color: col }, line: { color: col }, objectName: `nomor-${i + 1}` });
  s.addText(String(i + 1), { x: x + 0.25, y: y + 0.3, w: 0.5, h: 0.5, fontSize: 16, bold: true, color: "FFFFFF", align: "center", valign: "middle", isTextBox: true, margin: 0 });
  s.addText(v, { x: x + 0.95, y: y + 0.2, w: 4.8, h: 0.7, fontSize: 28, bold: true, color: HEX.dk1, fontFace: "Arial", isTextBox: true, margin: 0 });
  s.addText(l, { x: x + 0.95, y: y + 0.9, w: 4.8, h: 0.4, fontSize: 14, bold: true, color: HEX.dk2, isTextBox: true, margin: 0 });
  s.addText(d, { x: x + 0.95, y: y + 1.3, w: 4.8, h: 0.8, fontSize: 12, color: HEX.dk2, isTextBox: true, margin: 0, valign: "top" });
});
demoTag(s);
s.addNotes("Setiap anggota harus bisa menjelaskan asal masukan tiap hitungan (lihat 'Masukan & sumber' di dashboard).");

// ---------- 7. Musim ----------
s = pres.addSlide({ masterName: "ISI", sectionTitle: "Hasil" });
s.addText("B4 · MUSIM KRITIS", { placeholder: "eyebrow" });
s.addText(`Air dasar diperbarui ${T.bulan_pembaruan}; paling kritis ${T.bulan_kritis}`, { placeholder: "title" });
const tc = M.musim.ztc, rho = M.musim.rho_anom;
s.addChart(pres.charts.LINE, [{ name: "Termoklin luar teluk (m)", labels: M.bulan, values: tc }, { name: "Kedalaman ambang (m)", labels: M.bulan, values: M.bulan.map(() => P.h_ambang) }],
  Object.assign({ x: 0.6, y: 1.8, w: 6.2, h: 4.9, chartColors: [HEX.accent5, HEX.dk1], lineSize: 2, lineDataSymbolSize: 7, valAxisOrientation: "maxMin", valAxisMinVal: 0,
    showTitle: true, title: "Kedalaman (m), sumbu terbalik", titleFontSize: 13, titleColor: "12293D", showLegend: true, legendPos: "b", legendFontSize: 11 }, chartText));
s.addChart(pres.charts.BAR, [{ name: "Anomali ρ di kedalaman ambang", labels: M.bulan, values: rho }],
  Object.assign({ x: 7.0, y: 1.8, w: 5.7, h: 4.9, barDir: "col", chartColors: [HEX.accent2], invertedColors: [HEX.accent3], showValue: false,
    showTitle: true, title: "Anomali ρ pada kedalaman ambang (kg/m³)", titleFontSize: 13, titleColor: "12293D", showLegend: false, valAxisLabelFormatCode: "0.0", barGapWidthPct: 40 }, chartText));
demoTag(s);
s.addNotes(`Batang positif = air luar lebih padat di kedalaman ambang → bisa menyusup ke dasar teluk dalam (musim timur: angin kuat, SPL turun ${fmt(T.dT_ambang, 1)} °C, muka laut turun). Bulan kritis ${T.bulan_kritis}: indeks Q/U³ tertinggi (pemanasan kuat, angin lemah). Termoklin rata-rata bulanan tidak pernah naik ke ${fmt(T.h_ambang, 0)} m — di sinilah teori sederhana gagal; literatur R3: gelombang internal pasut mengangkat air hingga dari 200 m.`);

// ---------- 8. Prediksi vs hasil ----------
s = pres.addSlide({ masterName: "ISI", sectionTitle: "Hasil" });
s.addText("B4a · PREDIKSI H3 VS DATA", { placeholder: "eyebrow" });
s.addText("Di mana teori sederhana meleset", { placeholder: "title" });
const pr = [["Besaran", "Prediksi H3", "Hasil data", "Selisih"].map((t) => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: HEX.dk1 } } })),
  ...PR.prediksi.map((p) => { const v = T[p.token]; const d = typeof v === "number" ? v - p.prediksi : null;
    return [p.besaran, `${fmt(p.prediksi)} ${p.satuan}`, `${fmt(v)} ${p.satuan}`, d === null ? "–" : `${d > 0 ? "+" : ""}${fmt(d)} (${d > 0 ? "+" : ""}${fmt(100 * d / p.prediksi, 0)}%)`]
      .map((t, i) => ({ text: t, options: { bold: i === 2, align: i ? "right" : "left", color: i === 3 ? (d > 0 ? "8A3615" : "1D4466") : HEX.dk1 } })); })];
s.addTable(pr, { x: 0.6, y: 1.85, w: 12.1, colW: [4.6, 2.5, 2.5, 2.5], fontSize: 15, color: HEX.dk1, fill: { color: "FBF9F4" }, border: { type: "solid", color: "DDD5C6", pt: 0.75 }, rowH: 0.55 });
s.addText(`Teori sederhana gagal di sini: termoklin rata-rata bulanan tetap ${fmt(T.gap_tc, 0)} m di bawah ambang, padahal air dasar tetap diperbarui — oleh gelombang internal pasut yang tidak terlihat di data bulanan.`, { x: 0.6, y: 5.6, w: 12.1, h: 0.9, fontSize: 15, italic: true, color: HEX.dk2, isTextBox: true, margin: 0 });
demoTag(s);
s.addNotes("Isi penjelasan selisih dari content/predictions_h3.json.");

// ---------- 9. Uji klaim ----------
pres.addSection({ title: "Penutup" });
s = pres.addSlide({ masterName: "ISI", sectionTitle: "Penutup" });
s.addText("B4c · UJI KLAIM", { placeholder: "eyebrow" });
s.addText(`Putusan: ${K.putusan}`, { placeholder: "title", color: C.accent2 });
K.bukti.forEach((b, i) => {
  const x = 0.6 + i * 4.1;
  card(s, x, 1.85, 3.9, 3.7);
  s.addText(`Bukti ${i + 1}`, { x: x + 0.25, y: 2.05, w: 3.4, h: 0.5, fontSize: 20, bold: true, color: C.accent1, isTextBox: true, margin: 0 });
  s.addText(b.judul, { x: x + 0.25, y: 2.6, w: 3.4, h: 0.7, fontSize: 15, bold: true, color: HEX.dk1, isTextBox: true, margin: 0, valign: "top" });
  s.addText(tok(b.isi), { x: x + 0.25, y: 3.35, w: 3.4, h: 2.1, fontSize: 13, color: HEX.dk2, isTextBox: true, margin: 0, valign: "top" });
});
s.addText(tok(K.alasan), { x: 0.6, y: 5.75, w: 12.1, h: 0.95, fontSize: 13, color: HEX.dk1, isTextBox: true, margin: 0, valign: "top" });
demoTag(s);
s.addNotes("Klik tiap bukti di dashboard untuk melompat ke peta / deret waktu / kalkulator.");

// ---------- 10. Rekomendasi ----------
s = pres.addSlide({ masterName: "GELAP", sectionTitle: "Penutup" });
s.addText("B5 · REKOMENDASI", { placeholder: "eyebrow" });
s.addText("Kurangi beban dari darat dulu; ukur air dasar sebelum mengubah ambang", { placeholder: "title", fontSize: 26 });
const recs = [["Pemerintah kota", "Memperdalam/melebarkan ambang tidak mengubah flushing lapisan atas (P = A·R); manfaatnya hanya untuk air dasar dan harus diuji model 3D dulu."],
  ["Pembudidaya", `Paling berisiko ${T.bulan_kritis}, lalu air dasar terperangkap ${T.bulan_stagnan}; kurangi kepadatan, pantau oksigen, jaring jangan dekat dasar.`],
  ["Data lapangan", "CTD + oksigen bulanan permukaan–dasar di cekungan; ADCP di selat Galala–Poka satu siklus purnama–perbani; muka air di kepala teluk."]];
recs.forEach(([h, t], i) => {
  const y = 1.95 + i * 1.6;
  s.addShape(pres.shapes.OVAL, { x: 0.6, y: y + 0.1, w: 0.6, h: 0.6, fill: { color: HEX.accent1 }, line: { color: HEX.accent1 }, objectName: `rek-${i + 1}` });
  s.addText(String(i + 1), { x: 0.6, y: y + 0.1, w: 0.6, h: 0.6, fontSize: 18, bold: true, color: "FFFFFF", align: "center", valign: "middle", isTextBox: true, margin: 0 });
  s.addText(h, { x: 1.45, y, w: 11, h: 0.45, fontSize: 18, bold: true, color: "7FD3C8", isTextBox: true, margin: 0 });
  s.addText(t, { x: 1.45, y: y + 0.45, w: 11.2, h: 0.95, fontSize: 15, color: "FFFFFF", isTextBox: true, margin: 0, valign: "top" });
});
s.addText(`Keterbatasan utama: ${ME.keterbatasan[0]}`, { x: 0.6, y: 6.6, w: 11.5, h: 0.4, fontSize: 11, color: "9FB0BF", isTextBox: true, margin: 0 });
demoTag(s, true);
s.addNotes("Akhiri dengan jawaban awam, lalu pindah ke demo dashboard.");

const OUT = path.join(__dirname, "Kelompok14_TelukAmbonDalam.pptx");
pres.writeFile({ fileName: OUT }).then(async () => {
  if (applyTheme) await applyTheme(OUT, THEME);
  console.log("PPT ->", OUT);
});
