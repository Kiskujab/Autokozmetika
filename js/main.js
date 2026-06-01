/* =========================================================================
   Apex Detailing Studio — main.js
   services.json és faq.json aszinkron betöltése, szolgáltatás-kártyák
   dinamikus generálása, GYIK accordion működtetése.
   ========================================================================= */

(function () {
  'use strict';

  const Apex = window.Apex || (window.Apex = {});

  /* A betöltött adatok megosztása más modulokkal (kalkulátor, foglaló). */
  Apex.data = Apex.data || { services: null, faq: null };
  Apex._dataReadyCallbacks = Apex._dataReadyCallbacks || [];

  /** Feliratkozás az adatok betöltésére. */
  Apex.onDataReady = function (cb) {
    if (typeof cb !== 'function') return;
    if (Apex.data.services) {
      cb(Apex.data);
    } else {
      Apex._dataReadyCallbacks.push(cb);
    }
  };

  function fireDataReady() {
    Apex._dataReadyCallbacks.forEach((cb) => {
      try { cb(Apex.data); } catch (err) { console.error('[Apex] data callback hiba:', err); }
    });
    Apex._dataReadyCallbacks = [];
  }

  /* ----------------------------------------------------------------------- */
  /*  Adatbetöltés                                                           */
  /* ----------------------------------------------------------------------- */

  async function loadJSON(path) {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok) throw new Error('Nem sikerült betölteni: ' + path + ' (' + res.status + ')');
    return res.json();
  }

  async function loadData() {
    try {
      const [services, faq] = await Promise.all([
        loadJSON('data/services.json'),
        loadJSON('data/faq.json'),
      ]);
      Apex.data.services = services;
      Apex.data.faq = faq;

      renderServices(services);
      renderFaq(faq);
      fireDataReady();

      if (Apex.refreshReveal) Apex.refreshReveal();
    } catch (err) {
      console.error('[Apex] Adatbetöltési hiba:', err);
      renderServicesError();
      renderFaqError();
    }
  }

  /* ----------------------------------------------------------------------- */
  /*  Szolgáltatás-kártyák generálása                                        */
  /* ----------------------------------------------------------------------- */

  function checkSvg() {
    return '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.5l3.5 3.5L16 5.5"/></svg>';
  }

  function buildServiceCard(pkg) {
    const e = Apex.escapeHtml;
    const featuresHtml = (pkg.features || [])
      .map((f) => (
        '<li class="flex items-start gap-2.5">' +
          '<span class="mt-0.5 inline-flex h-4 w-4 flex-shrink-0 text-accent">' + checkSvg() + '</span>' +
          '<span class="text-sm leading-relaxed">' + e(f) + '</span>' +
        '</li>'
      ))
      .join('');

    const badge = pkg.highlight
      ? '<span class="badge-accent absolute right-5 top-5">Legnépszerűbb</span>'
      : '';

    const cardClass = pkg.highlight ? 'glass-card card-featured' : 'glass-card';

    return (
      '<article class="' + cardClass + ' reveal flex flex-col overflow-hidden" data-package-id="' + e(pkg.id) + '">' +
        '<div class="relative h-44 overflow-hidden">' +
          '<img src="' + e(pkg.image) + '" alt="' + e(pkg.name) + ' csomag" loading="lazy" ' +
            'class="h-full w-full object-cover transition-transform duration-700 hover:scale-105">' +
          '<div class="absolute inset-0" style="background:linear-gradient(180deg, rgba(255,255,255,0) 40%, rgba(255,255,255,0.18));"></div>' +
          badge +
        '</div>' +
        '<div class="flex flex-1 flex-col p-6">' +
          '<span class="badge-soft self-start mb-3">' + e(pkg.subtitle) + '</span>' +
          '<h3 class="text-xl font-display font-bold">' + e(pkg.name) + '</h3>' +
          '<p class="mt-1 text-sm text-[var(--color-ink-muted)]">' + e(pkg.tagline) + '</p>' +
          '<p class="mt-3 text-sm leading-relaxed text-[var(--color-ink-soft)]">' + e(pkg.short_description) + '</p>' +

          '<div class="metallic-divider my-5"></div>' +

          '<ul class="space-y-2.5 text-[var(--color-ink-soft)] flex-1">' + featuresHtml + '</ul>' +

          '<div class="metallic-divider my-5"></div>' +

          '<div class="flex items-end justify-between gap-3 mb-4">' +
            '<div>' +
              '<p class="text-xs uppercase tracking-wider text-[var(--color-ink-muted)]">Bruttó ártól</p>' +
              '<p class="calc-total text-2xl">' + Apex.formatFt(pkg.base_price) + '</p>' +
            '</div>' +
            '<div class="text-right">' +
              '<p class="text-xs uppercase tracking-wider text-[var(--color-ink-muted)]">Munkaidő</p>' +
              '<p class="text-sm font-semibold">' + e(pkg.duration) + '</p>' +
            '</div>' +
          '</div>' +

          '<a href="#foglalas" class="btn btn-primary w-full js-book-package" data-package-id="' + e(pkg.id) + '">' +
            'Időpontot foglalok' +
          '</a>' +
        '</div>' +
      '</article>'
    );
  }

  function renderServices(services) {
    const grid = document.getElementById('servicesGrid');
    if (!grid) return;
    const pkgs = (services && services.packages) || [];
    grid.innerHTML = pkgs.map(buildServiceCard).join('');

    /* "Időpontot foglalok" gombok -> előválasztott csomag a foglalóban */
    Apex.qsa('.js-book-package', grid).forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-package-id');
        if (Apex.preselectBookingPackage) Apex.preselectBookingPackage(id);
      });
    });
  }

  function renderServicesError() {
    const grid = document.getElementById('servicesGrid');
    if (!grid) return;
    grid.innerHTML =
      '<div class="surface-card col-span-full p-8 text-center text-[var(--color-ink-soft)]">' +
        'A szolgáltatások betöltése sajnos nem sikerült. Kérjük, frissítse az oldalt, ' +
        'vagy hívjon minket a <strong class="text-accent">+36 1 555 0199</strong> számon.' +
      '</div>';
  }

  /* ----------------------------------------------------------------------- */
  /*  GYIK Accordion                                                         */
  /* ----------------------------------------------------------------------- */

  function chevronSvg() {
    return '<svg class="accordion-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  }

  function buildFaqItem(item, index) {
    const e = Apex.escapeHtml;
    const panelId = 'faq-panel-' + e(item.id);
    const triggerId = 'faq-trigger-' + e(item.id);
    return (
      '<div class="accordion-item reveal" data-faq-item>' +
        '<button type="button" class="accordion-trigger" id="' + triggerId + '" ' +
          'aria-expanded="false" aria-controls="' + panelId + '">' +
          '<span>' + e(item.question) + '</span>' +
          chevronSvg() +
        '</button>' +
        '<div class="accordion-panel" id="' + panelId + '" role="region" aria-labelledby="' + triggerId + '">' +
          '<div class="accordion-panel__inner">' + e(item.answer) + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderFaq(faq) {
    const wrap = document.getElementById('faqList');
    if (!wrap) return;
    const items = (faq && faq.faqs) || [];
    wrap.innerHTML = items.map(buildFaqItem).join('');
    bindAccordion(wrap);
  }

  function renderFaqError() {
    const wrap = document.getElementById('faqList');
    if (!wrap) return;
    wrap.innerHTML =
      '<div class="surface-card p-6 text-center text-[var(--color-ink-soft)]">' +
        'A gyakori kérdések betöltése nem sikerült. Kérjük, próbálja újra később.' +
      '</div>';
  }

  function bindAccordion(wrap) {
    const items = Apex.qsa('[data-faq-item]', wrap);

    items.forEach((item) => {
      const trigger = Apex.qs('.accordion-trigger', item);
      const panel = Apex.qs('.accordion-panel', item);
      if (!trigger || !panel) return;

      trigger.addEventListener('click', () => {
        const isOpen = item.classList.contains('is-open');

        /* Egyszerre csak egy nyitva (klasszikus accordion) */
        items.forEach((other) => {
          if (other === item) return;
          other.classList.remove('is-open');
          const ot = Apex.qs('.accordion-trigger', other);
          const op = Apex.qs('.accordion-panel', other);
          if (ot) ot.setAttribute('aria-expanded', 'false');
          if (op) op.style.maxHeight = null;
        });

        if (isOpen) {
          item.classList.remove('is-open');
          trigger.setAttribute('aria-expanded', 'false');
          panel.style.maxHeight = null;
        } else {
          item.classList.add('is-open');
          trigger.setAttribute('aria-expanded', 'true');
          panel.style.maxHeight = panel.scrollHeight + 'px';
        }
      });
    });

    /* Átméretezéskor a nyitott panel magasságát igazítjuk */
    window.addEventListener('resize', () => {
      items.forEach((item) => {
        if (item.classList.contains('is-open')) {
          const panel = Apex.qs('.accordion-panel', item);
          if (panel) panel.style.maxHeight = panel.scrollHeight + 'px';
        }
      });
    });
  }

  /* ----------------------------------------------------------------------- */
  /*  Init                                                                   */
  /* ----------------------------------------------------------------------- */

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadData);
  } else {
    loadData();
  }
})();
