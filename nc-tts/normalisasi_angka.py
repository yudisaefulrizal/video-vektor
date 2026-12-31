import re

_SATUAN = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan"]

_EJA_HURUF = {
    "A": "a", "B": "be", "C": "ce", "D": "de", "E": "e",
    "F": "ef", "G": "ge", "H": "ha", "I": "i", "J": "je",
    "K": "ka", "L": "el", "M": "em", "N": "en", "O": "o",
    "P": "pe", "Q": "ki", "R": "er", "S": "es", "T": "te",
    "U": "u", "V": "ve", "W": "we", "X": "eks", "Y": "ye",
    "Z": "zet",
}

# Akronim / kata umum kapital yang lazim dibaca sebagai kata (bukan dieja per huruf).
_AKRONIM_KATA = {
    "ASEAN", "BAPETEN", "BOR", "BPOM", "CART", "CIBEST", "CRISPR",
    "HAM", "KEMENKEU", "LED", "LIGO", "MAS", "NASA", "NATO",
    "PIN", "RAM", "ROM", "SIM", "UNESCO",
}

# Singkatan khusus yang lebih lazim dibaca utuh atau dengan pelafalan khusus.
_SINGKATAN_KHUSUS = {
    "CEO": "si i o",
    "KH": "kiai haji",
    "KM": "kilometer",
    "RP": "rupiah",
}

_ROMAN_RE = re.compile(
    r"^(?=.)M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$"
)
_ROMAN_VAL = {"I": 1, "V": 5, "X": 10, "L": 50, "C": 100, "D": 500, "M": 1000}
_ROMAN_CTX_PREFIX = re.compile(
    r"\b(bab|pasal|ayat|jilid|bagian|tingkat|kelas|perang\s+dunia|paus|raja|sultan|"
    r"pangeran|ratu|kaisar|abad|tahap|fase|gelombang|semester|triwulan|kuartal|"
    r"generasi|seri|edisi|volume|vol\.?|versi)\s+$",
    re.IGNORECASE,
)
_ROMAN_AMBIGUOUS = {"CD", "XL", "DC", "CM", "MD", "DM", "LD", "LC", "DI", "LI", "MI", "CI"}


def romawi_ke_int(s: str) -> int | None:
    if not s or not _ROMAN_RE.match(s):
        return None
    total = 0
    prev = 0
    for ch in reversed(s):
        v = _ROMAN_VAL[ch]
        if v < prev:
            total -= v
        else:
            total += v
            prev = v
    return total if total > 0 else None


def normalisasi_romawi(teks: str) -> str:
    """Konversi angka Romawi (II, III, IV, VIII, XXI, atau 1 huruf dengan konteks) ke kata angka Indonesia."""
    if not teks:
        return teks

    def _rep(m):
        w = m.group(0)
        start = m.start()
        has_ctx = bool(_ROMAN_CTX_PREFIX.search(teks[:start]))
        if len(w) == 1:
            if not has_ctx:
                return w
        elif w in _ROMAN_AMBIGUOUS and not has_ctx:
            return w
        val = romawi_ke_int(w)
        if val is None or val > 3999:
            return w
        return angka_ke_kata(val)

    return re.sub(r"\b[IVXLCDM]+\b", _rep, teks)


def eja_singkatan_kapital(teks: str) -> str:
    """Eja kata huruf besar semua (2-5 huruf) sebagai singkatan bahasa Indonesia."""
    if not teks or not any(c.islower() for c in teks):
        return teks

    def _rep(m):
        w = m.group(0)
        if w in _SINGKATAN_KHUSUS:
            return _SINGKATAN_KHUSUS[w]
        if w in _AKRONIM_KATA or _ROMAN_RE.match(w):
            return w
        return " ".join(_EJA_HURUF[c] for c in w)

    return re.sub(r"\b[A-Z]{2,5}\b", _rep, teks)


