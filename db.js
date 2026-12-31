const ShiftLocalStorage = {
  DB_NAME: 'shift_amp_idb_v1',
  STORE_NAME: 'kv',
  DATA_KEY: 'state_backup',
  HANDLE_KEY: 'linked_file_handle',
  dbPromise: null,
  fileHandle: null,
  lastFileSyncAt: null,
  onStatusChange: null,

  openDB() {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve) => {
      if (!('indexedDB' in window)) return resolve(null);
      try {
        const req = indexedDB.open(this.DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(this.STORE_NAME)) {
            db.createObjectStore(this.STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
    return this.dbPromise;
  },

  async idbGet(key) {
    const db = await this.openDB();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_NAME, 'readonly');
        const req = tx.objectStore(this.STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  },

  async idbSet(key, val) {
    const db = await this.openDB();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_NAME, 'readwrite');
        tx.objectStore(this.STORE_NAME).put(val, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  },

  async initHandle() {
    const saved = await this.idbGet(this.HANDLE_KEY);
    if (saved) {
      this.fileHandle = saved;
      this.notify();
    }
  },

  canAutoWriteFile() {
    if (typeof window.showSaveFilePicker !== 'function') return false;
    const ua = navigator.userAgent || '';
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|YaBrowser/i.test(ua);
    return !isMobile && !isSafari;
  },

  async linkFile(stateObj) {
    if (!this.canAutoWriteFile()) return { ok: false, reason: 'unsupported' };
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: 'shift_amp_diary.json',
        types: [{
          description: 'SHIFT-AMP JSON база',
          accept: { 'application/json': ['.json'] }
        }]
      });
      this.fileHandle = handle;
      await this.idbSet(this.HANDLE_KEY, handle);
      const written = await this.writeToLinkedFile(stateObj, true);
      this.notify();
      return { ok: written, name: handle.name };
    } catch (e) {
      return { ok: false, reason: e && e.name === 'AbortError' ? 'abort' : 'error' };
    }
  },

  async unlinkFile() {
    this.fileHandle = null;
    this.lastFileSyncAt = null;
    await this.idbSet(this.HANDLE_KEY, null);
    this.notify();
  },

  async writeToLinkedFile(stateObj, askPermission = false) {
    if (!this.fileHandle) return false;
    try {
      let perm = await this.fileHandle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted' && askPermission) {
        perm = await this.fileHandle.requestPermission({ mode: 'readwrite' });
      }
      if (perm !== 'granted') {
        this.notify();
        return false;
      }
      const writable = await this.fileHandle.createWritable();
      await writable.write(JSON.stringify(stateObj, null, 2));
      await writable.close();
      this.lastFileSyncAt = new Date();
      this.notify();
      return true;
    } catch (e) {
      this.notify();
      return false;
    }
  },

  async shareFile(stateObj, filename) {
    const json = JSON.stringify(stateObj, null, 2);
    const file = new File([json], filename, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
      try {
        await navigator.share({
          files: [file],
          title: 'SHIFT-AMP Бэкап',
          text: 'Резервная копия дневника смен SHIFT-AMP'
        });
        return true;
      } catch (e) {
        if (e && e.name === 'AbortError') return true;
      }
    }
    return false;
  },

  notify() {
    if (typeof this.onStatusChange === 'function') {
      this.onStatusChange();
    }
  }
};

