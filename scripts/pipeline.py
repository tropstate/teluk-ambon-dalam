"""
pipeline.py — dari data mentah (data/raw) ke berkas yang dibaca dashboard (docs/data).

  python scripts/pipeline.py --demo   # data SINTETIS untuk uji tampilan (ditandai DEMO di dashboard)
  python scripts/pipeline.py          # data asli dari data/raw (lihat README: nama berkas)

Setiap angka di dashboard & PPT berasal dari keluaran skrip ini.
"""
import argparse, json, datetime as dt, shutil, sys
from pathlib import Path
import numpy as np
import pandas as pd
import yaml

sys.path.insert(0, str(Path(__file__).parent))
import oceanlib as ol

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
OUT = ROOT / "docs" / "data"
CONTENT = ROOT / "content"
MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]


def r(x, n=4):
    """bulatkan & ganti NaN -> None agar JSON valid"""
    if isinstance(x, (list, tuple, np.ndarray)):
        return [r(v, n) for v in x]
    if x is None or (isinstance(x, float) and np.isnan(x)) or (isinstance(x, np.floating) and np.isnan(x)):
        return None
    return round(float(x), n)


def dump(name, obj):
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / name).write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")))
    print(f"  -> docs/data/{name}")


# =====================================================================
# 1. MUKA LAUT (D1): QC, harmonik, residu, filter, spektrum
# =====================================================================
def load_tide_gauge():
    """Baca D1. Format yang diterima:
    a) data/raw/D1_ambon.csv dengan kolom time, sea_level (meter)  [BIG Ina Sea Level, setelah dirapikan]
    b) data/raw/D1_uhslc.csv format UHSLC hourly: year,month,day,hour,value(mm), -32767 = kosong"""
    p = RAW / "D1_ambon.csv"
    if p.exists():
        df = pd.read_csv(p, parse_dates=["time"])
        s = df.set_index("time")["sea_level"].astype(float)
    elif (RAW / "D1_uhslc.csv").exists():
        df = pd.read_csv(RAW / "D1_uhslc.csv", header=None, names=["y", "m", "d", "h", "v"])
        t = pd.to_datetime(dict(year=df.y, month=df.m, day=df.d, hour=df.h))
        s = pd.Series(np.where(df.v <= -32767, np.nan, df.v / 1000.0), index=t)
    else:
        raise FileNotFoundError("Taruh D1 di data/raw/D1_ambon.csv atau data/raw/D1_uhslc.csv")
    return s


def stage_tide(s, lat):
    print("[1] Muka laut D1")
    s = s.sort_index()
    s = s[~s.index.duplicated()]
    full = pd.date_range(s.index[0].floor("h"), s.index[-1].ceil("h"), freq="h")
    s = s.reindex(full)                                         # gap jadi NaN eksplisit
    n_gap = int(s.isna().sum())
    import utide
    tnum = s.index.to_pydatetime()
    fit = lambda y: utide.solve(tnum, y, lat=lat, method="ols", conf_int="linear",
                                trend=False, nodal=True, verbose=False)
    x = s.values - np.nanmean(s.values)
    pred0 = utide.reconstruct(tnum, fit(x), verbose=False).h        # fit awal untuk QC spike
    spikes = ol.despike(x - pred0)
    n_spike = int(spikes.sum())
    s[spikes] = np.nan
    datum = float(s.mean())                                     # datum: MSL periode analisis
    x = s.values - datum
    coef = fit(x)
    pred = utide.reconstruct(tnum, coef, verbose=False).h
    resid = x - pred
    low = ol.godin(resid)

    cons = []
    for i, name in enumerate(coef.name):
        cons.append(dict(nama=name, amp=r(coef.A[i]), amp_ci=r(coef.A_ci[i]),
                         fase=r(coef.g[i], 1), fase_ci=r(coef.g_ci[i], 1),
                         periode_jam=r(ol.PERIODS_H.get(name, np.nan), 3)))
    cons.sort(key=lambda c: -(c["amp"] or 0))
    A = {c["nama"]: c["amp"] or 0 for c in cons}
    F = (A.get("K1", 0) + A.get("O1", 0)) / (A.get("M2", 0) + A.get("S2", 0))
    tipe = ("semi-diurnal" if F < 0.25 else "campuran dominan semi-diurnal" if F < 1.5
            else "campuran dominan diurnal" if F < 3 else "diurnal")
    var_tot, var_res = np.nanvar(x), np.nanvar(resid)

    # deret waktu: simpan per jam (t0 + indeks) supaya berkas kecil
    dump("tide.json", dict(t0=str(s.index[0]), dt_jam=1, satuan="m (relatif MSL periode)",
                           mentah=r(x, 3), prediksi=r(pred, 3), residu=r(resid, 3), terfilter=r(low, 3)))
    harm = dict(konstituen=cons, formzahl=r(F, 3), tipe=tipe,
                tunggang_purnama=r(2 * (A.get("M2", 0) + A.get("S2", 0)), 3),
                tunggang_perbani=r(2 * abs(A.get("M2", 0) - A.get("S2", 0)), 3),
                tunggang_rata=r(2 * A.get("M2", 0), 3),
                varians_dijelaskan=r(1 - var_res / var_tot, 4),
                qc=dict(n_jam=len(s), n_gap=n_gap, n_spike=n_spike, datum_m=r(datum, 3),
                        mulai=str(s.index[0].date()), selesai=str(s.index[-1].date())))
    dump("harmonics.json", harm)
    f, p = ol.spectrum(x)
    keep = f > 0
    dump("spectrum.json", dict(f_cpd=r(f[keep], 4), psd=r(p[keep], 8), satuan="m^2/cpd"))
    return harm, pd.Series(resid, index=s.index), pd.Series(low, index=s.index)


