const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const db = require('./db');

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'change-this-secret-in-production';
const PLATFORM_FEE = Number(process.env.PLATFORM_FEE || 10); // Rs. charged to buyer to unlock seller contact
const UPLOAD_DIR = path.join(__dirname, 'uploads'); // used only when Cloudinary is not configured (local development)
const USE_CLOUD = !!process.env.CLOUDINARY_URL;
const cloudinary = USE_CLOUD ? require('cloudinary').v2 : null; // reads CLOUDINARY_URL automatically
if (!USE_CLOUD) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const CATEGORIES = ['books', 'notebooks', 'bag', 'clothes', 'lab-dress', 'instruments', 'bottle', 'other'];
const CONDITIONS = ['Like new', 'Good', 'Used'];

const app = express();
app.use(express.json());
if (!USE_CLOUD) app.use('/uploads', express.static(UPLOAD_DIR));

// Sample item images: served from public/samples/, or from public/ directly
// (also works if the files were uploaded to GitHub as "name[1].svg").
// A real photo (jpg/jpeg/png/webp) with the same base name always wins over the cartoon .svg cover.
app.get('/samples/:file', (req, res, next) => {
  const m = /^([a-z0-9-]+)\.(svg|jpe?g|png|webp)$/i.exec(req.params.file);
  if (!m) return next();
  const base = m[1].toLowerCase();
  const pub = path.join(__dirname, 'public');
  const dirs = [path.join(pub, 'samples'), pub];
  const names = [];
  for (const ext of ['jpg', 'jpeg', 'png', 'webp']) names.push(`${base}.${ext}`, `${base}[1].${ext}`, `${base} (1).${ext}`);
  names.push(`${base}.svg`, `${base}[1].svg`, `${base} (1).svg`);
  for (const n of names) {
    for (const d of dirs) {
      const f = path.join(d, n);
      if (fs.existsSync(f)) return res.sendFile(f);
    }
  }
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

// ---------- helpers ----------
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const q = (sql, params) => db.query(sql, params);
const one = async (sql, params) => (await q(sql, params)).rows[0];
const toId = (v) => (/^\d+$/.test(String(v)) ? parseInt(v, 10) : null);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok =
      (file.fieldname === 'photo' && file.mimetype.startsWith('image/')) ||
      (file.fieldname === 'video' && file.mimetype.startsWith('video/'));
    cb(ok ? null : new Error('Only image (photo) and video files are allowed'), ok);
  },
});

// Saves an uploaded file to Cloudinary (production) or to ./uploads (local dev). Returns a URL.
async function saveFile(file, kind) {
  if (USE_CLOUD) {
    return new Promise((resolve, reject) => {
      const opts = { folder: 'bookloop', resource_type: kind === 'video' ? 'video' : 'image' };
      if (kind === 'photo') opts.transformation = [{ width: 1400, crop: 'limit', quality: 'auto' }];
      cloudinary.uploader.upload_stream(opts, (err, r) => (err ? reject(err) : resolve(r.secure_url))).end(file.buffer);
    });
  }
  const name = crypto.randomBytes(12).toString('hex') + path.extname(file.originalname).toLowerCase();
  await fs.promises.writeFile(path.join(UPLOAD_DIR, name), file.buffer);
  return '/uploads/' + name;
}

async function removeFile(url, kind) {
  if (!url) return;
  try {
    if (url.startsWith('/uploads/')) return await fs.promises.unlink(path.join(UPLOAD_DIR, path.basename(url)));
    if (USE_CLOUD) {
      const m = url.match(/\/upload\/(?:v\d+\/)?(.+)\.\w+$/);
      if (m) await cloudinary.uploader.destroy(m[1], { resource_type: kind === 'video' ? 'video' : 'image' });
    }
  } catch { /* best effort */ }
}

function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please log in first' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Session expired, please log in again' });
  }
}

const signToken = (u) => jwt.sign({ id: u.id }, JWT_SECRET, { expiresIn: '30d' });

const publicUser = (id) =>
  one(
    `SELECT u.id,u.name,u.mobile,u.email,u.institution_id,u.class_name,
            i.name AS institution_name,i.village,i.city
     FROM users u LEFT JOIN institutions i ON i.id=u.institution_id WHERE u.id=$1`,
    [id]
  );

const itemSelect = (extraCols = '', extraJoin = '') => `
  SELECT it.id,it.title,it.category,it.class_name,it.price,it.item_condition AS condition,it.description,
         it.photo,it.video,it.status,it.created_at,it.seller_id,
         i.name AS institution_name,i.village,i.city,u.name AS seller_name${extraCols}
  FROM items it
  JOIN institutions i ON i.id=it.institution_id
  JOIN users u ON u.id=it.seller_id${extraJoin}`;

// ---------- meta ----------
app.get('/api/meta', (req, res) =>
  res.json({ categories: CATEGORIES, conditions: CONDITIONS, platformFee: PLATFORM_FEE })
);

app.get('/api/institutions', wrap(async (req, res) =>
  res.json((await q('SELECT * FROM institutions ORDER BY name')).rows)
));

