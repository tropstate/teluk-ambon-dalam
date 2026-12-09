"""
pipeline.py — dari data mentah (data/raw) ke berkas yang dibaca dashboard (docs/data).

  python scripts/pipeline.py

Setiap angka di dashboard & PPT berasal dari keluaran skrip ini. Nama berkas mentah diatur di
config/config.yaml (bagian `berkas`). Rumus ada di scripts/oceanlib.py.
"""
import json, datetime as dt, shutil, sys, warnings
from pathlib import Path
import numpy as np
import pandas as pd
import yaml

warnings.filterwarnings("ignore")
sys.path.insert(0, str(Path(__file__).parent))
import oceanlib as ol

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
DER = ROOT / "data" / "derived"
OUT = ROOT / "docs" / "data"
CONTENT = ROOT / "content"
MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
CFG = yaml.safe_load((ROOT / "config" / "config.yaml").read_text())
P = CFG["titik"]
DS_ROWS = []          # baris tabel dataset (komponen 8), diisi otomatis dari metadata berkas


def raw(k):
    return RAW / CFG["berkas"][k]


def r(x, n=4):
    if isinstance(x, (list, tuple, np.ndarray)):
        return [r(v, n) for v in x]
    if x is None:
        return None
    x = float(x)
    return None if not np.isfinite(x) else round(x, n)


def dump(name, obj):
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / name).write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")))
    print(f"  -> docs/data/{name}")


def km(lon1, lat1, lon2, lat2):
    return np.hypot((lon2 - lon1) * 111.32 * np.cos(np.deg2rad((lat1 + lat2) / 2)), (lat2 - lat1) * 110.57)


def nc_meta(ds):
    a = ds.attrs
    return a.get("subset:productId", ""), a.get("subset:datasetId", ""), (a.get("subset:date", "") or a.get("history", ""))[:10]


# =====================================================================
# 1. MUKA LAUT (D1 UHSLC): QC, harmonik, residu, filter, spektrum, musiman
# =====================================================================
def stage_tide():
    print("[1] Muka laut D1")
    d = pd.read_csv(raw("D1"), parse_dates=["time_str"]).set_index("time_str").sort_index()
    full_rec = (str(d.index[0].date()), str(d.index[-1].date()))
    w = CFG["periode_pasut"]
    s = d["sea_level_m"].astype(float)[w["mulai"]:w["selesai"] + " 23:00"]
    s = s[~s.index.duplicated()]
    idx = pd.date_range(w["mulai"], w["selesai"] + " 23:00", freq="h")
    s = s.reindex(idx)
    n_gap = int(s.isna().sum())

    import utide
    tnum = s.index.to_pydatetime()
    fit = lambda y: utide.solve(tnum, y, lat=P["stasiun_pasut"]["lat"], method="ols", conf_int="linear",
                                trend=False, nodal=True, verbose=False)
    x0 = s.values - np.nanmean(s.values)
    pred0 = utide.reconstruct(tnum, fit(x0), verbose=False).h
    spikes = ol.despike(x0 - pred0)
    n_spike = int(spikes.sum())
    s[spikes] = np.nan
    datum = float(s.mean())
    x = s.values - datum
    coef = fit(x)
    pred = utide.reconstruct(tnum, coef, verbose=False).h
    resid = x - pred
    low = ol.godin(resid)

    cons = [dict(nama=n, amp=r(coef.A[i]), amp_ci=r(coef.A_ci[i]), fase=r(coef.g[i], 1), fase_ci=r(coef.g_ci[i], 1),
                 periode_jam=r(ol.PERIODS_H.get(n, np.nan), 3)) for i, n in enumerate(coef.name)]
    cons.sort(key=lambda c: -(c["amp"] or 0))
    A = {c["nama"]: c["amp"] or 0 for c in cons}
    F = (A["K1"] + A["O1"]) / (A["M2"] + A["S2"])
    tipe = ("semi-diurnal" if F < 0.25 else "campuran dominan semi-diurnal" if F < 1.5
            else "campuran dominan diurnal" if F < 3 else "diurnal")
    lowS = pd.Series(low, index=s.index)
    msl_bulan = pd.Series(x, index=s.index).groupby(s.index.month).mean()     # muka laut rata-rata bulanan
    dump("tide.json", dict(t0=str(s.index[0]), dt_jam=1, satuan="m (relatif MSL periode)",
                           mentah=r(x, 3), prediksi=r(pred, 3), residu=r(resid, 3), terfilter=r(low, 3)))
    harm = dict(konstituen=cons, formzahl=r(F, 3), tipe=tipe,
                tunggang_purnama=r(2 * (A["M2"] + A["S2"]), 3), tunggang_perbani=r(2 * abs(A["M2"] - A["S2"]), 3),
                tunggang_rata=r(2 * A["M2"], 3), varians_dijelaskan=r(1 - np.nanvar(resid) / np.nanvar(x), 4),
                msl_bulanan=[r(msl_bulan.get(m + 1), 3) for m in range(12)],
                qc=dict(n_jam=len(s), n_gap=n_gap, n_spike=n_spike, datum_m=r(datum, 3),
                        mulai=str(s.index[0].date()), selesai=str(s.index[-1].date()),
                        rekaman_penuh=f"{full_rec[0]} s.d. {full_rec[1]}",
                        alasan_periode="12 bulan terlengkap (2024–Agu 2025 banyak kosong; Agu–Nov 2024 rerata janggal)"))
    dump("harmonics.json", harm)
    f, p = ol.spectrum(x)
    dump("spectrum.json", dict(f_cpd=r(f[f > 0], 4), psd=r(p[f > 0], 8), satuan="m²/cpd"))
    DS_ROWS.append(dict(kode="D1", produk="Muka laut per jam stasiun Ambon", id="UHSLC (isi nomor stasiun UHSLC Ambon)",
                        versi="kualitas 3–4 (kolom quality)", domain=f"titik stasiun ±{P['stasiun_pasut']['lon']}°BT",
                        periode=f"rekaman {full_rec[0]}–{full_rec[1]}; dianalisis {w['mulai']}–{w['selesai']}",
                        unduh="isi tanggal unduh", berkas=CFG["berkas"]["D1"], dipakai_untuk="harmonik, tunggang, residu, spektrum, musiman"))
    return harm, lowS


