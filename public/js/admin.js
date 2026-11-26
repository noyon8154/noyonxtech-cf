// Admin console — served only at /noyonxtech. Access is decided by profiles.role === "admin" (enforced by RLS in Supabase).
import { sb, cfg, $, $$, esc, icon, avatar, initials, fmtDate, fmtTime, relTime, toast, modal, confirmBox, prepImage, uploadPublic, initTheme, applyTheme, getThemePref, createPresence, probe, debounce, uid, safeName, dayKey, listTime } from "./core.js";
import { ChatService, ChatView, getQuickReplies, DEFAULT_QUICK } from "./chat.js";

initTheme();
const BASE = "/noyonxtech";
const app = $("#app");
const S = { user: null, profile: null, svc: null, presence: null, view: null, page: null, stats: null, feat: {} };

const LOGO = `<svg viewBox="0 0 64 64" width="32" height="32" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#0a0f1e"/><path d="M16 16l32 32M48 16L16 48" stroke="#ff6a45" stroke-width="9" stroke-linecap="round"/><path d="M16 16l32 32" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".92"/></svg>`;
const msg = (el, t, ok) => { el.textContent = t || ""; el.className = "form-msg " + (t ? (ok ? "ok" : "err") : ""); };

if (!sb) { app.innerHTML = `<div class="adm-center"><h2>Not configured</h2></div>`; throw new Error("no supabase"); }

/* ============================================================ boot / gate */
async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  S.user = session?.user || null;
  if (!S.user) return showLogin();
  const { data: p } = await sb.from("profiles").select("id,email,display_name,avatar_url,role").eq("id", S.user.id).maybeSingle();
  if (!p || p.role !== "admin") return showNotFound();
  S.profile = p;
  await startConsole();
}
function showNotFound() {
  document.title = "Page not found — NOYON X TECH";
  app.innerHTML = `<div class="adm-center"><h1 style="font-size:5rem">404</h1><h3>This page doesn't exist</h3><p class="muted">The link may be old or mistyped.</p><a class="btn btn-primary" href="/">Go home</a></div>`;
}
function showLogin() {
  document.title = "Sign in";
  app.innerHTML = `<div class="adm-center"><form class="adm-login" id="lf" novalidate><div class="logo-big">${LOGO}</div><h1>Sign in</h1><p class="muted">Authorised access only.</p>
    <div class="field"><label for="em">Email</label><input id="em" type="email" autocomplete="username" required></div>
    <div class="field"><label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" required></div>
    <div class="form-msg" id="lm" role="alert"></div><button class="btn btn-primary btn-block" id="ls">Sign in</button></form></div>`;
  $("#lf").onsubmit = async e => {
    e.preventDefault(); $("#ls").disabled = true; msg($("#lm"), "");
    const { error } = await sb.auth.signInWithPassword({ email: $("#em").value.trim(), password: $("#pw").value });
    if (error) { $("#ls").disabled = false; return msg($("#lm"), "Email or password is incorrect."); }
    location.reload();
  };
}

/* ============================================================ shell */
const NAV = [["", "Dashboard", "grid"], ["/inbox", "Inbox", "inbox"], ["/projects", "Projects", "briefcase"], ["/users", "Users", "users"], ["/settings", "Settings", "sliders"]];
async function startConsole() {
  S.feat.readAt = await probe("messages", "read_at");
  S.feat.lastSeen = await probe("profiles", "last_seen_at");
  S.feat.projV2 = await probe("projects", "sort_order");
  S.presence = createPresence(S.user, "admin");
  S.svc = new ChatService({ me: S.user, mode: "admin", presence: S.presence });
  app.innerHTML = `<div class="adm">
    <aside class="adm-side">
      <a class="adm-brand" href="${BASE}">${LOGO}<span>Console</span></a>
      <nav>${NAV.map(([h, l, i]) => `<a href="${BASE}${h}" data-nav="${h}">${icon(i, 20)}<span>${l}</span>${h === "/inbox" ? '<b class="badge hidden" id="inbBadge"></b>' : ""}</a>`).join("")}</nav>
      <div class="adm-side-foot"><a href="/" target="_blank" rel="noopener" class="adm-mini">${icon("external", 16)}<span>View site</span></a><button class="adm-mini" id="sOut">${icon("logout", 16)}<span>Sign out</span></button></div>
    </aside>
    <div class="adm-main"><header class="adm-top"><h1 id="pTitle"></h1><div class="adm-top-r"><span class="adm-online" id="onl" title="People online now"></span><button class="icon-btn" id="thm" aria-label="Theme">${icon("sun", 20)}</button><button class="icon-btn adm-out-m" id="sOut2" aria-label="Sign out">${icon("logout", 20)}</button></div></header><div id="aview" class="adm-view"></div></div></div>`;
  const out = async () => { await sb.auth.signOut(); location.href = "/"; };
  $("#sOut").onclick = $("#sOut2").onclick = out;
  $("#thm").onclick = () => { const o = ["system", "dark", "light"]; applyTheme(o[(o.indexOf(getThemePref()) + 1) % 3]); toast("Theme: " + getThemePref()); };
  S.presence.onChange(() => { const n = S.presence.onlineIds().filter(i => i !== S.user.id).length; $("#onl").innerHTML = `<i></i>${n} online`; if (S.page === "users") drawUsers(); });
  S.svc.on("unread", n => { const b = $("#inbBadge"); b.textContent = n; b.classList.toggle("hidden", !n); document.title = (n ? `(${n}) ` : "") + document.title.replace(/^\(\d+\)\s/, ""); });
  S.svc.on("notify", ({ conv, msg: m }) => { if (S.page === "inbox" && S.view?.id === conv.id) return; toast(`${conv.peer.name}: ${(m.body || "📷 Photo").slice(0, 60)}`, "", { label: "Open", run: () => go("/inbox/" + conv.id) }); });
  S.svc.on("list", debounce(() => { if (S.page === "dash") drawDash(); }, 400));
  await S.svc.init();
  render();
}