# =====================================================================
# 2. PROFIL T/S DI LUAR TELUK (D6 GLORYS, opsional D9 Argo)
# =====================================================================
def load_profiles(pt):
    """Klimatologi bulanan T,S pada titik profil luar dari data/raw/D6_glorys.nc
    (variabel thetao, so; unduh dengan scripts/download.py)."""
    import xarray as xr
    ds = xr.open_dataset(RAW / "D6_glorys.nc")
    ds = ds.sel(latitude=pt["lat"], longitude=pt["lon"], method="nearest")
    clim = ds.groupby("time.month").mean("time")
    z = clim["depth"].values
    keep = z <= 300
    return z[keep], clim["thetao"].values[:, keep], clim["so"].values[:, keep]


def stage_profiles(z, T, S, pt, h_sill):
    print("[2] Profil luar teluk D6/D9")
    out, rho_sill, ztc, N2max = [], [], [], []
    for m in range(12):
        rho = ol.density(T[m], S[m], z, pt["lat"], pt["lon"])
        n2 = ol.buoyancy_freq2(rho, z)
        zt = ol.thermocline_depth(T[m], z)
        ztc.append(zt)
        rho_sill.append(ol.interp_at(z, rho, h_sill))
        N2max.append(float(np.nanmax(n2)))
        out.append(dict(bulan=MONTHS[m], T=r(T[m], 3), S=r(S[m], 3), rho=r(rho, 3), N2=r(n2, 7)))
    rho_sill = np.array(rho_sill)
    anom = rho_sill - rho_sill.mean()
    thr = 0.5 * rho_sill.std()
    renew = [MONTHS[i] for i in range(12) if anom[i] > thr]
    dump("profiles.json", dict(z=r(z, 2), bulan=out, h_ambang=h_sill))
    return dict(rho_sill=rho_sill, rho_anom=anom, ztc=np.array(ztc), N2max=np.array(N2max),
                renew=renew, thr=thr)


# =====================================================================
# 3. ANGIN (D7 ERA5)
# =====================================================================
def load_wind(pt):
    """data/raw/D7_era5.nc berisi u10, v10 per jam. Kembalikan Series per jam."""
    import xarray as xr
    ds = xr.open_dataset(RAW / "D7_era5.nc")
    tname = "valid_time" if "valid_time" in ds else "time"
    ds = ds.sel(latitude=pt["lat"], longitude=pt["lon"], method="nearest")
    idx = pd.to_datetime(ds[tname].values)
    return pd.Series(ds["u10"].values, index=idx), pd.Series(ds["v10"].values, index=idx)


def wind_stress(u, v, rho_a=1.22, Cd=1.3e-3):
    sp = np.hypot(u, v)
    return rho_a * Cd * sp * u, rho_a * Cd * sp * v


