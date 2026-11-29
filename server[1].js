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
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const CATEGORIES = ['books', 'notebooks', 'bag', 'clothes', 'lab-dress', 'instruments', 'bottle', 'other'];
const CONDITIONS = ['Like new', 'Good', 'Used'];

const app = express();
app.use(express.json());
app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- helpers ----------
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) =>
      cb(null, crypto.randomBytes(12).toString('hex') + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok =
      (file.fieldname === 'photo' && file.mimetype.startsWith('image/')) ||
      (file.fieldname === 'video' && file.mimetype.startsWith('video/'));
    cb(ok ? null : new Error('Only image (photo) and video files are allowed'), ok);
  },
});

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

function publicUser(id) {
  return db
    .prepare(
      `SELECT u.id,u.name,u.mobile,u.email,u.institution_id,u.class_name,
              i.name AS institution_name,i.village,i.city
       FROM users u LEFT JOIN institutions i ON i.id=u.institution_id WHERE u.id=?`
    )
    .get(id);
}

const ITEM_SELECT = `
  SELECT it.id,it.title,it.category,it.class_name,it.price,it.condition,it.description,
         it.photo,it.video,it.status,it.created_at,it.seller_id,
         i.name AS institution_name,i.village,i.city,u.name AS seller_name
  FROM items it
  JOIN institutions i ON i.id=it.institution_id
  JOIN users u ON u.id=it.seller_id`;

// ---------- meta ----------
app.get('/api/meta', (req, res) =>
  res.json({ categories: CATEGORIES, conditions: CONDITIONS, platformFee: PLATFORM_FEE })
);

app.get('/api/institutions', (req, res) =>
  res.json(db.prepare('SELECT * FROM institutions ORDER BY name').all())
);

app.post('/api/institutions', (req, res) => {
  const { name, type, village, city } = req.body || {};
  if (!name || name.trim().length < 3) return res.status(400).json({ error: 'Institution name is required' });
  try {
    const r = db
      .prepare('INSERT INTO institutions (name,type,village,city) VALUES (?,?,?,?)')
      .run(name.trim(), type || 'school', (village || '').trim() || null, (city || '').trim() || null);
    res.json(db.prepare('SELECT * FROM institutions WHERE id=?').get(r.lastInsertRowid));
  } catch {
    res.status(409).json({ error: 'This institution already exists' });
  }
});

