// Mencari kandidat foto dan video. Tidak memasang apa pun; pengguna yang memilih.
import path from 'node:path';
import {ambil, denganSementara, unduh} from './bantu.mjs';
import {simpanAset} from './simpan-aset.mjs';

const polos = (html = '') => html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

async function wikimedia(kata, jenis) {
  const q = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrlimit: '12',
    gsrsearch: `${kata} filetype:${jenis === 'video' ? 'video' : 'bitmap'}`,
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: jenis === 'video' ? '480' : '1920',
  });
  const data = await (await ambil(`https://commons.wikimedia.org/w/api.php?${q}`)).json();
  return Object.values(data.query?.pages ?? {}).sort((a, b) => a.index - b.index).map((p) => {
    const info = p.imageinfo[0];
    const meta = info.extmetadata ?? {};
    return {
      judul: p.title.replace(/^File:/, ''), penyedia: 'Wikimedia Commons',
      pratinjau: info.thumburl, unduhan: jenis === 'video' ? info.url : info.thumburl ?? info.url,
      lebar: info.width, tinggi: info.height, sumber: info.descriptionurl,
      kredit: [polos(meta.Artist?.value).slice(0, 60), meta.LicenseShortName?.value, 'Wikimedia Commons'].filter(Boolean).join(' / '),
    };
  });
}

async function pexels(kata, jenis) {
  const kunci = process.env.PEXELS_API_KEY;
  if (!kunci) return [];
  const alamat = jenis === 'video' ? 'https://api.pexels.com/videos/search' : 'https://api.pexels.com/v1/search';
  const data = await (await ambil(`${alamat}?${new URLSearchParams({query: kata, per_page: '12'})}`, {Authorization: kunci})).json();
  return (data.videos ?? data.photos ?? []).map((x) => {
    const berkas = x.video_files?.filter((f) => f.file_type === 'video/mp4' && f.width <= 1920).sort((a, b) => b.width - a.width)[0];
    const nama = x.user?.name ?? x.photographer;
    return {
      judul: x.alt || `Pexels ${x.id}`, penyedia: 'Pexels', pratinjau: x.image ?? x.src.medium,
      unduhan: jenis === 'video' ? berkas?.link : x.src.large2x, lebar: x.width, tinggi: x.height, sumber: x.url,
      kredit: `${nama} / Pexels`,
    };
  }).filter((k) => k.unduhan);
}

async function pixabay(kata, jenis) {
  const kunci = process.env.PIXABAY_API_KEY;
  if (!kunci) return [];
  const alamat = jenis === 'video' ? 'https://pixabay.com/api/videos/' : 'https://pixabay.com/api/';
  const data = await (await ambil(`${alamat}?${new URLSearchParams({key: kunci, q: kata, per_page: '12'})}`)).json();
  return (data.hits ?? []).map((x) => {
    const v = x.videos?.large?.url ? x.videos.large : x.videos?.medium;
    return {
      judul: x.tags, penyedia: 'Pixabay', pratinjau: v?.thumbnail ?? x.webformatURL,
      unduhan: v?.url ?? x.largeImageURL, lebar: v?.width ?? x.imageWidth, tinggi: v?.height ?? x.imageHeight,
      sumber: x.pageURL, kredit: `${x.user} / Pixabay`,
    };
  });
}

export async function cari(kata, jenis = 'foto') {
  if (!kata?.trim()) throw new Error('Kata kunci kosong.');
  const hasil = await Promise.allSettled([wikimedia(kata, jenis), pexels(kata, jenis), pixabay(kata, jenis)]);
  const kandidat = hasil.flatMap((h) => (h.status === 'fulfilled' ? h.value : []));
  const galat = hasil.filter((h) => h.status === 'rejected').map((h) => h.reason.message);
  if (!kandidat.length && galat.length) throw new Error(galat.join(' '));
  return kandidat;
}

export async function pakaiKandidat(id, kandidat, {dir} = {}) {
  const ext = path.extname(new URL(kandidat.unduhan).pathname).toLowerCase() || '.jpg';
  return denganSementara(async (tmp) => {
    // Wikimedia juga memakai .ogv; diubah ke mp4 agar bisa diputar Remotion.
    const mentah = path.join(tmp, `unduhan${ext}`);
    await unduh(kandidat.unduhan, mentah);
    let file = mentah;
    if (ext === '.ogv' || ext === '.ogg') {
      const {potong} = await import('./potong-video.mjs');
      file = await potong(mentah, path.join(tmp, 'ubah.mp4'));
    }
    return simpanAset(id, file, {sumber: kandidat.sumber, kredit: kandidat.kredit, ...(dir && {dir})});
  });
}