def angka_ke_kata(n: int) -> str:
    if n < 0:
        return "minus " + angka_ke_kata(-n)
    if n == 0:
        return "nol"
    if n < 10:
        return _SATUAN[n]
    if n == 10:
        return "sepuluh"
    if n == 11:
        return "sebelas"
    if n < 20:
        return _SATUAN[n - 10] + " belas"
    if n < 100:
        p, s = divmod(n, 10)
        return _SATUAN[p] + " puluh" + ("" if s == 0 else " " + _SATUAN[s])
    if n < 200:
        r = n - 100
        return "seratus" + ("" if r == 0 else " " + angka_ke_kata(r))
    if n < 1000:
        h, r = divmod(n, 100)
        return _SATUAN[h] + " ratus" + ("" if r == 0 else " " + angka_ke_kata(r))
    if n < 2000:
        r = n - 1000
        return "seribu" + ("" if r == 0 else " " + angka_ke_kata(r))
    if n < 1_000_000:
        rb, r = divmod(n, 1000)
        return angka_ke_kata(rb) + " ribu" + ("" if r == 0 else " " + angka_ke_kata(r))
    if n < 1_000_000_000:
        jt, r = divmod(n, 1_000_000)
        return angka_ke_kata(jt) + " juta" + ("" if r == 0 else " " + angka_ke_kata(r))
    if n < 1_000_000_000_000:
        ml, r = divmod(n, 1_000_000_000)
        return angka_ke_kata(ml) + " miliar" + ("" if r == 0 else " " + angka_ke_kata(r))
    tr, r = divmod(n, 1_000_000_000_000)
    return angka_ke_kata(tr) + " triliun" + ("" if r == 0 else " " + angka_ke_kata(r))


def _desimal_ke_kata(kiri_str: str, kanan_str: str) -> str:
    kiri = angka_ke_kata(int(kiri_str.replace(".", "")))
    if len(kanan_str) == 1 or kanan_str.startswith("0"):
        kanan = " ".join("nol" if d == "0" else _SATUAN[int(d)] for d in kanan_str)
    else:
        kanan = angka_ke_kata(int(kanan_str))
    return f"{kiri} koma {kanan}"


def normalisasi_angka(teks: str, eja_singkatan: bool = True) -> str:
    """Konversi pola numerik Indonesia (jam, Rp, desimal/%, ordinal, ribuan) dan singkatan kapital ke kata tertulis."""
    if not teks:
        return teks

    def _rep_jam(m):
        prefix, jj, mm = m.group(1) or "", int(m.group(2)), int(m.group(3))
        if jj > 23 or mm > 59:
            return m.group(0)
        jh = angka_ke_kata(jj)
        if mm == 0:
            return f"{prefix}{jh}"
        return f"{prefix}{jh} lewat {angka_ke_kata(mm)} menit"

    teks = re.sub(r"\b((?:pukul|jam)\s+)(\d{1,2})[.:](\d{2})\b", _rep_jam, teks, flags=re.IGNORECASE)
    teks = re.sub(r"\b(\d{1,2}):(\d{2})\b", lambda m: _rep_jam(re.match(r"()(\d{1,2}):(\d{2})", m.group(0))), teks)

    def _rep_rp_skala(m):
        num_s, skala = m.group(1), m.group(2).lower()
        if "," in num_s or ("." in num_s and len(num_s.split(".")[-1]) != 3):
            kiri, kanan = num_s.replace(".", ",").split(",", 1)
            return f"{_desimal_ke_kata(kiri, kanan)} {skala} rupiah"
        return f"{angka_ke_kata(int(num_s.replace('.', '')))} {skala} rupiah"

    teks = re.sub(
        r"\bRp\.?\s*(\d+(?:[.,]\d+)?)\s+(ribu|juta|miliar|triliun)\b",
        _rep_rp_skala, teks, flags=re.IGNORECASE
    )
    teks = re.sub(
        r"\bRp\.?\s*(\d{1,3}(?:\.\d{3})+|\d+)\b",
        lambda m: f"{angka_ke_kata(int(m.group(1).replace('.', '')))} rupiah",
        teks, flags=re.IGNORECASE
    )

    def _rep_ord(m):
        n = int(m.group(1))
        return "kesatu" if n == 1 else f"ke-{angka_ke_kata(n)}"

    teks = re.sub(r"\bke-(\d+)\b", _rep_ord, teks, flags=re.IGNORECASE)

    teks = re.sub(
        r"\b(\d{1,3}(?:\.\d{3})+|\d+),(\d+)\b",
        lambda m: _desimal_ke_kata(m.group(1), m.group(2)),
        teks
    )

    teks = re.sub(r"\s*%", " persen", teks)

    teks = re.sub(
        r"\b(\d{1,3}(?:\.\d{3})+)\b",
        lambda m: angka_ke_kata(int(m.group(1).replace(".", ""))),
        teks
    )
    teks = re.sub(r"\b(\d+)\b", lambda m: angka_ke_kata(int(m.group(1))), teks)

    teks = normalisasi_romawi(teks)

    if eja_singkatan:
        teks = eja_singkatan_kapital(teks)

    return re.sub(r"\s{2,}", " ", teks).strip()


