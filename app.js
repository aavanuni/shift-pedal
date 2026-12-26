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

  init() {
    ShiftDB.load();
    this.requestPersistence();
    this.initTabs();
    this.initProjectControls();
    this.initDiaryControls();
    this.initPeopleTab();
    this.initPriceTab();
    this.initBackupTab();

    document.getElementById('shiftDate').value = new Date().toISOString().slice(0, 10);
    this.updatePlus24Hint();
    this.refreshAll();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  },

  async requestPersistence() {
    try {
      const el = document.getElementById('storageStatusText');
      if (!el) return;
      if (navigator.storage && navigator.storage.persist) {
        const granted = await navigator.storage.persist();
        el.textContent = granted
          ? 'Защита памяти браузера активна (Persistent Storage включён) + работает двойная теневая копия.'
          : 'Работает двойная теневая копия в памяти браузера. Рекомендуем регулярно скачивать файл бэкапа.';
      } else {
        el.textContent = 'Работает двойная теневая копия в памяти браузера.';
      }
    } catch (e) {}
  },

  switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + tabName));
    this.refreshAll();
  },

  initTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.onclick = () => this.switchTab(btn.dataset.tab);
    });
  },

  initProjectControls() {
    const sel = document.getElementById('projectSelect');
    sel.onchange = () => { ShiftDB.state.activeProjectId = sel.value; ShiftDB.save(false); this.refreshAll(); };

    document.getElementById('createProjectBtn').onclick = () => {
      const inp = document.getElementById('newProjectInput');
      const name = inp.value.trim();
      if (!name) return;
      const id = 'proj_' + Date.now();
      ShiftDB.state.projects[id] = { id, name, lunchMode: 'modest', roundStep: 0.5, gapEnabled: false, gapHours: 10, entries: [] };
      ShiftDB.state.activeProjectId = id;
      inp.value = '';
      ShiftDB.save();
      this.refreshAll();
    };

    document.querySelectorAll('#lunchModeSwitch button').forEach(btn => {
      btn.onclick = () => { ShiftDB.getActiveProject().lunchMode = btn.dataset.val; ShiftDB.save(); this.refreshAll(); };
    });
    document.querySelectorAll('#roundModeSwitch button').forEach(btn => {
      btn.onclick = () => { ShiftDB.getActiveProject().roundStep = Number(btn.dataset.val); ShiftDB.save(); this.refreshAll(); };
    });
    document.querySelectorAll('#gapToggleSwitch button').forEach(btn => {
      btn.onclick = () => {
        const proj = ShiftDB.getActiveProject();
        proj.gapEnabled = btn.dataset.val === 'on';
        ShiftDB.save();
        this.refreshAll();
      };
    });

    const gapRange = document.getElementById('customGapRange');
    const gapInput = document.getElementById('customGapInput');
    const syncGap = (rawVal) => {
      const val = Math.max(0, Math.min(20, Number(rawVal) || 0));
      const proj = ShiftDB.getActiveProject();
      proj.gapHours = val;
      gapRange.value = val;
      gapInput.value = val;
      ShiftDB.save();
      this.updateLivePreview();
    };
    gapRange.oninput = () => syncGap(gapRange.value);
    gapInput.oninput = () => syncGap(gapInput.value);
  },

  updatePlus24Hint() {
    const startTime = document.getElementById('startTime').value || '09:00';
    const endTime = document.getElementById('endTime').value || '21:00';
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
      const q = searchInp.value.trim().toLowerCase();
      const matches = ShiftDB.state.people.filter(p => {
        const role = ShiftDB.state.roles.find(r => r.id === p.roleId)?.name || '';
        return p.name.toLowerCase().includes(q) || (p.phone || '').toLowerCase().includes(q) || role.toLowerCase().includes(q);
      });

      dropdown.innerHTML = matches.length
        ? matches.map(p => {
            const role = ShiftDB.state.roles.find(r => r.id === p.roleId)?.name || '';
            return `<div class="dropdown-item" data-id="${p.id}"><span><b>${p.name}</b> <small>(${role})</small></span><small>${p.phone || ''}</small></div>`;
          }).join('')
        : '<div class="dropdown-item">Нет совпадений</div>';

      dropdown.classList.remove('hidden');
      dropdown.querySelectorAll('.dropdown-item[data-id]').forEach(item => {
        item.onclick = () => { this.selectPersonForShift(item.dataset.id); dropdown.classList.add('hidden'); searchInp.value = ''; };
      });
    };

    searchInp.onfocus = showDropdown;
    searchInp.oninput = showDropdown;
    document.addEventListener('click', (e) => { if (!e.target.closest('.search-person-box')) dropdown.classList.add('hidden'); });

    document.querySelectorAll('#formatSwitch button').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('#formatSwitch button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.shiftCat = btn.dataset.val;
        this.applyPersonRatesToForm();
      };
    });

    document.querySelectorAll('#timeOfDaySwitch button').forEach(btn => {
      btn.onclick = () => {
        if (this.dayType === 'scout') return;
        document.querySelectorAll('#timeOfDaySwitch button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.timeOfDay = btn.dataset.val;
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
      const v = Math.max(0, Math.min(10, Number(rawVal) || 0));
      this.loadHours = v;
      loadRange.value = v;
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
    const role = ShiftDB.state.roles.find(r => r.id === p.roleId)?.name || '';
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
      if (!document.getElementById('editingEntryId').value) { this.isDay7 = false; btnDay7.classList.remove('active'); }
    } else if (streak >= 7) {
      badge.textContent = `${streak}-й день подряд (×2)`;
      badge.classList.add('danger7');
      if (!document.getElementById('editingEntryId').value) { this.isDay7 = true; btnDay7.classList.add('active'); }
    } else {
      badge.classList.add('hidden');
      if (!document.getElementById('editingEntryId').value) { this.isDay7 = false; btnDay7.classList.remove('active'); }
    }
    this.updateLivePreview();
  },

  buildCurrentPayload() {
    const proj = ShiftDB.getActiveProject();
    const extras = ShiftDB.state.extras || ShiftDB.defaultExtras();
    const date = document.getElementById('shiftDate').value;
    const comment = document.getElementById('shiftComment').value.trim();
    const startTime = document.getElementById('startTime').value || '09:00';
    const endTime = document.getElementById('endTime').value || '21:00';

    const startDt = new Date(`${date}T${startTime}:00`);
    let endDt = new Date(`${date}T${endTime}:00`);
    if (endDt <= startDt) endDt.setDate(endDt.getDate() + 1);
    if (this.plus24) endDt.setDate(endDt.getDate() + 1);

    const minGap = proj.gapEnabled ? Number(proj.gapHours || 10) : 0;
    const editId = document.getElementById('editingEntryId').value;
    const prev = this.selectedPersonId
      ? ShiftDB.getPreviousEntry(proj.id, this.selectedPersonId, startDt.toISOString(), editId)
      : null;
    const gapHours = prev
      ? ShiftCalc.calcGapShortage(prev.endISO, startDt.toISOString(), minGap, proj.roundStep)
      : 0;

    const shiftHours = this.getShiftHours();
    const isScout = this.dayType === 'scout';

    const payload = {
      date, comment, startTime, endTime,
      plus24: this.plus24,
      startISO: startDt.toISOString(),
      endISO: endDt.toISOString(),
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
    const extras = ShiftDB.state.extras || ShiftDB.defaultExtras();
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
    const extras = ShiftDB.state.extras || ShiftDB.defaultExtras();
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
      proj.entries.push(this.buildRentalPayload(date, comment, this.loadLight, this.loadGrip));
      this.resetShiftEditor(false);
      ShiftDB.save();
      this.refreshAll();
      return;
    }

    const person = ShiftDB.state.people.find(x => x.id === this.selectedPersonId);
    const role = ShiftDB.state.roles.find(r => r.id === person.roleId)?.name || '';
    const p = this.buildCurrentPayload();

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

    this.resetShiftEditor(false);
    ShiftDB.save();
    this.refreshAll();
  },

  editEntry(id) {
    const proj = ShiftDB.getActiveProject();
    const e = proj.entries.find(x => x.id === id);
    if (!e) return;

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
    document.getElementById('loadHoursRange').value = this.loadHours;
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
    const extras = ShiftDB.state.extras || ShiftDB.defaultExtras();
    const targetDate = document.getElementById('shiftDate').value;
    const personEntries = proj.entries.filter(e => !e.isRental);
    if (!personEntries.length) return alert('В проекте пока нет прошлых смен для копирования');

    const prevDates = [...new Set(personEntries.filter(e => e.date < targetDate).map(e => e.date))].sort();
    const sourceDate = prevDates.length ? prevDates[prevDates.length - 1] : personEntries[personEntries.length - 1].date;
    const sourceEntries = personEntries.filter(e => e.date === sourceDate);

    sourceEntries.forEach((src, i) => {
      const startDt = new Date(`${targetDate}T${src.startTime}:00`);
      let endDt = new Date(`${targetDate}T${src.endTime}:00`);
      if (endDt <= startDt) endDt.setDate(endDt.getDate() + 1);
      if (src.plus24) endDt.setDate(endDt.getDate() + 1);

      const minGap = proj.gapEnabled ? Number(proj.gapHours || 10) : 0;
      const prev = ShiftDB.getPreviousEntry(proj.id, src.personId, startDt.toISOString());
      const gapHours = prev ? ShiftCalc.calcGapShortage(prev.endISO, startDt.toISOString(), minGap, proj.roundStep) : 0;
      const streak = ShiftDB.getConsecutiveDays(proj.id, src.personId, targetDate);

      const copy = {
        ...src,
        id: 'ent_' + Date.now() + '_' + i,
        date: targetDate,
        startISO: startDt.toISOString(),
        endISO: endDt.toISOString(),
        gapHours,
        isDay7: streak >= 7,
        lunchMode: proj.lunchMode,
        roundStep: proj.roundStep,
        controlPRRRate: Number(extras.controlPRR || 0)
      };
      copy.calc = ShiftCalc.calculateEntry(copy);
      proj.entries.push(copy);
    });

    ShiftDB.save();
    this.refreshAll();
  },

  initPeopleTab() {
    const chk = document.getElementById('pCustomRatesCheck');
    chk.onchange = () => document.getElementById('pCustomRatesBox').classList.toggle('hidden', !chk.checked);

    document.getElementById('savePersonBtn').onclick = () => {
      const name = document.getElementById('pName').value.trim();
      if (!name) return alert('Введите ФИО');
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
        if (idx >= 0) ShiftDB.state.people[idx] = personObj;
      } else {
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
      ShiftDB.state.roles.push({
        id: 'r_' + Date.now(), name, rateAd: 14400, rateCin: 12000, otAd: 3200, otCin: 2600, gap: 3500, perDiem: 2000
      });
      inp.value = '';
      ShiftDB.save();
      this.refreshAll();
    };

    document.getElementById('applyIndexBtn').onclick = () => {
      const pct = Number(document.getElementById('indexPercent').value) || 0;
      if (!pct) return;
      const mult = 1 + pct / 100;
      ShiftDB.state.roles.forEach(r => {
        ['rateAd', 'rateCin', 'otAd', 'otCin', 'gap', 'perDiem'].forEach(k => {
          r[k] = Math.round((r[k] * mult) / 50) * 50;
        });
      });
      if (!ShiftDB.state.extras) ShiftDB.state.extras = ShiftDB.defaultExtras();
      ['controlPRR', 'loadLight', 'loadGrip'].forEach(k => {
        ShiftDB.state.extras[k] = Math.round((ShiftDB.state.extras[k] * mult) / 50) * 50;
      });
      ShiftDB.save();
      this.refreshAll();
    };

    ['exControlPRR', 'exLoadLight', 'exLoadGrip'].forEach(id => {
      document.getElementById(id).onchange = (e) => {
        if (!ShiftDB.state.extras) ShiftDB.state.extras = ShiftDB.defaultExtras();
        const map = { exControlPRR: 'controlPRR', exLoadLight: 'loadLight', exLoadGrip: 'loadGrip' };
        ShiftDB.state.extras[map[id]] = Math.max(0, Number(e.target.value) || 0);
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

    document.getElementById('uploadBackupInput').onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed.projects || !parsed.roles) throw new Error();
          ShiftDB.state = parsed;
          ShiftDB.save(false);
          this.refreshAll();
          alert('База успешно восстановлена!');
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

    document.getElementById('exportExcelBtn').onclick = () => this.exportProjectExcel();
  },

  exportProjectExcel() {
    const proj = ShiftDB.getActiveProject();
    if (!proj.entries.length) return alert('В проекте пока нет записей');
    if (typeof XLSX === 'undefined') return alert('Файл xlsx.full.min.js не найден');

    const sorted = [...proj.entries].sort((a, b) => a.date.localeCompare(b.date));
    const todayStr = this.formatDateEU(new Date().toISOString().slice(0, 10));
    let totalSum = 0;
    let totalRentalSum = 0;

    const sheet1Rows = [
      [`СМЕТА: ${proj.name.toUpperCase()} (${todayStr})`], [],
      ['Дата', 'ФИО', 'Должность', 'Смена', 'Время', 'Ставка', 'П-ка ×1', 'П-ка ×2', 'П-ка ×4', 'Погр. (ч)', 'Погр. рентал (₽)', 'Разрыв', 'Суточные', 'Транспорт', 'Итого (₽)', 'Комментарий']
    ];

    const summaryMap = {};
    let prevDate = null;

    sorted.forEach(e => {
      if (prevDate && prevDate !== e.date) sheet1Rows.push([]);
      prevDate = e.date;
      totalSum += e.calc.total;

      if (e.isRental) {
        totalRentalSum += e.calc.total;
        sheet1Rows.push([
          this.formatDateEU(e.date), 'Рентал (ПРР)', e.roleName,
          'ПРР', '—', 0,
          0, 0, 0,
          0, e.calc.total, 0,
          0, 0, e.calc.total,
          e.comment || ''
        ]);
        return;
      }

      const shiftLabel = e.isScout
        ? `Скаут ${e.category === 'ad' ? 'Рекл' : 'Кино'}`
        : `${e.shiftHours}ч ${e.category === 'ad' ? 'Рекл' : 'Кино'}`;
      const timeLabel = `${e.startTime}-${e.endTime}${e.plus24 ? ' (+24ч)' : ''}`;

      sheet1Rows.push([
        this.formatDateEU(e.date), e.personName, e.roleName,
        shiftLabel, timeLabel, e.baseRate,
        e.calc.ot.h1, e.calc.ot.h2, e.calc.ot.h4,
        e.loadHours || 0, 0, e.gapHours || 0,
        e.hasPerDiem ? e.perDiemRate : 0,
        (e.transport || 0) + (e.taxi || 0), e.calc.total,
        e.comment || ''
      ]);

      if (!summaryMap[e.personId]) {
        summaryMap[e.personId] = { name: e.personName, role: e.roleName, shifts: 0, otHours: 0, loadHours: 0, total: 0 };
      }
      summaryMap[e.personId].shifts += 1;
      summaryMap[e.personId].otHours += e.calc.ot.totalOtHours;
      summaryMap[e.personId].loadHours += (e.loadHours || 0);
      summaryMap[e.personId].total += e.calc.total;
    });

    sheet1Rows.push([], ['ИТОГО ПО ПРОЕКТУ:', '', '', '', '', '', '', '', '', '', totalRentalSum, '', '', '', totalSum, '']);

    const sheet2Rows = [
      [`СВОДКА ПО ПЕРСОНАЛУ: ${proj.name.toUpperCase()} (${todayStr})`], [],
      ['ФИО', 'Должность', 'Смен', 'П-ка (ч)', 'Погр. (ч)', 'Итого (₽)']
    ];
    Object.values(summaryMap).forEach(s => {
      sheet2Rows.push([s.name, s.role, s.shifts, s.otHours, s.loadHours, s.total]);
    });
    if (totalRentalSum > 0) {
      sheet2Rows.push(['Погрузка от рентала (ПРР)', 'Свет / Грип', '', '', '', totalRentalSum]);
    }
    sheet2Rows.push([], ['ВСЕГО:', '', '', '', '', totalSum]);

    const border = { top: { style: 'thin', color: { rgb: 'CBD5E1' } }, bottom: { style: 'thin', color: { rgb: 'CBD5E1' } }, left: { style: 'thin', color: { rgb: 'CBD5E1' } }, right: { style: 'thin', color: { rgb: 'CBD5E1' } } };
    const stTitle = { font: { bold: true, sz: 13, color: { rgb: '1E293B' } } };
    const stHead = { font: { bold: true, sz: 10, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '27272A' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, border };
    const stCell = { font: { sz: 10, color: { rgb: '18181B' } }, alignment: { vertical: 'center' }, border };
    const stTotal = { font: { bold: true, sz: 11, color: { rgb: '18181B' } }, fill: { fgColor: { rgb: 'FDE68A' } }, alignment: { vertical: 'center' }, border };

    const styleSheet = (ws, rows, widths, moneyCols) => {
      ws['!cols'] = widths.map(w => ({ wch: w }));
      ws['!rows'] = rows.map((_, r) => ({ hpt: r === 0 ? 24 : r === 2 ? 28 : 20 }));
      const lastRow = rows.length - 1;
      Object.keys(ws).forEach(addr => {
        if (addr[0] === '!') return;
        const { r, c } = XLSX.utils.decode_cell(addr);
        if (r === 0) ws[addr].s = stTitle;
        else if (r === 2) ws[addr].s = stHead;
        else if (r === lastRow) ws[addr].s = stTotal;
        else if (rows[r] && rows[r].length) ws[addr].s = stCell;
        if (ws[addr].t === 'n' && moneyCols.includes(c)) ws[addr].z = '#,##0';
      });
    };

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.aoa_to_sheet(sheet1Rows);
    const ws2 = XLSX.utils.aoa_to_sheet(sheet2Rows);
    styleSheet(ws1, sheet1Rows, [10, 15, 14, 12, 14, 10, 7, 7, 7, 8, 12, 8, 10, 10, 12, 22], [5, 10, 12, 13, 14]);
    styleSheet(ws2, sheet2Rows, [20, 15, 8, 9, 9, 13], [5]);

    XLSX.utils.book_append_sheet(wb, ws1, 'Смета');
    XLSX.utils.book_append_sheet(wb, ws2, 'Сводка по персоналу');
    XLSX.writeFile(wb, `Смета_${proj.name}_${todayStr}.xlsx`);
  },

  refreshAll() {
    const proj = ShiftDB.getActiveProject();
    const extras = ShiftDB.state.extras || ShiftDB.defaultExtras();
    document.getElementById('shiftDateDisplay').textContent = this.formatDateEU(document.getElementById('shiftDate').value);
    document.getElementById('backupLed').classList.toggle('dirty', !!ShiftDB.state.dirtyBackup);

    const hasPeople = ShiftDB.state.people.length > 0;
    document.getElementById('personSearchInput').classList.toggle('hidden', !hasPeople);
    document.getElementById('emptyPeopleTooltip').classList.toggle('hidden', hasPeople);

    const sel = document.getElementById('projectSelect');
    sel.innerHTML = Object.values(ShiftDB.state.projects)
      .map(p => `<option value="${p.id}" ${p.id === proj.id ? 'selected' : ''}>${p.name}</option>`).join('');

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
    roleSel.innerHTML = ShiftDB.state.roles.map(r => `<option value="${r.id}">${r.name}</option>`).join('');

    this.renderDiaryTable();
    this.renderPeopleList();
    this.renderPriceTable();
    this.updateLivePreview();
  },

  renderDiaryTable() {
    const proj = ShiftDB.getActiveProject();
    const tbody = document.querySelector('#diaryTable tbody');
    const sorted = [...proj.entries].sort((a, b) => b.date.localeCompare(a.date));
    let totalSum = 0;

    const dayTotals = {};
    sorted.forEach(e => {
      dayTotals[e.date] = (dayTotals[e.date] || 0) + e.calc.total;
      totalSum += e.calc.total;
    });

    let lastDate = null;
    const htmlRows = [];

    sorted.forEach(e => {
      if (e.date !== lastDate) {
        lastDate = e.date;
        htmlRows.push(`<tr class="day-divider-row">
          <td colspan="9">Дата: ${this.formatDateEU(e.date)} — Итого за день: ${dayTotals[e.date].toLocaleString('ru-RU')} ₽</td>
        </tr>`);
      }

      const commentHtml = e.comment ? `<span class="entry-comment-tag">${e.comment}</span>` : '';

      if (e.isRental) {
        htmlRows.push(`<tr>
          <td>${this.formatDateEU(e.date)}</td>
          <td><b>Рентал (ПРР)</b><br><small>${e.roleName}</small>${commentHtml}</td>
          <td>ПРР</td>
          <td>—</td>
          <td>Фикс рентала</td>
          <td>—</td>
          <td>—</td>
          <td><b>${e.calc.total.toLocaleString('ru-RU')} ₽</b></td>
          <td style="white-space:nowrap;">
            <button class="metal-btn" onclick="App.editEntry('${e.id}')" title="Редактировать">✎</button>
            <button class="metal-btn" onclick="App.deleteEntry('${e.id}')" title="Удалить">✕</button>
          </td>
        </tr>`);
        return;
      }

      const loadParts = [];
      if (e.loadHours) loadParts.push(`Погр: ${e.loadHours}ч`);
      if (e.controlLoad) loadParts.push('Контр. погр.');
      if (e.controlUnload) loadParts.push('Контр. разгр.');

      const otText = `П-ка: ${e.calc.ot.totalOtHours}ч` + (loadParts.length ? ` | ${loadParts.join(', ')}` : '');
      const extras = (e.hasPerDiem ? e.perDiemRate : 0) + (e.transport || 0) + (e.taxi || 0);
      const shiftTypeTxt = e.isScout ? 'Скаут' : `${e.shiftHours}ч`;

      htmlRows.push(`<tr>
        <td>${this.formatDateEU(e.date)}</td>
        <td><b>${e.personName}</b><br><small>${e.roleName}${e.isDay7 ? ' (7-й дн ×2)' : ''}</small>${commentHtml}</td>
        <td>${shiftTypeTxt}</td>
        <td>${e.startTime}–${e.endTime}${e.plus24 ? ' (+24ч)' : ''}</td>
        <td>${otText}</td>
        <td>${e.gapHours ? e.gapHours + 'ч' : '—'}</td>
        <td>${extras ? extras + ' ₽' : '—'}</td>
        <td><b>${e.calc.total.toLocaleString('ru-RU')} ₽</b></td>
        <td style="white-space:nowrap;">
          <button class="metal-btn" onclick="App.editEntry('${e.id}')" title="Редактировать">✎</button>
          <button class="metal-btn" onclick="App.deleteEntry('${e.id}')" title="Удалить">✕</button>
        </td>
      </tr>`);
    });

    tbody.innerHTML = htmlRows.join('');
    document.getElementById('projectSummary').textContent =
      `Проект: ${proj.name} | Записей: ${sorted.length} | Итого смета: ${totalSum.toLocaleString('ru-RU')} ₽`;
  },

  deleteEntry(id) {
    if (!confirm('Удалить запись из дневника?')) return;
    const proj = ShiftDB.getActiveProject();
    proj.entries = proj.entries.filter(e => e.id !== id);
    ShiftDB.save();
    this.refreshAll();
  },

  renderPeopleList() {
    const q = document.getElementById('filterPeopleInput').value.trim().toLowerCase();
    const box = document.getElementById('peopleList');
    const list = ShiftDB.state.people.filter(p => {
      const role = ShiftDB.state.roles.find(r => r.id === p.roleId)?.name || '';
      return p.name.toLowerCase().includes(q) || (p.phone || '').toLowerCase().includes(q) || role.toLowerCase().includes(q);
    });

    box.innerHTML = list.map(p => {
      const role = ShiftDB.state.roles.find(r => r.id === p.roleId)?.name || '';
      return `<div class="person-card">
        <div><b>${p.name}</b> — ${role} <small>(${p.phone || 'без тел.'})</small></div>
        <div>
          <button class="metal-btn" onclick="App.editPerson('${p.id}')">Изм.</button>
          <button class="metal-btn" onclick="App.deletePerson('${p.id}')">✕</button>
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
    ShiftDB.state.people = ShiftDB.state.people.filter(p => p.id !== id);
    ShiftDB.save();
    this.refreshAll();
  },

  renderPriceTable() {
    const tbody = document.querySelector('#priceTable tbody');
    tbody.innerHTML = ShiftDB.state.roles.map(r => `<tr>
      <td><b>${r.name}</b></td>
      ${['rateAd', 'rateCin', 'otAd', 'otCin', 'gap', 'perDiem'].map(k =>
        `<td><input type="number" value="${r[k]}" style="width:85px;" onchange="App.updateRoleRate('${r.id}','${k}',this.value)" /></td>`
      ).join('')}
      <td><button class="metal-btn" onclick="App.deleteRole('${r.id}')">✕</button></td>
    </tr>`).join('');
  },

  updateRoleRate(roleId, field, val) {
    const role = ShiftDB.state.roles.find(r => r.id === roleId);
    if (role) {
      role[field] = Number(val) || 0;
      ShiftDB.save();
    }
  },

  deleteRole(roleId) {
    if (!confirm('Удалить должность из прайса?')) return;
    ShiftDB.state.roles = ShiftDB.state.roles.filter(r => r.id !== roleId);
    ShiftDB.save();
    this.refreshAll();
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => App.init());
} else {
  App.init();
}
