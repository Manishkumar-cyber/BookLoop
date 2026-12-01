const { Pool } = require('pg');

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Create a free Postgres database on neon.tech and set DATABASE_URL.');
  process.exit(1);
}

const pool = new Pool({
  connectionString: url,
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000,
});

const query = (sql, params = []) => pool.query(sql, params);

const schema = [
  `CREATE TABLE IF NOT EXISTS institutions (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL DEFAULT 'school',
    village TEXT,
    city TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    mobile TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    institution_id INTEGER REFERENCES institutions(id),
    class_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS items (
    id SERIAL PRIMARY KEY,
    seller_id INTEGER NOT NULL REFERENCES users(id),
    institution_id INTEGER NOT NULL REFERENCES institutions(id),
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'books',
    class_name TEXT NOT NULL,
    price INTEGER NOT NULL,
    item_condition TEXT NOT NULL DEFAULT 'Good',
    description TEXT,
    photo TEXT,
    video TEXT,
    status TEXT NOT NULL DEFAULT 'available',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES items(id),
    buyer_id INTEGER NOT NULL REFERENCES users(id),
    fee INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'paid',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (item_id, buyer_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_items_inst ON items(institution_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_items_class ON items(class_name)`,
];

// Starter institutions (users can also add their own from the app)
const seed = [
  ['MBM University', 'university', 'Jodhpur', 'Jodhpur'],
  ['Vidhya Bharti School', 'school', 'Jodhpur', 'Jodhpur'],
  ['Newton School', 'school', 'Jodhpur', 'Jodhpur'],
  ['MGF College', 'college', 'Jodhpur', 'Jodhpur'],
  ['Saraswati School', 'school', 'Jodhpur', 'Jodhpur'],
  ['ITI Jitwa Bhopji', 'iti', 'Jitwa Bhopji', 'Jodhpur'],
  ['Government School (Sarkari)', 'school', 'Jodhpur', 'Jodhpur'],
];

// Sample listings shown on a fresh install: [institution, title, category, class, price, condition, description, image]
const sampleItems = [
  ['MBM University', 'Engineering Drawing Kit', 'instruments', 'B.Tech', 350, 'Good', 'Drafter, set squares and compass. Used for one year.', 'engg-drawing'],
  ['MBM University', 'Data Structures Book', 'books', 'B.Tech', 200, 'Like new', 'Latest edition, no markings inside.', 'dsa-book'],
  ['Vidhya Bharti School', 'Maths NCERT Class 10', 'books', 'Class 10', 80, 'Good', 'Clean copy with all exercises intact.', 'maths-10'],
  ['Vidhya Bharti School', 'School Uniform Shirt', 'clothes', 'Class 8', 120, 'Good', 'White shirt, size 34. Washed and ironed.', 'uniform'],
  ['Newton School', 'Science Class 9 Guide', 'books', 'Class 9', 100, 'Like new', 'Reference guide with solved questions.', 'science-9'],
  ['Newton School', 'Geometry Box', 'instruments', 'Class 7', 60, 'Good', 'Complete box, all tools present.', 'geometry'],
  ['MGF College', 'Lab Coat (White)', 'lab-dress', 'B.Sc.', 150, 'Good', 'Size M. Used for one semester.', 'lab-coat'],
  ['MGF College', 'Scientific Calculator', 'instruments', 'B.Sc.', 400, 'Like new', 'Works perfectly, new batteries.', 'calculator'],
  ['Saraswati School', 'English Reader Class 8', 'books', 'Class 8', 70, 'Used', 'Some pencil notes, all pages present.', 'english-8'],
  ['Saraswati School', 'School Bag', 'bag', 'Class 6', 250, 'Good', 'Strong zips, three compartments.', 'bag'],
  ['ITI Jitwa Bhopji', 'ITI Tool Kit', 'instruments', 'ITI', 500, 'Good', 'Basic fitter tool set in a box.', 'iti-tools'],
  ['ITI Jitwa Bhopji', 'Notebooks Set (5)', 'notebooks', 'ITI', 90, 'Like new', 'Five unused notebooks.', 'notebooks'],
  ['Government School (Sarkari)', 'Physics Class 12 (Part 1)', 'books', 'Class 12', 120, 'Good', 'Board edition, well kept.', 'physics-12'],
  ['Government School (Sarkari)', 'Water Bottle', 'bottle', 'Class 5', 40, 'Like new', 'Steel bottle, 750 ml.', 'bottle'],
];

// Adds a demo seller and sample listings once, so a new install does not look empty.
// Disable with SEED_SAMPLES=false. The demo seller's WhatsApp number is SEED_SELLER_MOBILE.
async function seedSamples() {
  if (process.env.SEED_SAMPLES === 'false') return;
  const { rows } = await query('SELECT COUNT(*)::int AS c FROM items');
  if (rows[0].c > 0) return;
  const mobile = process.env.SEED_SELLER_MOBILE || '9000000000';
  const bcrypt = require('bcryptjs');
  let seller = (await query('SELECT id FROM users WHERE mobile=$1', [mobile])).rows[0];
  if (!seller) {
    seller = (
      await query(
        `INSERT INTO users (name,mobile,email,password_hash,institution_id,class_name)
         VALUES ($1,$2,$3,$4,(SELECT id FROM institutions ORDER BY id LIMIT 1),$5) RETURNING id`,
        ['BookLoop Seniors', mobile, 'sample-seller@bookloop.local', bcrypt.hashSync(require('crypto').randomBytes(16).toString('hex'), 10), 'Other']
      )
    ).rows[0];
  }
  for (const [inst, title, cat, cls, price, cond, desc, img] of sampleItems) {
    const i = (await query('SELECT id FROM institutions WHERE name=$1', [inst])).rows[0];
    if (!i) continue;
    await query(
      `INSERT INTO items (seller_id,institution_id,title,category,class_name,price,item_condition,description,photo)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [seller.id, i.id, title, cat, cls, price, cond, `[Sample] ${desc}`, `/samples/${img}.svg`]
    );
  }
}

async function init() {
  for (const stmt of schema) await query(stmt);
  const { rows } = await query('SELECT COUNT(*)::int AS c FROM institutions');
  if (rows[0].c === 0) {
    for (const r of seed) {
      await query('INSERT INTO institutions (name,type,village,city) VALUES ($1,$2,$3,$4)', r);
    }
  }
  await seedSamples();
}

module.exports = { query, init };
