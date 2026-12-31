/* Personal notes on a lesson. Kept in this browser; login.js also saves them to the account when signed in. */
(function () {
  var box = document.querySelector('[data-notes]');
  if (!box) return;
  var area = box.querySelector('[data-note-text]'), status = box.querySelector('[data-note-status]'), hint = box.querySelector('[data-note-signin]');
  var key = box.getAttribute('data-notes'), title = box.getAttribute('data-title'), store = 'tcgf-note-' + key, LOOK = 'tcgf-notes-look';
  var signedIn = function () { return document.documentElement.hasAttribute('data-signed-in'); };
  var esc = function (s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  function read() { try { return JSON.parse(localStorage.getItem(store)) || {}; } catch (e) { return {}; } }

  /* only the formatting the toolbar makes is ever put on the page */
  var KEEP = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', H1: 'h3', H2: 'h3', H3: 'h3', UL: 'ul', OL: 'ol', LI: 'li', BLOCKQUOTE: 'blockquote', DIV: 'div', P: 'div', BR: 'br', SPAN: 'span', FONT: 'span' };
  function clean(html) {
    var src = new DOMParser().parseFromString(html, 'text/html').body, out = document.createElement('div');
    (function copy(from, to) {
      Array.from(from.childNodes).forEach(function (n) {
        if (n.nodeType === 3) { to.appendChild(document.createTextNode(n.nodeValue)); return; }
        if (n.nodeType !== 1 || /^(SCRIPT|STYLE|IFRAME|OBJECT|TEMPLATE|SVG|MATH)$/i.test(n.nodeName)) return;
        var tag = KEEP[n.nodeName], el = to;
        if (tag === 'span') {
          var bg = n.style.backgroundColor;
          if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') { el = document.createElement('span'); el.style.backgroundColor = '#ffe58a'; el.style.color = '#1b1b1b'; to.appendChild(el); }
        } else if (tag) { el = document.createElement(tag); to.appendChild(el); }
        copy(n, el);
      });
    })(src, out);
    return out.innerHTML;
  }
  function saved() { var v = read(); return !v.t ? '' : v.h ? clean(v.t) : esc(v.t).replace(/\n/g, '<br>'); }
  function blank() { return !area.textContent.trim() && !area.querySelector('li'); }
  function where() {
    status.textContent = blank() ? '' : signedIn() ? 'Saved' : 'Saved in this browser';
    hint.hidden = signedIn() || !document.querySelector('.account');
  }
  var shownValue = null;
  function fill() {
    var v = read().t || '';
    if (v !== shownValue) { shownValue = v; area.innerHTML = saved(); }
    area.classList.toggle('empty', blank()); where();
  }
  function save() {
    var t = blank() ? '' : clean(area.innerHTML);
    area.classList.toggle('empty', blank());
    try { localStorage.setItem(store, JSON.stringify({ t: t, h: 1, u: Date.now(), n: title })); shownValue = t; }
    catch (e) { status.textContent = 'This browser is not saving. Download your notes to keep them.'; return; }
    status.textContent = signedIn() ? 'Saving\u2026' : 'Saved in this browser';
    document.dispatchEvent(new CustomEvent('tcgf-notes-edit', { detail: key }));
  }
  area.addEventListener('input', save);
  area.addEventListener('paste', function (e) {   // pasted text comes in plain
    e.preventDefault();
    document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain'));
  });
  area.addEventListener('drop', function (e) { e.preventDefault(); });

  /* formatting */
  function highlighted() {
    var n = window.getSelection().anchorNode;
    for (; n && n !== area; n = n.parentNode) if (n.nodeType === 1 && n.style.backgroundColor && n.style.backgroundColor !== 'transparent') return true;
    return false;
  }
  function inside(tag) { for (var n = window.getSelection().anchorNode; n && n !== area; n = n.parentNode) if (n.nodeName === tag) return true; return false; }
  Array.from(box.querySelectorAll('[data-cmd]')).forEach(function (b) {
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });   // keep the selection
    b.addEventListener('click', function () {
      var cmd = b.getAttribute('data-cmd');
      if (document.activeElement !== area) area.focus();
      if (cmd === 'mark') {
        var on = highlighted();
        document.execCommand('styleWithCSS', false, true);
        document.execCommand('hiliteColor', false, on ? 'transparent' : '#ffe58a');
        document.execCommand('styleWithCSS', false, false);
      } else if (cmd === 'h3' || cmd === 'blockquote') document.execCommand('formatBlock', false, inside(cmd.toUpperCase()) ? '<div>' : '<' + cmd + '>');
      else { document.execCommand('styleWithCSS', false, false); document.execCommand(cmd); }
      save();
    });
  });

  /* how the pad looks: text size and typeface, remembered in this browser */
  var look; try { look = JSON.parse(localStorage.getItem(LOOK)) || {}; } catch (e) { look = {}; }
  var font = box.querySelector('[data-note-font]');
  function dress() {
    area.style.fontSize = (1 + (look.s || 0) * 0.12) + 'rem';
    area.classList.toggle('sans', look.f === 'sans'); font.value = look.f || 'serif';
  }
  function keepLook() { try { localStorage.setItem(LOOK, JSON.stringify(look)); } catch (e) {} dress(); }
  Array.from(box.querySelectorAll('[data-note-size]')).forEach(function (b) {
    b.addEventListener('click', function () { look.s = Math.max(-1, Math.min(5, (look.s || 0) + +b.getAttribute('data-note-size'))); keepLook(); });
  });
  font.addEventListener('change', function () { look.f = font.value; keepLook(); });

  document.addEventListener('tcgf-notes', fill);
  document.addEventListener('tcgf-notes-saved', where);
  window.addEventListener('storage', function (e) { if (e.key === store || e.key === null) fill(); });
  box.querySelector('[data-note-login]').addEventListener('click', function () { var b = document.querySelector('.account'); if (b) b.click(); });

  function sheet() { return '<h1>' + esc(title) + '</h1><p>My notes</p>' + clean(area.innerHTML); }
  function empty() { if (!blank()) return false; status.textContent = 'Type a note first.'; area.focus(); return true; }
  var framed = window.parent !== window;
  box.querySelector('[data-note-export]').addEventListener('click', function () {
    if (empty()) return;
    var html = '\ufeff<html><head><meta charset="utf-8"><title>' + esc(title) + '</title></head><body style="font-family:Georgia,serif">' + sheet() + '</body></html>';
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'application/msword' }));
    a.download = 'Notes - ' + title.replace(/[\\\/:*?"<>|]+/g, ' ') + '.doc';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
  });
  function tidy() { var p = document.getElementById('note-print'); if (p) p.remove(); document.documentElement.classList.remove('print-note'); }
  box.querySelector('[data-note-print]').addEventListener('click', function () {
    if (empty()) return;
    tidy();
    var p = document.createElement('div'); p.id = 'note-print'; p.innerHTML = sheet();
    document.body.appendChild(p); document.documentElement.classList.add('print-note');
    if (framed) status.textContent = 'Nothing happened? Open this lesson in full screen and print from there.';
    window.print();
  });
  window.addEventListener('afterprint', tidy);
  dress(); fill();
  // the sign-in button is added a moment after the page loads
  setTimeout(where, 2500);
})();

/* "About this lesson" pop-up: a click elsewhere or Escape closes it */
(function () {
  var pop = document.querySelector('.about-pop');
  if (!pop) return;
  document.addEventListener('click', function (e) { if (pop.open && !pop.contains(e.target)) pop.open = false; });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') pop.open = false; });
})();
