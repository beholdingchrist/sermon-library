(function () {
  var doc = document, html = doc.documentElement, root = html.getAttribute('data-root') || './';
  var $ = function (s, el) { return (el || doc).querySelector(s); }, $$ = function (s, el) { return Array.from((el || doc).querySelectorAll(s)); };
  function get(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  /* light and dark, shared with the rest of the site */
  var themeBtn = $('[data-theme-btn]');
  function themeLabel() { if (themeBtn) themeBtn.textContent = html.getAttribute('data-theme') === 'dark' ? '\u2600 Light' : '\u263e Dark'; }
  if (themeBtn) themeBtn.addEventListener('click', function () {
    var on = html.getAttribute('data-theme') !== 'dark';
    if (on) html.setAttribute('data-theme', 'dark'); else html.removeAttribute('data-theme');
    try { localStorage.setItem('tcgf-dark', on ? '1' : '0'); } catch (e) {}
    themeLabel();
  });
  themeLabel();

  /* progress, remembered in this browser */
  var main = $('[data-class]'), key = main && 'tcgf-class-' + main.getAttribute('data-class'), done = key ? get(key, {}) : {};
  function paint() {
    $$('li[data-lesson]').forEach(function (li) { li.classList.toggle('done', !!done[li.getAttribute('data-lesson')]); });
    $$('.module').forEach(function (mod) {
      var all = $$('li', mod), n = all.filter(function (li) { return li.classList.contains('done'); }).length, ring = $('[data-ring]', mod);
      ring.textContent = n + '/' + all.length; ring.classList.toggle('full', n === all.length);
    });
    var label = $('[data-progress]');
    if (label) {
      var rows = $$('.module li'), n = rows.filter(function (li) { return li.classList.contains('done'); }).length;
      label.textContent = !n ? 'Not started' : n === rows.length ? 'Class complete' : n + ' of ' + rows.length + ' lessons done';
      $('[data-bar]').style.width = 100 * n / rows.length + '%';
      var next = rows.find(function (li) { return !li.classList.contains('done'); });
      if (n && next) { var b = $('[data-begin]'); b.href = $('a', next).getAttribute('href'); b.textContent = '\u25b6 Continue class'; }
    }
  }
  var finder = $('[data-find-class]');
  if (finder) finder.addEventListener('input', function () {
    var words = finder.value.toLowerCase().split(/\s+/).filter(Boolean), found = 0;
    $$('.card').forEach(function (c) {
      var hay = c.getAttribute('data-words'), ok = words.every(function (w) { return hay.indexOf(w) >= 0; });
      c.hidden = !ok; if (ok) found++;
    });
    $('[data-none]').hidden = found > 0;
  });

  paint();
  doc.addEventListener('tcgf-progress', function () { if (key) { done = get(key, {}); paint(); } });
  if (!doc.body.classList.contains('lesson')) return;

  var lesson = main.getAttribute('data-lesson');
  $$('[data-done]').forEach(function (a) { a.addEventListener('click', function () { done[lesson] = 1; put(key, done); }); });

  /* tabs beside the video, and the ways to lay out the page */
  var tabs = $$('.tabs button[data-tab]'), shown = '', layout = 'split';
  var screenBox = $('.screen'), mid = $('.mid'), side = $('.side'), wide = window.matchMedia('(min-width: 861px)');
  var slidePane = $('[data-deck]') && $('[data-deck]').closest('[data-pane]');
  // the panel that gets its own place in the column layouts: the slides, or else the first document
  var anchor = slidePane || $('.side > [data-pane]'), anchorName = anchor.getAttribute('data-pane');
  var isColumns = function () { return layout === 'three' || layout === 'right'; };
  function show(name) {
    if (!$('[data-pane="' + name + '"]')) name = tabs[0].getAttribute('data-tab');
    // in the column layouts the first panel has its own place, so the other starts on something else
    if (isColumns() && name === anchorName) {
      var other = tabs.find(function (t) { return t.getAttribute('data-tab') !== name; });
      name = other.getAttribute('data-tab');
    }
    shown = name;
    tabs.forEach(function (t) { t.classList.toggle('on', t.getAttribute('data-tab') === name); });
    $$('.side > [data-pane]').forEach(function (p) { p.hidden = p.getAttribute('data-pane') !== name; });
    var pane = $('[data-pane="' + name + '"]');
    var d = $('[data-deck]', pane); if (d) deck(d);
    var f = $('[data-pdf]', pane); if (f) pages(f);
    if (name === 'bible') verses();
    put('tcgf-class-tab', name);
    setTimeout(align, 0);
  }
  tabs.forEach(function (t) {
    t.addEventListener('click', function () {
      if (layout === 'video') setLayout('split');
      show(t.getAttribute('data-tab'));
    });
  });

  function setLayout(l, keep) {
    if (l !== 'video' && !wide.matches) l = 'split';
    layout = l;
    ['split', 'stack', 'three', 'right'].forEach(function (k) { doc.body.classList.toggle('lay-' + k, l === k); });
    doc.body.classList.toggle('video-only', l === 'video');
    $$('[data-layout]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-layout') === l); b.setAttribute('aria-pressed', b.getAttribute('data-layout') === l); });
    var two = isColumns();
    mid.hidden = !two;
    $('.tabs button[data-tab="' + anchorName + '"]').hidden = two;
    // the video never moves in the page, so it keeps playing
    if (two) {
      if (anchor.parentNode !== mid) mid.appendChild(anchor);
      anchor.hidden = false;
      var d = $('[data-deck]', anchor); if (d) deck(d);
      var f = $('[data-pdf]', anchor); if (f) pages(f);
      if (anchorName === 'bible') verses();
    } else if (anchor.parentNode === mid) { side.insertBefore(anchor, side.firstChild); anchor.hidden = true; }
    if (keep !== false) put('tcgf-layout', l);
    if (shown) show(shown);
  }
  $$('[data-layout]').forEach(function (b) { b.addEventListener('click', function () { setLayout(b.getAttribute('data-layout')); }); });
  wide.addEventListener('change', function () { setLayout(wide.matches ? get('tcgf-layout', 'split') : 'split', false); });

  /* bring the top of the slide level with the top of the video */
  function align() {
    var el = slidePane && !slidePane.hidden && $('[data-deck]', slidePane), video = $('.screen iframe, .screen .novideo');
    if (!el) return;
    el.style.marginTop = '';
    if (!wide.matches || (layout !== 'split' && layout !== 'three')) return;
    var box = slidePane.parentNode;
    var gap = (video.getBoundingClientRect().top + screenBox.scrollTop) - (el.getBoundingClientRect().top + box.scrollTop);
    el.style.marginTop = Math.max(0, Math.min(gap, box.clientHeight / 2)) + 'px';
  }
  if ('ResizeObserver' in window) { var watch = new ResizeObserver(function () { align(); }); watch.observe($('.under')); watch.observe(screenBox); }

  /* the Downloads panel */
  var opener = $('[data-downloads]'), drawer = $('.drawer');
  if (opener) {
    var openDrawer = function (on) {
      drawer.hidden = !on;
      opener.classList.toggle('open', on); opener.setAttribute('aria-expanded', on);
      place();
    };
    // lay the panel over the study column(s) of the current layout; phones use the bottom sheet
    var place = function () {
      var st = drawer.style;
      st.top = st.left = st.width = '';
      if (drawer.hidden || !wide.matches) return;
      var bar = Math.max(0, $('.bar-top').getBoundingClientRect().bottom);
      st.top = bar + 'px';
      if (layout === 'video') return;
      var boxes = (layout === 'right' ? [mid, side] : [side]).map(function (e) { return e.getBoundingClientRect(); });
      var left = Math.min.apply(null, boxes.map(function (r) { return r.left; }));
      var right = Math.max.apply(null, boxes.map(function (r) { return r.right; }));
      st.top = Math.max(bar, boxes[0].top) + 'px';
      st.left = left + 'px';
      st.width = (right - left) + 'px';
    };
    window.addEventListener('resize', place);
    if ('ResizeObserver' in window) { var follow = new ResizeObserver(place); follow.observe(side); follow.observe(mid); }
    opener.addEventListener('click', function () { openDrawer(drawer.hidden); });
    $('[data-close]', drawer).addEventListener('click', function () { openDrawer(false); opener.focus(); });
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') openDrawer(false); });
    doc.addEventListener('click', function (e) { if (!drawer.hidden && !drawer.contains(e.target) && !opener.contains(e.target)) openDrawer(false); });
  }

  /* drag a divider */
  $$('.grip').forEach(function (grip) {
    var dragging = false;
    grip.addEventListener('pointerdown', function (e) { dragging = true; grip.setPointerCapture(e.pointerId); e.preventDefault(); });
    grip.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var r = main.getBoundingClientRect(), x = 100 * (e.clientX - r.left) / r.width, y = 100 * (e.clientY - r.top) / r.height;
      var set = function (k, v, lo, hi) { main.style.setProperty(k, Math.max(lo, Math.min(hi, v)) + '%'); };
      if (layout === 'stack') set('--stack', y, 25, 80);
      else if (layout === 'right') { if (grip.classList.contains('grip2')) set('--row', y, 20, 80); else set('--col1', x, 25, 70); }
      else if (layout === 'three') {
        var first = 100 * screenBox.getBoundingClientRect().width / r.width;
        if (grip.classList.contains('grip2')) set('--col2', x - first, 18, 80 - first); else set('--col1', x, 25, 55);
      } else set('--split', x, 30, 72);
    });
    var stop = function () { if (!dragging) return; dragging = false; redraw(); };
    grip.addEventListener('pointerup', stop); grip.addEventListener('pointercancel', stop);
  });
  // the video frame must not swallow the pointer while a divider is being dragged
  doc.addEventListener('pointerdown', function (e) { if (e.target.classList.contains('grip')) doc.body.classList.add('dragging'); });
  doc.addEventListener('pointerup', function () { doc.body.classList.remove('dragging'); });

  /* full screen: the whole screen on its own, or a new tab from inside the church website */
  var full = $('[data-full]');
  full.addEventListener('click', function () {
    if (window.parent !== window) { window.open(location.href, '_blank', 'noopener'); return; }
    if (doc.fullscreenElement) doc.exitFullscreen();
    else if (html.requestFullscreen) html.requestFullscreen();
  });
  if (window.parent === window && !html.requestFullscreen) full.hidden = true;
  doc.addEventListener('click', function (e) { var m = $('.more'); if (m.open && !m.contains(e.target)) m.open = false; });

  /* PDF pages */
  var lib = null;
  function pdf(url) {
    if (!lib) lib = import(new URL(root + 'assets/pdfjs/pdf.min.js', location.href).href).then(function (l) {
      l.GlobalWorkerOptions.workerSrc = new URL(root + 'assets/pdfjs/pdf.worker.min.js', location.href).href; return l;
    });
    return lib.then(function (l) { return l.getDocument({ url: url, isEvalSupported: false }).promise; });
  }
  function draw(page, canvas, width) {
    var v = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: width / v.width * Math.min(window.devicePixelRatio || 1, 3) });
    canvas.width = vp.width; canvas.height = vp.height; canvas.style.width = width + 'px';
    return page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
  }
  var decks = new Map();
  function deck(el) {
    var st = decks.get(el);
    if (!st) {
      st = { n: 1, busy: Promise.resolve() }; decks.set(el, st);
      st.doc = pdf(el.getAttribute('data-deck'));
      $$('[data-go]', el).forEach(function (b) { b.addEventListener('click', function () { turn(el, +b.getAttribute('data-go')); }); });
    }
    st.busy = st.busy.then(function () { return st.doc; }).then(function (d) {
      st.total = d.numPages;
      $('[data-count]', el).textContent = 'Slide ' + st.n + ' of ' + d.numPages;
      return d.getPage(st.n).then(function (p) {
        var v = p.getViewport({ scale: 1 }), w = $('.stage', el).clientWidth || el.clientWidth || 600;
        var tall = el.closest('.mid, .side').clientHeight - 100;
        w = Math.min(w, Math.max(240, wide.matches ? tall : innerHeight - 250) * v.width / v.height);
        var holder = $('.sheet', el) || (function () { var h = doc.createElement('div'); h.className = 'sheet'; var c = $('canvas', el); c.parentNode.insertBefore(h, c); h.appendChild(c); return h; })();
        $$('.mark', holder).forEach(function (x) { x.remove(); });
        return draw(p, $('canvas', el), w).then(function () { align(); if (st.q) return mark(p, holder, $('canvas', el), w, st.q); });
      });
    }).catch(function () { $('[data-count]', el).textContent = 'The slides could not be shown. Get it from Downloads.'; });
  }
  function turn(el, step) {
    var st = decks.get(el); if (!st || !st.total) return;
    st.n = Math.max(1, Math.min(st.total, st.n + step)); deck(el);
  }
  doc.addEventListener('keydown', function (e) {
    var el = $(isColumns() ? '.mid [data-deck]' : '[data-pane="' + shown + '"] [data-deck]');
    if (el && !/SELECT|INPUT|TEXTAREA/.test(e.target.tagName) && !e.target.isContentEditable && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) turn(el, e.key === 'ArrowLeft' ? -1 : 1);
  });
  /* study guide, notes and the like: the browser's own PDF viewer, as in the rest of the library */
  var canInline = !!navigator.pdfViewerEnabled && !window.matchMedia('(pointer: coarse)').matches;
  var sharp = Math.min(window.devicePixelRatio || 1, 3);
  function pages(el) {
    if (el.getAttribute('data-drawn')) return;
    el.setAttribute('data-drawn', '1');
    var url = el.getAttribute('data-pdf');
    if (canInline) {
      var f = doc.createElement('iframe'); f.title = 'Document viewer'; f.src = url + '#view=FitH&navpanes=0'; el.appendChild(f);
      return;
    }
    pdf(url).then(function (d) {
      var width = el.clientWidth || 600, chain = Promise.resolve();
      for (var i = 1; i <= d.numPages; i++) (function (i) {
        var c = doc.createElement('canvas'); el.appendChild(c);
        chain = chain.then(function () { return d.getPage(i); }).then(function (p) { return draw(p, c, width).then(function () { c.style.width = '100%'; }); });
      })(i);
    }).catch(function () { el.textContent = 'This document could not be shown. Get it from Downloads.'; el.removeAttribute('data-drawn'); });
  }

  /* find in a document */
  function findRegex(q) {
    var words = q.replace(/^"|"$/g, '').split(/\s+/).filter(Boolean).map(function (w) {
      return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['\u2019]/g, "['\u2019]?");
    });
    return words.length ? new RegExp(words.join('[^A-Za-z0-9]+'), 'ig') : null;
  }
  // boxes (in canvas pixels) around every match on the page
  function boxes(l, content, vp, q, ctx) {
    var text = '', runs = [], prev = null, out = [], m, re = findRegex(q);
    content.items.forEach(function (it) {
      if (typeof it.str !== 'string') return;
      if (prev && it.str && !/\s$/.test(text)) {
        if (Math.abs(it.transform[5] - prev.transform[5]) >= 2 || it.transform[4] - (prev.transform[4] + prev.width) > (it.height || 10) * 0.15) text += ' ';
      }
      runs.push({ it: it, at: text.length }); text += it.str;
      if (it.hasEOL) text += ' ';
      if (it.str) prev = it;
    });
    while (re && (m = re.exec(text))) {
      var from = m.index, to = from + m[0].length;
      runs.forEach(function (r) {
        var s = r.it.str, a = Math.max(from - r.at, 0), b = Math.min(to - r.at, s.length);
        if (b <= a) return;
        var t = l.Util.transform(vp.transform, r.it.transform), h = Math.hypot(t[2], t[3]);
        ctx.font = h + 'px serif';
        var unit = r.it.width * vp.scale / (ctx.measureText(s).width || 1);
        out.push({ x: t[4] + ctx.measureText(s.slice(0, a)).width * unit, y: t[5] - h * 0.86, w: ctx.measureText(s.slice(a, b)).width * unit, h: h * 1.12 });
      });
    }
    return out;
  }
  function mark(page, holder, canvas, width, q) {
    $$('.mark', holder).forEach(function (x) { x.remove(); });
    var vp = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width * sharp });
    return Promise.all([lib, page.getTextContent()]).then(function (r) {
      boxes(r[0], r[1], vp, q, canvas.getContext('2d')).forEach(function (b) {
        var s = doc.createElement('span'); s.className = 'mark';
        s.style.cssText = 'left:' + 100 * b.x / vp.width + '%;top:' + 100 * b.y / vp.height + '%;width:' + 100 * b.w / vp.width + '%;height:' + 100 * b.h / vp.height + '%';
        holder.appendChild(s);
      });
    });
  }
  function showPage(pane, n, q) {
    var hl = $('.hl', pane), view = $('.pdf', pane), holder = $('.hl-page', pane);
    hl.hidden = false; view.hidden = true;
    var turn = hl._turn = (hl._turn || 0) + 1;
    hl._n = n; hl._q = q;
    pdf(view.getAttribute('data-pdf')).then(function (d) {
      hl._total = d.numPages; n = hl._n = Math.max(1, Math.min(d.numPages, n));
      $('[data-hl-status]', pane).textContent = 'Page ' + n + ' of ' + d.numPages;
      return d.getPage(n).then(function (page) {
        var c = doc.createElement('canvas'), width = Math.min(holder.clientWidth || 700, 900);
        return draw(page, c, width).then(function () {
          if (hl._turn !== turn) return;
          c.style.width = '100%'; holder.innerHTML = ''; holder.style.maxWidth = width + 'px'; holder.appendChild(c);
          return mark(page, holder, c, width, q).then(function () { var f = $('.mark', holder); if (f) f.scrollIntoView({ block: 'center' }); });
        });
      });
    }).catch(function () { $('[data-hl-status]', pane).textContent = 'This page could not be drawn. Get it from Downloads.'; });
  }
  $$('[data-hl]').forEach(function (b) {
    b.addEventListener('click', function () {
      var pane = b.closest('[data-pane]'), hl = $('.hl', pane), v = b.getAttribute('data-hl');
      if (v === 'close') { hl.hidden = true; $('.pdf', pane).hidden = false; pages($('.pdf', pane)); return; }
      showPage(pane, Math.max(1, Math.min(hl._total || 1, hl._n + +v)), hl._q);
    });
  });
  function escHtml(s) { return s.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  $$('.find').forEach(function (box) {
    var pane = box.closest('[data-pane]'), input = $('input', box), status = $('.find-status', box), list = $('.find-list', box);
    var article = box.hasAttribute('data-article') ? $('article', pane) : null, saved = null, text = null, timer = null;
    function inPages(q) {
      var url = box.getAttribute('data-text');
      (text || (text = fetch(url).then(function (r) { if (!r.ok) throw 0; return r.text(); }).then(function (x) { return x.split('\f'); }))).then(function (pg) {
        if (input.value.trim() !== q) return;
        var re = findRegex(q), total = 0, html = '', m;
        pg.forEach(function (t, i) {
          var here = 0; re.lastIndex = 0;
          while ((m = re.exec(t))) {
            total++;
            if (here++ < 3 && total <= 60) html += '<li><button type="button" data-page="' + (i + 1) + '"><b>' + ($('[data-deck]', pane) ? 'Slide ' : 'Page ') + (i + 1) + '</b> \u2026' +
              escHtml(t.slice(Math.max(0, m.index - 50), m.index)) + '<mark>' + escHtml(m[0]) + '</mark>' + escHtml(t.slice(m.index + m[0].length, m.index + m[0].length + 70)) + '\u2026</button></li>';
          }
        });
        status.textContent = total ? total + (total === 1 ? ' match' : ' matches') : 'No matches.';
        list.innerHTML = html;
      }).catch(function () { text = null; status.textContent = 'Search is not available for this document.'; });
    }
    // the transcript is on the page itself: mark the words and jump from one to the next
    var at = -1;
    function inArticle(q) {
      var re = findRegex(q), nodes = [], w = doc.createTreeWalker(article, NodeFilter.SHOW_TEXT), n;
      while ((n = w.nextNode())) if (!n.parentNode.closest('.at')) nodes.push(n);
      nodes.forEach(function (node) {
        var t = node.nodeValue, m, last = 0, frag = doc.createDocumentFragment();
        re.lastIndex = 0;
        while ((m = re.exec(t))) {
          frag.appendChild(doc.createTextNode(t.slice(last, m.index)));
          var k = doc.createElement('mark'); k.textContent = m[0]; frag.appendChild(k); last = m.index + m[0].length;
        }
        if (!last) return;
        frag.appendChild(doc.createTextNode(t.slice(last))); node.parentNode.replaceChild(frag, node);
      });
      var count = $$('mark', article).length;
      status.textContent = count ? count + (count === 1 ? ' match' : ' matches') : 'No matches.';
      if (count) {
        list.innerHTML = '<li class="steps"><button type="button" class="btn" data-hop="-1">&lsaquo; Previous</button><button type="button" class="btn" data-hop="1">Next &rsaquo;</button></li>';
        hop(1);
      }
    }
    function hop(step) {
      var all = $$('mark', article); if (!all.length) return;
      at = (at + step + all.length) % all.length;
      all.forEach(function (k, i) { k.className = i === at ? 'now' : ''; });
      all[at].scrollIntoView({ block: 'center' });
      status.textContent = 'Match ' + (at + 1) + ' of ' + all.length;
    }
    function run() {
      var q = input.value.trim();
      list.innerHTML = ''; status.textContent = ''; at = -1;
      var dk = $('[data-deck]', pane); if (dk && decks.get(dk) && decks.get(dk).q) { decks.get(dk).q = ''; deck(dk); }
      if (article) { if (saved === null) saved = article.innerHTML; else { article.innerHTML = saved; wirePlay(article); } }
      if (q.length < 2) return;
      if (article) inArticle(q); else inPages(q);
    }
    input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 250); });
    input.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (article) hop(e.shiftKey ? -1 : 1); else { var b = $('button', list); if (b) b.click(); }
    });
    list.addEventListener('click', function (e) {
      var h = e.target.closest('[data-hop]'); if (h) { hop(+h.getAttribute('data-hop')); return; }
      var b = e.target.closest('[data-page]'); if (!b) return;
      var q = input.value.trim(), n = +b.getAttribute('data-page'), d = $('[data-deck]', pane);
      list.innerHTML = '';
      if (!d) { showPage(pane, n, q); return; }
      deck(d);
      var st = decks.get(d); st.n = n; st.q = q; deck(d);
    });
  });
  var timer = null;
  function redraw() { clearTimeout(timer); timer = setTimeout(function () { var el = slidePane && !slidePane.hidden && $('[data-deck]', slidePane); if (el) deck(el); }, 150); }
  addEventListener('resize', redraw);

  /* play from a time in the transcript */
  var frame = $('.screen iframe');
  function wirePlay(el) {
    $$('.at', el).forEach(function (b) {
      b.addEventListener('click', function () { if (frame) frame.src = frame.getAttribute('data-src') + '?t=' + b.getAttribute('data-t') + '&autoplay=1'; });
    });
  }
  wirePlay(doc);

  /* Bible */
  var bar = $('.tools.bible'), bk = $('[data-bk]'), chs = $('[data-ch]'), box = $('[data-verses]'), cache = {}, hit = [0, 0];
  var now = [bar.getAttribute('data-book'), +bar.getAttribute('data-chapter')];
  function verses() {
    bk.value = now[0];
    var total = +bk.options[bk.selectedIndex].getAttribute('data-chapters');
    now[1] = Math.max(1, Math.min(total, now[1] || 1));
    chs.innerHTML = '';
    for (var i = 1; i <= total; i++) chs.add(new Option(i, i));
    chs.value = now[1];
    var book = now[0], c = now[1];
    (cache[book] || (cache[book] = fetch(root + 'assets/kjv/' + book + '.json').then(function (r) { if (!r.ok) throw 0; return r.json(); }))).then(function (all) {
      if (book !== now[0] || c !== now[1]) return;
      box.innerHTML = '';
      var h = doc.createElement('h2'), first = null;
      h.textContent = bk.options[bk.selectedIndex].text + ' ' + c; box.appendChild(h);
      all[c - 1].forEach(function (text, i) {
        var p = doc.createElement('p'), n = doc.createElement('sup');
        n.textContent = i + 1; p.appendChild(n); p.appendChild(doc.createTextNode(' ' + text));
        if (hit[0] && i + 1 >= hit[0] && i + 1 <= hit[1]) { p.style.background = 'var(--mist)'; first = first || p; }
        box.appendChild(p);
      });
      if (first) first.scrollIntoView({ block: 'center' });
    }).catch(function () { delete cache[book]; box.textContent = 'The Bible text could not be loaded.'; });
  }
  bk.addEventListener('change', function () { now = [bk.value, 1]; hit = [0, 0]; verses(); });
  chs.addEventListener('change', function () { now[1] = +chs.value; hit = [0, 0]; verses(); });
  $$('[data-step]', bar).forEach(function (b) {
    b.addEventListener('click', function () {
      // the arrows carry on into the next or previous book
      var i = bk.selectedIndex, c = now[1] + +b.getAttribute('data-step'), total = +bk.options[i].getAttribute('data-chapters');
      if (c < 1) { if (!i) return; i--; c = +bk.options[i].getAttribute('data-chapters'); }
      if (c > total) { if (i === bk.options.length - 1) return; i++; c = 1; }
      now = [bk.options[i].value, c]; hit = [0, 0]; verses();
    });
  });
  doc.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a.ref[data-b]');
    if (!a) return;
    e.preventDefault();
    now = [a.getAttribute('data-b'), +a.getAttribute('data-c')];
    var v = +a.getAttribute('data-v') || 0; hit = [v, +a.getAttribute('data-e') || v];
    show('bible');
  });

  /* opened from a Study on Your Own lesson: take the layout asked for, and lead back there */
  var query = new URLSearchParams(location.search), asked = query.get('layout');
  if (query.get('from') === 'study') {
    var page = root + 's/' + main.getAttribute('data-class') + '/' + lesson + '/';
    var back = $('.bar-top > a.round'); back.href = page; back.setAttribute('aria-label', 'Back to the lesson page');
    var home = doc.createElement('a'); home.href = page; home.title = 'Page'; home.setAttribute('aria-label', 'Page');
    home.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.500 8h7M8.500 12h7M8.500 16h4.500"/></svg>';
    $('.layout').insertBefore(home, $('.layout').firstChild);
    $$('.pn a, .pick li a').forEach(function (a) { if (/\d+\/$/.test(a.getAttribute('href'))) a.href = a.getAttribute('href') + '?from=study'; });
  }
  if (asked && /^(split|stack|three|right)$/.test(asked)) { put('tcgf-layout', asked); query.delete('layout'); history.replaceState(null, '', location.pathname + (query.toString() ? '?' + query : '')); }
  setLayout(wide.matches ? get('tcgf-layout', 'split') : 'split', false);
  show('');   // every lesson opens on its first tab, the slides
})();

