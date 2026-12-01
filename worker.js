// NOYON X TECH — Cloudflare Worker (D1 + static assets)
import { SITE_URL, PUBLIC_PAGES, normalizePath, pageKind, projectId, seoFor, headHtml } from "./public/js/seo.js";
const SCHEMA = {
  users: { id: "TEXT PRIMARY KEY", email: "TEXT", password_hash: "TEXT", email_verified: "INTEGER NOT NULL DEFAULT 0", created_at: "TEXT DEFAULT CURRENT_TIMESTAMP" },
  profiles: { id: "TEXT PRIMARY KEY", email: "TEXT", display_name: "TEXT", avatar_url: "TEXT", bio: "TEXT", phone: "TEXT", role: "TEXT DEFAULT 'user'", last_seen_at: "TEXT", created_at: "TEXT", updated_at: "TEXT" },
  sessions: { token_hash: "TEXT PRIMARY KEY", user_id: "TEXT NOT NULL", expires_at: "TEXT NOT NULL", created_at: "TEXT DEFAULT CURRENT_TIMESTAMP" },
  conversations: { id: "TEXT PRIMARY KEY", user_id: "TEXT", status: "TEXT DEFAULT 'open'", created_at: "TEXT" },
  messages: { id: "TEXT PRIMARY KEY", conversation_id: "TEXT", sender_id: "TEXT", body: "TEXT NOT NULL DEFAULT ''", image_url: "TEXT", read_at: "TEXT", created_at: "TEXT" },
  projects: { id: "TEXT PRIMARY KEY", title: "TEXT", description: "TEXT", image_url: "TEXT", live_url: "TEXT", github_url: "TEXT", technologies: "TEXT DEFAULT '[]'", category: "TEXT", featured: "INTEGER DEFAULT 0", sort_order: "INTEGER DEFAULT 0", published: "INTEGER DEFAULT 0", created_at: "TEXT", updated_at: "TEXT" }
};
const TABLES = {
  profiles: ["id", "email", "display_name", "avatar_url", "bio", "phone", "role", "last_seen_at", "created_at", "updated_at"],
  projects: Object.keys(SCHEMA.projects),
  conversations: Object.keys(SCHEMA.conversations),
  messages: Object.keys(SCHEMA.messages)
};
const OPS = { eq: "=", neq: "!=", lt: "<", gt: ">", is: "IS" };
const ITERATIONS = 100000; // Cloudflare Workers maximum

