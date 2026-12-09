/* Dashboard Kelompok 14 — Teluk Ambon Dalam
   Semua angka dibaca dari docs/data/*.json (keluaran scripts/pipeline.py). Tidak ada angka hasil diketik di sini. */
const C = { s1: "#1F6FB2", s2: "#C65A2E", s3: "#00917F", s4: "#7A4FA0", ink: "#12293D", ink2: "#3E5366",
  muted: "#6B7A88", grid: "#E6DFD2", surface: "#FBF9F4" };
const FILES = ["meta", "sites", "results", "harmonics", "tide", "spectrum", "lagcorr", "monthly", "profiles",
  "claim", "predictions_h3", "scenario", "datasets", "methods"];
const D = {};
const G = 9.81;

const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, html = "") => { const e = document.createElement(tag); Object.assign(e, attrs); if (html) e.innerHTML = html; return e; };
const fmt = (v, d = 2) => (v === null || v === undefined || Number.isNaN(v)) ? "–" :
  (typeof v === "number" ? v.toLocaleString("id-ID", { maximumFractionDigits: d }) : v);
const tok = (s) => (s || "").replace(/\{\{(\w+)\}\}/g, (_, k) => {
  const v = D.results?.token?.[k]; return v === undefined ? `{{${k}}}` : fmt(v, 2); });

const plotCfg = { displaylogo: false, responsive: true, modeBarButtonsToRemove: ["lasso2d", "select2d"] };
const baseLayout = (extra = {}) => Object.assign({
  paper_bgcolor: C.surface, plot_bgcolor: C.surface, margin: { l: 60, r: 18, t: 36, b: 46 },
  font: { family: "IBM Plex Sans, sans-serif", size: 13, color: C.ink },
  xaxis: { gridcolor: C.grid, zeroline: false, linecolor: C.grid },
  yaxis: { gridcolor: C.grid, zeroline: false, linecolor: C.grid },
  legend: { orientation: "h", y: 1.12, x: 0 }, hovermode: "x unified",
  hoverlabel: { bgcolor: "#fff", bordercolor: C.grid, font: { color: C.ink } },
}, extra);

async function load() {
  await Promise.all(FILES.map(async (f) => {
    try { const r = await fetch(`data/${f}.json`, { cache: "no-cache" }); if (r.ok) D[f] = await r.json(); }
    catch (e) { console.warn("gagal memuat", f, e); }
  }));
  try { const r = await fetch("data/summary.md", { cache: "no-cache" }); if (r.ok) D.summary = await r.text(); } catch (e) {}
}

/* ---------------- header & ringkasan ---------------- */
function renderHeader() {
  if (D.meta?.demo) { $("#demo-banner").hidden = false; document.body.classList.add("demo"); }
  setVerdict($("#hero-verdict"), D.claim?.putusan || "–");
}
function setVerdict(node, v) {
  node.textContent = v; const u = v.toUpperCase();
  node.classList.add(u.startsWith("BENAR SEBAGIAN") ? "v-sebagian" : u.startsWith("BENAR") ? "v-benar" : u.startsWith("SALAH") ? "v-salah" : "v");
}
function md(s) {
  return tok(s).split(/\n\s*\n/).map((p) => `<p>${p.trim().replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>")}</p>`).join("");
}
function renderSummary() {
  if (!D.summary) return;
  $("#summary").innerHTML = md(D.summary);
  const n = $("#summary").innerText.trim().split(/\s+/).length;
  $("#wordcount").innerHTML = `${n} kata ${n <= 300 ? "· memenuhi batas ≤ 300" : "· <b style='color:#8E1F1F'>melebihi 300 kata</b>"}`;
}

