/* =========================================================================
   Apex Detailing Studio — calculator.js
   Sematikus Autó-Kijelölő és Árkalkulátor.
   - Autó kategória választás (rádiógomb-szerű csempék): méret-szorzó.
   - Fő csomag választás: alapár.
   - Extra elemek (checkbox csempék): hozzáadott tételek.
   - Valós idejű végösszeg, zsályazöld kiemeléssel.
   ========================================================================= */

(function () {
  'use strict';

  const Apex = window.Apex || (window.Apex = {});

  /* Autó kategóriák — a méret alapjaiban módosítja a szorzókat. */
  const VEHICLE_TYPES = [
    { id: 'coupe',     label: 'Coupe / Sedan',     meta: '2–4 ajtós személyautó',        multiplier: 1.00 },
    { id: 'suv',       label: 'SUV / Crossover',   meta: 'Nagyobb felület, magasabb tető', multiplier: 1.25 },
    { id: 'supercar',  label: 'Supercar / Egzotikus', meta: 'Speciális idom, kézi munka',  multiplier: 1.55 },
  ];

  /* Extra elemek — fix vagy szorzótól függő felárak (Ft). */
  const EXTRAS = [
    {
      id: 'hood-ppf',
      label: 'Csak motorháztető fóliázás (PPF)',
      meta: 'Öngyógyuló fólia a leginkább veszélyeztetett felületre',
      price: 145000,
      scalesWithSize: true,
    },
    {
      id: 'wheels-ceramic',
      label: 'Csak felnik kerámia bevonata',
      meta: '4 felni le- és felszerelve, 9H bevonat',
      price: 64000,
      scalesWithSize: false,
    },
    {
      id: 'interior-leather',
      label: 'Teljes belső bőrvédelem',
      meta: 'Bőr tisztítás, restaurálás és védőbevonat',
      price: 78000,
      scalesWithSize: true,
    },
    {
      id: 'glass-coating',
      label: 'Üveg hidrofób bevonat',
      meta: 'Szélvédő és oldalüvegek lepergető kezelése',
      price: 32000,
      scalesWithSize: false,
    },
    {
      id: 'engine-bay',
      label: 'Motortér detailing',
      meta: 'Biztonságos tisztítás és műanyag-ápolás',
      price: 28000,
      scalesWithSize: false,
    },
  ];

  /* Belső állapot */
  const state = {
    vehicleId: 'coupe',
    packageId: null,
    extras: new Set(),
  };

  let packages = [];
  let elements = {};

  /* ----------------------------------------------------------------------- */
  /*  SVG ikonok                                                             */
  /* ----------------------------------------------------------------------- */

  function checkSvg() {
    return '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.5l3.5 3.5L16 5.5"/></svg>';
  }

  /* ----------------------------------------------------------------------- */
  /*  Render                                                                 */
  /* ----------------------------------------------------------------------- */

  function tileMarkup(opts) {
    const e = Apex.escapeHtml;
    const markClass = opts.radio ? 'option-tile__mark is-radio' : 'option-tile__mark';
    const priceLine = opts.price != null
      ? '<span class="option-tile__meta font-semibold text-accent">+ ' + Apex.formatFt(opts.price) + '</span>'
      : '';
    return (
      '<button type="button" class="option-tile' + (opts.selected ? ' is-selected' : '') + '" ' +
        'data-group="' + e(opts.group) + '" data-value="' + e(opts.value) + '" ' +
        'aria-pressed="' + (opts.selected ? 'true' : 'false') + '">' +
        '<span class="' + markClass + '">' + checkSvg() + '</span>' +
        '<span class="option-tile__title">' + e(opts.label) + '</span>' +
        '<span class="option-tile__meta">' + e(opts.meta) + '</span>' +
        priceLine +
      '</button>'
    );
  }

  function renderVehicleTypes() {
    if (!elements.vehicleWrap) return;
    elements.vehicleWrap.innerHTML = VEHICLE_TYPES.map((v) =>
      tileMarkup({
        group: 'vehicle',
        value: v.id,
        label: v.label,
        meta: v.meta + ' · ×' + v.multiplier.toFixed(2),
        selected: v.id === state.vehicleId,
        radio: true,
      })
    ).join('');
  }

  function renderPackages() {
    if (!elements.packageWrap) return;
    elements.packageWrap.innerHTML = packages.map((p) =>
      tileMarkup({
        group: 'package',
        value: p.id,
        label: p.name,
        meta: p.subtitle + ' · ' + p.duration,
        selected: p.id === state.packageId,
        radio: true,
      })
    ).join('');
  }

  function renderExtras() {
    if (!elements.extrasWrap) return;
    elements.extrasWrap.innerHTML = EXTRAS.map((x) =>
      tileMarkup({
        group: 'extra',
        value: x.id,
        label: x.label,
        meta: x.meta,
        price: x.price,
        selected: state.extras.has(x.id),
        radio: false,
      })
    ).join('');
  }

  /* ----------------------------------------------------------------------- */
  /*  Számítás                                                               */
  /* ----------------------------------------------------------------------- */

  function getVehicle() {
    return VEHICLE_TYPES.find((v) => v.id === state.vehicleId) || VEHICLE_TYPES[0];
  }

  function getPackage() {
    return packages.find((p) => p.id === state.packageId) || null;
  }

  function calculate() {
    const vehicle = getVehicle();
    const pkg = getPackage();

    let base = 0;
    if (pkg) {
      base = pkg.size_multiplier_applies === false
        ? pkg.base_price
        : pkg.base_price * vehicle.multiplier;
    }

    let extrasTotal = 0;
    state.extras.forEach((id) => {
      const x = EXTRAS.find((ex) => ex.id === id);
      if (!x) return;
      extrasTotal += x.scalesWithSize ? x.price * vehicle.multiplier : x.price;
    });

    return {
      vehicle,
      pkg,
      base: Math.round(base),
      extrasTotal: Math.round(extrasTotal),
      total: Math.round(base + extrasTotal),
    };
  }

  function bumpTotal(el) {
    if (!el) return;
    el.classList.remove('is-bumped');
    // reflow a transition újraindításához
    void el.offsetWidth;
    el.classList.add('is-bumped');
    setTimeout(() => el.classList.remove('is-bumped'), 260);
  }

  function updateOutput() {
    const r = calculate();

    if (elements.basePrice) {
      elements.basePrice.textContent = r.pkg ? Apex.formatFt(r.base) : '—';
    }
    if (elements.extrasPrice) {
      elements.extrasPrice.textContent = Apex.formatFt(r.extrasTotal);
    }
    if (elements.totalPrice) {
      elements.totalPrice.textContent = r.pkg ? Apex.formatFt(r.total) : 'Válassz csomagot';
      bumpTotal(elements.totalPrice);
    }
    if (elements.vehicleNote) {
      elements.vehicleNote.textContent =
        r.vehicle.label + ' (méret-szorzó ×' + r.vehicle.multiplier.toFixed(2) + ')';
    }
    if (elements.pkgNote) {
      elements.pkgNote.textContent = r.pkg ? r.pkg.name + ' alapcsomag' : 'Még nincs kiválasztott csomag';
    }
  }

  /* ----------------------------------------------------------------------- */
  /*  Események                                                              */
  /* ----------------------------------------------------------------------- */

  function selectInGroup(group, value) {
    const wrap = group === 'vehicle' ? elements.vehicleWrap : elements.packageWrap;
    if (!wrap) return;
    Apex.qsa('.option-tile', wrap).forEach((tile) => {
      const isMatch = tile.getAttribute('data-value') === value;
      tile.classList.toggle('is-selected', isMatch);
      tile.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    });
  }

  function toggleExtra(value, tile) {
    if (state.extras.has(value)) {
      state.extras.delete(value);
      tile.classList.remove('is-selected');
      tile.setAttribute('aria-pressed', 'false');
    } else {
      state.extras.add(value);
      tile.classList.add('is-selected');
      tile.setAttribute('aria-pressed', 'true');
    }
  }

  function onTileClick(e) {
    const tile = e.target.closest('.option-tile');
    if (!tile) return;
    const group = tile.getAttribute('data-group');
    const value = tile.getAttribute('data-value');

    if (group === 'vehicle') {
      state.vehicleId = value;
      selectInGroup('vehicle', value);
    } else if (group === 'package') {
      state.packageId = value;
      selectInGroup('package', value);
    } else if (group === 'extra') {
      toggleExtra(value, tile);
    }
    updateOutput();
  }

  function bindEvents() {
    [elements.vehicleWrap, elements.packageWrap, elements.extrasWrap].forEach((wrap) => {
      if (wrap) wrap.addEventListener('click', onTileClick);
    });

    /* "Foglalás ezzel a beállítással" gomb átadja a kalkulátor állapotát */
    if (elements.bookBtn) {
      elements.bookBtn.addEventListener('click', () => {
        if (Apex.preselectBookingFromCalculator) {
          Apex.preselectBookingFromCalculator({
            vehicleId: state.vehicleId,
            packageId: state.packageId,
          });
        }
      });
    }
  }

  /* ----------------------------------------------------------------------- */
  /*  Init                                                                   */
  /* ----------------------------------------------------------------------- */

  function init() {
    const root = document.getElementById('calculator');
    if (!root) return;

    elements = {
      vehicleWrap: document.getElementById('calcVehicleTypes'),
      packageWrap: document.getElementById('calcPackages'),
      extrasWrap: document.getElementById('calcExtras'),
      basePrice: document.getElementById('calcBasePrice'),
      extrasPrice: document.getElementById('calcExtrasPrice'),
      totalPrice: document.getElementById('calcTotalPrice'),
      vehicleNote: document.getElementById('calcVehicleNote'),
      pkgNote: document.getElementById('calcPkgNote'),
      bookBtn: document.getElementById('calcBookBtn'),
    };

    Apex.onDataReady((data) => {
      packages = (data.services && data.services.packages) || [];
      /* Alapértelmezett előválasztás: a kiemelt csomag, vagy az első. */
      const featured = packages.find((p) => p.highlight) || packages[0];
      if (featured && !state.packageId) state.packageId = featured.id;

      renderVehicleTypes();
      renderPackages();
      renderExtras();
      bindEvents();
      updateOutput();
    });

    /* A kalkulátorból a foglalóba ugorva legyenek elérhetők az adatok. */
    Apex.getCalculatorState = () => ({
      vehicleId: state.vehicleId,
      packageId: state.packageId,
      extras: Array.from(state.extras),
      result: calculate(),
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