# =====================================================================
# 4. BATIMETRI (D8) -> geometri teluk
# =====================================================================
def stage_bathy(cfg):
    p = RAW / "D8_batnas.tif"
    if not p.exists():
        print("[4] D8 tidak ditemukan — memakai nilai config (status DEMO/LIT)")
        return {}
    print("[4] Batimetri D8")
    import rasterio
    from matplotlib.path import Path as MPath
    with rasterio.open(p) as src:
        z = src.read(1).astype(float)
        tr = src.transform
        rows, cols = np.mgrid[0:z.shape[0], 0:z.shape[1]]
        xs, ys = rasterio.transform.xy(tr, rows.ravel(), cols.ravel())
    lon = np.array(xs).reshape(z.shape); lat = np.array(ys).reshape(z.shape)
    depth = np.where(z < 0, -z, np.nan)                          # BATNAS: elevasi negatif = laut
    poly = MPath(np.array(cfg["poligon_teluk_dalam"]))
    inside = poly.contains_points(np.c_[lon.ravel(), lat.ravel()]).reshape(z.shape) & ~np.isnan(depth)
    dx = abs(tr.a) * 111320 * np.cos(np.deg2rad(-3.65)); dy = abs(tr.e) * 110574
    A = inside.sum() * dx * dy
    V = np.nansum(depth[inside]) * dx * dy
    # transek ambang: sampel 200 titik
    a, b = cfg["transek_ambang"]
    tl = np.linspace(0, 1, 200)
    lo = a["lon"] + tl * (b["lon"] - a["lon"]); la = a["lat"] + tl * (b["lat"] - a["lat"])
    with rasterio.open(p) as src:
        zs = np.array([v[0] for v in src.sample(zip(lo, la))], float)
    d = np.where(zs < 0, -zs, 0)
    seg = np.hypot((b["lon"] - a["lon"]) * 111320 * np.cos(np.deg2rad(-3.65)), (b["lat"] - a["lat"]) * 110574)
    ds_ = seg / (len(d) - 1)
    out = dict(A_dalam=A, V_dalam=V, h_dalam=V / A, h_ambang=float(d.max()),
               W_ambang=float((d > 0).sum() * ds_), Ac_ambang=float(np.trapz(d, dx=ds_)))
    dump("bathy_transect.json", dict(jarak_m=r(np.arange(len(d)) * ds_, 1), kedalaman_m=r(d, 2)))
    return out