/* height for the church website's frame */
(function () {
  if (window.parent === window) return;
  var b = document.body, full = /(^| )(lesson|reader-page)( |$)/.test(b.className);
  // a new page inside the church website should open at its top, not where the last one was scrolled
  try { if (document.referrer && new URL(document.referrer).origin === location.origin) window.parent.postMessage({ type: 'tcgf-library-top' }, '*'); } catch (e) {}
  function send() {
    var h = full ? 900 : Math.ceil(b.getBoundingClientRect().height + 40);
    window.parent.postMessage({ type: 'tcgf-library-height', height: h }, '*');
  }
  if (!full && 'ResizeObserver' in window) new ResizeObserver(send).observe(b);
  window.addEventListener('load', send);
  send();
})();

/* Share a class or lesson: the phone's share sheet, or copy the link and show it */
(function () {
  function show(url, copied) {
    var box = document.querySelector('.share-box');
    if (!box) {
      box = document.createElement('div'); box.className = 'share-box'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Share link');
      box.innerHTML = '<p aria-live="polite"></p><input readonly aria-label="Link"><button type="button" class="btn">Close</button>';
      document.body.appendChild(box);
      box.querySelector('button').addEventListener('click', function () { box.hidden = true; });
    }
    box.hidden = false;
    box.querySelector('p').textContent = copied ? 'Link copied' : 'Copy this link';
    var input = box.querySelector('input'); input.value = url; input.focus(); input.select();
    if (!copied) try { if (document.execCommand('copy')) box.querySelector('p').textContent = 'Link copied'; } catch (e) {}
  }
  document.addEventListener('click', function (e) {
    var open = document.querySelector('.share-box');
    if (open && !open.contains(e.target)) open.hidden = true;
    var b = e.target.closest && e.target.closest('[data-share]');
    if (!b) return;
    var url = b.getAttribute('data-share'), more = b.closest('details');
    if (more) more.open = false;
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) { navigator.share({ title: b.getAttribute('data-title'), url: url }).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { show(url, true); }, function () { show(url, false); });
    else show(url, false);
  });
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
