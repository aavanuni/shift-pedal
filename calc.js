const ShiftCalc = {
  // Классическое математическое округление до 0.5 или 1 часа
  roundHours(hours, step) {
    if (hours <= 0) return 0;
    return step === 1 ? Math.round(hours) : Math.round(hours * 2) / 2;
  },

  // Дефолтные часы начала и окончания базовой смены без переработок
  getDefaultTimes(category, timeOfDay) {
    if (category === 'cinema') {
      return timeOfDay === 'night'
        ? { startTime: '20:00', endTime: '07:00', shiftHours: 11 }
        : { startTime: '08:00', endTime: '20:00', shiftHours: 12 };
    }
    return timeOfDay === 'night'
      ? { startTime: '20:00', endTime: '05:00', shiftHours: 9 }
      : { startTime: '08:00', endTime: '18:00', shiftHours: 10 };
  },

  // Честная длительность смены без двойного прибавления 24 ч при переходе через полночь
  getRawDuration(startStr, endStr, plus24 = false) {
    if (!startStr || !endStr || startStr === '—' || endStr === '—') return 0;
    const [sh, sm] = startStr.split(':').map(Number);
    const [eh, em] = endStr.split(':').map(Number);
    const startMins = sh * 60 + sm;
    const endMins = eh * 60 + em;

    let diffMins = endMins - startMins;
    if (diffMins <= 0) {
      diffMins += 24 * 60;
    } else if (plus24) {
      diffMins += 24 * 60;
    }
    return diffMins / 60;
  },

  // Точные метки старта и фактического окончания (startDt + rawDuration)
  computeShiftISOs(dateStr, startStr, endStr, plus24 = false) {
    const startDt = new Date(`${dateStr}T${startStr}:00`);
    const rawHours = this.getRawDuration(startStr, endStr, plus24);
    const endDt = new Date(startDt.getTime() + Math.round(rawHours * 3600000));
    return {
      startISO: startDt.toISOString(),
      endISO: endDt.toISOString(),
      rawDur: rawHours
    };
  },

  // Расчёт переработок:
  // В Рекламе: ×1 первые 8 ч сверх смены, ×2 до конца 24-го часа общей смены (24 - shiftHours - 8), с 25-го часа — ×4
  calcOvertime(rawOtHours, lunch1, lunch2, lunchMode, category, roundStep, shiftHours = 10) {
    let shiftAdd = 0;
    let flatLunch = 0;

    if (lunchMode === 'modest') {
      flatLunch = (lunch1 ? 1 : 0) + (lunch2 ? 1 : 0);
    } else if (lunchMode === 'greedy') {
      shiftAdd = lunch1 ? 1 : 0;
      flatLunch = lunch2 ? 1 : 0;
    } else if (lunchMode === 'supergreedy') {
      shiftAdd = (lunch1 ? 1 : 0) + (lunch2 ? 1 : 0);
    }

    const effectiveOt = this.roundHours(Math.max(0, rawOtHours) + shiftAdd, roundStep);

    if (category === 'cinema') {
      return {
        h1: effectiveOt + flatLunch,
        h2: 0,
        h4: 0,
        totalOtHours: effectiveOt + flatLunch
      };
    }

    const maxH1 = 8;
    const maxH2 = Math.max(0, 24 - Number(shiftHours || 10) - maxH1);

    const otH1 = Math.min(effectiveOt, maxH1);
    const remAfterH1 = Math.max(0, effectiveOt - maxH1);
    const h2 = Math.min(remAfterH1, maxH2);
    const h4 = Math.max(0, remAfterH1 - maxH2);
    const h1 = otH1 + flatLunch;

    return {
      h1,
      h2,
      h4,
      totalOtHours: effectiveOt + flatLunch
    };
  },

  // Расчёт недосыпа (разрыва) от точного endISO прошлой смены до старта новой
  calcGapShortage(prevEndISO, currStartISO, minGapHours, roundStep) {
    if (!prevEndISO || !currStartISO || !minGapHours || minGapHours <= 0) return 0;
    const diffHours = (new Date(currStartISO).getTime() - new Date(prevEndISO).getTime()) / 3600000;
    if (diffHours < 0 || diffHours >= minGapHours) return 0;
    return this.roundHours(minGapHours - diffHours, roundStep);
  },

  // Итоговая калькуляция одной записи
  calculateEntry(p) {
    if (p.isRental) {
      let rentalPay = 0;
      if (p.loadLight) rentalPay += Number(p.loadLightRate || 0);
      if (p.loadGrip) rentalPay += Number(p.loadGripRate || 0);
      const total = Math.round(rentalPay);
      return {
        rawDur: 0,
        ot: { h1: 0, h2: 0, h4: 0, totalOtHours: 0 },
        basePay: 0,
        otPay: 0,
        loadPay: 0,
        rentalPay: total,
        controlPay: 0,
        gapPay: 0,
        perDiemPay: 0,
        extrasPay: 0,
        total
      };
    }

    const rawDur = this.getRawDuration(p.startTime, p.endTime, !!p.plus24);
    const isScout = !!p.isScout;
    const shiftHours = Number(p.shiftHours || (p.category === 'cinema' ? 12 : 10));

    let ot = { h1: 0, h2: 0, h4: 0, totalOtHours: 0 };
    if (!isScout) {
      const rawOt = Math.max(0, rawDur - shiftHours);
      ot = this.calcOvertime(rawOt, p.lunch1, p.lunch2, p.lunchMode, p.category, p.roundStep, shiftHours);
    }

    const dayMult = p.isDay7 ? 2 : 1;
    const baseUnit = isScout ? Math.round((p.baseRate || 0) * 0.5) : (p.baseRate || 0);
    const basePay = baseUnit * dayMult;
    const otPay = isScout
      ? 0
      : (ot.h1 * p.otRate + ot.h2 * p.otRate * 2 + ot.h4 * p.otRate * 4) * dayMult;

    const loadPay = (p.loadHours || 0) * p.otRate;
    const halfControl = Math.round(Number(p.controlPRRRate || 0) * 0.5);
    const controlPay = (p.controlLoad ? halfControl : 0) + (p.controlUnload ? halfControl : 0);

    const gapPay = (p.gapHours || 0) * p.gapRate;
    const perDiemPay = p.hasPerDiem ? p.perDiemRate : 0;
    const extrasPay = (p.transport || 0) + (p.taxi || 0);

    const total = Math.round(basePay + otPay + loadPay + controlPay + gapPay + perDiemPay + extrasPay);

    return {
      rawDur: Number(rawDur.toFixed(2)),
      ot,
      basePay,
      otPay,
      loadPay,
      rentalPay: 0,
      controlPay,
      gapPay,
      perDiemPay,
      extrasPay,
      total
    };
  }
};