# =====================================================================
# 5. HITUNGAN B3 -> results.json
# =====================================================================
def stage_calc(cfg, harm, prof, bathy_over):
    print("[5] Hitungan B3")
    M = {k: dict(v) for k, v in cfg["masukan"].items()}
    for k, v in bathy_over.items():
        M[k].update(nilai=float(v), status="DATA", sumber="D8 BATNAS via scripts/pipeline.py:stage_bathy")
    val = {k: float(v["nilai"]) for k, v in M.items()}
    R_sp, R_mean = harm["tunggang_purnama"], harm["tunggang_rata"]
    T_M2, T_K1 = ol.PERIODS_H["M2"] * ol.HOUR, ol.PERIODS_H["K1"] * ol.HOUR

    def inp(sym, key=None, value=None, unit=None, src=None, status=None):
        if key:
            return dict(simbol=sym, nilai=r(val[key], 4), satuan=M[key]["satuan"],
                        sumber=M[key]["sumber"], status=M[key]["status"])
        return dict(simbol=sym, nilai=r(value, 4), satuan=unit, sumber=src, status=status)

    harm_src = "D1 harmonik (utide) — harmonics.json"
    T0_in = ol.merian_T0(val["L_dalam"], val["h_dalam"])
    T0_out = ol.merian_T0(val["L_luar"], val["h_luar"])
    amp_in = ol.amplification(val["L_dalam"], val["h_dalam"], T_M2)
    amp_out = ol.amplification(val["L_luar"], val["h_luar"], T_M2)

    P_sp = ol.tidal_prism(val["A_dalam"], R_sp)
    P_mean = ol.tidal_prism(val["A_dalam"], R_mean)
    Tf_sp = ol.flushing_time(val["V_dalam"], P_sp, T_M2, val["b_return"])
    Tf_mean = ol.flushing_time(val["V_dalam"], P_mean, T_M2, val["b_return"])

    U_sill = ol.section_velocity(P_sp, val["Ac_ambang"], T_M2)
    U_basin = ol.section_velocity(P_sp, val["Ac_cekungan"], T_M2)
    sh_sill = ol.simpson_hunter(val["h_ambang"], U_sill)
    sh_basin = ol.simpson_hunter(val["h_dalam"], U_basin)

    calcs = [
        dict(id="T0", judul="Periode alami T₀ teluk dalam dan luar", topik="T1",
             rumus="T₀ = 4L / √(g h)   ;   amplifikasi = 1/|cos(kL)|, k = 2π/(T√(gh))",
             masukan=[inp("L_dalam", "L_dalam"), inp("h_dalam", "h_dalam"), inp("L_luar", "L_luar"),
                      inp("h_luar", "h_luar"), inp("T_M2", value=ol.PERIODS_H["M2"], unit="jam", src="konstanta", status="LIT")],
             hasil=[dict(nama="T₀ teluk dalam", nilai=r(T0_in / 60, 2), satuan="menit"),
                    dict(nama="T₀ teluk luar", nilai=r(T0_out / 60, 2), satuan="menit"),
                    dict(nama="T₀/T_M2 teluk dalam", nilai=r(T0_in / T_M2, 4), satuan="-"),
                    dict(nama="Amplifikasi M2 teluk dalam", nilai=r(amp_in, 4), satuan="-"),
                    dict(nama="Amplifikasi M2 teluk luar", nilai=r(amp_out, 4), satuan="-")],
             makna="T₀ jauh lebih pendek dari periode M2/K1 → tidak ada resonansi; muka air teluk dalam naik-turun hampir serempak dengan teluk luar."),
        dict(id="prisma", judul="Prisma pasut lewat ambang dan flushing time", topik="T1",
             rumus="P = A·R ;  T_f = V·T / ((1−b)·P)",
             masukan=[inp("A_dalam", "A_dalam"), inp("V_dalam", "V_dalam"), inp("b", "b_return"),
                      inp("R_purnama", value=R_sp, unit="m", src=harm_src, status="DATA"),
                      inp("R_rata", value=R_mean, unit="m", src=harm_src, status="DATA")],
             hasil=[dict(nama="Prisma purnama", nilai=r(P_sp / 1e6, 3), satuan="juta m³"),
                    dict(nama="P/V (purnama)", nilai=r(P_sp / val["V_dalam"], 4), satuan="-"),
                    dict(nama="Flushing time (purnama)", nilai=r(Tf_sp / 86400, 2), satuan="hari"),
                    dict(nama="Flushing time (tunggang rata-rata)", nilai=r(Tf_mean / 86400, 2), satuan="hari")],
             makna="Waktu pembilasan lapisan yang tercampur oleh pasut — bukan waktu pembaruan air dalam di bawah kedalaman ambang."),
        dict(id="SH", judul="h/U³ di ambang vs di cekungan", topik="T3",
             rumus="U = πP/(A_c·T) ;  SH = log₁₀(h/U³)",
             masukan=[inp("h_ambang", "h_ambang"), inp("Ac_ambang", "Ac_ambang"),
                      inp("Ac_cekungan", "Ac_cekungan"), inp("h_dalam", "h_dalam"), inp("SH_kritis", "sh_kritis")],
             hasil=[dict(nama="U di ambang", nilai=r(U_sill, 3), satuan="m/s"),
                    dict(nama="U di cekungan", nilai=r(U_basin, 4), satuan="m/s"),
                    dict(nama="log₁₀(h/U³) ambang", nilai=r(sh_sill, 3), satuan="log₁₀(m⁻² s³)"),
                    dict(nama="log₁₀(h/U³) cekungan", nilai=r(sh_basin, 3), satuan="log₁₀(m⁻² s³)")],
             makna="Ambang tercampur kuat oleh pasut; cekungan berpotensi berstratifikasi → air di bawah kedalaman ambang tidak ikut dibilas pasut."),
        dict(id="termoklin", judul="Termoklin musiman di luar teluk vs kedalaman ambang", topik="T4",
             rumus="z_tc = kedalaman |dT/dz| maks ;  Δρ_ambang(bulan) = ρ(z = h_ambang) − rerata tahunan",
             masukan=[inp("h_ambang", "h_ambang"),
                      inp("profil", value=None, unit="T,S bulanan", src="D6 GLORYS12 klimatologi bulanan (profiles.json)", status="DATA")],
             hasil=[dict(nama="z_tc terdangkal", nilai=r(prof["ztc"].min(), 1), satuan="m",
                         bulan=MONTHS[int(prof["ztc"].argmin())]),
                    dict(nama="z_tc terdalam", nilai=r(prof["ztc"].max(), 1), satuan="m",
                         bulan=MONTHS[int(prof["ztc"].argmax())]),
                    dict(nama="Jarak termoklin–ambang minimum", nilai=r(prof["ztc"].min() - val["h_ambang"], 1), satuan="m"),
                    dict(nama="Rentang musiman ρ di kedalaman ambang", nilai=r(np.ptp(prof["rho_sill"]), 3), satuan="kg/m³")],
             makna="Bulan dengan air lebih padat di kedalaman ambang = peluang air luar menyusup dan memperbarui air dasar teluk dalam."),
    ]
    tokens = dict(
        T0_dalam_menit=r(T0_in / 60, 1), T0_luar_menit=r(T0_out / 60, 1),
        tunggang_purnama=r(R_sp, 2), tipe_pasut=harm["tipe"],
        prisma_juta=r(P_sp / 1e6, 1), PV_persen=r(100 * P_sp / val["V_dalam"], 0),
        Tf_purnama=r(Tf_sp / 86400, 1), Tf_rata=r(Tf_mean / 86400, 1),
        U_ambang=r(U_sill, 2), sh_ambang=r(sh_sill, 2), sh_cekungan=r(sh_basin, 2),
        h_ambang=r(val["h_ambang"], 0), ztc_min=r(prof["ztc"].min(), 0),
        bulan_ztc_min=MONTHS[int(prof["ztc"].argmin())],
        bulan_pembaruan=", ".join(prof["renew"]) if prof["renew"] else "tidak ada",
        bulan_rho_min=MONTHS[int(prof["rho_sill"].argmin())],
    )
    dump("results.json", dict(hitungan=calcs, token=tokens, masukan=M,
                              default_kalkulator=dict(val, R=R_sp, T_jam=ol.PERIODS_H["M2"])))
    return tokens


