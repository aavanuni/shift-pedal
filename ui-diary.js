const DiaryUI = {
  formCollapsed: false,
  expandedDates: new Set(),
  collapsedDates: new Set(),
  expandAllDays: false,

  filterPerson: 'all',
  filterDateFrom: '',
  filterDateTo: '',
  filterQuery: '',

  escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  getRoleRankMap(proj) {
    const map = new Map();
    const roles = (proj && Array.isArray(proj.roles)) ? proj.roles : [];
    roles.forEach((r, idx) => {
      if (r && r.name) {
        map.set(r.name.trim().toLowerCase(), idx);
      }
    });
    return map;
  },

  compareEntriesByHierarchy(a, b, roleRankMap) {
    if (!!a.isRental !== !!b.isRental) {
      return a.isRental ? 1 : -1;
    }
    if (a.isRental && b.isRental) {
      return (a.roleName || '').localeCompare(b.roleName || '', 'ru');
    }

    const roleA = (a.roleName || '').trim().toLowerCase();
    const roleB = (b.roleName || '').trim().toLowerCase();
    const rankA = roleRankMap.has(roleA) ? roleRankMap.get(roleA) : 999;
    const rankB = roleRankMap.has(roleB) ? roleRankMap.get(roleB) : 999;

    if (rankA !== rankB) return rankA - rankB;
    if (roleA !== roleB) return roleA.localeCompare(roleB, 'ru');

    const timeCmp = (a.startTime || '').localeCompare(b.startTime || '');
    if (timeCmp !== 0) return timeCmp;

    return (a.personName || '').localeCompare(b.personName || '', 'ru');
  },

  init() {
    // Кнопка сворачивания / разворачивания формы записи смены
    const toggleBtn = document.getElementById('toggleFormCollapseBtn');
    const bodyEl = document.getElementById('shiftFormBody');
    if (toggleBtn && bodyEl) {
      toggleBtn.onclick = () => {
        this.formCollapsed = !this.formCollapsed;
        bodyEl.classList.toggle('hidden', this.formCollapsed);
        toggleBtn.textContent = this.formCollapsed ? 'Развернуть ▾' : 'Свернуть ▴';
      };
    }

    // Фильтры в дневнике
    const fPerson = document.getElementById('filterDiaryPerson');
    const fFrom = document.getElementById('filterDateFrom');
    const fTo = document.getElementById('filterDateTo');
    const fQuery = document.getElementById('filterDiaryQuery');
    const fReset = document.getElementById('resetDiaryFilterBtn');

    if (fPerson) {
      fPerson.onchange = () => {
        this.filterPerson = fPerson.value;
        this.render();
      };
    }
    if (fFrom) {
      fFrom.onchange = () => {
        this.filterDateFrom = fFrom.value;
        this.render();
      };
    }
    if (fTo) {
      fTo.onchange = () => {
        this.filterDateTo = fTo.value;
        this.render();
      };
    }
    if (fQuery) {
      fQuery.oninput = () => {
        this.filterQuery = fQuery.value.trim().toLowerCase();
        this.render();
      };
    }
    if (fReset) {
      fReset.onclick = () => {
        this.filterPerson = 'all';
        this.filterDateFrom = '';
        this.filterDateTo = '';
        this.filterQuery = '';
        if (fPerson) fPerson.value = 'all';
        if (fFrom) fFrom.value = '';
        if (fTo) fTo.value = '';
        if (fQuery) fQuery.value = '';
        this.render();
      };
    }

    // Кнопка "Развернуть все / Свернуть все" дни в аккордеоне
    const expAllBtn = document.getElementById('expandAllDaysBtn');
    if (expAllBtn) {
      expAllBtn.onclick = () => {
        const proj = ShiftDB.getActiveProject();
        const allDates = [...new Set(this.getFilteredEntries(proj).map(e => e.date))];
        this.expandAllDays = !this.expandAllDays;
        if (this.expandAllDays) {
          this.collapsedDates.clear();
          allDates.forEach(d => this.expandedDates.add(d));
        } else {
          this.expandedDates.clear();
          allDates.forEach(d => this.collapsedDates.add(d));
        }
        expAllBtn.textContent = this.expandAllDays ? 'Свернуть все' : 'Развернуть все';
        this.render();
      };
    }
  },

  isFilterActive() {
    return (
      this.filterPerson !== 'all' ||
      !!this.filterDateFrom ||
      !!this.filterDateTo ||
      !!this.filterQuery
    );
  },

  getFilterDescription(proj) {
    const parts = [];
    if (this.filterPerson === '__rental__') {
      parts.push('Рентал (ПРР)');
    } else if (this.filterPerson !== 'all') {
      const p =
        ShiftDB.state.people.find(x => x.id === this.filterPerson) ||
        proj.entries.find(e => e.personId === this.filterPerson);
      if (p) parts.push(p.name || p.personName);
    }
    if (this.filterDateFrom && this.filterDateTo) {
      parts.push(`${App.formatDateEU(this.filterDateFrom)}–${App.formatDateEU(this.filterDateTo)}`);
    } else if (this.filterDateFrom) {
      parts.push(App.formatDateEU(this.filterDateFrom));
    } else if (this.filterDateTo) {
      parts.push(App.formatDateEU(this.filterDateTo));
    }
    if (this.filterQuery) {
      parts.push(`«${this.filterQuery}»`);
    }
    return parts.join(', ');
  },

  getFilteredEntries(proj) {
    return proj.entries.filter(e => {
      if (this.filterPerson !== 'all') {
        if (this.filterPerson === '__rental__') {
          if (!e.isRental) return false;
        } else if (e.personId !== this.filterPerson) {
          return false;
        }
      }

      if (this.filterDateFrom && this.filterDateTo) {
        const dMin = this.filterDateFrom <= this.filterDateTo ? this.filterDateFrom : this.filterDateTo;
        const dMax = this.filterDateFrom <= this.filterDateTo ? this.filterDateTo : this.filterDateFrom;
        if (e.date < dMin || e.date > dMax) return false;
      } else if (this.filterDateFrom) {
        if (e.date !== this.filterDateFrom) return false;
      } else if (this.filterDateTo) {
        if (e.date !== this.filterDateTo) return false;
      }

      if (this.filterQuery) {
        const hay = `${e.comment || ''} ${e.personName || ''} ${e.roleName || ''}`.toLowerCase();
        if (!hay.includes(this.filterQuery)) return false;
      }

      return true;
    });
  },

  syncFilterDropdown(proj) {
    const fPerson = document.getElementById('filterDiaryPerson');
    if (!fPerson) return;

    const peopleMap = new Map();
    ShiftDB.state.people.forEach(p => peopleMap.set(p.id, p.name));
    proj.entries.forEach(e => {
      if (!e.isRental && e.personId && !peopleMap.has(e.personId)) {
        peopleMap.set(e.personId, e.personName || 'Сотрудник');
      }
    });

    const opts = ['<option value="all">Все сотрудники и рентал</option>'];
    peopleMap.forEach((name, id) => {
      opts.push(`<option value="${this.escapeHtml(id)}">${this.escapeHtml(name)}</option>`);
    });
    opts.push('<option value="__rental__">Рентал (ПРР)</option>');

    fPerson.innerHTML = opts.join('');
    if ([...peopleMap.keys(), 'all', '__rental__'].includes(this.filterPerson)) {
      fPerson.value = this.filterPerson;
    } else {
      this.filterPerson = 'all';
      fPerson.value = 'all';
    }
  },

  updateExcelButton(filteredCount) {
    const btn = document.getElementById('exportExcelBtn');
    if (!btn) return;
    const active = this.isFilterActive();
    btn.classList.toggle('filter-active', active);
    btn.textContent = active ? `Excel (фильтр: ${filteredCount})` : 'Excel (.xlsx)';
  },

  isDayOpen(dateStr, defaultOpenDate) {
    if (this.isFilterActive()) return true;
    if (this.collapsedDates.has(dateStr)) return false;
    return dateStr === defaultOpenDate || this.expandedDates.has(dateStr);
  },

  toggleDay(dateStr, defaultOpenDate = '') {
    const currentlyOpen = this.isDayOpen(dateStr, defaultOpenDate);
    if (currentlyOpen) {
      this.expandedDates.delete(dateStr);
      this.collapsedDates.add(dateStr);
    } else {
      this.collapsedDates.delete(dateStr);
      this.expandedDates.add(dateStr);
    }
    this.render();
  },

  // Живое инлайн-обновление полей прямо в строке таблицы дневника
  updateEntryInline(entryId, field, rawValue) {
    const proj = ShiftDB.getActiveProject();
    const entry = proj.entries.find(e => e.id === entryId);
    if (!entry) return;

    ShiftDB.recordHistory();

    if (entry.isRental) {
      if (field === 'comment') entry.comment = String(rawValue || '').trim();
      if (field === 'loadLight' || field === 'loadGrip') {
        entry[field] = !entry[field];
        const labels = [];
        if (entry.loadLight) labels.push('Погрузка Свет');
        if (entry.loadGrip) labels.push('Погрузка Грип');
        entry.roleName = labels.length ? labels.join(' + ') : 'Рентал (ПРР)';
      }
      ShiftDB.recalculateProjectChain(proj.id);
      ShiftDB.save();
      App.refreshAll();
      return;
    }

    if (field === 'formatPreset') {
      const [cat, mode] = String(rawValue).split('_');
      entry.category = cat === 'cinema' ? 'cinema' : 'ad';
      if (mode === 'scout') {
        entry.isScout = true;
        entry.timeOfDay = 'day';
        entry.shiftHours = entry.category === 'cinema' ? 12 : 10;
      } else {
        entry.isScout = false;
        entry.timeOfDay = mode === 'night' ? 'night' : 'day';
        const defTimes = ShiftCalc.getDefaultTimes(entry.category, entry.timeOfDay);
        entry.shiftHours = defTimes.shiftHours;
      }
      const person = ShiftDB.state.people.find(p => p.id === entry.personId);
      const rates = person
        ? ShiftDB.getPersonRates(person, proj)
        : (ShiftDB.getProjectRoles(proj).find(r => r.name === entry.roleName) || ShiftDB.getProjectRoles(proj)[0]);
      if (rates) {
        entry.baseRate = Number(entry.category === 'ad' ? rates.rateAd : rates.rateCin) || 0;
        entry.otRate = Number(entry.category === 'ad' ? rates.otAd : rates.otCin) || 0;
      }
    } else if (field === 'startTime' || field === 'endTime') {
      if (rawValue) entry[field] = rawValue;
    } else if (field === 'plus24') {
      entry.plus24 = !entry.plus24;
    } else if (field === 'loadHours') {
      entry.loadHours = Math.max(0, Math.min(24, Number(rawValue) || 0));
    } else if (field === 'lunch1' || field === 'lunch2' || field === 'hasPerDiem') {
      entry[field] = !entry[field];
    } else if (field === 'controlPRR') {
      const nextState = !(entry.controlLoad || entry.controlUnload);
      entry.controlLoad = nextState;
      entry.controlUnload = nextState;
      const extras = ShiftDB.getProjectExtras(proj);
      entry.controlPRRRate = Number(extras.controlPRR || 0);
    } else if (field === 'taxi') {
      entry.taxi = Math.max(0, Number(rawValue) || 0);
    } else if (field === 'transport') {
      entry.transport = Math.max(0, Number(rawValue) || 0);
    } else if (field === 'comment') {
      entry.comment = String(rawValue || '').trim();
    }

    ShiftDB.recalculateProjectChain(proj.id);
    ShiftDB.save();
    App.refreshAll();
  },

  render() {
    const proj = ShiftDB.getActiveProject();
    this.syncFilterDropdown(proj);

    const filtered = this.getFilteredEntries(proj);
    this.updateExcelButton(filtered.length);

    const container = document.getElementById('diaryAccordion');
    const summaryEl = document.getElementById('projectSummary');
    if (!container) return;

    const savedWinY = window.scrollY;
    const savedScrollLeft = new Map();
    container.querySelectorAll('.day-accordion-block[data-date]').forEach(blk => {
      const wrap = blk.querySelector('.diary-sticky-wrap');
      if (wrap) savedScrollLeft.set(blk.dataset.date, wrap.scrollLeft);
    });

    const roleRankMap = this.getRoleRankMap(proj);

    const sorted = [...filtered].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return this.compareEntriesByHierarchy(a, b, roleRankMap);
    });

    let totalSum = 0;
    const groupsMap = new Map();

    sorted.forEach(e => {
      const rowTotal = Number(e.calc?.total || 0);
      totalSum += rowTotal;
      if (!groupsMap.has(e.date)) {
        groupsMap.set(e.date, { date: e.date, items: [], dayTotal: 0 });
      }
      const g = groupsMap.get(e.date);
      g.items.push(e);
      g.dayTotal += rowTotal;
    });

    const datesList = [...groupsMap.keys()];
    const todayStr = new Date().toISOString().slice(0, 10);
    const defaultOpenDate = datesList.includes(todayStr) ? todayStr : (datesList[0] || '');

    if (summaryEl) {
      const filterSuffix = this.isFilterActive() ? ' (по фильтру)' : '';
      summaryEl.textContent =
        `Проект: ${proj.name} | Записей${filterSuffix}: ${sorted.length} | Итого${filterSuffix}: ${totalSum.toLocaleString('ru-RU')} ₽`;
    }

    if (!datesList.length) {
      container.innerHTML = '<div class="empty-diary-msg">Записей пока нет. Выберите сотрудника выше или нажмите «Скопировать состав».</div>';
      return;
    }

    const blocksHtml = datesList.map(dateStr => {
      const group = groupsMap.get(dateStr);
      const isOpen = this.isDayOpen(dateStr, defaultOpenDate);

      const headerHtml = `
        <div class="day-accordion-header ${isOpen ? 'open' : ''}" onclick="DiaryUI.toggleDay('${dateStr}', '${defaultOpenDate}')">
          <div class="day-acc-left">
            <span class="day-acc-arrow">${isOpen ? '▾' : '▸'}</span>
            <b>${App.formatDateEU(dateStr)}</b>
            <span class="day-acc-count">• ${group.items.length} чел.</span>
          </div>
          <div class="day-acc-right">
            <span>Итого за день: <b>${group.dayTotal.toLocaleString('ru-RU')} ₽</b></span>
          </div>
        </div>
      `;

      if (!isOpen) {
        return `<div class="day-accordion-block" data-date="${dateStr}">${headerHtml}</div>`;
      }

      const rowsHtml = group.items.map(e => {
        const personRef = ShiftDB.state.people.find(p => p.id === e.personId);
        const showStar = !e.isRental && (e.nameEdited || (personRef && personRef.nameEdited) || !personRef);
        const safeName = this.escapeHtml(e.personName) + (showStar ? '<span title="Имя изменено или сотрудник удалён из базы">*</span>' : '');
        const safeRole = this.escapeHtml(e.roleName);
        const safeComment = this.escapeHtml(e.comment || '');

        if (e.isRental) {
          return `
            <tr class="rental-row">
              <td class="sticky-col">
                <b>Рентал (ПРР)</b>
                <small class="role-sub">${safeRole}</small>
              </td>
              <td><span class="badge-prr">ПРР</span></td>
              <td colspan="3" class="inline-pills-cell">
                <button type="button" class="pill-btn ${e.loadLight ? 'active' : ''}"
                  onclick="DiaryUI.updateEntryInline('${e.id}','loadLight')" title="Погрузка Свет (фикс рентала)">Свет</button>
                <button type="button" class="pill-btn ${e.loadGrip ? 'active' : ''}"
                  onclick="DiaryUI.updateEntryInline('${e.id}','loadGrip')" title="Погрузка Грип (фикс рентала)">Грип</button>
              </td>
              <td>—</td>
              <td class="inline-pills-cell">—</td>
              <td>—</td>
              <td>—</td>
              <td><input type="text" class="inline-comment" value="${safeComment}" placeholder="Комментарий..."
                onchange="DiaryUI.updateEntryInline('${e.id}','comment',this.value)" /></td>
              <td class="sum-cell"><b>${Number(e.calc?.total || 0).toLocaleString('ru-RU')} ₽</b></td>
              <td class="actions-cell">
                <button type="button" class="metal-btn sm" onclick="App.editEntry('${e.id}')" title="Открыть в форме">✎</button>
                <button type="button" class="metal-btn sm" onclick="App.deleteEntry('${e.id}')" title="Удалить">✕</button>
              </td>
            </tr>
          `;
        }

        const currFmt = e.isScout
          ? `${e.category === 'cinema' ? 'cinema' : 'ad'}_scout`
          : `${e.category === 'cinema' ? 'cinema' : 'ad'}_${e.timeOfDay === 'night' || [9, 11].includes(e.shiftHours) ? 'night' : 'day'}`;

        const prrActive = !!(e.controlLoad || e.controlUnload);
        const otSummary = e.calc?.ot?.totalOtHours ? `П-ка: ${e.calc.ot.totalOtHours}ч` : '';
        const gapSummary = e.gapHours ? `Разрыв: ${e.gapHours}ч` : '';
        const metaNotes = [otSummary, gapSummary].filter(Boolean).join(' • ');

        return `
          <tr>
            <td class="sticky-col">
              <b>${safeName}</b>
              <small class="role-sub">${safeRole}${e.isDay7 ? ' <span class="day7-tag">7д ×2</span>' : ''}</small>
              ${metaNotes ? `<small class="meta-sub">${metaNotes}</small>` : ''}
            </td>
            <td>
              <select class="inline-select" onchange="DiaryUI.updateEntryInline('${e.id}','formatPreset',this.value)">
                <option value="ad_day" ${currFmt === 'ad_day' ? 'selected' : ''}>Рекл (10ч)</option>
                <option value="ad_night" ${currFmt === 'ad_night' ? 'selected' : ''}>Рекл (9ч)</option>
                <option value="cinema_day" ${currFmt === 'cinema_day' ? 'selected' : ''}>Кино (12ч)</option>
                <option value="cinema_night" ${currFmt === 'cinema_night' ? 'selected' : ''}>Кино (11ч)</option>
                <option value="ad_scout" ${currFmt === 'ad_scout' ? 'selected' : ''}>Скаут Рекл</option>
                <option value="cinema_scout" ${currFmt === 'cinema_scout' ? 'selected' : ''}>Скаут Кино</option>
              </select>
            </td>
            <td>
              <input type="time" class="inline-time" value="${e.startTime || '08:00'}"
                onchange="DiaryUI.updateEntryInline('${e.id}','startTime',this.value)" />
            </td>
            <td class="center-cell">
              <button type="button" class="pill-btn ${e.plus24 ? 'active' : ''}"
                onclick="DiaryUI.updateEntryInline('${e.id}','plus24')" title="Переход на вторые сутки (+24 ч)">+24</button>
            </td>
            <td>
              <input type="time" class="inline-time" value="${e.endTime || '18:00'}"
                onchange="DiaryUI.updateEntryInline('${e.id}','endTime',this.value)" />
            </td>
            <td>
              <input type="number" class="inline-num-sm" min="0" max="24" step="0.5" value="${Number(e.loadHours || 0)}"
                onchange="DiaryUI.updateEntryInline('${e.id}','loadHours',this.value)" title="Погрузка / разгрузка (ч)" />
            </td>
            <td class="inline-pills-cell">
              <button type="button" class="pill-btn ${e.lunch1 ? 'active' : ''}"
                onclick="DiaryUI.updateEntryInline('${e.id}','lunch1')" title="Текущий обед +1 ч">Тек</button>
              <button type="button" class="pill-btn ${e.lunch2 ? 'active' : ''}"
                onclick="DiaryUI.updateEntryInline('${e.id}','lunch2')" title="Поздний обед +1 ч">Позд</button>
              <button type="button" class="pill-btn ${e.hasPerDiem ? 'active' : ''}"
                onclick="DiaryUI.updateEntryInline('${e.id}','hasPerDiem')" title="Суточные">Сут</button>
              <button type="button" class="pill-btn ${prrActive ? 'active' : ''}"
                onclick="DiaryUI.updateEntryInline('${e.id}','controlPRR')" title="Контроль ПРР (погрузка + разгрузка)">ПРР</button>
            </td>
            <td>
              <input type="number" class="inline-num-money" min="0" step="100" value="${Number(e.taxi || 0)}"
                onchange="DiaryUI.updateEntryInline('${e.id}','taxi',this.value)" title="Такси (₽)" />
            </td>
            <td>
              <input type="number" class="inline-num-money" min="0" step="100" value="${Number(e.transport || 0)}"
                onchange="DiaryUI.updateEntryInline('${e.id}','transport',this.value)" title="Доп. транспорт (₽)" />
            </td>
            <td>
              <input type="text" class="inline-comment" value="${safeComment}" placeholder="Комментарий..."
                onchange="DiaryUI.updateEntryInline('${e.id}','comment',this.value)" />
            </td>
            <td class="sum-cell"><b>${Number(e.calc?.total || 0).toLocaleString('ru-RU')} ₽</b></td>
            <td class="actions-cell">
              <button type="button" class="metal-btn sm" onclick="App.editEntry('${e.id}')" title="Открыть в форме">✎</button>
              <button type="button" class="metal-btn sm" onclick="App.deleteEntry('${e.id}')" title="Удалить">✕</button>
            </td>
          </tr>
        `;
      }).join('');

      return `
        <div class="day-accordion-block" data-date="${dateStr}">
          ${headerHtml}
          <div class="table-wrap diary-sticky-wrap">
            <table class="diary-live-table">
              <thead>
                <tr>
                  <th class="sticky-col">Сотрудник</th>
                  <th>Формат</th>
                  <th>Начало</th>
                  <th>+24</th>
                  <th>Конец</th>
                  <th>Погр. (ч)</th>
                  <th>Допы</th>
                  <th>Такси</th>
                  <th>Доп. тр.</th>
                  <th>Комментарий</th>
                  <th>Итого</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>
      `;
    });

    container.innerHTML = blocksHtml.join('');

    container.querySelectorAll('.day-accordion-block[data-date]').forEach(blk => {
      const left = savedScrollLeft.get(blk.dataset.date);
      const wrap = blk.querySelector('.diary-sticky-wrap');
      if (wrap && left) wrap.scrollLeft = left;
    });
    window.scrollTo(0, savedWinY);
  }
};
