/* Sign-in for the classes (Firebase). Progress is kept in the browser and, when signed in, in the person's own account. */
const CDN = 'https://www.gstatic.com/firebasejs/13.5.1/';
const config = JSON.parse(document.getElementById('fb-config').textContent);
const root = document.documentElement.getAttribute('data-root') || './';
const PREFIX = 'tcgf-class-', OWNER = 'tcgf-owner', NOTE = 'tcgf-note-';
const slot = document.querySelector('[data-account]');

const classKeys = () => Object.keys(localStorage).filter(k => k.startsWith(PREFIX) && k !== PREFIX + 'tab');
function readLocal() {
  const out = {};
  classKeys().forEach(k => { try { out[k.slice(PREFIX.length)] = JSON.parse(localStorage.getItem(k)) || {}; } catch (e) {} });
  return out;
}
const noteKeys = () => Object.keys(localStorage).filter(k => k.startsWith(NOTE));
function readNotes() {
  const out = {};
  noteKeys().forEach(k => { try { const v = JSON.parse(localStorage.getItem(k)); if (v && typeof v.t === 'string') out[k.slice(NOTE.length)] = v; } catch (e) {} });
  return out;
}
// older notes were plain text; formatted ones are marked h
const asHtml = v => v.h ? v.t : v.t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
const count = p => Object.values(p).reduce((n, c) => n + Object.keys(c).length, 0);