# =====================================================================
# 2. BATIMETRI (D8 BATNAS)
# =====================================================================
def stage_bathy():
    print("[2] Batimetri D8")
    import rasterio
    from rasterio.windows import from_bounds
    from scipy import ndimage
    src_path = raw("D8") if raw("D8").exists() else DER / "D8_batnas_teluk_ambon.tif"
    with rasterio.open(src_path) as src:
        win = from_bounds(127.98, -3.86, 128.32, -3.58, src.transform)
        z = src.read(1, window=win).astype(float)
        tr = src.window_transform(win)
        prof = src.profile
        nod = src.nodata
    z[z == nod] = np.nan
    if src_path == raw("D8"):                                     # simpan potongan kecil untuk repositori
        DER.mkdir(parents=True, exist_ok=True)
        prof.update(width=z.shape[1], height=z.shape[0], transform=tr, compress="deflate")
        with rasterio.open(DER / "D8_batnas_teluk_ambon.tif", "w", **prof) as dst:
            dst.write(z.astype("float32"), 1)
    ny, nx = z.shape
    lon = tr.c + tr.a * (np.arange(nx) + 0.5); lat = tr.f + tr.e * (np.arange(ny) + 0.5)
    LON, LAT = np.meshgrid(lon, lat)
    water = z < 0
    depth = np.where(water, -z, np.nan)
    dx = abs(tr.a) * 111320 * np.cos(np.deg2rad(-3.7)); dy = abs(tr.e) * 110574; cell = dx * dy

    def inbox(b):
        return (LON >= b["lon_min"]) & (LON <= b["lon_max"]) & (LAT >= b["lat_min"]) & (LAT <= b["lat_max"])

    def largest(mask):
        lab, n = ndimage.label(mask)
        if n == 0:
            return mask
        sizes = ndimage.sum(mask, lab, range(1, n + 1))
        return lab == (1 + int(np.argmax(sizes)))

    def axis_len(mask):
        pts = np.c_[(LON[mask] - LON[mask].mean()) * 111320 * np.cos(np.deg2rad(-3.7)), (LAT[mask] - LAT[mask].mean()) * 110574]
        u = np.linalg.svd(pts - pts.mean(0), full_matrices=False)[2][0]
        proj = pts @ u
        return float(proj.max() - proj.min())

    inner = largest(water & inbox(CFG["kotak_teluk_dalam"]))
    m = CFG["mulut_teluk_luar"]
    side = (LON - m[0]["lon"]) * (m[1]["lat"] - m[0]["lat"]) - (LAT - m[0]["lat"]) * (m[1]["lon"] - m[0]["lon"])
    ref = (P["teluk_luar"]["lon"] - m[0]["lon"]) * (m[1]["lat"] - m[0]["lat"]) - (P["teluk_luar"]["lat"] - m[0]["lat"]) * (m[1]["lon"] - m[0]["lon"])
    outer = largest(water & inbox(CFG["kotak_teluk_luar"]) & (np.sign(side) == np.sign(ref)))

    A_in = inner.sum() * cell; L_in = axis_len(inner)
    A_out = outer.sum() * cell; V_out = np.nansum(depth[outer]) * cell; L_out = axis_len(outer)
    st = dict(A_dalam=A_in, L_dalam=L_in, W_cekungan=A_in / L_in, L_luar=L_out, h_luar=V_out / A_out)
    info = dict(sel_m=r(np.sqrt(cell), 0), n_sel_dalam=int(inner.sum()), A_dalam_km2=r(A_in / 1e6, 2),
                h_maks_dalam_batnas=r(np.nanmax(depth[inner]), 1), h_rata_dalam_batnas=r(np.nanmean(depth[inner]), 1),
                A_luar_km2=r(A_out / 1e6, 1), h_maks_luar=r(np.nanmax(depth[outer]), 0), h_rata_luar=r(V_out / A_out, 0),
                L_dalam_km=r(L_in / 1e3, 2), L_luar_km=r(L_out / 1e3, 1),
                ambang_terhubung=bool(ndimage.label(water & (inbox(CFG["kotak_teluk_dalam"]) | inbox(CFG["kotak_teluk_luar"])))[0][
                    np.argmin(abs(lat - P["teluk_dalam"]["lat"])), np.argmin(abs(lon - P["teluk_dalam"]["lon"]))] ==
                    ndimage.label(water & (inbox(CFG["kotak_teluk_dalam"]) | inbox(CFG["kotak_teluk_luar"])))[0][
                    np.argmin(abs(lat - P["teluk_luar"]["lat"])), np.argmin(abs(lon - P["teluk_luar"]["lon"]))]))

    # penampang memanjang: mulut -> ambang -> kepala teluk dalam
    mouth = ((m[0]["lon"] + m[1]["lon"]) / 2, (m[0]["lat"] + m[1]["lat"]) / 2)
    head = (float(LON[inner].max()), float(LAT[inner][np.argmax(LON[inner])]))
    path = [mouth, (P["teluk_luar"]["lon"], P["teluk_luar"]["lat"]), (P["ambang"]["lon"], P["ambang"]["lat"]),
            (P["teluk_dalam"]["lon"], P["teluk_dalam"]["lat"]), head]
    dist, dep, tot = [], [], 0.0
    for (a0, b0), (a1, b1) in zip(path[:-1], path[1:]):
        seg = km(a0, b0, a1, b1); n = max(int(seg / 0.1), 2)
        for t in np.linspace(0, 1, n, endpoint=False):
            lo, la = a0 + t * (a1 - a0), b0 + t * (b1 - b0)
            i, j = int(np.argmin(abs(lat - la))), int(np.argmin(abs(lon - lo)))
            dist.append(tot + t * seg); dep.append(depth[i, j])
        tot += seg
    d_sill = sum(km(*path[i], *path[i + 1]) for i in range(2))
    dump("section.json", dict(jarak_km=r(dist, 2), kedalaman_batnas=r(dep, 1), jarak_ambang_km=r(d_sill, 2),
                              total_km=r(tot, 2), sumber="D8 BATNAS v1.0, sel ~185 m"))

    # overlay batimetri PNG + garis tepi teluk
    import matplotlib; matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib import colors, cm
    norm = colors.LogNorm(vmin=1, vmax=1000)
    cmap = colors.LinearSegmentedColormap.from_list("bathy", ["#DDF0F2", "#8CC9CF", "#3F8FB0", "#1F4F86", "#12293D"])
    rgba = cmap(norm(np.clip(depth, 1, 1000)))
    rgba[~water] = (0, 0, 0, 0)
    plt.imsave(OUT / "bathy.png", rgba)
    cs = plt.contour(LON, LAT, inner.astype(float), [0.5]); ci = [p.tolist() for p in cs.allsegs[0] if len(p) > 10]
    cs = plt.contour(LON, LAT, outer.astype(float), [0.5]); co = [p.tolist() for p in cs.allsegs[0] if len(p) > 10]
    plt.close("all")
    dump("bathy.json", dict(bounds=[[r(lat[-1] + tr.e / 2, 5), r(lon[0] - tr.a / 2, 5)], [r(lat[0] - tr.e / 2, 5), r(lon[-1] + tr.a / 2, 5)]],
                            skala=dict(min=1, max=1000, warna=["#DDF0F2", "#8CC9CF", "#3F8FB0", "#1F4F86", "#12293D"]),
                            garis_dalam=[[[round(b, 5), round(a, 5)] for a, b in seg] for seg in ci],
                            garis_luar=[[[round(b, 5), round(a, 5)] for a, b in seg] for seg in co], info=info))
    DS_ROWS.append(dict(kode="D8", produk="Batimetri nasional", id="BATNAS 125E-130E 05S-000 MSL", versi="v1.0",
                        domain="125–130°BT, 0–5°LS (dipotong 127,98–128,32°BT)", periode="-", unduh="isi tanggal unduh",
                        berkas=CFG["berkas"]["D8"], dipakai_untuk="luas & panjang teluk, kedalaman teluk luar, penampang"))
    return st, info


