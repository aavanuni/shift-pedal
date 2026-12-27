const ShiftExcel = {
  formatDateEU(isoDate) {
    if (!isoDate || !isoDate.includes('-')) return isoDate || '';
    const [y, m, d] = isoDate.split('-');
    return `${d}.${m}.${y.slice(-2)}`;
  },

  getRoleRank(proj, entry) {
    if (entry.isRental) return 999999;
    const rolesList = (proj && Array.isArray(proj.roles) && proj.roles.length)
      ? proj.roles
      : (typeof ShiftDB !== 'undefined' ? ShiftDB.getProjectRoles(proj) : []);

    let personRoleId = null;
    if (typeof ShiftDB !== 'undefined' && Array.isArray(ShiftDB.state?.people)) {
      const person = ShiftDB.state.people.find(p => p.id === entry.personId);
      if (person && person.roleId) personRoleId = person.roleId;
    }

    if (personRoleId) {
      const idxById = rolesList.findIndex(r => r.id === personRoleId);
      if (idxById >= 0) return idxById;
    }

    const rName = String(entry.roleName || '').trim().toLowerCase();
    if (rName) {
      const idxByName = rolesList.findIndex(r => String(r.name || '').trim().toLowerCase() === rName);
      if (idxByName >= 0) return idxByName;
    }

    return 99999;
  },

  exportFiltered(proj, entries, isFiltered = false, filterDesc = '') {
    if (!entries || !entries.length) {
      alert('Нет записей для выгрузки по текущему фильтру');
      return;
    }
    if (typeof XLSX === 'undefined') {
      alert('Файл xlsx.full.min.js не найден');
      return;
    }

    const sorted = [...entries].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);

      if (!!a.isRental !== !!b.isRental) {
        return a.isRental ? 1 : -1;
      }

      const rankA = this.getRoleRank(proj, a);
      const rankB = this.getRoleRank(proj, b);
      if (rankA !== rankB) return rankA - rankB;

      const timeCmp = (a.startTime || '').localeCompare(b.startTime || '');
      if (timeCmp !== 0) return timeCmp;

      return (a.personName || '').localeCompare(b.personName || '', 'ru');
    });

    const todayStr = this.formatDateEU(new Date().toISOString().slice(0, 10));
    const filterTag = isFiltered ? ` — ФИЛЬТР${filterDesc ? ': ' + filterDesc : ''}` : '';
    const totalLabel = isFiltered ? 'ИТОГО ПО ВЫБОРКЕ:' : 'ИТОГО ПО ПРОЕКТУ:';

    let totalSum = 0;

    // 18 колонок:
    // Дата, ФИО, Должность, Смена, Время, Ставка, Ставка п-ка, Ставка разрыв,
    // П-ка ×1, П-ка ×2, П-ка ×4, Погрузка (ч), Разрыв (ч), Суточные (₽),
    // Такси, Доп. тр., Итого (₽), Комментарий
    const rows = [
      [`СМЕТА: ${proj.name.toUpperCase()} (${todayStr})${filterTag}`],
      [],
      [
        'Дата',
        'ФИО',
        'Должность',
        'Смена',
        'Время',
        'Ставка',
        'Ставка п-ка',
        'Ставка разрыв',
        'П-ка ×1',
        'П-ка ×2',
        'П-ка ×4',
        'Погрузка (ч)',
        'Разрыв (ч)',
        'Суточные (₽)',
        'Такси',
        'Доп. тр.',
        'Итого (₽)',
        'Комментарий'
      ]
    ];

    const emptyRowTemplate = new Array(18).fill('');
    let prevDate = null;

    sorted.forEach(e => {
      if (prevDate && prevDate !== e.date) {
        rows.push([...emptyRowTemplate]);
      }
      prevDate = e.date;

      const rowTotal = Number(e.calc?.total || 0);
      totalSum += rowTotal;

      if (e.isRental) {
        rows.push([
          this.formatDateEU(e.date),
          'Рентал (ПРР)',
          e.roleName || 'Погрузка рентала',
          'ПРР',
          '—',
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          rowTotal,
          e.comment || ''
        ]);
        return;
      }

      const catShort = e.category === 'cinema' ? 'Кино' : 'Рекл';
      const shiftLabel = e.isScout
        ? `Скаут ${catShort}`
        : `${e.shiftHours}ч ${catShort}${e.isDay7 ? ' ×2' : ''}`;
      const timeLabel = `${e.startTime}–${e.endTime}${e.plus24 ? ' (+24)' : ''}`;

      rows.push([
        this.formatDateEU(e.date),
        e.personName || '',
        e.roleName || '',
        shiftLabel,
        timeLabel,
        Number(e.baseRate || 0),
        Number(e.otRate || 0),
        Number(e.gapRate || 0),
        Number(e.calc?.ot?.h1 || 0),
        Number(e.calc?.ot?.h2 || 0),
        Number(e.calc?.ot?.h4 || 0),
        Number(e.loadHours || 0),
        Number(e.gapHours || 0),
        e.hasPerDiem ? Number(e.perDiemRate || 0) : 0,
        Number(e.taxi || 0),
        Number(e.transport || 0),
        rowTotal,
        e.comment || ''
      ]);
    });

    rows.push([...emptyRowTemplate]);
    rows.push([
      totalLabel,
      '', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
      totalSum,
      ''
    ]);

    const borderHair = {
      top: { style: 'hair', color: { rgb: 'D1D5DB' } },
      bottom: { style: 'hair', color: { rgb: 'D1D5DB' } },
      left: { style: 'hair', color: { rgb: 'D1D5DB' } },
      right: { style: 'hair', color: { rgb: 'D1D5DB' } }
    };

    const borderHead = {
      top: { style: 'thin', color: { rgb: '94A3B8' } },
      bottom: { style: 'thin', color: { rgb: '94A3B8' } },
      left: { style: 'hair', color: { rgb: '94A3B8' } },
      right: { style: 'hair', color: { rgb: '94A3B8' } }
    };

    const stTitle = {
      font: { bold: true, sz: 12, color: { rgb: '14171A' } }
    };

    const stHead = {
      font: { bold: true, sz: 9.5, color: { rgb: '14171A' } },
      fill: { fgColor: { rgb: '88C9C3' } },
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
      border: borderHead
    };

    const stCellText = {
      font: { sz: 9.5, color: { rgb: '18181B' } },
      alignment: { vertical: 'center' },
      border: borderHair
    };

    const stCellCenter = {
      font: { sz: 9.5, color: { rgb: '18181B' } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: borderHair
    };

    const stCellNum = {
      font: { sz: 9.5, color: { rgb: '18181B' } },
      alignment: { horizontal: 'right', vertical: 'center' },
      border: borderHair
    };

    const stSpacer = {
      font: { sz: 9.5, color: { rgb: '18181B' } },
      fill: { fgColor: { rgb: 'F8FAFC' } },
      border: borderHair
    };

    const stTotal = {
      font: { bold: true, sz: 10.5, color: { rgb: '14171A' } },
      fill: { fgColor: { rgb: 'FEF08A' } },
      alignment: { vertical: 'center' },
      border: borderHead
    };

    // Универсальные компактные ширины для Microsoft Excel и Apple Numbers
    const colWidths = [
      9,    // 0: Дата
      16,   // 1: ФИО
      13,   // 2: Должность
      11,   // 3: Смена
      14,   // 4: Время
      8.5,  // 5: Ставка
      8.5,  // 6: Ставка п-ка
      8.5,  // 7: Ставка разрыв
      5.5,  // 8: П-ка ×1
      5.5,  // 9: П-ка ×2
      5.5,  // 10: П-ка ×4
      6.5,  // 11: Погрузка (ч)
      6.5,  // 12: Разрыв (ч)
      8.5,  // 13: Суточные (₽)
      7.5,  // 14: Такси
      7.5,  // 15: Доп. тр.
      10.5, // 16: Итого (₽)
      18    // 17: Комментарий
    ];

    const moneyCols = [5, 6, 7, 13, 14, 15, 16];
    const hourCols = [8, 9, 10, 11, 12];
    const centerCols = [0, 3, 4];

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = colWidths.map(w => ({ wch: w, wpx: Math.round(w * 7.2) }));
    ws['!rows'] = rows.map((row, r) => ({
      hpt: r === 0 ? 22 : r === 2 ? 28 : (r > 2 && row.every(v => v === '')) ? 10 : 19
    }));

    const lastRow = rows.length - 1;
    Object.keys(ws).forEach(addr => {
      if (addr[0] === '!') return;
      const { r, c } = XLSX.utils.decode_cell(addr);
      if (r === 0) {
        ws[addr].s = stTitle;
      } else if (r === 2) {
        ws[addr].s = stHead;
      } else if (r === lastRow) {
        ws[addr].s = stTotal;
        if (ws[addr].t === 'n' && moneyCols.includes(c)) {
          ws[addr].z = '#,##0';
          ws[addr].s = { ...stTotal, alignment: { horizontal: 'right', vertical: 'center' } };
        }
      } else if (rows[r] && rows[r].length) {
        const isSpacer = rows[r].every(v => v === '');
        if (isSpacer) {
          ws[addr].s = stSpacer;
        } else if (moneyCols.includes(c)) {
          ws[addr].s = stCellNum;
          if (ws[addr].t === 'n') ws[addr].z = '#,##0';
        } else if (hourCols.includes(c) || centerCols.includes(c)) {
          ws[addr].s = stCellCenter;
        } else {
          ws[addr].s = stCellText;
        }
      }
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Смета');
    const safeName = proj.name.replace(/[\/:*?"<>|]/g, '_');
    const suffix = isFiltered ? '_фильтр' : '';
    XLSX.writeFile(wb, `Смета_${safeName}_${todayStr}${suffix}.xlsx`);
  }
};
