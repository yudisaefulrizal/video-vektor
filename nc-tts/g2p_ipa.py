"""Frontend G2P Indonesia + kata sisipan Inggris -> satu urutan simbol bunyi IPA."""

import json
import re
from pathlib import Path

from normalisasi_angka import _AKRONIM_KATA, normalisasi_angka

ROOT = Path(__file__).resolve().parent
EN_DICT_PATH = ROOT / "assets" / "en_ipa_dict.json"
if not EN_DICT_PATH.is_file():
    EN_DICT_PATH = ROOT / "en_ipa_dict.json"

_EN_IPA: dict[str, str] | None = None


def _get_en_dict() -> dict[str, str]:
    global _EN_IPA
    if _EN_IPA is None:
        if EN_DICT_PATH.is_file():
            _EN_IPA = json.loads(EN_DICT_PATH.read_text(encoding="utf-8"))
        else:
            _EN_IPA = {}
    return _EN_IPA


# Ejaan IPA huruf baku Indonesia (selalu pakai /e/ taling, bukan /ə/ pepet!)
_EJA_HURUF_IPA = {
    "A": "a", "B": "be", "C": "ʧe", "D": "de", "E": "e",
    "F": "ef", "G": "ge", "H": "ha", "I": "i", "J": "ʤe",
    "K": "ka", "L": "el", "M": "em", "N": "en", "O": "o",
    "P": "pe", "Q": "ki", "R": "er", "S": "es", "T": "te",
    "U": "u", "V": "ve", "W": "we", "X": "eks", "Y": "je",
    "Z": "zet",
}

_SINGKATAN_IPA_KHUSUS = {
    "CEO": "si i o",
    "KH": "kiai haʤi",
    "KM": "kilometər",
    "RP": "rupiah",
    "G2P": "ge dua pe",
    "H2O": "ha dua o",
    "CO2": "ʧe o dua",
}

_DIGIT_IPA = {
    "0": "nol", "1": "satu", "2": "dua", "3": "tiga", "4": "əmpat",
    "5": "lima", "6": "ənam", "7": "tuʤuh", "8": "dəlapan", "9": "səmbilan",
}

_ACCENT_MAP = str.maketrans({
    "é": "e", "è": "e", "ê": "e", "ệ": "e", "ë": "e", "ē": "e",
    "á": "a", "à": "a", "ä": "a", "å": "a", "ā": "a", "â": "a",
    "ó": "o", "ò": "o", "ö": "o", "ø": "o", "ō": "o", "ő": "o", "ô": "o",
    "í": "i", "ì": "i", "ï": "i", "ī": "i", "İ": "i", "î": "i",
    "ú": "u", "ù": "u", "ü": "u", "ū": "u", "û": "u",
    "ñ": "n", "ń": "n",
    "ç": "c", "č": "c", "ć": "c",
    "š": "s", "ş": "s",
    "ł": "l", "đ": "d", "Đ": "d",
    "μ": "m",
})