app.post('/api/institutions', wrap(async (req, res) => {
  const { name, type, village, city } = req.body || {};
  if (!name || name.trim().length < 3) return res.status(400).json({ error: 'Institution name is required' });
  if (await one('SELECT 1 FROM institutions WHERE LOWER(name)=LOWER($1)', [name.trim()]))
    return res.status(409).json({ error: 'This institution already exists' });
  const row = await one(
    'INSERT INTO institutions (name,type,village,city) VALUES ($1,$2,$3,$4) RETURNING *',
    [name.trim(), type || 'school', (village || '').trim() || null, (city || '').trim() || null]
  );
  res.json(row);
}));

// ---------- auth (no OTP, as per idea) ----------
app.post('/api/register', wrap(async (req, res) => {
  const { name, mobile, email, password, institution_id, class_name } = req.body || {};
  if (!name || name.trim().length < 2) return res.status(400).json({ error: 'Name is required' });
  if (!/^[6-9]\d{9}$/.test(mobile || '')) return res.status(400).json({ error: 'Enter a valid 10 digit mobile number' });
  if (!/^\S+@\S+\.\S+$/.test(email || '')) return res.status(400).json({ error: 'Enter a valid email id' });
  if (!password || password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  const instId = toId(institution_id);
  if (!instId || !(await one('SELECT 1 FROM institutions WHERE id=$1', [instId])))
    return res.status(400).json({ error: 'Please select your school / college' });
  if (await one('SELECT 1 FROM users WHERE mobile=$1 OR email=$2', [mobile, email.toLowerCase()]))
    return res.status(409).json({ error: 'Mobile number or email is already registered' });
  try {
    const row = await one(
      'INSERT INTO users (name,mobile,email,password_hash,institution_id,class_name) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
      [name.trim(), mobile, email.toLowerCase(), bcrypt.hashSync(password, 10), instId, class_name || null]
    );
    res.json({ token: signToken(row), user: await publicUser(row.id) });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Mobile number or email is already registered' });
    throw e;
  }
}));

app.post('/api/login', wrap(async (req, res) => {
  const { identifier, password } = req.body || {};
  if (!identifier || !password) return res.status(400).json({ error: 'Mobile no. / Email and password are required' });
  const u = await one('SELECT * FROM users WHERE mobile=$1 OR email=$2', [identifier.trim(), identifier.trim().toLowerCase()]);
  if (!u || !bcrypt.compareSync(password, u.password_hash))
    return res.status(401).json({ error: 'Wrong mobile/email or password' });
  res.json({ token: signToken(u), user: await publicUser(u.id) });
}));

app.get('/api/me', auth, wrap(async (req, res) => {
  const u = await publicUser(req.user.id);
  if (!u) return res.status(401).json({ error: 'User not found' });
  res.json(u);
}));

app.put('/api/me', auth, wrap(async (req, res) => {
  const { class_name } = req.body || {};
  const instId = req.body?.institution_id ? toId(req.body.institution_id) : null;
  if (instId && !(await one('SELECT 1 FROM institutions WHERE id=$1', [instId])))
    return res.status(400).json({ error: 'Invalid institution' });
  await q('UPDATE users SET class_name=COALESCE($1::text,class_name), institution_id=COALESCE($2::int,institution_id) WHERE id=$3', [
    class_name || null,
    instId,
    req.user.id,
  ]);
  res.json(await publicUser(req.user.id));
}));

// ---------- items: browse (Buy) ----------
// scope: institution (same school/college) | village | city | all
app.get('/api/items', auth, wrap(async (req, res) => {
  const me = await publicUser(req.user.id);
  const { q: search, category, class: cls, scope = 'institution' } = req.query;
  const p = [];
  const add = (v) => { p.push(v); return '$' + p.length; };
  let sql = itemSelect() + ` WHERE it.status='available'`;
  if (search) {
    const ph = add(`%${search}%`);
    sql += ` AND (it.title ILIKE ${ph} OR it.description ILIKE ${ph})`;
  }
  if (category && category !== 'all') sql += ` AND it.category=${add(category)}`;
  if (cls && cls !== 'all') sql += ` AND it.class_name=${add(cls)}`;
  if (scope === 'institution') sql += ` AND it.institution_id=${add(me.institution_id)}`;
  else if (scope === 'village') sql += ` AND i.village=${add(me.village)}`;
  else if (scope === 'city') sql += ` AND i.city=${add(me.city)}`;
  sql += ' ORDER BY it.id DESC LIMIT 200';
  res.json((await q(sql, p)).rows);
}));

app.get('/api/items/:id', auth, wrap(async (req, res) => {
  const id = toId(req.params.id);
  const it = id && (await one(itemSelect() + ' WHERE it.id=$1', [id]));
  if (!it) return res.status(404).json({ error: 'Item not found' });
  const paid = !!(await one('SELECT 1 FROM orders WHERE item_id=$1 AND buyer_id=$2', [id, req.user.id]));
  res.json({ ...it, paid, is_mine: it.seller_id === req.user.id });
}));

// ---------- items: sell ----------
app.post(
  '/api/items',
  auth,
  (req, res, next) =>
    upload.fields([{ name: 'photo', maxCount: 1 }, { name: 'video', maxCount: 1 }])(req, res, (err) =>
      err ? res.status(400).json({ error: err.message }) : next()
    ),
  wrap(async (req, res) => {
    const me = await publicUser(req.user.id);
    const { title, category, class_name, price, condition, description } = req.body;
    if (!title || title.trim().length < 2) return res.status(400).json({ error: 'Item name is required' });
    if (!class_name) return res.status(400).json({ error: 'Select class' });
    const pr = parseInt(price, 10);
    if (!Number.isFinite(pr) || pr < 0) return res.status(400).json({ error: 'Enter a valid price' });
    if (!req.files?.photo?.[0]) return res.status(400).json({ error: 'Item photo is required' });
    const cat = CATEGORIES.includes(category) ? category : 'other';
    const cond = CONDITIONS.includes(condition) ? condition : 'Good';
    const photo = await saveFile(req.files.photo[0], 'photo');
    const video = req.files.video?.[0] ? await saveFile(req.files.video[0], 'video') : null;
    const row = await one(
      `INSERT INTO items (seller_id,institution_id,title,category,class_name,price,item_condition,description,photo,video)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [me.id, me.institution_id, title.trim(), cat, class_name, pr, cond, (description || '').trim() || null, photo, video]
    );
    res.json(await one(itemSelect() + ' WHERE it.id=$1', [row.id]));
  })
);

app.get('/api/my/items', auth, wrap(async (req, res) =>
  res.json((await q(itemSelect() + ' WHERE it.seller_id=$1 ORDER BY it.id DESC', [req.user.id])).rows)
));

app.patch('/api/items/:id/sold', auth, wrap(async (req, res) => {
  const r = await q(`UPDATE items SET status='sold' WHERE id=$1 AND seller_id=$2`, [toId(req.params.id), req.user.id]);
  r.rowCount ? res.json({ ok: true }) : res.status(404).json({ error: 'Item not found' });
}));

app.delete('/api/items/:id', auth, wrap(async (req, res) => {
  const id = toId(req.params.id);
  const it = id && (await one('SELECT * FROM items WHERE id=$1 AND seller_id=$2', [id, req.user.id]));
  if (!it) return res.status(404).json({ error: 'Item not found' });
  await q('DELETE FROM orders WHERE item_id=$1', [id]);
  await q('DELETE FROM items WHERE id=$1', [id]);
  await removeFile(it.photo, 'photo');
  await removeFile(it.video, 'video');
  res.json({ ok: true });
}));

// ---------- buy: pay platform fee -> reveal seller WhatsApp ----------
async function contactFor(item) {
  const s = await one('SELECT name,mobile FROM users WHERE id=$1', [item.seller_id]);
  const text = encodeURIComponent(`Hi ${s.name}, I saw "${item.title}" on BookLoop. Is it still available?`);
  return { seller_name: s.name, whatsapp: s.mobile, whatsapp_link: `https://wa.me/91${s.mobile}?text=${text}` };
}

// DEMO payment: marks as paid directly. Replace with Razorpay/UPI verification before going live (see README).
app.post('/api/items/:id/pay', auth, wrap(async (req, res) => {
  const id = toId(req.params.id);
  const it = id && (await one('SELECT * FROM items WHERE id=$1', [id]));
  if (!it) return res.status(404).json({ error: 'Item not found' });
  if (it.seller_id === req.user.id) return res.status(400).json({ error: 'This is your own item' });
  if (it.status !== 'available') return res.status(400).json({ error: 'Item already sold' });
  await q('INSERT INTO orders (item_id,buyer_id,fee) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [id, req.user.id, PLATFORM_FEE]);
  res.json({ ok: true, fee: PLATFORM_FEE, ...(await contactFor(it)) });
}));

app.get('/api/items/:id/contact', auth, wrap(async (req, res) => {
  const id = toId(req.params.id);
  const it = id && (await one('SELECT * FROM items WHERE id=$1', [id]));
  if (!it) return res.status(404).json({ error: 'Item not found' });
  const paid = await one('SELECT 1 FROM orders WHERE item_id=$1 AND buyer_id=$2', [id, req.user.id]);
  if (!paid && it.seller_id !== req.user.id) return res.status(402).json({ error: 'Pay the platform fee to see seller contact' });
  res.json(await contactFor(it));
}));

app.get('/api/my/orders', auth, wrap(async (req, res) =>
  res.json(
    (
      await q(
        itemSelect(', o.created_at AS bought_at', ' JOIN orders o ON o.item_id=it.id') + ' WHERE o.buyer_id=$1 ORDER BY o.id DESC',
        [req.user.id]
      )
    ).rows
  )
));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error, please try again' });
});

db.init()
  .then(() => app.listen(PORT, () => console.log(`BookLoop running on http://localhost:${PORT} (${USE_CLOUD ? 'Cloudinary' : 'local'} uploads)`)))
  .catch((e) => {
    console.error('Database init failed:', e.message);
    process.exit(1);
  });