/* ============================================================ router */
const routes = [];
const route = (p, fn, name) => { const k = []; routes.push({ re: new RegExp("^" + p.replace(/:(\w+)/g, (_, n) => (k.push(n), "([^/]+)")) + "/?$"), k, fn, name }); };
function go(p, replace) { const url = BASE + (p === "/" ? "" : p); if (url !== location.pathname) history[replace ? "replaceState" : "pushState"]({}, "", url); render(); }
document.addEventListener("click", e => {
  const a = e.target.closest("a[href]"); if (!a || a.target === "_blank" || e.metaKey || e.ctrlKey || e.button) return;
  const h = a.getAttribute("href"); if (!h || !h.toLowerCase().startsWith(BASE)) return;
  e.preventDefault(); const rest = h.slice(BASE.length); go(rest || "/");
});
window.addEventListener("popstate", () => S.svc && render());

async function render() {
  const rel = location.pathname.slice(BASE.length).replace(/\/+$/, "");
  let m = null, params = {};
  for (const r of routes) { const x = rel.match(r.re); if (x) { m = r; r.k.forEach((n, i) => (params[n] = decodeURIComponent(x[i + 1]))); break; } }
  if (!m) { m = routes[0]; history.replaceState({}, "", BASE); params = {}; }
  if (m.name === "inbox" && S.page === "inbox" && S.view) { S.view.select(params.id || null); return; }
  S.view?.destroy(); S.view = null; S.page = m.name;
  $$("[data-nav]").forEach(a => { const h = a.dataset.nav; a.classList.toggle("active", h === "" ? rel === "" : rel === h || rel.startsWith(h + "/")); });
  $("#aview").classList.toggle("is-inbox", m.name === "inbox");
  const out = await m.fn({ params });
  document.title = out.title + " — Console";
  $("#pTitle").textContent = out.title;
  $("#aview").innerHTML = out.html;
  $("#aview").scrollTop = 0;
  await out.mount?.();
}

/* ============================================================ data */
async function loadStats() {
  const c = (t, f) => { let q = sb.from(t).select("id", { count: "exact", head: true }); return f ? f(q) : q; };
  const [msgTotal, projAll, projPub, openC, ms] = await Promise.all([
    c("messages"), c("projects"), c("projects", q => q.eq("published", true)), c("conversations", q => q.eq("status", "open")),
    sb.from("messages").select("sender_id,conversation_id,created_at").order("created_at", { ascending: false }).limit(10000)
  ]);
  const rows = ms.data || [], perSender = new Map(), perDay = new Map();
  for (const r of rows) {
    perSender.set(r.sender_id, (perSender.get(r.sender_id) || 0) + 1);
    const k = dayKey(r.created_at), d = perDay.get(k) || { a: 0, b: 0 };
    r.sender_id === S.user.id ? d.b++ : d.a++; perDay.set(k, d);
  }
  S.stats = { messages: msgTotal.count ?? rows.length, projects: projAll.count ?? 0, published: projPub.count ?? 0, open: openC.count ?? 0, perSender, perDay };
  return S.stats;
}
const profiles = () => [...S.svc.profiles.values()];
const nameOf = p => p.display_name || p.email || String(p.id).slice(0, 8);

