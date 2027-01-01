/* TCGF Sermon Library - search, tabs, and embed helpers (no dependencies) */
(function () {
  'use strict';
  var root = document.documentElement.getAttribute('data-root') || './';

  /* ------------------------------------------------------------ embed helpers */
  var inFrame = window.parent !== window;
  function reportHeight() {
    if (!inFrame) return;
    var h = Math.ceil(document.body.getBoundingClientRect().height + 40);
    try { window.parent.postMessage({ type: 'tcgf-library-height', height: h }, '*'); } catch (e) {}
  }
  if (inFrame) {
    if ('ResizeObserver' in window) new ResizeObserver(reportHeight).observe(document.body);
    window.addEventListener('load', reportHeight);
    window.addEventListener('resize', reportHeight);
    // When moving between pages inside the embed, bring the top of the embed into view.
    try {
      if (document.referrer && new URL(document.referrer).origin === location.origin) {
        window.parent.postMessage({ type: 'tcgf-library-top' }, '*');
      }
    } catch (e) {}
  }

  /* ------------------------------------------------------------ sermon page tabs */
  var tabs = document.querySelectorAll('.tabs a[data-tab]');
  if (tabs.length) {
    var canInline = !!navigator.pdfViewerEnabled && !window.matchMedia('(pointer: coarse)').matches;
    var panels = document.querySelectorAll('.panel');

    var show = function () {
      // hash is "#slug" or "#slug/page"
      var parts = decodeURIComponent(location.hash.replace(/^#/, '')).split('/');
      var slug = parts[0], page = parts[1], term = parts.slice(2).join('/');
      if (!slug || !document.getElementById('panel-' + slug)) slug = tabs[0].getAttribute('data-tab');
      tabs.forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-tab') === slug); });
      panels.forEach(function (p) {
        var on = p.getAttribute('data-panel') === slug;
        p.hidden = !on;
        if (!on) return;
        if (slug === 'read' && page) goTo(page);
        if (slug === 'bible') showBible(page, term);
        var v = p.querySelector('.viewer[data-src]');
        if (!v) return;
        // arriving from a search match: draw that page ourselves, with the words marked
        if (page && term) { showPage(p, v, page, term); return; }
        hidePage(p);
        v.hidden = false;
        if (!canInline) {
          v.hidden = true;
          p.querySelector('.nopdf').hidden = false;
          return;
        }
        var want = v.getAttribute('data-src') + (page ? '#page=' + encodeURIComponent(page) + (term ? '&search=' + encodeURIComponent(term) : '') : '');
        var f = v.querySelector('iframe');
        // a PDF viewer ignores a new page number in the same frame, so start a fresh one
        if (f && f.getAttribute('data-want') !== want) { f.remove(); f = null; }
        if (!f) {
          f = document.createElement('iframe');
          f.title = 'Document viewer';
          v.appendChild(f);
        }
        if (f.getAttribute('data-want') !== want) {
          f.setAttribute('data-want', want);
          f.src = want;
        }
      });
      reportHeight();
    };
    window.addEventListener('hashchange', show);
    setTimeout(show, 0);
  }


  /* ------------------------------------------------------------ reading view */
  function goTo(id) {
    var el = document.getElementById(id);
    if (!el) return;
    setTimeout(function () {
      el.scrollIntoView({ block: 'start' });
      el.classList.add('flash');
      setTimeout(function () { el.classList.remove('flash'); }, 2500);
    }, 60);
  }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function share(url, title, btn) {
    var done = function (msg) { var old = btn.textContent; btn.textContent = msg; setTimeout(function () { btn.textContent = old; }, 1800); };
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) { navigator.share({ title: title, url: url }).catch(function () {}); return; }
    var fallback = function () { window.prompt('Copy this link:', url); };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { done('Link copied'); }, fallback); else fallback();
  }
  document.querySelectorAll('button.share').forEach(function (b) {
    b.addEventListener('click', function () {
      var hash = /^#[a-z-]+$/.test(location.hash) ? location.hash : '';
      share(b.getAttribute('data-url') + hash, b.getAttribute('data-title'), b);
    });
  });
  var readPanel = document.getElementById('panel-read');
  if (readPanel) {
    var art = readPanel.querySelector('.reader'), size = parseInt(store('tcgf-size') || '0', 10) || 0;
    var applySize = function () { art.style.fontSize = (1.12 + size * 0.1) + 'rem'; reportHeight(); };
    readPanel.querySelectorAll('[data-size]').forEach(function (b) {
      b.addEventListener('click', function () { size = Math.max(-2, Math.min(6, size + +b.getAttribute('data-size'))); store('tcgf-size', size); applySize(); });
    });
    applySize();
    var url = readPanel.ownerDocument.querySelector('button.share');
    art.querySelectorAll('h2[id], p[id], blockquote[id]').forEach(function (el) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'plink'; b.title = 'Share this passage'; b.setAttribute('aria-label', 'Share this passage'); b.textContent = '\uD83D\uDD17';
      b.addEventListener('click', function () { share(url.getAttribute('data-url') + '#read/' + el.id, url.getAttribute('data-title'), b); });
      el.appendChild(b);
    });
    var outline = readPanel.querySelector('.outline details');
    if (outline && window.matchMedia('(max-width: 960px)').matches) outline.open = false;

    var box = readPanel.querySelector('.find'), input = box.querySelector('input'), status = box.querySelector('.find-status'), list = box.querySelector('.find-list'), timer;
    var run = function () {
      var q = input.value.trim().toLowerCase().replace(/^"|"$/g, '').replace(/\u2019/g, "'");
      list.innerHTML = ''; box.classList.toggle('open', q.length >= 2);
      if (q.length < 2) { status.textContent = ''; return; }
      var total = 0;
      art.querySelectorAll('h2[id], p[id], blockquote[id]').forEach(function (el) {
        var copy = el.cloneNode(true); copy.querySelectorAll('.at, .plink').forEach(function (x) { x.remove(); });
        var text = copy.textContent.replace(/\uD83D\uDD17/g, ''), at = text.toLowerCase().replace(/\u2019/g, "'").indexOf(q);
        if (at < 0) return;
        total++;
        if (total > 60) return;
        var li = document.createElement('li'), btn = document.createElement('button'), mark = document.createElement('mark');
        btn.type = 'button';
        btn.appendChild(document.createTextNode((at > 70 ? '\u2026' : '') + text.slice(Math.max(0, at - 70), at)));
        mark.textContent = text.slice(at, at + q.length); btn.appendChild(mark);
        btn.appendChild(document.createTextNode(text.slice(at + q.length, at + q.length + 110) + '\u2026'));
        btn.addEventListener('click', function () { box.classList.remove('open'); goTo(el.id); });
        li.appendChild(btn); list.appendChild(li);
      });
      status.textContent = total ? total + ' passage' + (total === 1 ? '' : 's') : 'No matches.';
    };
    input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 200); });
    input.addEventListener('focus', function () { if (status.textContent) box.classList.add('open'); });
    box.addEventListener('keydown', function (e) { if (e.key === 'Escape') box.classList.remove('open'); });
    document.addEventListener('click', function (e) { if (!box.contains(e.target)) box.classList.remove('open'); });
  }

  /* ------------------------------------------------------------ Bible tab */
  var bible = document.getElementById('panel-bible'), cameFrom = null;
  function chaptersOf(book) { if (!kjv[book]) kjv[book] = fetch(root + 'assets/kjv/' + book + '.json').then(function (r) { if (!r.ok) throw new Error(); return r.json(); }); return kjv[book]; }
  // address: #bible/<book>.<chapter>/<verse>-<verse>
  function showBible(where, range) {
    if (!where && bible.getAttribute('data-shown')) return;
    var parts = String(where || '').split('.'), bookSel = bible.querySelector('.bible-book'), chSel = bible.querySelector('.bible-chapter');
    var book = parts[0] || bible.getAttribute('data-book'), c = +(parts[1] || (parts[0] ? 1 : bible.getAttribute('data-chapter')));
    bookSel.value = book;
    if (!bookSel.value) { book = 'john'; bookSel.value = book; c = 1; }
    var opt = bookSel.options[bookSel.selectedIndex], total = +opt.getAttribute('data-chapters');
    c = Math.max(1, Math.min(total, c || 1));
    chSel.innerHTML = '';
    for (var i = 1; i <= total; i++) { var o = document.createElement('option'); o.value = o.textContent = i; chSel.appendChild(o); }
    chSel.value = c;
    var lo = +String(range || '').split('-')[0] || 0, hi = +String(range || '').split('-')[1] || lo;
    var key = book + '.' + c + '.' + lo + '.' + hi, box = bible.querySelector('.bible-text'), title = bible.querySelector('h2');
    if (bible.getAttribute('data-shown') === key) return;
    bible.setAttribute('data-shown', key);
    title.textContent = opt.textContent + ' ' + c;
    chaptersOf(book).then(function (chapters) {
      if (bible.getAttribute('data-shown') !== key) return;
      box.innerHTML = '';
      var first = null;
      chapters[c - 1].forEach(function (text, i) {
        var p = document.createElement('p'), sup = document.createElement('sup');
        sup.textContent = i + 1; p.appendChild(sup); p.appendChild(document.createTextNode(' ' + text));
        if (lo && i + 1 >= lo && i + 1 <= hi) { p.className = 'hit'; first = first || p; }
        box.appendChild(p);
      });
      // a second way back, beside the highlighted verses, so it is in view after the jump
      if (first && cameFrom) {
        var here = document.createElement('button');
        here.type = 'button'; here.className = 'btn ghost back-here'; here.textContent = '\u2190 Back to the lesson';
        here.addEventListener('click', function () { bible.querySelector('.bible-back').click(); });
        box.insertBefore(here, first);
      }
      if (first) setTimeout(function () { first.scrollIntoView({ block: 'center' }); }, 60);
      reportHeight();
    }).catch(function () { delete kjv[book]; bible.removeAttribute('data-shown'); box.textContent = 'The Bible text could not be loaded.'; });
  }
  if (bible) {
    var bookSel = bible.querySelector('.bible-book'), chSel = bible.querySelector('.bible-chapter'), back = bible.querySelector('.bible-back');
    var go = function (book, c) { location.hash = '#bible/' + book + '.' + c; };
    bookSel.addEventListener('change', function () { go(bookSel.value, 1); });
    chSel.addEventListener('change', function () { go(bookSel.value, chSel.value); });
    bible.querySelectorAll('[data-step]').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = bookSel.selectedIndex, c = +chSel.value + +b.getAttribute('data-step'), total = +bookSel.options[i].getAttribute('data-chapters');
        if (c < 1) { if (!i) return; i--; c = +bookSel.options[i].getAttribute('data-chapters'); }
        if (c > total) { if (i === bookSel.options.length - 1) return; i++; c = 1; }
        go(bookSel.options[i].value, c);
      });
    });
    back.addEventListener('click', function () {
      if (!cameFrom) return;
      var f = cameFrom; cameFrom = null; back.hidden = true;
      location.hash = f.hash;
      setTimeout(function () { f.link.scrollIntoView({ block: 'center' }); }, 120);
    });
    // the Read tab and the Bible tab stay in step: a chapter opened from the lesson remembers the way back
    var openInBible = function (link, book, c, v, e) {
      var panel = link.closest('.panel');
      cameFrom = { link: link, hash: '#' + (panel ? panel.getAttribute('data-panel') : 'read') };
      back.hidden = false;
      closePop();
      location.hash = '#bible/' + book + '.' + c + (v ? '/' + v + (e > v ? '-' + e : '') : '');
      setTimeout(function () { document.querySelector('.tabs').scrollIntoView({ block: 'start' }); }, 30);
    };
  }
  if (location.hash === '#watch') { var w = document.querySelector('.player-slot'); if (w) setTimeout(function () { w.scrollIntoView({ block: 'center' }); }, 200); }

  /* ------------------------------------------------------------ Scripture pop-ups (King James Version) */
  var pop = null, kjv = {};
  function closePop() { if (pop) { pop.remove(); pop = null; } }
  function openPop(a) {
    closePop();
    var book = a.getAttribute('data-b'), c = +a.getAttribute('data-c'), v = +a.getAttribute('data-v'), e = +a.getAttribute('data-e') || v;
    var box = document.createElement('div');
    box.className = 'verse-pop'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Scripture'); box.tabIndex = -1;
    box.innerHTML = '<div class="vp-head"><strong></strong><button type="button" class="vp-close" aria-label="Close">&times;</button></div><div class="vp-body">Loading&hellip;</div><div class="vp-foot"></div>';
    document.body.appendChild(box); pop = box;
    var place = function () {
      var r = a.getBoundingClientRect(), w = box.offsetWidth, vw = document.documentElement.clientWidth;
      box.style.left = Math.max(8, Math.min(r.left + window.scrollX, window.scrollX + vw - w - 8)) + 'px';
      box.style.top = (r.bottom + window.scrollY + 8) + 'px';
      reportHeight();
    };
    var name = a.textContent, title = box.querySelector('strong'), body = box.querySelector('.vp-body'), foot = box.querySelector('.vp-foot');
    box.querySelector('.vp-close').addEventListener('click', closePop);
    title.textContent = name; place();
    chaptersOf(book).then(function (chapters) {
      var verses = chapters[c - 1], whole = !v;
      var render = function (all) {
        body.innerHTML = '';
        verses.forEach(function (text, i) {
          var n = i + 1;
          if (!all && (n < v || n > e)) return;
          var p = document.createElement('p'), sup = document.createElement('sup');
          sup.textContent = n; p.appendChild(sup); p.appendChild(document.createTextNode(' ' + text));
          if (all && v && n >= v && n <= e) p.className = 'hit';
          body.appendChild(p);
        });
      };
      var bookName = a.closest('.chapter') ? name.replace(/ \d+$/, '') : name.replace(/,?\s+(chapter\s+)?(\d+|[a-z-]+)(\s*:.*|,?\s+(and\s+)?(in\s+)?verses?\b.*)?$/i, '');
      title.textContent = bookName + ' ' + c + (v ? ':' + v + (e > v ? '\u2013' + e : '') : '') + ' (KJV)';
      render(whole);
      if (bible) {
        var full = document.createElement('button'); full.type = 'button'; full.textContent = 'Read the whole chapter';
        full.addEventListener('click', function () { openInBible(a, book, c, v, e); });
        foot.appendChild(full);
      } else if (!whole) {
        var more = document.createElement('button'); more.type = 'button'; more.textContent = 'Read the whole chapter';
        more.addEventListener('click', function () { render(true); more.remove(); var h = body.querySelector('.hit'); if (h) body.scrollTop = h.offsetTop - body.offsetTop; });
        foot.appendChild(more);
      }
      if (!a.closest('.chapter')) {
        var all = document.createElement('a'); all.href = a.href; all.textContent = 'Lessons on this chapter'; foot.appendChild(all);
      }
      place(); box.focus({ preventScroll: true });
    }).catch(function () { delete kjv[book]; body.textContent = 'The verse could not be loaded.'; });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a.ref');
    if (a) { e.preventDefault(); openPop(a); return; }
    if (pop && !pop.contains(e.target)) closePop();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePop(); });

  /* ------------------------------------------------------------ video/audio stays with you while you read */
  var slot = document.querySelector('.player-slot');
  if (slot && 'IntersectionObserver' in window) {
    var player = slot.querySelector('.player'), shut = player.querySelector('.player-close'), dismissed = false, mini = false;
    var seen = null;   // the part of this page the visitor can see, when it sits inside the church page
    var setMini = function (on) {
      mini = on && !dismissed;
      player.classList.toggle('mini', mini); shut.hidden = !mini;
      player.classList.toggle('framed', mini && inFrame);
      if (!mini) player.style.top = player.style.left = '';
      else if (inFrame) place();
    };
    var place = function () {
      var host = player.offsetParent || document.body, box = host.getBoundingClientRect();
      var w = player.offsetWidth, h = player.offsetHeight;
      player.style.top = Math.round(seen.bottom - h - 14 - (box.top + window.pageYOffset)) + 'px';
      player.style.left = Math.round(document.documentElement.clientWidth - w - 14 - (box.left + window.pageXOffset)) + 'px';
    };
    shut.addEventListener('click', function () { dismissed = true; setMini(false); });
    // click a time in the transcript: the player starts again at that second and stays in view
    var frame = player.querySelector('iframe'), home = frame.getAttribute('src').split('?')[0];
    document.addEventListener('click', function (e) {
      var at = e.target.closest && e.target.closest('button.at');
      if (!at) return;
      frame.removeAttribute('loading');
      frame.src = home + '?t=' + at.getAttribute('data-t') + '&autoplay=1';
      document.querySelectorAll('.at-now').forEach(function (p) { p.classList.remove('at-now'); });
      at.parentNode.classList.add('at-now');
      if (dismissed) {
        dismissed = false;
        setMini(inFrame ? !!seen && slot.getBoundingClientRect().bottom + window.pageYOffset < seen.top + 60
                        : slot.getBoundingClientRect().bottom < 0);
      }
    });
    if (!inFrame) {
      new IntersectionObserver(function (es) {
        setMini(!es[0].isIntersecting && es[0].boundingClientRect.top < 0);
      }).observe(slot);
    } else {
      // A framed page is as tall as its contents and never scrolls itself. Thin markers down the page
      // tell us which stretch is on the visitor's screen, without any change to the church page.
      var STEP = 60, marks = [], on = {};
      var rail = document.createElement('div');
      rail.setAttribute('aria-hidden', 'true');
      rail.style.cssText = 'position:absolute;left:0;top:0;width:2px;height:0;pointer-events:none';
      document.body.appendChild(rail);
      var watcher = new IntersectionObserver(function (es) {
        es.forEach(function (e) { var i = e.target._i; if (e.isIntersecting) on[i] = 1; else delete on[i]; });
        var ids = Object.keys(on).map(Number);
        if (!ids.length) return;
        seen = { top: Math.min.apply(null, ids) * STEP, bottom: Math.max.apply(null, ids) * STEP };
        var slotBottom = slot.getBoundingClientRect().bottom + window.pageYOffset;
        setMini(slotBottom < seen.top + STEP);
      });
      var lay = function () {
        var n = Math.floor((document.body.getBoundingClientRect().height - 2) / STEP);
        while (marks.length < n) {
          var m = document.createElement('div');
          m._i = marks.length;
          m.style.cssText = 'position:absolute;left:0;width:2px;height:2px;top:' + marks.length * STEP + 'px';
          rail.appendChild(m); marks.push(m); watcher.observe(m);
        }
        while (marks.length > Math.max(0, n)) { var last = marks.pop(); watcher.unobserve(last); delete on[last._i]; rail.removeChild(last); }
      };
      lay();
      if ('ResizeObserver' in window) new ResizeObserver(lay).observe(document.body);
    }
  }

  /* ------------------------------------------------------------ a page of the PDF with the words marked */
  var pdfLib = null, pdfDocs = {};
  function loadPdf(url) {
    if (!pdfLib) pdfLib = import(new URL(root + 'assets/pdfjs/pdf.min.js', location.href).href).then(function (lib) {
      lib.GlobalWorkerOptions.workerSrc = new URL(root + 'assets/pdfjs/pdf.worker.min.js', location.href).href;
      return lib;
    });
    return pdfLib.then(function (lib) {
      if (!pdfDocs[url]) pdfDocs[url] = lib.getDocument({ url: url, isEvalSupported: false }).promise;
      return pdfDocs[url].then(function (doc) { return { lib: lib, doc: doc }; });
    });
  }

  function findRegex(term) {
    var words = String(term).replace(/^"|"$/g, '').split(/\s+/).filter(Boolean).map(function (w) {
      return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['\u2019]/g, "['\u2019]?");
    });
    return words.length ? new RegExp(words.join('[^A-Za-z0-9]+'), 'ig') : null;
  }

  // boxes (in canvas pixels) around every match on the page
  function matchBoxes(lib, content, viewport, term, ctx) {
    var text = '', runs = [], prev = null;
    content.items.forEach(function (it) {
      if (typeof it.str !== 'string') return;
      if (prev && it.str && !/\s$/.test(text)) {
        var sameLine = Math.abs(it.transform[5] - prev.transform[5]) < 2;
        if (!sameLine || it.transform[4] - (prev.transform[4] + prev.width) > (it.height || 10) * 0.15) text += ' ';
      }
      runs.push({ it: it, at: text.length });
      text += it.str;
      if (it.hasEOL) text += ' ';
      if (it.str) prev = it;
    });
    var re = findRegex(term), boxes = [], m;
    if (!re) return boxes;
    while ((m = re.exec(text))) {
      var from = m.index, to = from + m[0].length, first = true;
      runs.forEach(function (r) {
        var s = r.it.str, a = Math.max(from - r.at, 0), b = Math.min(to - r.at, s.length);
        if (b <= a) return;
        var t = lib.Util.transform(viewport.transform, r.it.transform), h = Math.hypot(t[2], t[3]);
        var full = r.it.width * viewport.scale;
        ctx.font = h + 'px serif';
        var unit = full / (ctx.measureText(s).width || 1);
        boxes.push({ x: t[4] + ctx.measureText(s.slice(0, a)).width * unit, y: t[5] - h * 0.86,
                     w: ctx.measureText(s.slice(a, b)).width * unit, h: h * 1.12, start: first });
        first = false;
      });
    }
    return boxes;
  }

  function hidePage(panel) {
    var view = panel.querySelector('.hl');
    if (view) view.remove();
  }

  function showPage(panel, viewer, pageNo, term) {
    var view = panel.querySelector('.hl');
    if (!view) {
      view = document.createElement('div');
      view.className = 'hl';
      view.innerHTML = '<div class="hl-bar"><button type="button" class="btn ghost" data-go="-1" aria-label="Previous page">&lsaquo;</button>' +
        '<span class="hl-status" aria-live="polite"></span><button type="button" class="btn ghost" data-go="1" aria-label="Next page">&rsaquo;</button>' +
        '<button type="button" class="btn ghost hl-close">Show whole document</button></div><div class="hl-page"></div>';
      viewer.parentNode.insertBefore(view, viewer);
      view.querySelector('.hl-close').addEventListener('click', function () {
        location.hash = '#' + panel.getAttribute('data-panel') + '/' + view._page;
      });
      view.querySelectorAll('[data-go]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          drawPage(view, viewer, Math.max(1, Math.min(view._total || 1, view._page + +btn.getAttribute('data-go'))), view._term, false);
        });
      });
    }
    viewer.hidden = true;
    var none = panel.querySelector('.nopdf');
    if (none) none.hidden = true;
    drawPage(view, viewer, +pageNo || 1, term, true);
  }

  function drawPage(view, viewer, pageNo, term, jump) {
    var status = view.querySelector('.hl-status'), holder = view.querySelector('.hl-page'), turn = view._turn = (view._turn || 0) + 1;
    view._page = pageNo; view._term = term;
    status.textContent = 'Loading page ' + pageNo + '\u2026';
    if (jump) setTimeout(function () { view.scrollIntoView({ block: 'start' }); }, 30);
    loadPdf(viewer.getAttribute('data-src')).then(function (p) {
      return p.doc.getPage(pageNo).then(function (page) {
        var width = Math.min(holder.clientWidth || 800, 900), base = page.getViewport({ scale: 1 });
        var ratio = Math.min(window.devicePixelRatio || 1, 2), viewport = page.getViewport({ scale: width / base.width * ratio });
        var canvas = document.createElement('canvas');
        canvas.width = viewport.width; canvas.height = viewport.height;
        var ctx = canvas.getContext('2d');
        return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
          return page.getTextContent();
        }).then(function (content) {
          if (view._turn !== turn) return;
          var sheet = document.createElement('div');
          sheet.className = 'hl-sheet'; sheet.style.maxWidth = width + 'px';
          sheet.appendChild(canvas);
          var boxes = matchBoxes(p.lib, content, viewport, term, ctx), first = null, count = 0;
          boxes.forEach(function (b) {
            var mark = document.createElement('span');
            mark.className = 'hl-mark';
            mark.style.left = (b.x / viewport.width * 100) + '%'; mark.style.top = (b.y / viewport.height * 100) + '%';
            mark.style.width = (b.w / viewport.width * 100) + '%'; mark.style.height = (b.h / viewport.height * 100) + '%';
            sheet.appendChild(mark);
            if (b.start) count++;
            first = first || mark;
          });
          holder.innerHTML = ''; holder.appendChild(sheet);
          view._total = p.doc.numPages;
          status.textContent = 'Page ' + pageNo + ' of ' + p.doc.numPages + (count ? ' \u00b7 ' + count + ' highlighted' : ' \u00b7 no match on this page');
          reportHeight();
          if (jump && first) setTimeout(function () { first.scrollIntoView({ block: 'center' }); }, 80);
        });
      });
    }).catch(function () {
      if (view._turn === turn) status.textContent = 'This page could not be drawn. Use Open full screen above.';
    });
  }

  /* ------------------------------------------------------------ find inside a document */
  document.querySelectorAll('.find[data-text]').forEach(function (box) {
    var input = box.querySelector('input'), status = box.querySelector('.find-status'), list = box.querySelector('.find-list');
    var slug = box.getAttribute('data-slug'), url = box.getAttribute('data-text'), pages = null, loadingP = null, timer = null;
    function setOpen(on) { box.classList.toggle('open', on); }
    function getPages() {
      if (pages) return Promise.resolve(pages);
      if (!loadingP) loadingP = fetch(url).then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (x) { pages = x.split('\f'); return pages; }).catch(function () { pages = []; return pages; });
      return loadingP;
    }
    function esc2(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function rx(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
    function run() {
      var q = input.value.trim().replace(/^"|"$/g, '');
      list.innerHTML = '';
      setOpen(q.length >= 2);
      if (q.length < 2) { status.textContent = ''; return; }
      status.textContent = 'Searching\u2026';
      getPages().then(function (pg) {
        if (input.value.trim().replace(/^"|"$/g, '') !== q) return;
        if (!pg.join('').trim()) { status.textContent = 'This document has no searchable text.'; return; }
        var words = q.split(/\s+/).filter(Boolean).map(function (w) { return rx(w).replace(/['\u2019]/g, "['\u2019]?"); });
        var re = new RegExp('(' + words.join('[^A-Za-z0-9]+') + ')', 'ig');
        var total = 0, shown = 0, html = '';
        pg.forEach(function (text, i) {
          var m, perPage = 0;
          re.lastIndex = 0;
          while ((m = re.exec(text))) {
            total++;
            if (m[0].length === 0) { re.lastIndex++; continue; }
            if (shown < 80 && perPage < 4) {
              var a = Math.max(0, m.index - 70), b = Math.min(text.length, m.index + m[0].length + 110);
              var before = esc2(text.slice(a, m.index)), hit = esc2(m[0]), after = esc2(text.slice(m.index + m[0].length, b));
              html += '<li><button type="button" data-page="' + (i + 1) + '"><span class="pg">Page ' + (i + 1) + '</span>' +
                (a > 0 ? '\u2026' : '') + before + '<mark>' + hit + '</mark>' + after + (b < text.length ? '\u2026' : '') + '</button></li>';
              shown++; perPage++;
            }
          }
        });
        status.textContent = total ? (total + ' match' + (total === 1 ? '' : 'es') + (shown < total ? ' (showing first ' + shown + ')' : '')) : 'No matches.';
        list.innerHTML = html;
        reportHeight();
      });
    }
    input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 200); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); var b = list.querySelector('button'); if (b) b.click(); } });
    // The match list closes when you pick a match or leave the box, and comes back when you return to it.
    input.addEventListener('focus', function () { if (status.textContent) setOpen(true); });
    input.addEventListener('click', function () { if (status.textContent) setOpen(true); });
    box.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
    document.addEventListener('click', function (e) { if (!box.contains(e.target)) setOpen(false); });
    window.addEventListener('blur', function () { setTimeout(function () { if (document.activeElement && document.activeElement.tagName === 'IFRAME') setOpen(false); }, 0); });
    list.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-page]');
      if (!b) return;
      var next = '#' + slug + '/' + b.getAttribute('data-page') + '/' + encodeURIComponent(input.value.trim());
      if (location.hash === next) window.dispatchEvent(new Event('hashchange')); else location.hash = next;
      setOpen(false);
    });
  });

  /* ------------------------------------------------------------ home page filters */
  var fchips = document.querySelectorAll('.fchip');
  if (fchips.length) {
    var state = { cat: 'all', has: {} };
    var apply = function () {
      var anyVisible = false;
      document.querySelectorAll('.cat').forEach(function (sec) {
        var secOk = state.cat === 'all' || sec.getAttribute('data-cat') === state.cat;
        var vis = 0;
        sec.querySelectorAll('.card').forEach(function (c) {
          var types = (c.getAttribute('data-types') || '').split(' ');
          var ok = secOk && Object.keys(state.has).every(function (k) { return types.indexOf(k) >= 0; });
          c.hidden = !ok;
          if (ok) vis++;
        });
        sec.hidden = vis === 0;
        if (vis) anyVisible = true;
      });
      var nm = document.getElementById('no-match');
      if (nm) nm.hidden = anyVisible;
      reportHeight();
    };
    fchips.forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.hasAttribute('data-cat')) {
          state.cat = b.getAttribute('data-cat');
          fchips.forEach(function (o) { if (o.hasAttribute('data-cat')) o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
        } else {
          var k = b.getAttribute('data-has');
          if (state.has[k]) { delete state.has[k]; b.setAttribute('aria-pressed', 'false'); }
          else { state.has[k] = 1; b.setAttribute('aria-pressed', 'true'); }
        }
        apply();
      });
    });
  }

  /* ------------------------------------------------------------ search (index page) */
  var qBox = document.getElementById('q');
  var results = document.getElementById('results');
  var browse = document.getElementById('browse');
  if (!qBox || !results) return;

  var IDX = null, TERMS = null, loading = null;
  var textCache = {};

  function tok(s) {
    s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\u2019\u2018`]/g, "'");
    var m = s.match(/[a-z0-9']+/g) || [];
    var out = [];
    m.forEach(function (w) {
      w = w.replace(/'/g, '');
      if (w && (w.length > 1 || /\d/.test(w))) out.push(w);
    });
    return out;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function reEsc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  // "gods" should match God’s or God's
  function wordPattern(w) { return w.split('').map(reEsc).join("['\u2019]?"); }

  function loadIndex() {
    if (loading) return loading;
    loading = fetch(root + 'search-index.json').then(function (r) { return r.json(); }).then(function (j) {
      IDX = j;
      IDX.stopSet = {};
      j.stop.forEach(function (w) { IDX.stopSet[w] = 1; });
      TERMS = Object.keys(j.terms);
    });
    return loading;
  }
  function loadText(docIdx) {
    if (!textCache[docIdx]) {
      textCache[docIdx] = fetch(root + 'text/' + docIdx + '.txt')
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (t) { return t.split('\f'); })
        .catch(function () { return []; });
    }
    return textCache[docIdx];
  }

  function parseQuery(q) {
    var phrases = [];
    var rest = q.replace(/"([^"]+)"/g, function (_, p) { phrases.push(tok(p)); return ' '; });
    phrases = phrases.filter(function (p) { return p.length; });
    var words = tok(rest);
    phrases.forEach(function (p) { words = words.concat(p); });
    words = words.filter(function (w, i) { return words.indexOf(w) === i && !IDX.stopSet[w]; });
    return { words: words, phrases: phrases };
  }

  function expand(term) {
    if (IDX.terms[term]) {
      // exact + prefix matches (prefix only for 3+ letters)
      if (term.length < 3) return [term];
    }
    if (term.length < 3) return [];
    return TERMS.filter(function (t) { return t.indexOf(term) === 0; });
  }

  function runSearch(q) {
    var pq = parseQuery(q);
    if (!pq.words.length) return { pq: pq, hits: [] };
    var perTerm = pq.words.map(function (w) {
      var bySermon = {};
      expand(w).forEach(function (t) {
        var p = IDX.terms[t];
        for (var i = 0; i < p.length; i += 2) {
          var d = IDX.docs[p[i]];
          var s = d.m;
          var weight = d.k === 'meta' ? 8 : 1;
          var e = bySermon[s] || (bySermon[s] = { score: 0, docs: {} });
          e.score += p[i + 1] * weight;
          e.docs[p[i]] = (e.docs[p[i]] || 0) + p[i + 1];
        }
      });
      return bySermon;
    });
    var first = perTerm[0], hits = [];
    Object.keys(first).forEach(function (s) {
      var score = 0, docs = {}, ok = true;
      for (var i = 0; i < perTerm.length; i++) {
        var e = perTerm[i][s];
        if (!e) { ok = false; break; }
        score += e.score;
        Object.keys(e.docs).forEach(function (d) { docs[d] = (docs[d] || 0) + e.docs[d]; });
      }
      if (ok) hits.push({ sermon: +s, score: score, docs: docs });
    });
    hits.sort(function (a, b) { return b.score - a.score; });
    return { pq: pq, hits: hits };
  }

  function highlight(text, pq) {
    var pats = pq.words.map(function (w) { return wordPattern(w) + '\\w*'; });
    if (!pats.length) return esc(text);
    var re = new RegExp('(^|[^A-Za-z0-9])(' + pats.join('|') + ')', 'ig');
    var out = '', last = 0, m;
    while ((m = re.exec(text))) {
      var start = m.index + m[1].length;
      out += esc(text.slice(last, start)) + '<mark>' + esc(m[2]) + '</mark>';
      last = start + m[2].length;
      if (m[0].length === 0) re.lastIndex++;
    }
    return out + esc(text.slice(last));
  }

  function phraseRegex(words) {
    return new RegExp(words.map(wordPattern).join("[^A-Za-z0-9]+"), 'i');
  }

  // Find the best page + snippet inside one document.
  function findSnippet(pages, pq) {
    var needles = pq.phrases.length ? pq.phrases[0] : [pq.words[0]];
    var re = pq.phrases.length ? phraseRegex(needles) : new RegExp('(^|[^A-Za-z0-9])' + wordPattern(needles[0]), 'i');
    for (var i = 0; i < pages.length; i++) {
      var m = re.exec(pages[i]);
      if (m) {
        var at = m.index;
        var a = Math.max(0, at - 110), b = Math.min(pages[i].length, at + 190);
        var txt = pages[i].slice(a, b);
        if (a > 0) txt = '\u2026' + txt.replace(/^\S*\s/, '');
        if (b < pages[i].length) txt = txt.replace(/\s\S*$/, '') + '\u2026';
        return { page: i + 1, text: txt };
      }
    }
    return null;
  }

  function docHasPhrases(pages, pq) {
    var res = pq.phrases.map(phraseRegex);
    var all = pages.join(' ');
    return res.every(function (re) { return re.test(all); });
  }

  var seq = 0;
  function render(q) {
    var mySeq = ++seq;
    q = q.trim();
    if (!q) {
      results.hidden = true; browse.hidden = false; return;
    }
    browse.hidden = true; results.hidden = false;
    results.innerHTML = '<p class="empty">Searching&hellip;</p>';
    loadIndex().then(function () {
      if (mySeq !== seq) return;
      var r = runSearch(q);
      var hits = r.hits.slice(0, 60);
      var check = Promise.resolve(hits);
      if (r.pq.phrases.length) {
        // verify exact phrases against the document text
        check = Promise.all(hits.map(function (h) {
          var ids = Object.keys(h.docs).map(Number).filter(function (d) { return IDX.docs[d].x; });
          return Promise.all(ids.map(function (d) { return loadText(d).then(function (p) { return docHasPhrases(p, r.pq) ? d : -1; }); }))
            .then(function (ok) {
              var good = ok.filter(function (d) { return d >= 0; });
              if (!good.length) {
                // phrase may live in title/description only
                var meta = IDX.sermons[h.sermon];
                var blob = [meta.t, meta.se, meta.sc, meta.ds].join(' ');
                if (r.pq.phrases.every(function (p) { return phraseRegex(p).test(blob); })) return h;
                return null;
              }
              var keep = {};
              good.forEach(function (d) { keep[d] = h.docs[d]; });
              h.docs = keep;
              return h;
            });
        })).then(function (arr) { return arr.filter(Boolean); });
      }
      check.then(function (final) {
        if (mySeq !== seq) return;
        if (!r.pq.words.length) {
          results.innerHTML = '<p class="empty">Try a more specific word or phrase.</p>';
          return;
        }
        if (!final.length) {
          results.innerHTML = '<p class="empty">No matches for <strong>' + esc(q) + '</strong>. Try fewer or different words.</p>';
          return;
        }
        var html = '<h2>' + final.length + (final.length === 60 ? '+' : '') + ' lesson' + (final.length === 1 ? '' : 's') + ' found</h2>';
        final.forEach(function (h, i) {
          var s = IDX.sermons[h.sermon];
          var meta = [s.se, s.sc, s.d].filter(Boolean).map(esc).join(' &middot; ');
          var chips = Object.keys(h.docs).map(Number).filter(function (d) { return IDX.docs[d].k !== 'meta'; })
            .sort(function (a, b) { return a - b; })
            .map(function (d) { return '<a class="chip" href="' + root + s.u + '#' + IDX.docs[d].k + '">' + esc(IDX.docs[d].l) + '</a>'; }).join('');
          html += '<div class="result" data-i="' + i + '"><a class="r-title" href="' + root + s.u + '">' + highlight(s.t, r.pq) + '</a>' +
            '<div class="meta">' + meta + '</div>' +
            (chips ? '<div class="chips" style="margin-top:8px">' + chips + '</div>' : '') +
            '<div class="snip"></div></div>';
        });
        results.innerHTML = html;
        // fill in snippets for the first results (best-matching document each)
        final.slice(0, 25).forEach(function (h, i) {
          var cand = Object.keys(h.docs).map(Number).filter(function (d) { return IDX.docs[d].x; })
            .sort(function (a, b) { return h.docs[b] - h.docs[a]; });
          if (!cand.length) {
            var ds = IDX.sermons[h.sermon].ds;
            if (ds) {
              var slot0 = results.querySelector('.result[data-i="' + i + '"] .snip');
              if (slot0) slot0.innerHTML = highlight(ds, r.pq);
            }
            return;
          }
          loadText(cand[0]).then(function (pages) {
            if (mySeq !== seq) return;
            var sn = findSnippet(pages, r.pq);
            var slot = results.querySelector('.result[data-i="' + i + '"] .snip');
            if (!sn || !slot) return;
            var d = IDX.docs[cand[0]];
            var link = root + IDX.sermons[h.sermon].u + '#' + d.k + '/' + sn.page;
            slot.innerHTML = '<span class="snip-label">' + esc(d.l) + ' &middot; p. ' + sn.page + '</span><br>' +
              '<a href="' + link + '">' + highlight(sn.text, r.pq) + '</a>';
            reportHeight();
          });
        });
        reportHeight();
      });
    }).catch(function () {
      results.innerHTML = '<p class="empty">Search needs to be loaded from the website (not opened as a local file).</p>';
    });
  }

  var timer = null;
  qBox.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(function () {
      var q = qBox.value;
      try {
        var u = new URL(location.href);
        if (q.trim()) u.searchParams.set('q', q); else u.searchParams.delete('q');
        history.replaceState(null, '', u);
      } catch (e) {}
      render(q);
    }, 200);
  });
  document.getElementById('search-form').addEventListener('submit', function (e) {
    e.preventDefault(); render(qBox.value);
  });
  var initial = new URLSearchParams(location.search).get('q');
  if (initial) { qBox.value = initial; render(initial); }
})();

/* The good news pop-up. The library sits in a tall frame on the church page, so the box opens
   beside the link that was pressed, not in the middle of the whole page. */
(function () {
  var box = document.getElementById('gospel');
  if (!box) return;
  var card = box.querySelector('.gospel-card'), opener = null;
  function close() { box.hidden = true; document.body.style.minHeight = ''; if (opener) opener.focus(); window.dispatchEvent(new Event('resize')); }
  document.querySelectorAll('[data-gospel]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault(); opener = a; box.hidden = false;
      var top = Math.max(12, a.getBoundingClientRect().top + window.pageYOffset - 60);
      card.style.marginTop = top + 'px';
      // short pages grow to hold the whole box, so the frame grows with them
      var need = top + card.offsetHeight + 24;
      if (need > document.documentElement.scrollHeight) document.body.style.minHeight = need + 'px';
      box.style.height = Math.max(need, document.documentElement.scrollHeight) + 'px';
      card.focus({ preventScroll: true });
      window.dispatchEvent(new Event('resize'));
    });
  });
  box.querySelector('.gospel-close').addEventListener('click', close);
  box.addEventListener('click', function (e) { if (e.target === box) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) close(); });
})();

/* sections ease in as they are reached; without this script everything is simply visible */
(function () {
  if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var els = document.querySelectorAll('.featurebar .feature, .strip-col, h2.rule, .latest .tile, .serieswall a, .cat h2, .grid .card, .rows li');
  var watch = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      watch.unobserve(e.target);
    });
  }, { threshold: 0.08 });
  els.forEach(function (el) { el.classList.add('reveal'); watch.observe(el); });
})();

/* light and dark, remembered on this device */
(function () {
  var btn = document.querySelector('[data-theme-btn]'), root = document.documentElement;
  if (!btn) return;
  var show = function () {
    var on = root.getAttribute('data-theme') === 'dark';
    btn.innerHTML = on ? '&#9728; Light' : '&#9790; Dark';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  };
  btn.addEventListener('click', function () {
    var on = root.getAttribute('data-theme') !== 'dark';
    if (on) root.setAttribute('data-theme', 'dark'); else root.removeAttribute('data-theme');
    try { localStorage.setItem('tcgf-dark', on ? '1' : '0'); } catch (e) { }
    show();
  });
  show();
})();

/* Bible navigation, laid out like Tecarta's: one reference button, then Book, Chapter and Verse grids.
   The page's own <select>s stay (hidden) and still do the work. */
(function () {
  var script = document.currentScript, base = script ? script.src.replace(/assets\/[^\/]*$/, '') : '';
  var pop, opener, texts = {};
  var SHORT = ('Gen Exo Lev Num Deu Jos Jdg Rut 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Neh Est Job Psa Pro Ecc Son Isa Jer Lam Eze Dan Hos Joe Amo Oba Jon Mic Nah Hab Zep Hag Zec Mal ' +
    'Mat Mar Luk Joh Act Rom 1Co 2Co Gal Eph Phi Col 1Th 2Th 1Ti 2Ti Tit Phm Heb Jas 1Pe 2Pe 1Jn 2Jn 3Jn Jud Rev').split(' ');
  /* the last book of each group, and the group's colour class */
  var GROUPS = [[4, 'law'], [16, 'hist'], [21, 'poet'], [26, 'major'], [38, 'minor'], [42, 'gosp'], [43, 'hist'], [56, 'paul'], [64, 'gen'], [65, 'rev']];
  function group(i) { for (var g = 0; g < GROUPS.length; g++) if (i <= GROUPS[g][0]) return GROUPS[g][1]; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; }
  function close(refocus) { if (!pop) return; pop.remove(); pop = null; if (opener) { opener.setAttribute('aria-expanded', 'false'); if (refocus) opener.focus(); } }
  function place() {
    if (!pop) return;
    var s = pop.style; s.left = s.top = s.bottom = s.width = s.maxHeight = '';
    if (window.innerWidth <= 600) return;   // phones: a sheet from the bottom
    var r = opener.getBoundingClientRect(), w = Math.min(396, window.innerWidth - 24), want = 540;
    var below = window.innerHeight - r.bottom - 20, above = r.top - 20, up = below < 360 && above > below;
    var room = up ? above : below, h = Math.max(240, Math.min(want, room));
    s.width = w + 'px';
    s.left = Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2)) + 'px';
    s.maxHeight = h + 'px';
    if (up) s.bottom = (window.innerHeight - r.top + 8) + 'px'; else s.top = (r.bottom + 8) + 'px';
  }
  function chose(sel, value) { sel.value = value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
  function total(book, i) { return +book.options[i].getAttribute('data-chapters') || 1; }
  function text(slug) { return texts[slug] || (texts[slug] = fetch(base + 'assets/kjv/' + slug + '.json').then(function (r) { if (!r.ok) throw 0; return r.json(); }).catch(function (e) { delete texts[slug]; throw e; })); }
  /* turn the page's Bible to this book and chapter */
  function go(book, chapter, i, c) {
    var slug = book.options[i].value;
    if (book.value !== slug) { chose(book, slug); if (c === 1) return; }
    else if (String(chapter.value) === String(c)) return;
    if (!chapter.querySelector('option[value="' + c + '"]')) {
      chapter.innerHTML = '';
      for (var n = 1; n <= total(book, i); n++) chapter.add(new Option(n, n));
    }
    chose(chapter, c);
  }
  /* once the chapter is on the page, bring the verse into view and mark it */
  function jump(box, words, v, tries) {
    var p = box && box.querySelectorAll(':scope > p')[v - 1];
    if (p && p.textContent.slice(-words.length) === words) {
      Array.prototype.forEach.call(box.querySelectorAll('.bp-hit, .hit'), function (x) { x.classList.remove('bp-hit', 'hit'); });
      Array.prototype.forEach.call(box.children, function (x) { x.style.background = ''; });
      p.classList.add('bp-hit'); p.scrollIntoView({ block: 'center' });
    } else if (tries) setTimeout(function () { jump(box, words, v, tries - 1); }, 100);
  }
  function open(btn, book, chapter, box) {
    var same = pop && opener === btn;
    close(false);
    if (same) return;
    opener = btn; btn.setAttribute('aria-expanded', 'true');
    var bi = book.selectedIndex, ci = +chapter.value || 1, step = 'book';
    pop = el('div', 'bp-pop'); pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Go to a passage');
    var tabs = el('div', 'bp-tabs'), list = el('div', 'bp-list');
    var names = { book: 'Book', chapter: 'Chapter', verse: 'Verse' }, tab = {};
    Object.keys(names).forEach(function (k) { var b = tab[k] = el('button', '', names[k]); b.addEventListener('click', function () { show(k); }); tabs.appendChild(b); });
    pop.appendChild(tabs); pop.appendChild(list);
    pop.addEventListener('click', function (e) { e.stopPropagation(); });
    function cell(into, label, on, run, cls) {
      var b = el('button', (cls || '') + (on ? ' on' : ''), label);
      b.addEventListener('click', run); into.appendChild(b); return b;
    }
    function numbers(count, current, run) {
      var grid = el('div', 'bp-grid nums');
      for (var n = 1; n <= count; n++) (function (n) { cell(grid, n, n === current, function () { run(n); }); })(n);
      list.appendChild(grid);
    }
    function pickChapter(c) { ci = c; go(book, chapter, bi, c); show('verse'); }
    function show(k) {
      step = k; list.textContent = '';
      Object.keys(tab).forEach(function (n) { tab[n].classList.toggle('on', n === k); tab[n].setAttribute('aria-pressed', n === k); });
      var name = book.options[bi].text;
      if (k === 'book') {
        [['Old Testament', 0, 39], ['New Testament', 39, 66]].forEach(function (t) {
          list.appendChild(el('h4', '', t[0]));
          var grid = el('div', 'bp-grid books');
          for (var i = t[1]; i < t[2] && i < book.options.length; i++) (function (i) {
            var b = cell(grid, SHORT[i], i === bi, function () {
              if (i !== bi) ci = 1;
              bi = i;
              if (total(book, i) > 1) show('chapter'); else pickChapter(1);
            }, 'g-' + group(i));
            b.title = book.options[i].text; b.setAttribute('aria-label', book.options[i].text);
          })(i);
          list.appendChild(grid);
        });
      } else {
        list.appendChild(el('h4', 'bp-where', k === 'chapter' ? name : name + ' ' + ci));
        if (k === 'chapter') numbers(total(book, bi), ci, pickChapter);
        else {
          var slug = book.options[bi].value, c = ci;
          text(slug).then(function (all) {
            if (!pop || step !== 'verse' || slug !== book.options[bi].value || c !== ci) return;
            numbers(all[c - 1].length, 0, function (v) { go(book, chapter, bi, c); close(true); setTimeout(function () { jump(box, all[c - 1][v - 1], v, 30); }, 120); });
            place();
          }).catch(function () { if (pop && step === 'verse') list.appendChild(el('p', 'bp-note', 'The verses could not be loaded.')); });
        }
      }
      list.scrollTop = 0;
      var on = list.querySelector('.on');
      if (on) list.scrollTop = Math.max(0, on.offsetTop - list.clientHeight + on.offsetHeight + 12);
      var first = on || list.querySelector('button');
      if (first) first.focus({ preventScroll: true });
    }
    document.body.appendChild(pop);
    place();
    show('book');
  }
  /* keep the button's label in step when the page changes the select itself */
  function watch(sel, paint) {
    var proto = HTMLSelectElement.prototype;
    ['value', 'selectedIndex'].forEach(function (k) {
      var d = Object.getOwnPropertyDescriptor(proto, k);
      Object.defineProperty(sel, k, { configurable: true, get: function () { return d.get.call(this); }, set: function (v) { d.set.call(this, v); paint(); } });
    });
    sel.addEventListener('change', paint);
    new MutationObserver(paint).observe(sel, { childList: true });
  }
  function build(bar, book, chapter, box) {
    if (!book || !chapter || bar.querySelector('.bp')) return;
    var wrap = el('div', 'bp'), ref = el('button', 'bp-ref');
    var steps = bar.querySelectorAll('[data-step]');
    var home = book.closest('label') || book;
    home.parentNode.insertBefore(wrap, home);
    ref.setAttribute('aria-haspopup', 'dialog'); ref.setAttribute('aria-expanded', 'false');
    if (steps[0]) wrap.appendChild(steps[0]);
    wrap.appendChild(ref);
    if (steps[1]) wrap.appendChild(steps[1]);
    [book, chapter].forEach(function (s) { var label = s.closest('label'); s.classList.add('bp-native'); s.tabIndex = -1; wrap.appendChild(s); if (label) label.remove(); });
    var paint = function () {
      var o = book.options[book.selectedIndex];
      ref.textContent = (o ? o.text : 'Bible') + ' ' + (chapter.value || 1);
    };
    watch(book, paint); watch(chapter, paint); paint();
    ref.addEventListener('click', function (e) { e.stopPropagation(); open(ref, book, chapter, box()); });
  }
  document.querySelectorAll('.tools.bible, .read-bar .picker').forEach(function (bar) { build(bar, bar.querySelector('[data-bk]'), bar.querySelector('[data-ch]'), function () { return document.querySelector('[data-verses]'); }); });
  document.querySelectorAll('.bible-bar').forEach(function (bar) { build(bar, bar.querySelector('.bible-book'), bar.querySelector('.bible-chapter'), function () { return document.querySelector('#panel-bible .bible-text'); }); });
  document.addEventListener('click', function (e) { if (pop && !pop.contains(e.target)) close(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(true); });
  window.addEventListener('resize', place);
  window.addEventListener('scroll', function (e) { if (pop && !pop.contains(e.target)) place(); }, true);
})();