# =====================================================================
# 3. GLORYS (D6): profil bulanan, arus permukaan, suhu harian di kedalaman ambang
# =====================================================================
def stage_glorys(h_sill):
    print("[3] Reanalisis laut D6")
    import xarray as xr
    g = xr.open_dataset(raw("D6_bulanan"))
    pt = P["profil_luar"]
    c = g.sel(latitude=pt["lat"], longitude=pt["lon"], method="nearest")
    ok = c.thetao.isel(time=0).notnull().values
    z = c.depth.values[ok]
    T = c.thetao.values[:, ok]; S = c.so.values[:, ok]
    out, rho_s, T_s, ztc, n2max = [], [], [], [], []
    for mth in range(12):
        rho = ol.density(T[mth], S[mth], z, pt["lat"], pt["lon"])
        n2 = ol.buoyancy_freq2(rho, z)
        sel = z <= 200
        ztc.append(ol.thermocline_depth(T[mth][sel], z[sel]))
        rho_s.append(ol.interp_at(z, rho, h_sill)); T_s.append(ol.interp_at(z, T[mth], h_sill))
        n2max.append(float(np.nanmax(n2)))
        out.append(dict(bulan=MONTHS[mth], T=r(T[mth], 3), S=r(S[mth], 3), rho=r(rho, 3), N2=r(n2, 7)))
    rho_s = np.array(rho_s); anom = rho_s - rho_s.mean(); thr = 0.5 * rho_s.std()
    renew = [MONTHS[i] for i in range(12) if anom[i] > thr]
    stag = [MONTHS[i] for i in range(12) if anom[i] < -thr]
    dump("profiles.json", dict(z=r(z, 2), bulan=out, h_ambang=h_sill, lokasi=f"{float(c.longitude):.3f}°BT, {abs(float(c.latitude)):.3f}°LS",
                               tahun=str(pd.to_datetime(g.time.values[0]).year)))
    # arus permukaan bulanan (grid) untuk peta
    sfc = g.isel(depth=0)
    cur = dict(lat=r(sfc.latitude.values, 4), lon=r(sfc.longitude.values, 4),
               u=[r(sfc.uo.values[mm], 3) for mm in range(12)], v=[r(sfc.vo.values[mm], 3) for mm in range(12)])
    pid, did, ddate = nc_meta(g)
    DS_ROWS.append(dict(kode="D6", produk="GLORYS12 reanalisis bulanan (T, S, u, v)", id=f"{pid} / {did}", versi=did.split("_")[-1],
                        domain=f"{float(g.longitude.min()):.2f}–{float(g.longitude.max()):.2f}°BT, {abs(float(g.latitude.max())):.2f}–{abs(float(g.latitude.min())):.2f}°LS, 0–{float(g.depth.max()):.0f} m",
                        periode="2025-01 s.d. 2025-12", unduh=ddate, berkas=CFG["berkas"]["D6_bulanan"],
                        dipakai_untuk="profil T-S, termoklin, N², ρ di kedalaman ambang, arus permukaan"))
    # harian: suhu permukaan & di kedalaman ambang
    h = xr.open_dataset(raw("D6_harian")).sel(latitude=pt["lat"], longitude=pt["lon"], method="nearest")
    hz = h.depth.values
    Th = h.thetao.values
    T0 = Th[:, 0]; Tsill = np.array([np.interp(h_sill, hz, Th[i]) for i in range(len(Th))])
    spd = np.hypot(h.uo.values[:, 0], h.vo.values[:, 0])
    daily = dict(t=[str(pd.to_datetime(t).date()) for t in h.time.values], T_permukaan=r(T0, 2), T_ambang=r(Tsill, 2),
                 arus_permukaan=r(spd, 3), z_ambang=h_sill)
    pid, did, ddate = nc_meta(xr.open_dataset(raw("D6_harian")))
    DS_ROWS.append(dict(kode="D6", produk="GLORYS12 reanalisis harian (T, u, v)", id=f"{pid} / {did}", versi=did.split("_")[-1],
                        domain="128,00–128,25°BT, 3,67–3,75°LS, 0–47 m (sel berair: 128,083°BT 3,75°LS)",
                        periode="2025-01-01 s.d. 2025-12-31", unduh=ddate, berkas=CFG["berkas"]["D6_harian"],
                        dipakai_untuk="suhu harian di kedalaman ambang (peristiwa air dingin)"))
    return dict(rho_sill=rho_s, rho_anom=anom, T_sill=np.array(T_s), ztc=np.array(ztc), N2max=np.array(n2max),
                renew=renew, stag=stag, thr=thr), cur, daily