/* ============================================================ dashboard */
route("", () => ({ title: "Dashboard", html: `<div class="dash" id="dash"><div class="adm-loading"><span class="spinner"></span></div></div>`, mount: drawDash }), "dash");
async function drawDash() {
  const root = $("#dash"); if (!root) return;
  const st = await loadStats(); if (S.page !== "dash") return;
  const users = profiles(), weekAgo = Date.now() - 7 * 864e5;
  const newUsers = users.filter(u => new Date(u.created_at) > weekAgo).length;
  const today = S.stats.perDay.get(dayKey(new Date())) || { a: 0, b: 0 };
  const days = [...Array(14)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - (13 - i)); const v = st.perDay.get(dayKey(d)) || { a: 0, b: 0 }; return { d, ...v }; });
  const drafts = st.projects - st.published;
  const recentConv = S.svc.convs.slice(0, 5);
  const recentUsers = [...users].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 5);
  const online = S.presence.onlineIds().filter(i => i !== S.user.id);
  root.innerHTML = `
    <div class="stat-grid">
      <a class="stat-card" href="${BASE}/users"><div class="si" style="--c:var(--cobalt)">${icon("users", 22)}</div><div><b>${users.length}</b><span>Users</span><em>${newUsers} new this week</em></div></a>
      <a class="stat-card" href="${BASE}/projects"><div class="si" style="--c:var(--accent)">${icon("briefcase", 22)}</div><div><b>${st.projects}</b><span>Projects</span><em>${st.published} published · ${drafts} draft${drafts === 1 ? "" : "s"}</em></div></a>
      <a class="stat-card" href="${BASE}/inbox"><div class="si" style="--c:#25d366">${icon("inbox", 22)}</div><div><b>${st.open}</b><span>Open conversations</span><em>${S.svc.total} unread message${S.svc.total === 1 ? "" : "s"}</em></div></a>
      <div class="stat-card"><div class="si" style="--c:var(--info)">${icon("chat", 22)}</div><div><b>${st.messages}</b><span>Total messages</span><em>${today.a + today.b} today</em></div></div>
    </div>
    <div class="dash-grid">
      <section class="card span2"><div class="card-h"><h2>Messages · last 14 days</h2><div class="legend"><span><i class="c-a"></i>From users</span><span><i class="c-b"></i>Your replies</span></div></div>${chartSVG(days)}</section>
      <section class="card"><div class="card-h"><h2>Online now</h2><span class="pill ok">${online.length}</span></div>
        ${online.length ? `<ul class="mini-list">${online.slice(0, 8).map(id => { const p = S.svc.profiles.get(id) || {}; return `<li>${avatar({ name: nameOf(p.id ? p : { id }), url: p.avatar_url, size: 34, online: true })}<span>${esc(p.id ? nameOf(p) : "Visitor")}</span></li>`; }).join("")}</ul>` : `<p class="muted pad">Nobody else is online right now.</p>`}</section>
      <section class="card span2"><div class="card-h"><h2>Recent conversations</h2><a class="link-arrow" href="${BASE}/inbox">Open inbox ${icon("arrow", 16)}</a></div>
        ${recentConv.length ? `<ul class="mini-list">${recentConv.map(c => `<li><a href="${BASE}/inbox/${c.id}" class="ml-link">${avatar({ name: c.peer.name, url: c.peer.avatar, size: 38, online: S.presence.isOnline(c.peer.id) })}<span class="ml-t"><strong>${esc(c.peer.name)}</strong><small>${esc(c.last ? (c.last.body || "📷 Photo") : "No messages yet")}</small></span><time>${c.last ? listTime(c.lastAt) : ""}</time>${c.unread ? `<b class="badge">${c.unread}</b>` : ""}</a></li>`).join("")}</ul>` : `<p class="muted pad">No conversations yet.</p>`}</section>
      <section class="card"><div class="card-h"><h2>New users</h2><a class="link-arrow" href="${BASE}/users">All ${icon("arrow", 16)}</a></div>
        <ul class="mini-list">${recentUsers.map(u => `<li>${avatar({ name: nameOf(u), url: u.avatar_url, size: 34 })}<span class="ml-t"><strong>${esc(nameOf(u))}</strong><small>${fmtDate(u.created_at)}</small></span></li>`).join("") || '<li class="muted pad">No users yet.</li>'}</ul></section>
      <section class="card span3"><div class="card-h"><h2>Quick actions</h2></div><div class="qa"><button class="btn btn-primary" id="qaNew">${icon("plus", 18)}New project</button><a class="btn btn-soft" href="${BASE}/inbox">${icon("inbox", 18)}Reply to messages</a><a class="btn btn-soft" href="${BASE}/users">${icon("users", 18)}Manage users</a><a class="btn btn-ghost" href="/" target="_blank" rel="noopener">${icon("external", 18)}View website</a></div></section>
    </div>`;
  $("#qaNew").onclick = () => { go("/projects"); setTimeout(() => projectForm(null), 150); };
}
function chartSVG(days) {
  const W = 700, H = 230, L = 30, R = 8, T = 12, B = 28, iw = W - L - R, ih = H - T - B;
  const max = Math.max(4, ...days.map(d => d.a + d.b)), step = Math.ceil(max / 4), top = step * 4, bw = iw / days.length;
  const y = v => T + ih - (v / top) * ih;
  let g = "";
  for (let i = 0; i <= 4; i++) { const v = i * step; g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="ax">${v}</text>`; }
  const bars = days.map((d, i) => {
    const x = L + i * bw + bw * .18, w = bw * .64, hb = (d.b / top) * ih, ha = (d.a / top) * ih;
    const lab = i % 2 === 0 || days.length < 8 ? `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle" class="ax">${d.d.getDate()}/${d.d.getMonth() + 1}</text>` : "";
    return `<g><title>${d.d.toDateString()}: ${d.a} from users, ${d.b} replies</title>
      <rect x="${x}" y="${y(d.b)}" width="${w}" height="${Math.max(hb, 0)}" rx="3" class="c-b"/>
      <rect x="${x}" y="${y(d.a + d.b)}" width="${w}" height="${Math.max(ha, 0)}" rx="3" class="c-a"/>${lab}</g>`;
  }).join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Messages per day for the last 14 days">${g}${bars}</svg>`;
}