# Daftar kata Indonesia dengan 'e' taling (/e/) terkurasi
_E_TALING_ROOTS = {
    "sate", "meja", "merah", "leher", "bebek", "nenek", "kakek", "enak", "ekor",
    "bebas", "cetak", "dewa", "desa", "beda", "bela", "hebat", "hemat", "hewan",
    "heran", "rekan", "rela", "resep", "sehat", "sepeda", "teknik", "teknologi",
    "teks", "tema", "tembok", "tempo", "tenis", "teori", "teras", "teror", "tes",
    "tewas", "era", "eropa", "es", "etika", "etnis", "efek", "ekonomi", "ekspor",
    "ekstra", "elemen", "elit", "emosi", "energi", "estetika", "evaluasi", "evolusi",
    "ide", "kode", "mode", "metode", "periode", "episode", "fase", "rute", "pesta",
    "pendek", "pena", "perak", "medan", "media", "medis", "mega", "mei", "mekanik",
    "mekanisme", "mental", "menu", "merek", "mereka", "meter", "metro", "mewah",
    "netral", "neraca", "bendera", "bensin", "benteng", "beres", "besok", "beton",
    "cek", "cerah", "cerdas", "debat", "dedikasi", "defisit", "definisi", "dekade",
    "dekorasi", "delegasi", "demokrasi", "demo", "demonstrasi", "denda", "depresi",
    "deret", "desain", "desember", "desimal", "detail", "deteksi", "dewan", "dewasa",
    "februari", "federal", "fenomena", "festival", "generasi", "genetik", "geografi",
    "geologi", "geser", "jendela", "jenderal", "jenius", "jerman", "kedai", "keju",
    "kemah", "kera", "kereta", "lebar", "legal", "legenda", "lemari", "lensa",
    "lereng", "lezat", "sore", "kafe", "boleh", "oleh", "jelek", "korek", "proyek",
    "objek", "subjek", "aspek", "kompleks", "indeks", "konteks", "seleksi", "koleksi",
    "koneksi", "proteksi", "koreksi", "proyeksi", "infeksi", "inspeksi", "reaksi",
    "redaksi", "referensi", "preferensi", "konferensi", "interferensi", "efisiensi",
    "konsistensi", "kompetensi", "potensi", "eksistensi", "esensi", "frekuensi",
    "konsekuensi", "tren", "keren", "modern", "sistem", "ekstrem", "skema", "dilema",
    "arena", "antena", "senat", "paket", "target", "dompet", "jaket", "roket", "tiket",
    "loket", "piket", "kaset", "aset", "riset", "omzet", "monyet", "boneka", "merdeka",
    "selera", "kamera", "opera", "baterai", "kemeja", "gereja", "kare", "lele", "pele",
    "tempe", "tape", "jahe", "cabe", "pecel", "ketek", "becek", "gesek", "berek",
    "kerek", "gerek", "seret", "karet", "maret", "baret", "deres", "stres", "pres",
    "ekspres", "akses", "sukses", "proses", "hektare", "meter", "liter", "persen",
    "maret", "april", "desember", "september", "november", "oktober", "selera",
    "berbeda", "terbebas", "dicetak", "mencetak", "pencetakan", "kesehatan", "berbeda",
    "kepercayaan", "sebeda", "memerah", "kemeja", "sepeda", "tekan", "pengetahuan",
    "pendek", "melebar", "perbedaan", "membedakan", "beresiko", "risiko", "edukasi",
    "ekspresi", "eksekutif", "eksperimen", "eksplisit", "eksplorasi", "ekspor",
    "ekstensi", "elektronik", "elektrik", "elegan", "emisi", "empati", "ensi",
    "entitas", "enzim", "eror", "esai", "esensial", "etis", "etanol", "euphoria",
    "euro", "event", "evolusi", "generik", "geometri", "hemat", "herbal", "heroik",
    "hewan", "identitas", "identik", "ideologi", "impresi", "independen", "indonesia",
    "interaksi", "internal", "internasional", "internet", "intervensi", "investasi",
    "investor", "kader", "kalender", "karakter", "kategori", "keterampilan",
    "klaster", "klien", "komet", "komedi", "komentar", "komersial", "kompetisi",
    "komponen", "kompresi", "konsep", "konsensus", "konser", "konservatif",
    "konsumen", "konten", "konvensi", "kredit", "kreatif", "kreativitas", "legitimasi",
    "lentera", "lisensi", "logis", "magnet", "majelis", "manajemen", "manajer",
    "materi", "media", "medis", "memori", "mendekati", "mengelola", "mengecek",
    "mengedit", "mengevaluasi", "menggeser", "menyelenggarakan", "meta", "metrik",
    "mikrometer", "milenium", "mineral", "model", "modem", "moderasi", "moderator",
    "moneter", "momen", "museum", "negatif", "negosiasi", "nelayan", "negeri",
    "neraca", "netralitas", "nuklir", "numerik", "obsedi", "oksigen", "operasi",
    "operasional", "operator", "optimis", "orkestra", "panel", "paralel", "parameter",
    "parlemen", "partikel", "pasien", "pedoman", "pemeriksaan", "pemodelan", "peneliti",
    "penelitian", "pengeditan", "pengelolaan", "pengemudi", "perencanaan", "performa",
    "perhelatan", "perilaku", "peristiwa", "permanen", "persentase", "persepsi",
    "persis", "perspektif", "pesisir", "pesta", "planet", "polemik", "populer",
    "posisi", "postur", "potensial", "prediksi", "preferensi", "premium", "presentasi",
    "presiden", "prestasi", "prinsip", "prioritas", "prosedur", "profesi",
    "profesional", "profil", "progres", "promosi", "proporsi", "proposisi", "prospek",
    "protes", "protokol", "prototipe", "provinsi", "publikasi", "radar", "reaktor",
    "realistis", "realitas", "referendum", "refleksi", "reformasi", "regresi",
    "regulasi", "rekening", "rekomendasi", "rekor", "relatif", "relasi", "relevan",
    "religi", "rencana", "rentang", "reputasi", "rerata", "reservasi", "resesi",
    "resolusi", "resonansi", "respon", "respons", "responsif", "restoran", "retorika",
    "revisi", "revolusi", "riset", "saham", "satelit", "segmen", "sektor", "sekuens",
    "semester", "semen", "seminar", "sensasi", "sensitif", "sensor", "sentimen",
    "sentral", "sepak", "seremoni", "serial", "series", "serius", "server", "servis",
    "sesi", "sinyal", "sintesis", "skenario", "spesialis", "spesifik", "spesifikasi",
    "spesies", "spektrum", "stabil", "stempel", "stereo", "strategi", "strategis",
    "struktur", "studi", "stasiun", "suplemen", "survei", "tabel", "tablet", "teknisi",
    "telepon", "televisi", "temperatur", "tendensi", "tensi", "teorema", "teoretis",
    "terminal", "terapi", "terkoneksi", "terseleksi", "terterap", "tesis", "tekstur",
    "toleransi", "tragedi", "transisi", "transparan", "tren", "tuberkulosis",
    "universal", "universitas", "urgensi", "valid", "validasi", "variabel", "vektor",
    "ventilasi", "versi", "vertikal", "veteran", "video", "vokal", "volume", "wajib",
    "swedia", "modal", "basis", "kontras", "format", "status", "margin", "mode",
    "laptop", "filter",
}