# =====================================================================
# 4. ERA5 (D7): angin & fluks panas
# =====================================================================
def stage_era5():
    print("[4] ERA5 D7")
    import xarray as xr
    e = xr.open_dataset(raw("D7_instant")).rename(valid_time="time")
    a = xr.open_dataset(raw("D7_accum")).rename(valid_time="time")
    mon = e.groupby("time.month").mean("time")
    wind = dict(lat=r(e.latitude.values, 3), lon=r(e.longitude.values, 3),
                u=[r(mon.u10.values[i], 2) for i in range(12)], v=[r(mon.v10.values[i], 2) for i in range(12)])
    pt = e.sel(latitude=-3.75, longitude=128.0, method="nearest")
    u = pt.u10.to_series(); v = pt.v10.to_series()
    ap = a.sel(latitude=-3.75, longitude=128.0, method="nearest")
    Q = ((ap.ssr + ap.str + ap.slhf + ap.sshf) / 3600.0).to_series()      # J/m² per jam -> W/m², positif ke laut
    Qm = Q.groupby(Q.index.month).mean()
    sw = (ap.ssr / 3600).to_series().groupby(Q.index.month).mean()
    lh = (ap.slhf / 3600).to_series().groupby(Q.index.month).mean()
    DS_ROWS.append(dict(kode="D7", produk="ERA5 single levels: u10, v10, msl (instan) & ssr, str, slhf, sshf (akumulasi)",
                        id="reanalysis-era5-single-levels", versi="ERA5 (expver 0001)",
                        domain="127,5–129,0°BT, 3,25–4,25°LS (0,25°)", periode="2025-01-01 s.d. 2025-12-31, tiap 6 jam",
                        unduh=e.attrs.get("history", "")[:10], berkas=f"{CFG['berkas']['D7_instant']}, {CFG['berkas']['D7_accum']}",
                        dipakai_untuk="angin musiman, tegangan angin, lag-korelasi, fluks panas bersih"))
    return wind, u, v, dict(Q=[r(Qm.get(m + 1), 1) for m in range(12)], SW=[r(sw.get(m + 1), 1) for m in range(12)],
                            LH=[r(lh.get(m + 1), 1) for m in range(12)])


