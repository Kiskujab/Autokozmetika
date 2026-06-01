/* =========================================================================
   Apex Detailing Studio — booking.js
   4 lépéses Időpont- és Konzultáció-foglaló wizard.
   1. Autó típusa + fő csomag
   2. Dinamikus naptárrács (hétvégék tiltva, többnapos csomagok figyelembe vétele)
   3. Szabad idősávok
   4. Ügyfél adatok + összefoglaló modal
   ========================================================================= */

(function () {
  'use strict';

  const Apex = window.Apex || (window.Apex = {});

  /* Autó kategóriák (a kalkulátorral összhangban). */
  const VEHICLE_TYPES = [
    { id: 'coupe',    label: 'Coupe / Sedan' },
    { id: 'suv',      label: 'SUV / Crossover' },
    { id: 'supercar', label: 'Supercar / Egzotikus' },
  ];

  const TIME_SLOTS = ['08:00', '09:30', '11:00', '13:00', '14:30', '16:00'];
  const DOW_LABELS = ['H', 'K', 'Sze', 'Cs', 'P', 'Szo', 'V'];
  const MONTH_NAMES = [
    'január', 'február', 'március', 'április', 'május', 'június',
    'július', 'augusztus', 'szeptember', 'október', 'november', 'december',
  ];

  /* Determinisztikus "pszeudo-véletlen" a foglalt idősávokhoz (dátum alapján). */
  function seededTaken(dateStr, slot) {
    let h = 0;
    const s = dateStr + slot;
    for (let i = 0; i < s.length; i++) {
      h = (h * 31 + s.charCodeAt(i)) >>> 0;
    }
    return (h % 5) === 0; // ~20% foglalt
  }

  const state = {
    step: 1,
    vehicleId: null,
    vehicleLabel: '',
    packageId: null,
    package: null,
    date: null,       // Date objektum
    slot: null,
    customer: { name: '', phone: '', plate: '', carModel: '' },
    calendarMonth: null, // Date az aktuális hónap 1-jére
  };

  let packages = [];
  let el = {};

  /* ----------------------------------------------------------------------- */
  /*  SVG ikonok                                                             */
  /* ----------------------------------------------------------------------- */

  function checkSvg() {
    return '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.5l3.5 3.5L16 5.5"/></svg>';
  }
  function bigCheckSvg() {
    return '<svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';
  }

  /* ----------------------------------------------------------------------- */
  /*  Dátum segédek                                                          */
  /* ----------------------------------------------------------------------- */

  function startOfDay(d) {
    const c = new Date(d);
    c.setHours(0, 0, 0, 0);
    return c;
  }

  function isWeekend(d) {
    const day = d.getDay(); // 0 = vasárnap, 6 = szombat
    return day === 0 || day === 6;
  }

  function addDays(d, n) {
    const c = new Date(d);
    c.setDate(c.getDate() + n);
    return c;
  }

  function fmtDateISO(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function fmtDateHu(d) {
    return d.getFullYear() + '. ' + MONTH_NAMES[d.getMonth()] + ' ' + d.getDate() + '.';
  }

  /**
   * Egy nap akkor választható, ha:
   * - nem múltbeli (a legkorábbi a holnapi nap),
   * - maga sem hétvége,
   * - és a csomag teljes munkaideje alatt egyetlen hétvégi nap sem esik bele
   *   (a stúdió hétvégén nem dolgozik, így a többnapos munka nem csúszhat át).
   */
  function isDateAvailable(d) {
    const today = startOfDay(new Date());
    const day = startOfDay(d);

    if (day <= today) return false;       // csak holnaptól
    if (isWeekend(day)) return false;

    const days = (state.package && state.package.duration_days) || 1;
    for (let i = 0; i < days; i++) {
      if (isWeekend(addDays(day, i))) return false;
    }
    return true;
  }

  /* ----------------------------------------------------------------------- */
  /*  Lépésjelző                                                             */
  /* ----------------------------------------------------------------------- */

  function updateStepIndicator() {
    Apex.qsa('.wizard-step', el.steps).forEach((stepEl) => {
      const n = parseInt(stepEl.getAttribute('data-step'), 10);
      stepEl.classList.toggle('is-active', n === state.step);
      stepEl.classList.toggle('is-done', n < state.step);
    });

    Apex.qsa('.wizard-pane', el.root).forEach((pane) => {
      const n = parseInt(pane.getAttribute('data-pane'), 10);
      pane.classList.toggle('is-active', n === state.step);
    });
  }

  function goToStep(n) {
    state.step = Math.min(4, Math.max(1, n));
    updateStepIndicator();
    if (state.step === 2) renderCalendar();
    if (state.step === 3) renderSlots();
    if (state.step === 4) renderReview();
    /* Görgessünk a wizard tetejére, hogy mobilon is látsszon a lépés. */
    if (el.root && el.root.scrollIntoView) {
      el.root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    syncNavButtons();
  }

  /* ----------------------------------------------------------------------- */
  /*  1. lépés — autó típus + csomag                                         */
  /* ----------------------------------------------------------------------- */

  function tileMarkup(group, value, title, meta, selected) {
    const e = Apex.escapeHtml;
    return (
      '<button type="button" class="option-tile is-radio-tile' + (selected ? ' is-selected' : '') + '" ' +
        'data-group="' + e(group) + '" data-value="' + e(value) + '" aria-pressed="' + (selected ? 'true' : 'false') + '">' +
        '<span class="option-tile__mark is-radio">' + checkSvg() + '</span>' +
        '<span class="option-tile__title">' + e(title) + '</span>' +
        '<span class="option-tile__meta">' + e(meta) + '</span>' +
      '</button>'
    );
  }

  function renderStep1() {
    if (el.vehicleWrap) {
      el.vehicleWrap.innerHTML = VEHICLE_TYPES.map((v) =>
        tileMarkup('bk-vehicle', v.id, v.label, 'Kategória', v.id === state.vehicleId)
      ).join('');
    }
    if (el.packageWrap) {
      el.packageWrap.innerHTML = packages.map((p) =>
        tileMarkup('bk-package', p.id, p.name,
          p.duration + ' · ' + Apex.formatFt(p.base_price) + 'tól',
          p.id === state.packageId)
      ).join('');
    }
  }

  function selectTile(group, value) {
    const wrap = group === 'bk-vehicle' ? el.vehicleWrap : el.packageWrap;
    if (!wrap) return;
    Apex.qsa('.option-tile', wrap).forEach((tile) => {
      const match = tile.getAttribute('data-value') === value;
      tile.classList.toggle('is-selected', match);
      tile.setAttribute('aria-pressed', match ? 'true' : 'false');
    });
  }

  function onStep1Click(e) {
    const tile = e.target.closest('.option-tile');
    if (!tile) return;
    const group = tile.getAttribute('data-group');
    const value = tile.getAttribute('data-value');

    if (group === 'bk-vehicle') {
      state.vehicleId = value;
      const v = VEHICLE_TYPES.find((x) => x.id === value);
      state.vehicleLabel = v ? v.label : '';
      selectTile('bk-vehicle', value);
    } else if (group === 'bk-package') {
      state.packageId = value;
      state.package = packages.find((p) => p.id === value) || null;
      /* Csomagváltáskor a korábban választott nap érvénytelenné válhat. */
      state.date = null;
      state.slot = null;
      selectTile('bk-package', value);
    }
    syncNavButtons();
  }

  /* ----------------------------------------------------------------------- */
  /*  2. lépés — naptár                                                      */
  /* ----------------------------------------------------------------------- */

  function renderCalendar() {
    if (!el.calendarGrid) return;

    if (!state.calendarMonth) {
      const t = startOfDay(new Date());
      state.calendarMonth = new Date(t.getFullYear(), t.getMonth(), 1);
    }

    const monthStart = state.calendarMonth;
    const year = monthStart.getFullYear();
    const month = monthStart.getMonth();

    if (el.calendarTitle) {
      el.calendarTitle.textContent = year + '. ' + MONTH_NAMES[month];
    }

    /* Csomag munkaidő infó */
    if (el.calendarInfo) {
      const days = (state.package && state.package.duration_days) || 1;
      el.calendarInfo.textContent = state.package
        ? state.package.name + ' — ' + days + ' munkanapot foglal le (hétvégék kihagyva).'
        : 'Válassz csomagot az 1. lépésben a pontos időtartamhoz.';
    }

    /* Korábbi hónapra lépés tiltása, ha az már a múlt. */
    const today = startOfDay(new Date());
    const thisMonthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    if (el.calPrev) {
      el.calPrev.disabled = monthStart <= thisMonthStart;
    }

    let html = '';
    DOW_LABELS.forEach((d) => { html += '<div class="calendar-dow">' + d + '</div>'; });

    /* Hétfő-kezdetű rács: JS getDay 0=vasárnap -> toljuk. */
    const firstDow = (new Date(year, month, 1).getDay() + 6) % 7;
    for (let i = 0; i < firstDow; i++) {
      html += '<div class="calendar-day is-empty"></div>';
    }

    const daysInMonth = new Date(year, month + 1, 0).getDate();
    for (let dd = 1; dd <= daysInMonth; dd++) {
      const date = new Date(year, month, dd);
      const available = isDateAvailable(date);
      const iso = fmtDateISO(date);
      const isSelected = state.date && fmtDateISO(state.date) === iso;

      const cls = ['calendar-day'];
      if (!available) cls.push('is-disabled');
      if (isSelected) cls.push('is-selected');

      html += '<button type="button" class="' + cls.join(' ') + '" ' +
        (available ? '' : 'disabled ') +
        'data-date="' + iso + '">' + dd + '</button>';
    }

    el.calendarGrid.innerHTML = html;
  }

  function onCalendarClick(e) {
    const btn = e.target.closest('.calendar-day');
    if (!btn || btn.classList.contains('is-disabled') || btn.classList.contains('is-empty')) return;
    const iso = btn.getAttribute('data-date');
    if (!iso) return;

    const [y, m, d] = iso.split('-').map(Number);
    state.date = new Date(y, m - 1, d);
    state.slot = null;

    Apex.qsa('.calendar-day', el.calendarGrid).forEach((c) => c.classList.remove('is-selected'));
    btn.classList.add('is-selected');
    syncNavButtons();
  }

  function changeMonth(delta) {
    const m = state.calendarMonth;
    state.calendarMonth = new Date(m.getFullYear(), m.getMonth() + delta, 1);
    renderCalendar();
  }

  /* ----------------------------------------------------------------------- */
  /*  3. lépés — idősávok                                                    */
  /* ----------------------------------------------------------------------- */

  function renderSlots() {
    if (!el.slotsWrap) return;

    if (!state.date) {
      el.slotsWrap.innerHTML =
        '<p class="col-span-full text-center text-[var(--color-ink-muted)]">Először válassz napot a 2. lépésben.</p>';
      return;
    }

    if (el.slotsDate) {
      el.slotsDate.textContent = fmtDateHu(state.date) + ' — válassz beállási idősávot:';
    }

    const iso = fmtDateISO(state.date);
    el.slotsWrap.innerHTML = TIME_SLOTS.map((slot) => {
      const taken = seededTaken(iso, slot);
      const selected = state.slot === slot;
      const cls = ['slot-btn'];
      if (taken) cls.push('is-disabled');
      if (selected) cls.push('is-selected');
      return '<button type="button" class="' + cls.join(' ') + '" ' +
        (taken ? 'disabled ' : '') +
        'data-slot="' + slot + '">' + slot + (taken ? ' · foglalt' : '') + '</button>';
    }).join('');
  }

  function onSlotsClick(e) {
    const btn = e.target.closest('.slot-btn');
    if (!btn || btn.classList.contains('is-disabled')) return;
    state.slot = btn.getAttribute('data-slot');
    Apex.qsa('.slot-btn', el.slotsWrap).forEach((b) => b.classList.remove('is-selected'));
    btn.classList.add('is-selected');
    syncNavButtons();
  }

  /* ----------------------------------------------------------------------- */
  /*  4. lépés — ügyfél adatok + összefoglaló                                */
  /* ----------------------------------------------------------------------- */

  function renderReview() {
    if (!el.reviewBox) return;
    const e = Apex.escapeHtml;
    const pkgName = state.package ? state.package.name : '—';
    const pkgPrice = state.package ? Apex.formatFt(state.package.base_price) + 'tól' : '—';

    el.reviewBox.innerHTML =
      row('Autó kategória', state.vehicleLabel || '—') +
      row('Választott csomag', pkgName) +
      row('Irányár', pkgPrice) +
      row('Időpont', state.date ? fmtDateHu(state.date) : '—') +
      row('Idősáv', state.slot || '—');

    function row(k, v) {
      return '<div class="summary-row">' +
        '<span class="summary-row__key">' + e(k) + '</span>' +
        '<span class="summary-row__val">' + e(v) + '</span>' +
      '</div>';
    }
  }

  function validateForm() {
    let ok = true;

    const checks = [
      { input: el.fName,  errId: 'errName',  test: (v) => v.trim().length >= 2 },
      { input: el.fPhone, errId: 'errPhone', test: (v) => /[0-9+][0-9 \-\/]{6,}/.test(v.trim()) },
      { input: el.fPlate, errId: 'errPlate', test: (v) => v.trim().length >= 4 },
      { input: el.fModel, errId: 'errModel', test: (v) => v.trim().length >= 2 },
    ];

    checks.forEach((c) => {
      if (!c.input) return;
      const errEl = document.getElementById(c.errId);
      const valid = c.test(c.input.value || '');
      c.input.classList.toggle('is-invalid', !valid);
      if (errEl) errEl.classList.toggle('is-shown', !valid);
      if (!valid) ok = false;
    });

    return ok;
  }

  function captureCustomer() {
    state.customer = {
      name: (el.fName && el.fName.value || '').trim(),
      phone: (el.fPhone && el.fPhone.value || '').trim(),
      plate: (el.fPlate && el.fPlate.value || '').trim().toUpperCase(),
      carModel: (el.fModel && el.fModel.value || '').trim(),
    };
  }

  /* ----------------------------------------------------------------------- */
  /*  Összefoglaló modal                                                     */
  /* ----------------------------------------------------------------------- */

  function openModal() {
    const e = Apex.escapeHtml;
    const c = state.customer;
    const pkgName = state.package ? state.package.name : '—';
    const pkgPrice = state.package ? Apex.formatFt(state.package.base_price) + 'tól' : '—';

    if (el.modalBody) {
      el.modalBody.innerHTML =
        '<div class="success-check">' + bigCheckSvg() + '</div>' +
        '<h3 class="text-center text-2xl font-display font-bold mb-1">Foglalási kérés rögzítve!</h3>' +
        '<p class="text-center text-[var(--color-ink-soft)] mb-6">' +
          'Köszönjük, ' + e(c.name) + '! Kollégánk hamarosan visszaigazolja az időpontot a megadott telefonszámon.' +
        '</p>' +
        '<div class="surface-card p-5">' +
          srow('Csomag', pkgName) +
          srow('Irányár', pkgPrice) +
          srow('Autó', state.vehicleLabel + ' · ' + e(c.carModel)) +
          srow('Rendszám', e(c.plate)) +
          srow('Időpont', (state.date ? fmtDateHu(state.date) : '—') + ' ' + (state.slot || '')) +
          srow('Kapcsolat', e(c.name) + ' · ' + e(c.phone)) +
        '</div>';
    }

    if (el.modalOverlay) {
      el.modalOverlay.classList.add('is-open');
      el.modalOverlay.setAttribute('aria-hidden', 'false');
      document.body.classList.add('menu-locked');
    }

    function srow(k, v) {
      return '<div class="summary-row">' +
        '<span class="summary-row__key">' + Apex.escapeHtml(k) + '</span>' +
        '<span class="summary-row__val">' + v + '</span>' +
      '</div>';
    }
  }

  function closeModal() {
    if (el.modalOverlay) {
      el.modalOverlay.classList.remove('is-open');
      el.modalOverlay.setAttribute('aria-hidden', 'true');
    }
    document.body.classList.remove('menu-locked');
  }

  function resetWizard() {
    state.step = 1;
    state.date = null;
    state.slot = null;
    state.customer = { name: '', phone: '', plate: '', carModel: '' };
    [el.fName, el.fPhone, el.fPlate, el.fModel].forEach((i) => {
      if (i) { i.value = ''; i.classList.remove('is-invalid'); }
    });
    ['errName', 'errPhone', 'errPlate', 'errModel'].forEach((id) => {
      const e2 = document.getElementById(id);
      if (e2) e2.classList.remove('is-shown');
    });
    renderStep1();
    goToStep(1);
  }

  /* ----------------------------------------------------------------------- */
  /*  Navigációs gombok állapota                                             */
  /* ----------------------------------------------------------------------- */

  function canAdvance() {
    if (state.step === 1) return !!state.vehicleId && !!state.packageId;
    if (state.step === 2) return !!state.date;
    if (state.step === 3) return !!state.slot;
    return true;
  }

  function syncNavButtons() {
    if (el.prevBtn) {
      el.prevBtn.style.visibility = state.step === 1 ? 'hidden' : 'visible';
    }
    if (el.nextBtn) {
      const isLast = state.step === 4;
      el.nextBtn.textContent = isLast ? 'Foglalás véglegesítése' : 'Tovább';
      el.nextBtn.disabled = !canAdvance();
    }
  }

  function onNext() {
    if (state.step < 4) {
      if (!canAdvance()) return;
      goToStep(state.step + 1);
      return;
    }
    /* 4. lépés: validáció + modal */
    if (!validateForm()) return;
    captureCustomer();
    openModal();
  }

  function onPrev() {
    if (state.step > 1) goToStep(state.step - 1);
  }

  /* ----------------------------------------------------------------------- */
  /*  Külső előválasztás (kártya gomb / kalkulátor)                          */
  /* ----------------------------------------------------------------------- */

  Apex.preselectBookingPackage = function (packageId) {
    if (!packages.length) {
      Apex._pendingPreselect = { packageId };
      return;
    }
    const pkg = packages.find((p) => p.id === packageId);
    if (pkg) {
      state.packageId = pkg.id;
      state.package = pkg;
      state.date = null;
      state.slot = null;
      renderStep1();
    }
    goToStep(1);
  };

  Apex.preselectBookingFromCalculator = function (sel) {
    if (!sel) return;
    if (sel.vehicleId) {
      state.vehicleId = sel.vehicleId;
      const v = VEHICLE_TYPES.find((x) => x.id === sel.vehicleId);
      state.vehicleLabel = v ? v.label : '';
    }
    if (sel.packageId && packages.length) {
      const pkg = packages.find((p) => p.id === sel.packageId);
      if (pkg) { state.packageId = pkg.id; state.package = pkg; }
    }
    renderStep1();
    goToStep(1);
    const target = document.getElementById('foglalas');
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /* ----------------------------------------------------------------------- */
  /*  Init                                                                   */
  /* ----------------------------------------------------------------------- */

  function init() {
    const root = document.getElementById('bookingWizard');
    if (!root) return;

    el = {
      root,
      steps: document.getElementById('wizardSteps'),
      vehicleWrap: document.getElementById('bkVehicleTypes'),
      packageWrap: document.getElementById('bkPackages'),
      calendarGrid: document.getElementById('bkCalendarGrid'),
      calendarTitle: document.getElementById('bkCalendarTitle'),
      calendarInfo: document.getElementById('bkCalendarInfo'),
      calPrev: document.getElementById('bkCalPrev'),
      calNext: document.getElementById('bkCalNext'),
      slotsWrap: document.getElementById('bkSlots'),
      slotsDate: document.getElementById('bkSlotsDate'),
      reviewBox: document.getElementById('bkReview'),
      fName: document.getElementById('bkName'),
      fPhone: document.getElementById('bkPhone'),
      fPlate: document.getElementById('bkPlate'),
      fModel: document.getElementById('bkModel'),
      prevBtn: document.getElementById('bkPrevBtn'),
      nextBtn: document.getElementById('bkNextBtn'),
      modalOverlay: document.getElementById('bookingModal'),
      modalBody: document.getElementById('bookingModalBody'),
      modalClose: document.getElementById('bookingModalClose'),
      modalDone: document.getElementById('bookingModalDone'),
    };

    /* Eseménykötések */
    if (el.vehicleWrap) el.vehicleWrap.addEventListener('click', onStep1Click);
    if (el.packageWrap) el.packageWrap.addEventListener('click', onStep1Click);
    if (el.calendarGrid) el.calendarGrid.addEventListener('click', onCalendarClick);
    if (el.slotsWrap) el.slotsWrap.addEventListener('click', onSlotsClick);
    if (el.calPrev) el.calPrev.addEventListener('click', () => changeMonth(-1));
    if (el.calNext) el.calNext.addEventListener('click', () => changeMonth(1));
    if (el.nextBtn) el.nextBtn.addEventListener('click', onNext);
    if (el.prevBtn) el.prevBtn.addEventListener('click', onPrev);

    [el.fName, el.fPhone, el.fPlate, el.fModel].forEach((input) => {
      if (!input) return;
      input.addEventListener('input', () => {
        input.classList.remove('is-invalid');
        const errId = input.getAttribute('data-err');
        if (errId) {
          const errEl = document.getElementById(errId);
          if (errEl) errEl.classList.remove('is-shown');
        }
      });
    });

    if (el.modalClose) el.modalClose.addEventListener('click', closeModal);
    if (el.modalDone) el.modalDone.addEventListener('click', () => { closeModal(); resetWizard(); });
    if (el.modalOverlay) {
      el.modalOverlay.addEventListener('click', (e) => {
        if (e.target === el.modalOverlay) closeModal();
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && el.modalOverlay && el.modalOverlay.classList.contains('is-open')) {
        closeModal();
      }
    });

    /* Adatok betöltése után csomagok feltöltése. */
    Apex.onDataReady((data) => {
      packages = (data.services && data.services.packages) || [];
      renderStep1();
      updateStepIndicator();
      syncNavButtons();

      if (Apex._pendingPreselect) {
        Apex.preselectBookingPackage(Apex._pendingPreselect.packageId);
        Apex._pendingPreselect = null;
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