# Pengecualian pepet (/ə/) yang mengalahkan pola sufiks -e/-ek/-et/-el/-en/-em/-er/-es/-eh
_E_PEPET_EXCEPTIONS = {
    "kertas", "keras", "deras", "gelas", "kelas", "jelas", "lepas", "pedas", "beras",
    "bekas", "lemas", "cemas", "kemas", "emas", "tegas", "cepat", "tepat", "dekat",
    "ketat", "lebat", "benar", "besar", "berat", "dengar", "segar", "getar", "gemar",
    "kejar", "kecil", "hasil", "ambil", "tampil", "wakil", "adil", "belum", "penuh",
    "tenang", "teman", "tempat", "tengah", "tentang", "tentu", "terus", "terima",
    "terlalu", "ternyata", "kerja", "keluar", "keluarga", "kembali", "kemarin",
    "kembang", "kemudian", "kenal", "kenapa", "kencang", "kendala", "kepala", "kering",
    "kesan", "ketika", "ketua", "lebih", "lelah", "lemah", "lemak", "lembaga", "lembar",
    "lembah", "lembut", "lengan", "lengkap", "letak", "letih", "cegah", "celah",
    "cerita", "cermat", "cermin", "debu", "denyut", "depan", "derajat", "derita",
    "detik", "gerak", "gerbang", "jenis", "jengkal", "jepang", "jernih", "kejam",
    "kesal", "benda", "bentuk", "negara", "negeri", "neraka", "petani", "pesan",
    "pesawat", "peserta", "perang", "peta", "mesin", "menteri", "pemerintah",
    "bekerja", "dengan", "menjadi", "kepada", "tetapi", "selalu", "seluruh", "semua",
    "sebelum", "setelah", "sedang", "seorang", "sebuah", "sekitar", "sementara",
    "sebagai", "seperti", "sehingga", "sesuai", "setiap", "sepanjang", "sebanyak",
    "sejumlah", "sebagian", "segera", "senang", "sedikit", "sederhana", "sering",
    "sekadar", "sekali", "sekarang", "semakin", "sempat", "selama", "selain",
    "serta", "sebut", "sebab", "segitiga", "telah", "terdapat", "terjadi", "terhadap",
    "termasuk", "tersebut", "terlihat", "terutama", "terkena", "tertentu", "terbukti",
    "terdiri", "terbuka", "terjaga", "terputus", "tercapai", "terasa", "terbaik",
    "terbaru", "terbesar", "terkecil", "tertinggi", "terendah", "terpanjang", "tercepat",
    "melalui", "melihat", "memiliki", "membuat", "membantu", "memberi", "memberikan",
    "menjaga", "mencapai", "mencari", "menerapkan", "menentukan", "mengapa", "mengetahui",
    "menggunakan", "mengikuti", "mengingat", "menghadapi", "menghasilkan", "mengurangi",
    "mengatur", "mengambil", "menulis", "menutup", "menunjuk", "menunjukkan", "menurut",
    "menyebut", "menyebutkan", "menyimpan", "menyampaikan", "menyusun", "mendapatkan",
    "mendukung", "menerima", "mencetak", "berarti", "berbagai", "berjalan", "berlangsung",
    "berbeda", "berkembang", "berkurang", "bertambah", "bersama", "bersikap", "berbahaya",
    "berharga", "berhasil", "berasal", "berada", "berikut", "berikutnya", "bersih",
    "perlu", "pernah", "pertama", "perkembangan", "perhatian", "perubahan", "perusahaan",
    "pertanyaan", "permintaan", "perjalanan", "perdagangan", "peraturan", "percobaan",
    "permainan", "perlindungan", "pergerakan", "perbuatan", "perkataan", "pernikahan",
    "perawatan", "perlakuan", "perbedaan", "pekerjaan", "pembahasan", "pembayaran",
    "pembangunan", "pembelajaran", "pemikiran", "pemilihan", "pemerintahan", "pendapat",
    "pendidikan", "penduduk", "pengaruh", "pengalaman", "pengembang", "pengembangan",
    "pengguna", "penggunaan", "pengeluaran", "pengaturan", "pengiriman", "pengetahuan",
    "penjelasan", "penjualan", "peningkatan", "penyebab", "penyimpanan", "keadaan",
    "keamanan", "kebaikan", "kebenaran", "kebutuhan", "keberadaan", "kecepatan",
    "kecerdasan", "kedatangan", "kedua", "kegiatan", "kehidupan", "kejelasan",
    "kekuatan", "kelemahan", "kemenangan", "kemampuan", "kemungkinan", "kenaikan",
    "kepadatan", "kepercayaan", "keputusan", "keragaman", "kerjasama", "kesalahan",
    "kesempatan", "kesepakatan", "kesulitan", "keterbatasan", "ketentuan", "ketika",
    "ketinggian", "keuntungan", "kewajiban", "jejak", "jelas", "jemput", "jenazah",
    "jepit", "jerami", "jeruk", "kebab", "kebun", "kecer", "keji", "kelap", "keliru",
    "kemudi", "kendi", "keping", "kerang", "kerbau", "kerikil", "keringat", "keriting",
    "ketam", "ketuk", "kewan", "lebah", "lebar", "lecut", "leher", "lekas", "lelap",
    "leluasa", "lemari", "lempar", "lendut", "lengket", "lengkungan", "lentar", "lepuh",
    "lesu", "lewat", "medali", "melati", "menang", "menara", "menantu", "mencong",
    "mentah", "mentimun", "merasa", "merdu", "merebus", "meriah", "meski", "meskipun",
    "nelayan", "nyenyak", "pedagang", "peduli", "pegang", "pegawai", "pejuang", "pekan",
    "pekat", "pelabuhan", "pelajar", "pelajaran", "pelaku", "pelan", "pelanggan",
    "pelatih", "peluang", "peluh", "peluk", "peluru", "pemadam", "pemasaran", "pembaca",
    "pembeli", "pemberian", "pembicara", "pembinaan", "pemuda", "penanda", "penanya",
    "pencari", "pencuri", "pendaftar", "pendekatan", "pendampingan", "pendengar",
    "penerbangan", "pengakuan", "pengamat", "pengampunan", "pengerjaan", "penghargaan",
    "penghasilan", "pengingat", "pengunjung", "pengumpulan", "penipu", "penipuan",
    "penonton", "penulis", "penyanyi", "penyakit", "penyebab", "penyedap", "penyusun",
    "penyu", "perahu", "peran", "perangkat", "perawat", "peraya", "perbaikan", "percaya",
    "perempuan", "pergi", "perhiasan", "perintah", "periode", "peristiwa", "perkakas",
    "perkara", "perkasa", "perkiraan", "perlengkapan", "permukaan", "persatuan",
    "persaingan", "persetujuan", "persiapan", "pertama", "pertandingan", "pertanian",
    "pertimbangan", "pertumbuhan", "pertunjukan", "perut", "pesisir", "peti", "petir",
    "petugas", "petunjuk", "rezeki", "remaja", "remuk", "rendah", "renang", "rendang",
    "rentan", "retak", "rubuh", "sebar", "sebelas", "seberang", "sebut", "sedang",
    "sedap", "sedekah", "sedih", "sedotan", "segenap", "segini", "segitu", "sehat",
    "sehingga", "sejuk", "sekali", "sekolah", "sekretaris", "selamat", "selatan",
    "selepas", "selesai", "selimut", "seluruh", "semangat", "semangka", "sembah",
    "sembilan", "sembuh", "sembunyi", "semenjak", "semesta", "semoga", "sempit",
    "sempurna", "semut", "sendiri", "sendok", "sengaja", "sengit", "sentuh", "sepatu",
    "sepi", "sepuluh", "seragam", "serah", "serambi", "serang", "serangga", "serat",
    "serba", "serbu", "serbuk", "sering", "serta", "seru", "sesak", "sesal", "sesat",
    "sesudah", "setan", "setara", "setia", "setuju", "setumpuk", "telinga", "teluk",
    "telur", "tembaga", "tembus", "temu", "tenaga", "tenggelam", "tenggat", "tengok",
    "tentara", "terang", "terbang", "terbit", "terik", "terjun", "ternak", "terompah",
    "tetangga", "tetap", "wajah", "wewenang", "berkelanjutan", "memerlukan",
    "memperhatikan", "mempertimbangkan", "menekankan", "menerapkan", "menyelamatkan",
    "menyelesaikan", "percepatan", "kesehatan", "keseimbangan", "kesenangan",
    "keseluruhan", "kesejahteraan", "ketegangan", "ketenangan", "ketelitian",
    "keterampilan", "ketidakhadiran", "ketidakpastian", "ketulusan", "penghormatan",
    "penyesalan", "penyelidikan", "pertahanan", "pertanggungjawaban", "peradaban",
    "kecerobohan", "kelembutan", "kepastian", "kesadaran", "kesaksian", "kesedihan",
    "kesehatan", "kesempurnaan", "kesetiaan", "ketegasan", "ketertarikan",
    "keterbukaan", "ketulusan", "ketidaksesuaian", "keberanian", "keberhasilan",
    "keberlangsungan", "keberagaman", "kedalaman", "kedekatan", "kedisiplinan",
    "kegelapan", "keindahan", "keinginan", "kejujuran", "kekerasan", "kekurangan",
    "kelangkaan", "kelayakan", "kelengkapan", "keluarga", "kemandirian", "kemiskinan",
    "kemudahan", "kemunduran", "kendaraan", "kenyamanan", "kepatuhan", "kepadatan",
    "kepedulian", "kepentingan", "kepercayaan", "kebutuhan", "keputusan", "keterlambatan",
    "keterbatasan", "kewaspadaan", "keseimbangan", "kekerabatan", "kesederhanaan",
    "kegembiraan", "kegelapan", "kegagalan", "kegelisahan", "kehangatan", "kehati",
    "kehilangan", "kehormatan", "kejahatan", "kejanggalan", "kejayaan", "kejadian",
    "kejelasan", "kejenuhan", "kekaguman", "kekalahan", "kekayaan", "kekecewaan",
    "kekecilan", "kekejaman", "kekeliruan", "kekeringan", "kekhawatiran", "kekinian",
    "kekosongan", "kekuatan", "kelalaian", "kelaparan", "kelahiran", "kelainan",
    "kelanjutan", "kelapangan", "kelarutan", "kelasahan", "kelaziman", "kelebihan",
    "kelelahan", "kelemahan", "kelesuan", "kelezatan", "kelihaian", "kelimpahan",
    "kelincahan", "kelolosan", "kelonggaran", "keluasan", "kelucuan", "kelugasan",
    "kelulusan", "keluwesan", "kemacetan", "kemahalan", "kemahiran", "kemajuan",
    "kemakmuran", "kemalasan", "kemandirian", "kemantapan", "kemarahan", "kematangan",
    "kematian", "kemegahan", "kemelut", "kemewahan", "kemiripan", "kemodernan",
    "kemunculan", "kemurnian", "kenakalan", "kenikmatan", "kental", "kentang",
    "kenyang", "kenyataan", "kepahitan", "kepala", "kepalsuan", "kepanikan", "kepastian",
    "kepatuhan", "kepekaan", "kepelikan", "kepemilikan", "kepemimpinan", "kepentingan",
    "keperdulian", "keperluan", "kepingin", "kepo", "keracunan", "keraguan", "kerajinan",
    "keramahan", "kerangka", "keranjang", "kerapatan", "kerasukan", "kerawanan",
    "keredupan", "kerepotan", "keresahan", "keretakan", "kericuhan", "kerinduan",
    "kerusakan", "kerumitan", "kerumunan", "kerusuhan", "kesabaran", "kesakitan",
    "kesalahan", "kesamaan", "kesamaran", "kesamping", "kesanggupan", "kesantunan",
    "kesatuan", "kesegaran", "kesegeraan", "keselamatan", "kesembronoan", "kesendirian",
    "kesengsaraan", "kesenjataan", "kesenjangan", "kesepian", "keseragaman", "keseriusan",
    "kesesuaian", "kesetaraan", "kesigapan", "kesimpulan", "kesinambungan", "kesombongan",
    "kesopanan", "kesukaran", "kesukaan", "kesuksesan", "kesulungan", "kesunyian",
    "kesuraman", "kesusahan", "kesucian", "kesyukuran", "ketabahan", "ketahanan",
    "ketajaman", "ketakutan", "ketampanan", "ketenangan", "ketentraman", "ketepatan",
    "keterasingan", "keteraturan", "keterbelakangan", "keterlibatan", "keterpaduan",
    "ketersediaan", "keterukuran", "ketetapan", "ketidaksamaan", "ketidakadilan",
    "ketidaktahuan", "ketidakstabilan", "ketimpangan", "ketipisan", "ketokohan",
    "ketrampilan", "keturunan", "ketus", "keutamaan", "keutuhan", "kewajaran",
    "kewibawaan", "kewirausahaan", "kezaliman",
    "ke", "se", "be", "me", "pe", "te",
}