# =====================================================================
# 5. OSTIA (D4)
# =====================================================================
def stage_sst():
    print("[5] SPL D4")
    import xarray as xr
    o = xr.open_dataset(raw("D4"))
    sst = o.analysed_sst - 273.15
    mon = sst.groupby("time.month").mean("time")
    grid = dict(lat=r(o.latitude.values, 4), lon=r(o.longitude.values, 4), dlat=0.05, dlon=0.05,
                nilai=[r(mon.values[i], 2) for i in range(12)])
    dom = [r(float(np.nanmean(mon.values[i])), 2) for i in range(12)]
    pid, did, ddate = nc_meta(o)
    DS_ROWS.append(dict(kode="D4", produk="OSTIA SPL L4 harian 0,05°", id=f"{pid} / {did}", versi=did.split("-")[-1],
                        domain="128,0–128,3°BT, 3,6–3,8°LS", periode=f"{str(o.time.values[0])[:10]} s.d. {str(o.time.values[-1])[:10]}",
                        unduh=ddate, berkas=CFG["berkas"]["D4"], dipakai_untuk="SPL bulanan di peta"))
    return grid, dom


# =====================================================================
# 6. WOD (D9) — cek lokasi
# =====================================================================
def stage_wod():
    print("[6] WOD D9")
    try:
        from wodpy import wod
        f = open(raw("D9")); res = []
        while True:
            p = wod.WodProfile(f)
            res.append(dict(lat=p.latitude(), lon=p.longitude(), tgl=f"{p.year()}-{p.month():02d}-{p.day():02d}", n=len(p.z())))
            if p.is_last_profile_in_file(f):
                break
        dm = CFG["domain"]
        inside = [x for x in res if dm["lon_min"] - 1 <= x["lon"] <= dm["lon_max"] + 1 and dm["lat_min"] - 1 <= x["lat"] <= dm["lat_max"] + 1]
        note = (f"{len(res)} profil; lokasi {', '.join(f'{x['lon']:.2f}°BT {abs(x['lat']):.2f}°LS ({x['tgl']})' for x in res)}. "
                + ("DIPAKAI." if inside else "TIDAK DIPAKAI: di luar domain Teluk Ambon (±1°) — unduh ulang untuk Laut Banda."))
    except Exception as ex:
        note = f"gagal dibaca: {ex}"
    DS_ROWS.append(dict(kode="D9", produk="Profil T/S in situ", id="World Ocean Database (OSD)", versi="-", domain="lihat catatan",
                        periode="-", unduh="isi tanggal unduh", berkas=CFG["berkas"]["D9"], dipakai_untuk=note))
    print("   ", note)


# =====================================================================
# 7. HITUNGAN B3
# =====================================================================
KRITIS = []


