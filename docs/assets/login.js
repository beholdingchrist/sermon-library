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
  box.setAttribute('aria-label', 'Your account');
  document.body.appendChild(box);
  button.addEventListener('click', () => { creating = false; draw(); box.showModal(); });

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

  let creating = false;   // the box shows either "Sign in" or "Create your account"
  const MARK = '<svg class="si-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6C10 4.5 7 4 3 4.5v14c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5v-14c-4-.5-7 0-9 1.5zM12 6v14"/></svg>';
  const G = '<svg class="g" viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285f4" d="M17.6 9.2c0-.6-.05-1.18-.15-1.74H9v3.3h4.84a4.14 4.14 0 0 1-1.8 2.71v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.53z"/><path fill="#34a853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#fbbc05" d="M3.96 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08z"/><path fill="#ea4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58z"/></svg>';

  function draw() {
    const head = `<button type="button" class="x" aria-label="Close">&times;</button>${MARK}`;
    const foot = `<p class="fine"><a href="${root}privacy/">Privacy</a></p>`;
    const msg = `<p class="msg" aria-live="polite"></p>`;
    box.innerHTML = user
      ? `${head}<h2>Your account</h2><div class="card"><p data-who></p><p>Your lesson progress and notes are saved to this account.</p>${msg}
         <button type="button" class="go" data-out>Sign out</button><button type="button" class="plain danger" data-del>Delete account</button></div>${foot}`
      : `${head}<h2>${creating ? 'Create your account' : 'Sign in to the Study Center'}</h2>
         <form class="card">${msg}<label for="si-email">Email address</label><input id="si-email" type="email" name="email" autocomplete="email" required autofocus>
         <div class="row"><label for="si-pass">Password</label>${creating ? '' : '<button type="button" class="link" data-reset>Forgot password?</button>'}</div>
         <input id="si-pass" type="password" name="password" autocomplete="${creating ? 'new-password' : 'current-password'}" required>
         <button type="submit" class="go">${creating ? 'Create account' : 'Sign in'}</button></form>
         <p class="or"><span>or</span></p><button type="button" class="plain" data-google>${G}Continue with Google</button>
         <p class="switch">${creating ? 'Already have an account?' : 'New here?'} <button type="button" class="link" data-new>${creating ? 'Sign in' : 'Create an account'}</button></p>${foot}`;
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
    form.onsubmit = e => { e.preventDefault(); run(async () => { await (creating ? auth.createUserWithEmailAndPassword : auth.signInWithEmailAndPassword)(who, mail(), form.password.value); box.close(); }); };
    box.querySelector('[data-new]').onclick = () => { const typed = form.email.value; creating = !creating; draw(); box.querySelector('form').email.value = typed; };
    const reset = box.querySelector('[data-reset]');
    if (reset) reset.onclick = () => { if (form.email.reportValidity()) run(() => auth.sendPasswordResetEmail(who, mail()), 'If that email has an account, a reset link is on its way.'); };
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
