const ShiftCalc = {
  // Классическое математическое округление до 0.5 или 1 часа
  roundHours(hours, step) {
    if (hours <= 0) return 0;
    return step === 1 ? Math.round(hours) : Math.round(hours * 2) / 2;
  },

  // Длительность между двумя отметками времени с учётом перехода через полночь
  getRawDuration(startStr, endStr) {
    const [sh, sm] = startStr.split(':').map(Number);
    const [eh, em] = endStr.split(':').map(Number);
    let mins = (eh * 60 + em) - (sh * 60 + sm);
    if (mins <= 0) mins += 24 * 60;
    return mins / 60;
  },

  // Расчёт переработок с учётом режима обедов и категории (реклама / кино)
  calcOvertime(rawOtHours, lunch1, lunch2, lunchMode, category, roundStep) {
    let shiftAdd = 0; // Часы обеда, двигающие пороги X2/X4
    let flatLunch = 0; // Часы обеда, оплачиваемые просто по X1

    if (lunchMode === 'modest') {
      flatLunch = (lunch1 ? 1 : 0) + (lunch2 ? 1 : 0);
    } else if (lunchMode === 'greedy') {
      shiftAdd = lunch1 ? 1 : 0;
      flatLunch = lunch2 ? 1 : 0;
    } else if (lunchMode === 'supergreedy') {
      shiftAdd = (lunch1 ? 1 : 0) + (lunch2 ? 1 : 0);
    }

    const effectiveOt = this.roundHours(Math.max(0, rawOtHours) + shiftAdd, roundStep);

    // Для кино заградительных коэффициентов нет — всё по X1
    if (category === 'cinema') {
      return {
        h1: effectiveOt + flatLunch,
        h2: 0,
        h4: 0,
        totalOtHours: effectiveOt + flatLunch
      };
    }

    // Для рекламы: 1-8 ч -> X1, 9-24 ч -> X2, 25+ ч -> X4
    const h1 = Math.min(effectiveOt, 8) + flatLunch;
    const h2 = effectiveOt > 8 ? Math.min(effectiveOt - 8, 16) : 0;
    const h4 = effectiveOt > 24 ? effectiveOt - 24 : 0;

    return {
      h1,
      h2,
      h4,
      totalOtHours: effectiveOt + flatLunch
    };
  },

  // Расчёт недосыпа (разрыва) между концом прошлой смены и началом новой
  calcGapShortage(prevEndISO, currStartISO, minGapHours, roundStep) {
    if (!prevEndISO || !minGapHours || minGapHours <= 0) return 0;
    const diffHours = (new Date(currStartISO) - new Date(prevEndISO)) / 3600000;
    if (diffHours < 0 || diffHours >= minGapHours) return 0;
    return this.roundHours(minGapHours - diffHours, roundStep);
  },

  // Итоговая калькуляция одной записи смены
  calculateEntry(p) {
    const rawDur = this.getRawDuration(p.startTime, p.endTime);
    const rawOt = Math.max(0, rawDur - p.shiftHours);
    const ot = this.calcOvertime(rawOt, p.lunch1, p.lunch2, p.lunchMode, p.category, p.roundStep);

    const dayMult = p.isDay7 ? 2 : 1;
    const basePay = p.baseRate * dayMult;
    const otPay = (ot.h1 * p.otRate + ot.h2 * p.otRate * 2 + ot.h4 * p.otRate * 4) * dayMult;
    const loadPay = (p.loadHours || 0) * p.otRate;
    const gapPay = (p.gapHours || 0) * p.gapRate;
    const perDiemPay = p.hasPerDiem ? p.perDiemRate : 0;
    const extrasPay = (p.transport || 0) + (p.taxi || 0);

    const total = Math.round(basePay + otPay + loadPay + gapPay + perDiemPay + extrasPay);

    return {
      rawDur: Number(rawDur.toFixed(2)),
      ot,
      basePay,
      otPay,
      loadPay,
      gapPay,
      perDiemPay,
      extrasPay,
      total
    };
  }
};
