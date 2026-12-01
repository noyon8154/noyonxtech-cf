# NOYON X TECH — Cloudflare migration

এই প্যাকেজটি `NOYONXTECH_PORTFOLIO_V2.zip`-এর আসল HTML/CSS/JS ডিজাইন রেখে Supabase client সরিয়ে Cloudflare Workers + D1 adapter যুক্ত করে।

## 1) কী আছে
- Original Portfolio V2 frontend এবং Admin UI (`/noyonxtech`)
- Cloudflare Worker API: register/login/logout, profile update, password update, projects/chat CRUD
- PBKDF2 password hashing ও hashed session token
- D1 migration: email_tokens এবং প্রয়োজনীয় indexes
- ImageKit signed-upload endpoint (secret server-side)
- Supabase SDK/script এবং পুরোনো Supabase URL/key browser config থেকে সরানো হয়েছে

## 2) Cloudflare-এ Deploy
`main` branch-এ commit করলেই Cloudflare নিজে deploy করে। Database-এ যে column নেই, Worker নিজেই যোগ করে নেয় (কোনো data মুছে না), তাই হাতে SQL চালাতে হয় না।
Admin page-এর file: `public/admin.html`, ঠিকানা: `/noyonxtech`।
SEO-র বিবরণ নিচে `SEO` অংশে।

## 3) Admin account
প্রথমে `noyonxtech@gmail.com` দিয়ে সাইটে Registration করুন। তারপর D1 Console-এ চালান:
```sql
UPDATE profiles SET role='admin' WHERE email='noyonxtech@gmail.com';
```
এটি করার আগে নিশ্চিত হোন যে ওই ইমেইলটি আপনার নিজের। Admin role ইমেইল দেখে স্বয়ংক্রিয়ভাবে দেওয়া হয় না।

## 4) Secrets (কখনো public config.js-এ নয়)
Cloudflare Worker > Settings > Variables and Secrets:
- `IMAGEKIT_PRIVATE_KEY` (Secret)
- `IMAGEKIT_PUBLIC_KEY` (Text; ImageKit public key)
- `RESEND_API_KEY` (Secret; optional, external email delivery)
- `EMAIL_FROM` (Text; verified sender, e.g. `NOYON X TECH <noreply@your-verified-domain>`)

ImageKit endpoint/public key browser config-এ বসাতে পারেন। Private key শুধু Worker Secret হবে।
Email verification/password reset email routes are not fully wired into the original UI in this package; the API's forgot endpoint is currently a safe placeholder. Do not advertise email verification as active until a verified sender/provider and complete token flow are configured.

## 5) গুরুত্বপূর্ণ সীমাবদ্ধতা
- Cloudflare D1 is SQLite. Existing D1 schema must match the original tables. This migration is additive and does not delete existing data.
- Realtime chat in this adapter uses polling (about 4 seconds), not WebSocket/Durable Objects.
- ImageKit upload needs its private/public key secrets configured.
- Password reset email delivery and verification UI still need provider setup and final integration.
- Before production use, run full tests on registration/login, role access, chat ownership and uploads. No production deployment is performed by this ZIP.
- `users` and `sessions` table columns must match the existing D1 schema used during setup: users(id,email,password_hash,email_verified,created_at); sessions(token_hash,user_id,expires_at,created_at). Profiles must include id,email,display_name,avatar_url,bio,role,last_seen_at,created_at,updated_at. Projects and chat tables should match `migration.sql`/the existing schema.

## SEO
- প্রতিটা পেজের title, description, canonical, Open Graph, JSON-LD: `public/js/seo.js`
- Sitemap: `/sitemap.xml` (নিজে তৈরি হয়, publish করা project সহ) · Robots: `/robots.txt`
- Social share ছবি: `public/og-image.png` (1200×630)
- মূল domain বদলালে তিন জায়গায় বদলান: `public/js/seo.js` (`SITE_URL`), `public/robots.txt`, `public/index.html`
- Google Search Console: DNS দিয়ে verify করুন। HTML tag দিয়ে করতে চাইলে Google-এর দেওয়া `<meta name="google-site-verification" ...>` লাইনটি `public/index.html`-এ `<!--seo:end-->` এর পরে বসান।
- Google-এ index হওয়ার কোনো নিশ্চয়তা নেই; সময় লাগতে পারে।
