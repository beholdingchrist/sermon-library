/* Sign-in for the classes (Firebase). Progress is kept in the browser and, when signed in, in the person's own account. */
const CDN = 'https://www.gstatic.com/firebasejs/13.5.1/';
const config = JSON.parse(document.getElementById('fb-config').textContent);
const root = document.documentElement.getAttribute('data-root') || './';
const PREFIX = 'tcgf-class-', OWNER = 'tcgf-owner';
const slot = document.querySelector('[data-account]');

const classKeys = () => Object.keys(localStorage).filter(k => k.startsWith(PREFIX) && k !== PREFIX + 'tab');
function readLocal() {
  const out = {};
  classKeys().forEach(k => { try { out[k.slice(PREFIX.length)] = JSON.parse(localStorage.getItem(k)) || {}; } catch (e) {} });
  return out;
}
const count = p => Object.values(p).reduce((n, c) => n + Object.keys(c).length, 0);

async function start() {
  const [app, auth, store] = await Promise.all(['app', 'auth', 'firestore-lite'].map(n => import(CDN + 'firebase-' + n + '.js')));
  const fb = app.initializeApp(config), who = auth.getAuth(fb), db = store.getFirestore(fb);
  let user = null;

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
      ? `${head}<h2>Your account</h2><p data-who></p><p>Your lesson progress is saved to this account.</p>
         <button type="button" class="btn dark" data-out>Sign out</button> <button type="button" class="btn" data-del>Delete account</button>${foot}`
      : `${head}<h2>Sign in</h2><p>Save your progress and pick up on any device.</p>
         <button type="button" class="btn dark wide" data-google>Continue with Google</button><p class="or">or</p>
         <form><input type="email" name="email" placeholder="Email" autocomplete="email" required>
         <input type="password" name="password" placeholder="Password" autocomplete="current-password" required>
         <button type="submit" class="btn dark">Sign in</button> <button type="button" class="btn" data-new>Create account</button>
         <button type="button" class="link" data-reset>Forgot password?</button></form>${foot}`;
    box.querySelector('.x').onclick = () => box.close();
    if (user) {
      box.querySelector('[data-who]').textContent = user.email || user.displayName || '';
      box.querySelector('[data-out]').onclick = () => run(async () => { await push(); await auth.signOut(who); box.close(); });
      box.querySelector('[data-del]').onclick = e => {
        if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'Click again to delete'; return; }
        run(async () => { await store.deleteDoc(store.doc(db, 'users', user.uid)); await auth.deleteUser(user); box.close(); });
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
  }
  async function sync() {
    const snap = await store.getDoc(store.doc(db, 'users', user.uid));
    const remote = (snap.exists() && snap.data().progress) || {};
    // progress left in this browser by somebody else is not handed to this account
    const owner = localStorage.getItem(OWNER), local = owner && owner !== user.uid ? {} : readLocal();
    const all = {};
    [remote, local].forEach(p => Object.keys(p).forEach(c => { all[c] = Object.assign(all[c] || {}, p[c]); }));
    classKeys().forEach(k => localStorage.removeItem(k));
    Object.keys(all).forEach(c => localStorage.setItem(PREFIX + c, JSON.stringify(all[c])));
    localStorage.setItem(OWNER, user.uid);
    document.dispatchEvent(new Event('tcgf-progress'));
    if (count(all) > count(remote)) await push();
  }

  let was = false;
  auth.onAuthStateChanged(who, u => {
    user = u;
    button.textContent = u ? (u.displayName || u.email || 'Account').split(/[ @]/)[0] : 'Sign in';
    button.classList.toggle('in', !!u);
    if (u) { was = true; sync().catch(e => console.warn('Progress not synced', e)); }
    else if (was || localStorage.getItem(OWNER)) {
      // signed out: clear this browser, the progress is safe in the account
      was = false;
      classKeys().forEach(k => localStorage.removeItem(k)); localStorage.removeItem(OWNER);
      document.dispatchEvent(new Event('tcgf-progress'));
    }
  });
}
if (slot) start().catch(e => console.warn('Sign-in could not load', e));