_ID_PREFIXES = (
    "meny", "meng", "mem", "men", "me",
    "peny", "peng", "pem", "pen", "per", "pe",
    "ber", "be", "ter", "te", "ke", "se", "di",
)

_E_TALING_SUFFIX_RE = re.compile(r"(e|ek|et|el|en|em|er|es|eh)$")


def _indonesia_e_to_ipa(word: str) -> str:
    """Konversi huruf 'e' pada kata Indonesia menjadi 'ə' (pepet) atau 'e' (taling)."""
    if "e" not in word:
        return word
    if word in _E_TALING_ROOTS and word not in _E_PEPET_EXCEPTIONS:
        return word
    if word in _E_PEPET_EXCEPTIONS:
        return word.replace("e", "ə")

    # Cek prefix + root taling (contoh: ber-beda -> bərbeda)
    for pfx in _ID_PREFIXES:
        if word.startswith(pfx) and len(word) > len(pfx) + 2:
            rest = word[len(pfx):]
            if rest in _E_TALING_ROOTS and rest not in _E_PEPET_EXCEPTIONS:
                return pfx.replace("e", "ə") + rest

    # Pola sufiks produktif untuk e-taling hanya pada suku kata terakhir
    if _E_TALING_SUFFIX_RE.search(word):
        # Jaga e pada suku kata awal sebagai pepet kecuali memang kata 1 suku kata (cek, tes, es)
        last_e = word.rfind("e")
        if last_e == 0 or len(word) <= 4:
            return word
        return word[:last_e].replace("e", "ə") + word[last_e:]

    return word.replace("e", "ə")


