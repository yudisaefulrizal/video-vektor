const paths = { play: '<path d="m8 5 11 7-11 7z"/>', calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 11h18"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 'arrow-right': '<path d="M5 12h14m-5-5 5 5-5 5"/>', folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', check: '<path d="m5 12 4 4L19 6"/>', x: '<path d="m6 6 12 12M6 18 18 6"/>', film: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 3v18M16 3v18M3 8h5M3 16h5M16 8h5M16 16h5"/>', spark: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z"/>', download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>', retry: '<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>' };
const icon = name => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] ?? paths.film}</svg>`;
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
document.querySelectorAll('[data-icon]').forEach(node => node.innerHTML = icon(node.dataset.icon)); $('clock-icon').innerHTML = icon('clock');
let state = null, view = 'studio', editingId = null, tableMarkup = '', progressMarkup = '', logsMarkup = '', controlId = null, toastTimer, youtubeLoaded = false, youtubeState = null, kontenChannelId = null, kontenData = null, kontenStylesMarkup = '', kontenSkillsMarkup = '', targetChannelId = null, targetData = null, jadwalData = null, jadwalLoading = false, stylesCatalogLoaded = false, stylePreviewsCtrl = null, gayaId = null, gayaDetailData = null, gayaPreviewCtrl = null, gayaMapCtrl = null, gayaExtraCtrls = [];
const labels = { queued: 'Menunggu', scheduled: 'Terjadwal', running: 'Berjalan', stopping: 'Menghentikan', stopped: 'Dihentikan', timed_out: 'Batas waktu tercapai', completed: 'Siap ditonton', failed: 'Perlu dilanjutkan', interrupted: 'Terhenti' };
const badge = (status, text) => `<span class="badge badge-${status}">${icon(status === 'completed' ? 'check' : status === 'scheduled' ? 'calendar' : status === 'running' ? 'play' : status === 'queued' ? 'clock' : 'info')}${esc(text ?? labels[status])}</span>`;
const media = (id, name, download = false) => `/media/${encodeURIComponent(id)}/${name}${download ? '?download=1' : ''}`;
const dateTime = value => new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value)) + ' WIB';
function wibFields(value) { const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value)).map(p => [p.type, p.value])); return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }; }
function scheduleISO(date, time) { if (!date || !time) throw new Error('Lengkapi tanggal dan jam mulai.'); const when = new Date(`${date}T${time}:00+07:00`); if (!Number.isFinite(when.getTime()) || when.getTime() <= Date.now()) throw new Error('Pilih jadwal setelah waktu sekarang.'); return when.toISOString(); }
function toast(message, error = false) { clearTimeout(toastTimer); $('toast').textContent = message; $('toast').classList.toggle('error', error); $('toast').hidden = false; toastTimer = setTimeout(() => $('toast').hidden = true, 5500); }
async function api(url, method = 'GET', data) { const response = await fetch(url, { method, headers: data === undefined ? {} : { 'Content-Type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data) }); let result; try { result = await response.json(); } catch { throw new Error('Server tidak dapat dihubungi.'); } if (!response.ok) throw new Error(result.error ?? 'Permintaan tidak berhasil.'); return result; }
function connection(online) { $('connection').className = `connection ${online ? '' : 'offline'}`; $('connection').innerHTML = `<span class="status-dot"></span><span>${online ? 'Layanan aktif' : 'Koneksi terputus'}</span>`; }
let agentReady = false;
const agentName = job => { const id = job?.progress?.agent ?? job?.agent ?? state?.defaultAgent; return state?.agents?.[id] ?? id ?? 'agen AI'; };
let stylesMarkup = '';
function renderStyles(next) { const select = $('style'), list = next.styles ?? []; const markup = list.map(s => `<option value="${esc(s.id)}" title="${esc(s.description)}">${esc(s.name)}</option>`).join(''); if (markup !== stylesMarkup) { const current = select.value; select.innerHTML = markup; select.value = list.some(s => s.id === current) ? current : (next.defaultStyle ?? list[0]?.id ?? ''); stylesMarkup = markup; const chosen = list.find(s => s.id === select.value); $('style-hint').textContent = chosen?.description || 'Gaya baru ditambahkan sebagai folder di styles/.'; } for (const id of ['konten-style', 'konten-import-style']) { const el = $(id); if (el && markup !== kontenStylesMarkup) { const c = el.value; el.innerHTML = markup; el.value = list.some(s => s.id === c) ? c : (next.defaultStyle ?? list[0]?.id ?? ''); } } kontenStylesMarkup = markup; }
let skillsMarkup = '';
function renderSkills(next) { const select = $('skill'), list = next.skills ?? []; const markup = list.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join(''); if (markup !== skillsMarkup) { const current = select.value; select.innerHTML = markup; select.value = list.some(s => s.id === current) ? current : (next.defaultSkill ?? list[0]?.id ?? ''); skillsMarkup = markup; } for (const id of ['konten-skill', 'konten-import-skill']) { const el = $(id); if (el && markup !== kontenSkillsMarkup) { const c = el.value; el.innerHTML = markup; el.value = list.some(s => s.id === c) ? c : (next.defaultSkill ?? list[0]?.id ?? ''); } } kontenSkillsMarkup = markup; }
function applyState(next) { state = next; if (!agentReady && next.defaultAgent) { $('agent').value = next.defaultAgent; if ($('konten-agent')) $('konten-agent').value = next.defaultAgent; if ($('konten-import-agent')) $('konten-import-agent').value = next.defaultAgent; agentReady = true; } renderStyles(next); renderSkills(next); render(); updateElapsed(); }
const deleteButton = (id, title) => id ? `<button type="button" class="row-action row-action-danger" data-remove-project="${esc(id)}" aria-label="Hapus proyek ${esc(title)}" title="Hapus proyek beserta seluruh berkasnya">Hapus</button>` : '';
const resumable = job => ['failed', 'interrupted', 'stopped', 'timed_out'].includes(job.state);
function renderProgress() {
  const active = state.active;
  if (active) {
    const p = active.progress, complete = p?.state === 'completed', step = p?.step ?? 0;
    const steps = p ? `<ol class="pipeline-steps">${state.steps.map((label, i) => { const done = complete || i + 1 < step, current = !complete && i + 1 === step; const frame = p.render, percent = frame?.total ? Math.round(frame.completed / frame.total * 100) : 0; return `<li class="pipeline-step ${done ? 'done' : current ? 'current' : ''}"><span class="step-dot">${done ? icon('check') : ''}</span><div class="step-body">${esc(label)}${current && i === 5 && frame ? `<div class="render-progress"><progress max="${frame.total}" value="${frame.completed}" aria-label="Progres render"></progress><span>${percent}%</span></div><p class="frame-count">${frame.completed.toLocaleString('id-ID')} / ${frame.total.toLocaleString('id-ID')} frame</p>` : ''}</div></li>`; }).join('')}</ol>` : `<p class="muted">Menunggu laporan proses${active.external ? ' di terminal' : ''}.</p>`;
    return `<div class="panel-heading"><h2 id="progress-heading">Sedang diproses</h2>${badge(active.state)}</div><h3 class="active-title">${esc(active.title)}</h3><div class="run-meta">${icon('clock')}<span data-elapsed="${esc(active.startedAt ?? p?.startedAt ?? '')}">Baru dimulai</span>${active.external ? '<span>· Dari terminal</span>' : ''}${active.progress?.agent || active.agent ? `<span>· ${esc(agentName(active))}</span>` : ''}${active.progress?.skillName ? `<span>· ${esc(active.progress.skillName)}</span>` : ''}${active.progress?.audioName ? `<span>· ${esc(active.progress.audioName)}</span>` : ''}${active.progress?.styleName ? `<span>· ${esc(active.progress.styleName)}</span>` : ''}${active.progress?.resolution || active.resolution ? `<span>· ${esc(active.progress?.resolution ?? active.resolution)}</span>` : ''}</div>${steps}<p class="activity-message">${icon('info')}<span>${esc(active.state === 'stopping' ? 'Menghentikan pekerjaan dan proses turunannya.' : p?.message ?? 'Menyiapkan proses. Status diperbarui otomatis.')}</span></p>`;
  }
  const latest = state.results[0], failed = [...state.jobs].reverse().find(j => resumable(j) && !state.jobs.some(other => other.projectId === j.projectId && ['queued', 'scheduled', 'running', 'stopping', 'completed'].includes(other.state) && other.createdAt > j.createdAt));
  return `<div class="panel-heading"><h2 id="progress-heading">Aktivitas pipeline</h2>${badge(failed ? failed.state : latest ? 'completed' : 'queued', failed ? labels[failed.state] : latest ? 'Semua beres' : 'Siap')}</div><div class="idle-state">${latest?.poster ? `<button class="idle-thumbnail" data-result="${esc(latest.id)}" aria-label="Putar ${esc(latest.title)}"><img src="${media(latest.id, 'poster.png')}" alt="Cuplikan video ${esc(latest.title)}"><span class="play-overlay"><span>${icon('play')}</span></span></button>` : `<div class="idle-icon">${icon('spark')}</div>`}<h3>${latest ? 'Cerita berikutnya dimulai di sini.' : 'Siap menghidupkan ide Anda.'}</h3><p>Belum ada proses berjalan. Masukkan tema untuk membuat video baru.</p>${latest ? `<div class="idle-latest">Hasil terbaru · <button data-result="${esc(latest.id)}">${esc(latest.title)}</button></div>` : ''}${failed ? `<div class="attention-card"><p>Proses “${esc(failed.title)}” terhenti. Naskah, audio, dan kode tetap tersedia. Render yang terhenti dimulai ulang.</p><div class="job-actions"><button class="row-action" data-retry="${failed.id}">${icon('retry')} Lanjutkan proses</button>${deleteButton(failed.projectId, failed.title)}</div><details class="error-detail"><summary>Detail</summary><p>${esc(failed.error)}</p></details></div>` : ''}</div><p class="activity-message">${icon('folder')}<span>Satu proyek menyimpan satu hasil final, beserta naskah dan audio.</span></p>`;
}
function renderControls() {
  const job = state.active, container = $('job-controls'); container.hidden = !job;
  if (!job) { container.innerHTML = ''; controlId = null; return; }
  if (controlId !== job.id) {
    controlId = job.id;
    container.innerHTML = `<form id="timeout-form" class="timeout-controls"><label for="active-timeout">Timeout (menit)</label><div class="control-row"><input id="active-timeout" type="number" min="0" step="any" required aria-describedby="active-timeout-hint"><button class="row-action" type="submit">Simpan</button><button class="button button-danger" type="button" data-stop="${esc(job.id)}">Stop</button>${deleteButton(job.projectId, job.title)}</div><p id="active-timeout-hint">0 = tanpa batas. Dihitung sejak pekerjaan dimulai.</p></form>`;
  }
  const input = $('active-timeout'); if (!input.dataset.dirty) input.value = (job.timeoutSeconds ?? 0) / 60;
  const button = container.querySelector('[data-stop]'); button.dataset.force = String(job.state === 'stopping'); button.textContent = job.state === 'stopping' ? 'Paksa Stop' : 'Stop';
}
function renderLogs() {
  const logs = state.active?.progress?.logs ?? [], container = $('session-log'); container.hidden = !state.active;
  const markup = logs.length ? logs.map(log => `<li><time>${esc(new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(log.at)))}</time><span>${esc(log.message)}</span></li>`).join('') : `<li><span>Menunggu aktivitas sesi ${esc(agentName(state.active))}…</span></li>`;
  $('session-log-heading').textContent = `Aktivitas sesi ${agentName(state.active)}`;
  if (markup !== logsMarkup) { const list = $('session-log-items'), follow = list.scrollTop + list.clientHeight >= list.scrollHeight - 24; list.innerHTML = markup; if (follow) list.scrollTop = list.scrollHeight; logsMarkup = markup; }
}
function projectCell(title, subline, id, poster) { return `<div class="project-cell">${poster ? `<img class="project-thumb" src="${media(id, 'poster.png')}" alt="" loading="lazy">` : `<span class="project-thumb project-placeholder">${icon('film')}</span>`}<div><div class="project-name">${esc(title)}</div><div class="project-subline">${esc(subline)}</div></div></div>`; }
function renderTable() {
  const jobs = state.jobs.filter(j => ['queued', 'scheduled', 'running', 'stopping', 'failed', 'interrupted', 'stopped', 'timed_out'].includes(j.state)).sort((a, b) => { if (['running', 'stopping'].includes(a.state)) return -1; if (['running', 'stopping'].includes(b.state)) return 1; return Date.parse(a.scheduledAt ?? a.createdAt) - Date.parse(b.scheduledAt ?? b.createdAt); });
  const results = view === 'jadwal' ? [] : state.results;
  const rows = (view === 'hasil' ? [] : jobs).map(job => {
    const action = ['scheduled', 'queued'].includes(job.state) ? `<button class="row-action" data-edit="${job.id}">Ubah jadwal</button>` : resumable(job) ? `<button class="row-action" data-retry="${job.id}">Lanjutkan</button>` : `<button class="row-action" data-stop="${job.id}" data-force="${job.state === 'stopping'}">${job.state === 'stopping' ? 'Paksa Stop' : 'Stop'}</button>`;
    return `<tr><td>${projectCell(job.title, job.kind === 'upgrade' ? 'Upgrade audio ElevenLabs' : job.state === 'running' ? 'Sedang diproduksi' : job.state === 'scheduled' ? 'Mulai otomatis sesuai jadwal' : job.state === 'queued' ? 'Menunggu giliran' : job.state === 'stopping' ? 'Menghentikan proses' : 'Data proyek dapat dipakai kembali', job.projectId, false)}</td><td class="start-date">${job.scheduledAt ? esc(dateTime(job.scheduledAt)) : job.startedAt ? esc(dateTime(job.startedAt)) : 'Segera setelah giliran tersedia'}</td><td>${badge(job.state)}</td><td>${badge('queued', 'Menunggu')}</td><td><div class="job-actions">${action}${deleteButton(job.projectId, job.title)}</div></td></tr>`;
  });
  for (const result of results) {
    const hasShort = (result.files ?? []).includes('short.mp4');
    const shortCell = hasShort ? badge('completed', 'Siap') : badge('queued', 'Belum dibuat');
    rows.push(`<tr><td>${projectCell(result.title, result.duration ? `${result.duration.toLocaleString('id-ID', { maximumFractionDigits: 1 })} detik · Video & audio` : 'Video & audio', result.id, result.poster)}</td><td class="start-date">${esc(dateTime(result.updatedAt))}</td><td>${badge('completed')}</td><td>${shortCell}</td><td><div class="job-actions"><button class="row-action" data-result="${esc(result.id)}">Buka hasil</button>${deleteButton(result.id, result.title)}</div></td></tr>`);
  }
  const count = rows.length; $('item-count').textContent = `${count} ${view === 'hasil' ? 'proyek' : 'item'}`;
  const markup = rows.join('') || `<tr><td colspan="5" class="empty-table">${icon(view === 'hasil' ? 'film' : 'calendar')}${view === 'hasil' ? 'Video yang selesai akan tampil di sini.' : view === 'jadwal' ? 'Belum ada jadwal. Atur waktu mulai dari halaman Studio.' : 'Belum ada antrean atau hasil. Mulai dengan judul pertama Anda.'}</td></tr>`;
  if (tableMarkup !== markup) { $('queue-body').innerHTML = markup; tableMarkup = markup; }
}
function render() {
  if (!state) return;
  const queued = state.jobs.filter(j => ['queued', 'scheduled'].includes(j.state)).length; $('queue-count').hidden = !queued; $('queue-count').textContent = queued;
  $('studio-view').hidden = view !== 'studio';
  $('tts-view').hidden = view !== 'tts';
  $('jadwal-view').hidden = view !== 'jadwal';
  $('assets-view').hidden = view !== 'aset';
  $('youtube-view').hidden = view !== 'youtube';
  $('konten-view').hidden = view !== 'konten';
  $('target-view').hidden = view !== 'target';
  $('gaya-view').hidden = view !== 'gaya';
  $('queue-section').hidden = view === 'tts' || view === 'aset' || view === 'youtube' || view === 'konten' || view === 'target' || view === 'gaya';
  $('page-title').innerHTML = (view === 'tts' ? 'TTS' : view === 'jadwal' ? 'Jadwal & Log' : view === 'hasil' ? 'Hasil video' : view === 'aset' ? 'List Asset' : view === 'youtube' ? 'Akun YouTube' : view === 'konten' ? 'Daftar konten' : view === 'target' ? 'Target konten' : view === 'gaya' ? 'Contoh gaya' : 'Studio video') + '<span>.</span>';
  $('page-description').textContent = view === 'tts' ? 'Ubah teks menjadi suara NC-TTS dan unduh hasilnya tanpa disimpan permanen.' : view === 'jadwal' ? 'Pantau jadwal posting, stok siap, dan log otomasi semua channel.' : view === 'hasil' ? 'Satu tempat untuk video, naskah, dan audio final Anda.' : view === 'aset' ? 'Katalog aset visual reusable — termasuk Map, Timeline, Data Viz, dan Gaya Animasi.' : view === 'youtube' ? 'Kelola akun Google/YouTube yang login untuk upload video.' : view === 'konten' ? 'Rencana tema, variabel produksi, status produksi, dan status publis per channel.' : view === 'target' ? 'Atur target harian, jam posting WIB, dan stok konten siap minimal per channel.' : view === 'gaya' ? 'Pratinjau animasi, panduan style.md, dan contoh kode komponen.' : 'Satu judul, satu proyek, satu hasil final.';
  $('queue-heading').textContent = view === 'jadwal' ? 'Antrean produksi aktif' : view === 'hasil' ? 'Semua hasil' : 'Antrean & hasil';
  $('queue-description').textContent = view === 'jadwal' ? 'Pekerjaan video yang sedang berjalan atau menunggu giliran.' : view === 'hasil' ? 'Hanya hasil terbaru dari setiap proyek.' : 'Semua cerita Anda, di satu tempat.';
  const activeTab = (view === 'konten' || view === 'target') ? 'youtube' : view === 'gaya' ? 'aset' : view;
  document.querySelectorAll('[data-tab]').forEach(a => { a.classList.toggle('active', a.dataset.tab === activeTab); if (a.dataset.tab === activeTab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (view !== 'gaya') { gayaPreviewCtrl?.setActive(false); gayaMapCtrl?.dispose(); gayaMapCtrl = null; for (const c of gayaExtraCtrls) c?.dispose?.(); gayaExtraCtrls = []; }
  if (view === 'tts') { ensureTtsView(); return; }
  if (view === 'aset') { ensureAssetsView(); return; }
  if (view === 'youtube') { ensureYouTubeView(); return; }
  if (view === 'konten') { ensureKontenView(); return; }
  if (view === 'target') { ensureTargetView(); return; }
  if (view === 'gaya') { ensureGayaView(); return; }
  if (view === 'jadwal') { ensureJadwalView(); }
  const markup = renderProgress(); if (markup !== progressMarkup) { $('progress-content').innerHTML = markup; progressMarkup = markup; }
  renderControls(); renderLogs(); renderTable();
}
function parseHash() {
  const raw = location.hash.slice(1);
  const qIndex = raw.indexOf('?');
  const tab = qIndex >= 0 ? raw.slice(0, qIndex) : raw;
  const params = qIndex >= 0 ? new URLSearchParams(raw.slice(qIndex + 1)) : new URLSearchParams();
  return { tab, params };
}
function setView() {
  const { tab, params } = parseHash();
  view = ['studio', 'tts', 'jadwal', 'hasil', 'aset', 'youtube', 'konten', 'target', 'gaya'].includes(tab) ? tab : 'studio';
  if (view === 'konten') {
    const nextChannel = params.get('channel');
    if (nextChannel && nextChannel !== kontenChannelId) {
      kontenChannelId = nextChannel;
      kontenData = null;
    }
  } else if (view === 'target') {
    const nextChannel = params.get('channel');
    if (nextChannel && nextChannel !== targetChannelId) {
      targetChannelId = nextChannel;
      targetData = null;
    }
  } else if (view === 'gaya') {
    const nextGaya = params.get('id');
    if (nextGaya && nextGaya !== gayaId) {
      gayaId = nextGaya;
      gayaDetailData = null;
    }
  }
  if (params.has('connected')) {
    youtubeLoaded = false;
    toast('Akun YouTube berhasil terhubung.');
    history.replaceState(null, '', `#${view}`);
  } else if (params.has('error')) {
    toast(params.get('error') || 'Gagal menghubungkan akun YouTube.', true);
    history.replaceState(null, '', `#${view}`);
  }
  render();
}
let ttsSpeakersLoaded = false, ttsObjectUrl = null, ttsEtaTimer = null, ttsEtaSeq = 0;
function formatEtaSec(sec) {
  const s = Math.max(0, Number(sec) || 0);
  if (s >= 60) {
    const m = Math.floor(s / 60), r = Math.round(s % 60);
    return `${m}m ${r}d`;
  }
  return `${s.toFixed(1)}d`;
}
async function updateTtsEtaPreview() {
  const preview = $('tts-eta-preview');
  if (!preview) return;
  const len = $('tts-text')?.value.trim().length ?? 0;
  if (!len) { preview.textContent = ''; return; }
  const seq = ++ttsEtaSeq;
  try {
    const data = await api(`/api/tts/eta?chars=${encodeURIComponent(len)}`);
    if (seq !== ttsEtaSeq) return;
    const basis = data.samples > 0 ? `rata-rata ${data.samples} proses` : 'estimasi awal';
    preview.textContent = `Estimasi waktu: ~${formatEtaSec(data.etaSeconds)} (${basis})`;
  } catch { }
}
async function ensureTtsView() {
  if (!ttsSpeakersLoaded) {
    ttsSpeakersLoaded = true;
    try {
      const data = await api('/api/tts/speakers');
      const select = $('tts-speaker');
      if (select && Array.isArray(data.speakers) && data.speakers.length) {
        select.innerHTML = data.speakers.map(spk => {
          const val = typeof spk === 'object' ? String(spk.id) : String(spk);
          const label = typeof spk === 'object' ? (spk.label || `${spk.name} (ID ${spk.id})`) : String(spk);
          return `<option value="${esc(val)}"${val === String(data.defaultSpeaker) ? ' selected' : ''}>${esc(label)}</option>`;
        }).join('');
      }
    } catch { }
  }
  updateTtsEtaPreview();
}
$('tts-text')?.addEventListener('input', () => {
  if ($('tts-char-count')) $('tts-char-count').textContent = `${$('tts-text').value.length}/5000`;
  clearTimeout(ttsEtaTimer);
  ttsEtaTimer = setTimeout(updateTtsEtaPreview, 250);
});
$('tts-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const errBox = $('tts-error'), btn = $('tts-generate'), resultBox = $('tts-result');
  const progressBox = $('tts-progress'), progressLabel = $('tts-progress-label'), progressTime = $('tts-progress-time'), progressBar = $('tts-progress-bar');
  const text = $('tts-text').value.trim();
  errBox.hidden = true;
  if (!text) {
    errBox.textContent = 'Masukkan teks terlebih dahulu.';
    errBox.hidden = false;
    return;
  }
  btn.disabled = true;
  const origLabel = btn.textContent;
  btn.textContent = 'Membuat suara…';
  let etaSeconds = Math.max(2, 3 + text.length * 0.04);
  try {
    const etaData = await api(`/api/tts/eta?chars=${encodeURIComponent(text.length)}`);
    if (Number.isFinite(etaData.etaSeconds) && etaData.etaSeconds > 0) etaSeconds = etaData.etaSeconds;
  } catch { }
  const startedAt = Date.now();
  progressBox.hidden = false;
  const renderEta = () => {
    const elapsed = (Date.now() - startedAt) / 1000;
    const remaining = etaSeconds - elapsed;
    const pct = Math.min(95, (elapsed / Math.max(etaSeconds, 0.5)) * 100);
    progressBar.value = pct;
    if (remaining > 0.2) {
      progressLabel.textContent = `Memproses suara… (${formatEtaSec(elapsed)} / ~${formatEtaSec(etaSeconds)})`;
      progressTime.textContent = `ETA ${formatEtaSec(remaining)}`;
    } else {
      progressLabel.textContent = `Hampir selesai… (${formatEtaSec(elapsed)}, estimasi awal ~${formatEtaSec(etaSeconds)})`;
      progressTime.textContent = 'Sebentar lagi';
    }
  };
  renderEta();
  const tickId = setInterval(renderEta, 200);
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        speaker: $('tts-speaker').value,
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Permintaan gagal (${res.status}).`);
    }
    const blob = await res.blob();
    if (ttsObjectUrl) URL.revokeObjectURL(ttsObjectUrl);
    ttsObjectUrl = URL.createObjectURL(blob);
    $('tts-audio').src = ttsObjectUrl;
    $('tts-download').href = ttsObjectUrl;
    const speaker = res.headers.get('X-TTS-Speaker') || $('tts-speaker').value;
    const dur = Number(res.headers.get('X-Audio-Duration'));
    const procSec = Number(res.headers.get('X-Process-Seconds'));
    const durLabel = Number.isFinite(dur) && dur > 0 ? `${dur.toFixed(2)} detik · ` : '';
    const procLabel = Number.isFinite(procSec) && procSec > 0 ? ` · proses ${formatEtaSec(procSec)}` : '';
    const sizeKb = (blob.size / 1024).toFixed(0);
    $('tts-meta').textContent = `${durLabel}Speaker: ${speaker} · ${sizeKb} KB${procLabel} (sementara)`;
    progressBar.value = 100;
    resultBox.hidden = false;
    toast('Suara NC-TTS berhasil dibuat.');
    updateTtsEtaPreview();
  } catch (error) {
    errBox.textContent = error.message;
    errBox.hidden = false;
  } finally {
    clearInterval(tickId);
    progressBox.hidden = true;
    btn.disabled = false;
    btn.textContent = origLabel;
  }
});
window.addEventListener('hashchange', setView); setView();
function updateElapsed() { document.querySelectorAll('[data-elapsed]').forEach(el => { const start = Date.parse(el.dataset.elapsed); if (!Number.isFinite(start)) return; const seconds = Math.max(0, Math.floor((Date.now() - start) / 1000)); el.textContent = `Berjalan ${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`; }); } setInterval(updateElapsed, 1000);
$('title').addEventListener('input', () => $('char-count').textContent = `${$('title').value.length}/200`);
$('style').addEventListener('change', () => { const chosen = state?.styles?.find(s => s.id === $('style').value); $('style-hint').textContent = chosen?.description || 'Gaya baru ditambahkan sebagai folder di styles/.'; });
$('create-form').addEventListener('submit', async event => { event.preventDefault(); $('form-error').hidden = true; $('submit-button').disabled = true; try { const resolution = document.querySelector('input[name=resolution]:checked')?.value; await api('/api/jobs', 'POST', { title: $('title').value, scheduledAt: null, timeoutSeconds: Number($('timeout-minutes').value) * 60, notes: $('notes').value, agent: $('agent').value, style: $('style').value || undefined, skill: $('skill').value || undefined, audio: $('audio').value, resolution }); $('audio').value = 'nc-tts:0'; $('title').value = ''; $('notes').value = ''; $('char-count').textContent = '0/200'; toast('Video masuk antrean produksi.'); applyState(await api('/api/state')); } catch (error) { $('form-error').textContent = error.message; $('form-error').hidden = false; } finally { $('submit-button').disabled = false; } });
function openSchedule(id) { const job = state.jobs.find(j => j.id === id); if (!job) return; editingId = id; const values = wibFields(job.scheduledAt ?? Date.now() + 3600000); $('edit-title').textContent = job.title; $('edit-date').value = values.date; $('edit-date').min = wibFields(Date.now()).date; $('edit-time').value = values.time; $('edit-error').hidden = true; $('schedule-dialog').showModal(); }
$('edit-form').addEventListener('submit', async event => { event.preventDefault(); const button = event.submitter ?? event.currentTarget.querySelector('button[type=submit]'); button.disabled = true; try { await api(`/api/jobs/${editingId}`, 'PATCH', { scheduledAt: scheduleISO($('edit-date').value, $('edit-time').value) }); $('schedule-dialog').close(); toast('Jadwal diperbarui.'); applyState(await api('/api/state')); } catch (error) { $('edit-error').textContent = error.message; $('edit-error').hidden = false; } finally { button.disabled = false; } });
$('cancel-job').addEventListener('click', async () => { try { await api(`/api/jobs/${editingId}`, 'DELETE', {}); $('schedule-dialog').close(); toast('Jadwal dibatalkan.'); applyState(await api('/api/state')); } catch (error) { $('edit-error').textContent = error.message; $('edit-error').hidden = false; } });
function renderYouTubeUploadHistory(uploads) {
  const container = $('yt-upload-history');
  if (!container) return;
  if (!uploads?.length) { container.innerHTML = ''; return; }
  container.innerHTML = `<div class="yt-upload-history">${uploads.map(u => `<div class="yt-upload-item">${badge('completed', 'Public')}<a href="${esc(u.url)}" target="_blank" rel="noopener noreferrer">${esc(u.title)}</a><span class="muted">${esc(u.channelTitle)}${u.uploadedAt ? ` · ${esc(dateTime(u.uploadedAt))}` : ''}</span>${u.thumbnailError ? `<span class="yt-thumb-warn">Thumbnail gagal: ${esc(u.thumbnailError)}</span>` : ''}</div>`).join('')}</div>`;
}
function renderYouTubeUploadBox(result) {
  const accounts = (youtubeState?.accounts ?? []).filter(a => a.status !== 'disconnected');
  const hasThumb = result.files.includes('thumbnail.png');
  const defaultTitle = String(result.title ?? '').slice(0, 100);
  const defaultDesc = String(result.caption ?? result.title ?? '').slice(0, 5000);
  if (!accounts.length) {
    return `<section class="yt-upload-box"><h3>Upload ke YouTube</h3><p class="muted">Belum ada akun YouTube yang terhubung. Buka halaman <a href="#youtube" data-close-result-link>YouTube</a> untuk login atau menghubungkan kembali channel.</p><div id="yt-upload-history"></div></section>`;
  }
  return `<section class="yt-upload-box"><h3>Upload ke YouTube <span class="badge badge-completed">Langsung Public</span></h3><form id="yt-upload-form" data-project-id="${esc(result.id)}"><div class="yt-upload-row"><label for="yt-upload-channel">Channel tujuan</label><select id="yt-upload-channel" name="channelId" required>${accounts.map(a => `<option value="${esc(a.id)}">${esc(a.title)}${a.handle ? ` (${esc(a.handle)})` : ''}</option>`).join('')}</select></div><div class="yt-upload-row"><label for="yt-upload-title">Judul</label><input id="yt-upload-title" name="title" type="text" maxlength="100" required value="${esc(defaultTitle)}"></div><div class="yt-upload-row"><label for="yt-upload-desc">Deskripsi</label><textarea id="yt-upload-desc" name="description" rows="4" maxlength="5000">${esc(defaultDesc)}</textarea></div>${hasThumb ? `<label class="yt-upload-check"><input type="checkbox" id="yt-upload-thumb" name="includeThumbnail" checked><span>Upload <code>thumbnail.png</code> juga</span></label>` : ''}<p id="yt-upload-error" class="form-error" role="alert" hidden></p><div class="yt-upload-actions"><button type="submit" id="yt-upload-submit" class="button button-primary">Upload Public ke YouTube</button></div></form><div id="yt-upload-history"></div></section>`;
}
function renderUpgradeAudioBox(result) {
  if (!result.upgrade || result.audio === 'elevenlabs') return '';
  const currentAudio = audioLabels[result.audio] ?? result.audio ?? 'non-ElevenLabs';
  const chars = Number(result.upgrade.characters ?? 0).toLocaleString('id-ID');
  return `<section class="attention-card upgrade-audio-box"><h3>Upgrade audio ke ElevenLabs</h3><p>Video ini memakai <strong>${esc(currentAudio)}</strong> (${chars} karakter). Anda dapat mengganti narasinya ke ElevenLabs lalu merender ulang video dari kode proyek.</p><button type="button" class="button button-primary" data-upgrade-audio="${esc(result.id)}">Upgrade audio</button></section>`;
}
function openResult(id) { const result = state.results.find(r => r.id === id); if (!result) return; $('result-title').textContent = result.title; const files = { 'video.mp4': 'Video MP4', 'short.mp4': 'Cuplikan Short MP4', 'narasi.wav': 'Narasi', 'musik.wav': 'Musik', 'audio-final.wav': 'Audio final', 'pra-produksi.json': 'Pra-produksi JSON', 'thumbnail.png': 'Thumbnail PNG', 'naskah.json': 'Naskah JSON', 'subtitle.srt': 'Transkrip audio', 'laporan-aset.txt': 'Laporan aset' }; const hasShort = (result.files ?? []).includes('short.mp4'); const shortSection = hasShort ? `<div class="result-short-section"><h3>Preview cuplikan Short (9:16)</h3><video class="result-short-video" controls playsinline preload="metadata"><source src="${media(id, 'short.mp4')}" type="video/mp4"></video></div>` : ''; $('result-content').innerHTML = `<video controls playsinline preload="metadata" ${result.poster ? `poster="${media(id, 'poster.png')}"` : ''}><source src="${media(id, 'video.mp4')}" type="video/mp4"></video><div class="result-meta"><span>${result.duration ? result.duration.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' detik · ' : ''}${result.resolution ? esc(result.resolution) + ' · ' : ''}${(result.size / 1048576).toFixed(1)} MB</span><span>Hasil terbaru</span></div>${shortSection}${renderUpgradeAudioBox(result)}${renderYouTubeUploadBox(result)}${result.caption ? `<h3>Caption &amp; kredit</h3><p class="thumbnail-prompt" style="white-space:pre-wrap;max-height:220px;overflow:auto">${esc(result.caption)}</p><button type="button" class="row-action" data-copy-caption="${esc(id)}">Salin caption</button>` : ''}${result.promptThumbnail ? `<h3>Prompt thumbnail</h3><p class="thumbnail-prompt">${esc(result.promptThumbnail)}</p><button type="button" class="row-action" data-copy-prompt="${esc(id)}">Salin prompt</button>` : ''}<h3>Unduh berkas proyek</h3><div class="download-grid">${result.files.map(name => `<a class="download-link" href="${media(id, name, true)}" download="${esc(name === 'video.mp4' ? `${id}.mp4` : `${id}-${name}`)}">${icon('download')}${files[name] ?? esc(name)}</a>`).join('')}</div><p class="result-path">Folder proyek: hasil/${esc(id)}/</p>`; $('result-dialog').showModal(); api(`/api/projects/${encodeURIComponent(id)}/youtube-uploads`).then(d => renderYouTubeUploadHistory(d.uploads)).catch(() => { }); }
$('result-dialog').addEventListener('close', () => { const video = $('result-content').querySelector('video'); video?.pause(); $('result-content').innerHTML = ''; });
$('result-content').addEventListener('click', event => { if (event.target.closest('[data-close-result-link]')) $('result-dialog').close(); });
$('result-content').addEventListener('submit', async event => {
  const form = event.target.closest('#yt-upload-form');
  if (!form) return;
  event.preventDefault();
  const projectId = form.dataset.projectId;
  const channelId = $('yt-upload-channel').value;
  const channelLabel = $('yt-upload-channel').selectedOptions[0]?.textContent ?? channelId;
  if (!window.confirm(`Upload video ini langsung sebagai PUBLIC ke channel “${channelLabel}”?`)) return;
  const submitBtn = $('yt-upload-submit');
  const errBox = $('yt-upload-error');
  errBox.hidden = true;
  submitBtn.disabled = true;
  const originalText = submitBtn.textContent;
  submitBtn.textContent = 'Mengupload ke YouTube…';
  try {
    const data = await api(`/api/projects/${encodeURIComponent(projectId)}/youtube-upload`, 'POST', {
      channelId,
      title: $('yt-upload-title').value,
      description: $('yt-upload-desc').value,
      includeThumbnail: Boolean($('yt-upload-thumb')?.checked)
    });
    renderYouTubeUploadHistory(data.uploads);
    toast(data.upload?.thumbnailError ? `Video terupload public, tetapi thumbnail gagal: ${data.upload.thumbnailError}` : 'Video berhasil diupload public ke YouTube!');
  } catch (error) {
    errBox.textContent = error.message;
    errBox.hidden = false;
    toast(error.message, true);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = originalText;
  }
});
document.addEventListener('click', async event => {
  const button = event.target.closest('button'); if (!button) return; if (button.dataset.close) $(button.dataset.close).close(); else if (button.dataset.upgradeAudio) {
    const id = button.dataset.upgradeAudio;
    const result = state.results.find(r => r.id === id);
    const chars = Number(result?.upgrade?.characters ?? 0).toLocaleString('id-ID');
    if (!window.confirm(`Upgrade audio “${result?.title ?? id}” ke ElevenLabs (${chars} karakter, memakai kuota ElevenLabs) dan render ulang videonya?`)) return;
    button.disabled = true;
    try {
      await api(`/api/projects/${encodeURIComponent(id)}/upgrade-audio`, 'POST', {});
      $('result-dialog').close();
      toast('Upgrade audio masuk antrean produksi.');
      applyState(await api('/api/state'));
    } catch (error) {
      toast(error.message, true);
      button.disabled = false;
    }
  } else if (button.dataset.copyCaption) { try { await navigator.clipboard.writeText(state.results.find(r => r.id === button.dataset.copyCaption)?.caption ?? ''); toast('Caption dan kredit disalin.'); } catch { toast('Caption belum dapat disalin. Pilih teksnya lalu salin manual.', true); } } else if (button.dataset.copyPrompt) { try { await navigator.clipboard.writeText(state.results.find(r => r.id === button.dataset.copyPrompt)?.promptThumbnail ?? ''); toast('Prompt thumbnail disalin.'); } catch { toast('Prompt belum dapat disalin. Pilih teksnya lalu salin manual.', true); } } else if (button.dataset.result) openResult(button.dataset.result); else if (button.dataset.edit) openSchedule(button.dataset.edit); else if (button.dataset.stop) { button.disabled = true; try { await api(`/api/jobs/${button.dataset.stop}/stop`, 'POST', { force: button.dataset.force === 'true' }); toast('Permintaan Stop dikirim.'); applyState(await api('/api/state')); } catch (error) { toast(error.message, true); } finally { button.disabled = false; } } else if (button.dataset.removeProject) {
    const id = button.dataset.removeProject, project = state.results.find(p => p.id === id) ?? state.jobs.find(p => p.projectId === id) ?? state.active;
    if (!window.confirm(`Hapus proyek “${project?.title ?? id}” beserta seluruh video, audio, naskah, kode, dan cache-nya? Proses yang berjalan akan dihentikan.`)) return;
    button.disabled = true;
    try { await api(`/api/projects/${encodeURIComponent(id)}`, 'DELETE', {}); toast('Proyek dan seluruh berkasnya sudah dihapus.'); applyState(await api('/api/state')); } catch (error) { toast(error.message, true); button.disabled = false; }
  } else if (button.dataset.retry) { button.disabled = true; try { await api(`/api/jobs/${button.dataset.retry}/retry`, 'POST', {}); toast('Proses akan dilanjutkan dari data yang tersimpan.'); applyState(await api('/api/state')); } catch (error) { toast(error.message, true); button.disabled = false; } }
});
$('job-controls').addEventListener('input', event => { if (event.target.id === 'active-timeout') event.target.dataset.dirty = 'true'; });
$('job-controls').addEventListener('submit', async event => { event.preventDefault(); const id = state.active?.id, input = $('active-timeout'), button = event.submitter; button.disabled = true; try { await api(`/api/jobs/${id}`, 'PATCH', { timeoutSeconds: Number(input.value) * 60 }); delete input.dataset.dirty; toast('Timeout diperbarui.'); applyState(await api('/api/state')); } catch (error) { toast(error.message, true); } finally { button.disabled = false; } });
let socket, reconnect;
function connect() {
  socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/socket`);
  socket.onopen = () => connection(true);
  socket.onmessage = event => { try { const message = JSON.parse(event.data); if (message.type === 'state') applyState(message.data); } catch { toast('Status belum dapat dibaca.', true); } };
  socket.onclose = () => { connection(false); reconnect = setTimeout(connect, 2000); };
  socket.onerror = () => socket.close();
}
window.addEventListener('pagehide', () => { clearTimeout(reconnect); if (socket) { socket.onclose = null; socket.close(); } });
connect();
api('/api/state').then(applyState).catch(error => { connection(false); toast(error.message, true); $('queue-body').innerHTML = '<tr><td colspan="4" class="empty-table">Koneksi terputus. Pastikan aplikasi masih berjalan.</td></tr>'; });

