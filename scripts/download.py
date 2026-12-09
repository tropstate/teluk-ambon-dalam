"""
download.py — unduh data publik D1–D9 ke data/raw/ dan catat manifest (aturan "Reprodusibel").

Setiap unduhan menambah satu baris di data/raw/manifest.json:
produk, ID dataset, versi, domain bujur–lintang, periode, tanggal unduh.
Salin isi manifest ke content/datasets.json sebelum H14.

PENTING: ID dataset CMEMS berubah dari waktu ke waktu. Cek ID terbaru di
https://data.marine.copernicus.eu sebelum menjalankan, lalu perbarui di bawah.

  python scripts/download.py glorys     # D6
  python scripts/download.py ostia      # D4
  python scripts/download.py era5       # D7
  python scripts/download.py tpxo       # D2 (butuh berkas model TPXO9/FES lokal)
  python scripts/download.py all
D1 (BIG Ina Sea Level) dan D8 (BATNAS) diunduh manual dari portal BIG -> simpan sebagai
data/raw/D1_ambon.csv (kolom time, sea_level dalam meter) dan data/raw/D8_batnas.tif,
lalu jalankan:  python scripts/download.py catat D1 "BIG Ina Sea Level stasiun Ambon" "<ID>" "<versi>"
"""
import json, sys, datetime as dt
from pathlib import Path
import yaml

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"; RAW.mkdir(parents=True, exist_ok=True)
CFG = yaml.safe_load((ROOT / "config" / "config.yaml").read_text())
DM, PER = CFG["domain"], CFG["periode"]


def catat(kode, produk, ds_id, versi="", domain=None, periode=None, berkas=""):
    m = RAW / "manifest.json"
    rows = json.loads(m.read_text()) if m.exists() else []
    rows.append(dict(kode=kode, produk=produk, id=ds_id, versi=versi,
                     domain=domain or f"{DM['lon_min']}–{DM['lon_max']}°BT, {abs(DM['lat_max'])}–{abs(DM['lat_min'])}°LS",
                     periode=periode or f"{PER['mulai']} s.d. {PER['selesai']}",
                     unduh=dt.date.today().isoformat(), berkas=berkas))
    m.write_text(json.dumps(rows, ensure_ascii=False, indent=1))
    print("manifest +", kode, ds_id)


def glorys():
    import copernicusmarine as cm   # pip install copernicusmarine ; jalankan `copernicusmarine login` sekali
    ds_id = "cmems_mod_glo_phy_my_0.083deg_P1M-m"     # GLOBAL_MULTIYEAR_PHY_001_030, bulanan — CEK ID
    pt = CFG["titik"]["profil_luar"]
    cm.subset(dataset_id=ds_id, variables=["thetao", "so"],
              minimum_longitude=pt["lon"] - 0.1, maximum_longitude=pt["lon"] + 0.1,
              minimum_latitude=pt["lat"] - 0.1, maximum_latitude=pt["lat"] + 0.1,
              minimum_depth=0, maximum_depth=300,
              start_datetime=PER["mulai"], end_datetime=PER["selesai"],
              output_directory=str(RAW), output_filename="D6_glorys.nc")
    catat("D6", "CMEMS GLORYS12 reanalisis", ds_id, domain=f"titik {pt['lon']}°BT {abs(pt['lat'])}°LS ±0.1°", berkas="D6_glorys.nc")


def ostia():
    import copernicusmarine as cm
    ds_id = "METOFFICE-GLO-SST-L4-REP-OBS-SST"         # SST_GLO_SST_L4_REP_OBSERVATIONS_010_011 — CEK ID
    cm.subset(dataset_id=ds_id, variables=["analysed_sst"],
              minimum_longitude=DM["lon_min"], maximum_longitude=DM["lon_max"],
              minimum_latitude=DM["lat_min"], maximum_latitude=DM["lat_max"],
              start_datetime=PER["mulai"], end_datetime=PER["selesai"],
              output_directory=str(RAW), output_filename="D4_ostia.nc")
    catat("D4", "CMEMS OSTIA SST L4 reprocessed", ds_id, berkas="D4_ostia.nc")


def era5():
    import cdsapi   # pip install cdsapi ; buat ~/.cdsapirc dengan kunci CDS Anda
    y0, y1 = int(PER["mulai"][:4]), int(PER["selesai"][:4])
    req = {"product_type": ["reanalysis"], "variable": ["10m_u_component_of_wind", "10m_v_component_of_wind", "mean_sea_level_pressure"],
           "year": [str(y) for y in range(y0, y1 + 1)], "month": [f"{m:02d}" for m in range(1, 13)],
           "day": [f"{d:02d}" for d in range(1, 32)], "time": [f"{h:02d}:00" for h in range(24)],
           "area": [DM["lat_max"] + 0.25, DM["lon_min"] - 0.25, DM["lat_min"] - 0.25, DM["lon_max"] + 0.25],
           "data_format": "netcdf"}
    cdsapi.Client().retrieve("reanalysis-era5-single-levels", req, str(RAW / "D7_era5.nc"))
    catat("D7", "ERA5 hourly single levels", "reanalysis-era5-single-levels", berkas="D7_era5.nc")


def tpxo():
    """Elevasi & arus pasut model di ambang dan stasiun (pyTMD). Butuh berkas model TPXO9/FES
    di data/raw/tide_models (lihat dokumentasi pyTMD untuk cara mendapatkannya)."""
    import numpy as np, pandas as pd, pyTMD
    pts = {k: CFG["titik"][k] for k in ["ambang", "stasiun_pasut", "teluk_dalam"]}
    t = pd.date_range(PER["mulai"], periods=24 * 60, freq="h")
    out = {}
    for k, p in pts.items():
        for var in ["z", "u", "v"]:
            h = pyTMD.compute.tide_elevations if var == "z" else pyTMD.compute.tide_currents
            kw = dict(DIRECTORY=str(RAW / "tide_models"), MODEL="TPXO9-atlas-v5", EPSG=4326, TYPE="drift", TIME="datetime")
            res = h(np.full(len(t), p["lon"]), np.full(len(t), p["lat"]), t.values, **kw)
            out[f"{k}_{var}"] = (res[var] if isinstance(res, dict) else res).tolist()
    pd.DataFrame(out, index=t).to_csv(RAW / "D2_tpxo_points.csv")
    catat("D2", "TPXO9-atlas via pyTMD", "TPXO9-atlas-v5", domain="titik ambang, stasiun, teluk dalam", berkas="D2_tpxo_points.csv")


if __name__ == "__main__":
    a = sys.argv[1:] or ["all"]
    if a[0] == "catat":
        catat(*a[1:])
    else:
        for f in ([glorys, ostia, era5] if a[0] == "all" else [globals()[a[0]]]):
            try: f()
            except Exception as e: print(f"[{f.__name__}] gagal: {e}")