const ShiftDB = {
  KEY_PRIMARY: 'shift_amp_primary_v2',
  KEY_SHADOW: 'shift_amp_shadow_v2',
  KEY_PRE_V13_BACKUP: 'shift_amp_backup_pre_v1_3',
  KEY_UNDO_SESSION: 'shift_amp_undo_v131',
  KEY_REDO_SESSION: 'shift_amp_redo_v131',
  MAX_HISTORY: 6,

  undoStack: [],
  redoStack: [],

  defaultRoles() {
    return [
      { id: 'r_gaffer', name: 'Гаффер', rateAd: 24000, rateCin: 20000, otAd: 4800, otCin: 4000, gap: 3500, perDiem: 2000 },
      { id: 'r_dop', name: 'Художник по свету', rateAd: 25000, rateCin: 20000, otAd: 5000, otCin: 4000, gap: 3500, perDiem: 2000 },
      { id: 'r_keygrip', name: 'Кей-грип', rateAd: 16800, rateCin: 14000, otAd: 3800, otCin: 3200, gap: 3500, perDiem: 2000 },
      { id: 'r_dimmer', name: 'Диммербоард', rateAd: 18600, rateCin: 14000, otAd: 3800, otCin: 3200, gap: 3500, perDiem: 2000 },
      { id: 'r_bestboy', name: 'Бестбой', rateAd: 16800, rateCin: 14000, otAd: 3800, otCin: 3200, gap: 3500, perDiem: 2000 },
      { id: 'r_spark', name: 'Осветитель', rateAd: 14400, rateCin: 12000, otAd: 3200, otCin: 2600, gap: 3500, perDiem: 2000 },
      { id: 'r_grip', name: 'Грип', rateAd: 14400, rateCin: 12000, otAd: 3200, otCin: 2600, gap: 3500, perDiem: 2000 },
      { id: 'r_neophyte', name: 'Неофит', rateAd: 7200, rateCin: 6000, otAd: 1600, otCin: 1300, gap: 3500, perDiem: 2000 }
    ];
  },

  defaultExtras() {
    return {
      controlPRR: 16800,
      loadLight: 60000,
      loadGrip: 32000
    };
  },

  cloneData(obj) {
    return JSON.parse(JSON.stringify(obj));
  },

  createDefaultProject(id, name) {
    return {
      id,
      name,
      lunchMode: 'modest',
      roundStep: 0.5,
      gapEnabled: false,
      gapHours: 10,
      roles: this.defaultRoles(),
      extras: this.defaultExtras(),
      entries: []
    };
  },

  createDefaultState() {
    const projId = 'proj_' + Date.now();
    return {
      version: '1.4.0',
      dirtyBackup: false,
      activeProjectId: projId,
      roles: this.defaultRoles(),
      extras: this.defaultExtras(),
      people: [],
      projects: {
        [projId]: this.createDefaultProject(projId, 'Основной проект')
      }
    };
  },

  loadHistoryFromSession() {
    try {
      const u = sessionStorage.getItem(this.KEY_UNDO_SESSION);
      const r = sessionStorage.getItem(this.KEY_REDO_SESSION);
      this.undoStack = u ? JSON.parse(u) : [];
      this.redoStack = r ? JSON.parse(r) : [];
    } catch (e) {
      this.undoStack = [];
      this.redoStack = [];
    }
  },

  persistHistoryToSession() {
    try {
      sessionStorage.setItem(this.KEY_UNDO_SESSION, JSON.stringify(this.undoStack));
      sessionStorage.setItem(this.KEY_REDO_SESSION, JSON.stringify(this.redoStack));
    } catch (e) {
      try {
        sessionStorage.removeItem(this.KEY_UNDO_SESSION);
        sessionStorage.removeItem(this.KEY_REDO_SESSION);
      } catch (err) {}
    }
  },

  recordHistory() {
    if (!this.state) return;
    try {
      const snapshot = JSON.stringify(this.state);
      if (this.undoStack.length && this.undoStack[this.undoStack.length - 1] === snapshot) {
        return;
      }
      this.undoStack.push(snapshot);
      if (this.undoStack.length > this.MAX_HISTORY) {
        this.undoStack.shift();
      }
      this.redoStack = [];
      this.persistHistoryToSession();
    } catch (e) {}
  },

  clearHistory() {
    this.undoStack = [];
    this.redoStack = [];
    try {
      sessionStorage.removeItem(this.KEY_UNDO_SESSION);
      sessionStorage.removeItem(this.KEY_REDO_SESSION);
    } catch (e) {}
  },

  canUndo() {
    return Array.isArray(this.undoStack) && this.undoStack.length > 0;
  },

  canRedo() {
    return Array.isArray(this.redoStack) && this.redoStack.length > 0;
  },

  undo() {
    if (!this.canUndo()) return false;
    try {
      const currentSnapshot = JSON.stringify(this.state);
      const prevSnapshot = this.undoStack.pop();
      this.redoStack.push(currentSnapshot);
      if (this.redoStack.length > this.MAX_HISTORY) {
        this.redoStack.shift();
      }
      this.state = this.migrateState(JSON.parse(prevSnapshot));
      this.persistHistoryToSession();
      this.save(true);
      return true;
    } catch (e) {
      return false;
    }
  },

  redo() {
    if (!this.canRedo()) return false;
    try {
      const currentSnapshot = JSON.stringify(this.state);
      const nextSnapshot = this.redoStack.pop();
      this.undoStack.push(currentSnapshot);
      if (this.undoStack.length > this.MAX_HISTORY) {
        this.undoStack.shift();
      }
      this.state = this.migrateState(JSON.parse(nextSnapshot));
      this.persistHistoryToSession();
      this.save(true);
      return true;
    } catch (e) {
      return false;
    }
  },

  migrateState(parsed) {
    if (!parsed || typeof parsed !== 'object' || !parsed.projects || typeof parsed.projects !== 'object') {
      return this.createDefaultState();
    }

    const fallbackRoles = Array.isArray(parsed.roles) && parsed.roles.length
      ? parsed.roles
      : this.defaultRoles();
    const fallbackExtras = parsed.extras && typeof parsed.extras === 'object'
      ? { ...this.defaultExtras(), ...parsed.extras }
      : this.defaultExtras();

    if (!Array.isArray(parsed.people)) parsed.people = [];
    parsed.people.forEach(person => {
      if (person && typeof person.nameEdited !== 'boolean') person.nameEdited = false;
    });

    parsed.roles = this.cloneData(fallbackRoles);
    parsed.extras = this.cloneData(fallbackExtras);

    const projectIds = Object.keys(parsed.projects);
    if (!projectIds.length) {
      const def = this.createDefaultState();
      parsed.projects = def.projects;
      parsed.activeProjectId = def.activeProjectId;
    }

    Object.values(parsed.projects).forEach(p => {
      if (!Array.isArray(p.entries)) p.entries = [];
      if (!p.lunchMode) p.lunchMode = 'modest';
      if (!Number.isFinite(Number(p.roundStep))) p.roundStep = 0.5;

      if (typeof p.gapEnabled !== 'boolean') {
        p.gapEnabled = !!(p.gapMode && p.gapMode !== 'none');
      }
      if (!Number.isFinite(Number(p.gapHours))) {
        p.gapHours = p.gapMode === '12' ? 12 : (Number(p.customGap) || 10);
      }

      if (!Array.isArray(p.roles) || !p.roles.length) {
        p.roles = this.cloneData(fallbackRoles);
      }
      if (!p.extras || typeof p.extras !== 'object') {
        p.extras = this.cloneData(fallbackExtras);
      } else {
        p.extras = { ...this.defaultExtras(), ...p.extras };
      }

      p.entries.forEach(e => {
        if (!e.isRental && e.date && e.startTime && e.endTime && typeof ShiftCalc !== 'undefined') {
          if (!e.startISO || !e.endISO) {
            const iso = ShiftCalc.computeShiftISOs(e.date, e.startTime, e.endTime, !!e.plus24);
            e.startISO = iso.startISO;
            e.endISO = iso.endISO;
          }
        }
      });
    });

    if (!parsed.activeProjectId || !parsed.projects[parsed.activeProjectId]) {
      parsed.activeProjectId = Object.keys(parsed.projects)[0];
    }

    parsed.version = '1.4.0';
    this.state = parsed;

    if (typeof ShiftCalc !== 'undefined') {
      Object.keys(parsed.projects).forEach(pid => {
        this.recalculateProjectChain(pid);
      });
    }

    return parsed;
  },

  cleanupLegacyStorage() {
    try {
      localStorage.removeItem(this.KEY_SHADOW);
      localStorage.removeItem(this.KEY_PRE_V13_BACKUP);
      localStorage.removeItem('shift_amp_backup_before_import');
    } catch (e) {}
  },

  load() {
    this.loadHistoryFromSession();
    let raw = null;
    try {
      raw = localStorage.getItem(this.KEY_PRIMARY) || localStorage.getItem(this.KEY_SHADOW);
    } catch (e) {}

    if (!raw) {
      this.state = this.createDefaultState();
      this.save(false);
    } else {
      try {
        const parsed = JSON.parse(raw);
        this.state = this.migrateState(parsed);
        this.cleanupLegacyStorage();
        this.save(false);
      } catch (e) {
        this.state = this.createDefaultState();
      }
    }
    return this.state;
  },

  async syncFromIndexedDB() {
    try {
      await ShiftLocalStorage.initHandle();
      const idbRaw = await ShiftLocalStorage.idbGet(ShiftLocalStorage.DATA_KEY);
      if (idbRaw && typeof idbRaw === 'string') {
        const idbParsed = JSON.parse(idbRaw);
        const idbHasData = (idbParsed.people && idbParsed.people.length > 0) ||
          Object.values(idbParsed.projects || {}).some(p => p.entries && p.entries.length > 0);
        if (this.isEmpty() && idbHasData) {
          this.state = this.migrateState(idbParsed);
          this.save(false);
          return true;
        }
      }
      if (this.state) {
        await ShiftLocalStorage.idbSet(ShiftLocalStorage.DATA_KEY, JSON.stringify(this.state));
      }
    } catch (e) {}
    return false;
  },

  importStateFromBackup(parsed) {
    this.clearHistory();
    this.cleanupLegacyStorage();
    this.state = this.migrateState(parsed);
    this.save(false);
    return this.state;
  },

  save(markDirty = true) {
    if (markDirty) this.state.dirtyBackup = true;
    const active = this.getActiveProject();
    if (active) {
      this.state.roles = this.cloneData(active.roles);
      this.state.extras = this.cloneData(active.extras);
    }
    const json = JSON.stringify(this.state);
    try {
      localStorage.setItem(this.KEY_PRIMARY, json);
    } catch (e) {
      this.cleanupLegacyStorage();
      try {
        localStorage.setItem(this.KEY_PRIMARY, json);
      } catch (err) {
        console.warn('ShiftDB: localStorage недоступен, работа в оперативной памяти', err);
      }
    }
    ShiftLocalStorage.idbSet(ShiftLocalStorage.DATA_KEY, json);
    if (ShiftLocalStorage.fileHandle) {
      ShiftLocalStorage.writeToLinkedFile(this.state, false);
    }
  },

  isEmpty() {
    if (!this.state) return true;
    const hasPeople = Array.isArray(this.state.people) && this.state.people.length > 0;
    const hasEntries = Object.values(this.state.projects || {}).some(p => Array.isArray(p.entries) && p.entries.length > 0);
    return !hasPeople && !hasEntries;
  },

  resetAll() {
    this.clearHistory();
    this.cleanupLegacyStorage();
    ShiftLocalStorage.unlinkFile();
    try {
      localStorage.removeItem(this.KEY_PRIMARY);
    } catch (e) {}
    this.state = this.createDefaultState();
    this.save(false);
    return this.state;
  },

  getActiveProject() {
    return this.state.projects[this.state.activeProjectId] || Object.values(this.state.projects)[0];
  },

  getProjectRoles(proj = null) {
    const p = proj || this.getActiveProject();
    if (!p.roles || !p.roles.length) p.roles = this.defaultRoles();
    return p.roles;
  },

  getProjectExtras(proj = null) {
    const p = proj || this.getActiveProject();
    if (!p.extras) p.extras = this.defaultExtras();
    return p.extras;
  },

  resetProjectPrice(proj = null) {
    this.recordHistory();
    const p = proj || this.getActiveProject();
    p.roles = this.defaultRoles();
    p.extras = this.defaultExtras();
    this.save();
  },

  getPersonRates(person, proj = null) {
    if (person && person.useCustomRates && person.customRates) return person.customRates;
    const roles = this.getProjectRoles(proj);
    return roles.find(r => r.id === person.roleId) || roles[0];
  },

  getConsecutiveDays(projectId, personId, targetDateStr) {
    const proj = this.state.projects[projectId];
    if (!proj || !personId || !targetDateStr) return 1;
    const personDates = new Set(
      proj.entries.filter(e => !e.isRental && e.personId === personId && e.date < targetDateStr).map(e => e.date)
    );
    let streak = 1;
    const cursor = new Date(targetDateStr + 'T12:00:00');
    while (true) {
      cursor.setDate(cursor.getDate() - 1);
      const prevStr = cursor.toISOString().slice(0, 10);
      if (personDates.has(prevStr)) streak++;
      else break;
    }
    return streak;
  },

  getPreviousEntry(projectId, personId, currStartISO, excludeId = null) {
    const proj = this.state.projects[projectId];
    if (!proj || !personId) return null;
    const currTs = new Date(currStartISO).getTime();
    const prevList = proj.entries
      .filter(e => !e.isRental && e.id !== excludeId && e.personId === personId && new Date(e.endISO).getTime() <= currTs)
      .sort((a, b) => new Date(a.endISO).getTime() - new Date(b.endISO).getTime());
    return prevList.length ? prevList[prevList.length - 1] : null;
  },

  recalculateProjectChain(projectId = null) {
    const proj = projectId ? this.state.projects[projectId] : this.getActiveProject();
    if (!proj || !Array.isArray(proj.entries)) return;

    const extras = this.getProjectExtras(proj);
    const minGap = proj.gapEnabled ? Number(proj.gapHours || 10) : 0;

    const sorted = [...proj.entries].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.startTime || '').localeCompare(b.startTime || '');
    });

    sorted.forEach(entry => {
      if (entry.isRental) {
        entry.calc = ShiftCalc.calculateEntry(entry);
        return;
      }

      const iso = ShiftCalc.computeShiftISOs(entry.date, entry.startTime, entry.endTime, !!entry.plus24);
      entry.startISO = iso.startISO;
      entry.endISO = iso.endISO;

      const prev = this.getPreviousEntry(proj.id, entry.personId, entry.startISO, entry.id);
      entry.gapHours = prev
        ? ShiftCalc.calcGapShortage(prev.endISO, entry.startISO, minGap, proj.roundStep)
        : 0;

      const streak = this.getConsecutiveDays(proj.id, entry.personId, entry.date);
      entry.isDay7 = streak >= 7;
      entry.lunchMode = proj.lunchMode;
      entry.roundStep = proj.roundStep;
      if (!Number.isFinite(Number(entry.controlPRRRate))) {
        entry.controlPRRRate = Number(extras.controlPRR || 0);
      }

      entry.calc = ShiftCalc.calculateEntry(entry);
    });
  },

  markBackupClean() {
    this.state.dirtyBackup = false;
    this.save(false);
  },

  async restoreFromIndexedDBIfNeeded() {
    ShiftLocalStorage.onStatusChange = () => {
      if (typeof App !== 'undefined' && typeof App.updateLocalFileUI === 'function') {
        App.updateLocalFileUI();
      }
    };
    return await this.syncFromIndexedDB();
  },

  getLinkedFileStatus() {
    const supported = ShiftLocalStorage.canAutoWriteFile();
    const linked = !!ShiftLocalStorage.fileHandle;
    const fileName = linked ? (ShiftLocalStorage.fileHandle.name || 'shift_amp_diary.json') : '';
    const lastSync = ShiftLocalStorage.lastFileSyncAt
      ? ShiftLocalStorage.lastFileSyncAt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
      : '';
    return { supported, linked, fileName, lastSync };
  },

  async linkLocalFile() {
    const res = await ShiftLocalStorage.linkFile(this.state);
    if (res && res.ok) {
      return { ok: true, fileName: res.name || 'shift_amp_diary.json' };
    }
    if (res && res.reason === 'unsupported') {
      return { ok: false, error: 'Браузер не поддерживает прямую автозапись файла на диск.' };
    }
    if (res && res.reason === 'error') {
      return { ok: false, error: 'Не удалось привязать файл. Попробуйте выбрать другую папку.' };
    }
    return { ok: false };
  },

  async syncToLinkedFile(askPermission = true) {
    const ok = await ShiftLocalStorage.writeToLinkedFile(this.state, askPermission);
    return ok ? { ok: true } : { ok: false, error: 'Нет разрешения на запись в файл. Нажмите «Сменить файл».' };
  },

  async unlinkLocalFile() {
    await ShiftLocalStorage.unlinkFile();
  },

  async shareBackupFile(filename) {
    const shared = await ShiftLocalStorage.shareFile(this.state, filename);
    return shared ? { ok: true } : { ok: false, fallback: true };
  }
};