document.getElementById("theme-toggle")?.addEventListener("click", () => { const r = document.documentElement, t = r.dataset.theme === "dark" ? "light" : "dark"; r.dataset.theme = t; try { localStorage.setItem("theme", t) } catch { } });

let assetsLoaded = false, globeWilayahList = [];
let activeAssetPreview = 'maplibre', timelinePreview = null, datavizPreview = null, assetViewersMod = null;
let maplibrePreview = null, maplibreInitStarted = false;
function formatCount(value) {
  const n = Number(value);
  if (value === null || value === undefined || !Number.isFinite(n)) return null;
  return n.toLocaleString('id-ID');
}
function renderYouTube(data) {
  youtubeState = data;
  const accounts = data?.accounts ?? [];
  const count = accounts.length;
  $('youtube-count').hidden = !count;
  $('youtube-count').textContent = count;
  $('yt-account-count').textContent = `${count} akun`;
  const redirectUri = data?.redirectUri || `${location.origin}/api/youtube/callback`;
  $('yt-redirect-uri').textContent = redirectUri;
  $('yt-redirect-uri-env').textContent = redirectUri;
  $('yt-setup-notice').hidden = Boolean(data?.configured);
  const addBtn = $('yt-add-account');
  addBtn.setAttribute('aria-disabled', String(!data?.configured));
  addBtn.classList.toggle('is-disabled', !data?.configured);
  const list = $('yt-accounts-list');
  if (!count) {
    list.innerHTML = `<div class="yt-empty">${icon('film')}<h3>Belum ada akun YouTube yang login</h3><p>${data?.configured ? 'Klik tombol “Tambah akun YouTube” untuk menghubungkan channel pertama Anda.' : 'Atur GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET di file .env terlebih dahulu, lalu restart server.'}</p></div>`;
    return;
  }
  list.innerHTML = accounts.map(account => {
    const initials = String(account.title || 'YT').trim().slice(0, 2).toUpperCase();
    const isDisconnected = account.status === 'disconnected';
    const statusBadge = account.status === 'active' ? badge('completed', 'Terhubung') : isDisconnected ? badge('queued', 'Terputus') : account.status === 'expired' ? badge('scheduled', 'Kedaluwarsa') : badge('failed', 'Perlu login ulang');
    const subs = formatCount(account.subscriberCount);
    const videos = formatCount(account.videoCount);
    const metaParts = [];
    if (subs !== null) metaParts.push(`${subs} subscriber`);
    if (videos !== null) metaParts.push(`${videos} video`);
    if (isDisconnected) {
      metaParts.push(account.disconnectedAt ? `Terputus ${dateTime(account.disconnectedAt)}` : 'Token sudah dicabut');
    } else {
      if (account.connectedAt) metaParts.push(`Login ${dateTime(account.connectedAt)}`);
      metaParts.push(account.hasRefreshToken ? 'Refresh token tersimpan' : 'Tanpa refresh token');
    }
    const actionButtons = isDisconnected
      ? `<a class="row-action" href="#konten?channel=${encodeURIComponent(account.id)}">Konten</a><a class="row-action" href="#target?channel=${encodeURIComponent(account.id)}">Target Konten</a><a class="row-action" href="/api/youtube/auth">Hubungkan lagi</a><button type="button" class="row-action row-action-danger" data-yt-remove="${esc(account.id)}">Hapus</button>`
      : `<a class="row-action" href="#konten?channel=${encodeURIComponent(account.id)}">Konten</a><a class="row-action" href="#target?channel=${encodeURIComponent(account.id)}">Target Konten</a><button type="button" class="row-action" data-yt-refresh="${esc(account.id)}">Cek status</button><button type="button" class="row-action" data-yt-disconnect="${esc(account.id)}">Putuskan</button><button type="button" class="row-action row-action-danger" data-yt-remove="${esc(account.id)}">Hapus</button>`;
    return `<article class="yt-account-card">
   <div class="yt-account-main">
    ${account.avatar ? `<img class="yt-avatar" src="${esc(account.avatar)}" alt="${esc(account.title)}" referrerpolicy="no-referrer" loading="lazy">` : `<span class="yt-avatar yt-avatar-fallback" aria-hidden="true">${esc(initials)}</span>`}
    <div class="yt-account-info">
     <div class="yt-account-title-row"><h3>${esc(account.title)}</h3>${statusBadge}</div>
     <div class="yt-account-sub">${account.handle ? `<span>${esc(account.handle)}</span>` : ''}${account.email ? `<span>${esc(account.email)}</span>` : ''}<span class="yt-channel-id">${esc(account.id)}</span></div>
     <div class="yt-account-meta">${metaParts.map(p => `<span>${esc(p)}</span>`).join('')}</div>
     ${account.lastError ? `<p class="yt-account-error">${esc(account.lastError)}</p>` : ''}
    </div>
   </div>
   <div class="yt-account-actions">${actionButtons}</div>
  </article>`;
  }).join('');
}
async function loadYouTubeAccounts({ force = false } = {}) {
  if (youtubeLoaded && !force) return;
  youtubeLoaded = true;
  try {
    const data = await api('/api/youtube/accounts');
    renderYouTube(data);
  } catch (error) {
    youtubeLoaded = false;
    $('yt-accounts-list').innerHTML = `<p class="form-error">${esc(error.message)}</p>`;
  }
}
function ensureYouTubeView() {
  if (youtubeState) renderYouTube(youtubeState);
  loadYouTubeAccounts();
}
// Muat jumlah akun YouTube secara diam-diam agar badge navigasi selalu akurat
api('/api/youtube/accounts').then(data => {
  youtubeState = data; youtubeLoaded = true;
  const count = data?.accounts?.length ?? 0;
  $('youtube-count').hidden = !count; $('youtube-count').textContent = count;
  if (view === 'youtube') renderYouTube(data);
}).catch(() => { });
document.addEventListener('click', async event => {
  if (event.target.closest('#yt-add-account') && youtubeState && !youtubeState.configured) {
    event.preventDefault();
    toast('Isi GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET di file .env lalu restart server.', true);
    return;
  }
  if (event.target.closest('#yt-reload')) {
    const btn = $('yt-reload'); btn.disabled = true;
    try { await loadYouTubeAccounts({ force: true }); toast('Daftar akun YouTube diperbarui.'); }
    finally { btn.disabled = false; }
    return;
  }
  if (event.target.closest('#yt-copy-redirect')) {
    try { await navigator.clipboard.writeText($('yt-redirect-uri')?.textContent ?? ''); toast('Authorized redirect URI disalin.'); }
    catch { toast('URI belum dapat disalin.', true); }
    return;
  }
  const refreshBtn = event.target.closest('[data-yt-refresh]');
  if (refreshBtn) {
    const id = refreshBtn.dataset.ytRefresh;
    refreshBtn.disabled = true;
    try {
      const data = await api(`/api/youtube/accounts/${encodeURIComponent(id)}/refresh`, 'POST', {});
      renderYouTube(data);
      toast(`Status channel “${data.account?.title ?? id}” aktif.`);
    } catch (error) {
      toast(error.message, true);
      await loadYouTubeAccounts({ force: true });
    } finally { refreshBtn.disabled = false; }
    return;
  }
  const disconnectBtn = event.target.closest('[data-yt-disconnect]');
  if (disconnectBtn) {
    const id = disconnectBtn.dataset.ytDisconnect;
    const account = youtubeState?.accounts?.find(a => a.id === id);
    if (!window.confirm(`Putuskan sesi login channel “${account?.title ?? id}”? Channel tetap ada di daftar dan bisa dihubungkan lagi kapan saja.`)) return;
    disconnectBtn.disabled = true;
    try {
      const data = await api(`/api/youtube/accounts/${encodeURIComponent(id)}/disconnect`, 'POST', {});
      renderYouTube(data);
      toast(`Sesi channel “${data.account?.title ?? id}” diputuskan.`);
    } catch (error) {
      toast(error.message, true);
      disconnectBtn.disabled = false;
    }
    return;
  }
  const removeBtn = event.target.closest('[data-yt-remove]');
  if (removeBtn) {
    const id = removeBtn.dataset.ytRemove;
    const account = youtubeState?.accounts?.find(a => a.id === id);
    if (!window.confirm(`Hapus channel “${account?.title ?? id}” dari daftar?`)) return;
    removeBtn.disabled = true;
    try {
      const data = await api(`/api/youtube/accounts/${encodeURIComponent(id)}`, 'DELETE', {});
      renderYouTube(data);
      toast('Channel berhasil dihapus dari daftar.');
    } catch (error) {
      toast(error.message, true);
      removeBtn.disabled = false;
    }
  }
});