def stage_calc(harm, prof, bathy_st, binfo):
    print("[7] Hitungan B3")
    M = {k: dict(v) for k, v in CFG["masukan"].items()}
    for k, v in bathy_st.items():
        M[k].update(nilai=float(v), status="DATA", sumber="D8 BATNAS via scripts/pipeline.py:stage_bathy")
    val = {k: float(v["nilai"]) for k, v in M.items()}
    val["V_dalam"] = val["A_dalam"] * val["h_dalam"]
    val["Ac_ambang"] = val["f_bentuk"] * val["W_ambang"] * val["h_ambang"]
    val["Ac_cekungan"] = val["f_bentuk"] * val["W_cekungan"] * val["h_dalam"]
    M["V_dalam"] = dict(nilai=val["V_dalam"], satuan="m3", status="DATA+LIT", sumber="A_dalam (D8) × h_dalam (R2)")
    M["Ac_ambang"] = dict(nilai=val["Ac_ambang"], satuan="m2", status="LIT", sumber="(2/3)·W_ambang·h_ambang (R1)")
    M["Ac_cekungan"] = dict(nilai=val["Ac_cekungan"], satuan="m2", status="DATA+LIT", sumber="(2/3)·W_cekungan (D8, A/L)·h_dalam (R2)")
    R_sp, R_mean = harm["tunggang_purnama"], harm["tunggang_rata"]
    T_M2 = ol.PERIODS_H["M2"] * ol.HOUR

    def inp(sym, key=None, value=None, unit=None, src=None, status=None):
        if key:
            return dict(simbol=sym, nilai=r(val[key], 4), satuan=M[key]["satuan"], sumber=M[key]["sumber"], status=M[key]["status"])
        return dict(simbol=sym, nilai=r(value, 4), satuan=unit, sumber=src, status=status)

    hs = "D1 harmonik (utide), harmonics.json"
    T0_in = ol.merian_T0(val["L_dalam"], val["h_dalam"]); T0_out = ol.merian_T0(val["L_luar"], val["h_luar"])
    amp_in = ol.amplification(val["L_dalam"], val["h_dalam"], T_M2); amp_out = ol.amplification(val["L_luar"], val["h_luar"], T_M2)
    P_sp = ol.tidal_prism(val["A_dalam"], R_sp); P_mean = ol.tidal_prism(val["A_dalam"], R_mean)
    Tf_sp = ol.flushing_time(val["V_dalam"], P_sp, T_M2, val["b_return"]); Tf_mean = ol.flushing_time(val["V_dalam"], P_mean, T_M2, val["b_return"])
    U_sill = ol.section_velocity(P_sp, val["Ac_ambang"], T_M2); U_basin = ol.section_velocity(P_sp, val["Ac_cekungan"], T_M2)
    sh_sill = ol.simpson_hunter(val["h_ambang"], U_sill); sh_basin = ol.simpson_hunter(val["h_dalam"], U_basin)
    gap = prof["ztc"].min() - val["h_ambang"]
    calcs = [
        dict(id="T0", judul="Periode alami T₀ teluk dalam dan luar", topik="T1",
             rumus="T₀ = 4L / √(g h)   ;   amplifikasi = 1/|cos(kL)|, k = 2π/(T√(gh))",
             masukan=[inp("L_dalam", "L_dalam"), inp("h_dalam", "h_dalam"), inp("L_luar", "L_luar"), inp("h_luar", "h_luar"),
                      inp("T_M2", value=ol.PERIODS_H["M2"], unit="jam", src="konstanta astronomis", status="LIT")],
             hasil=[dict(nama="T₀ teluk dalam", nilai=r(T0_in / 60, 2), satuan="menit"),
                    dict(nama="T₀ teluk luar", nilai=r(T0_out / 60, 2), satuan="menit"),
                    dict(nama="T₀/T_M2 teluk dalam", nilai=r(T0_in / T_M2, 4), satuan="-"),
                    dict(nama="Amplifikasi M2 teluk dalam", nilai=r(amp_in, 4), satuan="-"),
                    dict(nama="Amplifikasi M2 teluk luar", nilai=r(amp_out, 4), satuan="-")],
             makna="T₀ jauh lebih pendek dari periode M2/K1 → tidak ada resonansi; muka air teluk dalam naik-turun hampir serempak dengan teluk luar."),
        dict(id="prisma", judul="Prisma pasut lewat ambang dan flushing time", topik="T1",
             rumus="P = A·R ;  T_f = V·T / ((1−b)·P)",
             masukan=[inp("A_dalam", "A_dalam"), inp("V_dalam", "V_dalam"), inp("b", "b_return"),
                      inp("R_purnama", value=R_sp, unit="m", src=hs, status="DATA"), inp("R_rata", value=R_mean, unit="m", src=hs, status="DATA")],
             hasil=[dict(nama="Prisma purnama", nilai=r(P_sp / 1e6, 3), satuan="juta m³"),
                    dict(nama="P/V (purnama)", nilai=r(P_sp / val["V_dalam"], 4), satuan="-"),
                    dict(nama="Flushing time (purnama)", nilai=r(Tf_sp / 86400, 2), satuan="hari"),
                    dict(nama="Flushing time (tunggang rata-rata)", nilai=r(Tf_mean / 86400, 2), satuan="hari")],
             makna="Waktu pembilasan lapisan yang tercampur oleh pasut — bukan waktu pembaruan air di bawah kedalaman ambang."),
        dict(id="SH", judul="h/U³ di ambang vs di cekungan", topik="T3",
             rumus="U = πP/(A_c·T) ;  SH = log₁₀(h/U³)",
             masukan=[inp("h_ambang", "h_ambang"), inp("Ac_ambang", "Ac_ambang"), inp("Ac_cekungan", "Ac_cekungan"),
                      inp("h_dalam", "h_dalam"), inp("SH_kritis", "sh_kritis")],
             hasil=[dict(nama="U di ambang", nilai=r(U_sill, 3), satuan="m/s"), dict(nama="U di cekungan", nilai=r(U_basin, 4), satuan="m/s"),
                    dict(nama="log₁₀(h/U³) ambang", nilai=r(sh_sill, 3), satuan="log₁₀(m⁻² s³)"),
                    dict(nama="log₁₀(h/U³) cekungan", nilai=r(sh_basin, 3), satuan="log₁₀(m⁻² s³)")],
             makna=(f"Cekungan jauh di atas batas {val['sh_kritis']} → dapat berlapis; air di bawah kedalaman ambang tidak ikut dibilas pasut. "
                    + ("Ambang di bawah batas → teraduk pasut." if sh_sill < val["sh_kritis"] else
                       f"Ambang ({sh_sill:.2f}) juga sedikit di atas batas → selat transisi: teraduk saat purnama, dapat berlapis saat perbani (sesuai front di ambang, lihat literatur R3)."))),
        dict(id="termoklin", judul="Termoklin musiman di luar teluk vs kedalaman ambang", topik="T4",
             rumus="z_tc = kedalaman |dT/dz| maks (0–200 m) ;  Δρ_ambang(bulan) = σ₀(z = h_ambang) − rerata tahunan",
             masukan=[inp("h_ambang", "h_ambang"),
                      inp("profil", value=None, unit="T,S bulanan 2025", src=f"D6 GLORYS12 sel {P['profil_luar']['lon']}°BT {abs(P['profil_luar']['lat'])}°LS", status="DATA")],
             hasil=[dict(nama="z_tc terdangkal", nilai=r(prof["ztc"].min(), 1), satuan="m", bulan=MONTHS[int(prof["ztc"].argmin())]),
                    dict(nama="z_tc terdalam", nilai=r(prof["ztc"].max(), 1), satuan="m", bulan=MONTHS[int(prof["ztc"].argmax())]),
                    dict(nama="Jarak termoklin–ambang minimum", nilai=r(gap, 1), satuan="m"),
                    dict(nama="Rentang musiman ρ di kedalaman ambang", nilai=r(np.ptp(prof["rho_sill"]), 3), satuan="kg/m³"),
                    dict(nama="Rentang musiman T di kedalaman ambang", nilai=r(np.ptp(prof["T_sill"]), 2), satuan="°C")],
             makna="Termoklin rata-rata bulanan tetap jauh di bawah ambang; air luar yang lebih padat di kedalaman ambang muncul musiman. Pembaruan air dasar memerlukan pengangkatan tambahan (pasut internal), yang tidak terlihat di rata-rata bulanan."),
    ]
    tokens = dict(T0_dalam_menit=r(T0_in / 60, 1), T0_luar_menit=r(T0_out / 60, 1), tunggang_purnama=r(R_sp, 2), tipe_pasut=harm["tipe"],
                  prisma_juta=r(P_sp / 1e6, 1), PV_persen=r(100 * P_sp / val["V_dalam"], 0), Tf_purnama=r(Tf_sp / 86400, 1),
                  Tf_rata=r(Tf_mean / 86400, 1), U_ambang=r(U_sill, 2), sh_ambang=r(sh_sill, 2), sh_cekungan=r(sh_basin, 2),
                  h_ambang=r(val["h_ambang"], 0), ztc_min=r(prof["ztc"].min(), 0), ztc_max=r(prof["ztc"].max(), 0),
                  bulan_ztc_min=MONTHS[int(prof["ztc"].argmin())], gap_tc=r(gap, 0),
                  bulan_pembaruan=", ".join(prof["renew"]) or "tidak ada", bulan_stagnan=", ".join(prof["stag"]) or "tidak ada",
                  bulan_rho_maks=MONTHS[int(prof["rho_sill"].argmax())], bulan_rho_min=MONTHS[int(prof["rho_sill"].argmin())],
                  dT_ambang=r(np.ptp(prof["T_sill"]), 1), A_dalam_km2=binfo["A_dalam_km2"], h_maks_batnas=binfo["h_maks_dalam_batnas"],
                  L_dalam_km=binfo["L_dalam_km"], formzahl=harm["formzahl"], h_dalam=r(val["h_dalam"], 0),
                  h_maks_dalam=r(val["h_maks_dalam"], 0), bulan_kritis=", ".join(KRITIS))
    dump("results.json", dict(hitungan=calcs, token=tokens, masukan={k: {**v, "nilai": r(v["nilai"], 4)} for k, v in M.items()},
                              default_kalkulator={**{k: r(v, 5) for k, v in val.items()}, "R": R_sp, "T_jam": ol.PERIODS_H["M2"]},
                              referensi=CFG["referensi"]))
    return tokens


