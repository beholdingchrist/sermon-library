/* Personal notes on a lesson. Kept in this browser; login.js also saves them to the account when signed in. */
(function () {
  var box = document.querySelector('[data-notes]');
  if (!box) return;
  var area = box.querySelector('textarea'), status = box.querySelector('[data-note-status]'), hint = box.querySelector('[data-note-signin]');
  var key = box.getAttribute('data-notes'), title = box.getAttribute('data-title'), store = 'tcgf-note-' + key;
  var signedIn = function () { return document.documentElement.hasAttribute('data-signed-in'); };
  function read() { try { return JSON.parse(localStorage.getItem(store)) || {}; } catch (e) { return {}; } }
  function where() {
    status.textContent = !area.value ? '' : signedIn() ? 'Saved' : 'Saved in this browser';
    hint.hidden = signedIn() || !document.querySelector('.account');
  }
  function fill() { var t = read().t || ''; if (t !== area.value) area.value = t; where(); }
  area.addEventListener('input', function () {
    try { localStorage.setItem(store, JSON.stringify({ t: area.value, u: Date.now(), n: title })); }
    catch (e) { status.textContent = 'This browser is not saving. Download your notes to keep them.'; return; }
    status.textContent = signedIn() ? 'Saving\u2026' : 'Saved in this browser';
    document.dispatchEvent(new CustomEvent('tcgf-notes-edit', { detail: key }));
  });
  document.addEventListener('tcgf-notes', fill);
  document.addEventListener('tcgf-notes-saved', where);
  window.addEventListener('storage', function (e) { if (e.key === store || e.key === null) fill(); });
  box.querySelector('[data-note-login]').addEventListener('click', function () { var b = document.querySelector('.account'); if (b) b.click(); });

  var esc = function (s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  function sheet() {
    return '<h1>' + esc(title) + '</h1><p>My notes</p>' + area.value.split('\n').map(function (l) { return '<p>' + (esc(l) || '&nbsp;') + '</p>'; }).join('');
  }
  function empty() { if (area.value.trim()) return false; status.textContent = 'Type a note first.'; area.focus(); return true; }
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
  fill();
  // the sign-in button is added a moment after the page loads
  setTimeout(where, 2500);
})();