async function start() {
  const [app, auth, store] = await Promise.all(['app', 'auth', 'firestore-lite'].map(n => import(CDN + 'firebase-' + n + '.js')));
  const fb = app.initializeApp(config), who = auth.getAuth(fb), db = store.getFirestore(fb);
  let user = null, ready = false, timer, chain = Promise.resolve();
  const dirty = new Set();   // notes changed here and not yet saved to the account

  const button = document.createElement('button');
  button.type = 'button'; button.className = 'account'; button.textContent = 'Sign in';
  slot.appendChild(button);
  const box = document.createElement('dialog');
  box.className = 'signin';
  document.body.appendChild(box);
  button.addEventListener('click', () => { draw(); box.showModal(); });

  const WORDS = {
    'auth/invalid-credential': 'That email and password do not match an account.',
    'auth/email-already-in-use': 'There is already an account for that email. Sign in instead.',
    'auth/weak-password': 'Use a password of at least 6 characters.',
    'auth/invalid-email': 'That does not look like an email address.',
    'auth/popup-closed-by-user': '', 'auth/cancelled-popup-request': '',
    'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups and try again.',
    'auth/unauthorized-domain': 'Sign-in is not switched on for this web address yet.',
    'auth/operation-not-allowed': 'This way of signing in is not switched on yet.',
    'auth/too-many-requests': 'Too many tries. Wait a little and try again.',
    'auth/requires-recent-login': 'Please sign out, sign in again, then delete the account.'
  };
  const say = t => { const el = box.querySelector('.msg'); if (el) el.textContent = t; };
  const run = async (job, ok) => {
    say('');
    try { await job(); if (ok) say(ok); }
    catch (e) { say(e.code in WORDS ? WORDS[e.code] : 'That did not work. Please try again.'); console.warn(e.code || e); }
  };

  function draw() {
    const head = `<button type="button" class="x" aria-label="Close">&times;</button>`;
    const foot = `<p class="msg" aria-live="polite"></p><p class="fine"><a href="${root}privacy/">Privacy</a></p>`;
    box.innerHTML = user
      ? `${head}<h2>Your account</h2><p data-who></p><p>Your lesson progress and notes are saved to this account.</p>
         <button type="button" class="btn dark" data-out>Sign out</button> <button type="button" class="btn" data-del>Delete account</button>${foot}`
      : `${head}<h2>Sign in</h2><p>Save your progress and notes, and pick up on any device.</p>
         <button type="button" class="btn dark wide" data-google>Continue with Google</button><p class="or">or</p>
         <form><input type="email" name="email" placeholder="Email" autocomplete="email" required>
         <input type="password" name="password" placeholder="Password" autocomplete="current-password" required>
         <button type="submit" class="btn dark">Sign in</button> <button type="button" class="btn" data-new>Create account</button>
         <button type="button" class="link" data-reset>Forgot password?</button></form>${foot}`;
    box.querySelector('.x').onclick = () => box.close();
    if (user) {
      box.querySelector('[data-who]').textContent = user.email || user.displayName || '';
      box.querySelector('[data-out]').onclick = () => run(async () => { if (!ready) await sync(); await push(); await auth.signOut(who); box.close(); });
      box.querySelector('[data-del]').onclick = e => {
        if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'Click again to delete'; return; }
        run(async () => { ready = false; clearTimeout(timer); await chain.catch(() => {}); await store.deleteDoc(store.doc(db, 'users', user.uid)); await auth.deleteUser(user); box.close(); });
      };
      return;
    }
    const form = box.querySelector('form'), mail = () => form.email.value.trim();
    box.querySelector('[data-google]').onclick = () => run(async () => { await auth.signInWithPopup(who, new auth.GoogleAuthProvider()); box.close(); });
    form.onsubmit = e => { e.preventDefault(); run(async () => { await auth.signInWithEmailAndPassword(who, mail(), form.password.value); box.close(); }); };
    box.querySelector('[data-new]').onclick = () => { if (form.reportValidity()) run(async () => { await auth.createUserWithEmailAndPassword(who, mail(), form.password.value); box.close(); }); };
    box.querySelector('[data-reset]').onclick = () => { if (form.email.reportValidity()) run(() => auth.sendPasswordResetEmail(who, mail()), 'If that email has an account, a reset link is on its way.'); };
  }

  async function push() {
    if (!user) return;
    await store.setDoc(store.doc(db, 'users', user.uid), { progress: readLocal(), updated: Date.now() }, { merge: true });
    await pushNotes();
  }
  function pushNotes() {
    chain = chain.catch(() => {}).then(async () => {
      if (!user || !ready || !dirty.size) return;
      const keys = [...dirty], here = readNotes(), notes = {};
      dirty.clear();
      keys.forEach(k => { if (here[k]) notes[k] = here[k]; });
      try { await store.setDoc(store.doc(db, 'users', user.uid), { notes, updated: Date.now() }, { merge: true }); }
      catch (e) { keys.forEach(k => dirty.add(k)); throw e; }
      if (!dirty.size) document.dispatchEvent(new Event('tcgf-notes-saved'));
    });
    return chain;
  }
  const later = () => pushNotes().catch(e => console.warn('Notes not saved yet', e));
  document.addEventListener('tcgf-notes-edit', e => { dirty.add(e.detail); clearTimeout(timer); timer = setTimeout(later, 1500); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') later(); });
  // newest wins; notes typed before signing in are added under the account's notes, never over them
  function mergeNotes(remote, owner) {
    const local = owner && owner !== user.uid ? {} : readNotes(), all = Object.assign({}, remote);
    Object.keys(local).forEach(k => {
      const l = local[k], r = remote[k];
      if (r && r.t === l.t) return;
      if (!r) all[k] = l;
      else if (owner) { if (!(l.u > r.u)) return; all[k] = l; }
      else if (!l.t || r.t.includes(l.t)) return;
      else all[k] = !r.t || l.t.includes(r.t) ? l : { t: asHtml(r) + '<br><br>' + asHtml(l), h: 1, u: Date.now(), n: l.n };
      dirty.add(k);
    });
    noteKeys().forEach(k => localStorage.removeItem(k));
    Object.keys(all).forEach(k => localStorage.setItem(NOTE + k, JSON.stringify(all[k])));
  }
  async function sync() {
    const snap = await store.getDoc(store.doc(db, 'users', user.uid));
    const remote = (snap.exists() && snap.data().progress) || {};
    // progress left in this browser by somebody else is not handed to this account
    const owner = localStorage.getItem(OWNER), local = owner && owner !== user.uid ? {} : readLocal();
    const all = {};
    [remote, local].forEach(p => Object.keys(p).forEach(c => { all[c] = Object.assign(all[c] || {}, p[c]); }));
    mergeNotes((snap.exists() && snap.data().notes) || {}, owner);
    classKeys().forEach(k => localStorage.removeItem(k));
    Object.keys(all).forEach(c => localStorage.setItem(PREFIX + c, JSON.stringify(all[c])));
    localStorage.setItem(OWNER, user.uid);
    ready = true;
    document.dispatchEvent(new Event('tcgf-progress'));
    document.dispatchEvent(new Event('tcgf-notes'));
    if (count(all) > count(remote)) await push(); else await pushNotes();
  }

  let was = false;
  auth.onAuthStateChanged(who, u => {
    user = u;
    button.textContent = u ? (u.displayName || u.email || 'Account').split(/[ @]/)[0] : 'Sign in';
    button.classList.toggle('in', !!u);
    document.documentElement.toggleAttribute('data-signed-in', !!u);
    document.dispatchEvent(new Event('tcgf-notes-saved'));
    if (u) { was = true; sync().catch(e => console.warn('Progress not synced', e)); }
    else if (was || localStorage.getItem(OWNER)) {
      // signed out: clear this browser, the progress is safe in the account
      was = false; ready = false; dirty.clear(); clearTimeout(timer);
      classKeys().concat(noteKeys()).forEach(k => localStorage.removeItem(k)); localStorage.removeItem(OWNER);
      document.dispatchEvent(new Event('tcgf-progress'));
      document.dispatchEvent(new Event('tcgf-notes'));
    }
  });
}
if (slot) start().catch(e => console.warn('Sign-in could not load', e));
