const ShiftDB = {
  KEY_PRIMARY: 'shift_amp_primary_v2',
  KEY_SHADOW: 'shift_amp_shadow_v2',

  defaultRoles() {
    return [
      { id: 'r_gaffer', name: 'Гаффер', rateAd: 18000, rateCin: 16000, otAd: 2800, otCin: 2200, gap: 3500, perDiem: 2000 },
      { id: 'r_dop', name: 'Художник по свету', rateAd: 25000, rateCin: 22000, otAd: 3500, otCin: 2800, gap: 4500, perDiem: 2500 },
      { id: 'r_keygrip', name: 'Кей-грип', rateAd: 17000, rateCin: 15000, otAd: 2600, otCin: 2000, gap: 3200, perDiem: 2000 },
      { id: 'r_dimmer', name: 'Диммербоард', rateAd: 16000, rateCin: 14000, otAd: 2500, otCin: 1900, gap: 3000, perDiem: 2000 },
      { id: 'r_bestboy', name: 'Бестбой', rateAd: 15000, rateCin: 13000, otAd: 2300, otCin: 1800, gap: 2800, perDiem: 1800 },
      { id: 'r_spark', name: 'Осветитель', rateAd: 12000, rateCin: 10000, otAd: 2000, otCin: 1500, gap: 2500, perDiem: 1500 },
      { id: 'r_grip', name: 'Грип', rateAd: 12000, rateCin: 10000, otAd: 2000, otCin: 1500, gap: 2500, perDiem: 1500 },
      { id: 'r_neophyte', name: 'Неофит', rateAd: 6000, rateCin: 5000, otAd: 1000, otCin: 750, gap: 1250, perDiem: 1500 }
    ];
  },

  createDefaultState() {
    const projId = 'proj_' + Date.now();
    return {
      dirtyBackup: false,
      activeProjectId: projId,
      roles: this.defaultRoles(),
      people: [],
      projects: {
        [projId]: {
          id: projId,
          name: 'Основной проект',
          lunchMode: 'modest',
          roundStep: 0.5,
          gapMode: '10',
          customGap: 11,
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
        this.state = (parsed && parsed.projects && parsed.roles) ? parsed : this.createDefaultState();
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
      proj.entries
        .filter(e => e.personId === personId && e.date < targetDateStr)
        .map(e => e.date)
    );

    let streak = 1;
    let cursor = new Date(targetDateStr + 'T12:00:00');
    while (true) {
      cursor.setDate(cursor.getDate() - 1);
      const prevStr = cursor.toISOString().slice(0, 10);
      if (personDates.has(prevStr)) {
        streak++;
      } else {
        break;
      }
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

