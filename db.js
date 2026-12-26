const ShiftDB = {
  KEY_PRIMARY: 'shift_amp_primary_v2',
  KEY_SHADOW: 'shift_amp_shadow_v2',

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

  createDefaultState() {
    const projId = 'proj_' + Date.now();
    return {
      dirtyBackup: false,
      activeProjectId: projId,
      roles: this.defaultRoles(),
      extras: this.defaultExtras(),
      people: [],
      projects: {
        [projId]: {
          id: projId,
          name: 'Основной проект',
          lunchMode: 'modest',
          roundStep: 0.5,
          gapEnabled: false,
          gapHours: 10,
          entries: []
        }
      }
    };
  },

  load() {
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
        if (parsed && parsed.projects && parsed.roles) {
          if (!parsed.extras) parsed.extras = this.defaultExtras();
          Object.values(parsed.projects).forEach(p => {
            if (typeof p.gapEnabled !== 'boolean') {
              p.gapEnabled = p.gapMode && p.gapMode !== 'none';
            }
            if (!Number.isFinite(Number(p.gapHours))) {
              p.gapHours = p.gapMode === '12' ? 12 : (Number(p.customGap) || 10);
            }
          });
          this.state = parsed;
        } else {
          this.state = this.createDefaultState();
        }
      } catch (e) {
        this.state = this.createDefaultState();
      }
    }
    return this.state;
  },

  save(markDirty = true) {
    if (markDirty) this.state.dirtyBackup = true;
    try {
      const json = JSON.stringify(this.state);
      localStorage.setItem(this.KEY_PRIMARY, json);
      localStorage.setItem(this.KEY_SHADOW, json);
    } catch (e) {}
  },

  isEmpty() {
    if (!this.state) return true;
    const hasPeople = Array.isArray(this.state.people) && this.state.people.length > 0;
    const hasEntries = Object.values(this.state.projects || {}).some(p => Array.isArray(p.entries) && p.entries.length > 0);
    return !hasPeople && !hasEntries;
  },

  resetAll() {
    try {
      localStorage.removeItem(this.KEY_PRIMARY);
      localStorage.removeItem(this.KEY_SHADOW);
    } catch (e) {}
    this.state = this.createDefaultState();
    this.save(false);
    return this.state;
  },

  getActiveProject() {
    return this.state.projects[this.state.activeProjectId] || Object.values(this.state.projects)[0];
  },

  getPersonRates(person) {
    if (person.useCustomRates && person.customRates) return person.customRates;
    return this.state.roles.find(r => r.id === person.roleId) || this.state.roles[0];
  },

  getConsecutiveDays(projectId, personId, targetDateStr) {
    const proj = this.state.projects[projectId];
    if (!proj || !personId || !targetDateStr) return 1;
    const personDates = new Set(
      proj.entries.filter(e => e.personId === personId && e.date < targetDateStr).map(e => e.date)
    );
    let streak = 1;
    let cursor = new Date(targetDateStr + 'T12:00:00');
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
    const prevList = proj.entries
      .filter(e => e.id !== excludeId && e.personId === personId && e.endISO <= currStartISO)
      .sort((a, b) => a.endISO.localeCompare(b.endISO));
    return prevList.length ? prevList[prevList.length - 1] : null;
  },

  markBackupClean() {
    this.state.dirtyBackup = false;
    this.save(false);
  }
};