# =====================================================================
# 6. NILAI BULANAN PER TITIK (peta + pemilih waktu)
# =====================================================================
def stage_monthly(cfg, prof, wind_m, sst_m):
    print("[6] Lapisan peta bulanan")
    layers = {
        "rho_ambang": dict(label="Anomali ρ pada kedalaman ambang (titik profil)", satuan="kg/m³",
                           titik={"profil_luar": r(prof["rho_anom"], 3)}, skema="diverging"),
        "ztc": dict(label="Kedalaman termoklin luar teluk", satuan="m",
                    titik={"profil_luar": r(prof["ztc"], 1)}, skema="sequential_r"),
        "angin": dict(label="Kecepatan angin 10 m (ERA5)", satuan="m/s",
                      titik={"teluk_luar": r(np.hypot(*wind_m), 2)},
                      vektor={"teluk_luar": dict(u=r(wind_m[0], 2), v=r(wind_m[1], 2))}, skema="sequential"),
    }
    if sst_m is not None:
        layers["sst"] = dict(label="SPL (D4)", satuan="°C", titik={k: r(v, 2) for k, v in sst_m.items()},
                             skema="sequential")
    dump("monthly.json", dict(bulan=MONTHS, lapisan=layers))


# =====================================================================
# DEMO: data sintetis (bentuk sama dengan data asli)
# =====================================================================
def demo_inputs(cfg):
    rng = np.random.default_rng(14)
    t = pd.date_range("2022-01-01", "2022-12-31 23:00", freq="h")
    th = np.asarray((t - t[0]) / pd.Timedelta(hours=1), float)
    comps = {"M2": (0.52, 140), "S2": (0.26, 175), "N2": (0.10, 120), "K2": (0.07, 170),
             "K1": (0.29, 320), "O1": (0.17, 290), "P1": (0.09, 315), "Q1": (0.03, 270)}
    eta = sum(a * np.cos(2 * np.pi * th / ol.PERIODS_H[k] - np.deg2rad(g)) for k, (a, g) in comps.items())
    doy = t.dayofyear.values
    # angin: musim timur (JJA) kuat dari tenggara, musim barat (DJF) dari barat laut
    mon = (np.cos(2 * np.pi * (doy - 196) / 365))          # +1 Jul, -1 Jan
    u = -4.5 * np.clip(mon, 0, None) + 2.5 * np.clip(-mon, 0, None) + rng.normal(0, 1.5, len(t))
    v = 4.0 * np.clip(mon, 0, None) - 2.0 * np.clip(-mon, 0, None) + rng.normal(0, 1.5, len(t))
    ar = np.zeros(len(t)); e = rng.normal(0, 0.006, len(t))
    for i in range(1, len(t)):
        ar[i] = 0.995 * ar[i - 1] + e[i]
    wind_effect = -0.015 * pd.Series(v).rolling(72, min_periods=1).mean().shift(30).fillna(0).values
    eta = np.asarray(eta + 0.07 * np.cos(2 * np.pi * (doy - 60) / 365) + ar + wind_effect + rng.normal(0, 0.02, len(t)) + 1.80, float)
    eta[3000:3060] = np.nan                                  # gap contoh
    eta[5000] += 0.9                                         # spike contoh
    s = pd.Series(eta, index=t)
    # profil
    z = np.array([0.5, 2, 5, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 70, 80, 100, 120, 150, 200, 250, 300], float)
    m = np.arange(12)
    zt = 85 - 40 * np.clip(np.cos(2 * np.pi * (m - 7) / 12), 0, None) + 8 * np.clip(-np.cos(2 * np.pi * (m - 7) / 12), 0, None)
    Ts = 29.3 - 2.0 * np.clip(np.cos(2 * np.pi * (m - 7) / 12), 0, None)
    T = np.array([12 + (Ts[i] - 12) * 0.5 * (1 - np.tanh((z - zt[i]) / 30)) for i in m])
    S = np.array([34.2 + 0.4 * (1 - 0.5 * (1 - np.tanh((z - zt[i]) / 40))) for i in m])
    um = pd.Series(u, index=t).groupby(t.month).mean().values
    vm = pd.Series(v, index=t).groupby(t.month).mean().values
    sst = {"teluk_dalam": Ts + 0.6, "teluk_luar": Ts + 0.2, "ambang": Ts + 0.3}
    return s, (z, T, S), (pd.Series(u, index=t), pd.Series(v, index=t)), (um, vm), sst