def _indonesia_word_to_ipa(raw: str) -> str:
    w = raw.translate(_ACCENT_MAP).lower()
    w = re.sub(r"[^a-z]", "", w)
    if not w:
        return ""
    w = _indonesia_e_to_ipa(w)
    # Digraf Indonesia
    w = w.replace("ng", "ŋ")
    w = w.replace("ny", "ɲ")
    w = w.replace("sy", "ʃ")
    w = w.replace("kh", "x")
    # Huruf tunggal ke IPA
    w = w.replace("c", "ʧ").replace("j", "ʤ").replace("y", "j").replace("q", "k")
    # Diftong Indonesia (posisi akhir kata)
    if w.endswith("ai"):
        w = w[:-2] + "aɪ"
    elif w.endswith("au"):
        w = w[:-2] + "aʊ"
    elif w.endswith("oi"):
        w = w[:-2] + "ɔɪ"
    return w


def _spell_acronym_ipa(word: str) -> str:
    if word in _SINGKATAN_IPA_KHUSUS:
        return _SINGKATAN_IPA_KHUSUS[word]
    if word in _AKRONIM_KATA:
        return _indonesia_word_to_ipa(word)
    return " ".join(_EJA_HURUF_IPA[c] for c in word if c in _EJA_HURUF_IPA)