const audioLabels = { 'nc-tts': 'NC-TTS (ID 0)', 'nc-tts:0': 'NC-TTS — yudi (ID 0)', 'nc-tts:1': 'NC-TTS — id2 (ID 1)', 'nc-tts:2': 'NC-TTS — id3 (ID 2)', edge: 'Edge TTS', elevenlabs: 'ElevenLabs' };
function productionBadge(status, label) {
  const tone = status === 'completed' ? 'completed' : ['running', 'stopping'].includes(status) ? 'running' : ['queued', 'scheduled'].includes(status) ? 'scheduled' : ['failed', 'interrupted', 'stopped', 'timed_out'].includes(status) ? 'failed' : 'queued';
  return badge(tone, label);
}
function renderKonten(data) {
  kontenData = data;
  const ch = data?.channel;
  const items = data?.items ?? [];
  if (ch) {
    const initials = String(ch.title || 'YT').trim().slice(0, 2).toUpperCase();
    const statusBadge = ch.status === 'active' ? badge('completed', 'Terhubung') : ch.status === 'disconnected' ? badge('queued', 'Terputus') : ch.status === 'expired' ? badge('scheduled', 'Kedaluwarsa') : badge('failed', 'Perlu login ulang');
    $('konten-channel-info').innerHTML = `${ch.avatar ? `<img class="yt-avatar" src="${esc(ch.avatar)}" alt="${esc(ch.title)}" referrerpolicy="no-referrer">` : `<span class="yt-avatar yt-avatar-fallback" aria-hidden="true">${esc(initials)}</span>`}<div><div class="yt-account-title-row"><h2>${esc(ch.title)}</h2>${statusBadge}</div><div class="yt-account-sub">${ch.handle ? `<span>${esc(ch.handle)}</span>` : ''}<span class="yt-channel-id">${esc(ch.id)}</span></div></div>`;
  }
  $('konten-count').textContent = `${items.length} konten`;
  const body = $('konten-body');
  if (!items.length) {
    body.innerHTML = `<tr><td colspan="6" class="empty-table">${icon('film')}Belum ada daftar konten untuk channel ini. Klik “+ Tambah konten” untuk mulai merencanakan.</td></tr>`;
    return;
  }
  body.innerHTML = items.map(item => {
    const skillName = state?.skills?.find(s => s.id === item.skill)?.name ?? item.skill;
    const styleName = state?.styles?.find(s => s.id === item.style)?.name ?? item.style;
    const agentLabel = state?.agents?.[item.agent] ?? item.agent;
    const vars = [agentLabel, skillName, styleName, audioLabels[item.audio] ?? item.audio, item.resolution].filter(Boolean);
    const mainPubCell = item.publishStatus === 'published'
      ? `<div class="konten-pub-cell">${badge('completed', item.publishLabel)}${item.publishedUrl ? `<a href="${esc(item.publishedUrl)}" target="_blank" rel="noopener noreferrer" class="konten-pub-link">Lihat video</a>` : ''}</div>`
      : badge('queued', item.publishLabel);
    const shortPubCell = item.shortPublishStatus === 'published'
      ? `<div class="konten-pub-cell">${badge('completed', item.shortPublishLabel)}${item.shortPublishedUrl ? `<a href="${esc(item.shortPublishedUrl)}" target="_blank" rel="noopener noreferrer" class="konten-pub-link">Lihat Short</a>` : ''}</div>`
      : item.hasShort
        ? badge('scheduled', 'Siap')
        : item.hasResult
          ? badge('queued', 'Belum dibuat')
          : badge('queued', '—');
    const canProduce = ['draft', 'failed', 'interrupted', 'stopped', 'timed_out'].includes(item.productionStatus);
    const primaryAction = item.hasResult
      ? `<button type="button" class="row-action" data-result="${esc(item.projectId)}">Buka hasil</button>`
      : canProduce
        ? `<button type="button" class="row-action" data-konten-produce="${esc(item.id)}">Buat video</button>`
        : '';
    const shortAction = item.hasResult && item.shortPublishStatus !== 'published'
      ? `<button type="button" class="row-action" data-upload-short="${esc(item.projectId)}" data-short-channel="${esc(item.channelId)}" data-short-title="${esc(item.title)}" data-short-main-url="${esc(item.publishedUrl ?? '')}">Upload cuplikan</button>`
      : '';
    return `<tr>
   <td><div class="project-name">${esc(item.title)}</div>${item.notes ? `<div class="project-subline">${esc(item.notes)}</div>` : ''}</td>
   <td><div class="konten-vars">${vars.map(v => `<span class="konten-var-chip">${esc(v)}</span>`).join('')}</div></td>
   <td>${productionBadge(item.productionStatus, item.productionLabel)}</td>
   <td>${mainPubCell}</td>
   <td>${shortPubCell}</td>
   <td><div class="job-actions">${primaryAction}${shortAction}<button type="button" class="row-action row-action-danger" data-konten-remove="${esc(item.id)}">Hapus</button></div></td>
  </tr>`;
  }).join('');
}
async function loadKonten({ force = false } = {}) {
  if (!kontenChannelId) {
    $('konten-channel-info').innerHTML = '<h2>Channel tidak dipilih</h2>';
    $('konten-body').innerHTML = `<tr><td colspan="6" class="empty-table">Pilih channel dari halaman <a href="#youtube">YouTube</a> terlebih dahulu.</td></tr>`;
    return;
  }
  if (kontenData && kontenData.channel?.id === kontenChannelId && !force) return;
  try {
    const data = await api(`/api/youtube/accounts/${encodeURIComponent(kontenChannelId)}/content`);
    renderKonten(data);
  } catch (error) {
    $('konten-body').innerHTML = `<tr><td colspan="6" class="empty-table">${esc(error.message)}</td></tr>`;
  }
}
function ensureKontenView() {
  if (kontenData && kontenData.channel?.id === kontenChannelId) renderKonten(kontenData);
  loadKonten();
}
$('konten-toggle-form')?.addEventListener('click', () => {
  const form = $('konten-form');
  $('konten-import-form').hidden = true;
  form.hidden = !form.hidden;
  if (!form.hidden) $('konten-title').focus();
});
$('konten-toggle-import')?.addEventListener('click', () => {
  const form = $('konten-import-form');
  $('konten-form').hidden = true;
  form.hidden = !form.hidden;
  if (!form.hidden) $('konten-import-error').hidden = true;
});
$('konten-cancel-form')?.addEventListener('click', () => {
  $('konten-form').hidden = true;
  $('konten-form-error').hidden = true;
});
$('konten-cancel-import')?.addEventListener('click', () => {
  $('konten-import-form').hidden = true;
  $('konten-import-error').hidden = true;
});
$('konten-import-file')?.addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  $('konten-import-error').hidden = true;
  try {
    $('konten-import-text').value = await file.text();
  } catch {
    $('konten-import-error').textContent = 'Gagal membaca file JSON.';
    $('konten-import-error').hidden = false;
  }
});
$('konten-import-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  if (!kontenChannelId) return;
  const errBox = $('konten-import-error');
  const submitBtn = $('konten-import-submit');
  errBox.hidden = true;
  let parsed;
  try {
    parsed = JSON.parse($('konten-import-text').value.trim());
  } catch {
    errBox.textContent = 'Format JSON tidak valid. Pastikan sesuai contoh-impor-konten.json.';
    errBox.hidden = false; return;
  }
  if (!Array.isArray(parsed)) {
    errBox.textContent = 'JSON harus berupa array, contoh: [{"tema": "Literasi keuangan"}].';
    errBox.hidden = false; return;
  }
  submitBtn.disabled = true;
  try {
    const data = await api(`/api/youtube/accounts/${encodeURIComponent(kontenChannelId)}/content/import`, 'POST', {
      items: parsed,
      defaults: {
        agent: $('konten-import-agent').value,
        skill: $('konten-import-skill').value,
        style: $('konten-import-style').value,
        audio: $('konten-import-audio').value,
        resolution: $('konten-import-resolution').value
      }
    });
    renderKonten(data);
    $('konten-import-text').value = '';
    $('konten-import-file').value = '';
    $('konten-import-form').hidden = true;
    const skippedCount = data.skipped?.length ?? 0;
    toast(skippedCount ? `${data.added} tema diimpor (${skippedCount} dilewati).` : `${data.added} tema berhasil diimpor.`);
  } catch (error) {
    errBox.textContent = error.message; errBox.hidden = false;
  } finally { submitBtn.disabled = false; }
});
$('konten-reload')?.addEventListener('click', async () => {
  const btn = $('konten-reload'); btn.disabled = true;
  try { await loadKonten({ force: true }); toast('Daftar konten diperbarui.'); }
  finally { btn.disabled = false; }
});
$('konten-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  if (!kontenChannelId) return;
  const errBox = $('konten-form-error');
  const submitBtn = $('konten-submit');
  errBox.hidden = true; submitBtn.disabled = true;
  try {
    const data = await api(`/api/youtube/accounts/${encodeURIComponent(kontenChannelId)}/content`, 'POST', {
      title: $('konten-title').value,
      notes: $('konten-notes').value,
      agent: $('konten-agent').value,
      skill: $('konten-skill').value,
      style: $('konten-style').value,
      audio: $('konten-audio').value,
      resolution: $('konten-resolution').value
    });
    renderKonten(data);
    $('konten-title').value = '';
    $('konten-notes').value = '';
    $('konten-form').hidden = true;
    toast('Konten berhasil ditambahkan ke daftar.');
  } catch (error) {
    errBox.textContent = error.message; errBox.hidden = false;
  } finally { submitBtn.disabled = false; }
});
document.addEventListener('click', async event => {
  const produceBtn = event.target.closest('[data-konten-produce]');
  if (produceBtn) {
    const id = produceBtn.dataset.kontenProduce;
    produceBtn.disabled = true;
    try {
      const data = await api(`/api/youtube/content/${encodeURIComponent(id)}/produce`, 'POST', {});
      renderKonten({ ...kontenData, items: data.items });
      toast('Konten dikirim ke antrean produksi video.');
      applyState(await api('/api/state'));
    } catch (error) {
      toast(error.message, true);
      produceBtn.disabled = false;
    }
    return;
  }
  const uploadShortBtn = event.target.closest('[data-upload-short]');
  if (uploadShortBtn) {
    const projectId = uploadShortBtn.dataset.uploadShort;
    const channelId = uploadShortBtn.dataset.shortChannel;
    const title = uploadShortBtn.dataset.shortTitle || projectId;
    const mainVideoUrl = uploadShortBtn.dataset.shortMainUrl || null;
    const origText = uploadShortBtn.textContent;
    uploadShortBtn.disabled = true;
    uploadShortBtn.textContent = 'Mengupload…';
    try {
      const data = await api(`/api/projects/${encodeURIComponent(projectId)}/youtube-upload-short`, 'POST', {
        channelId, title, mainVideoUrl
      });
      toast(`Cuplikan Short berhasil diupload: “${data.upload?.title ?? title}”.`);
      if (kontenChannelId) await loadKonten({ force: true });
      if (jadwalData) await loadJadwal({ force: true });
    } catch (error) {
      toast(error.message, true);
      uploadShortBtn.disabled = false;
      uploadShortBtn.textContent = origText;
    }
    return;
  }
  const removeKontenBtn = event.target.closest('[data-konten-remove]');
  if (removeKontenBtn) {
    const id = removeKontenBtn.dataset.kontenRemove;
    const item = kontenData?.items?.find(x => x.id === id);
    if (!window.confirm(`Hapus konten “${item?.title ?? id}” dari daftar?`)) return;
    removeKontenBtn.disabled = true;
    try {
      const data = await api(`/api/youtube/content/${encodeURIComponent(id)}`, 'DELETE', {});
      renderKonten({ ...kontenData, items: data.items });
      toast('Konten dihapus dari daftar.');
    } catch (error) {
      toast(error.message, true);
      removeKontenBtn.disabled = false;
    }
  }
});