class HttpError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const fail = (m, s) => { throw new HttpError(m, s); };
const out = (v, s = 200) => new Response(JSON.stringify(v), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
const uuid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const utf8 = v => new TextEncoder().encode(v);
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const digest = async v => b64(await crypto.subtle.digest("SHA-256", utf8(v)));

/* ---------- database upgrade (adds only what is missing; never drops data) ---------- */
// Never keep a pending promise between requests: Workers cannot settle it from another request.
// Only the finished result is remembered. Raise SCHEMA_VERSION when SCHEMA or the fixes change.
const SCHEMA_VERSION = 1;
let upgraded = false;
async function ensureSchema(env) {
  if (upgraded) return;
  const db = env.DB;
  await db.prepare("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY)").run();
  if (!await db.prepare("SELECT version FROM schema_version WHERE version=?").bind(SCHEMA_VERSION).first()) {
    await upgrade(db);
    await db.prepare("INSERT OR IGNORE INTO schema_version(version) VALUES(?)").bind(SCHEMA_VERSION).run();
  }
  upgraded = true;
}
async function upgrade(db) {
  for (const [table, cols] of Object.entries(SCHEMA)) {
    await db.prepare(`CREATE TABLE IF NOT EXISTS ${table} (${Object.entries(cols).map(([c, t]) => `${c} ${t}`).join(", ")})`).run();
    const have = new Set((await db.prepare(`PRAGMA table_info(${table})`).all()).results.map(r => r.name));
    for (const [c, t] of Object.entries(cols)) {
      if (have.has(c)) continue;
      // SQLite cannot add a column with a non-constant default
      await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${c} ${t.replace(/ DEFAULT CURRENT_TIMESTAMP/, "")}`).run()
        .catch(e => { if (!/duplicate column/i.test(e.message)) throw e; });
    }
  }
  const fixes = [
    "UPDATE profiles SET email=(SELECT email FROM users WHERE users.id=profiles.id) WHERE email IS NULL",
    "UPDATE profiles SET created_at=(SELECT created_at FROM users WHERE users.id=profiles.id) WHERE created_at IS NULL",
    // rows written by the previous version without an id
    "UPDATE conversations SET id=lower(hex(randomblob(16))) WHERE id IS NULL",
    "UPDATE messages SET id=lower(hex(randomblob(16))) WHERE id IS NULL",
    "UPDATE projects SET id=lower(hex(randomblob(16))) WHERE id IS NULL",
    // broken avatar links saved by the previous version
    "UPDATE profiles SET avatar_url=NULL WHERE avatar_url IS NOT NULL AND avatar_url NOT LIKE 'https://%'",
    "CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)",
    "CREATE INDEX IF NOT EXISTS idx_messages_conversation_time ON messages(conversation_id, created_at)",
    "CREATE INDEX IF NOT EXISTS idx_conversations_user_status ON conversations(user_id, status)"
  ];
  // store every timestamp as ISO UTC so browsers show the correct local time
  for (const [t, c] of [["profiles", "created_at"], ["profiles", "updated_at"], ["conversations", "created_at"], ["messages", "created_at"], ["messages", "read_at"], ["projects", "created_at"], ["projects", "updated_at"]])
    fixes.push(`UPDATE ${t} SET ${c}=replace(${c},' ','T')||'Z' WHERE ${c} LIKE '____-__-__ __:__:__'`);
  for (const sql of fixes) await db.prepare(sql).run();
}

/* ---------- passwords and sessions ---------- */
async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", utf8(password), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256));
}
async function passHash(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${b64(salt)}$${await derive(password, salt, ITERATIONS)}`;
}
/** Returns "ok", "upgrade" (correct, but old format) or null. */
async function passCheck(password, stored) {
  const parts = String(stored || "").split("$");
  try {
    if (parts.length === 4) return await derive(password, unb64(parts[2]), Number(parts[1])) === parts[3] ? "ok" : null;
    if (parts.length === 3) for (const n of [10000, 100000]) if (await derive(password, unb64(parts[1]), n) === parts[2]) return "upgrade";
  } catch {}
  return null;
}
const bearer = req => (req.headers.get("authorization") || "").replace(/^Bearer /, "");
async function currentUser(req, env) {
  const t = bearer(req); if (!t) return null;
  return env.DB.prepare("SELECT p.id,u.email,p.display_name,p.avatar_url,p.bio,p.phone,p.role,u.created_at FROM sessions s JOIN users u ON u.id=s.user_id JOIN profiles p ON p.id=s.user_id WHERE s.token_hash=? AND s.expires_at>CURRENT_TIMESTAMP").bind(await digest(t)).first();
}
async function newSession(env, userId) {
  const t = b64(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,datetime('now','+30 days'))").bind(await digest(t), userId).run();
  return t;
}
const iso = v => /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(v || "") ? v.replace(" ", "T") + "Z" : v;
const publicUser = r => ({
  id: r.id, email: r.email, role: r.role, display_name: r.display_name, avatar_url: r.avatar_url, created_at: iso(r.created_at),
  user_metadata: { display_name: r.display_name || "", bio: r.bio || "", phone: r.phone || "" }
});
const userById = (env, id) => env.DB.prepare("SELECT p.id,u.email,p.display_name,p.avatar_url,p.bio,p.phone,p.role,u.created_at FROM users u JOIN profiles p ON p.id=u.id WHERE u.id=?").bind(id).first();

/* ---------- API ---------- */
async function body(req) { try { return await req.json(); } catch { return {}; } }

async function handle(req, env) {
  const path = new URL(req.url).pathname;
  if (path === "/api/health") return out({ ok: true, app: "NOYON X TECH", backend: "Cloudflare Workers + D1" });
  await ensureSchema(env);

  if (path === "/api/auth/register" && req.method === "POST") {
    const b = await body(req), email = String(b.email || "").trim().toLowerCase(), pw = String(b.password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || pw.length < 8) fail("Valid email এবং কমপক্ষে ৮ অক্ষরের password দিন");
    if (await env.DB.prepare("SELECT id FROM users WHERE email=? UNION SELECT id FROM profiles WHERE email=?").bind(email, email).first()) fail("Email already registered", 409);
    const id = uuid(), t = now(), name = String(b.display_name || "").trim().slice(0, 60);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users(id,email,password_hash,email_verified,created_at) VALUES(?,?,?,0,?)").bind(id, email, await passHash(pw), t),
      env.DB.prepare("INSERT INTO profiles(id,email,display_name,role,created_at,updated_at) VALUES(?,?,?,'user',?,?)").bind(id, email, name, t, t)
    ]);
    return out({ access_token: await newSession(env, id), user: publicUser(await userById(env, id)) });
  }
  if (path === "/api/auth/login" && req.method === "POST") {
    const b = await body(req), email = String(b.email || "").trim().toLowerCase(), pw = String(b.password || "");
    const r = await env.DB.prepare("SELECT id,password_hash FROM users WHERE email=?").bind(email).first();
    const result = r && await passCheck(pw, r.password_hash);
    if (!result) fail("Email অথবা Password ভুল", 401);
    if (result === "upgrade") await env.DB.prepare("UPDATE users SET password_hash=? WHERE id=?").bind(await passHash(pw), r.id).run();
    const u = await userById(env, r.id);
    if (!u) fail("Profile পাওয়া যায়নি", 404);
    return out({ access_token: await newSession(env, r.id), user: publicUser(u) });
  }
  if (path === "/api/auth/forgot") fail("Password reset email এখনো চালু হয়নি। WhatsApp-এ যোগাযোগ করুন।", 501);
  if (path === "/api/db" && req.method === "POST") return crud(req, env);

  const me = await currentUser(req, env);
  if (path === "/api/auth/logout") {
    const b = await body(req);
    if (me && b.scope === "global") await env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(me.id).run();
    else if (bearer(req)) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(bearer(req))).run();
    return out({ ok: true });
  }
  if (!me) fail("Login required", 401);

  if (path === "/api/auth/me") return out({ user: publicUser(me) });
  if (path === "/api/auth/update" && req.method === "POST") {
    const b = await body(req);
    if (b.password) {
      if (String(b.password).length < 8) fail("Password minimum 8 characters");
      await env.DB.batch([
        env.DB.prepare("UPDATE users SET password_hash=? WHERE id=?").bind(await passHash(String(b.password)), me.id),
        env.DB.prepare("DELETE FROM sessions WHERE user_id=? AND token_hash!=?").bind(me.id, await digest(bearer(req)))
      ]);
    }
    if (b.data) {
      const val = (v, n) => v === undefined ? null : String(v).slice(0, n);
      await env.DB.prepare("UPDATE profiles SET display_name=COALESCE(?,display_name),bio=COALESCE(?,bio),phone=COALESCE(?,phone),updated_at=? WHERE id=?")
        .bind(val(b.data.display_name, 60), val(b.data.bio, 200), val(b.data.phone, 24), now(), me.id).run();
    }
    return out({ user: publicUser(await userById(env, me.id)) });
  }
  if (path === "/api/imagekit-auth") {
    if (!env.IMAGEKIT_PRIVATE_KEY || !env.IMAGEKIT_PUBLIC_KEY) fail("ImageKit secrets missing", 503);
    const token = uuid(), expire = Math.floor(Date.now() / 1000) + 600;
    const key = await crypto.subtle.importKey("raw", utf8(env.IMAGEKIT_PRIVATE_KEY.trim()), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
    const sig = await crypto.subtle.sign("HMAC", key, utf8(token + expire));
    return out({ token, expire, signature: [...new Uint8Array(sig)].map(x => x.toString(16).padStart(2, "0")).join(""), publicKey: env.IMAGEKIT_PUBLIC_KEY.trim() });
  }
  fail("Not found", 404);
}

/* ---------- table access ---------- */
const toDb = v => Array.isArray(v) || (v && typeof v === "object") ? JSON.stringify(v) : typeof v === "boolean" ? Number(v) : v === undefined ? null : v;
function fromDb(table, row) {
  if (table !== "projects") return row;
  const r = { ...row };
  if ("technologies" in r) { try { r.technologies = JSON.parse(r.technologies || "[]"); } catch { r.technologies = String(r.technologies).split(","); } if (!Array.isArray(r.technologies)) r.technologies = []; }
  for (const k of ["featured", "published"]) if (k in r) r[k] = !!r[k];
  return r;
}

async function crud(req, env) {
  const me = await currentUser(req, env), b = await body(req), t = b.table, action = b.action || "select", cols = TABLES[t];
  if (!cols) fail("Table not allowed");
  // visitors may read published projects without logging in
  if (!me && !(t === "projects" && action === "select")) fail("Login required", 401);
  const admin = me?.role === "admin";
  const where = [], vals = [];
  for (const [c, op, v] of b.filters || []) {
    if (!cols.includes(c) || !OPS[op]) fail("Invalid filter");
    if (v === null) where.push(`${c} IS ${op === "neq" ? "NOT " : ""}NULL`);
    else { where.push(`${c} ${op === "is" ? "=" : OPS[op]} ?`); vals.push(toDb(v)); }
  }
  const userFilters = where.length;
  if (!admin) {
    if (t === "projects") where.push("published=1");
    if (t === "profiles") { where.push("id=?"); vals.push(me.id); }
    if (t === "conversations") { where.push("user_id=?"); vals.push(me.id); }
    if (t === "messages") { where.push("conversation_id IN (SELECT id FROM conversations WHERE user_id=?)"); vals.push(me.id); }
  }
  const w = where.length ? " WHERE " + where.join(" AND ") : "";

  if (action === "select") {
    let count = null;
    if (b.count === "exact") {
      count = (await env.DB.prepare(`SELECT COUNT(*) n FROM ${t}${w}`).bind(...vals).first()).n;
      if (b.head) return out({ data: [], count });
    }
    const select = !b.columns || b.columns === "*" ? cols : String(b.columns).split(",").map(c => c.trim()).filter(c => cols.includes(c));
    if (!select.length) fail("Invalid columns");
    const order = (b.orders || []).filter(o => cols.includes(o[0])).map(o => `${o[0]} ${o[1] === "desc" ? "DESC" : "ASC"}`).join(",");
    const limit = Math.max(1, Math.min(Math.trunc(Number(b.limit)) || 1000, 2000));
    const r = await env.DB.prepare(`SELECT ${select.join(",")} FROM ${t}${w}${order ? " ORDER BY " + order : ""} LIMIT ${limit}`).bind(...vals).all();
    return out({ data: (r.results || []).map(x => fromDb(t, x)), count });
  }

  if (!admin) {
    const allowed = (t === "messages" && (action === "insert" || action === "update")) || (t === "conversations" && action === "insert") || (t === "profiles" && action === "update");
    if (!allowed) fail("Admin permission required", 403);
  }

  if (action === "insert") {
    if (t === "profiles") fail("Cannot create profiles through this API");
    const saved = [];
    for (const row of Array.isArray(b.payload) ? b.payload : [b.payload]) {
      const data = Object.fromEntries(Object.entries(row || {}).filter(([k]) => cols.includes(k)));
      data.id = uuid(); data.created_at = now(); // always set by the server
      if (t === "conversations") { if (!admin) data.user_id = me.id; data.status = "open"; }
      if (t === "messages") {
        const c = await env.DB.prepare("SELECT user_id,status FROM conversations WHERE id=?").bind(data.conversation_id ?? null).first();
        if (!c || (!admin && c.user_id !== me.id)) fail("Conversation not found", 404);
        if (c.status === "closed") fail("This conversation is closed", 403);
        data.sender_id = me.id; data.read_at = null;
        data.body = String(data.body || "").slice(0, 5000);
        if (!data.body && !data.image_url) fail("Message is empty");
      }
      const keys = Object.keys(data);
      await env.DB.prepare(`INSERT INTO ${t}(${keys.join(",")}) VALUES(${keys.map(() => "?").join(",")})`).bind(...keys.map(k => toDb(data[k]))).run();
      saved.push(fromDb(t, await env.DB.prepare(`SELECT ${cols.join(",")} FROM ${t} WHERE id=?`).bind(data.id).first()));
    }
    return out({ data: saved });
  }

  if (!userFilters) fail("Refusing unfiltered write");
  if (action === "update") {
    const d = b.payload || {}, keys = Object.keys(d);
    if (!keys.length || keys.some(k => !cols.includes(k) || k === "id")) fail("Invalid field");
    if (t === "profiles" && keys.includes("role")) fail("Role cannot be changed here", 403);
    if (!admin && t === "profiles" && keys.some(k => !["display_name", "avatar_url", "updated_at", "last_seen_at"].includes(k))) fail("Invalid field", 403);
    if (!admin && t === "messages" && keys.some(k => k !== "read_at")) fail("Only read status can be updated", 403);
    if (t === "profiles" && d.avatar_url && !/^https:\/\//.test(d.avatar_url)) fail("Invalid image link");
    const r = await env.DB.prepare(`UPDATE ${t} SET ${keys.map(k => `${k}=?`).join(",")}${w}`).bind(...keys.map(k => toDb(d[k])), ...vals).run();
    return out({ data: [], changes: r.meta.changes });
  }
  if (action === "delete") {
    const r = await env.DB.prepare(`DELETE FROM ${t}${w}`).bind(...vals).run();
    return out({ data: [], changes: r.meta.changes });
  }
  fail("Invalid action");
}

/* ---------- pages and SEO ---------- */
async function publishedProject(env, id) {
  await ensureSchema(env);
  const row = await env.DB.prepare("SELECT id,title,description,image_url,technologies,category FROM projects WHERE id=? AND published=1").bind(id).first();
  return row ? fromDb("projects", row) : null;
}

/** index.html with the metadata and status code that belong to this address. */
async function page(req, env, url) {
  const kind = pageKind(url.pathname);
  let project = null, notFound = kind === "unknown";
  if (kind === "project") {
    try {
      project = await publishedProject(env, decodeURIComponent(projectId(url.pathname)));
      notFound = !project;
    } catch (e) {
      if (e instanceof URIError) notFound = true; else console.error(e); // database trouble is not a 404
    }
  }
  const meta = seoFor(url.pathname, { project, notFound });
  const shell = await (await env.ASSETS.fetch(new Request(new URL("/", url)))).text();
  // a function replacement keeps "$" in project text from being read as a pattern
  const html = shell.replace(/<!--seo:start-->[\s\S]*<!--seo:end-->/, () => `<!--seo:start-->\n${headHtml(meta)}\n<!--seo:end-->`);
  const headers = { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate" };
  if (meta.robots?.startsWith("noindex")) headers["x-robots-tag"] = meta.robots;
  return new Response(req.method === "HEAD" ? null : html, { status: notFound ? 404 : 200, headers });
}

const xml = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Public pages plus every published project. */
async function sitemap(env) {
  const urls = Object.keys(PUBLIC_PAGES).map(p => ({ loc: SITE_URL + p }));
  let complete = true;
  try {
    await ensureSchema(env);
    const { results } = await env.DB.prepare("SELECT id,created_at,updated_at FROM projects WHERE published=1 ORDER BY created_at DESC LIMIT 5000").all();
    for (const r of results) {
      // lastmod only when the database really has a date
      const date = /^\d{4}-\d\d-\d\d/.exec(r.updated_at || r.created_at || "")?.[0];
      urls.push({ loc: `${SITE_URL}/workhistory/${encodeURIComponent(r.id)}`, lastmod: date });
    }
  } catch (e) { console.error(e); complete = false; }
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${xml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`;
  // "noindex" keeps the file itself out of search results; search engines still read it as a sitemap
  return new Response(body, { headers: { "x-robots-tag": "noindex", "content-type": "application/xml; charset=utf-8", "cache-control": complete ? "public, max-age=3600" : "no-store" } });
}

export default {
  async fetch(req, env) {
    try {
      const url = new URL(req.url);
      if (url.pathname.startsWith("/api/")) return await handle(req, env);
      if (/^[/]noyonxtech([/].*)?$/i.test(url.pathname)) {
        // "/admin" (not "/admin.html"): the asset server redirects .html addresses
        const r = await env.ASSETS.fetch(new Request(new URL("/admin", url), req));
        const h = new Headers(r.headers);
        h.set("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet");
        h.set("Cache-Control", "no-store");
        return new Response(r.body, { status: r.status, headers: h });
      }
      // the admin console is only served at /noyonxtech
      if (url.pathname === "/admin" || url.pathname === "/admin.html") return Response.redirect(new URL("/", url), 302);
      if (req.method !== "GET" && req.method !== "HEAD") return env.ASSETS.fetch(req);
      if (url.pathname === "/sitemap.xml") return await sitemap(env);
      // one address per page: no trailing slash, and /index.html is the home page
      const clean = url.pathname === "/index.html" ? "/" : normalizePath(url.pathname);
      if (clean !== url.pathname && !clean.startsWith("//")) return Response.redirect(new URL(clean + url.search, url), 301);
      return await page(req, env, url);
    } catch (e) {
      if (!(e instanceof HttpError)) console.error(e);
      return out({ error: e.message || "Server error" }, e.status || 500);
    }
  }
};
