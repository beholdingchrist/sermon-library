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
  paint();
  doc.addEventListener('tcgf-progress', function () { if (key) { done = get(key, {}); paint(); } });
  if (!doc.body.classList.contains('lesson')) return;

  var lesson = main.getAttribute('data-lesson');
  $$('[data-done]').forEach(function (a) { a.addEventListener('click', function () { done[lesson] = 1; put(key, done); }); });

  /* tabs beside the video */
  var tabs = $$('.tabs button'), shown = '';
  function show(name) {
    if (!$('[data-pane="' + name + '"]')) name = tabs[0].getAttribute('data-tab');
    shown = name;
    tabs.forEach(function (t) { t.classList.toggle('on', t.getAttribute('data-tab') === name); });
    $$('[data-pane]').forEach(function (p) { p.hidden = p.getAttribute('data-pane') !== name; });
    var pane = $('[data-pane="' + name + '"]');
    var d = $('[data-deck]', pane); if (d) deck(d);
    var f = $('[data-pdf]', pane); if (f) pages(f);
    if (name === 'bible') verses();
    put('tcgf-class-tab', name);
  }
  tabs.forEach(function (t) { t.addEventListener('click', function () { setLayout('split'); show(t.getAttribute('data-tab')); }); });

  function setLayout(l) {
    doc.body.classList.toggle('video-only', l === 'video');
    $$('[data-layout]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-layout') === l); });
    if (l === 'split') redraw();
  }
  $$('[data-layout]').forEach(function (b) { b.addEventListener('click', function () { setLayout(b.getAttribute('data-layout')); }); });

  /* drag the divider */
  var grip = $('.grip'), dragging = false;
  grip.addEventListener('pointerdown', function (e) { dragging = true; grip.setPointerCapture(e.pointerId); });
  grip.addEventListener('pointermove', function (e) { if (dragging) main.style.setProperty('--split', Math.max(30, Math.min(72, 100 * e.clientX / innerWidth)) + '%'); });
  grip.addEventListener('pointerup', function () { dragging = false; redraw(); });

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
        w = Math.min(w, Math.max(240, innerHeight - 250) * v.width / v.height);
        var holder = $('.sheet', el) || (function () { var h = doc.createElement('div'); h.className = 'sheet'; var c = $('canvas', el); c.parentNode.insertBefore(h, c); h.appendChild(c); return h; })();
        $$('.mark', holder).forEach(function (x) { x.remove(); });
        return draw(p, $('canvas', el), w).then(function () { if (st.q) return mark(p, holder, $('canvas', el), w, st.q); });
      });
    }).catch(function () { $('[data-count]', el).textContent = 'The slides could not be shown. Use Open.'; });
  }
  function turn(el, step) {
    var st = decks.get(el); if (!st || !st.total) return;
    st.n = Math.max(1, Math.min(st.total, st.n + step)); deck(el);
  }
  doc.addEventListener('keydown', function (e) {
    var el = $('[data-pane="' + shown + '"] [data-deck]');
    if (el && !/SELECT|INPUT|TEXTAREA/.test(e.target.tagName) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) turn(el, e.key === 'ArrowLeft' ? -1 : 1);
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
    }).catch(function () { el.textContent = 'This document could not be shown. Use Open or Download.'; el.removeAttribute('data-drawn'); });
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
    }).catch(function () { $('[data-hl-status]', pane).textContent = 'This page could not be drawn. Use Open.'; });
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
  function redraw() { clearTimeout(timer); timer = setTimeout(function () { var el = $('[data-pane="' + shown + '"] [data-deck]'); if (el) deck(el); }, 150); }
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
  $$('[data-step]', bar).forEach(function (b) { b.addEventListener('click', function () { now[1] += +b.getAttribute('data-step'); hit = [0, 0]; verses(); }); });
  doc.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a.ref[data-b]');
    if (!a) return;
    e.preventDefault();
    now = [a.getAttribute('data-b'), +a.getAttribute('data-c')];
    var v = +a.getAttribute('data-v') || 0; hit = [v, +a.getAttribute('data-e') || v];
    show('bible');
  });

  setLayout('split');
  show(get('tcgf-class-tab', ''));
})();

/* height for the church website's frame */
(function () {
  if (window.parent === window) return;
  var b = document.body, full = /(^| )(lesson|reader-page)( |$)/.test(b.className);
  function send() {
    var h = full ? 900 : Math.ceil(b.getBoundingClientRect().height + 40);
    window.parent.postMessage({ type: 'tcgf-library-height', height: h }, '*');
  }
  if (!full && 'ResizeObserver' in window) new ResizeObserver(send).observe(b);
  window.addEventListener('load', send);
  send();
})();

/* class lessons inside the church website: offer the whole screen in a new tab */
(function () {
  if (window.parent === window || !/(^| )lesson( |$)/.test(document.body.className)) return;
  var a = document.createElement('a');
  a.href = location.href; a.target = '_blank'; a.rel = 'noopener';
  a.textContent = 'Full screen \u2197';
  a.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:50;background:#002e53;color:#fff;font:700 .85rem Lato,sans-serif;padding:10px 16px;border-radius:999px;text-decoration:none;box-shadow:0 4px 14px rgba(0,0,0,.3)';
  document.body.appendChild(a);
})();