/* ---------------- peta ---------------- */
let map, monthLayer, playTimer;
const seqScale = ["#DCE9F5", "#9EC3E6", "#5A97CF", "#1F6FB2", "#123F6B"];
const divScale = ["#1F6FB2", "#8FB3D6", "#D9D4CB", "#E2A487", "#C65A2E"];
function colorAt(scale, t) {
  t = Math.max(0, Math.min(1, t)); const i = t * (scale.length - 1); const a = Math.floor(i), b = Math.min(a + 1, scale.length - 1);
  const h = (x) => [1, 3, 5].map((k) => parseInt(x.slice(k, k + 2), 16)); const A = h(scale[a]), B = h(scale[b]), f = i - a;
  return `rgb(${A.map((v, j) => Math.round(v + (B[j] - v) * f)).join(",")})`;
}
function renderMap() {
  const S = D.sites; if (!S) return;
  const dm = S.domain;
  map = L.map("map", { zoomControl: true }).fitBounds([[dm.lat_min - 0.02, dm.lon_min], [dm.lat_max, dm.lon_max]]);
  const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" });
  const esri = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    { maxZoom: 18, attribution: "Esri World Imagery" }).addTo(map);
  L.control.layers({ "Citra satelit": esri, "OpenStreetMap": osm }, {}, { position: "topright" }).addTo(map);
  L.control.scale({ imperial: false }).addTo(map);

  // graticule 0.05°
  const grat = L.layerGroup().addTo(map);
  for (let lon = 127.95; lon <= 128.35001; lon += 0.05) {
    L.polyline([[-3.9, lon], [-3.5, lon]], { color: "#fff", weight: 0.6, opacity: 0.45, interactive: false }).addTo(grat);
    L.marker([dm.lat_min - 0.035, lon], { icon: L.divIcon({ className: "grat-label", html: `${lon.toFixed(2)}°BT`, iconSize: null }), interactive: false }).addTo(grat);
  }
  for (let lat = -3.85; lat <= -3.55; lat += 0.05) {
    L.polyline([[lat, 127.9], [lat, 128.4]], { color: "#fff", weight: 0.6, opacity: 0.45, interactive: false }).addTo(grat);
    L.marker([lat, dm.lon_min - 0.045], { icon: L.divIcon({ className: "grat-label", html: `${Math.abs(lat).toFixed(2)}°LS`, iconSize: null }), interactive: false }).addTo(grat);
  }
  // koordinat kursor
  const Coord = L.Control.extend({ onAdd() { this._d = L.DomUtil.create("div", "coord"); this._d.textContent = "gerakkan kursor"; return this._d; } });
  const coord = new Coord({ position: "bottomleft" }).addTo(map);
  map.on("mousemove", (e) => { coord._d.textContent = `${e.latlng.lng.toFixed(4)}°BT, ${Math.abs(e.latlng.lat).toFixed(4)}°LS`; });

  if (S.poligon) L.polygon(S.poligon.map(([lo, la]) => [la, lo]), { color: "#fff", weight: 1.5, dashArray: "5 5", fillOpacity: 0.05 })
    .bindTooltip("Poligon kerja Teluk Ambon Dalam").addTo(map);
  if (S.transek) L.polyline(S.transek.map((p) => [p.lat, p.lon]), { color: C.s2, weight: 5 })
    .bindTooltip("Transek ambang Galala–Poka").addTo(map);
  Object.entries(S.titik).forEach(([k, p]) => {
    L.circleMarker([p.lat, p.lon], { radius: 5, color: "#fff", weight: 2, fillColor: C.ink, fillOpacity: 1 })
      .bindPopup(`<b>${p.nama}</b><br>${p.lon.toFixed(3)}°BT, ${Math.abs(p.lat).toFixed(3)}°LS<br>peran: ${p.peran}`).addTo(map);
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: "site-label", html: p.nama, iconSize: null, iconAnchor: [-8, 8] }), interactive: false }).addTo(map);
  });
  monthLayer = L.layerGroup().addTo(map);

  const sel = $("#layer-select");
  Object.entries(D.monthly?.lapisan || {}).forEach(([k, v]) => sel.append(el("option", { value: k, textContent: v.label })));
  sel.onchange = updateMap; $("#month").oninput = updateMap;
  $("#play").onclick = () => {
    if (playTimer) { clearInterval(playTimer); playTimer = null; $("#play").textContent = "▶ Putar 12 bulan"; return; }
    $("#play").textContent = "■ Berhenti";
    playTimer = setInterval(() => { const m = $("#month"); m.value = (+m.value + 1) % 12; updateMap(); }, 900);
  };
  legend = L.control({ position: "bottomright" }); legend.onAdd = () => (legendDiv = L.DomUtil.create("div", "legend")); legend.addTo(map);
  updateMap();
}
let legend, legendDiv;
function updateMap() {
  const key = $("#layer-select").value, m = +$("#month").value, Ly = D.monthly.lapisan[key];
  const name = D.monthly.bulan[m];
  $("#month-label").textContent = name; $("#prof-month").textContent = name;
  monthLayer.clearLayers();
  const all = Object.values(Ly.titik).flat().filter((v) => v !== null);
  let lo = Math.min(...all), hi = Math.max(...all);
  const div = Ly.skema === "diverging"; if (div) { hi = Math.max(Math.abs(lo), Math.abs(hi)); lo = -hi; }
  const scale = div ? divScale : seqScale, rev = Ly.skema === "sequential_r";
  const info = [];
  Object.entries(Ly.titik).forEach(([site, vals]) => {
    const p = D.sites.titik[site], v = vals[m]; if (v === null) return;
    let t = (v - lo) / (hi - lo || 1); if (rev) t = 1 - t;
    L.circleMarker([p.lat, p.lon], { radius: 16, color: "#fff", weight: 2, fillColor: colorAt(scale, t), fillOpacity: 0.95 })
      .bindTooltip(`${p.nama}<br><b>${fmt(v, 3)} ${Ly.satuan}</b> (${name})`).addTo(monthLayer);
    info.push(`${p.nama}: <b>${fmt(v, 3)} ${Ly.satuan}</b>`);
  });
  if (Ly.vektor) Object.entries(Ly.vektor).forEach(([site, uv]) => {
    const p = D.sites.titik[site], u = uv.u[m], v = uv.v[m], k = 0.012;
    const end = [p.lat + v * k, p.lon + u * k];
    L.polyline([[p.lat, p.lon], end], { color: "#fff", weight: 3 }).addTo(monthLayer);
    L.circleMarker(end, { radius: 4, color: "#fff", fillColor: "#fff", fillOpacity: 1 }).addTo(monthLayer);
    info.push(`Arah angin bertiup ke: u = ${fmt(u)} m/s, v = ${fmt(v)} m/s`);
  });
  $("#layer-info").innerHTML = `<div><b>${Ly.label}</b> · ${name}</div>${info.join("<br>")}`;
  const sc = rev ? [...scale].reverse() : scale;
  legendDiv.innerHTML = `<b>${Ly.label}</b> [${Ly.satuan}]<div class="bar" style="background:linear-gradient(90deg,${sc.join(",")})"></div>
    <div class="ends"><span>${fmt(lo, 2)}</span>${div ? "<span>0</span>" : ""}<span>${fmt(hi, 2)}</span></div>`;
  drawProfile(m); drawTc(m);
}
function drawProfile(m) {
  const P = D.profiles; if (!P) return; const b = P.bulan[m];
  const sill = (xa) => ({ type: "line", xref: xa + " domain", x0: 0, x1: 1, y0: P.h_ambang, y1: P.h_ambang, line: { color: C.ink, dash: "dash", width: 1.5 } });
  const yax = { range: [150, 0], gridcolor: C.grid, zeroline: false };
  Plotly.react("chart-profile", [
    { x: b.T, y: P.z, name: "Suhu", mode: "lines", line: { color: C.s2, width: 2 }, hovertemplate: "%{y} m: %{x:.2f} °C<extra></extra>" },
    { x: b.rho.map((r) => r - 1000), y: P.z, name: "σ₀", xaxis: "x2", yaxis: "y2", mode: "lines", line: { color: C.s1, width: 2 }, hovertemplate: "%{y} m: σ₀ %{x:.2f}<extra></extra>" },
  ], baseLayout({ hovermode: "closest", showlegend: false, margin: { l: 60, r: 14, t: 20, b: 50 },
    grid: { rows: 1, columns: 2, pattern: "independent" },
    xaxis: { title: "Suhu (°C)", gridcolor: C.grid, domain: [0, 0.47] }, yaxis: Object.assign({ title: "Kedalaman (m)" }, yax),
    xaxis2: { title: "σ₀ (kg/m³)", gridcolor: C.grid, domain: [0.53, 1] }, yaxis2: Object.assign({ matches: "y", showticklabels: false }, yax),
    shapes: [sill("x"), sill("x2")],
    annotations: [{ xref: "x2 domain", x: 0.98, yref: "y2", y: P.h_ambang, text: `ambang ${fmt(P.h_ambang)} m`, showarrow: false, yanchor: "bottom", xanchor: "right", font: { size: 12 } }],
  }), plotCfg);
}
function drawTc(m) {
  const L1 = D.monthly?.lapisan; if (!L1) return;
  const tc = L1.ztc.titik.profil_luar, rho = L1.rho_ambang.titik.profil_luar, h = D.profiles.h_ambang, months = D.monthly.bulan;
  Plotly.react("chart-tc", [
    { x: months, y: tc, name: "Termoklin luar teluk", mode: "lines+markers", line: { color: C.s3, width: 2 }, marker: { size: 8 }, hovertemplate: "%{y:.0f} m<extra>termoklin</extra>" },
    { x: months, y: months.map(() => h), name: "Kedalaman ambang", mode: "lines", line: { color: C.ink, dash: "dash", width: 2 }, hovertemplate: "%{y:.0f} m<extra>ambang</extra>" },
    { x: [months[m]], y: [tc[m]], mode: "markers", marker: { size: 16, color: "rgba(0,0,0,0)", line: { color: C.s2, width: 2.5 } }, showlegend: false, hoverinfo: "skip" },
  ], baseLayout({ yaxis: { range: [Math.max(...tc) * 1.1, 0], title: "Kedalaman (m)", gridcolor: C.grid, zeroline: false }, margin: { l: 60, r: 18, t: 30, b: 70 },
    annotations: rho ? [{ xref: "paper", yref: "paper", x: 0, y: -0.2, showarrow: false, xanchor: "left", font: { size: 12, color: C.muted },
      text: `Anomali ρ di kedalaman ambang bulan ${months[m]}: ${fmt(rho[m], 3)} kg/m³ (positif = air luar lebih padat)` }] : [] }), plotCfg);
}

