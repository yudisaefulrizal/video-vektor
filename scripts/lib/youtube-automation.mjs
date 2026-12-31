import { ROOT } from './pipeline.mjs';
import { MAX_FAILED_JOBS } from './studio-store.mjs';
import { openStudioDb, studioDbPath, withTransaction } from './studio-db.mjs';

const SLOT_WINDOW_MINUTES = 5;
export const SHORT_UPLOAD_DELAY_MS = 2 * 60e3;
const SHORT_UPLOAD_MAX_AGE_MS = 60 * 60e3;
const MAX_LOGS = 200;
const strOrNull = v => (v === undefined || v === null) ? null : String(v);
const rowToLog = row => ({
  at: row.at,
  level: row.level,
  category: row.category,
  channelId: row.channel_id ?? null,
  channelTitle: row.channel_title ?? null,
  message: row.message,
  url: row.url ?? null
});

function wibParts(ms) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date(ms)).map(p => [p.type, p.value]));
  const dateKey = `${parts.year}-${parts.month}-${parts.day}`;
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  return { dateKey, minutes, hhmm: `${parts.hour}:${parts.minute}` };
}
function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function evaluateAutomation({ account, target, stats, failedCount = 0, maxFailedJobs = MAX_FAILED_JOBS }) {
  const queuePaused = maxFailedJobs >= 0 && failedCount > maxFailedJobs;
  let scheduleState = 'active', scheduleLabel = 'Aktif';
  if (!target.enabled || !target.postTimes?.length) {
    scheduleState = 'paused_manual';
    scheduleLabel = target.enabled ? 'Tidak ada slot aktif' : 'Dijeda manual';
  } else if (!target.autoPublish) {
    scheduleState = 'manual';
    scheduleLabel = 'Siap (publis manual)';
  } else if (!account || account.status === 'disconnected') {
    scheduleState = 'paused_disconnected';
    scheduleLabel = 'Dijeda (channel terputus)';
  } else if (account.status === 'error' || account.status === 'expired') {
    scheduleState = 'paused_auth';
    scheduleLabel = account.status === 'expired' ? 'Dijeda (token kedaluwarsa)' : 'Dijeda (error akun)';
  } else if (stats.readyCount === 0) {
    scheduleState = 'paused_empty_stock';
    scheduleLabel = 'Dijeda (stok habis)';
  }

  let produceState = 'off', produceLabel = 'Nonaktif';
  if (target.enabled && target.autoProduce) {
    const effectiveStock = (stats.readyCount ?? 0) + (stats.inProgressCount ?? 0);
    if (queuePaused) {
      produceState = 'paused_failures';
      produceLabel = `Dijeda (>${maxFailedJobs} gagal)`;
    } else if (effectiveStock >= target.minReadyStock) {
      produceState = 'sufficient';
      produceLabel = 'Stok mencukupi';
    } else if ((stats.draftCount ?? 0) === 0) {
      produceState = 'paused_no_draft';
      produceLabel = 'Dijeda (tidak ada konten draft)';
    } else {
      produceState = 'active';
      produceLabel = 'Aktif mengisi stok';
    }
  }

  return {
    scheduleState,
    scheduleLabel,
    scheduleNote: scheduleState === 'paused_empty_stock'
      ? 'Jadwal jeda sementara sampai stok siap tersedia lagi, lalu aktif untuk jadwal berikutnya.'
      : null,
    produceState,
    produceLabel,
    produceNote: produceState === 'paused_failures'
      ? `Auto-produksi dihentikan sementara karena ada ${failedCount} antrean gagal (batas maksimal ${maxFailedJobs}). Sistem mencoba lanjutkan 1 proses gagal otomatis tiap 1 jam. Jadwal upload tetap berjalan selama stok masih tersedia.`
      : produceState === 'paused_no_draft'
        ? 'Stok di bawah minimal, tetapi tidak ada daftar konten yang belum diproduksi.'
        : null
  };
}