def main():
    harm, low = stage_tide()
    bathy_st, binfo = stage_bathy()
    h_sill = float(CFG["masukan"]["h_ambang"]["nilai"])
    prof, cur, daily = stage_glorys(h_sill)
    wind, u, v, heat = stage_era5()
    sstg, sst_dom = stage_sst()
    stage_wod()
    # indeks stabilitas permukaan ~ fluks panas / U10³ (sebanding 1/panjang Monin–Obukhov):
    # besar = pemanasan kuat & angin lemah -> lapisan paling stabil (risiko stratifikasi/oksigen rendah)
    sp_m = np.array([np.nanmean(np.hypot(np.array(wind["u"][i], float), np.array(wind["v"][i], float))) for i in range(12)])
    idx_stab = np.array([q if q is not None else np.nan for q in heat["Q"]], float) / sp_m ** 3
    KRITIS[:] = [MONTHS[i] for i in sorted(np.argsort(-idx_stab)[:2])]
    tokens = stage_calc(harm, prof, bathy_st, binfo)

    # lag-korelasi: residu terfilter (harian) vs tegangan angin (harian), periode yang tumpang-tindih
    _, ty = wind_stress(u.values, v.values)
    tx, _ = wind_stress(u.values, v.values)
    tyd = pd.Series(ty, index=u.index).resample("D").mean(); txd = pd.Series(tx, index=u.index).resample("D").mean()
    lo = low.resample("D").mean()
    best = None
    for name, ser in [("τy (meridional)", tyd), ("τx (zonal)", txd)]:
        a_, b_ = ser.align(lo, join="inner"); ok = a_.notna() & b_.notna()
        a_, b_ = a_[ok], b_[ok]
        # buang variasi > ~1 bulan (rerata bergerak 31 hari) agar korelasi tidak didominasi tren musiman
        a_ = (a_ - a_.rolling(31, center=True, min_periods=10).mean()).dropna()
        b_ = (b_ - b_.rolling(31, center=True, min_periods=10).mean()).reindex(a_.index)
        lags, rr = ol.lagcorr(a_.values, b_.values, 10)
        k = int(np.nanargmax(np.abs(rr)))
        cand = dict(lag_hari=lags.tolist(), r=r(rr, 3), x=f"{name} ERA5 128,0°BT 3,75°LS", y="residu terfilter D1 (variasi > 31 hari dibuang)",
                    lag_terbaik=int(lags[k]), r_terbaik=r(rr[k], 3), n=int(len(a_)),
                    periode=f"{a_.index[0].date()} s.d. {a_.index[-1].date()}")
        if best is None or abs(cand["r_terbaik"] or 0) > abs(best["r_terbaik"] or 0):
            best = cand
    dump("lagcorr.json", best)

    # lapisan peta bulanan
    sp = np.hypot(np.array(wind["u"], float), np.array(wind["v"], float))
    musim = dict(bulan=MONTHS, T_ambang=r(prof["T_sill"], 2), rho_anom=r(prof["rho_anom"], 3), ztc=r(prof["ztc"], 1),
                 N2maks=r(prof["N2max"], 6), Q=heat["Q"], SW=heat["SW"], LH=heat["LH"], spl=sst_dom,
                 angin=[r(np.nanmean(sp[i]), 2) for i in range(12)],
                 angin_u=[r(np.nanmean(np.array(wind["u"][i], float)), 2) for i in range(12)],
                 angin_v=[r(np.nanmean(np.array(wind["v"][i], float)), 2) for i in range(12)],
                 msl=harm["msl_bulanan"], stabilitas=r(idx_stab, 2), kritis=KRITIS, ambang_rho=r(prof["thr"], 3), harian=daily)
    dump("monthly.json", dict(bulan=MONTHS, grid=dict(sst=dict(label="Suhu permukaan laut (OSTIA)", satuan="°C", **sstg)),
                              vektor=dict(angin=dict(label="Angin 10 m (ERA5)", satuan="m/s", skala=0.009, **wind),
                                          arus=dict(label="Arus permukaan (GLORYS)", satuan="m/s", skala=0.25, **cur)),
                              musim=musim))
    dump("sites.json", dict(titik=P, mulut=CFG["mulut_teluk_luar"], domain=CFG["domain"]))
    dump("datasets.json", dict(catatan="Dibangun otomatis dari metadata berkas (scripts/pipeline.py). Lengkapi yang bertanda 'isi'.",
                               data=DS_ROWS))
    dump("meta.json", dict(demo=False, dibuat=dt.datetime.now().isoformat(timespec="minutes"), **CFG["proyek"]))
    for f in CONTENT.glob("*"):
        if f.name != "datasets.json":
            shutil.copy(f, OUT / f.name)
    print("Selesai. Token:", json.dumps(tokens, ensure_ascii=False))


def wind_stress(u, v, rho_a=1.22, Cd=1.3e-3):
    sp = np.hypot(u, v)
    return rho_a * Cd * sp * u, rho_a * Cd * sp * v


if __name__ == "__main__":
    main()
