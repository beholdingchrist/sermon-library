(function () {
  var doc = document, html = doc.documentElement, root = html.getAttribute('data-root') || './';
  var $ = function (s) { return doc.querySelector(s); };
  var bk = $('[data-bk]'), chs = $('[data-ch]'), box = $('[data-verses]'), cache = {}, now = ['john', 1];
  function json(url) { return cache[url] || (cache[url] = fetch(root + url).then(function (r) { if (!r.ok) throw r.status; return r.json(); }).catch(function (e) { delete cache[url]; throw e; })); }
  function chapters(i) { return +bk.options[i].getAttribute('data-chapters'); }
  function go(book, c) { location.hash = book + '.' + c; }
  function step(n) {
    var i = bk.selectedIndex, c = now[1] + n;
    if (c < 1) { if (!i) return; i--; c = chapters(i); }
    if (c > chapters(i)) { if (i === bk.options.length - 1) return; i++; c = 1; }
    go(bk.options[i].value, c);
  }
  function show() {
    var part = location.hash.slice(1).split('.');
    if (!part[0]) { try { part = (localStorage.getItem('tcgf-bible') || 'john.1').split('.'); } catch (e) { part = ['john', '1']; } }
    bk.value = part[0];
    if (!bk.value) bk.value = 'john';
    var total = chapters(bk.selectedIndex), c = Math.max(1, Math.min(total, +part[1] || 1)), book = bk.value, name = bk.options[bk.selectedIndex].text;
    now = [book, c];
    try { localStorage.setItem('tcgf-bible', book + '.' + c); } catch (e) {}
    chs.innerHTML = '';
    var grid = $('[data-grid]'); grid.innerHTML = '';
    for (var i = 1; i <= total; i++) {
      chs.add(new Option(i, i));
      var a = doc.createElement('a'); a.href = '#' + book + '.' + i; a.textContent = i; if (i === c) a.className = 'on'; grid.appendChild(a);
    }
    chs.value = c;
    $('[data-title]').textContent = name + ' ' + c;
    $('[data-explore]').textContent = 'Explore the Book of ' + name;
    doc.title = name + ' ' + c + ' (KJV) | Bible Reader';
    function current() { return now[0] === book && now[1] === c; }
    json('assets/kjv/' + book + '.json').then(function (all) {
      if (!current()) return;
      box.innerHTML = '';
      all[c - 1].forEach(function (text, i) {
        var p = doc.createElement('p'), n = doc.createElement('sup');
        n.textContent = i + 1; p.appendChild(n); p.appendChild(doc.createTextNode(' ' + text)); box.appendChild(p);
      });
    }).catch(function () { if (current()) box.textContent = 'The Bible text could not be loaded.'; });
    var list = $('[data-lessons]'), head = $('[data-lessons-title]');
    function lessons(found) {
      if (!current()) return;
      list.innerHTML = '';
      head.textContent = found.length ? 'Lessons on ' + name + ' ' + c : 'No lessons on this chapter yet';
      found.forEach(function (x) {
        var li = doc.createElement('li'), a = doc.createElement('a'), t = doc.createElement('strong'), s = doc.createElement('span');
        a.href = root + x[2]; t.textContent = x[0]; s.textContent = x[1]; a.appendChild(t); a.appendChild(s); li.appendChild(a); list.appendChild(li);
      });
    }
    json('bible/lessons/' + book + '.json').then(function (d) { lessons(d[c] || []); }).catch(function () { lessons([]); });
  }
  bk.addEventListener('change', function () { go(bk.value, 1); });
  chs.addEventListener('change', function () { go(bk.value, chs.value); });
  doc.querySelectorAll('[data-step]').forEach(function (b) { b.addEventListener('click', function () { step(+b.getAttribute('data-step')); }); });
  addEventListener('keydown', function (e) { if (!/SELECT|INPUT/.test(e.target.tagName) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) step(e.key === 'ArrowLeft' ? -1 : 1); });
  var size = 1.12;
  try { size = +localStorage.getItem('tcgf-bible-size') || size; } catch (e) {}
  function sized() { box.style.fontSize = size + 'rem'; }
  doc.querySelectorAll('[data-size]').forEach(function (b) {
    b.addEventListener('click', function () {
      size = Math.max(0.9, Math.min(1.7, size + 0.1 * +b.getAttribute('data-size'))); sized();
      try { localStorage.setItem('tcgf-bible-size', size); } catch (e) {}
    });
  });
  sized();
  addEventListener('hashchange', function () { show(); scrollTo(0, 0); });
  show();
})();
