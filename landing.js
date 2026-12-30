/* t u r n — The Landing: intentions, store links and Meta Pixel events. */
(function () {
  'use strict';
  var cfg = window.TURN_LANDING || {};
  var doc = document;

  /* Meta Pixel: loads only when a Pixel ID is set. */
  if (cfg.pixelId && !window.fbq) {
    (function (f, b, e, v, n, t, s) {
      if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
      t = b.createElement(e); t.async = true; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    })(window, doc, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init', cfg.pixelId);
    window.fbq('track', 'PageView');
  }

  /* Which phone the reader is on. It picks the store shown and is sent with every tap. */
  var ua = navigator.userAgent || '';
  var device = /Android/i.test(ua) ? 'android'
    : (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) ? 'ios' : 'other';

  /* Each tap is its own event. "placement" says which button on the page, "device" which kind of phone. */
  var EVENTS = { appstore: 'AppStoreTap', googleplay: 'GooglePlayTap', ring: 'RingTap' };
  function track(key, placement) {
    var name = EVENTS[key]; if (!name) return;
    var params = { device: device }; if (placement) params.placement = placement;
    if (typeof window.fbq === 'function') window.fbq('trackCustom', name, params);
    if (cfg.debug && window.console) console.log('[turn] ' + name, params);
    (window.TURN_EVENTS = window.TURN_EVENTS || []).push({ event: name, placement: placement || '', device: device, t: Date.now() });
  }
  doc.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-track]') : null;
    if (el) track(el.getAttribute('data-track'), el.getAttribute('data-place'));
  }, true);

  /* The store follows the phone. Until a Google Play link exists everyone gets the App Store.
     With one: an iPhone sees the App Store only, an Android phone Google Play only (the small
     "enter" link at the top goes there too), and anything else sees both buttons. */
  if (cfg.googlePlayUrl) {
    var each = function (sel, fn) { Array.prototype.forEach.call(doc.querySelectorAll(sel), fn); };
    each('.tl-btn[data-track="googleplay"]', function (a) { a.href = cfg.googlePlayUrl; a.hidden = device === 'ios'; });
    if (device === 'android') {
      each('.tl-btn[data-track="appstore"]', function (a) { a.hidden = true; });
      each('[data-store]', function (a) { a.href = cfg.googlePlayUrl; a.setAttribute('data-track', 'googleplay'); });
    }
  }

  /* Nine intentions: tap a title to show its line; one open at a time. */
  var items = Array.prototype.slice.call(doc.querySelectorAll('.tl-int'));
  function setOpen(item, open) {
    item.classList.toggle('is-open', open);
    var b = item.querySelector('.tl-int__btn'); if (b) b.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  items.forEach(function (item) {
    var b = item.querySelector('.tl-int__btn'); if (!b) return;
    b.addEventListener('click', function () {
      var open = !item.classList.contains('is-open');
      items.forEach(function (other) { if (other !== item) setOpen(other, false); });
      setOpen(item, open);
    });
  });

  /* ---------------------------------------------------------------------------------------------
     Motion. Modelled on Jay's reference (o-p-e-n.com/human-nature), inside his own build notes:
     the views keep their drawn positions and the type does not move.
     - Pinned field: each view arrives dim and its words light up one by one, in reading order, as
       the reader scrolls; it holds fully lit, then fades and the next view arrives. Everything is a
       function of the scroll position: stop and it holds, scroll back and it retraces. No timers.
     - Ordinary sections: each line fades in once, with an 8px rise, as it enters the screen, and
       fades back out as it leaves through the top.
     - Hero: its copy fades and the picture dims as it is scrolled away.
     With reduced motion nothing here runs and all text is simply shown.
     --------------------------------------------------------------------------------------------- */
  var raf = window.requestAnimationFrame;
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var still = function () { return !!(reduce && reduce.matches); };
  var lin = function (t) { return t <= 0 ? 0 : t >= 1 ? 1 : t; };
  var ease = function (t) { t = lin(t); return t * t * (3 - 2 * t); };
  var round = function (o) { return Math.round(o * 1000) / 1000; };
  var num = function (el, name, d) { var v = el.getAttribute(name); return v === null ? d : parseFloat(v); };
  var slice = function (list) { return Array.prototype.slice.call(list); };

  /* --- The fading sequence: three views of one pinned field ----------------------------------- */
  var seq = doc.querySelector('[data-seq]');
  var drawSeq = function () {}, drawHero = function () {}, drawLeave = function () {};
  if (seq && raf) {
    var pin = seq.querySelector('.tl-seq__pin');
    var STEP = 1.44;      /* one step of the sequence = 144svh of scrolling */
    var FADE_IN = 0.16;   /* a view arrives (dim) over this much of a step */
    var FADE_OUT = 0.2;   /* and leaves over this much */
    var DIM = 0.5;        /* brightness of a word before it is read */
    var WORD = 0.12;      /* one word takes this much of a step to light up */
    var GAP = 0.045;      /* the next word starts this much later */
    var READ = 0.42;      /* all words of a group are lit within this much of a step */

    /* Wrap each word of a group in a span so it can be lit on its own. A link counts as one word. */
    var splitWords = function (root, skip) {
      var out = [];
      var walk = function (node) {
        slice(node.childNodes).forEach(function (n) {
          if (n.nodeType === 3) {
            if (!n.nodeValue.trim()) return;
            var frag = doc.createDocumentFragment();
            n.nodeValue.split(/(\s+)/).forEach(function (s) {
              if (!s) return;
              if (/^\s+$/.test(s)) { frag.appendChild(doc.createTextNode(s)); return; }
              var w = doc.createElement('span'); w.className = 'tl-w'; w.textContent = s;
              frag.appendChild(w); out.push({ el: w, o: -1 });
            });
            node.replaceChild(frag, n);
          } else if (n.nodeType === 1 && n.tagName !== 'BR') {
            if (skip && skip(n)) return;
            if (n.tagName === 'A') { out.push({ el: n, o: -1 }); return; }
            walk(n);
          }
        });
      };
      walk(root);
      return out;
    };

    /* A part is a view, or a line inside a view that arrives later than its view. */
    var parts = slice(seq.querySelectorAll('.tl-view,[data-in]')).filter(function (el, i, all) { return all.indexOf(el) === i; }).map(function (el) {
      var isView = el.classList.contains('tl-view');
      var p = { el: el, isView: isView, a: num(el, 'data-in', null), b: num(el, 'data-out', null), o: -1 };
      p.words = splitWords(el, function (n) { return n !== el && n.hasAttribute('data-in'); });
      /* The first view scrolls into place, so its words light up on the way in ("data-lead"). */
      p.from = p.a === null ? num(el, 'data-lead', -0.95) : p.a + 0.06;
      var read = num(el, 'data-read', p.a === null ? 0.75 : READ);
      p.gap = p.words.length > 1 ? Math.min(p.a === null ? 0.08 : GAP, (read - WORD) / (p.words.length - 1)) : 0;
      p.lit = p.from + WORD + p.gap * Math.max(0, p.words.length - 1);
      return p;
    });
    var blocks = slice(seq.querySelectorAll('.tl-view__in'));
    var pinned = false;
    var progress = function () { return -seq.getBoundingClientRect().top / (pin.offsetHeight * STEP); };

    drawSeq = function () {
      if (!pinned) return;
      var p = progress();
      parts.forEach(function (x) {
        var o = 1;
        if (x.a !== null) o = ease((p - x.a) / FADE_IN);
        if (x.b !== null) o = Math.min(o, 1 - ease((p - x.b) / FADE_OUT));
        o = round(o);
        if (o !== x.o) {
          x.o = o; x.el.style.opacity = o;
          if (x.isView) x.el.style.pointerEvents = o > 0.5 ? '' : 'none';
        }
        if (o === 0) return;
        for (var i = 0; i < x.words.length; i++) {
          var w = x.words[i];
          var wo = round(DIM + (1 - DIM) * lin((p - (x.from + i * x.gap)) / WORD));
          if (wo !== w.o) { w.o = wo; w.el.style.opacity = wo; }
        }
      });
    };

    var setMode = function () {
      var want = !still();
      if (want) {
        seq.classList.add('is-pinned');
        var room = pin.clientHeight - 32;
        want = blocks.every(function (b) { return b.offsetHeight <= room; });
      }
      if (!want) {
        seq.classList.remove('is-pinned');
        parts.forEach(function (x) {
          x.o = -1; x.el.style.opacity = ''; x.el.style.pointerEvents = '';
          x.words.forEach(function (w) { w.o = -1; w.el.style.opacity = ''; });
        });
      }
      pinned = want; drawSeq();
    };
    var resizeQueued = false;
    var onResize = function () { if (resizeQueued) return; resizeQueued = true; raf(function () { resizeQueued = false; setMode(); }); };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.addEventListener('load', setMode);
    if (reduce) { if (reduce.addEventListener) reduce.addEventListener('change', setMode); else if (reduce.addListener) reduce.addListener(setMode); }

    /* Keyboard: when focus lands inside a view that is not showing, scroll to where it is fully lit. */
    seq.addEventListener('focusin', function (e) {
      if (!pinned || !e.target.closest) return;
      var v = e.target.closest('.tl-view'); if (!v) return;
      var x = parts.filter(function (q) { return q.el === v; })[0]; if (!x) return;
      var from = x.a === null ? 0 : x.lit, to = x.b === null ? Infinity : x.b, p = progress();
      if (p >= from && p <= to) return;
      var target = Math.min(from + 0.02, to === Infinity ? from + 0.02 : to - 0.02);
      window.scrollTo(0, (window.pageYOffset || doc.documentElement.scrollTop) + seq.getBoundingClientRect().top + target * pin.offsetHeight * STEP);
    });
    setMode();
  }

  /* --- Hero: copy fades and the picture dims as the hero is scrolled away ---------------------- */
  var hero = doc.querySelector('.tl-hero');
  if (hero && raf) {
    var heroCopy = slice(hero.querySelectorAll('.tl-top,.tl-hero__body'));
    var heroImg = hero.querySelector('.tl-hero__img');
    var hc = -1, hi = -1;
    drawHero = function () {
      var r = hero.getBoundingClientRect();
      var out = still() || r.height <= 0 ? 0 : lin(-r.top / r.height);
      var c = round(1 - lin((out - 0.5) / 0.28));   /* gone before its last line reaches the pinned link */
      var i = round(1 - 0.88 * lin((out - 0.45) / 0.55));
      if (c !== hc) { hc = c; heroCopy.forEach(function (el) { el.style.opacity = c === 1 ? '' : c; }); }
      if (i !== hi && heroImg) { hi = i; heroImg.style.opacity = i === 1 ? '' : i; }
    };
  }

  if (raf) {
    var queued = false;
    var draw = function () { queued = false; drawSeq(); drawHero(); drawLeave(); };
    window.addEventListener('scroll', function () { if (!queued) { queued = true; raf(draw); } }, { passive: true });
    draw();
  }

  /* --- Ordinary sections: each line fades in once, softly, as it enters the screen, and fades back
         out as it leaves through the top. The way out is tied to the scroll position, so the line
         returns when the reader scrolls back. Photos and the ring only fade in. --------------------- */
  if ('IntersectionObserver' in window && raf && !still()) {
    var LINES = '.tl-shaped__a,.tl-shaped__b,.tl-ask__a,.tl-ask__b,.tl-tech__b,.tl-leave__h,.tl-leave__p';
    var BLOCKS = '.tl-tech__a,.tl-nine__h,.tl-int,.tl-enter__h,.tl-enter__cta,.tl-enter__fine';
    var FADES = '.tl-shaped .tl-photo,.tl-ring';
    var vh = function () { return window.innerHeight || doc.documentElement.clientHeight; };
    var edge = vh() * 0.93;
    var leaving = [];
    var settle = function (t) { t.__set = true; t.classList.add('is-set'); };
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        (en.target.__rv || []).forEach(function (t) {
          t.classList.add('is-in');
          var d = parseFloat(t.style.getPropertyValue('--d')) || 0;
          window.setTimeout(function () { settle(t); drawLeave(); }, 1600 + d * 1000);
        });
      });
    }, { rootMargin: '0px 0px -7% 0px', threshold: 0 });
    var arm = function (el, kind) {
      var below = el.getBoundingClientRect().top > edge;
      var targets = [el];
      if (kind === 'lines' && el.querySelector('br')) {
        /* one span per drawn line, so the lines of a heading arrive (and leave) one after another */
        targets = []; var line = doc.createElement('span'); line.className = 'tl-ln';
        slice(el.childNodes).forEach(function (n) {
          if (n.nodeType === 1 && n.tagName === 'BR') { targets.push(line); line = doc.createElement('span'); line.className = 'tl-ln'; el.removeChild(n); return; }
          line.appendChild(n);
        });
        targets.push(line);
        targets.forEach(function (l, i) { l.style.setProperty('--d', (i * 0.18) + 's'); el.appendChild(l); });
      }
      if (kind !== 'fade') leaving = leaving.concat(targets);
      if (!below) { targets.forEach(function (t) { t.__set = true; }); return; }   /* already on screen: no fade-in */
      targets.forEach(function (t) { t.classList.add('tl-rv'); if (kind === 'fade') t.classList.add('tl-rv--fade'); });
      el.__rv = targets; io.observe(el);
    };
    slice(doc.querySelectorAll(LINES)).forEach(function (el) { arm(el, 'lines'); });
    slice(doc.querySelectorAll(BLOCKS)).forEach(function (el) { arm(el, 'block'); });
    slice(doc.querySelectorAll(FADES)).forEach(function (el) { arm(el, 'fade'); });
    /* once the pinned field is released, its last view leaves through the top like any other line */
    slice(doc.querySelectorAll('.tl-view__in')).forEach(function (el) { el.__set = true; leaving.push(el); });
    /* The way out: a line is fully lit until its lower edge is 22% of the screen from the top, and gone at 4%.
       A line that would pass under the link pinned in the corner is gone before it gets there. */
    var link = doc.querySelector('.tl-toplink'), band = 0;
    var measure = function () {
      band = 0;
      if (!link || !doc.createRange) return;
      var pad = parseFloat(window.getComputedStyle(link).paddingLeft) || 0;
      var left = link.getBoundingClientRect().left + pad - 8;   /* left edge of the link's text, with a little air */
      var range = doc.createRange();
      band = link.offsetTop + link.offsetHeight - pad;          /* lower edge of the link's text */
      leaving.forEach(function (t) { range.selectNodeContents(t); t.__hit = range.getBoundingClientRect().right > left; t.__o = -2; });
    };
    drawLeave = function () {
      var H = vh(), off = still();
      var next = leaving.map(function (t) {
        if (!t.__set) return -1;
        if (off) return 1;
        var r = t.getBoundingClientRect();
        var o = ease((r.bottom - H * 0.04) / (H * 0.18));
        if (t.__hit) o = Math.min(o, ease((r.top - band) / (H * 0.09)));
        return round(o);
      });
      leaving.forEach(function (t, i) {
        var o = next[i]; if (o < 0 || o === t.__o) return;
        t.__o = o; t.style.opacity = o === 1 ? '' : o;
      });
    };
    measure();
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { measure(); drawLeave(); });
    window.addEventListener('resize', function () { measure(); drawLeave(); });
    drawLeave();
  }
})();
