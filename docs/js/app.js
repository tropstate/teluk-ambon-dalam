/* Dashboard Kelompok 14 — Teluk Ambon Dalam
   Semua angka dibaca dari docs/data/*.json (keluaran scripts/pipeline.py). Tidak ada angka hasil diketik di sini. */
{
const C = { s1: "#1F6FB2", s2: "#C65A2E", s3: "#00917F", s4: "#7A4FA0", ink: "#12293D", ink2: "#3E5366",
  muted: "#6B7A88", grid: "#E6DFD2", surface: "#FBF9F4", navy: "#0F2638", teal: "#7FD3C8" };
const FILES = ["meta", "sites", "results", "harmonics", "tide", "spectrum", "lagcorr", "monthly", "profiles",
  "claim", "predictions_h3", "scenario", "datasets", "methods", "bathy", "section"];
const D = {};
const G = 9.81;
const state = { m: 7 };   // bulan awal: Agustus (indeks 7)

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (v, d = 2) => (v === null || v === undefined || Number.isNaN(v)) ? "–" :
  (typeof v === "number" ? v.toLocaleString("id-ID", { maximumFractionDigits: d }) : esc(v));
const tok = (s) => esc(s || "").replace(/\{\{(\w+)\}\}/g, (_, k) => { const v = D.results?.token?.[k]; return v === undefined ? `{{${k}}}` : fmt(v, 2); });
const md = (s) => tok(s).split(/\n\s*\n/).map((p) => `<p>${p.trim().replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")}</p>`).join("");

const SEQ = ["#E8F1F6", "#A9CFE0", "#5A9FC6", "#2565A3", "#14365E"];
const WARM = ["#FBEDE3", "#F3C3A3", "#E3895E", "#C65A2E", "#7F3216"];
const DIV = ["#2565A3", "#8FB6D9", "#E9E4DA", "#EBA984", "#C65A2E"];
const hex2 = (x) => [1, 3, 5].map((k) => parseInt(x.slice(k, k + 2), 16));
function ramp(scale, t) {
  t = Math.max(0, Math.min(1, t)); const i = t * (scale.length - 1), a = Math.floor(i), b = Math.min(a + 1, scale.length - 1), f = i - a;
  const A = hex2(scale[a]), B = hex2(scale[b]); return `rgb(${A.map((v, j) => Math.round(v + (B[j] - v) * f)).join(",")})`;
}
const lum = (rgb) => { const [r, g, b] = rgb.match(/\d+/g).map(Number); return 0.299 * r + 0.587 * g + 0.114 * b; };

const plotCfg = { displaylogo: false, responsive: true, modeBarButtonsToRemove: ["lasso2d", "select2d"] };
const baseLayout = (extra = {}) => Object.assign({
  paper_bgcolor: C.surface, plot_bgcolor: C.surface, margin: { l: 60, r: 18, t: 36, b: 46 },
  font: { family: "IBM Plex Sans, sans-serif", size: 13, color: C.ink },
  xaxis: { gridcolor: C.grid, zeroline: false, linecolor: C.grid }, yaxis: { gridcolor: C.grid, zeroline: false, linecolor: C.grid },
  legend: { orientation: "h", y: 1.12, x: 0 }, hovermode: "x unified",
  hoverlabel: { bgcolor: "#fff", bordercolor: C.grid, font: { color: C.ink } },
}, extra);

async function load() {
  await Promise.all(FILES.map(async (f) => {
    try { const r = await fetch(`data/${f}.json`, { cache: "no-cache" }); if (r.ok) D[f] = await r.json(); } catch (e) { console.warn(f, e); }
  }));
  try { const r = await fetch("data/summary.md", { cache: "no-cache" }); if (r.ok) D.summary = await r.text(); } catch (e) {}
}
const MU = () => D.monthly.musim;
const isRenew = (m) => D.results.token.bulan_pembaruan.split(", ").includes(MU().bulan[m]);
const isCrit = (m) => (MU().kritis || []).includes(MU().bulan[m]);
const isStag = (m) => D.results.token.bulan_stagnan.split(", ").includes(MU().bulan[m]);

function setMonth(m) {
  state.m = m;
  document.querySelectorAll(".mbtn").forEach((b, i) => { b.classList.toggle("on", i === m); b.setAttribute("aria-selected", i === m); });
  const sl = $("#month"); if (sl && +sl.value !== m) sl.value = m;
  drawSection(); updateMap(); drawProfile(); highlightCalendar();
}

/* ================= HERO: penampang ================= */
function renderHero() {
  if (D.meta?.demo) $("#demo-banner").hidden = false;
  const T = D.results.token, mu = MU();
  $("#hero-months").innerHTML = mu.bulan.map((b, i) =>
    `<button class="mbtn ${isRenew(i) ? "renew" : ""} ${isCrit(i) ? "crit" : ""}" role="tab" type="button" data-m="${i}">${esc(b)}</button>`).join("");
  document.querySelectorAll(".mbtn").forEach((b) => (b.onclick = () => setMonth(+b.dataset.m)));
  $("#xsec-sub").innerHTML = `Dasar laut dari BATNAS (D8) di teluk luar; ambang & cekungan teluk dalam dari literatur (R1, R2) karena tidak teresolusi BATNAS. Air luar dari GLORYS (D6) ${esc(D.profiles.tahun)}. Garis tepi biru = bulan pembaruan, oranye = bulan kritis.`;
  const k = [
    [fmt(T.Tf_purnama, 1), "hari", "lapisan atas terbilas pasut (purnama)"],
    [fmt(T.sh_cekungan, 2), "log₁₀ h/U³", `cekungan berlapis; ambang ${fmt(T.sh_ambang, 2)} (batas ${fmt(D.results.default_kalkulator.sh_kritis, 1)})`],
    [esc(T.bulan_pembaruan), "", "air luar padat di kedalaman ambang"],
    [esc(T.bulan_kritis), "", "bulan paling kritis untuk budidaya"]];
  $("#kpis").innerHTML = k.map(([v, u, l]) => `<div class="kpi"><div class="v">${v}<small>${u}</small></div><div class="l">${l}</div></div>`).join("");
  const ro = new ResizeObserver(() => drawSection()); ro.observe($("#xsec"));
}
function seabed() {
  const S = D.section, T = D.results.token, xs = S.jarak_ambang_km, xe = S.total_km;
  const hs = T.h_ambang, hm = T.h_maks_dalam;
  const pts = [];
  // BATNAS sampai 0,6 km sebelum ambang (isi celah daratan dengan interpolasi linear)
  let last = null;
  // BATNAS dekat selat tidak andal (sel ~185 m menyentuh daratan): dipakai sampai 1,5 km sebelum ambang, lalu disambung lurus ke ambang
  S.jarak_km.forEach((x, i) => { if (x < xs - 1.5) { let d = S.kedalaman_batnas[i]; if (d === null || d < 1) d = last ?? 0; last = d; pts.push([x, d, "b"]); } });
  pts.push([xs - 0.5, hs, "l"], [xs + 0.5, hs, "l"]);
  const n = 30, x0 = xs + 0.5;
  for (let i = 1; i <= n; i++) { const x = x0 + (xe - x0) * i / n, u = (x - x0) / (xe - x0); pts.push([x, Math.max(0.5, hs + (hm - hs) * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.8 * (1 - u ** 6)), "l"]); }
  return pts;
}
function drawSection() {
  const box = $("#xsec"); if (!box || !D.section) return;
  const W = box.clientWidth, H = box.clientHeight, m = state.m, mu = MU(), T = D.results.token, S = D.section;
  const L = 52, R = 16, Tp = 30, B = 30, Dmax = 600, xe = S.total_km, xs = S.jarak_ambang_km;
  const X = (x) => L + (W - L - R) * x / xe;
  const Y = (d) => Tp + (H - Tp - B) * Math.sqrt(Math.max(0, Math.min(d, Dmax)) / Dmax);
  const bed = seabed();
  const bedPath = bed.map(([x, d], i) => `${i ? "L" : "M"}${X(x).toFixed(1)},${Y(d).toFixed(1)}`).join("");
  const water = `M${X(0)},${Y(0)} ${bedPath.replace(/^M/, "L")} L${X(xe)},${Y(0)} Z`;
  const ground = `${bedPath} L${X(xe)},${H - B + 6} L${X(0)},${H - B + 6} Z`;
  const litStart = bed.findIndex((p) => p[2] === "l");
  const litPath = bed.slice(litStart - 1).map(([x, d], i) => `${i ? "L" : "M"}${X(x).toFixed(1)},${Y(d).toFixed(1)}`).join("");
  const batInner = S.jarak_km.map((x, i) => [x, S.kedalaman_batnas[i]]).filter(([x, d]) => x > xs + 0.3 && d !== null);
  const batPath = batInner.map(([x, d], i) => `${i ? "L" : "M"}${X(x).toFixed(1)},${Y(d).toFixed(1)}`).join("");
  const ztc = mu.ztc[m], ra = mu.rho_anom[m], maxA = Math.max(...mu.rho_anom.map(Math.abs));
  const bandCol = ramp(DIV, 0.5 + 0.5 * ra / maxA);
  const renew = isRenew(m);
  const ticks = [0, 12, 50, 100, 200, 400].map((d) => `<g><line x1="${L - 5}" x2="${W - R}" y1="${Y(d)}" y2="${Y(d)}" stroke="#fff" stroke-opacity=".08"/><text x="${L - 8}" y="${Y(d) + 4}" text-anchor="end" fill="#A9BDCB" font-size="11">${d} m</text></g>`).join("");
  const xt = []; for (let x = 0; x <= xe; x += 5) xt.push(`<text x="${X(x)}" y="${H - 8}" text-anchor="middle" fill="#A9BDCB" font-size="11">${x} km</text>`);
  const arrow = renew
    ? `<path d="M${X(xs - 5)},${Y(Math.min(ztc, 70))} C${X(xs - 2.2)},${Y(30)} ${X(xs - 1)},${Y(T.h_ambang - 3)} ${X(xs)},${Y(T.h_ambang - 4)} S${X(xs + 1.2)},${Y(T.h_ambang + 6)} ${X(xs + 2)},${Y(T.h_maks_dalam - 4)}" fill="none" stroke="${C.s2}" stroke-width="4" marker-end="url(#ah)" stroke-linecap="round"/>`
    : `<g><circle cx="${X(xs + 2)}" cy="${Y(T.h_maks_dalam - 8)}" r="12" fill="none" stroke="#E3895E" stroke-width="2" stroke-dasharray="3 3"/><text x="${X(xs + 2) + 18}" y="${Y(T.h_maks_dalam - 8) + 4}" fill="#F2B596" font-size="12" font-weight="600">air dasar terperangkap</text></g>`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Penampang Teluk Ambon bulan ${esc(mu.bulan[m])}">
    <defs><linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5FB3C6"/><stop offset=".25" stop-color="#2D6F98"/><stop offset="1" stop-color="#173A5C"/></linearGradient>
      <linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6B5442"/><stop offset="1" stop-color="#3A2C22"/></linearGradient>
      <pattern id="hatch" width="6" height="6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><line x1="0" y1="0" x2="0" y2="6" stroke="#ffffff" stroke-opacity=".18" stroke-width="2"/></pattern>
      <marker id="ah" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${C.s2}"/></marker>
      <marker id="ah2" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${C.teal}"/></marker></defs>
    <path d="${water}" fill="url(#wg)"/>
    ${ticks}
    <rect x="${X(0)}" y="${Y(T.h_ambang) - 5}" width="${X(xs - 0.8) - X(0)}" height="10" fill="${bandCol}" opacity=".9" rx="3"/>
    <line x1="${X(0)}" x2="${X(xs - 1.2)}" y1="${Y(ztc)}" y2="${Y(ztc)}" stroke="${C.teal}" stroke-width="2" stroke-dasharray="7 5"/>
    <text x="${X(0.4)}" y="${Y(ztc) - 7}" fill="${C.teal}" font-size="12" font-weight="600">termoklin ~${fmt(ztc, 0)} m</text>
    <text x="${X(0.4)}" y="${Y(T.h_ambang) - 9}" fill="#fff" font-size="12" font-weight="600">air pada kedalaman ambang: ${ra > 0 ? "+" : ""}${fmt(ra, 2)} kg/m³ vs rerata</text>
    <path d="${ground}" fill="url(#gg)"/>
    <path d="${litPath} L${X(xe)},${H - B + 6} L${X(xs - 0.6)},${H - B + 6} Z" fill="url(#hatch)"/>
    <path d="${litPath}" fill="none" stroke="#F2B596" stroke-width="1.5" stroke-dasharray="5 4"/>
    ${batPath ? `<path d="${batPath}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.2" stroke-dasharray="2 3"/>` : ""}
    <line x1="${X(xs - 1.6)}" x2="${X(xs + 1.6)}" y1="${Y(2.2)}" y2="${Y(2.2)}" stroke="${C.teal}" stroke-width="3" marker-start="url(#ah2)" marker-end="url(#ah2)"/>
    ${arrow}
    <text x="${X(xs) - 6}" y="${Tp - 10}" text-anchor="end" fill="#F2B596" font-size="12" font-weight="700">Ambang Galala–Poka · ${fmt(T.h_ambang, 0)} m</text>
    <text x="${X(xs * 0.45)}" y="${Tp - 10}" text-anchor="middle" fill="#fff" font-size="12" font-weight="600">Teluk Ambon Luar</text>
    <text x="${X(xe) - 2}" y="${Tp - 10}" text-anchor="end" fill="#fff" font-size="12" font-weight="600">Teluk Ambon Dalam</text>
    ${batPath ? `<text x="${X(xe) - 4}" y="${Y(1) + 12}" text-anchor="end" fill="#fff" fill-opacity=".75" font-size="10">BATNAS ≤ ${fmt(T.h_maks_batnas, 0)} m</text>` : ""}
    <text x="${X(xe) - 4}" y="${Y(T.h_maks_dalam) + 16}" text-anchor="end" fill="#F2B596" font-size="10">literatur R1–R2: maks ${fmt(T.h_maks_dalam, 0)} m</text>
    ${xt.join("")}
  </svg>`;
  const nm = esc(mu.bulan[m]);
  $("#xsec-cap").innerHTML = renew
    ? `<b>${nm}: air luar pada kedalaman ${fmt(T.h_ambang, 0)} m lebih padat dari rerata (${ra > 0 ? "+" : ""}${fmt(ra, 2)} kg/m³, ${fmt(mu.T_ambang[m], 1)} °C).</b> Musim timur: angin ${fmt(mu.angin[m], 1)} m/s, muka laut ${fmt(mu.msl[m], 2)} m. Air ini dapat melimpas ambang dan mengganti air dasar teluk dalam.`
    : `<b>${nm}: air luar pada kedalaman ${fmt(T.h_ambang, 0)} m ${ra > 0 ? "sedikit lebih padat" : "lebih ringan"} dari rerata (${ra > 0 ? "+" : ""}${fmt(ra, 2)} kg/m³, ${fmt(mu.T_ambang[m], 1)} °C).</b> Pasut tetap menukar lapisan atas, tetapi air dasar teluk dalam ${isCrit(m) ? "terperangkap di bawah lapisan yang paling stabil (angin lemah, pemanasan kuat): bulan kritis." : "cenderung terperangkap."}`;
}

/* ================= ringkasan ================= */
function renderSummary() {
  if (!D.summary) return;
  $("#summary").innerHTML = md(D.summary);
  const n = $("#summary").innerText.trim().split(/\s+/).length;
  $("#wordcount").innerHTML = `${n} kata · ${n <= 300 ? "memenuhi batas ≤ 300 kata" : "<b style='color:#8E1F1F'>melebihi 300 kata</b>"}. Angka bercetak tebal diambil langsung dari <code>results.json</code>.`;
}

/* ================= peta ================= */
let map, lay = {}, legendDiv, playTimer;
const LAYERS = [["bathy", "Batimetri BATNAS (D8)", true], ["sst", "Suhu permukaan OSTIA (D4)", false], ["angin", "Angin 10 m ERA5 (D7)", true],
  ["arus", "Arus permukaan GLORYS (D6)", false], ["rho", "ρ di kedalaman ambang (D6)", true]];
function renderMap() {
  const S = D.sites, dm = S.domain;
  map = L.map("map", { zoomControl: true, scrollWheelZoom: false }).fitBounds([[dm.lat_min - 0.02, dm.lon_min - 0.02], [dm.lat_max + 0.02, dm.lon_max]]);
  const esri = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 18, attribution: "Esri World Imagery" }).addTo(map);
  const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" });
  L.control.layers({ "Citra satelit": esri, "OpenStreetMap": osm }, {}, { position: "bottomleft" }).addTo(map);
  L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);
  const grat = L.layerGroup().addTo(map);
  for (let lon = 128.0; lon <= 128.301; lon += 0.05) {
    L.polyline([[-3.95, lon], [-3.45, lon]], { color: "#fff", weight: 0.6, opacity: 0.35, interactive: false }).addTo(grat);
    L.marker([dm.lat_min - 0.025, lon + 0.002], { icon: L.divIcon({ className: "grat-label", html: `${lon.toFixed(2)}°BT`, iconSize: null }), interactive: false }).addTo(grat);
  }
  for (let lat = -3.8; lat <= -3.599; lat += 0.05) {
    L.polyline([[lat, 127.8], [lat, 128.5]], { color: "#fff", weight: 0.6, opacity: 0.35, interactive: false }).addTo(grat);
    L.marker([lat + 0.004, dm.lon_min + 0.003], { icon: L.divIcon({ className: "grat-label", html: `${Math.abs(lat).toFixed(2)}°LS`, iconSize: null }), interactive: false }).addTo(grat);
  }
  const Coord = L.Control.extend({ onAdd() { this._d = L.DomUtil.create("div", "coord"); this._d.textContent = "bujur, lintang"; return this._d; } });
  const coord = new Coord({ position: "topleft" }).addTo(map);
  map.on("mousemove", (e) => { coord._d.textContent = `${e.latlng.lng.toFixed(4)}°BT  ${Math.abs(e.latlng.lat).toFixed(4)}°LS`; });

  const Bt = D.bathy;
  lay.bathy = L.layerGroup([L.imageOverlay("data/bathy.png", Bt.bounds, { opacity: 0.85 })]);
  Bt.garis_dalam.forEach((g) => L.polyline(g, { color: "#F2B596", weight: 2 }).bindTooltip(`Teluk Ambon Dalam (BATNAS): ${fmt(Bt.info.A_dalam_km2)} km²`).addTo(lay.bathy));
  Bt.garis_luar.forEach((g) => L.polyline(g, { color: "#fff", weight: 1.2, dashArray: "4 4" }).bindTooltip(`Teluk Ambon Luar (poligon kerja): ${fmt(Bt.info.A_luar_km2)} km²`).addTo(lay.bathy));
  lay.sst = L.layerGroup(); lay.angin = L.layerGroup(); lay.arus = L.layerGroup(); lay.rho = L.layerGroup();
  const sites = L.layerGroup().addTo(map);
  Object.values(S.titik).forEach((p) => {
    L.circleMarker([p.lat, p.lon], { radius: 5, color: "#fff", weight: 2, fillColor: C.ink, fillOpacity: 1 })
      .bindPopup(`<b>${esc(p.nama)}</b><br>${p.lon.toFixed(3)}°BT, ${Math.abs(p.lat).toFixed(3)}°LS`).addTo(sites);
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: "site-label", html: esc(p.nama), iconSize: null, iconAnchor: [-8, 8] }), interactive: false }).addTo(sites);
  });
  L.polyline(S.mulut.map((p) => [p.lat, p.lon]), { color: "#fff", weight: 2 }).bindTooltip("Garis mulut Teluk Ambon Luar").addTo(sites);

  const fs = $("#layer-toggles");
  LAYERS.forEach(([k, label, on]) => {
    const l = document.createElement("label");
    l.innerHTML = `<input type="checkbox" data-l="${k}" ${on ? "checked" : ""}> ${esc(label)}`;
    fs.append(l);
    if (on) lay[k].addTo(map);
    l.querySelector("input").onchange = (e) => { e.target.checked ? lay[k].addTo(map) : map.removeLayer(lay[k]); updateLegend(); };
  });
  $("#month").oninput = (e) => setMonth(+e.target.value);
  $("#play").onclick = () => {
    if (playTimer) { clearInterval(playTimer); playTimer = null; $("#play").textContent = "▶ Putar"; return; }
    $("#play").textContent = "■ Berhenti"; playTimer = setInterval(() => setMonth((state.m + 1) % 12), 1100);
  };
  legendDiv = document.getElementById("map-legend");
  $("#map-note").innerHTML = `Garis oranye: tepi Teluk Ambon Dalam dari BATNAS (sel ~${fmt(Bt.info.sel_m, 0)} m); BATNAS ${Bt.info.ambang_terhubung ? "menghubungkan" : "<b>tidak menghubungkan</b>"} teluk dalam dengan teluk luar karena selat lebih sempit dari satu sel. Sel SPL tanpa nilai = daratan di grid OSTIA 0,05°. Arah panah: ke mana angin/arus bergerak.`;
  updateMap();
}
const sstRange = () => { const v = D.monthly.grid.sst.nilai.flat(2).filter((x) => x !== null); return [Math.min(...v), Math.max(...v)]; };
function arrows(group, V, m, color, minSpeed = 0) {
  V.lat.forEach((la, i) => V.lon.forEach((lo, j) => {
    const u = V.u[m][i][j], v = V.v[m][i][j]; if (u === null || v === null) return;
    const sp = Math.hypot(u, v); if (sp < minSpeed) return;
    const e = [la + v * V.skala, lo + u * V.skala], ang = Math.atan2(v, u), h = 0.25 * Math.hypot(v * V.skala, u * V.skala);
    const w1 = [e[0] - h * Math.sin(ang + 0.5), e[1] - h * Math.cos(ang + 0.5)], w2 = [e[0] - h * Math.sin(ang - 0.5), e[1] - h * Math.cos(ang - 0.5)];
    L.polyline([[la, lo], e], { color, weight: 2.5, opacity: 0.95 }).bindTooltip(`${esc(V.label)}: ${fmt(sp)} ${esc(V.satuan)}`).addTo(group);
    L.polyline([w1, e, w2], { color, weight: 2.5, opacity: 0.95, interactive: false }).addTo(group);
  }));
}
function updateMap() {
  if (!map) return;
  const m = state.m, M = D.monthly, mu = M.musim;
  $("#month-label").textContent = M.bulan[m];
  ["sst", "angin", "arus", "rho"].forEach((k) => lay[k].clearLayers());
  const g = M.grid.sst, [lo, hi] = sstRange();
  g.lat.forEach((la, i) => g.lon.forEach((ln, j) => {
    const v = g.nilai[m][i][j]; if (v === null) return;
    L.rectangle([[la - g.dlat / 2, ln - g.dlon / 2], [la + g.dlat / 2, ln + g.dlon / 2]], { stroke: false, fillColor: ramp(WARM, (v - lo) / (hi - lo)), fillOpacity: 0.5 })
      .bindTooltip(`SPL ${fmt(v)} °C (${M.bulan[m]})`).addTo(lay.sst);
  }));
  arrows(lay.angin, M.vektor.angin, m, "#FFFFFF");
  arrows(lay.arus, M.vektor.arus, m, "#7FD3C8", 0.01);
  const p = D.sites.titik.profil_luar, ra = mu.rho_anom[m], mx = Math.max(...mu.rho_anom.map(Math.abs));
  L.circleMarker([p.lat, p.lon], { radius: 15, color: "#fff", weight: 2.5, fillColor: ramp(DIV, 0.5 + 0.5 * ra / mx), fillOpacity: 1 })
    .bindTooltip(`Anomali σ₀ pada ${fmt(D.profiles.h_ambang)} m: ${fmt(ra, 3)} kg/m³`).addTo(lay.rho);
  $("#map-readout").innerHTML = `<b>${M.bulan[m]}</b> · angin ${fmt(mu.angin[m], 1)} m/s · SPL ${fmt(mu.spl[m], 1)} °C<br>Kedalaman ambang di luar teluk: ${fmt(mu.T_ambang[m], 1)} °C, σ₀ ${ra > 0 ? "+" : ""}${fmt(ra, 2)} kg/m³<br>Fluks panas bersih ${fmt(mu.Q[m], 0)} W/m²`;
  updateLegend();
}
function updateLegend() {
  if (!legendDiv) return;
  const on = (k) => map.hasLayer(lay[k]); const rows = [];
  if (on("bathy")) rows.push(`<div class="row"><b>Kedalaman BATNAS</b> [m, log]<div class="bar" style="background:linear-gradient(90deg,${D.bathy.skala.warna.join(",")})"></div><div class="ends"><span>1</span><span>30</span><span>1000</span></div></div>`);
  if (on("sst")) { const [lo, hi] = sstRange(); rows.push(`<div class="row"><b>SPL OSTIA</b> [°C]<div class="bar" style="background:linear-gradient(90deg,${WARM.join(",")})"></div><div class="ends"><span>${fmt(lo, 1)}</span><span>${fmt(hi, 1)}</span></div></div>`); }
  if (on("rho")) { const mx = Math.max(...MU().rho_anom.map(Math.abs)); rows.push(`<div class="row"><b>Anomali σ₀ di ${fmt(D.profiles.h_ambang)} m</b> [kg/m³]<div class="bar" style="background:linear-gradient(90deg,${DIV.join(",")})"></div><div class="ends"><span>−${fmt(mx, 2)}</span><span>0</span><span>+${fmt(mx, 2)}</span></div></div>`); }
  if (on("angin")) rows.push(`<div class="row">Panah putih: angin, 5 m/s ≈ ${fmt(5 * D.monthly.vektor.angin.skala * 111, 0)} km</div>`);
  if (on("arus")) rows.push(`<div class="row">Panah hijau-toska: arus, 0,2 m/s ≈ ${fmt(0.2 * D.monthly.vektor.arus.skala * 111, 1)} km</div>`);
  legendDiv.innerHTML = rows.join("") || "Pilih lapisan";
}

/* ================= musim ================= */
function renderSeason() {
  const mu = MU(), T = D.results.token;
  $("#musim-title").textContent = `Air dasar diperbarui ${T.bulan_pembaruan}; paling kritis ${T.bulan_kritis}`;
  const rows = [
    ["angin", "Angin 10 m", "m/s · ERA5", SEQ, 1], ["Q", "Fluks panas bersih", "W/m² · ERA5, + = laut dipanaskan", WARM, 0],
    ["stabilitas", "Indeks stabilitas Q/U³", "besar = berlapis kuat", WARM, 1], ["spl", "Suhu permukaan", "°C · OSTIA", WARM, 1],
    ["T_ambang", `Suhu di ${fmt(T.h_ambang, 0)} m luar teluk`, "°C · GLORYS", WARM, 1], ["rho_anom", `Anomali σ₀ di ${fmt(T.h_ambang, 0)} m`, "kg/m³ · GLORYS", DIV, 2],
    ["msl", "Muka laut bulanan", "m relatif MSL · D1 Sep25–Agu26", DIV, 2]];
  const head = `<thead><tr><th></th>${mu.bulan.map((b, i) => `<th data-c="${i}">${esc(b)}</th>`).join("")}</tr></thead>`;
  const body = rows.map(([k, lab, sub, sc, d]) => {
    const v = mu[k]; const ok = v.filter((x) => x !== null); let lo = Math.min(...ok), hi = Math.max(...ok);
    if (sc === DIV) { hi = Math.max(Math.abs(lo), Math.abs(hi)); lo = -hi; }
    return `<tr><th class="var">${esc(lab)}<small>${esc(sub)}</small></th>${v.map((x, i) => { const c = x === null ? "#eee" : ramp(sc, (x - lo) / (hi - lo || 1));
      return `<td data-c="${i}"><div style="background:${c};color:${lum(c) < 140 ? "#fff" : C.ink}" title="${esc(lab)} ${esc(mu.bulan[i])}: ${fmt(x, 3)}">${fmt(x, d)}</div></td>`; }).join("")}</tr>`;
  }).join("");
  const mark = `<tr class="mark"><th class="var">Kesimpulan<small>dari baris di atas</small></th>${mu.bulan.map((b, i) =>
    `<td data-c="${i}">${isRenew(i) ? '<span class="tag renew">pembaruan</span>' : isCrit(i) ? '<span class="tag crit">kritis</span>' : isStag(i) ? '<span class="tag stag">stagnan</span>' : ""}</td>`).join("")}</tr>`;
  $("#calendar").innerHTML = `<table><colgroup><col style="width:210px">${mu.bulan.map(() => "<col>").join("")}</colgroup>${head}<tbody>${body}${mark}</tbody></table>
    <div class="cal-legend"><span style="--c:#D8EFE6">pembaruan: σ₀ di kedalaman ambang > rerata + ½σ</span><span style="--c:#F6E0D5">kritis: 2 bulan indeks Q/U³ tertinggi</span><span style="--c:#E6E1D6">stagnan (air dasar terperangkap): σ₀ < rerata − ½σ</span><span style="--c:none">klik kolom bulan untuk memilih</span></div>`;
  document.querySelectorAll("#calendar [data-c]").forEach((c) => { c.style.cursor = "pointer"; c.onclick = () => setMonth(+c.dataset.c); });
  const h = mu.harian;
  Plotly.newPlot("chart-daily", [
    { x: h.t, y: h.T_permukaan, name: "Permukaan", line: { color: C.s2, width: 1.5 } },
    { x: h.t, y: h.T_ambang, name: `Kedalaman ambang (${fmt(h.z_ambang)} m)`, line: { color: C.s1, width: 2 } }],
  baseLayout({ yaxis: { title: "°C", gridcolor: C.grid }, margin: { l: 50, r: 14, t: 30, b: 40 }, legend: { orientation: "h", y: 1.12, x: 0 } }), plotCfg);
}
function highlightCalendar() {
  document.querySelectorAll("#calendar [data-c]").forEach((c) => (c.style.outline = +c.dataset.c === state.m ? "2px solid #0F2638" : "none"));
}
function drawProfile() {
  const P = D.profiles; if (!P || !document.getElementById("chart-profile")) return; const b = P.bulan[state.m];
  $("#prof-month").textContent = `${b.bulan} ${P.tahun}`;
  const sill = (xa) => ({ type: "line", xref: xa + " domain", x0: 0, x1: 1, y0: P.h_ambang, y1: P.h_ambang, line: { color: C.s2, dash: "dash", width: 1.5 } });
  const yax = { range: [200, 0], gridcolor: C.grid, zeroline: false };
  Plotly.react("chart-profile", [
    { x: b.T, y: P.z, mode: "lines+markers", marker: { size: 4 }, line: { color: C.s2, width: 2 }, hovertemplate: "%{y:.0f} m: %{x:.2f} °C<extra></extra>" },
    { x: b.rho.map((r) => r - 1000), y: P.z, xaxis: "x2", yaxis: "y2", mode: "lines+markers", marker: { size: 4 }, line: { color: C.s1, width: 2 }, hovertemplate: "%{y:.0f} m: σ₀ %{x:.2f}<extra></extra>" }],
  baseLayout({ hovermode: "closest", showlegend: false, margin: { l: 56, r: 12, t: 16, b: 48 },
    xaxis: { title: "Suhu (°C)", gridcolor: C.grid, domain: [0, 0.47] }, yaxis: Object.assign({ title: "Kedalaman (m)" }, yax),
    xaxis2: { title: "σ₀ (kg/m³)", gridcolor: C.grid, domain: [0.53, 1] }, yaxis2: Object.assign({ matches: "y", showticklabels: false }, yax),
    shapes: [sill("x"), sill("x2")],
    annotations: [{ xref: "x2 domain", x: 0.98, yref: "y2", y: P.h_ambang, text: `ambang ${fmt(P.h_ambang)} m`, showarrow: false, yanchor: "bottom", xanchor: "right", font: { size: 12, color: C.s2 } }] }), plotCfg);
}

/* ================= deret waktu pasut ================= */
function renderSeries() {
  const H = D.harmonics, T = D.tide, q = H.qc;
  const stats = [[`${fmt(H.tunggang_purnama)} m`, "tunggang purnama 2(M2+S2)"], [fmt(H.formzahl, 2), `Formzahl → ${H.tipe}`],
    [`${fmt(100 * H.varians_dijelaskan, 1)}%`, "varians dijelaskan harmonik"], [`${fmt(q.n_gap, 0)} jam`, `kosong dari ${fmt(q.n_jam, 0)} jam`],
    [`${q.n_spike}`, "spike dibuang"], [`${q.mulai.slice(0, 7)} – ${q.selesai.slice(0, 7)}`, "periode analisis"]];
  $("#qc-row").innerHTML = stats.map(([v, l]) => `<div class="stat"><div class="v">${esc(v)}</div><div class="l">${esc(l)}</div></div>`).join("") +
    `<p class="fine" style="grid-column:1/-1;margin:0">Rekaman penuh ${esc(q.rekaman_penuh)}; dipilih ${esc(q.alasan_periode)}. Datum = MSL periode (${fmt(q.datum_m, 3)} m di atas nol stasiun).</p>`;
  const t0 = new Date(T.t0.replace(" ", "T") + "Z"); const x = T.mentah.map((_, i) => new Date(t0.getTime() + i * 3600e3));
  Plotly.newPlot("chart-tide", [{ x, y: T.mentah, name: "Observasi (QC)", line: { color: C.s1, width: 1 } }, { x, y: T.prediksi, name: "Prediksi harmonik", line: { color: C.s2, width: 1 } }],
    baseLayout({ title: { text: "Muka laut relatif MSL periode (m)", font: { size: 14 }, x: 0, y: 0.98, yanchor: "top" }, margin: { l: 56, r: 18, t: 80, b: 30 },
      legend: { orientation: "h", y: 1.0, yanchor: "bottom", x: 0.45 }, yaxis: { title: "m", gridcolor: C.grid },
      xaxis: { rangeslider: { visible: true, thickness: 0.08 }, gridcolor: C.grid, range: [x[0], x[24 * 30]],
        rangeselector: { buttons: [{ count: 7, label: "7 hr", step: "day", stepmode: "backward" }, { count: 1, label: "1 bln", step: "month", stepmode: "backward" }, { step: "all", label: "semua" }] } } }), plotCfg);
  Plotly.newPlot("chart-resid", [{ x, y: T.residu, name: "Residu (obs − prediksi)", line: { color: C.s3, width: 0.8 }, opacity: 0.55 },
    { x, y: T.terfilter, name: "Residu terfilter Godin (> 2 hari)", line: { color: C.s4, width: 2 } }],
  baseLayout({ title: { text: "Residu non-pasut", font: { size: 14 }, x: 0, y: 0.98, yanchor: "top" }, margin: { l: 56, r: 18, t: 70, b: 40 },
    legend: { orientation: "h", y: 1.02, yanchor: "bottom", x: 0.3 }, yaxis: { title: "m", gridcolor: C.grid } }), plotCfg);
  const top = H.konstituen.filter((c) => c.periode_jam).slice(0, 10);
  Plotly.newPlot("chart-harm", [{ type: "bar", x: top.map((c) => c.nama), y: top.map((c) => c.amp), error_y: { type: "data", array: top.map((c) => c.amp_ci), color: C.muted, thickness: 1 },
    marker: { color: C.s1 }, hovertemplate: "%{x}: %{y:.3f} m<extra></extra>" }],
  baseLayout({ title: { text: "Amplitudo konstituen utama (± CI 95%)", font: { size: 14 }, x: 0 }, yaxis: { title: "Amplitudo (m)", gridcolor: C.grid }, hovermode: "closest", bargap: 0.35 }), plotCfg);
  $("#harm-table").innerHTML = `<tr><th>Konstituen</th><th class="num">Periode (jam)</th><th class="num">Amp (m)</th><th class="num">± CI</th><th class="num">Fase g (°)</th><th class="num">± CI</th></tr>` +
    H.konstituen.slice(0, 20).map((c) => `<tr><td>${esc(c.nama)}</td><td class="num">${fmt(c.periode_jam, 2)}</td><td class="num">${fmt(c.amp, 3)}</td><td class="num">${fmt(c.amp_ci, 3)}</td><td class="num">${fmt(c.fase, 1)}</td><td class="num">${fmt(c.fase_ci, 1)}</td></tr>`).join("");
  const S = D.spectrum;
  Plotly.newPlot("chart-spec", [{ x: S.f_cpd, y: S.psd, line: { color: C.s1, width: 1.5 }, hovertemplate: "%{x:.3f} cpd: %{y:.2e}<extra></extra>" }],
    baseLayout({ title: { text: `Spektrum daya Welch (${esc(S.satuan)})`, font: { size: 14 }, x: 0 }, hovermode: "closest", showlegend: false,
      xaxis: { type: "log", title: "Frekuensi (siklus/hari)", gridcolor: C.grid }, yaxis: { type: "log", title: "PSD", gridcolor: C.grid },
      shapes: [1, 2, 4].map((f) => ({ type: "line", x0: f, x1: f, yref: "paper", y0: 0, y1: 1, line: { color: C.s2, dash: "dot", width: 1 } })),
      annotations: [[1, "diurnal"], [2, "semi-diurnal"], [4, "kuarter-diurnal"]].map(([f, t]) => ({ x: Math.log10(f), yref: "paper", y: 1, text: t, showarrow: false, font: { color: C.s2, size: 12 } })) }), plotCfg);
  const Lg = D.lagcorr;
  Plotly.newPlot("chart-lag", [{ type: "bar", x: Lg.lag_hari, y: Lg.r, marker: { color: Lg.lag_hari.map((l) => l === Lg.lag_terbaik ? C.s2 : C.s1) }, hovertemplate: "lag %{x} hari: r = %{y:.2f}<extra></extra>" }],
    baseLayout({ title: { text: `Lag-korelasi: ${esc(Lg.x)} vs ${esc(Lg.y)}`, font: { size: 13 }, x: 0 }, hovermode: "closest", bargap: 0.25,
      xaxis: { title: "Lag (hari), positif: angin mendahului muka laut", gridcolor: C.grid }, yaxis: { title: "r", range: [-1, 1], gridcolor: C.grid } }), plotCfg);
  $("#lag-note").textContent = `r terbesar = ${fmt(Lg.r_terbaik)} pada lag ${Lg.lag_terbaik} hari (n = ${Lg.n} hari, ${Lg.periode}). Hanya periode tumpang-tindih D1 dan D7; uji signifikansi dengan derajat bebas efektif.`;
  document.querySelectorAll("#series-tabs .tab").forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
}
function showTab(name) {
  document.querySelectorAll("#series-tabs .tab").forEach((x) => x.classList.toggle("active", x.dataset.tab === name));
  document.querySelectorAll("#deret .tabpane").forEach((p) => p.classList.toggle("active", p.dataset.pane === name));
  document.querySelectorAll(`#deret [data-pane="${name}"] .chart`).forEach((c) => c.data && Plotly.Plots.resize(c));
}

/* ================= prediksi, klaim ================= */
function renderPred() {
  const P = D.predictions_h3;
  $("#pred-note").textContent = `Dikunci ${P.dikunci}. ${P.catatan || ""}`;
  $("#pred-table").innerHTML = `<tr><th>Besaran</th><th class="num">Prediksi H3</th><th class="num">Hasil data</th><th class="num">Selisih</th><th>Dasar prediksi</th><th>Penjelasan selisih</th></tr>` +
    P.prediksi.map((p) => { const v = D.results.token[p.token]; const d = typeof v === "number" ? v - p.prediksi : null;
      const pct = d !== null && p.prediksi ? ` (${d > 0 ? "+" : ""}${fmt(100 * d / p.prediksi, 0)}%)` : "";
      return `<tr><td>${esc(p.besaran)}</td><td class="num">${fmt(p.prediksi)} ${esc(p.satuan)}</td><td class="num"><b>${fmt(v)}</b> ${esc(p.satuan)}</td>
        <td class="num ${d > 0 ? "diff-pos" : "diff-neg"}">${d === null ? "–" : (d > 0 ? "+" : "") + fmt(d) + pct}</td><td>${esc(p.dasar)}</td><td>${esc(P.penjelasan_selisih?.[p.token] || "–")}</td></tr>`; }).join("");
}
function renderClaim() {
  const K = D.claim;
  $("#claim-title").textContent = `“${K.klaim}”`;
  $("#claim-verdict").textContent = K.putusan; $("#claim-reason").innerHTML = tok(K.alasan);
  $("#evidence").innerHTML = K.bukti.map((b, i) => `<div class="ev"><div class="n">Bukti ${i + 1}</div><h3>${esc(b.judul)}</h3><p>${tok(b.isi)}</p>
    <button class="btn small" type="button" data-i="${i}">${({ peta: "Lihat di peta →", deret: "Lihat deret pasut →", kalkulator: "Coba di kalkulator →" })[b.tautan.bagian] || "Lihat →"}</button></div>`).join("");
  document.querySelectorAll("#evidence button").forEach((btn) => (btn.onclick = () => {
    const t = K.bukti[+btn.dataset.i].tautan;
    if (t.bagian === "peta") { if (t.lapisan && lay[t.lapisan] && !map.hasLayer(lay[t.lapisan])) { lay[t.lapisan].addTo(map); const cb = document.querySelector(`[data-l="${t.lapisan}"]`); if (cb) cb.checked = true; } if (t.bulan) setMonth(t.bulan - 1); }
    if (t.bagian === "deret") showTab("ts");
    document.getElementById(t.bagian).scrollIntoView();
  }));
  $("#claim-limit").innerHTML = "Batas: " + tok(K.batas || "");
}

/* ================= kalkulator ================= */
const SL = [["h_ambang", "Kedalaman ambang", "m", 4, 40, 0.5], ["W_ambang", "Lebar ambang", "m", 100, 2000, 25], ["R", "Tunggang pasut", "m", 0.3, 3, 0.05],
  ["b_return", "Fraksi aliran balik b", "-", 0, 0.8, 0.05], ["h_dalam", "Kedalaman rata-rata teluk dalam", "m", 5, 60, 1], ["ztc", "Kedalaman termoklin di luar teluk", "m", 5, 150, 1]];
let cDef, cS;
function renderCalc() {
  cDef = Object.assign({}, D.results.default_kalkulator, { ztc: D.results.token.ztc_min }); cS = { ...cDef };
  const box = $("#calc-inputs"); box.innerHTML = "<h3>Masukan</h3>";
  SL.forEach(([k, label, unit, mn, mx, st]) => {
    const w = document.createElement("div"); w.className = "slider";
    w.innerHTML = `<div class="top"><label for="s-${k}">${esc(label)}</label><b id="v-${k}"></b></div><input type="range" id="s-${k}" min="${mn}" max="${mx}" step="${st}" value="${cS[k]}"><div class="def">bawaan dari data: ${fmt(cDef[k])} ${unit}</div>`;
    box.append(w); w.querySelector("input").oninput = (e) => { cS[k] = +e.target.value; calc(); };
  });
  $("#calc-reset").onclick = () => { cS = { ...cDef }; SL.forEach(([k]) => ($(`#s-${k}`).value = cS[k])); calc(); };
  $("#hide-results").onchange = (e) => { $("#calc-out").classList.toggle("blur", e.target.checked); $("#calc-reveal").hidden = !e.target.checked; };
  $("#reveal-btn").onclick = () => { $("#hide-results").checked = false; $("#calc-out").classList.remove("blur"); $("#calc-reveal").hidden = true; };
  calc();
}
function model(s) {   // rumus identik dengan scripts/oceanlib.py
  const T = s.T_jam * 3600, d = cDef;
  const Ac = d.f_bentuk * s.W_ambang * s.h_ambang, V = d.A_dalam * s.h_dalam, AcB = d.f_bentuk * d.W_cekungan * s.h_dalam;
  const P = d.A_dalam * s.R, U = Math.PI * P / (Ac * T), Ub = Math.PI * P / (AcB * T);
  return { T0: 4 * d.L_dalam / Math.sqrt(G * s.h_dalam) / 60, T0r: 4 * d.L_dalam / Math.sqrt(G * s.h_dalam) / T, P: P / 1e6,
    Tf: V * T / ((1 - s.b_return) * P) / 86400, U, shS: Math.log10(s.h_ambang / U ** 3), shB: Math.log10(s.h_dalam / Ub ** 3), gap: s.ztc - s.h_ambang };
}
function calc() {
  SL.forEach(([k, , unit]) => ($(`#v-${k}`).textContent = `${fmt(cS[k])} ${unit}`));
  const a = model(cS), b = model(cDef), crit = cDef.sh_kritis;
  const row = (label, key, unit, d = 2, extra = "") => { const dv = a[key] - b[key], rel = b[key] ? dv / Math.abs(b[key]) : 0;
    const arr = Math.abs(rel) < 0.005 ? "<span style='color:#6B7A88'>tetap</span>" : `<span class="${dv > 0 ? "diff-pos" : "diff-neg"}">${dv > 0 ? "▲" : "▼"} ${fmt(Math.abs(dv), d)}</span>`;
    return `<div class="out-row"><span>${label} ${extra}</span><span class="v">${fmt(a[key], d)} <small>${unit}</small></span><span class="d">${arr}</span></div>`; };
  const badge = (v) => v < crit ? `<span class="badge mix">tercampur</span>` : `<span class="badge strat">dapat berlapis</span>`;
  const notes = [];
  if (cS.h_ambang !== cDef.h_ambang || cS.W_ambang !== cDef.W_ambang)
    notes.push("Mengubah ambang <b>tidak mengubah flushing time</b> menurut metode prisma (P = A·R tidak bergantung pada ambang), selama ambang tidak mencekik pasut. Yang berubah: kecepatan dan pengadukan di ambang, serta kedalaman air luar yang bisa masuk.");
  notes.push(a.gap <= 0 ? "Termoklin luar <b>di atas</b> kedalaman ambang → air dingin dan padat dapat melimpas ambang dan memperbarui air dasar."
    : `Termoklin luar ${fmt(a.gap, 0)} m <b>di bawah</b> ambang → pembaruan air dasar perlu pengangkatan tambahan (musim timur, gelombang internal pasut).`);
  $("#calc-out").innerHTML = row("T₀ teluk dalam", "T0", "menit", 1) + row("T₀ / T_M2", "T0r", "", 3) + row("Prisma pasut", "P", "juta m³", 2) +
    row("Flushing time lapisan atas", "Tf", "hari", 1) + row("Arus pasut di ambang", "U", "m/s", 2) + row("log₁₀(h/U³) ambang", "shS", "", 2, badge(a.shS)) +
    row("log₁₀(h/U³) cekungan", "shB", "", 2, badge(a.shB)) + row("Termoklin − ambang", "gap", "m", 0) + `<div class="note-box">${notes.join("<br><br>")}</div>`;
}

/* ================= B3, skenario, metode ================= */
function renderCalcs() {
  $("#calcs").innerHTML = D.results.hitungan.map((c, i) => `<div class="calc"><p class="eyebrow">${i + 1} · ${esc(c.topik)}</p><h3>${esc(c.judul)}</h3>
    <div class="formula">${esc(c.rumus)}</div>
    <div class="res">${c.hasil.map((h) => `<div><b>${fmt(h.nilai, 3)} <small>${esc(h.satuan)}</small></b><span>${esc(h.nama)}${h.bulan ? " (" + esc(h.bulan) + ")" : ""}</span></div>`).join("")}</div>
    <p class="makna">${esc(c.makna)}</p>
    <details><summary>Masukan &amp; sumber</summary><table>${c.masukan.map((m) => `<tr><td>${esc(m.simbol)}</td><td class="num">${fmt(m.nilai, 4)} ${esc(m.satuan || "")}</td><td><span class="badge ${esc(m.status)}">${esc(m.status)}</span> ${esc(m.sumber)}</td></tr>`).join("")}</table></details></div>`).join("");
}
function renderScenario() {
  const S = D.scenario;
  $("#scen-title").textContent = `Skenario tambahan: ${S.status}`;
  $("#scenario").innerHTML = `<p><b>Skenario:</b> ${tok(S.skenario)}</p><p><b>Jawaban:</b> ${tok(S.jawaban)}</p>` +
    (S.hitungan?.length ? `<table><tr><th>Besaran</th><th class="num">Nilai</th><th>Rumus / sumber</th></tr>${S.hitungan.map((h) => `<tr><td>${esc(h.besaran)}</td><td class="num">${fmt(h.nilai)} ${esc(h.satuan)}</td><td>${esc(h.rumus || "")}</td></tr>`).join("")}</table>` : "");
}
function renderMethods() {
  $("#ds-table").innerHTML = `<tr><th>Kode</th><th>Produk</th><th>ID</th><th>Versi</th><th>Domain</th><th>Periode</th><th>Tgl unduh</th><th>Berkas</th><th>Dipakai untuk</th></tr>` +
    D.datasets.data.map((d) => `<tr><td><b>${esc(d.kode)}</b></td><td>${esc(d.produk)}</td><td>${esc(d.id)}</td><td>${esc(d.versi || "–")}</td><td>${esc(d.domain)}</td><td>${esc(d.periode || "–")}</td><td>${esc(d.unduh || "–")}</td><td><code>${esc(d.berkas || "")}</code></td><td>${esc(d.dipakai_untuk)}</td></tr>`).join("");
  $("#steps").innerHTML = D.methods.langkah.map((s) => `<li>${esc(s)}</li>`).join("");
  $("#limits").innerHTML = D.methods.keterbatasan.map((s) => `<li>${esc(s)}</li>`).join("");
  $("#refs").innerHTML = Object.entries(D.results.referensi || {}).map(([k, r]) => `<li><b>${esc(k)}</b> ${esc(r.kutipan)}. <a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url)}</a><br><span class="fine">Dipakai: ${esc(r.isi)}</span></li>`).join("");
  const meta = D.meta;
  $("#team").innerHTML = meta.anggota.map((a) => `<li><b>${esc(a.nama)}</b> · ${esc(a.tugas)}</li>`).join("");
  $("#repo").href = meta.repo_url; $("#repo").textContent = meta.repo_url;
  $("#build-info").textContent = `Data dibangun ${meta.dibuat}${meta.demo ? " (DEMO)" : ""}.`;
}
function navSpy() {
  const links = [...document.querySelectorAll(".topnav a")];
  const obs = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) links.forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + e.target.id)); }), { rootMargin: "-40% 0px -55% 0px" });
  document.querySelectorAll("main section").forEach((s) => obs.observe(s));
}

(async () => {
  await load();
  for (const f of [renderHero, renderSummary, renderMap, renderSeason, renderSeries, renderPred, renderClaim, renderCalc, renderCalcs, renderScenario, renderMethods, navSpy]) {
    try { f(); } catch (e) { console.error(f.name, e); }
  }
  setMonth(state.m);
})();
}