def _convert_core(core: str, has_lower: bool) -> str:
    if not core:
        return ""
    # Tangani simbol derajat yang menempel
    if "°" in core:
        parts = [p for p in core.split("°") if p]
        if len(parts) == 1:
            return _convert_core(parts[0], has_lower) + " dəraʤat"
        return " dəraʤat ".join(_convert_core(p, has_lower) for p in parts)
    # Token yang memuat titik/koma/titik-dua di tengah (contoh: No.dua, G.R.L., Dr.Rimbawan, Berkas:Courtyard)
    if "." in core or "," in core or ":" in core:
        out_parts = []
        for seg in re.split(r"([.,:])", core):
            if seg in (".", ",", ":"):
                out_parts.append(seg)
            elif seg.strip():
                out_parts.append(_convert_core(seg.strip(), has_lower))
        return "".join(out_parts)
    # Pisah em-dash / en-dash (contoh: PBB—padahal, Banach–Tarski)
    if "—" in core or "–" in core:
        out_parts = []
        for seg in re.split(r"([—–])", core):
            if seg in ("—", "–"):
                out_parts.append(seg)
            elif seg.strip():
                out_parts.append(_convert_core(seg.strip(), has_lower))
        return "".join(out_parts)
    # Kata bertanda hubung atau apostrof: fine-tuning, open-source, Chang'an, King's
    if "-" in core:
        parts = [p for p in core.split("-") if p]
        if parts:
            return " ".join(_convert_core(p, has_lower) for p in parts)
    if "'" in core or "’" in core:
        sub = re.sub(r"['’]s$", "s", core)
        if sub.lower() in _get_en_dict():
            return _get_en_dict()[sub.lower()]
        base = re.sub(r"['’]s$", "", core)
        if base.lower() in _get_en_dict():
            return _get_en_dict()[base.lower()] + "s"
        return _indonesia_word_to_ipa(core.replace("'", "").replace("’", ""))

    # Token campuran huruf + digit seperti G2P, H2O, M1
    if core in _SINGKATAN_IPA_KHUSUS:
        return _SINGKATAN_IPA_KHUSUS[core]
    if re.search(r"[A-Za-z]", core) and re.search(r"\d", core):
        out_t = []
        for ch in core:
            if ch.upper() in _EJA_HURUF_IPA:
                out_t.append(_EJA_HURUF_IPA[ch.upper()])
            elif ch in _DIGIT_IPA:
                out_t.append(_DIGIT_IPA[ch])
        return " ".join(out_t)

    # 1. Singkatan ALL-CAPS (2-5 huruf) dalam kalimat campur -> langsung ke IPA taling!
    if has_lower and re.fullmatch(r"[A-Z]{2,5}", core):
        return _spell_acronym_ipa(core)

    # 1b. Huruf kapital tunggal dalam konteks teknis (misal K—berapa, S P 500, ° C)
    if has_lower and re.fullmatch(r"[A-Z]", core):
        return _EJA_HURUF_IPA[core]

    # 2. Kata sisipan Inggris (kamus CMUdict yang sudah difilter bentrok Indonesia)
    en_dict = _get_en_dict()
    key = core.lower()
    if key in en_dict:
        return en_dict[key]
    key_ascii = key.translate(_ACCENT_MAP)
    if key_ascii in en_dict:
        return en_dict[key_ascii]

    # 3. Default: Bahasa Indonesia
    return _indonesia_word_to_ipa(core)


