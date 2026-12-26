const App = {
  selectedPersonId: null,
  shiftHours: 10,
  shiftCat: 'ad',
  lunch1: false,
  lunch2: false,
  hasPerDiem: false,
  isDay7: false,
  loadHours: 0,

  formatDateEU(isoDate) {
    if (!isoDate || !isoDate.includes('-')) return isoDate || '';
    const [y, m, d] = isoDate.split('-');
    return `${d}.${m}.${y.slice(-2)}`;
  },

  init() {
    ShiftDB.load();
    this.requestPersistence();
    this.initTabs();
    this.initPotentiometer();
    this.initProjectControls();
    this.initDiaryControls();
    this.initPeopleTab();
    this.initPriceTab();
    this.initBackupTab();

    document.getElementById('shiftDate').value = new Date().toISOString().slice(0, 10);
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


  initTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
        this.refreshAll();
      };
    });
  },

  initPotentiometer() {
    const ticksBox = document.getElementById('loadPotTicks');
    const knob = document.getElementById('loadPotKnob');
    const input = document.getElementById('loadHours');

    for (let i = 0; i <= 10; i++) {
      const angle = -135 + i * 27;
      const rad = (angle - 90) * (Math.PI / 180);
      const x = 46 + 38 * Math.cos(rad);
      const y = 46 + 38 * Math.sin(rad);
      const tick = document.createElement('span');
      tick.className = 'pot-tick' + (i === 0 ? ' active' : '');
      tick.textContent = i;
      tick.style.left = x + 'px';
      tick.style.top = y + 'px';
      tick.onclick = () => this.setPotValue(i);
      ticksBox.appendChild(tick);
    }

    input.oninput = () => {
      const v = Math.max(0, Math.min(10, Math.round(Number(input.value) || 0)));
      this.setPotValue(v, false);
    };

    let dragging = false, startY = 0, startVal = 0;
    const onMove = (clientY) => {
      if (!dragging) return;
      const delta = Math.round((startY - clientY) / 14);
      this.setPotValue(Math.max(0, Math.min(10, startVal + delta)));
    };

    knob.addEventListener('mousedown', (e) => { dragging = true; startY = e.clientY; startVal = this.loadHours; });
    window.addEventListener('mousemove', (e) => onMove(e.clientY));
    window.addEventListener('mouseup', () => { dragging = false; });

    knob.addEventListener('touchstart', (e) => { dragging = true; startY = e.touches[0].clientY; startVal = this.loadHours; }, { passive: true });
    window.addEventListener('touchmove', (e) => { if (dragging) onMove(e.touches[0].clientY); }, { passive: true });
    window.addEventListener('touchend', () => { dragging = false; });
  },

  setPotValue(val, syncInput = true) {
    this.loadHours = val;
    if (syncInput) document.getElementById('loadHours').value = val;
    document.getElementById('loadPotKnob').style.transform = `rotate(${-135 + val * 27}deg)`;
    document.querySelectorAll('.pot-tick').forEach((t, idx) => t.classList.toggle('active', idx === val));
    this.updateLivePreview();
  },

  initProjectControls() {
    const sel = document.getElementById('projectSelect');
    sel.onchange = () => { ShiftDB.state.activeProjectId = sel.value; ShiftDB.save(false); this.refreshAll(); };

    document.getElementById('createProjectBtn').onclick = () => {
      const inp = document.getElementById('newProjectInput');
      const name = inp.value.trim();
      if (!name) return;
      const id = 'proj_' + Date.now();
      ShiftDB.state.projects[id] = { id, name, lunchMode: 'modest', roundStep: 0.5, gapMode: '10', customGap: 11, entries: [] };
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
    document.querySelectorAll('#gapModeSwitch button').forEach(btn => {
      btn.onclick = () => { ShiftDB.getActiveProject().gapMode = btn.dataset.val; ShiftDB.save(); this.refreshAll(); };
    });

    const gapRange = document.getElementById('customGapRange');
    gapRange.oninput = () => {
      const proj = ShiftDB.getActiveProject();
      proj.customGap = Number(gapRange.value);
      document.getElementById('customGapVal').textContent = proj.customGap + ' ч';
      ShiftDB.save();
      this.updateLivePreview();
    };
  },
  initDiaryControls() {
    const searchInp = document.getElementById('personSearchInput');
    const dropdown = document.getElementById('personDropdown');

    const showDropdown = () => {
      const q = searchInp.value.trim().toLowerCase();
      const matches = ShiftDB.state.people.filter(p => {
        const role = ShiftDB.state.roles.find(r => r.id === p.roleId)?.name || '';
        return p.name.toLowerCase().includes(q) || p.phone.toLowerCase().includes(q) || role.toLowerCase().includes(q);
      });

      dropdown.innerHTML = matches.length
        ? matches.map(p => {
            const role = ShiftDB.state.roles.find(r => r.id === p.roleId)?.name || '';
            return `<div class="dropdown-item" data-id="${p.id}"><span><b>${p.name}</b> <small>(${role})</small></span><small>${p.phone || ''}</small></div>`;
          }).join('')
        : '<div class="dropdown-item">Нет совпадений. Добавьте сотрудника во вкладке «Персонал»</div>';

      dropdown.classList.remove('hidden');
      dropdown.querySelectorAll('.dropdown-item[data-id]').forEach(item => {
        item.onclick = () => { this.selectPersonForShift(item.dataset.id); dropdown.classList.add('hidden'); searchInp.value = ''; };
      });
    };

    searchInp.onfocus = showDropdown;
    searchInp.oninput = showDropdown;
    document.addEventListener('click', (e) => { if (!e.target.closest('.search-person-box')) dropdown.classList.add('hidden'); });

    document.querySelectorAll('#shiftTypeGroup .footswitch').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('#shiftTypeGroup .footswitch').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.shiftHours = Number(btn.dataset.hours);
        this.shiftCat = btn.dataset.cat;
        this.applyPersonRatesToForm();
      };
    });

    const bindToggle = (id, prop) => {
      document.getElementById(id).onclick = (e) => { this[prop] = !this[prop]; e.currentTarget.classList.toggle('active', this[prop]); this.updateLivePreview(); };
    };
    bindToggle('btnLunch1', 'lunch1');
    bindToggle('btnLunch2', 'lunch2');
    bindToggle('btnPerDiem', 'hasPerDiem');
    bindToggle('btnDay7', 'isDay7');

    ['shiftDate', 'startTime', 'endTime', 'inBaseRate', 'inOtRate', 'inGapRate', 'inPerDiemRate', 'inTransport', 'inTaxi'].forEach(id => {
      document.getElementById(id).oninput = () => {
        if (id === 'shiftDate') {
          document.getElementById('shiftDateDisplay').textContent = this.formatDateEU(document.getElementById('shiftDate').value);
          this.checkPersonStreak();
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
    const date = document.getElementById('shiftDate').value;
    const startTime = document.getElementById('startTime').value || '09:00';
    const endTime = document.getElementById('endTime').value || '21:00';

    const startDt = new Date(`${date}T${startTime}:00`);
    let endDt = new Date(`${date}T${endTime}:00`);
    if (endDt <= startDt) endDt.setDate(endDt.getDate() + 1);

    const minGap = proj.gapMode === 'custom' ? proj.customGap : Number(proj.gapMode);
    const editId = document.getElementById('editingEntryId').value;
    const prev = this.selectedPersonId
      ? ShiftDB.getPreviousEntry(proj.id, this.selectedPersonId, startDt.toISOString(), editId)
      : null;
    const gapHours = prev
      ? ShiftCalc.calcGapShortage(prev.endISO, startDt.toISOString(), minGap, proj.roundStep)
      : 0;

    const payload = {
      date, startTime, endTime,
      startISO: startDt.toISOString(),
      endISO: endDt.toISOString(),
      shiftHours: this.shiftHours,
      category: this.shiftCat,
      lunchMode: proj.lunchMode,
      roundStep: proj.roundStep,
      lunch1: this.lunch1,
      lunch2: this.lunch2,
      hasPerDiem: this.hasPerDiem,
      isDay7: this.isDay7,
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

  updateLivePreview() {
    const p = this.buildCurrentPayload();
    const gapNote = p.gapHours > 0 ? ` | Разрыв: ${p.gapHours} ч` : '';
    document.getElementById('livePreview').textContent =
      `Предрасчёт: ${p.calc.total.toLocaleString('ru-RU')} ₽ (П-ка: ${p.calc.ot.totalOtHours} ч${gapNote})`;
  },

  saveShiftEntry() {
    if (!this.selectedPersonId) return alert('Сначала выберите сотрудника из списка');
    const person = ShiftDB.state.people.find(x => x.id === this.selectedPersonId);
    const role = ShiftDB.state.roles.find(r => r.id === person.roleId)?.name || '';
    const p = this.buildCurrentPayload();
    const proj = ShiftDB.getActiveProject();
    const editId = document.getElementById('editingEntryId').value;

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
    document.getElementById('startTime').value = e.startTime;
    document.getElementById('endTime').value = e.endTime;

    this.shiftHours = e.shiftHours;
    this.shiftCat = e.category;
    document.querySelectorAll('#shiftTypeGroup .footswitch').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.hours) === e.shiftHours);
    });

    this.lunch1 = !!e.lunch1;
    this.lunch2 = !!e.lunch2;
    this.hasPerDiem = !!e.hasPerDiem;
    this.isDay7 = !!e.isDay7;
    document.getElementById('btnLunch1').classList.toggle('active', this.lunch1);
    document.getElementById('btnLunch2').classList.toggle('active', this.lunch2);
    document.getElementById('btnPerDiem').classList.toggle('active', this.hasPerDiem);
    document.getElementById('btnDay7').classList.toggle('active', this.isDay7);

    this.setPotValue(e.loadHours || 0);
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
    document.getElementById('saveShiftBtn').textContent = 'Записать в дневник';
    document.getElementById('cancelEditBtn').classList.add('hidden');
    if (refresh) this.updateLivePreview();
  },

  copyPreviousDay() {
    const proj = ShiftDB.getActiveProject();
    const targetDate = document.getElementById('shiftDate').value;
    if (!proj.entries.length) return alert('В проекте пока нет прошлых смен для копирования');

    const prevDates = [...new Set(proj.entries.filter(e => e.date < targetDate).map(e => e.date))].sort();
    const sourceDate = prevDates.length ? prevDates[prevDates.length - 1] : proj.entries[proj.entries.length - 1].date;
    const sourceEntries = proj.entries.filter(e => e.date === sourceDate);

    sourceEntries.forEach((src, i) => {
      const startDt = new Date(`${targetDate}T${src.startTime}:00`);
      let endDt = new Date(`${targetDate}T${src.endTime}:00`);
      if (endDt <= startDt) endDt.setDate(endDt.getDate() + 1);

      const minGap = proj.gapMode === 'custom' ? proj.customGap : Number(proj.gapMode);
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
        roundStep: proj.roundStep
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
        id: 'r_' + Date.now(), name, rateAd: 12000, rateCin: 10000, otAd: 2000, otCin: 1500, gap: 2500, perDiem: 1500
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
      ShiftDB.save();
      this.refreshAll();
    };
  },

  initBackupTab() {
    document.getElementById('downloadBackupBtn').onclick = () => {
      const blob = new Blob([JSON.stringify(ShiftDB.state, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `shift_amp_backup_${this.formatDateEU(new Date().toISOString().slice(0, 10))}.json`;
      a.click();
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

    document.getElementById('exportExcelBtn').onclick = () => this.exportProjectExcel();
  },

      exportProjectExcel() {
    const proj = ShiftDB.getActiveProject();
    if (!proj.entries.length) return alert('В проекте пока нет записей');
    if (typeof XLSX === 'undefined') return alert('Файл xlsx.full.min.js не найден');

    const sorted = [...proj.entries].sort((a, b) => a.date.localeCompare(b.date));
    const todayStr = this.formatDateEU(new Date().toISOString().slice(0, 10));
    let totalSum = 0;

    const sheet1Rows = [
      [`СМЕТА: ${proj.name.toUpperCase()} (${todayStr})`], [],
      ['Дата', 'ФИО', 'Должность', 'Смена', 'Время', 'Ставка', 'П-ка ×1', 'П-ка ×2', 'П-ка ×4', 'Погр. (ч)', 'Разрыв', 'Суточные', 'Транспорт', 'Итого (₽)']
    ];

    const summaryMap = {};
    let prevDate = null;

    sorted.forEach(e => {
      if (prevDate && prevDate !== e.date) sheet1Rows.push([]);
      prevDate = e.date;
      totalSum += e.calc.total;

      sheet1Rows.push([
        this.formatDateEU(e.date), e.personName, e.roleName,
        `${e.shiftHours}ч ${e.category === 'ad' ? 'Рекл' : 'Кино'}`,
        `${e.startTime}-${e.endTime}`, e.baseRate,
        e.calc.ot.h1, e.calc.ot.h2, e.calc.ot.h4,
        e.loadHours, e.gapHours,
        e.hasPerDiem ? e.perDiemRate : 0,
        (e.transport || 0) + (e.taxi || 0), e.calc.total
      ]);

      if (!summaryMap[e.personId]) {
        summaryMap[e.personId] = { name: e.personName, role: e.roleName, shifts: 0, otHours: 0, loadHours: 0, total: 0 };
      }
      summaryMap[e.personId].shifts += 1;
      summaryMap[e.personId].otHours += e.calc.ot.totalOtHours;
      summaryMap[e.personId].loadHours += (e.loadHours || 0);
      summaryMap[e.personId].total += e.calc.total;
    });

    sheet1Rows.push([], ['ИТОГО ПО ПРОЕКТУ:', '', '', '', '', '', '', '', '', '', '', '', '', totalSum]);

    const sheet2Rows = [
      [`СВОДКА ПО ПЕРСОНАЛУ: ${proj.name.toUpperCase()} (${todayStr})`], [],
      ['ФИО', 'Должность', 'Смен', 'П-ка (ч)', 'Погр. (ч)', 'Итого (₽)']
    ];
    Object.values(summaryMap).forEach(s => {
      sheet2Rows.push([s.name, s.role, s.shifts, s.otHours, s.loadHours, s.total]);
    });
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
    styleSheet(ws1, sheet1Rows, [10, 15, 13, 10, 12, 10, 7, 7, 7, 8, 8, 10, 10, 12], [5, 11, 12, 13]);
    styleSheet(ws2, sheet2Rows, [18, 15, 8, 9, 9, 13], [5]);

    XLSX.utils.book_append_sheet(wb, ws1, 'Смета');
    XLSX.utils.book_append_sheet(wb, ws2, 'Сводка по персоналу');
    XLSX.writeFile(wb, `Смета_${proj.name}_${todayStr}.xlsx`);
  },

  refreshAll() {
    const proj = ShiftDB.getActiveProject();
    document.getElementById('shiftDateDisplay').textContent = this.formatDateEU(document.getElementById('shiftDate').value);
    document.getElementById('backupLed').classList.toggle('dirty', !!ShiftDB.state.dirtyBackup);

    const sel = document.getElementById('projectSelect');
    sel.innerHTML = Object.values(ShiftDB.state.projects)
      .map(p => `<option value="${p.id}" ${p.id === proj.id ? 'selected' : ''}>${p.name}</option>`).join('');

    document.querySelectorAll('#lunchModeSwitch button').forEach(b => b.classList.toggle('active', b.dataset.val === proj.lunchMode));
    document.querySelectorAll('#roundModeSwitch button').forEach(b => b.classList.toggle('active', Number(b.dataset.val) === proj.roundStep));
    document.querySelectorAll('#gapModeSwitch button').forEach(b => b.classList.toggle('active', b.dataset.val === proj.gapMode));
    document.getElementById('customGapBox').classList.toggle('hidden', proj.gapMode !== 'custom');
    document.getElementById('customGapRange').value = proj.customGap;
    document.getElementById('customGapVal').textContent = proj.customGap + ' ч';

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

      const otText = `П-ка: ${e.calc.ot.totalOtHours}ч` + (e.loadHours ? ` | Погр: ${e.loadHours}ч` : '');
      const extras = (e.hasPerDiem ? e.perDiemRate : 0) + (e.transport || 0) + (e.taxi || 0);
      htmlRows.push(`<tr>
        <td>${this.formatDateEU(e.date)}</td>
        <td><b>${e.personName}</b><br><small>${e.roleName}${e.isDay7 ? ' (7-й дн ×2)' : ''}</small></td>
        <td>${e.shiftHours}ч</td>
        <td>${e.startTime}–${e.endTime}</td>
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
      return p.name.toLowerCase().includes(q) || p.phone.toLowerCase().includes(q) || role.toLowerCase().includes(q);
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
