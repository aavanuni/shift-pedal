const App = {
  selectedPersonId: null,
  shiftCat: 'ad',
  timeOfDay: 'day',
  dayType: 'shift',
  plus24: false,
  lunch1: false,
  lunch2: false,
  hasPerDiem: false,
  isDay7: false,
  controlLoad: false,
  controlUnload: false,
  loadLight: false,
  loadGrip: false,
  loadHours: 0,
  activeTabName: 'diary',

  getShiftHours() {
    if (this.shiftCat === 'cinema') {
      return this.timeOfDay === 'night' ? 11 : 12;
    }
    return this.timeOfDay === 'night' ? 9 : 10;
  },

  formatDateEU(isoDate) {
    if (!isoDate || !isoDate.includes('-')) return isoDate || '';
    const [y, m, d] = isoDate.split('-');
    return `${d}.${m}.${y.slice(-2)}`;
  },

  escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  async init() {
    ShiftDB.load();
    this.requestPersistence();
    this.initTabs();
    this.initHistoryControls();
    this.initProjectControls();
    this.initDiaryControls();
    if (typeof DiaryUI !== 'undefined') {
      DiaryUI.init();
    }
    this.initPeopleTab();
    this.initPriceTab();
    this.initBackupTab();

    document.getElementById('shiftDate').value = new Date().toISOString().slice(0, 10);
    this.applyDefaultShiftTimes();
    this.updatePlus24Hint();
    this.switchTab('diary');

    if (typeof ShiftDB.restoreFromIndexedDBIfNeeded === 'function') {
      const restored = await ShiftDB.restoreFromIndexedDBIfNeeded();
      if (restored) {
        this.selectedPersonId = null;
        this.resetShiftEditor(false);
        this.refreshAll();
      }
    }
    this.updateLocalFileUI();

    if ('serviceWorker' in navigator) {
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
      navigator.serviceWorker.register('./sw.js?v=1.4.2').catch(() => {});
    }
  },

  applyDefaultShiftTimes() {
    const def = ShiftCalc.getDefaultTimes(this.shiftCat, this.timeOfDay);
    document.getElementById('startTime').value = def.startTime;
    document.getElementById('endTime').value = def.endTime;
    this.plus24 = false;
    this.updatePlus24Hint();
  },

  async requestPersistence() {
    try {
      const el = document.getElementById('storageStatusText');
      if (!el) return;
      if (navigator.storage && navigator.storage.persist) {
        const granted = await navigator.storage.persist();
        el.textContent = granted
          ? 'IndexedDB + Persistent Storage активны: данные защищены от очистки системой.'
          : 'IndexedDB активна (двойное локальное хранение). Для полной гарантии привяжите файл ниже.';
      } else {
        el.textContent = 'IndexedDB активна (локальное хранилище устройства).';
      }
    } catch (e) {}
  },

  updateLocalFileUI() {
    if (typeof ShiftDB === 'undefined' || typeof ShiftDB.getLinkedFileStatus !== 'function') return;
    const info = ShiftDB.getLinkedFileStatus();
    const statusEl = document.getElementById('linkedFileStatusText')
      || document.getElementById('fileSyncStatus')
      || document.getElementById('localFileStatus');
    const linkBtn = document.getElementById('linkLocalFileBtn');
    const syncBtn = document.getElementById('syncLocalFileBtn');
    const unlinkBtn = document.getElementById('unlinkLocalFileBtn');

    if (!info.supported) {
      if (linkBtn) linkBtn.classList.add('hidden');
      if (syncBtn) syncBtn.classList.add('hidden');
      if (unlinkBtn) unlinkBtn.classList.add('hidden');
      if (statusEl) {
        statusEl.textContent = 'Автозапись в файл на диске доступна в Chrome/Edge на компьютере. На телефоне и в Safari используйте «Поделиться бэкапом» или «Скачать бэкап».';
      }
      return;
    }

    if (linkBtn) linkBtn.classList.remove('hidden');

    if (info.linked) {
      if (statusEl) {
        statusEl.textContent = `Привязан файл: ${info.fileName}${info.lastSync ? ` (сохранено в ${info.lastSync})` : ''}`;
      }
      if (linkBtn) linkBtn.textContent = 'Сменить файл (.json)';
      if (syncBtn) syncBtn.classList.remove('hidden');
      if (unlinkBtn) unlinkBtn.classList.remove('hidden');
    } else {
      if (statusEl) statusEl.textContent = 'Файл автосохранения на диске не привязан';
      if (linkBtn) linkBtn.textContent = 'Привязать файл автосохранения (.json)';
      if (syncBtn) syncBtn.classList.add('hidden');
      if (unlinkBtn) unlinkBtn.classList.add('hidden');
    }
  },

  // --- УПРАВЛЕНИЕ ОТОБРАЖЕНИЕМ ВЕРХНЕГО БЛОКА ПРОЕКТА ---
  updateProjectFaceplateVisibility(tabName) {
    const faceplate = document.getElementById('projectFaceplate');
    const switchesRack = document.getElementById('projectSwitchesRack');
    if (!faceplate) return;

    if (tabName === 'diary') {
      faceplate.classList.remove('hidden', 'compact-mode');
      if (switchesRack) switchesRack.classList.remove('hidden');
    } else if (tabName === 'price') {
      faceplate.classList.remove('hidden');
      faceplate.classList.add('compact-mode');
      if (switchesRack) switchesRack.classList.add('hidden');
    } else {
      faceplate.classList.add('hidden');
    }
  },

  switchTab(tabName) {
    this.activeTabName = tabName;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + tabName));
    this.updateProjectFaceplateVisibility(tabName);
    this.refreshAll();
  },

  initTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.onclick = () => this.switchTab(btn.dataset.tab);
    });
  },

  // --- КНОПКИ UNDO / REDO И ГОРЯЧИЕ КЛАВИШИ ---
  initHistoryControls() {
    const undoBtn = document.getElementById('undoBtn');
    const redoBtn = document.getElementById('redoBtn');

    const performUndo = () => {
      if (ShiftDB.undo()) {
        this.resetShiftEditor(false);
        this.refreshAll();
      }
    };
    const performRedo = () => {
      if (ShiftDB.redo()) {
        this.resetShiftEditor(false);
        this.refreshAll();
      }
    };

    if (undoBtn) undoBtn.onclick = performUndo;
    if (redoBtn) redoBtn.onclick = performRedo;

    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      const isMod = e.metaKey || e.ctrlKey;
      if (!isMod) return;

      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        performUndo();
      } else if ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y') {
        e.preventDefault();
        performRedo();
      }
    });
  },

  updateHistoryButtons() {
    const undoBtn = document.getElementById('undoBtn');
    const redoBtn = document.getElementById('redoBtn');
    if (undoBtn) undoBtn.disabled = !ShiftDB.canUndo();
    if (redoBtn) redoBtn.disabled = !ShiftDB.canRedo();
  },

  initProjectControls() {
    const sel = document.getElementById('projectSelect');
    sel.onchange = () => {
      ShiftDB.state.activeProjectId = sel.value;
      ShiftDB.save(false);
      this.applyPersonRatesToForm();
      this.refreshAll();
    };

    const renameBtn = document.getElementById('renameProjectBtn');
    if (renameBtn) {
      renameBtn.onclick = () => {
        const proj = ShiftDB.getActiveProject();
        const nextName = prompt('Новое название проекта:', proj.name);
        if (nextName === null) return;
        const trimmed = nextName.trim();
        if (!trimmed || trimmed === proj.name) return;
        ShiftDB.recordHistory();
        proj.name = trimmed;
        ShiftDB.save();
        this.refreshAll();
      };
    }

    document.getElementById('createProjectBtn').onclick = () => {
      const inp = document.getElementById('newProjectInput');
      const name = inp.value.trim();
      if (!name) return;
      ShiftDB.recordHistory();
      const id = 'proj_' + Date.now();
      ShiftDB.state.projects[id] = ShiftDB.createDefaultProject(id, name);
      ShiftDB.state.activeProjectId = id;
      inp.value = '';
      ShiftDB.save();
      this.applyPersonRatesToForm();
      this.refreshAll();
    };

    document.querySelectorAll('#lunchModeSwitch button').forEach(btn => {
      btn.onclick = () => {
        ShiftDB.recordHistory();
        const proj = ShiftDB.getActiveProject();
        proj.lunchMode = btn.dataset.val;
        ShiftDB.recalculateProjectChain(proj.id);
        ShiftDB.save();
        this.refreshAll();
      };
    });

    document.querySelectorAll('#roundModeSwitch button').forEach(btn => {
      btn.onclick = () => {
        ShiftDB.recordHistory();
        const proj = ShiftDB.getActiveProject();
        proj.roundStep = Number(btn.dataset.val);
        ShiftDB.recalculateProjectChain(proj.id);
        ShiftDB.save();
        this.refreshAll();
      };
    });

    document.querySelectorAll('#gapToggleSwitch button').forEach(btn => {
      btn.onclick = () => {
        ShiftDB.recordHistory();
        const proj = ShiftDB.getActiveProject();
        proj.gapEnabled = btn.dataset.val === 'on';
        ShiftDB.recalculateProjectChain(proj.id);
        ShiftDB.save();
        this.refreshAll();
      };
    });

    const gapRange = document.getElementById('customGapRange');
    const gapInput = document.getElementById('customGapInput');
    const syncGap = (rawVal, commit = false) => {
      const val = Math.max(0, Math.min(20, Number(rawVal) || 0));
      const proj = ShiftDB.getActiveProject();
      if (commit) ShiftDB.recordHistory();
      proj.gapHours = val;
      gapRange.value = val;
      gapInput.value = val;
      if (commit) {
        ShiftDB.recalculateProjectChain(proj.id);
        ShiftDB.save();
        this.refreshAll();
      } else {
        this.updateLivePreview();
      }
    };
    gapRange.oninput = () => syncGap(gapRange.value, false);
    gapRange.onchange = () => syncGap(gapRange.value, true);
    gapInput.onchange = () => syncGap(gapInput.value, true);
  },

  updatePlus24Hint() {
    const startTime = document.getElementById('startTime').value || '08:00';
    const endTime = document.getElementById('endTime').value || '18:00';
    const baseDur = ShiftCalc.getRawDuration(startTime, endTime, false);
    const btn = document.getElementById('btnPlus24');
    btn.classList.toggle('active', this.plus24);
    btn.classList.toggle('hint-glow', !this.plus24 && baseDur < 6);
  },

  syncLoadingControls() {
    document.getElementById('btnLoadLight').classList.toggle('active', this.loadLight);
    document.getElementById('btnLoadGrip').classList.toggle('active', this.loadGrip);
  },

  initDiaryControls() {
    const searchInp = document.getElementById('personSearchInput');
    const dropdown = document.getElementById('personDropdown');
    const emptyTip = document.getElementById('emptyPeopleTooltip');

    emptyTip.onclick = () => this.switchTab('people');

    const showDropdown = () => {
      if (!ShiftDB.state.people.length) return;
      const roles = ShiftDB.getProjectRoles();
      const q = searchInp.value.trim().toLowerCase();
      const matches = ShiftDB.state.people.filter(p => {
        const role = roles.find(r => r.id === p.roleId)?.name || '';
        return p.name.toLowerCase().includes(q) || (p.phone || '').toLowerCase().includes(q) || role.toLowerCase().includes(q);
      });

      dropdown.innerHTML = matches.length
        ? matches.map(p => {
            const role = roles.find(r => r.id === p.roleId)?.name || '';
            return `<div class="dropdown-item" data-id="${this.escapeHtml(p.id)}"><span><b>${this.escapeHtml(p.name)}</b> <small>(${this.escapeHtml(role)})</small></span><small>${this.escapeHtml(p.phone || '')}</small></div>`;
          }).join('')
        : '<div class="dropdown-item">Нет совпадений</div>';

      dropdown.classList.remove('hidden');
      dropdown.querySelectorAll('.dropdown-item[data-id]').forEach(item => {
        item.onclick = () => {
          this.selectPersonForShift(item.dataset.id);
          dropdown.classList.add('hidden');
          searchInp.value = '';
        };
      });
    };

    searchInp.onfocus = showDropdown;
    searchInp.oninput = showDropdown;
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search-person-box')) dropdown.classList.add('hidden');
    });

    document.querySelectorAll('#formatSwitch button').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('#formatSwitch button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.shiftCat = btn.dataset.val;
        if (!document.getElementById('editingEntryId').value) {
          this.applyDefaultShiftTimes();
        }
        this.applyPersonRatesToForm();
      };
    });

    document.querySelectorAll('#timeOfDaySwitch button').forEach(btn => {
      btn.onclick = () => {
        if (this.dayType === 'scout') return;
        document.querySelectorAll('#timeOfDaySwitch button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.timeOfDay = btn.dataset.val;
        if (!document.getElementById('editingEntryId').value) {
          this.applyDefaultShiftTimes();
        }
        this.updateLivePreview();
      };
    });

    document.querySelectorAll('#dayTypeSwitch button').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('#dayTypeSwitch button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.dayType = btn.dataset.val;
        document.getElementById('timeOfDayUnit').classList.toggle('dimmed', this.dayType === 'scout');
        this.updateLivePreview();
      };
    });

    document.getElementById('btnPlus24').onclick = () => {
      this.plus24 = !this.plus24;
      this.updatePlus24Hint();
      this.updateLivePreview();
    };

    const loadRange = document.getElementById('loadHoursRange');
    const loadInput = document.getElementById('loadHours');
    const syncLoadHours = (rawVal) => {
      const v = Math.max(0, Math.min(24, Number(rawVal) || 0));
      this.loadHours = v;
      loadRange.value = Math.min(10, v);
      loadInput.value = v;
      this.updateLivePreview();
    };
    loadRange.oninput = () => syncLoadHours(loadRange.value);
    loadInput.oninput = () => syncLoadHours(loadInput.value);

    const bindToggle = (id, prop, afterFn) => {
      document.getElementById(id).onclick = (e) => {
        this[prop] = !this[prop];
        e.currentTarget.classList.toggle('active', this[prop]);
        if (afterFn) afterFn();
        this.updateLivePreview();
      };
    };
    bindToggle('btnLunch1', 'lunch1');
    bindToggle('btnLunch2', 'lunch2');
    bindToggle('btnPerDiem', 'hasPerDiem');
    bindToggle('btnDay7', 'isDay7');
    bindToggle('btnControlLoad', 'controlLoad');
    bindToggle('btnControlUnload', 'controlUnload');
    bindToggle('btnLoadLight', 'loadLight', () => this.syncLoadingControls());
    bindToggle('btnLoadGrip', 'loadGrip', () => this.syncLoadingControls());

    ['shiftDate', 'startTime', 'endTime', 'inBaseRate', 'inOtRate', 'inGapRate', 'inPerDiemRate', 'inTransport', 'inTaxi'].forEach(id => {
      document.getElementById(id).oninput = () => {
        if (id === 'shiftDate') {
          document.getElementById('shiftDateDisplay').textContent = this.formatDateEU(document.getElementById('shiftDate').value);
          this.checkPersonStreak();
        }
        if (id === 'startTime' || id === 'endTime') {
          this.updatePlus24Hint();
        }
        this.updateLivePreview();
      };
    });

    document.getElementById('saveShiftBtn').onclick = () => this.saveShiftEntry();
    document.getElementById('cancelEditBtn').onclick = () => this.resetShiftEditor();
    document.getElementById('copyPrevDayBtn').onclick = () => this.copyPreviousDay();
  },

  selectPersonForShift(personId, keepRates = false) {
    this.selectedPersonId = personId;
    const p = ShiftDB.state.people.find(x => x.id === personId);
    if (!p) return;
    const roles = ShiftDB.getProjectRoles();
    const role = roles.find(r => r.id === p.roleId)?.name || '';
    document.getElementById('selectedPersonTitle').textContent = `${p.name} — ${role}`;
    if (!keepRates) this.applyPersonRatesToForm();
    this.checkPersonStreak();
  },

  applyPersonRatesToForm() {
    if (!this.selectedPersonId) return;
    const p = ShiftDB.state.people.find(x => x.id === this.selectedPersonId);
    if (!p) return;
    const rates = ShiftDB.getPersonRates(p);
    document.getElementById('inBaseRate').value = (this.shiftCat === 'ad' ? rates.rateAd : rates.rateCin) || 0;
    document.getElementById('inOtRate').value = (this.shiftCat === 'ad' ? rates.otAd : rates.otCin) || 0;
    document.getElementById('inGapRate').value = rates.gap || 0;
    document.getElementById('inPerDiemRate').value = rates.perDiem || 0;
    this.updateLivePreview();
  },

  checkPersonStreak() {
    const badge = document.getElementById('streakBadge');
    const btnDay7 = document.getElementById('btnDay7');
    if (!this.selectedPersonId) return badge.classList.add('hidden');
    const dateStr = document.getElementById('shiftDate').value;
    const streak = ShiftDB.getConsecutiveDays(ShiftDB.state.activeProjectId, this.selectedPersonId, dateStr);

    badge.classList.remove('hidden', 'warn6', 'danger7');
    if (streak === 6) {
      badge.textContent = '6-й день подряд';
      badge.classList.add('warn6');
      if (!document.getElementById('editingEntryId').value) {
        this.isDay7 = false;
        btnDay7.classList.remove('active');
      }
    } else if (streak >= 7) {
      badge.textContent = `${streak}-й день подряд (×2)`;
      badge.classList.add('danger7');
      if (!document.getElementById('editingEntryId').value) {
        this.isDay7 = true;
        btnDay7.classList.add('active');
      }
    } else {
      badge.classList.add('hidden');
      if (!document.getElementById('editingEntryId').value) {
        this.isDay7 = false;
        btnDay7.classList.remove('active');
      }
    }
    this.updateLivePreview();
  },

  buildCurrentPayload() {
    const proj = ShiftDB.getActiveProject();
    const extras = ShiftDB.getProjectExtras(proj);
    const date = document.getElementById('shiftDate').value;
    const comment = document.getElementById('shiftComment').value.trim();
    const startTime = document.getElementById('startTime').value || '08:00';
    const endTime = document.getElementById('endTime').value || '18:00';

    const iso = ShiftCalc.computeShiftISOs(date, startTime, endTime, this.plus24);

    const minGap = proj.gapEnabled ? Number(proj.gapHours || 10) : 0;
    const editId = document.getElementById('editingEntryId').value;
    const prev = this.selectedPersonId
      ? ShiftDB.getPreviousEntry(proj.id, this.selectedPersonId, iso.startISO, editId)
      : null;
    const gapHours = prev
      ? ShiftCalc.calcGapShortage(prev.endISO, iso.startISO, minGap, proj.roundStep)
      : 0;

    const shiftHours = this.getShiftHours();
    const isScout = this.dayType === 'scout';

    const payload = {
      date,
      comment,
      startTime,
      endTime,
      plus24: this.plus24,
      startISO: iso.startISO,
      endISO: iso.endISO,
      shiftHours,
      category: this.shiftCat,
      timeOfDay: this.timeOfDay,
      isScout,
      lunchMode: proj.lunchMode,
      roundStep: proj.roundStep,
      lunch1: this.lunch1,
      lunch2: this.lunch2,
      hasPerDiem: this.hasPerDiem,
      isDay7: this.isDay7,
      controlLoad: this.controlLoad,
      controlUnload: this.controlUnload,
      controlPRRRate: Number(extras.controlPRR || 0),
      loadLight: false,
      loadGrip: false,
      loadHours: this.loadHours,
      gapHours,
      baseRate: Number(document.getElementById('inBaseRate').value) || 0,
      otRate: Number(document.getElementById('inOtRate').value) || 0,
      gapRate: Number(document.getElementById('inGapRate').value) || 0,
      perDiemRate: Number(document.getElementById('inPerDiemRate').value) || 0,
      transport: Number(document.getElementById('inTransport').value) || 0,
      taxi: Number(document.getElementById('inTaxi').value) || 0
    };
    payload.calc = ShiftCalc.calculateEntry(payload);
    return payload;
  },

  buildRentalPayload(date, comment, loadLight, loadGrip) {
    const extras = ShiftDB.getProjectExtras();
    const labels = [];
    if (loadLight) labels.push('Погрузка Свет');
    if (loadGrip) labels.push('Погрузка Грип');

    const payload = {
      isRental: true,
      date,
      comment,
      startTime: '—',
      endTime: '—',
      startISO: `${date}T00:00:00.000Z`,
      endISO: `${date}T00:00:00.000Z`,
      shiftHours: 0,
      category: 'rental',
      loadLight: !!loadLight,
      loadGrip: !!loadGrip,
      loadLightRate: Number(extras.loadLight || 0),
      loadGripRate: Number(extras.loadGrip || 0),
      loadHours: 0,
      gapHours: 0,
      baseRate: 0,
      otRate: 0,
      gapRate: 0,
      perDiemRate: 0,
      transport: 0,
      taxi: 0
    };
    payload.calc = ShiftCalc.calculateEntry(payload);
    return {
      id: 'rent_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      personId: '__rental__',
      personName: 'Рентал (ПРР)',
      roleName: labels.join(' + '),
      ...payload
    };
  },

  updateLivePreview() {
    const extras = ShiftDB.getProjectExtras();
    let rentalAdd = 0;
    if (this.loadLight) rentalAdd += Number(extras.loadLight || 0);
    if (this.loadGrip) rentalAdd += Number(extras.loadGrip || 0);

    if (!this.selectedPersonId && rentalAdd > 0) {
      document.getElementById('livePreview').textContent =
        `Предрасчёт (только рентал): ${rentalAdd.toLocaleString('ru-RU')} ₽`;
      return;
    }

    const p = this.buildCurrentPayload();
    const gapNote = p.gapHours > 0 ? ` | Разрыв: ${p.gapHours} ч` : '';
    const scoutNote = p.isScout ? ' | Скаут 50%' : '';
    const rentalNote = rentalAdd > 0 ? ` + Рентал: ${rentalAdd.toLocaleString('ru-RU')} ₽` : '';
    document.getElementById('livePreview').textContent =
      `Предрасчёт: ${p.calc.total.toLocaleString('ru-RU')} ₽ (П-ка: ${p.calc.ot.totalOtHours} ч${gapNote}${scoutNote})${rentalNote}`;
  },

  saveShiftEntry() {
    const proj = ShiftDB.getActiveProject();
    const editId = document.getElementById('editingEntryId').value;
    const date = document.getElementById('shiftDate').value;
    const comment = document.getElementById('shiftComment').value.trim();

    if (editId) {
      const idx = proj.entries.findIndex(e => e.id === editId);
      if (idx >= 0 && proj.entries[idx].isRental) {
        if (!this.loadLight && !this.loadGrip) return alert('Выберите хотя бы одну кнопку погрузки рентала');
        ShiftDB.recordHistory();
        const updated = this.buildRentalPayload(date, comment, this.loadLight, this.loadGrip);
        updated.id = editId;
        proj.entries[idx] = updated;
        this.resetShiftEditor(false);
        ShiftDB.save();
        this.refreshAll();
        return;
      }
    }

    if (!this.selectedPersonId) {
      if (!this.loadLight && !this.loadGrip) {
        return alert('Выберите сотрудника из списка или нажмите «Погрузка Свет» / «Погрузка Грип»');
      }
      ShiftDB.recordHistory();
      proj.entries.push(this.buildRentalPayload(date, comment, this.loadLight, this.loadGrip));
      this.resetShiftEditor(false);
      ShiftDB.save();
      this.refreshAll();
      return;
    }

    const person = ShiftDB.state.people.find(x => x.id === this.selectedPersonId);
    const roles = ShiftDB.getProjectRoles(proj);
    const role = roles.find(r => r.id === person.roleId)?.name || '';
    const p = this.buildCurrentPayload();

    ShiftDB.recordHistory();

    const entryData = {
      id: editId || ('ent_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
      personId: person.id,
      personName: person.name,
      roleName: role,
      ...p
    };

    if (editId) {
      const idx = proj.entries.findIndex(e => e.id === editId);
      if (idx >= 0) proj.entries[idx] = entryData;
    } else {
      proj.entries.push(entryData);
    }

    if (this.loadLight || this.loadGrip) {
      proj.entries.push(this.buildRentalPayload(date, comment, this.loadLight, this.loadGrip));
    }

    ShiftDB.recalculateProjectChain(proj.id);
    this.resetShiftEditor(false);
    ShiftDB.save();
    this.refreshAll();
  },

  editEntry(id) {
    const proj = ShiftDB.getActiveProject();
    const e = proj.entries.find(x => x.id === id);
    if (!e) return;

    if (typeof DiaryUI !== 'undefined' && DiaryUI.formCollapsed) {
      DiaryUI.formCollapsed = false;
      document.getElementById('shiftFormBody')?.classList.remove('hidden');
      const tBtn = document.getElementById('toggleFormCollapseBtn');
      if (tBtn) tBtn.textContent = 'Свернуть ▴';
    }

    document.getElementById('editingEntryId').value = e.id;
    document.getElementById('shiftDate').value = e.date;
    document.getElementById('shiftDateDisplay').textContent = this.formatDateEU(e.date);
    document.getElementById('shiftComment').value = e.comment || '';

    if (e.isRental) {
      this.loadLight = !!e.loadLight;
      this.loadGrip = !!e.loadGrip;
      this.syncLoadingControls();
      document.getElementById('selectedPersonTitle').textContent = 'Редактирование: Погрузка от рентала';
      document.getElementById('saveShiftBtn').textContent = 'Сохранить рентал';
      document.getElementById('cancelEditBtn').classList.remove('hidden');
      this.updateLivePreview();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    document.getElementById('startTime').value = e.startTime;
    document.getElementById('endTime').value = e.endTime;
    this.plus24 = !!e.plus24;
    this.updatePlus24Hint();

    this.shiftCat = e.category || 'ad';
    this.timeOfDay = e.timeOfDay || ([9, 11].includes(e.shiftHours) ? 'night' : 'day');
    this.dayType = e.isScout ? 'scout' : 'shift';

    document.querySelectorAll('#formatSwitch button').forEach(b => b.classList.toggle('active', b.dataset.val === this.shiftCat));
    document.querySelectorAll('#timeOfDaySwitch button').forEach(b => b.classList.toggle('active', b.dataset.val === this.timeOfDay));
    document.querySelectorAll('#dayTypeSwitch button').forEach(b => b.classList.toggle('active', b.dataset.val === this.dayType));
    document.getElementById('timeOfDayUnit').classList.toggle('dimmed', this.dayType === 'scout');

    this.lunch1 = !!e.lunch1;
    this.lunch2 = !!e.lunch2;
    this.hasPerDiem = !!e.hasPerDiem;
    this.isDay7 = !!e.isDay7;
    this.controlLoad = !!e.controlLoad;
    this.controlUnload = !!e.controlUnload;
    this.loadLight = false;
    this.loadGrip = false;

    document.getElementById('btnLunch1').classList.toggle('active', this.lunch1);
    document.getElementById('btnLunch2').classList.toggle('active', this.lunch2);
    document.getElementById('btnPerDiem').classList.toggle('active', this.hasPerDiem);
    document.getElementById('btnDay7').classList.toggle('active', this.isDay7);
    document.getElementById('btnControlLoad').classList.toggle('active', this.controlLoad);
    document.getElementById('btnControlUnload').classList.toggle('active', this.controlUnload);

    this.loadHours = Number(e.loadHours || 0);
    document.getElementById('loadHoursRange').value = Math.min(10, this.loadHours);
    document.getElementById('loadHours').value = this.loadHours;
    this.syncLoadingControls();

    document.getElementById('inBaseRate').value = e.baseRate;
    document.getElementById('inOtRate').value = e.otRate;
    document.getElementById('inGapRate').value = e.gapRate;
    document.getElementById('inPerDiemRate').value = e.perDiemRate;
    document.getElementById('inTransport').value = e.transport || 0;
    document.getElementById('inTaxi').value = e.taxi || 0;

    this.selectPersonForShift(e.personId, true);
    document.getElementById('saveShiftBtn').textContent = 'Сохранить изменения';
    document.getElementById('cancelEditBtn').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  resetShiftEditor(refresh = true) {
    document.getElementById('editingEntryId').value = '';
    document.getElementById('shiftComment').value = '';
    this.plus24 = false;
    this.loadLight = false;
    this.loadGrip = false;
    this.syncLoadingControls();
    this.updatePlus24Hint();
    if (!this.selectedPersonId) {
      document.getElementById('selectedPersonTitle').textContent = 'Выберите сотрудника из списка выше';
    }
    document.getElementById('saveShiftBtn').textContent = 'Записать в дневник';
    document.getElementById('cancelEditBtn').classList.add('hidden');
    if (refresh) this.updateLivePreview();
  },

  copyPreviousDay() {
    const proj = ShiftDB.getActiveProject();
    const extras = ShiftDB.getProjectExtras(proj);
    const targetDate = document.getElementById('shiftDate').value;
    const personEntries = proj.entries.filter(e => !e.isRental);
    if (!personEntries.length) return alert('В проекте пока нет прошлых смен для копирования');

    const prevDates = [...new Set(personEntries.filter(e => e.date < targetDate).map(e => e.date))].sort();
    const sourceDate = prevDates.length ? prevDates[prevDates.length - 1] : personEntries[personEntries.length - 1].date;
    const sourceEntries = personEntries.filter(e => e.date === sourceDate);

    ShiftDB.recordHistory();

    sourceEntries.forEach((src, i) => {
      const cat = src.category === 'cinema' ? 'cinema' : 'ad';
      const tod = src.timeOfDay === 'night' || [9, 11].includes(src.shiftHours) ? 'night' : 'day';
      const defTimes = ShiftCalc.getDefaultTimes(cat, tod);
      const iso = ShiftCalc.computeShiftISOs(targetDate, defTimes.startTime, defTimes.endTime, false);

      const copy = {
        id: 'ent_' + Date.now() + '_' + i + '_' + Math.random().toString(36).slice(2, 5),
        personId: src.personId,
        personName: src.personName,
        roleName: src.roleName,
        date: targetDate,
        comment: '',
        startTime: defTimes.startTime,
        endTime: defTimes.endTime,
        plus24: false,
        startISO: iso.startISO,
        endISO: iso.endISO,
        shiftHours: defTimes.shiftHours,
        category: cat,
        timeOfDay: tod,
        isScout: !!src.isScout,
        lunchMode: proj.lunchMode,
        roundStep: proj.roundStep,
        lunch1: false,
        lunch2: false,
        hasPerDiem: false,
        isDay7: false,
        controlLoad: false,
        controlUnload: false,
        controlPRRRate: Number(extras.controlPRR || 0),
        loadLight: false,
        loadGrip: false,
        loadHours: 0,
        gapHours: 0,
        baseRate: Number(src.baseRate || 0),
        otRate: Number(src.otRate || 0),
        gapRate: Number(src.gapRate || 0),
        perDiemRate: Number(src.perDiemRate || 0),
        transport: 0,
        taxi: 0
      };
      copy.calc = ShiftCalc.calculateEntry(copy);
      proj.entries.push(copy);
    });

    ShiftDB.recalculateProjectChain(proj.id);
    if (typeof DiaryUI !== 'undefined') {
      DiaryUI.expandedDates.add(targetDate);
    }
    ShiftDB.save();
    this.refreshAll();
  },

  deleteEntry(id) {
    if (!confirm('Удалить запись из дневника?')) return;
    ShiftDB.recordHistory();
    const proj = ShiftDB.getActiveProject();
    proj.entries = proj.entries.filter(e => e.id !== id);
    ShiftDB.recalculateProjectChain(proj.id);
    ShiftDB.save();
    this.refreshAll();
  },

  initPeopleTab() {
    const chk = document.getElementById('pCustomRatesCheck');
    chk.onchange = () => document.getElementById('pCustomRatesBox').classList.toggle('hidden', !chk.checked);

    document.getElementById('savePersonBtn').onclick = () => {
      const name = document.getElementById('pName').value.trim();
      if (!name) return alert('Введите ФИО');
      ShiftDB.recordHistory();
      const editId = document.getElementById('editPersonId').value;
      const personObj = {
        id: editId || 'per_' + Date.now(),
        name,
        phone: document.getElementById('pPhone').value.trim(),
        roleId: document.getElementById('pRoleSelect').value,
        useCustomRates: chk.checked,
        customRates: {
          rateAd: Number(document.getElementById('pRateAd').value) || 0,
          rateCin: Number(document.getElementById('pRateCin').value) || 0,
          otAd: Number(document.getElementById('pOtAd').value) || 0,
          otCin: Number(document.getElementById('pOtCin').value) || 0,
          gap: Number(document.getElementById('pGap').value) || 0,
          perDiem: Number(document.getElementById('pPerDiem').value) || 0
        }
      };

      if (editId) {
        const idx = ShiftDB.state.people.findIndex(p => p.id === editId);
        if (idx >= 0) {
          const prev = ShiftDB.state.people[idx];
          personObj.nameEdited = prev.nameEdited || (prev.name !== personObj.name);
          ShiftDB.state.people[idx] = personObj;
          const roles = ShiftDB.getProjectRoles();
          const newRoleName = roles.find(r => r.id === personObj.roleId)?.name || '';
          Object.values(ShiftDB.state.projects).forEach(proj => {
            (proj.entries || []).forEach(ent => {
              if (!ent.isRental && ent.personId === editId) {
                ent.personName = personObj.name;
                if (newRoleName) ent.roleName = newRoleName;
                if (personObj.nameEdited) ent.nameEdited = true;
              }
            });
          });
        }
      } else {
        personObj.nameEdited = false;
        ShiftDB.state.people.push(personObj);
      }

      document.getElementById('editPersonId').value = '';
      document.getElementById('pName').value = '';
      document.getElementById('pPhone').value = '';
      chk.checked = false;
      document.getElementById('pCustomRatesBox').classList.add('hidden');
      ShiftDB.save();
      this.refreshAll();
    };

    document.getElementById('filterPeopleInput').oninput = () => this.renderPeopleList();
  },

  initPriceTab() {
    document.getElementById('addRoleBtn').onclick = () => {
      const inp = document.getElementById('newRoleName');
      const name = inp.value.trim();
      if (!name) return;
      ShiftDB.recordHistory();
      const roles = ShiftDB.getProjectRoles();
      roles.push({
        id: 'r_' + Date.now(),
        name,
        rateAd: 14400,
        rateCin: 12000,
        otAd: 3200,
        otCin: 2600,
        gap: 3500,
        perDiem: 2000
      });
      inp.value = '';
      ShiftDB.save();
      this.refreshAll();
    };

    document.getElementById('applyIndexBtn').onclick = () => {
      const pct = Number(document.getElementById('indexPercent').value) || 0;
      if (!pct) return;
      ShiftDB.recordHistory();
      const mult = 1 + pct / 100;
      const roles = ShiftDB.getProjectRoles();
      roles.forEach(r => {
        ['rateAd', 'rateCin', 'otAd', 'otCin', 'gap', 'perDiem'].forEach(k => {
          r[k] = Math.round((r[k] * mult) / 50) * 50;
        });
      });
      const extras = ShiftDB.getProjectExtras();
      ['controlPRR', 'loadLight', 'loadGrip'].forEach(k => {
        extras[k] = Math.round((extras[k] * mult) / 50) * 50;
      });
      ShiftDB.save();
      this.refreshAll();
    };

    const resetPriceBtn = document.getElementById('resetProjectPriceBtn');
    if (resetPriceBtn) {
      resetPriceBtn.onclick = () => {
        const proj = ShiftDB.getActiveProject();
        if (!confirm(`Сбросить прайс проекта «${proj.name}» к стандартным ставкам по умолчанию?`)) return;
        ShiftDB.resetProjectPrice(proj);
        this.applyPersonRatesToForm();
        this.refreshAll();
      };
    }

    ['exControlPRR', 'exLoadLight', 'exLoadGrip'].forEach(id => {
      document.getElementById(id).onchange = (e) => {
        ShiftDB.recordHistory();
        const extras = ShiftDB.getProjectExtras();
        const map = { exControlPRR: 'controlPRR', exLoadLight: 'loadLight', exLoadGrip: 'loadGrip' };
        extras[map[id]] = Math.max(0, Number(e.target.value) || 0);
        ShiftDB.save();
        this.updateLivePreview();
      };
    });
  },

  downloadJsonFile(filename) {
    const blob = new Blob([JSON.stringify(ShiftDB.state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  },

  initBackupTab() {
    document.getElementById('downloadBackupBtn').onclick = () => {
      const dateTag = this.formatDateEU(new Date().toISOString().slice(0, 10)).replace(/\./g, '-');
      this.downloadJsonFile(`shift_amp_backup_${dateTag}.json`);
      ShiftDB.markBackupClean();
      this.refreshAll();
    };

    const linkBtn = document.getElementById('linkLocalFileBtn');
    if (linkBtn && typeof ShiftDB.linkLocalFile === 'function') {
      linkBtn.onclick = async () => {
        const res = await ShiftDB.linkLocalFile();
        this.updateLocalFileUI();
        if (res && res.ok) {
          this.refreshAll();
          alert(`Файл «${res.fileName}» привязан. Теперь все изменения дневника будут записываться в него автоматически.`);
        } else if (res && res.error) {
          alert(res.error);
        }
      };
    }

    const syncBtn = document.getElementById('syncLocalFileBtn');
    if (syncBtn && typeof ShiftDB.syncToLinkedFile === 'function') {
      syncBtn.onclick = async () => {
        const res = await ShiftDB.syncToLinkedFile(true);
        this.updateLocalFileUI();
        if (res && res.ok) {
          ShiftDB.markBackupClean();
          this.refreshAll();
        } else if (res && res.error) {
          alert(res.error);
        }
      };
    }

    const unlinkBtn = document.getElementById('unlinkLocalFileBtn');
    if (unlinkBtn && typeof ShiftDB.unlinkLocalFile === 'function') {
      unlinkBtn.onclick = async () => {
        await ShiftDB.unlinkLocalFile();
        this.updateLocalFileUI();
      };
    }

    const shareBtn = document.getElementById('shareLocalFileBtn');
    if (shareBtn && typeof ShiftDB.shareBackupFile === 'function') {
      shareBtn.onclick = async () => {
        const dateTag = this.formatDateEU(new Date().toISOString().slice(0, 10)).replace(/\./g, '-');
        const res = await ShiftDB.shareBackupFile(`shift_amp_backup_${dateTag}.json`);
        if (res && res.ok) {
          ShiftDB.markBackupClean();
          this.refreshAll();
        } else if (res && res.fallback) {
          this.downloadJsonFile(`shift_amp_backup_${dateTag}.json`);
          ShiftDB.markBackupClean();
          this.refreshAll();
        }
      };
    }

    document.getElementById('uploadBackupInput').onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed || typeof parsed !== 'object' || !parsed.projects) throw new Error();
          ShiftDB.importStateFromBackup(parsed);
          this.selectedPersonId = null;
          this.resetShiftEditor(false);
          this.refreshAll();
          alert('База успешно восстановлена и смигрирована!');
        } catch {
          alert('Неверный формат файла бэкапа');
        }
      };
      reader.readAsText(file);
    };

    document.getElementById('clearCacheBtn').onclick = async () => {
      try {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const reg of regs) await reg.unregister();
        }
        if ('caches' in window) {
          const keys = await caches.keys();
          for (const key of keys) await caches.delete(key);
        }
      } catch (e) {}
      window.location.reload();
    };

    document.getElementById('resetDbBtn').onclick = () => {
      if (!confirm('Внимание! Вы собираетесь полностью удалить все проекты, смены и персонал. Продолжить?')) return;
      if (!ShiftDB.isEmpty()) {
        const dateTag = this.formatDateEU(new Date().toISOString().slice(0, 10)).replace(/\./g, '-');
        this.downloadJsonFile(`shift-amp-AUTO-BACKUP-${dateTag}.json`);
      }
      if (!confirm('Страховочная копия сформирована. Подтвердите окончательный сброс базы с нуля:')) return;
      ShiftDB.resetAll();
      this.selectedPersonId = null;
      document.getElementById('selectedPersonTitle').textContent = 'Выберите сотрудника из списка выше';
      this.resetShiftEditor(false);
      this.refreshAll();
      alert('База сброшена до заводских настроек.');
    };

    document.getElementById('exportExcelBtn').onclick = () => {
      const proj = ShiftDB.getActiveProject();
      const filtered = typeof DiaryUI !== 'undefined' ? DiaryUI.getFilteredEntries(proj) : proj.entries;
      const isFiltered = typeof DiaryUI !== 'undefined' ? DiaryUI.isFilterActive() : false;
      const filterDesc = typeof DiaryUI !== 'undefined' ? DiaryUI.getFilterDescription(proj) : '';
      ShiftExcel.exportFiltered(proj, filtered, isFiltered, filterDesc);
    };
  },

  refreshAll() {
    const proj = ShiftDB.getActiveProject();
    const roles = ShiftDB.getProjectRoles(proj);
    const extras = ShiftDB.getProjectExtras(proj);

    document.getElementById('shiftDateDisplay').textContent = this.formatDateEU(document.getElementById('shiftDate').value);
    document.getElementById('backupLed').classList.toggle('dirty', !!ShiftDB.state.dirtyBackup);
    this.updateHistoryButtons();
    this.updateLocalFileUI();

    const priceTitleEl = document.getElementById('priceProjectTitle');
    if (priceTitleEl) {
      priceTitleEl.textContent = `Прайс проекта: ${proj.name}`;
    }

    const hasPeople = ShiftDB.state.people.length > 0;
    document.getElementById('personSearchInput').classList.toggle('hidden', !hasPeople);
    document.getElementById('emptyPeopleTooltip').classList.toggle('hidden', hasPeople);

    const sel = document.getElementById('projectSelect');
    sel.innerHTML = Object.values(ShiftDB.state.projects)
      .map(p => `<option value="${this.escapeHtml(p.id)}" ${p.id === proj.id ? 'selected' : ''}>${this.escapeHtml(p.name)}</option>`).join('');

    document.querySelectorAll('#lunchModeSwitch button').forEach(b => b.classList.toggle('active', b.dataset.val === proj.lunchMode));
    document.querySelectorAll('#roundModeSwitch button').forEach(b => b.classList.toggle('active', Number(b.dataset.val) === proj.roundStep));
    document.querySelectorAll('#gapToggleSwitch button').forEach(b => b.classList.toggle('active', (b.dataset.val === 'on') === !!proj.gapEnabled));

    document.getElementById('customGapBox').classList.toggle('hidden', !proj.gapEnabled);
    document.getElementById('customGapRange').value = proj.gapHours ?? 10;
    document.getElementById('customGapInput').value = proj.gapHours ?? 10;

    document.getElementById('exControlPRR').value = extras.controlPRR;
    document.getElementById('exLoadLight').value = extras.loadLight;
    document.getElementById('exLoadGrip').value = extras.loadGrip;

    const roleSel = document.getElementById('pRoleSelect');
    roleSel.innerHTML = roles.map(r => `<option value="${this.escapeHtml(r.id)}">${this.escapeHtml(r.name)}</option>`).join('');

    if (typeof DiaryUI !== 'undefined') {
      DiaryUI.render();
    }
    this.renderPeopleList();
    this.renderPriceTable();
    this.updateLivePreview();
  },

  renderPeopleList() {
    const q = document.getElementById('filterPeopleInput').value.trim().toLowerCase();
    const box = document.getElementById('peopleList');
    const roles = ShiftDB.getProjectRoles();
    const list = ShiftDB.state.people.filter(p => {
      const role = roles.find(r => r.id === p.roleId)?.name || '';
      return p.name.toLowerCase().includes(q) || (p.phone || '').toLowerCase().includes(q) || role.toLowerCase().includes(q);
    });

    box.innerHTML = list.map(p => {
      const role = roles.find(r => r.id === p.roleId)?.name || '';
      return `<div class="person-card">
        <div><b>${this.escapeHtml(p.name)}</b> — ${this.escapeHtml(role)} <small>(${this.escapeHtml(p.phone || 'без тел.')})</small></div>
        <div>
          <button class="metal-btn" onclick="App.editPerson('${this.escapeHtml(p.id)}')">Изм.</button>
          <button class="metal-btn" onclick="App.deletePerson('${this.escapeHtml(p.id)}')">✕</button>
        </div>
      </div>`;
    }).join('') || 'Список пуст. Добавьте первого сотрудника выше.';
  },

  editPerson(id) {
    const p = ShiftDB.state.people.find(x => x.id === id);
    if (!p) return;
    document.getElementById('editPersonId').value = p.id;
    document.getElementById('pName').value = p.name;
    document.getElementById('pPhone').value = p.phone;
    document.getElementById('pRoleSelect').value = p.roleId;
    const chk = document.getElementById('pCustomRatesCheck');
    chk.checked = !!p.useCustomRates;
    document.getElementById('pCustomRatesBox').classList.toggle('hidden', !chk.checked);
    const r = p.customRates || ShiftDB.getPersonRates(p);
    ['RateAd', 'RateCin', 'OtAd', 'OtCin', 'Gap', 'PerDiem'].forEach(k => {
      const key = k.charAt(0).toLowerCase() + k.slice(1);
      document.getElementById('p' + k).value = r[key] || 0;
    });
  },

  deletePerson(id) {
    if (!confirm('Удалить сотрудника из базы?')) return;
    ShiftDB.recordHistory();
    ShiftDB.state.people = ShiftDB.state.people.filter(p => p.id !== id);
    ShiftDB.save();
    this.refreshAll();
  },

  renderPriceTable() {
    const tbody = document.querySelector('#priceTable tbody');
    const roles = ShiftDB.getProjectRoles();
    tbody.innerHTML = roles.map(r => `<tr>
      <td><b>${this.escapeHtml(r.name)}</b></td>
      ${['rateAd', 'rateCin', 'otAd', 'otCin', 'gap', 'perDiem'].map(k =>
        `<td><input type="number" value="${r[k]}" style="width:85px;" onchange="App.updateRoleRate('${this.escapeHtml(r.id)}','${k}',this.value)" /></td>`
      ).join('')}
      <td><button class="metal-btn" onclick="App.deleteRole('${this.escapeHtml(r.id)}')">✕</button></td>
    </tr>`).join('');
  },

  updateRoleRate(roleId, field, val) {
    const roles = ShiftDB.getProjectRoles();
    const role = roles.find(r => r.id === roleId);
    if (role) {
      ShiftDB.recordHistory();
      role[field] = Number(val) || 0;
      ShiftDB.save();
      this.applyPersonRatesToForm();
    }
  },

  deleteRole(roleId) {
    if (!confirm('Удалить должность из прайса проекта?')) return;
    const proj = ShiftDB.getActiveProject();
    if (proj.roles.length <= 1) return alert('В прайсе должна оставаться хотя бы одна должность');
    ShiftDB.recordHistory();
    proj.roles = proj.roles.filter(r => r.id !== roleId);
    ShiftDB.save();
    this.refreshAll();
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => App.init());
} else {
  App.init();
}
