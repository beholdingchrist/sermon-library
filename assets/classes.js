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
    var v = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: width / v.width * (window.devicePixelRatio || 1) });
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
        return draw(p, $('canvas', el), w);
      });
    }).catch(function () { $('[data-count]', el).textContent = 'The slides could not be shown. Use Open.'; });
  }
  function turn(el, step) {
    var st = decks.get(el); if (!st || !st.total) return;
    st.n = Math.max(1, Math.min(st.total, st.n + step)); deck(el);
  }
  doc.addEventListener('keydown', function (e) {
    var el = $('[data-pane="' + shown + '"] [data-deck]');
    if (el && !/SELECT|INPUT/.test(e.target.tagName) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) turn(el, e.key === 'ArrowLeft' ? -1 : 1);
  });
  function pages(el) {
    if (el.getAttribute('data-drawn')) return;
    el.setAttribute('data-drawn', '1');
    pdf(el.getAttribute('data-pdf')).then(function (d) {
      el.textContent = '';
      var width = el.clientWidth || 600, chain = Promise.resolve();
      for (var i = 1; i <= d.numPages; i++) (function (i) {
        var c = doc.createElement('canvas'); el.appendChild(c);
        chain = chain.then(function () { return d.getPage(i); }).then(function (p) { return draw(p, c, width).then(function () { c.style.width = '100%'; }); });
      })(i);
    }).catch(function () { el.textContent = 'This document could not be shown. Use Open or Download.'; el.removeAttribute('data-drawn'); });
  }
  var timer = null;
  function redraw() { clearTimeout(timer); timer = setTimeout(function () { var el = $('[data-pane="' + shown + '"] [data-deck]'); if (el) deck(el); }, 150); }
  addEventListener('resize', redraw);

  /* play from a time in the transcript */
  var frame = $('.screen iframe');
  $$('.at').forEach(function (b) {
    b.addEventListener('click', function () { if (frame) frame.src = frame.getAttribute('data-src') + '?t=' + b.getAttribute('data-t') + '&autoplay=1'; });
  });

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