function updateTargetDailyBadge() {
  const el = $('target-daily-badge');
  if (!el) return;
  const activeCount = document.querySelectorAll('.target-slot-check:checked').length;
  el.textContent = activeCount ? `Target: ${activeCount} video/hari` : 'Target dijeda (0 slot aktif)';
}
function renderTargetSlots(slots) {
  const list = $('target-slots-list');
  if (!list) return;
  const defaults = [
    { label: 'Slot 1 (Pagi)', time: '09:00', enabled: false },
    { label: 'Slot 2 (Siang)', time: '13:00', enabled: false },
    { label: 'Slot 3 (Malam)', time: '18:00', enabled: true }
  ];
  const items = Array.isArray(slots) && slots.length === 3 ? slots : defaults;
  list.innerHTML = items.map((slot, i) => `<div class="target-slot-row ${slot.enabled ? 'is-active' : ''}">
  <label class="target-slot-toggle">
   <input type="checkbox" class="target-slot-check" data-slot-index="${i}" ${slot.enabled ? 'checked' : ''}>
   <span class="target-slot-label">${esc(slot.label ?? defaults[i].label)}</span>
  </label>
  <div class="target-slot-time-wrap">
   <input type="time" class="target-time-input target-slot-time" data-slot-index="${i}" value="${esc(slot.time ?? defaults[i].time)}" required aria-label="${esc(slot.label ?? defaults[i].label)}">
   <span class="timezone-pill">WIB</span>
  </div>
 </div>`).join('');
  updateTargetDailyBadge();
}
function collectTargetSlots() {
  const checks = [...document.querySelectorAll('.target-slot-check')];
  const times = [...document.querySelectorAll('.target-slot-time')];
  return checks.map((check, i) => ({
    enabled: check.checked,
    time: String(times[i]?.value ?? '').trim()
  }));
}
function renderTarget(data) {
  targetData = data;
  const ch = data?.channel, t = data?.target, s = data?.stats;
  if (ch) {
    const initials = String(ch.title || 'YT').trim().slice(0, 2).toUpperCase();
    const statusBadge = ch.status === 'active' ? badge('completed', 'Terhubung') : ch.status === 'disconnected' ? badge('queued', 'Terputus') : ch.status === 'expired' ? badge('scheduled', 'Kedaluwarsa') : badge('failed', 'Perlu login ulang');
    $('target-channel-info').innerHTML = `${ch.avatar ? `<img class="yt-avatar" src="${esc(ch.avatar)}" alt="${esc(ch.title)}" referrerpolicy="no-referrer">` : `<span class="yt-avatar yt-avatar-fallback" aria-hidden="true">${esc(initials)}</span>`}<div><div class="yt-account-title-row"><h2>${esc(ch.title)}</h2>${statusBadge}</div><div class="yt-account-sub">${ch.handle ? `<span>${esc(ch.handle)}</span>` : ''}<span class="yt-channel-id">${esc(ch.id)}</span></div></div>`;
    $('target-open-konten').href = `#konten?channel=${encodeURIComponent(ch.id)}`;
  }
  if (t) {
    $('target-enabled').checked = Boolean(t.enabled);
    $('target-min-stock').value = t.minReadyStock;
    $('target-auto-produce').checked = Boolean(t.autoProduce);
    $('target-auto-publish').checked = Boolean(t.autoPublish);
    renderTargetSlots(t.postSlots);
  }
  if (s) {
    const auto = data?.automation;
    const stockTone = s.stockHealthy ? 'completed' : 'scheduled';
    const stockLabel = s.stockHealthy ? 'Stok aman' : `Kurang ${s.stockDeficit} video`;
    const dailyTone = s.dailyMet ? 'completed' : 'queued';
    const dailyLabel = s.dailyMet ? 'Tercapai' : `Sisa ${s.dailyRemaining} video`;
    const schedTone = auto?.scheduleState === 'active' ? 'completed' : auto?.scheduleState === 'paused_failures' ? 'failed' : auto?.scheduleState === 'paused_empty_stock' ? 'scheduled' : 'queued';
    const schedBadge = auto ? badge(schedTone, auto.scheduleLabel) : '';
    const prodTone = auto?.produceState === 'active' ? 'running' : auto?.produceState === 'sufficient' ? 'completed' : auto?.produceState === 'paused_failures' ? 'failed' : auto?.produceState === 'paused_no_draft' ? 'scheduled' : 'queued';
    const prodBadge = auto && t?.autoProduce ? badge(prodTone, auto.produceLabel) : '';
    $('target-stats').innerHTML = `
   <article class="panel target-stat-card">
    <span class="eyebrow">STOK KONTEN SIAP</span>
    <div class="target-stat-val">${s.readyCount} <span>/ ${t?.minReadyStock ?? 0}</span></div>
    <div>${badge(stockTone, stockLabel)}</div>
   </article>
   <article class="panel target-stat-card">
    <span class="eyebrow">TARGET HARI INI</span>
    <div class="target-stat-val">${s.publishedToday} <span>/ ${t?.dailyTarget ?? 0}</span></div>
    <div>${badge(dailyTone, dailyLabel)}</div>
   </article>
   <article class="panel target-stat-card">
    <span class="eyebrow">ANTRIAN &amp; DRAFT</span>
    <div class="target-stat-val">${s.inProgressCount} <span>proses</span></div>
    <p class="target-stat-sub">${s.draftCount} draft · ${s.publishedCount} sudah publis</p>
    ${prodBadge ? `<div>${prodBadge}</div>` : ''}
    ${auto?.produceNote ? `<p class="target-stat-sub">${esc(auto.produceNote)}</p>` : ''}
   </article>
   <article class="panel target-stat-card">
    <span class="eyebrow">JAM POSTING BERIKUTNYA</span>
    <div class="target-stat-val target-stat-time">${esc(auto?.scheduleState === 'paused_empty_stock' ? 'Jeda' : (s.nextPost?.time ?? '-'))}</div>
    <p class="target-stat-sub">${esc(auto?.scheduleNote ?? (s.nextPost?.label ?? 'Tidak ada jadwal aktif'))}</p>
    ${schedBadge ? `<div>${schedBadge}</div>` : ''}
   </article>`;
    $('target-ready-count').textContent = `${s.readyCount} siap`;
    const readyList = $('target-ready-list');
    if (!s.readyItems?.length) {
      readyList.innerHTML = `<div class="yt-empty">${icon('film')}<h3>Belum ada konten siap tayang</h3><p>Video yang selesai diproduksi dari daftar konten channel ini dan belum dipublis akan muncul di sini.</p></div>`;
    } else {
      readyList.innerHTML = s.readyItems.map(item => `<article class="target-ready-item">
    <div class="target-ready-meta">
     <div class="project-name">${esc(item.title)}</div>
     <div class="konten-vars"><span class="konten-var-chip">${esc(item.style)}</span><span class="konten-var-chip">${esc(audioLabels[item.audio] ?? item.audio)}</span><span class="konten-var-chip">${esc(item.resolution)}</span></div>
    </div>
    <div class="job-actions">
     <button type="button" class="row-action" data-result="${esc(item.projectId)}">Buka hasil &amp; upload</button>
    </div>
   </article>`).join('');
    }
  }
}
async function loadTarget({ force = false } = {}) {
  if (!targetChannelId) {
    $('target-channel-info').innerHTML = '<h2>Channel tidak dipilih</h2>';
    $('target-stats').innerHTML = '';
    $('target-ready-list').innerHTML = `<p class="muted">Pilih channel dari halaman <a href="#youtube">YouTube</a> terlebih dahulu.</p>`;
    return;
  }
  if (targetData && targetData.channel?.id === targetChannelId && !force) return;
  try {
    const data = await api(`/api/youtube/accounts/${encodeURIComponent(targetChannelId)}/target`);
    renderTarget(data);
  } catch (error) {
    $('target-ready-list').innerHTML = `<p class="form-error">${esc(error.message)}</p>`;
  }
}
function ensureTargetView() {
  if (targetData && targetData.channel?.id === targetChannelId) renderTarget(targetData);
  loadTarget();
}
$('target-slots-list')?.addEventListener('change', event => {
  const check = event.target.closest('.target-slot-check');
  if (!check) return;
  check.closest('.target-slot-row')?.classList.toggle('is-active', check.checked);
  updateTargetDailyBadge();
});
$('target-reload')?.addEventListener('click', async () => {
  const btn = $('target-reload'); btn.disabled = true;
  try { await loadTarget({ force: true }); toast('Target konten diperbarui.'); }
  finally { btn.disabled = false; }
});
$('target-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  if (!targetChannelId) return;
  const errBox = $('target-form-error');
  const submitBtn = $('target-submit');
  errBox.hidden = true; submitBtn.disabled = true;
  try {
    const data = await api(`/api/youtube/accounts/${encodeURIComponent(targetChannelId)}/target`, 'PUT', {
      enabled: $('target-enabled').checked,
      minReadyStock: Number($('target-min-stock').value),
      postSlots: collectTargetSlots(),
      autoProduce: $('target-auto-produce').checked,
      autoPublish: $('target-auto-publish').checked
    });
    renderTarget(data);
    toast('Target konten berhasil disimpan.');
  } catch (error) {
    errBox.textContent = error.message; errBox.hidden = false;
  } finally { submitBtn.disabled = false; }
});