_ABBR_NO_SPLIT = {
    "dr", "prof", "ir", "jl", "jln", "no", "h", "hj", "rp", "vol", "hal",
    "st", "mr", "mrs", "ms", "s.h", "s.kom", "m.sc", "ph.d",
}
_ABBR_SOFT_SPLIT = {"dll", "dsb", "dkk"}


def _should_skip_period(segment: str, next_char: str = "") -> bool:
    """True jika titik di akhir segment adalah singkatan/gelar/inisial, bukan akhir kalimat."""
    s = segment.rstrip("\"'”’)]")
    if not s.endswith("."):
        return False
    core = s[:-1]
    m = re.search(r"([A-Za-z][A-Za-z.]*)$", core)
    if not m:
        return False
    tok = m.group(1)
    tl = tok.lower()
    if tl in _ABBR_NO_SPLIT:
        return True
    if tl in _ABBR_SOFT_SPLIT:
        # Jika diikuti huruf kapital (mis. "dll. Ia datang"), tetap pecah sebagai akhir kalimat
        return not next_char.isupper()
    # Inisial huruf tunggal (mis. "A.", "B.") atau pola "D.C." / "S.H."
    if len(tok) == 1 and tok.isalpha():
        return True
    if "." in tok and all(len(part) <= 3 for part in tok.split(".") if part):
        return True
    return False


def pecah_kalimat(teks: str) -> list[tuple[str, bool]]:
    """Pecah teks panjang menjadi daftar (kalimat, akhir_paragraf).

    Aman terhadap titik angka (150.000, 08.30), gelar (Dr., Prof., Jl., No.),
    singkatan umum (dll., dsb., dkk.), dan inisial bertitik (A., D.C.).
    """
    if not teks or not teks.strip():
        return []

    paragraphs = [p.strip() for p in re.split(r"\r?\n+", teks.strip()) if p.strip()]
    results: list[tuple[str, bool]] = []

    for p_idx, para in enumerate(paragraphs):
        para = re.sub(r"\s+", " ", para).strip()
        sents: list[str] = []
        start = 0
        n = len(para)
        i = 0
        while i < n:
            ch = para[i]
            if ch in ".!?…":
                # Lewati titik di antara dua digit (150.000, 08.30, 3.14)
                if ch == "." and i > 0 and i + 1 < n and para[i - 1].isdigit() and para[i + 1].isdigit():
                    i += 1
                    continue
                # Majukan melewati deretan tanda baca akhir + kutip/kurung penutup
                end = i + 1
                while end < n and para[end] in ".!?…\"'”’)]":
                    end += 1
                # Hanya pecah jika diikuti spasi atau akhir paragraf
                if end == n or para[end].isspace():
                    cand = para[start:end].strip()
                    next_nonspace = para[end:].lstrip()
                    next_ch = next_nonspace[0] if next_nonspace else ""
                    if end < n and ch == "." and _should_skip_period(cand, next_ch):
                        i = end
                        continue
                    if cand:
                        sents.append(cand)
                    start = end
                    i = end
                    continue
            i += 1

        tail = para[start:].strip()
        if tail:
            sents.append(tail)

        for s_idx, s in enumerate(sents):
            is_para_end = (s_idx == len(sents) - 1) and (p_idx < len(paragraphs) - 1)
            results.append((s, is_para_end))

    return results