/* ---------------- deret waktu ---------------- */
function renderSeries() {
  const H = D.harmonics, T = D.tide; if (!H || !T) return;
  const q = H.qc;
  const stats = [
    [fmt(H.tunggang_purnama) + " m", "tunggang purnama 2(M2+S2)"], [fmt(H.formzahl, 3), `Formzahl → ${H.tipe}`],
    [fmt(100 * H.varians_dijelaskan, 1) + "%", "varians dijelaskan harmonik"], [`${q.n_gap} jam`, `gap dari ${q.n_jam} jam`],
    [`${q.n_spike}`, "spike dibuang"], [`${q.mulai.slice(0, 7)} – ${q.selesai.slice(0, 7)}`, "periode analisis"]];
  $("#qc-row").innerHTML = stats.map(([v, l]) => `<div class="stat"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("");

  const t0 = new Date(T.t0.replace(" ", "T") + "Z"); const x = T.mentah.map((_, i) => new Date(t0.getTime() + i * 3600e3));
  Plotly.newPlot("chart-tide", [
    { x, y: T.mentah, name: "Observasi (QC)", line: { color: C.s1, width: 1 } },
    { x, y: T.prediksi, name: "Prediksi harmonik", line: { color: C.s2, width: 1 } },
  ], baseLayout({ title: { text: "Muka laut relatif MSL periode (m)", font: { size: 14 }, x: 0, y: 0.98, yanchor: "top" }, margin: { l: 60, r: 18, t: 80, b: 30 }, legend: { orientation: "h", y: 1.0, yanchor: "bottom", x: 0.45 },
    yaxis: { title: "m", gridcolor: C.grid }, xaxis: { rangeslider: { visible: true, thickness: 0.08 }, gridcolor: C.grid,
      range: [x[0], x[24 * 30]], rangeselector: { buttons: [{ count: 7, label: "7 hr", step: "day", stepmode: "backward" },
        { count: 1, label: "1 bln", step: "month", stepmode: "backward" }, { step: "all", label: "semua" }] } } }), plotCfg);
  Plotly.newPlot("chart-resid", [
    { x, y: T.residu, name: "Residu (obs − prediksi)", line: { color: C.s3, width: 0.8 }, opacity: 0.55 },
    { x, y: T.terfilter, name: "Residu terfilter Godin (> 2 hari)", line: { color: C.s4, width: 2 } },
  ], baseLayout({ title: { text: "Residu non-pasut", font: { size: 14 }, x: 0, y: 0.98, yanchor: "top" }, margin: { l: 60, r: 18, t: 70, b: 40 }, legend: { orientation: "h", y: 1.02, yanchor: "bottom", x: 0.3 }, yaxis: { title: "m", gridcolor: C.grid } }), plotCfg);

  const top = H.konstituen.filter((c) => c.periode_jam).slice(0, 10);
  Plotly.newPlot("chart-harm", [{ type: "bar", x: top.map((c) => c.nama), y: top.map((c) => c.amp),
    error_y: { type: "data", array: top.map((c) => c.amp_ci), color: C.muted, thickness: 1 },
    marker: { color: C.s1 }, hovertemplate: "%{x}: %{y:.3f} m<extra></extra>" }],
  baseLayout({ title: { text: "Amplitudo konstituen utama (± CI 95%)", font: { size: 14 }, x: 0 }, yaxis: { title: "Amplitudo (m)", gridcolor: C.grid }, hovermode: "closest", bargap: 0.35 }), plotCfg);
  $("#harm-table").innerHTML = `<tr><th>Konstituen</th><th class="num">Periode (jam)</th><th class="num">Amp (m)</th><th class="num">± CI</th><th class="num">Fase g (°)</th><th class="num">± CI</th></tr>` +
    H.konstituen.slice(0, 20).map((c) => `<tr><td>${c.nama}</td><td class="num">${fmt(c.periode_jam, 2)}</td><td class="num">${fmt(c.amp, 3)}</td><td class="num">${fmt(c.amp_ci, 3)}</td><td class="num">${fmt(c.fase, 1)}</td><td class="num">${fmt(c.fase_ci, 1)}</td></tr>`).join("");

  const S = D.spectrum;
  if (S) Plotly.newPlot("chart-spec", [{ x: S.f_cpd, y: S.psd, line: { color: C.s1, width: 1.5 }, hovertemplate: "%{x:.3f} cpd: %{y:.2e}<extra></extra>", name: "PSD" }],
    baseLayout({ title: { text: `Spektrum daya Welch (${S.satuan})`, font: { size: 14 }, x: 0 }, hovermode: "closest", showlegend: false,
      xaxis: { type: "log", title: "Frekuensi (siklus/hari)", gridcolor: C.grid }, yaxis: { type: "log", title: "PSD", gridcolor: C.grid },
      shapes: [[1, "diurnal"], [2, "semi-diurnal"], [4, "kuarter-diurnal"]].map(([f]) => ({ type: "line", x0: f, x1: f, yref: "paper", y0: 0, y1: 1, line: { color: C.s2, dash: "dot", width: 1 } })),
      annotations: [[1, "D1"], [2, "D2"], [4, "D4"]].map(([f, t]) => ({ x: Math.log10(f), yref: "paper", y: 1, text: t, showarrow: false, font: { color: C.s2, size: 12 } })) }), plotCfg);
  const Lg = D.lagcorr;
  if (Lg) {
    Plotly.newPlot("chart-lag", [{ type: "bar", x: Lg.lag_hari, y: Lg.r, marker: { color: Lg.lag_hari.map((l) => l === Lg.lag_terbaik ? C.s2 : C.s1) }, hovertemplate: "lag %{x} hari: r = %{y:.2f}<extra></extra>" }],
      baseLayout({ title: { text: `Lag-korelasi: ${Lg.x} vs ${Lg.y}`, font: { size: 14 }, x: 0 }, hovermode: "closest", bargap: 0.25,
        xaxis: { title: "Lag (hari) — positif: angin mendahului muka laut", gridcolor: C.grid }, yaxis: { title: "r", range: [-1, 1], gridcolor: C.grid } }), plotCfg);
    $("#lag-note").textContent = `Korelasi terbesar r = ${fmt(Lg.r_terbaik)} pada lag ${Lg.lag_terbaik} hari (n = ${Lg.n} hari). Uji signifikansi dengan memperhitungkan autokorelasi (derajat bebas efektif).`;
  }
  document.querySelectorAll("#series-tabs .tab").forEach((b) => b.onclick = () => showTab(b.dataset.tab));
}
function showTab(name) {
  document.querySelectorAll("#series-tabs .tab").forEach((x) => x.classList.toggle("active", x.dataset.tab === name));
  document.querySelectorAll("#deret .tabpane").forEach((p) => p.classList.toggle("active", p.dataset.pane === name));
  document.querySelectorAll(`#deret [data-pane="${name}"] .chart`).forEach((c) => c.data && Plotly.Plots.resize(c));
}

/* ---------------- prediksi vs hasil ---------------- */
function renderPred() {
  const P = D.predictions_h3; if (!P) return;
  $("#pred-note").innerHTML = `Dikunci ${P.dikunci}. ${P.catatan || ""}`;
  $("#pred-table").innerHTML = `<tr><th>Besaran</th><th class="num">Prediksi H3</th><th class="num">Hasil data</th><th class="num">Selisih</th><th>Dasar prediksi</th><th>Penjelasan selisih</th></tr>` +
    P.prediksi.map((p) => {
      const v = D.results?.token?.[p.token]; const d = (typeof v === "number") ? v - p.prediksi : null;
      const pct = d !== null && p.prediksi ? ` (${d > 0 ? "+" : ""}${fmt(100 * d / p.prediksi, 0)}%)` : "";
      return `<tr><td>${p.besaran}</td><td class="num">${fmt(p.prediksi)} ${p.satuan}</td><td class="num"><b>${fmt(v)}</b> ${p.satuan}</td>
        <td class="num ${d > 0 ? "diff-pos" : "diff-neg"}">${d === null ? "–" : (d > 0 ? "+" : "") + fmt(d) + pct}</td><td>${p.dasar}</td><td>${P.penjelasan_selisih?.[p.token] || "–"}</td></tr>`;
    }).join("");
}

/* ---------------- uji klaim ---------------- */
function renderClaim() {
  const K = D.claim; if (!K) return;
  $("#claim-title").textContent = `“${K.klaim}”`;
  setVerdict($("#claim-verdict"), K.putusan); $("#claim-reason").textContent = tok(K.alasan);
  $("#evidence").innerHTML = "";
  K.bukti.forEach((b, i) => {
    const card = el("div", { className: "ev" }, `<div class="n">Bukti ${i + 1}</div><h3>${b.judul}</h3><p>${tok(b.isi)}</p>`);
    const btn = el("button", { className: "btn ghost", type: "button", textContent: linkLabel(b.tautan) });
    btn.onclick = () => follow(b.tautan); card.append(btn); $("#evidence").append(card);
  });
  $("#claim-limit").textContent = "Batas: " + (K.batas || "");
}
const linkLabel = (t) => ({ peta: "Lihat di peta →", deret: "Lihat deret waktu →", kalkulator: "Coba di kalkulator →" }[t.bagian] || "Lihat →");
function follow(t) {
  if (t.bagian === "peta") { if (t.lapisan) $("#layer-select").value = t.lapisan; if (t.bulan !== undefined) $("#month").value = t.bulan - 1; updateMap(); }
  if (t.bagian === "deret") showTab("ts");
  document.getElementById(t.bagian === "peta" ? "peta" : t.bagian).scrollIntoView();
}

/* ---------------- kalkulator ---------------- */
const SL = [
  ["h_ambang", "Kedalaman ambang", "m", 4, 40, 0.5],
  ["W_ambang", "Lebar ambang", "m", 200, 3000, 50],
  ["R", "Tunggang pasut", "m", 0.3, 3.5, 0.05],
  ["b_return", "Fraksi aliran balik b", "-", 0, 0.8, 0.05],
  ["h_dalam", "Kedalaman rata-rata teluk dalam", "m", 5, 60, 1],
  ["ztc", "Kedalaman termoklin di luar teluk", "m", 5, 150, 1],
];
let calcDefault, calcState;
function renderCalc() {
  const R = D.results; if (!R) return;
  calcDefault = Object.assign({}, R.default_kalkulator, { ztc: R.token.ztc_min });
  calcState = { ...calcDefault };
  const box = $("#calc-inputs"); box.innerHTML = "<h3>Masukan</h3>";
  SL.forEach(([k, label, unit, mn, mx, st]) => {
    const w = el("div", { className: "slider" }, `<div class="top"><span>${label}</span><b id="v-${k}"></b></div>`);
    const inp = el("input", { type: "range", min: mn, max: mx, step: st, value: calcState[k], id: `s-${k}` });
    inp.oninput = () => { calcState[k] = +inp.value; calc(); };
    w.append(inp, el("div", { className: "def" }, `bawaan dari data: ${fmt(calcDefault[k])} ${unit}`)); box.append(w);
  });
  $("#calc-reset").onclick = () => { calcState = { ...calcDefault }; SL.forEach(([k]) => ($(`#s-${k}`).value = calcState[k])); calc(); };
  $("#hide-results").onchange = (e) => { $("#calc-out").classList.toggle("blur", e.target.checked); $("#calc-reveal").hidden = !e.target.checked; };
  $("#reveal-btn").onclick = () => { $("#hide-results").checked = false; $("#calc-out").classList.remove("blur"); $("#calc-reveal").hidden = true; };
  calc();
}
function model(s) {
  // rumus identik dengan scripts/oceanlib.py
  const T = s.T_jam * 3600, d = calcDefault;
  const shape = d.Ac_ambang / (d.W_ambang * d.h_ambang);         // faktor bentuk penampang dari data
  const Ac = shape * s.W_ambang * s.h_ambang;
  const V = d.V_dalam * (s.h_dalam / d.h_dalam);
  const AcB = d.Ac_cekungan * (s.h_dalam / d.h_dalam);
  const P = d.A_dalam * s.R;
  const Tf = V * T / ((1 - s.b_return) * P);
  const U = Math.PI * P / (Ac * T), Ub = Math.PI * P / (AcB * T);
  return { T0: 4 * d.L_dalam / Math.sqrt(G * s.h_dalam) / 60, T0r: 4 * d.L_dalam / Math.sqrt(G * s.h_dalam) / T,
    P: P / 1e6, Tf: Tf / 86400, U, shS: Math.log10(s.h_ambang / U ** 3), shB: Math.log10(s.h_dalam / Ub ** 3), gap: s.ztc - s.h_ambang };
}
function calc() {
  SL.forEach(([k, , unit]) => ($(`#v-${k}`).textContent = `${fmt(calcState[k])} ${unit}`));
  const a = model(calcState), b = model(calcDefault), crit = calcDefault.sh_kritis;
  const row = (label, key, unit, d = 2, extra = "") => {
    const dv = a[key] - b[key], rel = b[key] ? dv / Math.abs(b[key]) : 0;
    const arrow = Math.abs(rel) < 0.005 ? "<span style='color:#6B7A88'>tetap</span>" : `<span class="${dv > 0 ? "diff-pos" : "diff-neg"}">${dv > 0 ? "▲" : "▼"} ${fmt(Math.abs(dv), d)}</span>`;
    return `<div class="out-row"><span>${label} ${extra}</span><span class="v">${fmt(a[key], d)} <small>${unit}</small></span><span class="d">${arrow}</span></div>`;
  };
  const badge = (v) => v < crit ? `<span class="badge mix">tercampur</span>` : `<span class="badge strat">dapat berlapis</span>`;
  const notes = [];
  if (calcState.h_ambang !== calcDefault.h_ambang || calcState.W_ambang !== calcDefault.W_ambang)
    notes.push("Mengubah ambang <b>tidak mengubah flushing time</b> menurut metode prisma (P = A·R tidak bergantung pada ambang), selama ambang tidak mencekik pasut. Yang berubah: kecepatan dan pengadukan di ambang, serta kedalaman air luar yang bisa masuk.");
  notes.push(a.gap <= 0 ? "Termoklin luar <b>di atas</b> kedalaman ambang → air dingin dan padat dapat melimpas ambang dan memperbarui air dasar."
    : `Termoklin luar ${fmt(a.gap, 0)} m <b>di bawah</b> ambang → pembaruan air dasar hanya oleh air yang sedikit lebih padat di kedalaman ambang (lihat anomali ρ di peta).`);
  $("#calc-out").innerHTML =
    row("T₀ teluk dalam", "T0", "menit", 1) + row("T₀ / T_M2", "T0r", "", 3) + row("Prisma pasut", "P", "juta m³", 2) +
    row("Flushing time lapisan atas", "Tf", "hari", 1) + row("Arus pasut di ambang", "U", "m/s", 2) +
    row("log₁₀(h/U³) ambang", "shS", "", 2, badge(a.shS)) + row("log₁₀(h/U³) cekungan", "shB", "", 2, badge(a.shB)) +
    row("Termoklin − ambang", "gap", "m", 0) + `<div class="note-box">${notes.join("<br><br>")}</div>`;
}

/* ---------------- hitungan B3, skenario, metode ---------------- */
function renderCalcs() {
  const R = D.results; if (!R) return;
  $("#calcs").innerHTML = R.hitungan.map((c, i) => `<div class="calc"><p class="eyebrow">${i + 1} · ${c.topik}</p><h3>${c.judul}</h3>
    <div class="formula">${c.rumus}</div>
    <div class="res">${c.hasil.map((h) => `<div><b>${fmt(h.nilai, 3)} <small>${h.satuan}</small></b><span>${h.nama}${h.bulan ? " (" + h.bulan + ")" : ""}</span></div>`).join("")}</div>
    <p class="makna">${c.makna}</p>
    <details><summary>Masukan & sumber</summary><table>${c.masukan.map((m) => `<tr><td>${m.simbol}</td><td class="num">${fmt(m.nilai, 4)} ${m.satuan || ""}</td><td><span class="badge ${m.status}">${m.status}</span> ${m.sumber}</td></tr>`).join("")}</table></details></div>`).join("");
}
function renderScenario() {
  const S = D.scenario; if (!S) return;
  $("#scen-title").textContent = `Skenario tambahan — ${S.status}`;
  $("#scenario").innerHTML = `<p><b>Skenario:</b> ${tok(S.skenario)}</p><p><b>Jawaban:</b> ${tok(S.jawaban)}</p>` +
    (S.hitungan?.length ? `<table><tr><th>Besaran</th><th class="num">Nilai</th><th>Rumus / sumber</th></tr>${S.hitungan.map((h) => `<tr><td>${h.besaran}</td><td class="num">${fmt(h.nilai)} ${h.satuan}</td><td>${h.rumus || ""}</td></tr>`).join("")}</table>` : "");
}
function renderMethods() {
  const Ds = D.datasets, M = D.methods, meta = D.meta;
  if (Ds) $("#ds-table").innerHTML = `<tr><th>Kode</th><th>Produk</th><th>ID</th><th>Versi</th><th>Domain</th><th>Periode</th><th>Tgl unduh</th><th>Dipakai untuk</th></tr>` +
    Ds.data.map((d) => `<tr><td><b>${d.kode}</b></td><td>${d.produk}</td><td>${d.id}</td><td>${d.versi || "–"}</td><td>${d.domain}</td><td>${d.periode || "–"}</td><td>${d.unduh || "–"}</td><td>${d.dipakai_untuk}</td></tr>`).join("");
  if (M) { $("#steps").innerHTML = M.langkah.map((s) => `<li>${s}</li>`).join(""); $("#limits").innerHTML = M.keterbatasan.map((s) => `<li>${s}</li>`).join(""); }
  if (meta) {
    $("#team").innerHTML = meta.anggota.map((a) => `<li><b>${a.nama}</b> — ${a.tugas}</li>`).join("");
    $("#repo").href = meta.repo_url; $("#repo").textContent = meta.repo_url;
    $("#build-info").textContent = `Data dibangun ${meta.dibuat}${meta.demo ? " (DEMO)" : ""}.`;
  }
}
function navSpy() {
  const links = [...document.querySelectorAll(".topnav a")];
  const obs = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) links.forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + e.target.id)); }), { rootMargin: "-40% 0px -55% 0px" });
  document.querySelectorAll("main section").forEach((s) => obs.observe(s));
}

(async () => {
  await load();
  const steps = [renderHeader, renderSummary, renderMap, renderSeries, renderPred, renderClaim, renderCalc, renderCalcs, renderScenario, renderMethods, navSpy];
  for (const f of steps) { try { f(); } catch (e) { console.error(f.name, e); } }
})();