/* ============================================================ inbox */
route("/inbox", inboxPage, "inbox");
route("/inbox/:id", inboxPage, "inbox");
function inboxPage({ params }) {
  return {
    title: "Inbox", html: `<div class="inbox-wrap" id="inboxRoot"></div>`,
    async mount() {
      S.view = new ChatView({
        root: $("#inboxRoot"), svc: S.svc, presence: S.presence,
        navigate: (id, replace) => go(id ? "/inbox/" + id : "/inbox", replace), onInfo: infoModal
      });
      await S.view.select(params.id || null);
    }
  };
}
function infoModal(c) {
  const p = S.svc.profiles.get(c.user_id) || {};
  const n = S.stats?.perSender.get(c.user_id);
  const m = modal(`<div style="display:grid;justify-items:center;gap:.6rem;text-align:center;margin-bottom:1rem">${avatar({ name: c.peer.name, url: c.peer.avatar, size: 84, online: S.presence.isOnline(c.user_id) })}<h3>${esc(c.peer.name)}</h3><span class="muted">${esc(p.email || "")}</span></div>
    <div class="kv"><div><span>Status</span><strong>${S.presence.isOnline(c.user_id) ? "Online" : p.last_seen_at ? "Last seen " + relTime(p.last_seen_at) : "Offline"}</strong></div><div><span>Joined</span><strong>${p.created_at ? fmtDate(p.created_at) : "—"}</strong></div><div><span>Conversation</span><strong>${c.status === "open" ? "Open" : "Closed"} · started ${fmtDate(c.created_at)}</strong></div>${n !== undefined ? `<div><span>Messages sent</span><strong>${n}</strong></div>` : ""}<div><span>User ID</span><strong style="font-family:var(--mono);font-size:.78rem">${esc(c.user_id)}</strong></div></div>
    <div class="sheet-actions">${p.email ? `<button class="btn btn-ghost" data-copy>${icon("copy", 16)}Copy email</button><a class="btn btn-soft" href="mailto:${esc(p.email)}">${icon("mail", 16)}Email</a>` : ""}<button class="btn btn-primary" data-x>Done</button></div>`);
  m.el.querySelector("[data-x]").onclick = m.close;
  m.el.querySelector("[data-copy]")?.addEventListener("click", () => { navigator.clipboard?.writeText(p.email); toast("Email copied", "ok"); });
}

