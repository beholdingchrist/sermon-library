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
      var slug = parts[0], page = parts[1];
      if (!slug || !document.getElementById('panel-' + slug)) slug = tabs[0].getAttribute('data-tab');
      tabs.forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-tab') === slug); });
      panels.forEach(function (p) {
        var on = p.getAttribute('data-panel') === slug;
        p.hidden = !on;
        if (!on) return;
        var v = p.querySelector('.viewer[data-src]');
        if (!v) return;
        if (!canInline) {
          v.hidden = true;
          p.querySelector('.nopdf').hidden = false;
          return;
        }
        var want = v.getAttribute('data-src') + (page ? '#page=' + encodeURIComponent(page) : '');
        var f = v.querySelector('iframe');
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
    show();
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
        var html = '<h2>' + final.length + (final.length === 60 ? '+' : '') + ' sermon' + (final.length === 1 ? '' : 's') + ' found</h2>';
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
