# 📚 BookLoop

A campus-based marketplace for used books and study material. Seniors sell books, bags, clothes, lab dress, instruments and more to juniors of the same school / college / university at a fair price.

> Our goal: no useful book should be sold as scrap while another student needs it.

**Team:** bookloop | **Leader:** Manish Saini | **Sector:** Education & EdTech

## App flow

| Page | What happens |
|------|--------------|
| 1. Welcome | Colorful welcome window with *Log in / Registration* button |
| 2. Log in / Registration | **Registration:** Name, Mobile No., Email id, Password (no OTP). **Log in:** Mobile No. or Email id + Password (both mandatory) |
| 3. School / College | New user selects school/college (MBM University, Vidhya Bharti School, Newton School, ITI Jitwa Bhopji, MGF College, Saraswati School, ... or adds a new one), then selects class |
| 4. Buy / Sell | **Buy:** search + category/class filters, scope: same school/college, same village, same city. Select item → *Buy* → pay platform fee (₹10) → seller's WhatsApp number is shown. **Sell:** upload photo, video, item name, class, price, condition. Item appears on the main page for everyone |

## Tech stack

- Backend: Node.js, Express, SQLite (`better-sqlite3`), JWT auth, `bcryptjs`, `multer` (uploads)
- Frontend: HTML, CSS, vanilla JavaScript (no build step)

## Run locally

Requires Node.js 18+.

```bash
npm install
npm start
# open http://localhost:3000
```

Optional environment variables:

| Variable | Default | Meaning |
|----------|---------|---------|
| `PORT` | 3000 | Server port |
| `JWT_SECRET` | dev value | **Set a long random value in production** |
| `PLATFORM_FEE` | 10 | Fee (₹) buyer pays to unlock seller WhatsApp |
| `DB_PATH` | ./bookloop.db | SQLite file location |

## Project structure

```
bookloop/
├── server.js        # Express API
├── db.js            # SQLite schema + seed institutions
├── public/
│   ├── index.html
│   ├── css/style.css
│   └── js/app.js    # all screens
└── uploads/         # item photos & videos
```

## API summary

| Method | Endpoint | Purpose |
|--------|----------|---------|
| POST | `/api/register`, `/api/login` | Auth |
| GET/PUT | `/api/me` | Profile, class |
| GET/POST | `/api/institutions` | List / add school or college |
| GET | `/api/items?q&category&class&scope` | Browse (scope = institution / village / city / all) |
| POST | `/api/items` | Sell (multipart: photo, video, title, class_name, price, condition...) |
| POST | `/api/items/:id/pay` | Pay platform fee → returns seller WhatsApp |
| GET | `/api/my/items`, `/api/my/orders` | My listings / purchases |

## ⚠️ Before going live

1. **Payment is in demo mode.** `POST /api/items/:id/pay` marks the fee as paid without charging. Integrate Razorpay (or another UPI gateway): create an order, verify the payment signature on the server, and only then insert into `orders`.
2. Set a strong `JWT_SECRET`.
3. Registration has no OTP (as per the idea). Consider adding OTP/email verification later to reduce fake accounts.
4. Uploads are stored on local disk; use cloud storage (S3 / Cloudinary) when you deploy to a host with an ephemeral disk.
5. Add rate limiting (`express-rate-limit`) on login/register.

## Roadmap

- Phase 1: MVP + pilot in one school/college (this project)
- Phase 2: In-app chat, ratings, wishlist / "notify me", book donation
- Phase 3: Multi-city launch, partnerships, monetization

## Push to GitHub

```bash
git init
git add .
git commit -m "BookLoop: initial MVP"
git branch -M main
git remote add origin https://github.com/<your-username>/bookloop.git
git push -u origin main
```

## License

MIT