// ---------- auth (no OTP, as per idea) ----------
app.post('/api/register', (req, res) => {
  const { name, mobile, email, password, institution_id, class_name } = req.body || {};
  if (!name || name.trim().length < 2) return res.status(400).json({ error: 'Name is required' });
  if (!/^[6-9]\d{9}$/.test(mobile || '')) return res.status(400).json({ error: 'Enter a valid 10 digit mobile number' });
  if (!/^\S+@\S+\.\S+$/.test(email || '')) return res.status(400).json({ error: 'Enter a valid email id' });
  if (!password || password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  if (!institution_id || !db.prepare('SELECT 1 FROM institutions WHERE id=?').get(institution_id))
    return res.status(400).json({ error: 'Please select your school / college' });
  try {
    const r = db
      .prepare('INSERT INTO users (name,mobile,email,password_hash,institution_id,class_name) VALUES (?,?,?,?,?,?)')
      .run(name.trim(), mobile, email.toLowerCase(), bcrypt.hashSync(password, 10), institution_id, class_name || null);
    res.json({ token: signToken({ id: r.lastInsertRowid }), user: publicUser(r.lastInsertRowid) });
  } catch {
    res.status(409).json({ error: 'Mobile number or email is already registered' });
  }
});

app.post('/api/login', (req, res) => {
  const { identifier, password } = req.body || {};
  if (!identifier || !password) return res.status(400).json({ error: 'Mobile no. / Email and password are required' });
  const u = db
    .prepare('SELECT * FROM users WHERE mobile=? OR email=?')
    .get(identifier.trim(), identifier.trim().toLowerCase());
  if (!u || !bcrypt.compareSync(password, u.password_hash))
    return res.status(401).json({ error: 'Wrong mobile/email or password' });
  res.json({ token: signToken(u), user: publicUser(u.id) });
});

app.get('/api/me', auth, (req, res) => {
  const u = publicUser(req.user.id);
  if (!u) return res.status(401).json({ error: 'User not found' });
  res.json(u);
});

app.put('/api/me', auth, (req, res) => {
  const { class_name, institution_id } = req.body || {};
  if (institution_id && !db.prepare('SELECT 1 FROM institutions WHERE id=?').get(institution_id))
    return res.status(400).json({ error: 'Invalid institution' });
  db.prepare('UPDATE users SET class_name=COALESCE(?,class_name), institution_id=COALESCE(?,institution_id) WHERE id=?').run(
    class_name || null,
    institution_id || null,
    req.user.id
  );
  res.json(publicUser(req.user.id));
});

// ---------- items: browse (Buy) ----------
// scope: institution (same school/college) | village | city | all
app.get('/api/items', auth, (req, res) => {
  const me = publicUser(req.user.id);
  const { q, category, class: cls, scope = 'institution' } = req.query;
  let sql = ITEM_SELECT + ` WHERE it.status='available'`;
  const p = [];
  if (q) {
    sql += ' AND (it.title LIKE ? OR it.description LIKE ?)';
    p.push(`%${q}%`, `%${q}%`);
  }
  if (category && category !== 'all') { sql += ' AND it.category=?'; p.push(category); }
  if (cls && cls !== 'all') { sql += ' AND it.class_name=?'; p.push(cls); }
  if (scope === 'institution') { sql += ' AND it.institution_id=?'; p.push(me.institution_id); }
  else if (scope === 'village') { sql += ' AND i.village=?'; p.push(me.village); }
  else if (scope === 'city') { sql += ' AND i.city=?'; p.push(me.city); }
  sql += ' ORDER BY it.id DESC LIMIT 200';
  res.json(db.prepare(sql).all(...p));
});

app.get('/api/items/:id', auth, (req, res) => {
  const it = db.prepare(ITEM_SELECT + ' WHERE it.id=?').get(req.params.id);
  if (!it) return res.status(404).json({ error: 'Item not found' });
  const paid = !!db.prepare('SELECT 1 FROM orders WHERE item_id=? AND buyer_id=?').get(it.id, req.user.id);
  res.json({ ...it, paid, is_mine: it.seller_id === req.user.id });
});

// ---------- items: sell ----------
app.post(
  '/api/items',
  auth,
  (req, res, next) =>
    upload.fields([{ name: 'photo', maxCount: 1 }, { name: 'video', maxCount: 1 }])(req, res, (err) =>
      err ? res.status(400).json({ error: err.message }) : next()
    ),
  (req, res) => {
    const me = publicUser(req.user.id);
    const { title, category, class_name, price, condition, description } = req.body;
    if (!title || title.trim().length < 2) return res.status(400).json({ error: 'Item name is required' });
    if (!class_name) return res.status(400).json({ error: 'Select class' });
    const pr = parseInt(price, 10);
    if (!Number.isFinite(pr) || pr < 0) return res.status(400).json({ error: 'Enter a valid price' });
    if (!req.files?.photo?.[0]) return res.status(400).json({ error: 'Item photo is required' });
    const cat = CATEGORIES.includes(category) ? category : 'other';
    const cond = CONDITIONS.includes(condition) ? condition : 'Good';
    const r = db
      .prepare(
        `INSERT INTO items (seller_id,institution_id,title,category,class_name,price,condition,description,photo,video)
         VALUES (?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        me.id, me.institution_id, title.trim(), cat, class_name, pr, cond, (description || '').trim() || null,
        '/uploads/' + req.files.photo[0].filename,
        req.files.video?.[0] ? '/uploads/' + req.files.video[0].filename : null
      );
    res.json(db.prepare(ITEM_SELECT + ' WHERE it.id=?').get(r.lastInsertRowid));
  }
);

app.get('/api/my/items', auth, (req, res) =>
  res.json(db.prepare(ITEM_SELECT + ' WHERE it.seller_id=? ORDER BY it.id DESC').all(req.user.id))
);

app.patch('/api/items/:id/sold', auth, (req, res) => {
  const r = db.prepare(`UPDATE items SET status='sold' WHERE id=? AND seller_id=?`).run(req.params.id, req.user.id);
  r.changes ? res.json({ ok: true }) : res.status(404).json({ error: 'Item not found' });
});

app.delete('/api/items/:id', auth, (req, res) => {
  const it = db.prepare('SELECT * FROM items WHERE id=? AND seller_id=?').get(req.params.id, req.user.id);
  if (!it) return res.status(404).json({ error: 'Item not found' });
  db.prepare('DELETE FROM orders WHERE item_id=?').run(it.id);
  db.prepare('DELETE FROM items WHERE id=?').run(it.id);
  [it.photo, it.video].filter(Boolean).forEach((f) => fs.unlink(path.join(__dirname, f), () => {}));
  res.json({ ok: true });
});

// ---------- buy: pay platform fee -> reveal seller WhatsApp ----------
function contactFor(item) {
  const s = db.prepare('SELECT name,mobile FROM users WHERE id=?').get(item.seller_id);
  const text = encodeURIComponent(`Hi ${s.name}, I saw "${item.title}" on BookLoop. Is it still available?`);
  return { seller_name: s.name, whatsapp: s.mobile, whatsapp_link: `https://wa.me/91${s.mobile}?text=${text}` };
}

// DEMO payment: marks as paid directly. Replace with Razorpay/UPI verification before going live (see README).
app.post('/api/items/:id/pay', auth, (req, res) => {
  const it = db.prepare('SELECT * FROM items WHERE id=?').get(req.params.id);
  if (!it) return res.status(404).json({ error: 'Item not found' });
  if (it.seller_id === req.user.id) return res.status(400).json({ error: 'This is your own item' });
  if (it.status !== 'available') return res.status(400).json({ error: 'Item already sold' });
  db.prepare('INSERT OR IGNORE INTO orders (item_id,buyer_id,fee) VALUES (?,?,?)').run(it.id, req.user.id, PLATFORM_FEE);
  res.json({ ok: true, fee: PLATFORM_FEE, ...contactFor(it) });
});

app.get('/api/items/:id/contact', auth, (req, res) => {
  const it = db.prepare('SELECT * FROM items WHERE id=?').get(req.params.id);
  if (!it) return res.status(404).json({ error: 'Item not found' });
  const paid = db.prepare('SELECT 1 FROM orders WHERE item_id=? AND buyer_id=?').get(it.id, req.user.id);
  if (!paid && it.seller_id !== req.user.id) return res.status(402).json({ error: 'Pay the platform fee to see seller contact' });
  res.json(contactFor(it));
});

app.get('/api/my/orders', auth, (req, res) =>
  res.json(
    db
      .prepare(
        ITEM_SELECT.replace('FROM items it', ', o.created_at AS bought_at FROM items it') +
          ' JOIN orders o ON o.item_id=it.id WHERE o.buyer_id=? ORDER BY o.id DESC'
      )
      .all(req.user.id)
  )
);

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.listen(PORT, () => console.log(`BookLoop running on http://localhost:${PORT}`));
