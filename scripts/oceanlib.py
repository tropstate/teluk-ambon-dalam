"""
oceanlib.py — rumus inti Kelompok 14 (Teluk Ambon Dalam).

Semua hitungan B3 di dashboard dan PPT berasal dari fungsi di berkas ini.
Kalkulator "bagaimana jika" di docs/js/app.js memakai rumus yang SAMA
(lihat fungsi calc() di sana) — kalau mengubah rumus di sini, ubah juga di sana.

Satuan SI di semua fungsi: m, s, m/s, kg/m^3.
"""
import numpy as np

G = 9.81
HOUR = 3600.0
PERIODS_H = {  # periode konstituen (jam)
    "M2": 12.4206012, "S2": 12.0, "N2": 12.6583482, "K2": 11.9672348,
    "K1": 23.9344696, "O1": 25.8193417, "P1": 24.0658902, "Q1": 26.8683567,
    "M4": 6.2103006, "MS4": 6.1033393,
}


# ---------- T1: resonansi teluk ----------
def merian_T0(L, h):
    """Periode alami mode dasar teluk tertutup-terbuka (gelombang seperempat).
    T0 = 4L / sqrt(g h).  L panjang teluk [m], h kedalaman rata-rata [m] -> [s]"""
    return 4.0 * L / np.sqrt(G * h)


def amplification(L, h, T):
    """Faktor amplifikasi kepala teluk relatif mulut, kanal seragam tanpa gesekan:
    A = 1/|cos(kL)|, k = 2*pi/(T*sqrt(g h))."""
    k = 2 * np.pi / (T * np.sqrt(G * h))
    return 1.0 / abs(np.cos(k * L))


# ---------- T1: prisma pasut & flushing ----------
def tidal_prism(A, R):
    """Prisma pasut P = A * R  (A luas permukaan teluk [m2], R tunggang pasut [m]) -> [m3]"""
    return A * R


def flushing_time(V, P, T, b=0.0):
    """Metode prisma pasut: Tf = V * T / ((1 - b) * P).
    V volume saat pasang [m3], P prisma [m3], T periode pasut [s],
    b fraksi air keluar yang kembali masuk (return-flow factor, 0..1). -> [s]
    Berlaku untuk LAPISAN YANG BERCAMPUR baik — bukan air dalam di bawah ambang."""
    return V * T / ((1.0 - b) * P)


def section_velocity(P, Ac, T):
    """Amplitudo kecepatan pasut melalui penampang Ac jika aliran sinusoidal:
    P = Ac*U*T/pi  ->  U = pi*P/(Ac*T)   [m/s]"""
    return np.pi * P / (Ac * T)


# ---------- T3: mixing ----------
def simpson_hunter(h, U):
    """log10(h/U^3), h [m], U amplitudo arus pasut [m/s] (SI).
    Nilai kecil -> tercampur; besar -> dapat berstratifikasi.
    Ambang batas literatur ~2.7 (SI); tergantung definisi U — sebutkan di laporan."""
    return np.log10(h / U ** 3)


def density(T, S, z, lat=-3.7, lon=128.1):
    """Densitas in-situ-potensial (sigma0 + 1000) memakai TEOS-10 (gsw)."""
    import gsw
    p = gsw.p_from_z(-np.abs(z), lat)
    SA = gsw.SA_from_SP(S, p, lon, lat)
    CT = gsw.CT_from_pt(SA, T)
    return gsw.sigma0(SA, CT) + 1000.0


def buoyancy_freq2(rho, z, rho0=1025.0):
    """N^2 = -(g/rho0) d rho/dz, z positif ke bawah diubah: z kedalaman (m, positif)."""
    z = np.asarray(z, float)
    return (G / rho0) * np.gradient(rho, z)  # rho naik ke bawah -> N2 > 0


def thermocline_depth(T, z):
    """Kedalaman gradien suhu maksimum (|dT/dz| maks)."""
    dTdz = np.gradient(np.asarray(T, float), np.asarray(z, float))
    return float(z[int(np.nanargmax(-dTdz))])


def interp_at(z, x, z0):
    return float(np.interp(z0, z, x))


# ---------- B2: pengolahan deret waktu ----------
def godin(x):
    """Filter Godin (rata-rata bergerak 24-24-25 jam) untuk data per jam -> sinyal lolos-rendah
    (periode > ~2 hari). Nilai tepi diisi NaN."""
    x = np.asarray(x, float)

    def ma(a, n):
        k = np.ones(n) / n
        out = np.convolve(np.nan_to_num(a), k, mode="same")
        cnt = np.convolve(~np.isnan(a), k, mode="same")
        out = np.where(cnt > 0.9, out / np.where(cnt == 0, 1, cnt), np.nan)
        return out

    y = ma(ma(ma(x, 24), 24), 25)
    y[:36] = np.nan
    y[-36:] = np.nan
    return y


def despike(resid, nsig=5.0):
    """Tandai spike pada RESIDU (observasi - prediksi harmonik awal):
    |resid - median bergerak 25 jam| > nsig * 1.4826 * MAD global."""
    import pandas as pd
    s = pd.Series(np.asarray(resid, float))
    dev = s - s.rolling(25, center=True, min_periods=5).median()
    mad = 1.4826 * np.nanmedian(np.abs(dev))
    return (dev.abs() > nsig * max(mad, 0.005)).values


def spectrum(x, dt_h=1.0, nperseg=24 * 60):
    """Spektrum Welch (cpd). Gap diisi interpolasi linear sebelum dihitung."""
    from scipy.signal import welch
    x = np.asarray(x, float)
    idx = np.arange(len(x))
    ok = ~np.isnan(x)
    x = np.interp(idx, idx[ok], x[ok])
    f, p = welch(x - x.mean(), fs=24.0 / dt_h, nperseg=min(nperseg, len(x)))
    return f, p  # f dalam siklus/hari, p dalam m^2/cpd


def lagcorr(x, y, maxlag):
    """Korelasi silang r(lag) = corr(x(t), y(t+lag)). Lag positif: x mendahului y."""
    x = np.asarray(x, float); y = np.asarray(y, float)
    lags = np.arange(-maxlag, maxlag + 1)
    r = []
    for L in lags:
        if L >= 0:
            a, b = x[:len(x) - L], y[L:]
        else:
            a, b = x[-L:], y[:len(y) + L]
        ok = ~(np.isnan(a) | np.isnan(b))
        r.append(np.corrcoef(a[ok], b[ok])[0, 1] if ok.sum() > 10 else np.nan)
    return lags, np.array(r)