function logLevelBadge(level) {
  if (level === 'success') return badge('completed', 'Sukses');
  if (level === 'warn') return badge('scheduled', 'Jeda');
  if (level === 'error') return badge('failed', 'Error');
  return badge('queued', 'Info');
}
function renderJadwal(data) {
  jadwalData = data;
  const channels = data?.channels ?? [];
  const logs = data?.logs ?? [];
  const grid = $('jadwal-channels');
  if (!channels.length) {
    grid.innerHTML = `<div class="yt-empty">${icon('film')}<h3>Belum ada channel YouTube</h3><p>Hubungkan channel di halaman <a href="#youtube">YouTube</a> agar ringkasan jadwal tampil di sini.</p></div>`;
  } else {
    grid.innerHTML = channels.map(({ channel: ch, target: t, stats: s, automation: a, shortItems = [] }) => {
      const initials = String(ch.title || 'YT').trim().slice(0, 2).toUpperCase();
      const schedTone = a.scheduleState === 'active' ? 'completed' : a.scheduleState === 'paused_failures' ? 'failed' : a.scheduleState === 'paused_empty_stock' ? 'scheduled' : 'queued';
      const prodTone = a.produceState === 'active' ? 'running' : a.produceState === 'sufficient' ? 'completed' : a.produceState === 'paused_failures' ? 'failed' : a.produceState === 'paused_no_draft' ? 'scheduled' : 'queued';
      const slotsText = t.postTimes?.length ? t.postTimes.map(tm => `${tm} WIB`).join(' · ') : 'Tidak ada slot aktif';
      const shortReady = s.shortReadyCount ?? shortItems.filter(si => si.hasShort && si.shortPublishStatus !== 'published').length;
      return `<article class="jadwal-ch-card">
    <div class="jadwal-ch-head">
     ${ch.avatar ? `<img class="yt-avatar" src="${esc(ch.avatar)}" alt="${esc(ch.title)}" referrerpolicy="no-referrer">` : `<span class="yt-avatar yt-avatar-fallback" aria-hidden="true">${esc(initials)}</span>`}
     <div class="jadwal-ch-title">
      <h3>${esc(ch.title)}</h3>
      <span class="muted">${esc(ch.handle ?? ch.id)}</span>
     </div>
    </div>
    <div class="jadwal-ch-metrics">
     <div><span class="eyebrow">STOK SIAP</span><strong>${s.readyCount} / ${t.minReadyStock}</strong></div>
     <div><span class="eyebrow">STOK SHORT</span><strong>${shortReady}</strong></div>
     <div><span class="eyebrow">HARI INI</span><strong>${s.publishedToday} / ${t.dailyTarget}</strong></div>
     <div><span class="eyebrow">DRAFT / PROSES</span><strong>${s.draftCount} / ${s.inProgressCount}</strong></div>
    </div>
    <div class="jadwal-ch-slots"><span class="muted">Jadwal:</span> <span>${esc(slotsText)}</span></div>
    <div class="jadwal-ch-badges">
     ${badge(schedTone, `Posting: ${a.scheduleLabel}`)}
     ${badge(prodTone, `Produksi: ${a.produceLabel}`)}
    </div>
    ${(a.produceNote || a.scheduleNote) ? `<p class="target-stat-sub">${esc(a.produceNote ?? a.scheduleNote)}</p>` : ''}
    <div class="job-actions">
     <a class="row-action" href="#target?channel=${encodeURIComponent(ch.id)}">Target Konten</a>
     <a class="row-action" href="#konten?channel=${encodeURIComponent(ch.id)}">Konten</a>
    </div>
   </article>`;
    }).join('');
  }
  $('jadwal-log-count').textContent = `${logs.length} log`;
  const logBox = $('jadwal-logs');
  if (!logs.length) {
    logBox.innerHTML = `<div class="yt-empty"><h3>Belum ada log otomasi</h3><p>Log akan tercatat otomatis saat scheduler mengecek jadwal, memulai produksi, mempublis video, atau menjeda karena stok/draft kosong.</p></div>`;
  } else {
    logBox.innerHTML = logs.map(entry => `<div class="jadwal-log-row">
   <time>${esc(dateTime(entry.at))}</time>
   ${logLevelBadge(entry.level)}
   <div class="jadwal-log-body">
    ${entry.channelTitle ? `<strong>${esc(entry.channelTitle)}</strong> · ` : ''}<span>${esc(entry.message)}</span>
    ${entry.url ? ` <a href="${esc(entry.url)}" target="_blank" rel="noopener noreferrer" class="konten-pub-link">Lihat video</a>` : ''}
   </div>
  </div>`).join('');
  }
}
async function loadJadwal({ force = false } = {}) {
  if (jadwalLoading) return;
  if (jadwalData && !force) return;
  jadwalLoading = true;
  try {
    const data = await api('/api/youtube/automation');
    renderJadwal(data);
  } catch (error) {
    $('jadwal-channels').innerHTML = `<p class="form-error">${esc(error.message)}</p>`;
  } finally {
    jadwalLoading = false;
  }
}
function ensureJadwalView() {
  if (jadwalData) renderJadwal(jadwalData);
  loadJadwal();
}
$('jadwal-reload')?.addEventListener('click', async () => {
  const btn = $('jadwal-reload'); btn.disabled = true;
  try { await loadJadwal({ force: true }); toast('Ringkasan jadwal & log diperbarui.'); }
  finally { btn.disabled = false; }
});
$('jadwal-run-tick')?.addEventListener('click', async () => {
  const btn = $('jadwal-run-tick'); btn.disabled = true;
  try {
    const data = await api('/api/youtube/automation/tick', 'POST', {});
    renderJadwal(data);
    const p = data.result?.produced?.length ?? 0, pub = data.result?.published?.length ?? 0;
    toast(p || pub ? `Cek selesai: ${p} diproduksi, ${pub} dipublis.` : 'Cek selesai. Tidak ada aksi baru saat ini.');
  } catch (error) {
    toast(error.message, true);
  } finally { btn.disabled = false; }
});
function updateMapLibreSnippet(s) {
  const el = $('ml-snippet');
  const wLine = s.batas ? (s.wilayahAktif ? `\n  wilayah={[wilayahData.find(w => w.id === '${s.wilayahAktif}')]}` : `\n  wilayah={wilayahData}`) : '';
  if (el) el.textContent = `<CinematicMap\n  tema="satelit"\n  proyeksi="globe"${wLine}\n  titik={[...]}\n  rute={[...]}\n  kamera={[\n    {saat: 0, lon: ${s.preset === 'singapura' ? '103.85, lat: 1.29, zoom: 4.2' : '103.85, lat: 1.29, zoom: 4.5'}},\n    {saat: 1, lon: ${s.preset === 'singapura' ? '103.858, lat: 1.284, zoom: 15.1, pitch: 60' : '-74.01, lat: 40.71, zoom: 5.2, pitch: 38'}},\n  ]}\n/>`;
  document.querySelectorAll('[data-ml-preset]').forEach(btn => btn.classList.toggle('active', btn.dataset.mlPreset === s.preset));
}
async function ensureMapLibreView() {
  if (!maplibreInitStarted) {
    maplibreInitStarted = true;
    try {
      const { createMapLibrePreview } = await import('/maplibre-viewer.js');
      maplibrePreview = createMapLibrePreview($('maplibre-canvas'), updateMapLibreSnippet, (p, playing) => {
        const r = $('ml-scrub'), b = $('ml-play-toggle'), pct = $('ml-pct');
        if (r) r.value = String(Math.round(p * 100));
        if (b) b.textContent = playing ? 'Jeda' : 'Putar';
        if (pct) pct.textContent = `${Math.round(p * 100)}%`;
      });
      if (globeWilayahList.length) maplibrePreview.setWilayah?.(globeWilayahList);
      updateMapLibreSnippet(maplibrePreview.getState());
    } catch (err) {
      maplibreInitStarted = false;
      $('maplibre-canvas').innerHTML = `<div class="globe-fallback"><p>Gagal memuat MapLibre: ${esc(err.message)}</p></div>`;
    }
  }
}
function updateTimelineSnippet(s) {
  const el = $('tl-snippet'); if (!el) return;
  el.textContent = `<Timeline\n  tema="${s.tema}"\n  autoPan={true}\n  acara={[\n    {tahun: '${s.preset === 'nusantara' ? '683' : '1837'}', judul: '...', era: '...'},\n    {tahun: '2026', judul: '...', sorot: true},\n  ]}\n/>`;
  document.querySelectorAll('[data-tl-preset]').forEach(b => b.classList.toggle('active', b.dataset.tlPreset === s.preset));
}
function updateDataVizSnippet(s) {
  const el = $('dv-snippet'); if (!el) return;
  const extra = s.mode === 'line'
    ? `\n  satuan="jt"\n  titik={[{label: '2016', nilai: 132}, {label: '2026', nilai: 235, sorot: true}]}`
    : s.mode === 'skala'
      ? `\n  bentukSkala="${s.bentukSkala}"\n  skala={[{nama: 'Singapura', nilai: 0.73, satuan: 'rb km²'}, {nama: 'Indonesia', nilai: 1905, satuan: 'rb km²'}]}`
      : `\n  counter={[{label: 'Keliling Khatulistiwa', nilai: 40075, satuan: 'km'}]}`;
  el.textContent = `<DataViz\n  mode="${s.mode}"\n  tema="${s.tema}"${extra}\n/>`;
  const skalaGroup = $('dv-skala-group'); if (skalaGroup) skalaGroup.hidden = s.mode !== 'skala';
}
async function switchAssetPreview(target) {
  activeAssetPreview = target;
  document.querySelectorAll('[data-asset-preview]').forEach(btn => {
    const on = btn.dataset.assetPreview === target;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', String(on));
  });
  document.querySelectorAll('[data-preview-panel]').forEach(panel => {
    panel.hidden = panel.dataset.previewPanel !== target;
  });
  if (stylePreviewsCtrl) stylePreviewsCtrl.setActive(target === 'styles');
  if (target === 'timeline' && !timelinePreview) {
    assetViewersMod = assetViewersMod ?? await import('/asset-viewers.js');
    timelinePreview = assetViewersMod.createTimelinePreview($('timeline-canvas'), updateTimelineSnippet, (p, playing) => {
      const r = $('tl-scrub'), b = $('tl-play-toggle'), pct = $('tl-pct');
      if (r) r.value = String(Math.round(p * 100));
      if (b) b.textContent = playing ? 'Jeda' : 'Putar';
      if (pct) pct.textContent = `${Math.round(p * 100)}%`;
    });
    updateTimelineSnippet(timelinePreview.getState());
  } else if (target === 'maplibre') {
    await ensureMapLibreView();
  } else if (target === 'styles') {
    await ensureStylesCatalog();
  } else if (target === 'dataviz' && !datavizPreview) {
    assetViewersMod = assetViewersMod ?? await import('/asset-viewers.js');
    datavizPreview = assetViewersMod.createDataVizPreview($('dataviz-canvas'), updateDataVizSnippet, (p, playing) => {
      const r = $('dv-scrub'), b = $('dv-play-toggle'), pct = $('dv-pct');
      if (r) r.value = String(Math.round(p * 100));
      if (b) b.textContent = playing ? 'Jeda' : 'Putar';
      if (pct) pct.textContent = `${Math.round(p * 100)}%`;
    });
    updateDataVizSnippet(datavizPreview.getState());
  }
}
async function ensureStylesCatalog() {
  if (stylesCatalogLoaded) {
    stylePreviewsCtrl?.setActive(true);
    return;
  }
  stylesCatalogLoaded = true;
  try {
    const { styles } = await api('/api/styles');
    $('styles-count').textContent = `${styles.length} gaya`;
    $('styles-grid').innerHTML = styles.map(s => {
      const tags = [
        s.isDefault ? badge('completed', 'Default') : '',
        badge('queued', s.mode === 'aset' ? 'Mode aset' : 'Mode kode'),
        s.hibrid ? badge('running', 'Hibrid') : '',
        !s.latar ? badge('scheduled', 'Tanpa backsound') : ''
      ].filter(Boolean).join('');
      return `<article class="style-card style-card-clickable" data-open-style="${esc(s.id)}">
    <div class="style-preview-wrap">
     <canvas class="style-preview-canvas" data-style-preview="${esc(s.id)}" aria-label="Pratinjau animasi gaya ${esc(s.id)}"></canvas>
    </div>
    <div class="style-card-body">
     <div class="style-card-head">
      <h3>${esc(s.id)}</h3>
      <button type="button" class="row-action" data-copy-style="${esc(s.id)}">Salin ID</button>
     </div>
     <div class="style-tags">${tags}</div>
     <p>${esc(s.description || 'Tidak ada deskripsi di style.md.')}</p>
     <div class="style-card-foot">
      <span class="asset-meta">styles/${esc(s.id)}/</span>
      <span class="konten-pub-link">Lihat contoh &rarr;</span>
     </div>
    </div>
   </article>`;
    }).join('') || `<p class="muted">Belum ada gaya di folder styles/.</p>`;
    stylePreviewsCtrl?.dispose();
    const { createStylePreviews } = await import('/style-previews.js');
    stylePreviewsCtrl = createStylePreviews($('styles-grid'));
  } catch (error) {
    stylesCatalogLoaded = false;
    $('styles-grid').innerHTML = `<p class="form-error">${esc(error.message)}</p>`;
  }
}
async function ensureAssetsView() {
  if (!assetsLoaded) {
    assetsLoaded = true;
    try {
      const { assets } = await api('/api/assets');
      $('asset-count').textContent = `${assets.length} aset`;
      $('asset-grid').innerHTML = assets.map(a => `<article class="asset-card"><div class="asset-card-head"><div><span class="eyebrow">${esc(a.category)}</span><h3>${esc(a.name)}</h3></div><span class="badge ${a.ready ? 'badge-completed' : 'badge-queued'}">${esc(a.ready ? a.badge : 'Perlu data')}</span></div><p>${esc(a.description)}</p><div class="asset-meta">${esc(a.component)}</div><ul class="asset-props">${(a.props ?? []).map(p => `<li>${esc(p)}</li>`).join('')}</ul>${a.interactive ? `<div><button type="button" class="row-action" data-open-preview="${esc(a.previewId ?? 'globe')}">Lihat pratinjau</button></div>` : ''}</article>`).join('');
    } catch (error) {
      assetsLoaded = false;
      $('asset-grid').innerHTML = `<p class="form-error">${esc(error.message)}</p>`;
    }
  }
  if (!globeWilayahList.length) {
    try {
      const res = await fetch('/globe/wilayah.json');
      if (res.ok) {
        const data = await res.json();
        globeWilayahList = data.wilayah ?? [];
        const countEl = $('wilayah-count'); if (countEl) countEl.textContent = `${globeWilayahList.length} wilayah`;
        const mlList = $('ml-wilayah-list');
        if (mlList) {
          mlList.innerHTML = globeWilayahList.map(w => `<button type="button" class="chip" data-ml-wilayah="${esc(w.id)}"><span class="wilayah-dot"></span>${esc(w.nama)}</button>`).join('');
          mlList.querySelectorAll('[data-ml-wilayah]').forEach(btn => {
            const w = globeWilayahList.find(x => x.id === btn.dataset.mlWilayah);
            const dot = btn.querySelector('.wilayah-dot');
            if (dot && w?.warna) dot.style.background = w.warna;
          });
        }
        if (maplibrePreview) maplibrePreview.setWilayah?.(globeWilayahList);
      }
    } catch { }
  }
  await ensureMapLibreView();
}
document.addEventListener('input', event => {
  if (event.target.id === 'tl-scrub' && timelinePreview) timelinePreview.seek(Number(event.target.value) / 100);
  else if (event.target.id === 'dv-scrub' && datavizPreview) datavizPreview.seek(Number(event.target.value) / 100);
  else if (event.target.id === 'ml-scrub' && maplibrePreview) maplibrePreview.seek(Number(event.target.value) / 100);
});
document.addEventListener('change', event => {
  if (timelinePreview && event.target.name === 'tl-tema') timelinePreview.setOptions({ tema: event.target.value });
  if (datavizPreview) {
    if (event.target.name === 'dv-mode') datavizPreview.setOptions({ mode: event.target.value });
    else if (event.target.name === 'dv-tema') datavizPreview.setOptions({ tema: event.target.value });
    else if (event.target.name === 'dv-bentuk') datavizPreview.setOptions({ bentukSkala: event.target.value });
  }
  if (maplibrePreview && event.target.id === 'ml-opt-batas') maplibrePreview.setOptions({ batas: event.target.checked });
});
$('gaya-back')?.addEventListener('click', event => {
  event.preventDefault();
  activeAssetPreview = 'styles';
  location.hash = '#aset';
  switchAssetPreview('styles');
});
$('gaya-copy-id')?.addEventListener('click', async () => {
  if (!gayaId) return;
  try { await navigator.clipboard.writeText(gayaId); toast(`ID gaya “${gayaId}” disalin.`); }
  catch { toast('ID gaya belum dapat disalin.', true); }
});
async function renderGayaDetail(data) {
  gayaDetailData = data;
  const tags = [
    data.isDefault ? badge('completed', 'Default') : '',
    badge('queued', data.mode === 'aset' ? 'Mode aset' : 'Mode kode'),
    data.hibrid ? badge('running', 'Hibrid') : '',
    !data.latar ? badge('scheduled', 'Tanpa backsound') : ''
  ].filter(Boolean).join('');
  $('gaya-header-info').innerHTML = `<div class="yt-account-title-row"><h2>${esc(data.id)}</h2>${tags}</div>`;
  $('gaya-desc').textContent = data.description || '';
  $('gaya-path').textContent = `styles/${data.id}/`;

  const host = $('gaya-examples-grid');
  gayaPreviewCtrl?.dispose(); gayaPreviewCtrl = null;
  gayaMapCtrl?.dispose(); gayaMapCtrl = null;
  for (const c of gayaExtraCtrls) c?.dispose?.();
  gayaExtraCtrls = [];
  const { createStyleExamples, createStylePreviews } = await import('/style-previews.js');
  const clips = data.clips ?? [];
  const primaryClip = clips.find(c => c.name.includes('jakarta')) ?? clips[0] ?? null;
  if (data.id === 'hibrid-realistis' && primaryClip) {
    const clipUrl = esc(primaryClip.url);
    host.innerHTML = `
   <article class="gaya-ex-card">
    <div class="hyb-stage hyb-overlay-v2">
     <video muted autoplay loop playsinline preload="auto"><source src="${clipUrl}" type="video/mp4"></video>
     <div class="hyb-vignette"></div>
     <svg class="hyb-svg-overlay" viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
       <filter id="hybShadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="3" stdDeviation="6" flood-color="#0b1422" flood-opacity="0.72"/>
       </filter>
      </defs>
      <g class="hyb-callout-1">
       <circle cx="240" cy="186" r="5" fill="#E9B655"/>
       <circle cx="240" cy="186" r="13" fill="none" stroke="#E9B655" stroke-width="1.8" opacity="0.65"/>
       <path d="M240 186 L284 128 L428 128" fill="none" stroke="#FFF1D6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>
       <text x="292" y="114" fill="#FFF1D6" font-family="Lato, sans-serif" font-weight="900" font-size="22" filter="url(#hybShadow)">10,6 juta jiwa</text>
       <text x="292" y="148" fill="#FFC16A" font-family="Lato, sans-serif" font-weight="700" font-size="13" filter="url(#hybShadow)">Kepadatan 16.000 / km²</text>
      </g>
      <g class="hyb-callout-2" filter="url(#hybShadow)">
       <text x="34" y="314" fill="#FFFFFF" font-family="Lato, sans-serif" font-weight="900" font-size="24">Jakarta, Indonesia</text>
       <text x="34" y="336" fill="#E2E8F0" font-family="Lato, sans-serif" font-weight="400" font-size="13">661 km² · Pusat ekonomi kepulauan</text>
      </g>
     </svg>
    </div>
    <div class="gaya-ex-body"><h3>Gabungan: Overlay</h3><p>Footage drone nyata dengan callout halus yang menunjuk langsung ke objek, tipografi Lato bersih dengan drop shadow tanpa kotak tebal maupun garis aksen.</p></div>
   </article>
   <article class="gaya-ex-card">
    <div class="hyb-stage hyb-split-v2">
     <div class="hyb-split-media"><video muted autoplay loop playsinline preload="auto"><source src="${clipUrl}" type="video/mp4"></video></div>
     <div class="hyb-split-art">
      <svg viewBox="0 0 320 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
       <rect width="320" height="360" fill="#FFF1D6"/>
       <circle cx="252" cy="74" r="36" fill="#FFC16A" opacity="0.65"/>
       <circle cx="252" cy="74" r="22" fill="#E9B655"/>
       <ellipse cx="160" cy="306" rx="135" ry="16" fill="#202846" opacity="0.08"/>
       <g class="hyb-bldg-1">
        <rect x="44" y="198" width="54" height="106" rx="10" fill="#76C6AB"/>
        <rect x="54" y="214" width="12" height="16" rx="3" fill="#FFF1D6"/>
        <rect x="76" y="214" width="12" height="16" rx="3" fill="#FFF1D6"/>
        <rect x="54" y="240" width="12" height="16" rx="3" fill="#FFF1D6"/>
        <rect x="76" y="240" width="12" height="16" rx="3" fill="#FFF1D6"/>
       </g>
       <g class="hyb-bldg-2">
        <rect x="116" y="138" width="66" height="166" rx="12" fill="#258F89"/>
        <rect x="130" y="156" width="14" height="18" rx="3" fill="#FFF1D6"/>
        <rect x="154" y="156" width="14" height="18" rx="3" fill="#FFF1D6"/>
        <rect x="130" y="184" width="14" height="18" rx="3" fill="#FFF1D6"/>
        <rect x="154" y="184" width="14" height="18" rx="3" fill="#FFF1D6"/>
        <rect x="130" y="212" width="14" height="18" rx="3" fill="#FFF1D6"/>
        <rect x="154" y="212" width="14" height="18" rx="3" fill="#FFF1D6"/>
       </g>
       <g class="hyb-bldg-3">
        <rect x="200" y="96" width="76" height="208" rx="14" fill="#F39643"/>
        <rect x="216" y="116" width="16" height="20" rx="4" fill="#FFF1D6"/>
        <rect x="244" y="116" width="16" height="20" rx="4" fill="#FFF1D6"/>
        <rect x="216" y="148" width="16" height="20" rx="4" fill="#FFF1D6"/>
        <rect x="244" y="148" width="16" height="20" rx="4" fill="#FFF1D6"/>
        <rect x="216" y="180" width="16" height="20" rx="4" fill="#FFF1D6"/>
        <rect x="244" y="180" width="16" height="20" rx="4" fill="#FFF1D6"/>
       </g>
       <path class="hyb-growth-line" d="M56 184 Q146 140 238 78" fill="none" stroke="#293D66" stroke-width="5" stroke-linecap="round"/>
       <circle class="hyb-growth-dot" cx="238" cy="78" r="8" fill="#D96A32" stroke="#FFF1D6" stroke-width="3"/>
       <text x="160" y="336" text-anchor="middle" fill="#202846" font-family="Lato, sans-serif" font-weight="900" font-size="16">Pertumbuhan Vertikal 3,2×</text>
      </svg>
     </div>
    </div>
    <div class="gaya-ex-body"><h3>Gabungan: Berdampingan</h3><p>Layar terbagi 50/50 antara rekaman nyata dan ilustrasi vektor hangat berpalet C (krem, teal, mint, oranye, navy) yang menjelaskan mekanisme di baliknya.</p></div>
   </article>
   <article class="gaya-ex-card">
    <div class="hyb-stage hyb-seq-v2">
     <video class="hyb-seq-vid" muted autoplay loop playsinline preload="auto"><source src="${clipUrl}" type="video/mp4"></video>
     <div class="hyb-seq-art">
      <svg viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
       <rect width="640" height="360" fill="#FFF1D6"/>
       <circle cx="515" cy="92" r="52" fill="#FFC16A" opacity="0.5"/>
       <circle cx="515" cy="92" r="32" fill="#E9B655"/>
       <path d="M0 245 Q160 198 340 238 T640 226 L640 360 L0 360 Z" fill="#76C6AB"/>
       <path d="M0 278 Q210 242 420 274 T640 264 L640 360 L0 360 Z" fill="#258F89"/>
       <g class="hyb-ship-float" transform="translate(320 198) scale(0.52)">
        <path d="M-173 62 L167 62 L109 142 L-110 142 Z" fill="#293D66"/>
        <path d="M-164 66 L151 66 L133 89 L-147 89 Z" fill="#5F7E9C"/>
        <path d="M-4 66 L-4 -199" stroke="#BA835D" stroke-width="9"/>
        <path d="M-19 -177 L-139 29 L-19 29 Z" fill="#F3D596"/>
        <path d="M12 -162 Q45 -130 132 28 L12 28 Z" fill="#FFF1C9"/>
        <path d="M-4 -199 L61 -181 L-4 -163 Z" fill="#F39643"/>
        <circle cx="-77" cy="111" r="9" fill="#A8D9DD"/><circle cx="-28" cy="111" r="9" fill="#A8D9DD"/><circle cx="21" cy="111" r="9" fill="#A8D9DD"/><circle cx="70" cy="111" r="9" fill="#A8D9DD"/>
       </g>
       <path class="hyb-wave" d="M140 274 Q185 262 230 274 T320 274 T410 274 T500 274" fill="none" stroke="#FFF1D6" stroke-width="6" stroke-linecap="round" opacity="0.7"/>
      </svg>
     </div>
    </div>
    <div class="gaya-ex-body"><h3>Gabungan: Berurutan (Cross-Dissolve)</h3><p>Membuka adegan dengan footage nyata lalu transisi dissolve &amp; zoom halus ke ilustrasi vektor hangat (gaya Illustrations.tsx) untuk membedah konsep atau sejarah.</p></div>
   </article>
   <article class="gaya-ex-card">
    <div class="hyb-stage hyb-globe">
     <div id="hyb-real-map" class="hyb-globe-canvas" aria-label="Peta satelit MapLibre ke Indonesia"></div>
     <div class="hyb-globe-pip">
      <video muted autoplay loop playsinline preload="auto"><source src="${clipUrl}" type="video/mp4"></video>
      <span>Jakarta · Indonesia</span>
     </div>
    </div>
    <div class="gaya-ex-body"><h3>Map (MapLibre Satelit) + Footage</h3><p>Memakai aset Map satelit asli beserta batas wilayah GeoJSON untuk konteks geografis, dipadukan langsung dengan cuplikan lokasi nyata.</p></div>
   </article>
   <article class="gaya-ex-card">
    <div class="hyb-stage hyb-full-art">
     <svg viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="640" height="360" fill="#FFF1D6"/>
      <g class="hyb-cloud-drift" opacity="0.85">
       <ellipse cx="128" cy="76" rx="44" ry="18" fill="#FFFFFF"/><ellipse cx="154" cy="68" rx="30" ry="16" fill="#FFFFFF"/>
       <ellipse cx="496" cy="96" rx="38" ry="15" fill="#FFFFFF"/><ellipse cx="520" cy="90" rx="24" ry="13" fill="#FFFFFF"/>
      </g>
      <path d="M0 264 Q180 218 360 256 T640 242 L640 360 L0 360 Z" fill="#E9B655" opacity="0.35"/>
      <path d="M0 286 Q220 260 440 288 T640 278 L640 360 L0 360 Z" fill="#76C6AB"/>
      <g transform="translate(220 212) scale(0.48)">
       <ellipse cy="165" rx="216" ry="22" fill="#202846" opacity="0.09"/>
       <rect x="-164" y="-80" width="328" height="231" rx="9" fill="#DCAC70"/>
       <path d="M-190 -72 L0 -211 L190 -72 Z" fill="#B76E48"/>
       <path d="M-147 -82 L0 -187 L145 -82" fill="none" stroke="#CE8B53" stroke-width="12"/>
       <rect x="-49" y="-12" width="98" height="163" rx="48" fill="#885938"/>
       <rect x="-24" y="18" width="48" height="133" fill="#684A33"/>
       <circle cy="-105" r="25" fill="#EFC88D"/>
      </g>
      <g class="hyb-wheat-sway" transform="translate(425 292) scale(0.75)">
       <path d="M0 12 L0 -151" fill="none" stroke="#B87B36" stroke-width="5" stroke-linecap="round"/>
       <ellipse cx="-13" cy="-61" rx="9" ry="19" fill="#E7AD45" transform="rotate(-40 -13 -61)"/>
       <ellipse cx="13" cy="-61" rx="9" ry="19" fill="#F8D478" transform="rotate(40 13 -61)"/>
       <ellipse cx="-13" cy="-83" rx="9" ry="19" fill="#F4C865" transform="rotate(-40 -13 -83)"/>
       <ellipse cx="13" cy="-83" rx="9" ry="19" fill="#F8D478" transform="rotate(40 13 -83)"/>
       <ellipse cx="-13" cy="-105" rx="9" ry="19" fill="#E7AD45" transform="rotate(-40 -13 -105)"/>
       <ellipse cx="13" cy="-105" rx="9" ry="19" fill="#F8D478" transform="rotate(40 13 -105)"/>
       <ellipse cy="-168" rx="8" ry="20" fill="#F9D982"/>
      </g>
      <g class="hyb-wheat-sway-2" transform="translate(476 296) scale(0.65)">
       <path d="M0 12 L0 -151" fill="none" stroke="#B87B36" stroke-width="5" stroke-linecap="round"/>
       <ellipse cx="-13" cy="-61" rx="9" ry="19" fill="#E7AD45" transform="rotate(-40 -13 -61)"/>
       <ellipse cx="13" cy="-61" rx="9" ry="19" fill="#F8D478" transform="rotate(40 13 -61)"/>
       <ellipse cx="-13" cy="-83" rx="9" ry="19" fill="#F4C865" transform="rotate(-40 -13 -83)"/>
       <ellipse cx="13" cy="-83" rx="9" ry="19" fill="#F8D478" transform="rotate(40 13 -83)"/>
       <ellipse cy="-152" rx="8" ry="20" fill="#F9D982"/>
      </g>
     </svg>
    </div>
    <div class="gaya-ex-body"><h3>Animasi Penuh (Vektor Hangat)</h3><p>Rekonstruksi sejarah dan konsep abstrak memakai ilustrasi SVG berdetail penuh bergaya Illustrations.tsx dengan gerak sekunder yang tenang.</p></div>
   </article>
   <article class="gaya-ex-card">
    <div id="hyb-real-dataviz" class="hyb-stage hyb-asset-stage" aria-label="Contoh DataViz tema hangat"></div>
    <div class="gaya-ex-body"><h3>DataViz Asli (Tema Hangat)</h3><p>Memakai komponen DataViz produksi yang sama dari List Asset dengan tema hangat agar selaras 100% dengan palet ilustrasi.</p></div>
   </article>
   <article class="gaya-ex-card">
    <div class="hyb-stage hyb-people-scene">
     <svg viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="640" height="360" fill="#FFF1D6"/>
      <rect x="0" y="268" width="640" height="92" fill="#F2DEC0"/>
      <ellipse cx="220" cy="296" rx="84" ry="12" fill="#202846" opacity="0.09"/>
      <ellipse cx="426" cy="296" rx="84" ry="12" fill="#202846" opacity="0.09"/>
      <g transform="translate(88 268) scale(0.42)">
       <path d="M0 0 Q-20 -95 9 -203 M0 -36 Q-70 -75 -84 -123 M-5 -76 Q57 -101 67 -160" fill="none" stroke="#258F89" stroke-width="7"/>
       <path d="M8 -175 Q-47 -188 -28 -243 Q25 -242 8 -175 M-4 -110 Q-59 -113 -58 -170 Q-8 -161 -4 -110 M14 -164 Q12 -218 63 -215 Q69 -168 14 -164" fill="#258F89"/>
       <path d="M-56 -4 L-41 82 Q0 104 41 82 L56 -4 Z" fill="#DC9879"/><ellipse cy="-4" rx="56" ry="12" fill="#E8AD89"/>
      </g>
      <g class="hyb-person-a" transform="translate(220 218)">
       <path d="M-26 24 L-32 76 L-4 78 L4 28 M8 28 L12 78 L38 76 L32 24" fill="#293D66"/>
       <path d="M-38 -36 Q0 -52 38 -32 L46 32 Q4 44 -42 32 Z" fill="#258F89"/>
       <path d="M-10 -48 L-10 -32 Q0 -22 10 -32 L10 -48 Z" fill="#CF8F75"/>
       <ellipse cx="0" cy="-72" rx="28" ry="32" fill="#DFA68B"/>
       <path d="M-29 -68 Q-36 -108 -2 -110 Q36 -110 28 -66 L18 -78 L14 -92 Q-8 -82 -24 -90 Z" fill="#202846"/>
       <g class="hyb-blink">
        <circle cx="-10" cy="-70" r="3" fill="#202846"/>
        <circle cx="10" cy="-70" r="3" fill="#202846"/>
       </g>
       <path d="M-7 -57 Q0 -50 7 -57" fill="none" stroke="#7C4D4C" stroke-width="2.6" stroke-linecap="round"/>
       <path class="hyb-arm-wave" d="M32 -22 Q64 -16 74 -36" fill="none" stroke="#258F89" stroke-width="14" stroke-linecap="round"/>
       <circle class="hyb-hand-wave" cx="75" cy="-38" r="8" fill="#DFA68B"/>
       <path d="M-32 -22 Q-52 6 -28 20" fill="none" stroke="#258F89" stroke-width="14" stroke-linecap="round"/>
      </g>
      <g class="hyb-person-b" transform="translate(426 218)">
       <path d="M-28 24 L-34 78 L34 78 L28 24 Z" fill="#293D66"/>
       <path d="M-40 -34 Q0 -50 40 -34 L48 34 Q0 46 -46 34 Z" fill="#F39643"/>
       <path d="M-34 -72 Q-38 -114 0 -114 Q38 -114 34 -72 L42 -26 Q0 -10 -42 -26 Z" fill="#D96A32"/>
       <ellipse cx="0" cy="-72" rx="24" ry="28" fill="#E3AD92"/>
       <path d="M-25 -78 Q0 -96 25 -78 Q22 -104 0 -106 Q-22 -104 -25 -78 Z" fill="#D96A32"/>
       <g class="hyb-blink hyb-blink-delay">
        <circle cx="-9" cy="-70" r="2.8" fill="#202846"/>
        <circle cx="9" cy="-70" r="2.8" fill="#202846"/>
       </g>
       <path d="M-6 -57 Q0 -51 6 -57" fill="none" stroke="#7C4D4C" stroke-width="2.4" stroke-linecap="round"/>
       <path d="M-32 -20 Q-58 -6 -62 -22" fill="none" stroke="#F39643" stroke-width="13" stroke-linecap="round"/>
       <circle cx="-63" cy="-24" r="7.5" fill="#E3AD92"/>
       <path d="M32 -20 Q50 4 30 18" fill="none" stroke="#F39643" stroke-width="13" stroke-linecap="round"/>
      </g>
      <g class="hyb-idea-spark" transform="translate(322 106)">
       <path d="M0 -14 Q3 -3 14 0 Q3 3 0 14 Q-3 3 -14 0 Q-3 -3 0 -14 Z" fill="#E9B655"/>
      </g>
     </svg>
    </div>
    <div class="gaya-ex-body"><h3>Karakter Orang &amp; Interaksi</h3><p>Contoh karakter pria &amp; wanita berkerudung bergaya Illustrations.tsx dengan palet hangat C, gerak bernapas, kedipan mata alami, dan gestur bercerita.</p></div>
   </article>
   <article class="gaya-ex-card">
    <div class="hyb-stage hyb-person-over-video">
     <video muted autoplay loop playsinline preload="auto"><source src="${clipUrl}" type="video/mp4"></video>
     <div class="hyb-vignette"></div>
     <svg class="hyb-svg-overlay" viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
       <filter id="hybCharShadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#0b1422" flood-opacity="0.55"/>
       </filter>
      </defs>
      <g class="hyb-explainer-char" transform="translate(515 286)" filter="url(#hybCharShadow)">
       <path d="M-54 -36 Q0 -58 54 -36 L66 78 L-66 78 Z" fill="#7C77C8"/>
       <path d="M-12 -52 L-12 -32 Q0 -20 12 -32 L12 -52 Z" fill="#CF8F75"/>
       <ellipse cx="0" cy="-84" rx="34" ry="38" fill="#DFA68B"/>
       <path d="M-35 -80 Q-44 -128 -2 -130 Q44 -130 34 -76 L22 -92 L18 -108 Q-10 -96 -30 -106 Z" fill="#202846"/>
       <g class="hyb-blink">
        <circle cx="-12" cy="-82" r="3.4" fill="#202846"/>
        <circle cx="12" cy="-82" r="3.4" fill="#202846"/>
       </g>
       <path d="M-8 -66 Q0 -58 8 -66" fill="none" stroke="#7C4D4C" stroke-width="3" stroke-linecap="round"/>
       <path class="hyb-point-arm" d="M-46 -18 Q-92 -30 -116 -66" fill="none" stroke="#7C77C8" stroke-width="18" stroke-linecap="round"/>
       <circle class="hyb-point-hand" cx="-118" cy="-68" r="10" fill="#DFA68B"/>
      </g>
      <g filter="url(#hybCharShadow)">
       <text x="34" y="310" fill="#FFFFFF" font-family="Lato, sans-serif" font-weight="900" font-size="22">Karakter Penjelas di Atas Footage</text>
       <text x="34" y="334" fill="#FFF1D6" font-family="Lato, sans-serif" font-weight="400" font-size="13">Memandu perhatian penonton langsung ke subjek video</text>
      </g>
     </svg>
    </div>
    <div class="gaya-ex-body"><h3>Gabungan: Karakter + Footage</h3><p>Karakter ilustrasi hangat hadir di sudut depan footage nyata untuk memandu narasi tanpa mengganggu visual utama.</p></div>
   </article>`;

    const mapHostEl = $('hyb-real-map');
    if (mapHostEl) {
      try {
        const { createMapLibrePreview } = await import('/maplibre-viewer.js');
        gayaMapCtrl = createMapLibrePreview(mapHostEl);
        if (!globeWilayahList.length) {
          const r = await fetch('/globe/wilayah.json');
          if (r.ok) globeWilayahList = (await r.json()).wilayah ?? [];
        }
        if (globeWilayahList.length) gayaMapCtrl.setWilayah?.(globeWilayahList);
      } catch { }
    }
    const dvHostEl = $('hyb-real-dataviz');
    if (dvHostEl) {
      try {
        assetViewersMod = assetViewersMod ?? await import('/asset-viewers.js');
        const dv = assetViewersMod.createDataVizPreview(dvHostEl);
        dv.setOptions({ mode: 'skala', tema: 'hangat', bentukSkala: 'lingkaran' });
        gayaExtraCtrls.push(dv);
      } catch { }
    }
  } else if (data.id === '3d-animasi') {
    const { createThreeStyleExamples } = await import('/three-style-examples.js');
    gayaPreviewCtrl = createThreeStyleExamples(host);
  } else {
    gayaPreviewCtrl = createStyleExamples(host, data.id);
  }
}
async function ensureGayaView() {
  if (!gayaId) {
    $('gaya-header-info').innerHTML = '<h2>Gaya tidak dipilih</h2>';
    return;
  }
  if (gayaDetailData?.id === gayaId) {
    gayaPreviewCtrl?.setActive(true);
    return;
  }
  try {
    const data = await api(`/api/styles/${encodeURIComponent(gayaId)}`);
    await renderGayaDetail(data);
  } catch (error) {
    $('gaya-header-info').innerHTML = `<h2>Gagal memuat gaya</h2>`;
    $('gaya-desc').textContent = error.message;
  }
}
document.addEventListener('click', async event => {
  const tabBtn = event.target.closest('[data-asset-preview]');
  if (tabBtn) { await switchAssetPreview(tabBtn.dataset.assetPreview); return; }
  const openPreview = event.target.closest('[data-open-preview]');
  if (openPreview) {
    await switchAssetPreview(openPreview.dataset.openPreview);
    document.querySelector('.asset-switcher')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  const tlPreset = event.target.closest('[data-tl-preset]');
  if (tlPreset && timelinePreview) { timelinePreview.setOptions({ preset: tlPreset.dataset.tlPreset, progress: 0, playing: true }); return; }
  if (event.target.closest('#tl-replay') && timelinePreview) { timelinePreview.replay(); return; }
  if (event.target.closest('#dv-replay') && datavizPreview) { datavizPreview.replay(); return; }
  if (event.target.closest('#tl-play-toggle') && timelinePreview) { timelinePreview.setPlaying(!timelinePreview.getState().playing); return; }
  if (event.target.closest('#dv-play-toggle') && datavizPreview) { datavizPreview.setPlaying(!datavizPreview.getState().playing); return; }
  const mlPreset = event.target.closest('[data-ml-preset]');
  if (mlPreset && maplibrePreview) { maplibrePreview.setOptions({ preset: mlPreset.dataset.mlPreset }); return; }
  const mlWilayahBtn = event.target.closest('[data-ml-wilayah]');
  if (mlWilayahBtn && maplibrePreview) {
    const batasToggle = $('ml-opt-batas'); if (batasToggle) batasToggle.checked = true;
    maplibrePreview.focusWilayah?.(mlWilayahBtn.dataset.mlWilayah);
    document.querySelectorAll('[data-ml-wilayah]').forEach(b => b.classList.toggle('active', b === mlWilayahBtn && maplibrePreview.getState().wilayahAktif === mlWilayahBtn.dataset.mlWilayah));
    return;
  }
  if (event.target.closest('#ml-replay') && maplibrePreview) { maplibrePreview.replay(); return; }
  if (event.target.closest('#ml-play-toggle') && maplibrePreview) { maplibrePreview.setPlaying(!maplibrePreview.getState().playing); return; }
  const copyStyleBtn = event.target.closest('[data-copy-style]');
  if (copyStyleBtn) {
    event.stopPropagation();
    try { await navigator.clipboard.writeText(copyStyleBtn.dataset.copyStyle); toast(`ID gaya “${copyStyleBtn.dataset.copyStyle}” disalin.`); }
    catch { toast('ID gaya belum dapat disalin.', true); }
    return;
  }
  const openStyleCard = event.target.closest('[data-open-style]');
  if (openStyleCard) {
    location.hash = `#gaya?id=${encodeURIComponent(openStyleCard.dataset.openStyle)}`;
    return;
  }
  const gayaFileBtn = event.target.closest('[data-gaya-file]');
  if (gayaFileBtn && gayaId) {
    const rel = gayaFileBtn.dataset.gayaFile;
    document.querySelectorAll('[data-gaya-file]').forEach(b => b.classList.toggle('active', b === gayaFileBtn));
    try {
      const data = await api(`/api/styles/${encodeURIComponent(gayaId)}/file?path=${encodeURIComponent(rel)}`);
      $('gaya-active-file').textContent = data.path;
      $('gaya-file-code').textContent = data.content;
      $('gaya-file-viewer').hidden = false;
    } catch (error) {
      toast(error.message, true);
    }
    return;
  }
  if (event.target.closest('#copy-ml-code')) {
    try { await navigator.clipboard.writeText($('ml-snippet')?.textContent ?? ''); toast('Kode <CinematicMap /> disalin.'); }
    catch { toast('Kode belum dapat disalin.', true); }
    return;
  }
  if (event.target.closest('#copy-tl-code')) {
    try { await navigator.clipboard.writeText($('tl-snippet')?.textContent ?? ''); toast('Kode <Timeline /> disalin.'); }
    catch { toast('Kode belum dapat disalin.', true); }
  } else if (event.target.closest('#copy-dv-code')) {
    try { await navigator.clipboard.writeText($('dv-snippet')?.textContent ?? ''); toast('Kode <DataViz /> disalin.'); }
    catch { toast('Kode belum dapat disalin.', true); }
  }
});