def text_to_ipa_words(teks: str, use_norm: bool = True) -> tuple[str, list[str], str]:
    """Konversi teks menjadi (ipa_full, ipa_words, teks_norm_latin).

    Invarian:
      - len(ipa_words) == len(teks_norm_latin.split())
      - ipa_full == " ".join(ipa_words)
    """
    if not teks or not teks.strip():
        return "", [], ""

    teks_norm = normalisasi_angka(teks, eja_singkatan=False) if use_norm else teks.strip()
    teks_norm = re.sub(r"\s+", " ", teks_norm).strip()
    raw_words = teks_norm.split()
    has_lower = any(c.islower() for c in teks_norm)

    _WORD_RE = re.compile(
        r"^([^A-Za-z0-9À-ÿĀ-ž\u1ea0-\u1ef9]*)"
        r"([A-Za-z0-9À-ÿĀ-ž\u1ea0-\u1ef9\-—–'’°.,:]+)"
        r"([^A-Za-z0-9À-ÿĀ-ž\u1ea0-\u1ef9]*)$"
    )
    ipa_words: list[str] = []
    for tok in raw_words:
        m = _WORD_RE.match(tok)
        if not m:
            clean = tok.translate(_ACCENT_MAP)
            ipa_words.append(clean)
            continue
        lead, core, trail = m.groups()
        core_ipa = _convert_core(core, has_lower)
        lead_c = re.sub(r"[^\"'‘’“”(\[]", "", lead)
        trail_c = re.sub(r"[^,.;:?!…\"'‘’“”)\]]", "", trail)
        combined = f"{lead_c}{core_ipa}{trail_c}"
        ipa_words.append(combined if combined else core_ipa)

    assert len(ipa_words) == len(raw_words)
    ipa_full = " ".join(ipa_words)
    return ipa_full, ipa_words, teks_norm


def text_to_ipa(teks: str, use_norm: bool = True) -> str:
    """Wrapper ringkas mengembalikan string IPA utuh."""
    ipa_full, _, _ = text_to_ipa_words(teks, use_norm=use_norm)
    return ipa_full


if __name__ == "__main__":
    samples = [
        'Saat ini jumlah pihak yang diamankan tim KPK ada 14 orang, terdiri dari Wali Kota Bekasi, beberapa orang ASN, dan pihak swasta," jelas dia.',
        "Di era modern ini, machine learning dipakai untuk memprediksi cuaca.",
        "Design antarmuka yang baik tidak hanya indah dilihat, tetapi juga mudah dipahami.",
        "Harga paket mulai Rp 150.000 pada pukul 08:30 dengan diskon 25%.",
        "Perang Dunia II berakhir pada tahun 1945, sedangkan S P 500 naik 0,4 persen.",
        "Saya makan sate di meja merah dekat kantor pemerintah.",
        "Rapat tim menggunakan open-source framework dan fine-tuning model GPU.",
    ]
    for s in samples:
        ipa, words, norm = text_to_ipa_words(s)
        print("RAW :", s)
        print("NORM:", norm)
        print("IPA :", ipa)
        print()
