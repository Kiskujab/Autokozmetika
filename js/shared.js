/* =========================================================================
   Apex Detailing Studio — shared.js
   Globális funkciók: navigáció init, mobil menü nyit/zár, touch kezelés,
   sima görgetés, reveal animációk, segédfüggvények.
   ========================================================================= */

(function () {
  'use strict';

  /* ----------------------------------------------------------------------- */
  /*  Segédfüggvények (globálisan elérhetők az Apex névtéren keresztül)      */
  /* ----------------------------------------------------------------------- */

  const Apex = window.Apex || (window.Apex = {});

  /** Forint formázás ezres tagolással (pl. 1290000 -> "1 290 000 Ft"). */
  Apex.formatFt = function (value) {
    const rounded = Math.round(Number(value) || 0);
    const parts = rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return parts + ' Ft';
  };

  /** Egyszerű query selector segédek. */
  Apex.qs = (sel, ctx) => (ctx || document).querySelector(sel);
  Apex.qsa = (sel, ctx) => Array.from((ctx || document).querySelectorAll(sel));

  /** HTML escape, hogy a JSON-ból érkező szöveg ne okozzon XSS-t. */
  Apex.escapeHtml = function (str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  /* ----------------------------------------------------------------------- */
  /*  Navigáció: scroll állapot                                              */
  /* ----------------------------------------------------------------------- */

  function initNavScrollState() {
    const nav = document.getElementById('mainNav');
    if (!nav) return;

    const onScroll = () => {
      if (window.scrollY > 24) {
        nav.classList.add('is-scrolled');
      } else {
        nav.classList.remove('is-scrolled');
      }
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* ----------------------------------------------------------------------- */
  /*  Mobil menü: nyitás / zárás / touch kezelés                             */
  /* ----------------------------------------------------------------------- */

  function initMobileMenu() {
    const hamburger = document.getElementById('hamburgerBtn');
    const menu = document.getElementById('mobileMenu');
    const overlay = document.getElementById('menuOverlay');

    if (!hamburger || !menu) return;

    let isOpen = false;

    const openMenu = () => {
      isOpen = true;
      hamburger.classList.add('is-open');
      hamburger.setAttribute('aria-expanded', 'true');
      menu.classList.add('is-open');
      if (overlay) overlay.classList.add('is-open');
      document.body.classList.add('menu-locked');
    };

    const closeMenu = () => {
      isOpen = false;
      hamburger.classList.remove('is-open');
      hamburger.setAttribute('aria-expanded', 'false');
      menu.classList.remove('is-open');
      if (overlay) overlay.classList.remove('is-open');
      document.body.classList.remove('menu-locked');
    };

    const toggleMenu = (e) => {
      if (e) e.preventDefault();
      isOpen ? closeMenu() : openMenu();
    };

    /* Kattintás + touch (iOS Safari miatt mindkettő, dupla tüzelés ellen guard) */
    hamburger.addEventListener('click', toggleMenu);
    hamburger.addEventListener('touchend', function (e) {
      // A click is le fog tüzelni; itt csak a 300ms késleltetést kerüljük el.
      e.preventDefault();
      toggleMenu(e);
    }, { passive: false });

    /* Menüpontra kattintva záruljon be */
    Apex.qsa('a', menu).forEach((link) => {
      link.addEventListener('click', () => closeMenu());
    });

    /* Overlay-re kattintva záruljon be */
    if (overlay) {
      overlay.addEventListener('click', closeMenu);
      overlay.addEventListener('touchend', function (e) {
        e.preventDefault();
        closeMenu();
      }, { passive: false });
    }

    /* ESC zárja */
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) closeMenu();
    });

    /* Méretváltáskor desktopon záruljon be */
    window.addEventListener('resize', () => {
      if (window.innerWidth >= 1024 && isOpen) closeMenu();
    });

    Apex.closeMobileMenu = closeMenu;
  }

  /* ----------------------------------------------------------------------- */
  /*  Sima görgetés a belső horgonyokra                                      */
  /* ----------------------------------------------------------------------- */

  function initSmoothScroll() {
    Apex.qsa('a[href^="#"]').forEach((anchor) => {
      anchor.addEventListener('click', function (e) {
        const targetId = this.getAttribute('href');
        if (!targetId || targetId === '#' || targetId.length < 2) return;

        const target = document.querySelector(targetId);
        if (!target) return;

        e.preventDefault();
        if (Apex.closeMobileMenu) Apex.closeMobileMenu();

        target.scrollIntoView({ behavior: 'smooth', block: 'start' });

        // URL frissítése görgetés nélkül
        if (history.pushState) {
          history.pushState(null, '', targetId);
        }
      });
    });
  }

  /* ----------------------------------------------------------------------- */
  /*  Aktív menüpont kiemelése scroll szerint                                */
  /* ----------------------------------------------------------------------- */

  function initScrollSpy() {
    const links = Apex.qsa('.nav-link[href^="#"]');
    if (!links.length || !('IntersectionObserver' in window)) return;

    const map = new Map();
    links.forEach((link) => {
      const id = link.getAttribute('href');
      const sec = id && id.length > 1 ? document.querySelector(id) : null;
      if (sec) map.set(sec, link);
    });

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const link = map.get(entry.target);
        if (!link) return;
        if (entry.isIntersecting) {
          links.forEach((l) => l.classList.remove('is-active'));
          link.classList.add('is-active');
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px', threshold: 0 });

    map.forEach((_, sec) => observer.observe(sec));
  }

  /* ----------------------------------------------------------------------- */
  /*  Reveal (belépő) animációk                                              */
  /* ----------------------------------------------------------------------- */

  function initReveal() {
    const items = Apex.qsa('.reveal');
    if (!items.length) return;

    if (!('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });

    items.forEach((el) => observer.observe(el));
  }

  Apex.refreshReveal = initReveal;

  /* ----------------------------------------------------------------------- */
  /*  Év a footerben                                                         */
  /* ----------------------------------------------------------------------- */

  function initFooterYear() {
    const el = document.getElementById('footerYear');
    if (el) el.textContent = String(new Date().getFullYear());
  }

  /* ----------------------------------------------------------------------- */
  /*  Init                                                                   */
  /* ----------------------------------------------------------------------- */

  function init() {
    initNavScrollState();
    initMobileMenu();
    initSmoothScroll();
    initScrollSpy();
    initReveal();
    initFooterYear();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