/* ============================================================ users */
let uq = "", urole = "", usort = "new";
route("/users", () => ({
  title: "Users",
  html: `<div class="page-pad"><div class="toolbar-a"><div class="search">${icon("search", 18)}<input id="uq" type="search" placeholder="Search name or email" value="${esc(uq)}"></div>
    <select id="urole" aria-label="Role"><option value="">All roles</option><option value="user">Users</option><option value="admin">Admins</option></select>
    <select id="usort" aria-label="Sort"><option value="new">Newest</option><option value="old">Oldest</option><option value="name">Name A–Z</option><option value="msgs">Most messages</option><option value="online">Online first</option></select>
    <button class="btn btn-soft btn-sm" id="uexp">${icon("download", 16)}Export CSV</button></div>
    <div class="note">Roles are managed in Supabase and are read-only here, so the admin account can never be changed by mistake.</div>
    <div class="rows" id="urows"></div></div>`,
  async mount() {
    if (!S.stats) await loadStats();
    $("#urole").value = urole; $("#usort").value = usort;
    $("#uq").oninput = debounce(e => { uq = e.target.value.trim().toLowerCase(); drawUsers(); }, 120);
    $("#urole").onchange = e => { urole = e.target.value; drawUsers(); };
    $("#usort").onchange = e => { usort = e.target.value; drawUsers(); };
    $("#uexp").onclick = exportUsers;
    drawUsers();
  }
}), "users");
function drawUsers() {
  const box = $("#urows"); if (!box) return;
  const cnt = id => S.stats?.perSender.get(id) || 0;
  let list = profiles().filter(u => (!urole || u.role === urole) && (!uq || [u.email, u.display_name].join(" ").toLowerCase().includes(uq)));
  const on = u => S.presence.isOnline(u.id) ? 1 : 0;
  list.sort({ new: (a, b) => new Date(b.created_at) - new Date(a.created_at), old: (a, b) => new Date(a.created_at) - new Date(b.created_at), name: (a, b) => nameOf(a).localeCompare(nameOf(b)), msgs: (a, b) => cnt(b.id) - cnt(a.id), online: (a, b) => on(b) - on(a) }[usort]);
  box.innerHTML = `<div class="row head"><span>User</span><span class="c-m">Status</span><span class="c-m">Role</span><span class="c-m">Joined</span><span class="c-m">Messages</span><span></span></div>` +
    (list.map(u => {
      const conv = S.svc.convs.find(c => c.user_id === u.id);
      return `<div class="row" data-u="${esc(u.id)}"><span class="u-id">${avatar({ name: nameOf(u), url: u.avatar_url, size: 40, online: S.presence.isOnline(u.id) })}<span class="ml-t"><strong>${esc(nameOf(u))}</strong><small>${esc(u.email || "")}</small></span></span>
        <span class="c-m">${S.presence.isOnline(u.id) ? '<span class="pill ok">Online</span>' : `<span class="pill off">${u.last_seen_at ? relTime(u.last_seen_at) : "Offline"}</span>`}</span>
        <span class="c-m"><span class="pill ${u.role === "admin" ? "accent" : "off"}">${esc(u.role)}</span></span><span class="c-m muted">${fmtDate(u.created_at)}</span><span class="c-m">${cnt(u.id)}</span>
        <span class="row-act">${conv ? `<a class="btn btn-soft btn-sm" href="${BASE}/inbox/${conv.id}">${icon("chat", 15)}Chat</a>` : ""}<button class="btn btn-ghost btn-sm" data-d="${esc(u.id)}">Details</button></span></div>`;
    }).join("") || `<div class="empty"><h3>No users found</h3><p>Try a different search or filter.</p></div>`);
  $$("[data-d]", box).forEach(b => b.onclick = () => userModal(S.svc.profiles.get(b.dataset.d)));
}
function userModal(u) {
  const conv = S.svc.convs.find(c => c.user_id === u.id);
  const m = modal(`<div style="display:grid;justify-items:center;gap:.5rem;text-align:center;margin-bottom:1rem">${avatar({ name: nameOf(u), url: u.avatar_url, size: 84, online: S.presence.isOnline(u.id) })}<h3>${esc(nameOf(u))}</h3><span class="muted">${esc(u.email || "")}</span></div>
    <div class="kv"><div><span>Role</span><strong>${esc(u.role)}</strong></div><div><span>Joined</span><strong>${fmtDate(u.created_at)}</strong></div><div><span>Status</span><strong>${S.presence.isOnline(u.id) ? "Online" : u.last_seen_at ? "Last seen " + relTime(u.last_seen_at) : "Offline"}</strong></div><div><span>Messages sent</span><strong>${S.stats?.perSender.get(u.id) || 0}</strong></div><div><span>Conversation</span><strong>${conv ? (conv.status === "open" ? "Open" : "Closed") : "None yet"}</strong></div><div><span>User ID</span><strong style="font-family:var(--mono);font-size:.78rem">${esc(u.id)}</strong></div></div>
    <div class="sheet-actions"><button class="btn btn-ghost" data-copy>${icon("copy", 16)}Copy email</button>${conv ? `<a class="btn btn-primary" href="${BASE}/inbox/${conv.id}" data-x>${icon("chat", 16)}Open chat</a>` : `<button class="btn btn-primary" data-x>Close</button>`}</div>`);
  m.el.querySelectorAll("[data-x]").forEach(b => b.addEventListener("click", m.close));
  m.el.querySelector("[data-copy]").onclick = () => { navigator.clipboard?.writeText(u.email || ""); toast("Email copied", "ok"); };
}
function exportUsers() {
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [["Name", "Email", "Role", "Joined", "Messages sent"], ...profiles().map(u => [u.display_name || "", u.email || "", u.role, u.created_at, S.stats?.perSender.get(u.id) || 0])];
  const blob = new Blob(["﻿" + rows.map(r => r.map(q).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "noyonxtech-users.csv" }); a.click(); URL.revokeObjectURL(a.href);
}

/* ============================================================ projects */
let projects = [], pq = "", pstat = "";
route("/projects", () => ({
  title: "Projects",
  html: `<div class="page-pad"><div class="toolbar-a"><div class="search">${icon("search", 18)}<input id="pq" type="search" placeholder="Search projects" value="${esc(pq)}"></div>
    <select id="pstat" aria-label="Status"><option value="">All</option><option value="pub">Published</option><option value="draft">Drafts</option></select>
    <button class="btn btn-primary" id="pnew">${icon("plus", 18)}New project</button></div>
    ${S.feat.projV2 ? "" : `<div class="note">Optional fields (category, featured, order) will appear after you run <code>supabase/optional_v2_upgrade.sql</code>.</div>`}
    <div class="rows proj" id="prows"><div class="adm-loading"><span class="spinner"></span></div></div></div>`,
  async mount() {
    $("#pstat").value = pstat;
    $("#pq").oninput = debounce(e => { pq = e.target.value.trim().toLowerCase(); drawProjects(); }, 120);
    $("#pstat").onchange = e => { pstat = e.target.value; drawProjects(); };
    $("#pnew").onclick = () => projectForm(null);
    await loadProjects();
  }
}), "projects");
async function loadProjects() {
  let q = sb.from("projects").select("*");
  q = S.feat.projV2 ? q.order("sort_order", { ascending: true }).order("created_at", { ascending: false }) : q.order("created_at", { ascending: false });
  const { data, error } = await q;
  if (error) { $("#prows").innerHTML = `<div class="empty"><h3>Could not load projects</h3><p>${esc(error.message)}</p></div>`; return; }
  projects = data || []; drawProjects();
}
function drawProjects() {
  const box = $("#prows"); if (!box) return;
  const list = projects.filter(p => (!pstat || (pstat === "pub") === !!p.published) && (!pq || [p.title, p.description, ...(p.technologies || [])].join(" ").toLowerCase().includes(pq)));
  box.innerHTML = list.map(p => `<div class="row proj-row" data-p="${esc(p.id)}">
    <span class="p-thumb">${p.image_url ? `<img src="${esc(p.image_url)}" alt="" loading="lazy">` : esc(initials(p.title))}</span>
    <span class="ml-t"><strong>${esc(p.title)} ${p.featured ? `<span class="pill accent">Featured</span>` : ""}</strong><small>${esc((p.technologies || []).join(" · ") || "No technologies")}</small></span>
    <span class="c-m muted">${fmtDate(p.created_at)}</span>
    <label class="switch c-s" title="Published"><input type="checkbox" data-pub="${esc(p.id)}" ${p.published ? "checked" : ""}><span class="sr">Published</span></label>
    <span class="row-act"><button class="icon-btn" data-edit="${esc(p.id)}" aria-label="Edit">${icon("edit", 18)}</button><button class="icon-btn" data-dup="${esc(p.id)}" aria-label="Duplicate">${icon("copy", 18)}</button><button class="icon-btn" data-del="${esc(p.id)}" aria-label="Delete" style="color:var(--danger)">${icon("trash", 18)}</button></span></div>`).join("")
    || `<div class="empty"><h3>${projects.length ? "No projects match" : "No projects yet"}</h3><p>${projects.length ? "Try another search." : "Create your first project to show it on the website."}</p>${projects.length ? "" : `<button class="btn btn-primary" id="pnew2">New project</button>`}</div>`;
  $("#pnew2")?.addEventListener("click", () => projectForm(null));
  const get = id => projects.find(p => p.id === id);
  $$("[data-edit]", box).forEach(b => b.onclick = () => projectForm(get(b.dataset.edit)));
  $$("[data-dup]", box).forEach(b => b.onclick = async () => {
    const p = get(b.dataset.dup), { id, created_at, updated_at, ...rest } = p;
    const { error } = await sb.from("projects").insert({ ...rest, title: p.title + " (copy)", published: false });
    error ? toast(error.message, "err") : (toast("Project duplicated as draft", "ok"), loadProjects());
  });
  $$("[data-del]", box).forEach(b => b.onclick = async () => {
    const p = get(b.dataset.del);
    if (!await confirmBox("Delete this project?", `"${p.title}" will be removed from the website. This cannot be undone.`, "Delete", true)) return;
    const { error } = await sb.from("projects").delete().eq("id", p.id);
    if (error) return toast(error.message, "err");
    await removeImage(p.image_url); toast("Project deleted", "ok"); loadProjects();
  });
  $$("[data-pub]", box).forEach(c => c.onchange = async () => {
    const { error } = await sb.from("projects").update({ published: c.checked, updated_at: new Date().toISOString() }).eq("id", c.dataset.pub);
    if (error) { c.checked = !c.checked; return toast(error.message, "err"); }
    get(c.dataset.pub).published = c.checked; toast(c.checked ? "Published" : "Moved to drafts", "ok");
  });
}
const imgPath = url => { const m = String(url || "").match(/\/project-images\/([^?]+)/); return m ? decodeURIComponent(m[1]) : null; };
async function removeImage(url) { const p = imgPath(url); if (p) try { await sb.storage.from("project-images").remove([p]); } catch {} }
const fixUrl = v => { v = (v || "").trim(); return v ? (/^https?:\/\//i.test(v) ? v : "https://" + v) : null; };

function projectForm(p) {
  const v2 = S.feat.projV2; let file = null, removeImg = false;
  const host = document.createElement("div"); host.className = "slide-ov";
  host.innerHTML = `<form class="slide" novalidate><div class="slide-h"><h2>${p ? "Edit project" : "New project"}</h2><button type="button" class="icon-btn" data-x aria-label="Close">${icon("x", 22)}</button></div>
    <div class="slide-b">
    <div class="field"><label for="fT">Title *</label><input id="fT" maxlength="120" value="${esc(p?.title || "")}" required></div>
    <div class="field"><label for="fD">Description</label><textarea id="fD" rows="5">${esc(p?.description || "")}</textarea></div>
    <div class="field"><label for="fTech">Technologies</label><input id="fTech" value="${esc((p?.technologies || []).join(", "))}" placeholder="HTML, CSS, Node.js"><div class="tags" id="fChips" style="margin-top:.3rem"></div><small>Separate with commas.</small></div>
    <div class="field-row"><div class="field"><label for="fL">Live URL</label><input id="fL" value="${esc(p?.live_url || "")}" placeholder="https://"></div><div class="field"><label for="fG">GitHub URL</label><input id="fG" value="${esc(p?.github_url || "")}" placeholder="https://github.com/…"></div></div>
    ${v2 ? `<div class="field-row"><div class="field"><label for="fC">Category</label><input id="fC" value="${esc(p?.category || "")}" placeholder="Website, API, App…"></div><div class="field"><label for="fO">Order (lower shows first)</label><input id="fO" type="number" value="${p?.sort_order ?? 0}"></div></div><label class="switch" style="margin-bottom:1rem"><input type="checkbox" id="fF" ${p?.featured ? "checked" : ""}>Featured project</label>` : ""}
    <div class="field"><span>Cover image</span><div class="img-pick"><div class="img-prev" id="fPrev">${p?.image_url ? `<img src="${esc(p.image_url)}" alt="">` : icon("image", 28)}</div><div class="cta-row"><label class="btn btn-soft btn-sm" style="cursor:pointer">${icon("upload", 16)}Choose image<input type="file" id="fI" accept="image/png,image/jpeg,image/webp" hidden></label><button type="button" class="btn btn-ghost btn-sm" id="fRm">Remove</button></div></div></div>
    <label class="switch"><input type="checkbox" id="fP" ${p?.published ? "checked" : ""}>Published on website</label>
    <div class="form-msg" id="fM" role="alert" style="margin-top:1rem"></div></div>
    <div class="slide-f"><button type="button" class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" id="fS">${p ? "Save changes" : "Create project"}</button></div></form>`;
  document.body.appendChild(host);
  const close = () => host.remove();
  host.addEventListener("mousedown", e => { if (e.target === host) close(); });
  host.querySelectorAll("[data-x]").forEach(b => (b.onclick = close));
  const chips = () => ($("#fChips", host).innerHTML = $("#fTech", host).value.split(",").map(x => x.trim()).filter(Boolean).map(t => `<span class="tag">${esc(t)}</span>`).join(""));
  $("#fTech", host).oninput = chips; chips();
  $("#fI", host).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { file = await prepImage(f, { max: 1600 }); if (file.size > 5 * 1024 * 1024) throw new Error("Image must be 5 MB or smaller."); removeImg = false; $("#fPrev", host).innerHTML = `<img src="${URL.createObjectURL(file)}" alt="">`; }
    catch (err) { file = null; msg($("#fM", host), err.message); }
  };
  $("#fRm", host).onclick = () => { file = null; removeImg = true; $("#fPrev", host).innerHTML = icon("image", 28); };
  host.querySelector("form").onsubmit = async e => {
    e.preventDefault(); const m = $("#fM", host), btn = $("#fS", host);
    const title = $("#fT", host).value.trim(); if (!title) return msg(m, "Enter a project title.");
    btn.disabled = true; msg(m, "");
    try {
      const payload = {
        title, description: $("#fD", host).value.trim(), technologies: $("#fTech", host).value.split(",").map(x => x.trim()).filter(Boolean),
        live_url: fixUrl($("#fL", host).value), github_url: fixUrl($("#fG", host).value), published: $("#fP", host).checked, updated_at: new Date().toISOString()
      };
      if (v2) { payload.category = $("#fC", host).value.trim() || null; payload.sort_order = parseInt($("#fO", host).value, 10) || 0; payload.featured = $("#fF", host).checked; }
      let oldToRemove = null;
      if (file) { payload.image_url = await uploadPublic("project-images", `projects/${uid()}-${safeName(file.name)}`, file); oldToRemove = p?.image_url; }
      else if (removeImg && p?.image_url) { payload.image_url = null; oldToRemove = p.image_url; }
      const r = p ? await sb.from("projects").update(payload).eq("id", p.id) : await sb.from("projects").insert(payload);
      if (r.error) throw r.error;
      if (oldToRemove) removeImage(oldToRemove);
      toast(p ? "Project saved" : "Project created", "ok"); close(); loadProjects();
    } catch (err) { msg(m, err.message || "Could not save the project."); btn.disabled = false; }
  };
  $("#fT", host).focus();
}

/* ============================================================ settings */
route("/settings", () => {
  const cur = getThemePref();
  const flag = (ok, label, hint) => `<div class="flag"><span class="pill ${ok ? "ok" : "off"}">${ok ? "Active" : "Not installed"}</span><div><strong>${label}</strong><small>${hint}</small></div></div>`;
  return {
    title: "Settings",
    html: `<div class="page-pad settings">
    <section class="card"><div class="card-h"><h2>Account</h2></div><div class="kv pad"><div><span>Signed in as</span><strong>${esc(S.user.email)}</strong></div><div><span>Role</span><strong>${esc(S.profile.role)}</strong></div><div><span>Realtime</span><strong id="sRt">${esc(S.svc.realtime)}</strong></div></div></section>
    <section class="card"><div class="card-h"><h2>Appearance</h2></div><div class="pad"><div class="seg" id="sTheme">${[["dark", "Dark", "moon"], ["light", "Light", "sun"], ["system", "System", "monitor"]].map(([k, l, i]) => `<button class="${cur === k ? "on" : ""}" data-t="${k}">${icon(i, 16)}${l}</button>`).join("")}</div></div></section>
    <section class="card"><div class="card-h"><h2>Change password</h2></div><form class="pad" id="pwf" style="max-width:420px"><div class="field"><label for="p0">Current password</label><input id="p0" type="password" autocomplete="current-password"></div><div class="field"><label for="p1">New password</label><input id="p1" type="password" autocomplete="new-password"></div><div class="field"><label for="p2">Confirm new password</label><input id="p2" type="password" autocomplete="new-password"></div><div class="form-msg" id="pm" role="alert"></div><button class="btn btn-primary">Update password</button></form></section>
    <section class="card"><div class="card-h"><h2>Quick replies</h2></div><div class="pad"><p class="muted" style="margin-bottom:.8rem">One reply per line. They appear in the inbox under the ⚡ button.</p><textarea id="qr" rows="6" class="input" style="width:100%">${esc(getQuickReplies().join("\n"))}</textarea><div class="cta-row" style="margin-top:.8rem"><button class="btn btn-primary btn-sm" id="qrS">Save replies</button><button class="btn btn-ghost btn-sm" id="qrR">Reset to default</button></div></div></section>
    <section class="card"><div class="card-h"><h2>Optional upgrade status</h2></div><div class="pad flags">${flag(S.feat.readAt, "Read receipts", "Blue double-tick when the user has read your reply")}${flag(S.feat.lastSeen, "Last seen", "Shows when users were last online")}${flag(S.feat.projV2, "Project extras", "Category, featured flag and ordering")}${S.feat.readAt && S.feat.lastSeen && S.feat.projV2 ? "" : `<p class="muted" style="margin-top:.6rem">Everything else works without it. To enable these, run <code>supabase/optional_v2_upgrade.sql</code> in the Supabase SQL Editor.</p>`}</div></section>
    </div>`,
    mount() {
      $("#sTheme").onclick = e => { const b = e.target.closest("[data-t]"); if (!b) return; applyTheme(b.dataset.t); $$("#sTheme button").forEach(x => x.classList.toggle("on", x === b)); };
      $("#qrS").onclick = () => { const v = $("#qr").value.split("\n").map(x => x.trim()).filter(Boolean); try { localStorage.setItem("nxt-quick", JSON.stringify(v.length ? v : DEFAULT_QUICK)); } catch {} toast("Quick replies saved", "ok"); };
      $("#qrR").onclick = () => { try { localStorage.removeItem("nxt-quick"); } catch {} $("#qr").value = DEFAULT_QUICK.join("\n"); toast("Reset to default", "ok"); };
      $("#pwf").onsubmit = async e => {
        e.preventDefault(); const m = $("#pm"), a = $("#p1").value;
        if (a.length < 8) return msg(m, "Use at least 8 characters.");
        if (a !== $("#p2").value) return msg(m, "Passwords do not match.");
        const chk = await sb.auth.signInWithPassword({ email: S.user.email, password: $("#p0").value });
        if (chk.error) return msg(m, "Current password is incorrect.");
        const { error } = await sb.auth.updateUser({ password: a });
        if (error) return msg(m, error.message);
        $("#pwf").reset(); msg(m, "Password updated.", true); toast("Password updated", "ok");
      };
    }
  };
}, "settings");

boot();
