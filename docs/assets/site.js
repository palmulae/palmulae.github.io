// Palmulae site: two small helps on an app's page. The page works without them too.
//
// 1. A product tour (build.py block_tour): named tabs above a row of slides, one in view at a time. Without this
//    script the tabs are links to the slides and the row swipes sideways. With it, they are tabs: click one,
//    swipe, or use the arrow keys, Home and End, and the tabs and the slides keep step. No slide moves on its own.
// 2. A guide folded until opened (build.py block_guide): a link to it, or to anything inside it, opens it first.
(function () {
  'use strict';

  var reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  function tour(root) {
    var list = root.querySelector('.tour-tabs');
    var track = root.querySelector('.tour-track');
    var tabs = Array.prototype.slice.call(root.querySelectorAll('.tour-tab'));
    var slides = Array.prototype.slice.call(root.querySelectorAll('.tour-slide'));
    if (!list || !track || !tabs.length || tabs.length !== slides.length) return;

    var current = -1;
    var heading = -1; // the slide a click or a key is moving to, while the row scrolls there
    var settle = 0;

    list.setAttribute('role', 'tablist');
    tabs.forEach(function (tab, i) {
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', slides[i].id);
      slides[i].setAttribute('role', 'tabpanel');
      slides[i].setAttribute('aria-labelledby', tab.id);
      tab.addEventListener('click', function (event) {
        event.preventDefault();
        go(i);
      });
    });

    // Marks slide i as the one in view: its tab selected, the others out of reach of the keyboard and of
    // screen readers until they come into view.
    function show(i) {
      if (i === current) return;
      current = i;
      tabs.forEach(function (tab, k) {
        var on = k === i;
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        tab.tabIndex = on ? 0 : -1;
        slides[k].tabIndex = on ? 0 : -1;
        if (on) {
          slides[k].removeAttribute('inert');
          slides[k].removeAttribute('aria-hidden');
        } else {
          slides[k].setAttribute('inert', '');
          slides[k].setAttribute('aria-hidden', 'true');
        }
      });
    }

    function width() {
      return Math.max(1, track.clientWidth);
    }

    function go(i, focus) {
      i = (i + slides.length) % slides.length;
      show(i);
      var left = i * width();
      if (Math.abs(track.scrollLeft - left) > 1) heading = i;
      track.scrollTo({ left: left, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      if (focus) focus.call(null, i);
    }

    function focusTab(i) {
      tabs[i].focus();
    }

    function focusSlide(i) {
      slides[i].focus({ preventScroll: true });
    }

    function step(key, i) {
      if (key === 'ArrowRight') return i + 1;
      if (key === 'ArrowLeft') return i - 1;
      if (key === 'Home') return 0;
      if (key === 'End') return slides.length - 1;
      return null;
    }

    // Keys with Alt, Ctrl or Cmd held belong to the browser, such as Alt+Left for Back.
    function own(event) {
      return !(event.altKey || event.ctrlKey || event.metaKey);
    }

    list.addEventListener('keydown', function (event) {
      if (!own(event)) return;
      var next = step(event.key, current);
      if (next === null) return;
      event.preventDefault();
      go(next, focusTab);
    });

    // On a slide, the arrow keys move between slides too, and keep the focus on the slide in view.
    track.addEventListener('keydown', function (event) {
      if (!own(event) || (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft')) return;
      event.preventDefault();
      go(step(event.key, current), focusSlide);
    });

    // A swipe, a trackpad or a scroll bar moves the row: the tab follows the slide in view. While a click or a
    // key's own scroll is under way, the tab it chose stays selected.
    track.addEventListener('scroll', function () {
      clearTimeout(settle);
      settle = setTimeout(function () {
        heading = -1;
        follow();
      }, 140);
      if (heading === -1) follow();
    }, { passive: true });

    // A slide that had the focus hands it on to the one that takes its place, so the keyboard keeps its place.
    function follow() {
      var i = Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / width())));
      var had = current >= 0 && i !== current && slides[current].contains(document.activeElement);
      show(i);
      if (had) focusSlide(i);
    }

    window.addEventListener('resize', function () {
      track.scrollTo({ left: current * width(), behavior: 'auto' });
    });

    // A link to one slide, such as #walkthrough-travel, opens the tour on it.
    var start = 0;
    slides.forEach(function (slide, i) {
      if (location.hash === '#' + slide.id) start = i;
    });
    show(start);
    if (start) track.scrollLeft = start * width();
    root.classList.add('tour-ready');

    // Once the picture in view has loaded, fetch the others, so a click on any tab finds its picture ready.
    var first = slides[start].querySelector('img');
    function fetchAll() {
      slides.forEach(function (slide) {
        var img = slide.querySelector('img');
        if (img) img.loading = 'eager';
      });
    }
    if (first && !first.complete) {
      first.addEventListener('load', fetchAll, { once: true });
      first.addEventListener('error', fetchAll, { once: true });
    } else {
      fetchAll();
    }
  }

  // The guide that holds the element with this id, or whose own section this element is.
  function guideFor(id) {
    var el = id && document.getElementById(id);
    if (!el) return null;
    var guide = el.closest('details.guide') ||
      (el.classList.contains('block-guide') ? el.querySelector('details.guide') : null);
    return guide ? { el: el, guide: guide } : null;
  }

  function openGuides() {
    function fromHash(hash) {
      if (!hash || hash.charAt(0) !== '#') return null;
      try {
        return guideFor(decodeURIComponent(hash.slice(1)));
      } catch (err) {
        return null;
      }
    }
    // Before the browser follows a link, so it lands on the open guide.
    document.addEventListener('click', function (event) {
      var link = event.target.closest && event.target.closest('a[href^="#"]');
      var found = link && fromHash(link.getAttribute('href'));
      if (found) found.guide.open = true;
    });
    window.addEventListener('hashchange', function () {
      var found = fromHash(location.hash);
      if (found && !found.guide.open) {
        found.guide.open = true;
        found.el.scrollIntoView();
      }
    });
    var found = fromHash(location.hash);
    if (found) {
      found.guide.open = true;
      found.el.scrollIntoView();
    }
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-tour]'), tour);
  openGuides();
})();