def copy_content(demo):
    """Teks naratif (ringkasan, uji klaim, skenario, prediksi, metode) ditulis tim di content/."""
    for f in CONTENT.glob("*"):
        shutil.copy(f, OUT / f.name)
        print(f"  -> docs/data/{f.name} (dari content/)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--demo", action="store_true")
    a = ap.parse_args()
    cfg = yaml.safe_load((ROOT / "config" / "config.yaml").read_text())
    P = cfg["titik"]
    if a.demo:
        print("MODE DEMO — data sintetis")
        s, (z, T, S), (u, v), wind_m, sst = demo_inputs(cfg)
        bathy = {}
    else:
        s = load_tide_gauge()
        z, T, S = load_profiles(P["profil_luar"])
        u, v = load_wind(P["teluk_luar"])
        wind_m = (u.groupby(u.index.month).mean().values, v.groupby(v.index.month).mean().values)
        sst = None   # isi dari D4 bila sudah diolah (lihat README)
        bathy = stage_bathy(cfg)

    h_sill = float(bathy.get("h_ambang", cfg["masukan"]["h_ambang"]["nilai"]))
    harm, resid, low = stage_tide(s, P["stasiun_pasut"]["lat"])
    prof = stage_profiles(z, T, S, P["profil_luar"], h_sill)
    tokens = stage_calc(cfg, harm, prof, bathy)

    # lag-korelasi: residu terfilter (harian) vs tegangan angin meridional (harian)
    tx, ty = wind_stress(u.values, v.values)
    ty = pd.Series(ty, index=u.index).resample("D").mean()
    lo = low.resample("D").mean()
    ty, lo = ty.align(lo, join="inner")
    # buang siklus musiman (rerata bergerak 31 hari) agar korelasi tidak didominasi musim
    ty = ty - ty.rolling(31, center=True, min_periods=10).mean()
    lo = lo - lo.rolling(31, center=True, min_periods=10).mean()
    lags, rr = ol.lagcorr(ty.values, lo.values, 20)
    best = int(np.nanargmax(np.abs(rr)))
    dump("lagcorr.json", dict(lag_hari=lags.tolist(), r=r(rr, 3), x="τy angin (ERA5)", y="residu terfilter D1 (anomali > 31 hari dibuang)",
                              lag_terbaik=int(lags[best]), r_terbaik=r(rr[best], 3), n=int(len(lo))))
    stage_monthly(cfg, prof, wind_m, sst)

    dump("sites.json", dict(titik=P, transek=cfg["transek_ambang"], poligon=cfg["poligon_teluk_dalam"],
                            domain=cfg["domain"]))
    meta = dict(demo=a.demo, dibuat=dt.datetime.now().isoformat(timespec="minutes"), **cfg["proyek"])
    dump("meta.json", meta)
    copy_content(a.demo)
    print("Selesai. Token ringkasan:", json.dumps(tokens, ensure_ascii=False))


if __name__ == "__main__":
    main()
