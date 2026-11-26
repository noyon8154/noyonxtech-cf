// Shared helpers: Supabase client, icons, theme, toast, presence, feature probes.
export const cfg = window.APP_CONFIG || {};
export const SITE = {
  name: "NOYON X TECH",
  whatsapp: "8801765228154",
  phone: "01765228154",
  facebook: "https://facebook.com/noyonxtech",
  facebookLabel: "facebook.com/noyonxtech"
};
export const waLink = (text = "Hello NOYON X TECH, I'd like to talk about a project.") =>
  `https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(text)}`;

export const sb = window.nxtClient || null;

/* ---------- DOM helpers ---------- */
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
export const safeName = n => String(n || "file").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);

/* ---------- icons (24px stroke set) ---------- */
const I = {
  home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 7l-10 6L2 7"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>',
  send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
  clip: '<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  check2: '<path d="M18 6L7 17l-5-5"/><path d="M22 10l-7.5 7.5L13 16"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  menu: '<path d="M3 12h18M3 6h18M3 18h18"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/>',
  arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  chevR: '<path d="M9 18l6-6-6-6"/>',
  dots: '<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  code: '<path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/>',
  server: '<rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><path d="M6 6h.01M6 18h.01"/>',
  db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
  zap: '<path d="M13 2L3 14h9l-1 8 10-12h-9z"/>',
  layers: '<path d="M12 2L2 7l10 5 10-5z"/><path d="M2 17l10 5 10-5M2 12l10 5 10-5"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  facebook: '<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>',
  whatsapp: '<path d="M3 21l1.65-4.9A9 9 0 1 1 8 19.4z"/><path d="M9 9.5c.5 2 2.5 4 5 5l1.2-1.2a.8.8 0 0 1 .9-.15l1.7.8c.4.2.5.6.3 1-.6 1.3-1.9 1.8-3.3 1.4-3.2-.9-5.7-3.5-6.6-6.6-.4-1.4.1-2.7 1.4-3.3.4-.2.8-.1 1 .3l.8 1.7a.8.8 0 0 1-.15.9z"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  refresh: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  reply: '<path d="M9 17l-5-5 5-5M20 18v-2a4 4 0 0 0-4-4H4"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  bolt: '<path d="M13 2L3 14h9l-1 8 10-12h-9z"/>',
  lifebuoy: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><path d="M4.93 4.93l4.24 4.24M14.83 14.83l4.24 4.24M14.83 9.17l4.24-4.24M4.93 19.07l4.24-4.24"/>'
};
export const icon = (n, s = 20) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n] || ""}</svg>`;

/* ---------- avatar ---------- */
const PALETTE = ["#4d6bff", "#e0562e", "#0f9b6a", "#a24dff", "#d6409f", "#0e8aa6", "#c27b0a", "#5b6ee1"];
const hashStr = s => { let h = 0; for (const c of String(s || "?")) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
export const initials = n => { const p = String(n || "?").trim().split(/\s+/); return ((p[0]?.[0] || "?") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase(); };
export function avatar({ name, url, size = 40, online = null, brand = false } = {}) {
  const dot = online === null ? "" : `<i class="dot ${online ? "on" : ""}"></i>`;
  if (brand) return `<span class="av brand" style="--s:${size}px"><svg viewBox="0 0 64 64" width="${size * .62}" height="${size * .62}"><path d="M16 16l32 32M48 16L16 48" stroke="#ff6a45" stroke-width="9" stroke-linecap="round"/><path d="M16 16l32 32" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".92"/></svg>${dot}</span>`;
  const inner = url ? `<img src="${esc(url)}" alt="" loading="lazy" onerror="this.remove()">` : esc(initials(name));
  return `<span class="av" style="--s:${size}px;--c:${PALETTE[hashStr(name) % PALETTE.length]}">${inner}${dot}</span>`;
}

/* ---------- time ---------- */
const D = v => (v instanceof Date ? v : new Date(v));
export const fmtTime = v => D(v).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export const fmtDate = v => D(v).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
export const dayKey = v => { const d = D(v); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export function dayLabel(v) {
  const d = D(v), diff = Math.round((startOfDay(new Date()) - startOfDay(d)) / 864e5);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return d.toLocaleDateString([], { weekday: "long" });
  return fmtDate(d);
}
export function listTime(v) {
  const d = D(v), diff = Math.round((startOfDay(new Date()) - startOfDay(d)) / 864e5);
  if (diff === 0) return fmtTime(d);
  if (diff === 1) return "Yesterday";
  if (diff < 7) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { day: "2-digit", month: "2-digit", year: "2-digit" });
}
export function relTime(v) {
  const s = Math.round((Date.now() - D(v)) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return Math.round(s / 60) + " min ago";
  if (s < 86400) return Math.round(s / 3600) + " h ago";
  if (s < 604800) return Math.round(s / 86400) + " d ago";
  return fmtDate(v);
}

/* ---------- toast / modal / lightbox ---------- */
export function toast(msg, type = "", action) {
  const box = $("#toasts"); if (!box) return;
  const el = document.createElement("div");
  el.className = "toast " + type;
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ""}`;
  if (action) el.querySelector("button").onclick = () => { action.run(); el.remove(); };
  box.appendChild(el);
  setTimeout(() => el.remove(), action ? 7000 : 4200);
}
export function modal(inner, { onClose } = {}) {
  const ov = document.createElement("div");
  ov.className = "overlay";
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${inner}</div>`;
  const close = () => { ov.remove(); document.removeEventListener("keydown", key); onClose?.(); };
  const key = e => { if (e.key === "Escape") close(); };
  ov.addEventListener("mousedown", e => { if (e.target === ov) close(); });
  document.addEventListener("keydown", key);
  document.body.appendChild(ov);
  return { el: ov.firstElementChild, close };
}
export function confirmBox(title, text, okLabel = "Confirm", danger = false) {
  return new Promise(res => {
    const m = modal(`<h3>${esc(title)}</h3><p class="muted">${esc(text)}</p><div class="sheet-actions"><button class="btn btn-ghost" data-no>Cancel</button><button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-yes>${esc(okLabel)}</button></div>`, { onClose: () => res(false) });
    m.el.querySelector("[data-no]").onclick = () => m.close();
    m.el.querySelector("[data-yes]").onclick = () => { res(true); m.el.closest(".overlay").remove(); };
  });
}
export function lightbox(src) {
  const el = document.createElement("div");
  el.className = "lightbox";
  el.innerHTML = `<button class="icon-btn" aria-label="Close">${icon("x", 22)}</button><img alt="Attachment" src="${esc(src)}">`;
  const close = () => { el.remove(); document.removeEventListener("keydown", key); };
  const key = e => { if (e.key === "Escape") close(); };
  el.onclick = close; document.addEventListener("keydown", key);
  document.body.appendChild(el);
}

/* ---------- theme (dark / light / system) ---------- */
export const getThemePref = () => { try { return localStorage.getItem("nxt-theme") || "system"; } catch { return "system"; } };
export function resolveTheme(pref = getThemePref()) {
  return pref === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : pref;
}
export function applyTheme(pref) {
  try { localStorage.setItem("nxt-theme", pref); } catch {}
  const t = resolveTheme(pref);
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "dark" ? "#0a0f1e" : "#f4f6fb");
  window.dispatchEvent(new CustomEvent("themechange", { detail: pref }));
}
export function initTheme() {
  applyTheme(getThemePref());
  matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", () => { if (getThemePref() === "system") applyTheme("system"); });
}

/* ---------- images ---------- */
export const ALLOWED_IMG = ["image/jpeg", "image/png", "image/webp"];
async function loadBitmap(file) {
  if (window.createImageBitmap) { try { return await createImageBitmap(file); } catch {} }
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); });
}
/** Validates and (when large) downsizes an image. square:true → centred square crop. */
export async function prepImage(file, { max = 1600, quality = .84, square = false, keepUnder = 1.2e6 } = {}) {
  if (!ALLOWED_IMG.includes(file.type)) throw new Error("Use a JPG, PNG or WebP image.");
  if (!square && file.size <= keepUnder) return file;
  const bmp = await loadBitmap(file);
  const w = bmp.width, h = bmp.height;
  let sx = 0, sy = 0, sw = w, sh = h, tw, th;
  if (square) { const m = Math.min(w, h); sx = (w - m) / 2; sy = (h - m) / 2; sw = sh = m; tw = th = Math.min(max, m); }
  else { const k = Math.min(1, max / Math.max(w, h)); tw = Math.round(w * k); th = Math.round(h * k); }
  const c = document.createElement("canvas"); c.width = tw; c.height = th;
  c.getContext("2d").drawImage(bmp, sx, sy, sw, sh, 0, 0, tw, th);
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", quality));
  if (!blob) throw new Error("Could not process this image.");
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
}
export async function uploadPublic(bucket, path, file, opts = {}) {
  const up = await sb.storage.from(bucket).upload(path, file, { contentType: file.type, cacheControl: "31536000", ...opts });
  if (up.error) throw up.error;
  return sb.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

/* ---------- optional-feature probes (work with or without the optional SQL upgrade) ---------- */
const probeCache = new Map();
export function probe(table, col) {
  const k = table + "." + col;
  if (!probeCache.has(k)) probeCache.set(k, sb.from(table).select(col).limit(1).then(r => !r.error, () => false));
  return probeCache.get(k);
}
export const resetProbes = () => probeCache.clear();

/* ---------- presence (online status) ---------- */
export function createPresence(me, role) {
  const online = new Map(), subs = new Set();
  const ch = sb.channel("nxt-online", { config: { presence: { key: me.id } } });
  ch.on("presence", { event: "sync" }, () => {
    online.clear();
    const st = ch.presenceState();
    for (const k in st) online.set(k, st[k][0] || {});
    subs.forEach(f => f());
  }).subscribe(async s => { if (s === "SUBSCRIBED") { try { await ch.track({ role, at: Date.now() }); } catch {} } });
  return {
    isOnline: id => online.has(id),
    onlineIds: () => [...online.keys()],
    onChange: f => { subs.add(f); return () => subs.delete(f); },
    stop: () => { try { sb.removeChannel(ch); } catch {} subs.clear(); }
  };
}

export const isCoarse = () => matchMedia("(pointer: coarse)").matches;
export const isDesktop = () => matchMedia("(min-width: 821px)").matches;