export class YouTubeAutomation {
  constructor({ root = ROOT, db, store, youtube, uploader, content, targets, now = Date.now, onChange = () => { } } = {}) {
    this.root = root;
    this.store = store;
    this.youtube = youtube;
    this.uploader = uploader;
    this.content = content;
    this.targets = targets;
    this.now = now;
    this.onChange = onChange;
    this.file = studioDbPath(root);
    this._ownsDb = !db;
    this.db = db ?? openStudioDb(root);
    this._upsertStateStmt = this.db.prepare(`
   INSERT OR REPLACE INTO youtube_automation_state (
    channel_id, last_slot, schedule_state, produce_state
   ) VALUES (?, ?, ?, ?)
  `);
    this._insertLogStmt = this.db.prepare(`
   INSERT INTO youtube_automation_logs (
    at, level, category, channel_id, channel_title, message, url
   ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
    this._pruneLogsStmt = this.db.prepare(`
   DELETE FROM youtube_automation_logs
   WHERE id NOT IN (SELECT id FROM youtube_automation_logs ORDER BY id DESC LIMIT ?)
  `);
    const lastSlots = {}, lastStates = {};
    for (const row of this.db.prepare('SELECT * FROM youtube_automation_state').all()) {
      if (row.last_slot !== null) lastSlots[row.channel_id] = row.last_slot;
      if (row.schedule_state !== null || row.produce_state !== null) {
        lastStates[row.channel_id] = { scheduleState: row.schedule_state ?? undefined, produceState: row.produce_state ?? undefined };
      }
    }
    const logs = this.db.prepare('SELECT * FROM youtube_automation_logs ORDER BY id DESC LIMIT ?').all(MAX_LOGS).map(rowToLog);
    this.state = { lastSlots, logs, lastStates };
    this.shortAttempts = new Map();
    this.shortBuildAttempts = new Map();
    this.shortBuilding = false;
    this.timer = null;
    this.running = false;
  }
  save() {
    const channelIds = new Set([
      ...Object.keys(this.state.lastSlots ?? {}),
      ...Object.keys(this.state.lastStates ?? {})
    ]);
    withTransaction(this.db, () => {
      for (const channelId of channelIds) {
        const st = this.state.lastStates?.[channelId] ?? {};
        this._upsertStateStmt.run(
          String(channelId),
          strOrNull(this.state.lastSlots?.[channelId]),
          strOrNull(st.scheduleState),
          strOrNull(st.produceState)
        );
      }
    });
  }
  closeDb() {
    if (this._ownsDb && this.db) { try { this.db.close(); } catch { } this.db = null; }
  }
  addLog({ level = 'info', category = 'sistem', channelId = null, channelTitle = null, message, url = null } = {}) {
    const entry = {
      at: new Date(this.now()).toISOString(),
      level,
      category,
      channelId,
      channelTitle,
      message: String(message ?? ''),
      url: url ?? null
    };
    withTransaction(this.db, () => {
      this._insertLogStmt.run(
        entry.at,
        entry.level,
        entry.category,
        strOrNull(entry.channelId),
        strOrNull(entry.channelTitle),
        entry.message,
        strOrNull(entry.url)
      );
      this._pruneLogsStmt.run(MAX_LOGS);
    });
    this.state.logs.unshift(entry);
    if (this.state.logs.length > MAX_LOGS) this.state.logs.length = MAX_LOGS;
    return entry;
  }
  logStateTransition(channelId, channelTitle, auto, { failedCount = 0, maxFailedJobs = MAX_FAILED_JOBS } = {}) {
    const prev = this.state.lastStates[channelId] ?? {};
    if (auto.scheduleState !== prev.scheduleState) {
      if (auto.scheduleState === 'paused_empty_stock') {
        this.addLog({ level: 'warn', category: 'jeda', channelId, channelTitle, message: `Jadwal posting dijeda otomatis karena stok konten siap habis.` });
      } else if (prev.scheduleState === 'paused_empty_stock' && auto.scheduleState === 'active') {
        this.addLog({ level: 'info', category: 'publis', channelId, channelTitle, message: `Stok tersedia kembali. Jadwal posting aktif lagi untuk slot berikutnya.` });
      }
    }
    if (auto.produceState !== prev.produceState) {
      if (auto.produceState === 'paused_failures') {
        this.addLog({ level: 'warn', category: 'jeda', channelId, channelTitle, message: `Auto-produksi dihentikan otomatis karena ada ${failedCount} antrean gagal (batas ${maxFailedJobs}). Jadwal upload tetap berjalan selama stok tersedia.` });
      } else if (prev.produceState === 'paused_failures' && auto.produceState !== 'paused_failures') {
        this.addLog({ level: 'info', category: 'produksi', channelId, channelTitle, message: `Jumlah antrean gagal sudah di bawah batas (${failedCount}/${maxFailedJobs}). Auto-produksi aktif kembali.` });
      } else if (auto.produceState === 'paused_no_draft') {
        this.addLog({ level: 'warn', category: 'jeda', channelId, channelTitle, message: `Auto-produksi dijeda: stok di bawah minimal tetapi tidak ada daftar konten draft.` });
      } else if (prev.produceState === 'paused_no_draft' && auto.produceState === 'active') {
        this.addLog({ level: 'info', category: 'produksi', channelId, channelTitle, message: `Konten draft baru terdeteksi. Auto-produksi aktif kembali.` });
      }
    }
    this.state.lastStates[channelId] = { scheduleState: auto.scheduleState, produceState: auto.produceState };
  }
  failureStatus() {
    const maxFailedJobs = this.store?.maxFailedJobs ?? MAX_FAILED_JOBS;
    const failedCount = typeof this.store?.failedJobCount === 'function'
      ? this.store.failedJobCount()
      : (this.store?.jobs ?? []).filter(j => ['failed', 'interrupted', 'timed_out'].includes(j.state)).length;
    const queuePaused = maxFailedJobs >= 0 && failedCount > maxFailedJobs;
    const nextAutoRetryAt = typeof this.store?.nextAutoRetryAt === 'function' ? this.store.nextAutoRetryAt() : null;
    return { failedCount, maxFailedJobs, queuePaused, nextAutoRetryAt };
  }
  overview() {
    const failure = this.failureStatus();
    const nowMs = this.now();
    const channels = (this.youtube.accounts ?? []).map(raw => {
      const account = this.youtube.publicAccount({ ...raw });
      const target = this.targets.get(raw.id);
      const stats = this.targets.stats(raw.id, { content: this.content, store: this.store, uploader: this.uploader });
      const automation = evaluateAutomation({ account, target, stats, ...failure });
      const items = this.content.listForChannel(raw.id, { store: this.store, uploader: this.uploader });
      const shortReadyCount = items.filter(i => i.hasShort && i.shortPublishStatus !== 'published').length;
      const shortItems = items
        .filter(i => i.publishStatus === 'published' || i.hasShort)
        .map(i => {
          const mainAt = i.publishedAt ? Date.parse(i.publishedAt) : 0;
          const dueAt = i.publishStatus === 'published' && i.shortPublishStatus !== 'published' && mainAt && nowMs - mainAt <= SHORT_UPLOAD_MAX_AGE_MS
            ? new Date(mainAt + SHORT_UPLOAD_DELAY_MS).toISOString()
            : null;
          return {
            id: i.id,
            title: i.title,
            projectId: i.projectId,
            hasShort: i.hasShort,
            publishStatus: i.publishStatus,
            publishedAt: i.publishedAt,
            publishedUrl: i.publishedUrl,
            shortPublishStatus: i.shortPublishStatus,
            shortPublishLabel: i.shortPublishLabel,
            shortPublishedUrl: i.shortPublishedUrl,
            shortPublishedAt: i.shortPublishedAt,
            shortDueAt: dueAt
          };
        })
        .sort((a, b) => String(b.shortPublishedAt ?? b.publishedAt ?? '').localeCompare(String(a.shortPublishedAt ?? a.publishedAt ?? '')))
        .slice(0, 6);
      return { channel: account, target, stats: { ...stats, shortReadyCount }, automation, shortItems };
    });
    return {
      ...failure,
      channels,
      logs: this.state.logs.slice(0, 100),
      updatedAt: new Date(nowMs).toISOString()
    };
  }
  statusFor(channelId) {
    const failure = this.failureStatus();
    const rawAccount = this.youtube.accounts?.find(a => a.id === channelId);
    const account = rawAccount ? this.youtube.publicAccount({ ...rawAccount }) : null;
    const target = this.targets.get(channelId);
    const stats = this.targets.stats(channelId, { content: this.content, store: this.store, uploader: this.uploader });
    return evaluateAutomation({ account, target, stats, ...failure });
  }
  start(intervalMs = 30e3) {
    if (this.timer) return;
    this.timer = setInterval(() => { this.tick().catch(err => console.error('Otomasi YouTube:', err.message)); }, intervalMs);
  }
  stop() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }
  async tick() {
    if (this.running) return { produced: [], published: [] };
    this.running = true;
    const produced = [], published = [];
    try {
      this.content?.syncProjectIds?.(this.store);
      const failure = this.failureStatus();
      const { dateKey, minutes } = wibParts(this.now());
      const accounts = this.youtube.accounts ?? [];
      let cachedResults = null;
      for (const raw of accounts) {
        const channelId = raw.id;
        const account = this.youtube.publicAccount({ ...raw });
        const target = this.targets.get(channelId);
        if (!target.enabled) continue;

        const stats = this.targets.stats(channelId, { content: this.content, store: this.store, uploader: this.uploader });
        const autoEval = evaluateAutomation({ account, target, stats, ...failure });
        this.logStateTransition(channelId, account.title, autoEval, failure);

        // 1. Auto-produce: paused when failed jobs exceed the limit; only runs when stock + in-progress < minReadyStock AND there is at least 1 draft item
        if (target.autoProduce && !failure.queuePaused) {
          const effectiveStock = stats.readyCount + stats.inProgressCount;
          if (effectiveStock < target.minReadyStock && stats.draftCount > 0) {
            const channelItems = this.content.listForChannel(channelId, { store: this.store, uploader: this.uploader });
            const drafts = channelItems.filter(i => i.productionStatus === 'draft');
            // Pick oldest draft first (FIFO)
            const nextDraft = drafts.sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')))[0];
            if (nextDraft) {
              try {
                const job = this.store.create({
                  title: nextDraft.title,
                  notes: nextDraft.notes,
                  agent: nextDraft.agent,
                  skill: nextDraft.skill,
                  style: nextDraft.style,
                  audio: nextDraft.audio,
                  resolution: nextDraft.resolution,
                  timeoutSeconds: nextDraft.timeoutSeconds ?? 0
                });
                this.content.linkJob(nextDraft.id, job);
                this.store.tick();
                this.onChange();
                this.addLog({ level: 'success', category: 'produksi', channelId, channelTitle: account.title, message: `Auto-produksi memulai “${nextDraft.title}”.` });
                produced.push({ channelId, itemId: nextDraft.id, jobId: job.id });
              } catch (err) {
                this.addLog({ level: 'error', category: 'produksi', channelId, channelTitle: account.title, message: `Auto-produksi gagal: ${err.message}` });
                console.error(`Auto-produksi ${channelId}:`, err.message);
              }
            }
          }
        }

        // 2. Auto-publish: pauses automatically when readyCount === 0, resumes on next due slot when stock returns
        if (target.autoPublish && account.status === 'active' && target.postTimes.length > 0) {
          if (stats.readyCount === 0) continue;
          const dueSlot = target.postTimes.find(slot => {
            const diff = minutes - toMinutes(slot);
            return diff >= 0 && diff < SLOT_WINDOW_MINUTES;
          });
          if (!dueSlot) continue;
          const slotKey = `${dateKey}|${dueSlot}`;
          if (this.state.lastSlots[channelId] === slotKey) continue;

          if (!cachedResults) cachedResults = this.store.results?.() ?? [];
          let readyItem = null, result = null;
          for (const candidate of stats.readyItems) {
            if (!candidate?.projectId) continue;
            const found = cachedResults.find(r => r.id === candidate.projectId);
            if (found) { readyItem = candidate; result = found; break; }
          }
          if (!readyItem || !result) {
            this.addLog({ level: 'warn', category: 'publis', channelId, channelTitle: account.title, message: `Auto-publis slot ${dueSlot} WIB dilewati: file hasil video untuk stok siap tidak ditemukan.` });
            continue;
          }

          const prevSlot = this.state.lastSlots[channelId];
          try {
            this.state.lastSlots[channelId] = slotKey;
            this.save();
            const upload = await this.uploader.uploadProjectVideo({
              projectId: readyItem.projectId,
              channelId,
              title: result.title ?? readyItem.title,
              description: result.caption ?? result.title ?? readyItem.title,
              includeThumbnail: true,
              privacyStatus: 'public'
            });
            this.addLog({ level: 'success', category: 'publis', channelId, channelTitle: account.title, message: `Auto-publis berhasil pada slot ${dueSlot} WIB: “${upload.title}”.`, url: upload.url });
            published.push({ channelId, itemId: readyItem.id, videoId: upload.videoId, slot: slotKey });
          } catch (err) {
            if (prevSlot === undefined) delete this.state.lastSlots[channelId];
            else this.state.lastSlots[channelId] = prevSlot;
            this.save();
            this.addLog({ level: 'error', category: 'publis', channelId, channelTitle: account.title, message: `Auto-publis slot ${dueSlot} WIB gagal: ${err.message}` });
            console.error(`Auto-publis ${channelId}:`, err.message);
          }
        }

        // 3. Auto-upload Short: 2 minutes after main video upload, capped at target.dailyTarget per day (WIB)
        if (target.autoPublish && account.status === 'active' && target.dailyTarget > 0 && typeof this.uploader?.uploadProjectShort === 'function') {
          const channelItems = this.content.listForChannel(channelId, { store: this.store, uploader: this.uploader });
          let shortPublishedToday = channelItems.filter(i =>
            i.shortPublishStatus === 'published' &&
            i.shortPublishedAt &&
            wibParts(Date.parse(i.shortPublishedAt)).dateKey === dateKey
          ).length;
          const nowMs = this.now();
          for (const item of channelItems) {
            if (shortPublishedToday >= target.dailyTarget) break;
            if (item.publishStatus !== 'published' || item.shortPublishStatus === 'published' || !item.projectId || !item.publishedAt) continue;
            const mainAt = Date.parse(item.publishedAt);
            if (!Number.isFinite(mainAt)) continue;
            const elapsed = nowMs - mainAt;
            if (elapsed < SHORT_UPLOAD_DELAY_MS || elapsed > SHORT_UPLOAD_MAX_AGE_MS) continue;
            const attemptKey = `${channelId}|${item.projectId}`;
            const tries = this.shortAttempts.get(attemptKey) ?? 0;
            if (tries >= 2) continue;
            this.shortAttempts.set(attemptKey, tries + 1);
            try {
              const shortUpload = await this.uploader.uploadProjectShort({
                projectId: item.projectId,
                channelId,
                title: item.title,
                mainVideoUrl: item.publishedUrl,
                privacyStatus: 'public'
              });
              this.shortAttempts.delete(attemptKey);
              shortPublishedToday++;
              this.addLog({ level: 'success', category: 'publis', channelId, channelTitle: account.title, message: `Auto-upload cuplikan Short berhasil (2 menit setelah video utama): “${shortUpload.title}”.`, url: shortUpload.url });
              published.push({ channelId, itemId: item.id, videoId: shortUpload.videoId, kind: 'short' });
            } catch (err) {
              this.addLog({ level: 'error', category: 'publis', channelId, channelTitle: account.title, message: `Auto-upload cuplikan Short gagal (“${item.title}”): ${err.message}` });
              console.error(`Auto-upload Short ${channelId}/${item.projectId}:`, err.message);
            }
          }
        }
      }
      // 4. Auto-build Short stock: one finished video at a time, only when no main production job is active
      const mainBusy = Boolean(
        this.store?.jobs?.some(j => ['running', 'stopping'].includes(j.state)) ||
        this.store?.locked?.()
      );
      if (!mainBusy && !this.shortBuilding && typeof this.uploader?.ensureProjectShort === 'function') {
        let builtOne = false;
        for (const raw of accounts) {
          if (builtOne) break;
          const channelId = raw.id;
          const account = this.youtube.publicAccount({ ...raw });
          const target = this.targets.get(channelId);
          if (!target.enabled) continue;
          const channelItems = this.content.listForChannel(channelId, { store: this.store, uploader: this.uploader });
          const nextForShort = channelItems.find(i =>
            i.hasResult &&
            !i.hasShort &&
            i.projectId &&
            (this.shortBuildAttempts.get(i.projectId) ?? 0) < 2
          );
          if (!nextForShort) continue;
          builtOne = true;
          this.shortBuilding = true;
          this.shortBuildAttempts.set(nextForShort.projectId, (this.shortBuildAttempts.get(nextForShort.projectId) ?? 0) + 1);
          try {
            await this.uploader.ensureProjectShort(nextForShort.projectId);
            this.shortBuildAttempts.delete(nextForShort.projectId);
            this.addLog({ level: 'success', category: 'produksi', channelId, channelTitle: account.title, message: `Stok cuplikan Short selesai dibuat: “${nextForShort.title}”.` });
            produced.push({ channelId, itemId: nextForShort.id, kind: 'short' });
          } catch (err) {
            this.addLog({ level: 'error', category: 'produksi', channelId, channelTitle: account.title, message: `Pembuatan stok Short gagal (“${nextForShort.title}”): ${err.message}` });
            console.error(`Pembuatan stok Short ${nextForShort.projectId}:`, err.message);
          } finally {
            this.shortBuilding = false;
          }
        }
      }

      this.save();
      return { produced, published };
    } finally {
      this.running = false;
    }
  }
}
