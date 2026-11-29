/* BookLoop frontend - plain JS single page app (hash routing) */
const $app = document.getElementById('app');
const state = { token: localStorage.getItem('bl_token'), user: null, meta: null, institutions: [] };
const CLASSES = [
  ...Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`),
  'ITI', 'Diploma', 'B.A.', 'B.Sc.', 'B.Com.', 'B.Tech', 'BCA', 'M.A.', 'M.Sc.', 'M.Com.', 'M.Tech', 'MBA', 'Other',
];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2800);
}

async function api(url, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (state.token) headers.Authorization = 'Bearer ' + state.token;
  if (opts.json) { headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(opts.json); }
  const res = await fetch(url, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && state.token) { logout(true); throw new Error(data.error || 'Please log in'); }
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

function setSession(token, user) {
  state.token = token; state.user = user;
  localStorage.setItem('bl_token', token);
}
function logout(silent) {
  state.token = null; state.user = null; localStorage.removeItem('bl_token');
  if (!silent) toast('Logged out');
  go('welcome');
}
const go = (p) => { location.hash = '#/' + p; };

/* ---------- Top bar ---------- */
function shell(active, inner) {
  return `
  <div class="topbar"><div class="in">
    <b onclick="go('home')">📚 BookLoop</b>
    <nav>
      <button class="${active === 'home' ? 'on' : ''}" onclick="go('home')">Buy</button>
      <button class="${active === 'sell' ? 'on' : ''}" onclick="go('sell')">Sell</button>
      <button class="${active === 'my' ? 'on' : ''}" onclick="go('my')">My items</button>
      <button onclick="logout()">Logout</button>
    </nav>
  </div></div>
  <div class="wrap">${inner}</div>`;
}

/* ---------- Page 1: Welcome ---------- */
function viewWelcome() {
  $app.innerHTML = `
  <div class="welcome">
    <div class="logo">📚</div>
    <h1>BookLoop</h1>
    <p>Apne school / college ke seniors se kam daam mein books aur study material kharido, ya purana saaman becho.</p>
    <div class="chips"><span>📖 Books</span><span>🎒 Bag</span><span>👕 Clothes</span><span>🥼 Lab dress</span><span>🔬 Instruments</span><span>🍼 Bottle</span></div>
    <button class="btn white" onclick="go('auth')">Log in / Registration</button>
  </div>`;
}

/* ---------- Page 2: Login / Registration ---------- */
function viewAuth(mode = 'login') {
  const reg = mode === 'register';
  $app.innerHTML = `
  <div class="narrow"><div class="card">
    <h2 class="center">${reg ? 'Registration' : 'Log in'}</h2>
    <p class="center mut" style="margin-bottom:12px">${reg ? 'New user? Create your account' : 'Already have an account'}</p>
    <div class="tabs">
      <button class="${reg ? '' : 'on'}" onclick="viewAuth('login')">Log in</button>
      <button class="${reg ? 'on' : ''}" onclick="viewAuth('register')">Registration</button>
    </div>
    <form id="f" novalidate>
      ${reg ? `
        <label>Name *</label><input name="name" placeholder="Your full name" required />
        <label>Mobile No. *</label><input name="mobile" inputmode="numeric" maxlength="10" placeholder="10 digit mobile number" required />
        <label>Email id *</label><input name="email" type="email" placeholder="you@example.com" required />
        <label>Password *</label><input name="password" type="password" placeholder="Min 6 characters" required />
        <small>OTP verify required nahi hai.</small>
      ` : `
        <label>Mobile No. / Email id *</label><input name="identifier" placeholder="Mobile number ya email" required />
        <label>Password *</label><input name="password" type="password" required />
      `}
      <div id="err"></div>
      <button class="btn block" style="margin-top:18px">${reg ? 'Continue' : 'Log in'}</button>
    </form>
  </div></div>`;
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const err = (m) => (document.getElementById('err').innerHTML = `<div class="err">${esc(m)}</div>`);
    try {
      if (reg) {
        // Page 3 (school/college + class) comes next; the account is created there.
        if (!d.name?.trim()) return err('Name is required');
        if (!/^[6-9]\d{9}$/.test(d.mobile || '')) return err('Enter a valid 10 digit mobile number');
        if (!/^\S+@\S+\.\S+$/.test(d.email || '')) return err('Enter a valid email id');
        if (!d.password || d.password.length < 6) return err('Password must be at least 6 characters');
        state.draft = d;
        return go('setup');
      }
      const r = await api('/api/login', { method: 'POST', json: d });
      setSession(r.token, r.user);
      go(r.user.class_name ? 'home' : 'class');
    } catch (ex) { err(ex.message); }
  };
}

/* ---------- Page 3: School / College + Class (new registration) ---------- */
async function viewSetup() {
  if (!state.draft) return go('auth');
  state.institutions = await api('/api/institutions');
  $app.innerHTML = `
  <div class="narrow"><div class="card">
    <h2>Select your school / college</h2>
    <p class="mut">Sirf wahi students aapka saaman dekhenge jo aapke school/college se hain.</p>
    <form id="f">
      <label>School / College name *</label>
      <select name="institution_id" required>
        <option value="">-- Select --</option>
        ${state.institutions.map((i) => `<option value="${i.id}">${esc(i.name)}${i.city ? ' - ' + esc(i.city) : ''}</option>`).join('')}
        <option value="other">➕ Mera school/college list mein nahi hai</option>
      </select>
      <div id="other" style="display:none">
        <label>School / College name</label><input name="new_name" />
        <label>Type</label>
        <select name="new_type"><option value="school">School</option><option value="college">College</option><option value="university">University</option><option value="iti">ITI</option></select>
        <label>Village</label><input name="new_village" />
        <label>City</label><input name="new_city" />
      </div>
      <div id="err"></div>
      <button class="btn block" style="margin-top:18px">Continue</button>
    </form>
  </div></div>`;
  const sel = document.querySelector('[name=institution_id]');
  sel.onchange = () => (document.getElementById('other').style.display = sel.value === 'other' ? 'block' : 'none');
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const err = (m) => (document.getElementById('err').innerHTML = `<div class="err">${esc(m)}</div>`);
    try {
      let instId = d.institution_id;
      if (!instId) return err('Please select your school / college');
      if (instId === 'other') {
        const n = await api('/api/institutions', { method: 'POST', json: { name: d.new_name, type: d.new_type, village: d.new_village, city: d.new_city } });
        instId = n.id;
      }
      const r = await api('/api/register', { method: 'POST', json: { ...state.draft, institution_id: Number(instId) } });
      state.draft = null;
      setSession(r.token, r.user);
      go('class');
    } catch (ex) { err(ex.message); }
  };
}

/* ---------- Class selection ---------- */
function viewClass() {
  if (!state.user) return go('auth');
  let chosen = state.user.class_name;
  $app.innerHTML = `
  <div class="narrow"><div class="card">
    <h2>Aap kaunsi class mein ho?</h2>
    <p class="mut">Class select karke Continue dabayein.</p>
    <div class="classes">${CLASSES.map((c) => `<button type="button" class="${c === chosen ? 'on' : ''}">${c}</button>`).join('')}</div>
    <button class="btn block" id="go">Continue</button>
  </div></div>`;
  document.querySelectorAll('.classes button').forEach((b) => (b.onclick = () => {
    chosen = b.textContent;
    document.querySelectorAll('.classes button').forEach((x) => x.classList.toggle('on', x === b));
  }));
  document.getElementById('go').onclick = async () => {
    if (!chosen) return toast('Please select your class');
    state.user = await api('/api/me', { method: 'PUT', json: { class_name: chosen } });
    go('home');
  };
}

/* ---------- Page 4: Buy (home) ---------- */
const filters = { q: '', category: 'all', class: 'all', scope: 'institution' };

function itemCard(it) {
  return `<div class="item" onclick="go('item/${it.id}')">
    <img src="${esc(it.photo)}" alt="${esc(it.title)}" loading="lazy" />
    <div class="b"><h4>${esc(it.title)}</h4>
      <div class="price">₹${it.price}</div>
      <span class="tag">${esc(it.class_name)}</span><span class="tag g">${esc(it.condition)}</span>
      <div><small>${esc(it.institution_name)}</small></div>
    </div></div>`;
}

async function viewHome() {
  const u = state.user;
  $app.innerHTML = shell('home', `
    <h2>Namaste, ${esc(u.name.split(' ')[0])} 👋</h2>
    <p class="mut">${esc(u.institution_name || '')} • ${esc(u.class_name || '')}</p>
    <div class="toolbar">
      <input id="q" placeholder="🔍 Search book, bag, dress, instrument..." value="${esc(filters.q)}" />
      <select id="cat"><option value="all">All items</option>${state.meta.categories.map((c) => `<option value="${c}" ${filters.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <select id="cls"><option value="all">All classes</option>${CLASSES.map((c) => `<option ${filters.class === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
    </div>
    <div class="scope">
      ${[['institution', '🏫 Same school/college'], ['village', '🏡 Same village'], ['city', '🏙️ Same city'], ['all', '🌍 Everywhere']]
        .map(([k, l]) => `<button data-s="${k}" class="${filters.scope === k ? 'on' : ''}">${l}</button>`).join('')}
    </div>
    <div id="list" class="grid"></div>`);

  const load = async () => {
    const qs = new URLSearchParams({ q: filters.q, category: filters.category, class: filters.class, scope: filters.scope });
    const items = await api('/api/items?' + qs);
    document.getElementById('list').innerHTML = items.length
      ? items.map(itemCard).join('')
      : `<div class="empty" style="grid-column:1/-1">Koi item nahi mila.<br>Dusra filter try karein ya khud <a href="#/sell">sell</a> karein.</div>`;
  };
  let t;
  document.getElementById('q').oninput = (e) => { filters.q = e.target.value; clearTimeout(t); t = setTimeout(load, 300); };
  document.getElementById('cat').onchange = (e) => { filters.category = e.target.value; load(); };
  document.getElementById('cls').onchange = (e) => { filters.class = e.target.value; load(); };
  document.querySelectorAll('.scope button').forEach((b) => (b.onclick = () => {
    filters.scope = b.dataset.s;
    document.querySelectorAll('.scope button').forEach((x) => x.classList.toggle('on', x === b));
    load();
  }));
  load();
}

/* ---------- Item detail + buy steps ---------- */
async function viewItem(id) {
  const it = await api('/api/items/' + id);
  const step = it.paid || it.is_mine ? 3 : 1;
  const fee = state.meta.platformFee;
  let contact = null;
  if (it.paid || it.is_mine) contact = await api(`/api/items/${id}/contact`).catch(() => null);

  const buyBox = it.is_mine
    ? `<p class="mut">Ye aapka apna item hai.</p>`
    : it.status === 'sold'
    ? `<div class="err">Ye item sold ho chuka hai.</div>`
    : contact
    ? `<div class="card" style="background:#e9fbf5"><b>✅ Seller details</b>
        <div class="row"><span>Seller</span><b>${esc(contact.seller_name)}</b></div>
        <div class="row"><span>WhatsApp</span><b>${esc(contact.whatsapp)}</b></div>
        <a class="btn green block" style="display:block;text-align:center;text-decoration:none;margin-top:12px" target="_blank" rel="noopener" href="${esc(contact.whatsapp_link)}">💬 WhatsApp par baat karein</a></div>`
    : `<button class="btn block" id="buy">Buy</button>`;

  $app.innerHTML = shell('home', `
    <button class="btn ghost" onclick="history.back()">← Back</button>
    <div class="detail" style="margin-top:14px">
      <div>
        <img src="${esc(it.photo)}" alt="" />
        ${it.video ? `<video src="${esc(it.video)}" controls></video>` : ''}
      </div>
      <div class="card">
        <h2>${esc(it.title)}</h2>
        <div class="price" style="font-size:28px">₹${it.price}</div>
        <div style="margin:8px 0"><span class="tag">${esc(it.class_name)}</span><span class="tag g">${esc(it.condition)}</span><span class="tag o">${esc(it.category)}</span></div>
        ${it.description ? `<p style="margin:10px 0">${esc(it.description)}</p>` : ''}
        <div class="row"><span>School / College</span><b>${esc(it.institution_name)}</b></div>
        <div class="row"><span>Village / City</span><b>${esc(it.village || '-')} / ${esc(it.city || '-')}</b></div>
        <div class="row"><span>Seller</span><b>${esc(it.seller_name)}</b></div>
        <div class="steps"><div class="${step >= 1 ? 'on' : ''}">1. Buy</div><div class="${step >= 2 ? 'on' : ''}">2. Pay ₹${fee} fee</div><div class="${step >= 3 ? 'on' : ''}">3. Seller WhatsApp</div></div>
        <div id="pay"></div>
        ${buyBox}
      </div>
    </div>`);

  const buy = document.getElementById('buy');
  if (buy) buy.onclick = () => {
    document.querySelectorAll('.steps div').forEach((d, i) => d.classList.toggle('on', i < 2));
    buy.outerHTML = `<div class="card" style="background:#f4f2ff">
        <b>Platform fee: ₹${fee}</b>
        <p class="mut" style="margin:6px 0 12px">Ye fee dene ke baad seller ka WhatsApp number dikhega. Item ka paisa aap seller ko seedha denge.</p>
        <button class="btn green block" id="payBtn">Pay ₹${fee} (UPI)</button>
        <small>Demo mode: abhi payment gateway connected nahi hai, README dekhein.</small></div>`;
    document.getElementById('payBtn').onclick = async (e) => {
      e.target.disabled = true;
      try { await api(`/api/items/${id}/pay`, { method: 'POST' }); toast('Payment successful ✅'); viewItem(id); }
      catch (ex) { toast(ex.message); e.target.disabled = false; }
    };
  };
}

/* ---------- Sell ---------- */
function viewSell() {
  const m = state.meta;
  $app.innerHTML = shell('sell', `
    <div class="narrow" style="max-width:560px"><div class="card">
      <h2>Sell your item</h2>
      <p class="mut">Upload ke baad item sabhi ko main page par dikhega.</p>
      <form id="f">
        <label>Item photo *</label><input type="file" name="photo" accept="image/*" required />
        <img id="pv" class="preview" style="display:none" />
        <label>Video (optional)</label><input type="file" name="video" accept="video/*" />
        <label>Item name *</label><input name="title" placeholder="e.g. Maths NCERT Class 10" required />
        <label>Category *</label><select name="category">${m.categories.map((c) => `<option>${c}</option>`).join('')}</select>
        <label>Class (kis class ke liye) *</label><select name="class_name">${CLASSES.map((c) => `<option ${c === state.user.class_name ? 'selected' : ''}>${c}</option>`).join('')}</select>
        <label>Price (₹) *</label><input name="price" type="number" min="0" required />
        <label>Condition *</label><select name="condition">${m.conditions.map((c) => `<option>${c}</option>`).join('')}</select>
        <label>Description</label><textarea name="description" rows="3" placeholder="Edition, year, kuch likha hua ya nahi..."></textarea>
        <div id="err"></div>
        <button class="btn block" style="margin-top:18px">Upload item</button>
      </form>
    </div></div>`);
  document.querySelector('[name=photo]').onchange = (e) => {
    const f = e.target.files[0]; const pv = document.getElementById('pv');
    if (f) { pv.src = URL.createObjectURL(f); pv.style.display = 'block'; }
  };
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button.btn'); btn.disabled = true; btn.textContent = 'Uploading...';
    try {
      const fd = new FormData(e.target);
      if (!fd.get('video')?.size) fd.delete('video');
      await api('/api/items', { method: 'POST', body: fd });
      toast('Item upload ho gaya ✅'); go('home');
    } catch (ex) {
      document.getElementById('err').innerHTML = `<div class="err">${esc(ex.message)}</div>`;
      btn.disabled = false; btn.textContent = 'Upload item';
    }
  };
}

/* ---------- My items + my purchases ---------- */
async function viewMy() {
  const [mine, bought] = await Promise.all([api('/api/my/items'), api('/api/my/orders')]);
  $app.innerHTML = shell('my', `
    <h2>Meri listings</h2>
    <div class="grid" style="margin:12px 0 26px">
      ${mine.length ? mine.map((it) => `<div class="item"><img src="${esc(it.photo)}" onclick="go('item/${it.id}')" />
        <div class="b"><h4>${esc(it.title)}</h4><div class="price">₹${it.price}</div>
        <span class="tag ${it.status === 'sold' ? 'o' : 'g'}">${it.status}</span>
        <div style="display:flex;gap:6px;margin-top:8px">
          ${it.status === 'available' ? `<button class="btn green" style="padding:6px 10px;font-size:13px" onclick="markSold(${it.id})">Sold</button>` : ''}
          <button class="btn red" style="padding:6px 10px;font-size:13px" onclick="delItem(${it.id})">Delete</button></div></div></div>`).join('')
        : '<div class="empty" style="grid-column:1/-1">Aapne abhi kuch sell nahi kiya.</div>'}
    </div>
    <h2>Meri purchases</h2>
    <div class="grid" style="margin-top:12px">${bought.length ? bought.map(itemCard).join('') : '<div class="empty" style="grid-column:1/-1">Abhi koi purchase nahi.</div>'}</div>`);
}
window.markSold = async (id) => { await api(`/api/items/${id}/sold`, { method: 'PATCH' }); toast('Marked as sold'); viewMy(); };
window.delItem = async (id) => { if (confirm('Delete this item?')) { await api('/api/items/' + id, { method: 'DELETE' }); viewMy(); } };

/* ---------- Router ---------- */
async function route() {
  try {
    if (!state.meta) state.meta = await api('/api/meta');
    const [page, arg] = (location.hash.replace('#/', '') || 'welcome').split('/');
    const open = ['welcome', 'auth', 'setup'];
    if (state.token && !state.user) {
      try { state.user = await api('/api/me'); } catch { return; }
    }
    if (!open.includes(page) && !state.user) return go('welcome');
    if (state.user && (page === 'welcome' || page === 'auth')) return go(state.user.class_name ? 'home' : 'class');
    window.scrollTo(0, 0);
    ({ welcome: viewWelcome, auth: () => viewAuth('login'), setup: viewSetup, class: viewClass,
       home: viewHome, sell: viewSell, my: viewMy, item: () => viewItem(arg) }[page] || viewWelcome)();
  } catch (ex) { toast(ex.message); }
}
window.addEventListener('hashchange', route);
Object.assign(window, { go, logout, viewAuth });
route();
