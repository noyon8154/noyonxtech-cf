import { sb, cfg, SITE, waLink, $, $$, esc, icon, avatar, initials, fmtDate, toast, modal, confirmBox, prepImage, uploadPublic, initTheme, applyTheme, getThemePref, resolveTheme, createPresence, probe, debounce } from "./core.js";
import { ChatService, ChatView } from "./chat.js";

initTheme();
const app = $("#app");
const state = { user: null, profile: null, svc: null, svcReady: null, presence: null, chatView: null, page: null, recovery: false, seenTimer: null };

if (!sb) {
  app.innerHTML = `<div class="chat-need"><h2>Site is not configured</h2><p class="muted">Check <code>public/config.js</code> and your internet connection.</p></div>`;
  throw new Error("Backend not configured");
}

/* ============================================================ shell */
const NAV = [["/", "Home", "home"], ["/about", "About", "user"], ["/services", "Services", "layers"], ["/workhistory", "Work History", "briefcase"], ["/contact", "Contact", "mail"]];
const LOGO = `<svg viewBox="0 0 64 64" width="34" height="34" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#0a0f1e"/><path d="M16 16l32 32M48 16L16 48" stroke="#ff6a45" stroke-width="9" stroke-linecap="round"/><path d="M16 16l32 32" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".92"/></svg>`;

function shell() {
  app.innerHTML = `
  <header class="hdr"><div class="wrap hdr-in">
    <a class="logo" href="/" aria-label="NOYON X TECH home">${LOGO}<span>NOYON<b>X</b>TECH</span></a>
    <nav class="nav" aria-label="Main">${NAV.map(([h, l]) => `<a href="${h}" data-nav="${h}">${l}</a>`).join("")}</nav>
    <div class="hdr-actions" id="hdrActions"></div>
  </div></header>
  <main id="view" tabindex="-1"></main>
  <footer class="ftr" id="footer"></footer>
  <a class="wa-fab" href="${waLink()}" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">${icon("whatsapp", 28)}</a>
  <div id="drawerHost"></div>`;
  renderHeader(); renderFooter();
}

function themeIcon() { const p = getThemePref(); return p === "system" ? "monitor" : p === "dark" ? "moon" : "sun"; }

function renderHeader() {
  const u = state.user, p = state.profile;
  const name = p?.display_name || u?.user_metadata?.display_name || u?.email?.split("@")[0] || "Account";
  const unread = state.svc?.total || 0;
  $("#hdrActions").innerHTML = `
    <button class="icon-btn" id="themeBtn" aria-label="Change theme" title="Theme: ${getThemePref()}">${icon(themeIcon(), 20)}</button>
    <a class="btn btn-soft btn-sm hide-m" href="/chat" id="chatBtn">${icon("chat", 18)}Chat<b class="badge ${unread ? "" : "hidden"}" id="chatBadge">${unread || ""}</b></a>
    ${u ? `<div class="umenu hide-m"><button class="umenu-btn" id="umBtn" aria-haspopup="menu">${avatar({ name, url: p?.avatar_url, size: 34 })}<span class="n">${esc(name)}</span></button></div>`
      : `<a class="btn btn-ghost btn-sm hide-m" href="/login">Log in</a><a class="btn btn-primary btn-sm hide-m" href="/signup">Sign up</a>`}
    <button class="icon-btn burger" id="burger" aria-label="Open menu">${icon("menu", 24)}</button>`;
  $("#themeBtn").onclick = () => { const order = ["system", "dark", "light"]; applyTheme(order[(order.indexOf(getThemePref()) + 1) % 3]); toast("Theme: " + getThemePref()); renderHeader(); };
  $("#burger").onclick = openDrawer;
  $("#umBtn")?.addEventListener("click", e => { e.stopPropagation(); toggleUserMenu(name); });
  markActive();
}
function toggleUserMenu(name) {
  const ex = $(".umenu-pop"); if (ex) return ex.remove();
  const pop = document.createElement("div"); pop.className = "umenu-pop"; pop.setAttribute("role", "menu");
  pop.innerHTML = `<div class="who"><strong>${esc(name)}</strong><small>${esc(state.user.email)}</small></div>
    <a href="/profile">${icon("user", 18)}Profile</a><a href="/chat">${icon("chat", 18)}Chat</a><a href="/profile/edit">${icon("edit", 18)}Edit profile</a><a href="/profile/appearance">${icon("sun", 18)}Appearance</a>
    <button data-out>${icon("logout", 18)}Sign out</button>`;
  $(".umenu").appendChild(pop);
  pop.querySelector("[data-out]").onclick = signOut;
  const close = e => { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener("click", close); } };
  pop.addEventListener("click", e => { if (e.target.closest("a")) pop.remove(); });
  setTimeout(() => document.addEventListener("click", close), 0);
}
function openDrawer() {
  const host = $("#drawerHost"), u = state.user;
  host.innerHTML = `<div class="drawer"><div class="drawer-panel">
    <div class="drawer-top"><a class="logo" href="/">${LOGO}<span>NOYON<b>X</b>TECH</span></a><button class="icon-btn" data-close aria-label="Close menu">${icon("x", 22)}</button></div>
    ${NAV.map(([h, l, i]) => `<a href="${h}" data-nav="${h}">${icon(i, 20)}${l}</a>`).join("")}
    <div class="drawer-sep"></div>
    <a href="/chat" data-nav="/chat">${icon("chat", 20)}Chat${state.svc?.total ? ` <b class="badge">${state.svc.total}</b>` : ""}</a>
    ${u ? `<a href="/profile" data-nav="/profile">${icon("user", 20)}Profile</a><a href="/profile/edit">${icon("edit", 20)}Edit profile</a><a href="/profile/password">${icon("lock", 20)}Change password</a><a href="/profile/appearance">${icon("sun", 20)}Appearance</a><a href="#" data-out>${icon("logout", 20)}Sign out</a>`
      : `<a href="/login" data-nav="/login">${icon("user", 20)}Log in</a><a href="/signup">${icon("plus", 20)}Create account</a>`}
    <div class="drawer-sep"></div>
    <a href="${waLink()}" target="_blank" rel="noopener">${icon("whatsapp", 20)}WhatsApp ${SITE.phone}</a>
    <a href="${SITE.facebook}" target="_blank" rel="noopener">${icon("facebook", 20)}Facebook</a>
  </div></div>`;
  const close = () => (host.innerHTML = "");
  host.querySelector(".drawer").addEventListener("click", e => { if (e.target.classList.contains("drawer") || e.target.closest("[data-close]") || e.target.closest("a[href^='/']")) close(); });
  host.querySelector("[data-out]")?.addEventListener("click", e => { e.preventDefault(); close(); signOut(); });
  markActive();
}
function renderFooter() {
  const u = state.user;
  $("#footer").innerHTML = `<div class="wrap"><div class="ftr-grid">
    <div><a class="logo" href="/">${LOGO}<span>NOYON<b>X</b>TECH</span></a><p class="muted" style="margin-top:1rem;max-width:34ch">Websites, web apps, APIs and mobile apps — built from front end to back end.</p></div>
    <div><h4>Pages</h4><ul>${NAV.map(([h, l]) => `<li><a href="${h}">${l}</a></li>`).join("")}</ul></div>
    <div><h4>Account</h4><ul><li><a href="/chat">Chat</a></li>${u ? `<li><a href="/profile">Profile</a></li><li><a href="/profile/edit">Edit profile</a></li><li><a href="/profile/appearance">Appearance</a></li>` : `<li><a href="/login">Log in</a></li><li><a href="/signup">Sign up</a></li>`}</ul></div>
    <div><h4>Contact</h4><ul><li><a href="${waLink()}" target="_blank" rel="noopener">WhatsApp · ${SITE.phone}</a></li><li><a href="${SITE.facebook}" target="_blank" rel="noopener">${SITE.facebookLabel}</a></li></ul></div>
  </div><div class="ftr-bot"><span>© ${new Date().getFullYear()} NOYON X TECH. All rights reserved.</span><span>Web · Apps · APIs</span></div></div>`;
}
function markActive() {
  const path = location.pathname;
  $$("[data-nav]").forEach(a => {
    const h = a.dataset.nav;
    a.classList.toggle("active", h === "/" ? path === "/" : path === h || path.startsWith(h + "/"));
  });
  const cb = $("#chatBadge"), n = state.svc?.total || 0;
  if (cb) { cb.textContent = n || ""; cb.classList.toggle("hidden", !n); }
  document.title = (n ? `(${n}) ` : "") + document.title.replace(/^\(\d+\)\s/, "");
}

/* ============================================================ auth / session */
async function loadProfile() {
  const u = state.user; if (!u) { state.profile = null; return; }
  const { data } = await sb.from("profiles").select("id,email,display_name,avatar_url,created_at,role").eq("id", u.id).maybeSingle();
  state.profile = data || { id: u.id, email: u.email, display_name: u.user_metadata?.display_name || "", created_at: u.created_at };
}
async function setUser(u) {
  const prev = state.user?.id;
  state.user = u;
  if (u?.id === prev && state.profile) return;
  if (!u) { stopRealtime(); state.profile = null; return; }
  await loadProfile();
  startRealtime();
}
function startRealtime() {
  stopRealtime();
  const me = state.user;
  state.presence = createPresence(me, "user");
  const svc = new ChatService({ me, mode: "user", presence: state.presence });
  state.svc = svc;
  state.svcReady = svc.init().catch(err => { console.error(err); svc.failed = err; });
  svc.on("unread", () => { markActive(); });
  svc.on("notify", ({ conv, msg }) => {
    const onThis = location.pathname === "/chat/" + conv.id && !document.hidden;
    if (onThis) return;
    toast("New message: " + (msg.body || "📷 Photo").slice(0, 70), "", { label: "Open", run: () => go("/chat/" + conv.id) });
  });
  probe("profiles", "last_seen_at").then(ok => {
    if (!ok) return;
    const ping = () => { if (!document.hidden && state.user) sb.from("profiles").update({ last_seen_at: new Date().toISOString() }).eq("id", state.user.id).then(() => {}); };
    ping(); state.seenTimer = setInterval(ping, 60000);
  });
}
function stopRealtime() {
  clearInterval(state.seenTimer);
  state.svc?.destroy(); state.presence?.stop();
  state.svc = null; state.presence = null; state.svcReady = null;
}
async function signOut() {
  await sb.auth.signOut();
  toast("Signed out", "ok");
}
async function initAuth() {
  const { data: { session } } = await sb.auth.getSession();
  await setUser(session?.user || null);
  sb.auth.onAuthStateChange((ev, s) => {
    setTimeout(async () => {
      if (ev === "PASSWORD_RECOVERY") { state.recovery = true; await setUser(s?.user || null); renderHeader(); renderFooter(); go("/profile/password", true); return; }
      const u = s?.user || null;
      if ((u?.id || null) !== (state.user?.id || null)) {
        await setUser(u); renderHeader(); renderFooter();
        if (!u && /^\/(chat|profile)/.test(location.pathname)) go("/", true);
      } else if (ev === "USER_UPDATED") { state.user = u; await loadProfile(); renderHeader(); }
    }, 0);
  });
}

/* ============================================================ router */
const routes = [];
const route = (pattern, fn, opts = {}) => {
  const keys = []; const re = new RegExp("^" + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "/?$");
  routes.push({ re, keys, fn, ...opts });
};
export function go(path, replace = false) {
  if (path === location.pathname + location.search) return render();
  history[replace ? "replaceState" : "pushState"]({}, "", path);
  return render();
}
document.addEventListener("click", e => {
  const a = e.target.closest("a[href]");
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || a.target === "_blank" || a.hasAttribute("download")) return;
  const href = a.getAttribute("href");
  if (!href || !href.startsWith("/") || href.startsWith("//") || /^\/noyonxtech/i.test(href)) return;
  e.preventDefault(); go(href);
});
window.addEventListener("popstate", render);

let renderToken = 0;
async function render() {
  const token = ++renderToken;
  const path = location.pathname.replace(/\/+$/, "") || "/";
  let matched = null, params = {};
  for (const r of routes) { const m = path.match(r.re); if (m) { matched = r; r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1]))); break; } }
  const view = $("#view");
  if (matched?.auth && !state.user) { return go("/login?next=" + encodeURIComponent(path), true); }
  if (matched?.guest && state.user && !state.recovery) { return go(new URLSearchParams(location.search).get("next") || "/profile", true); }

  // /chat → /chat/:id stays inside the same mounted chat view
  if (matched?.name === "chat" && state.page === "chat" && state.chatView) { state.chatView.select(params.id || null); markActive(); return; }

  if (state.chatView) { state.chatView.destroy(); state.chatView = null; }
  state.page = matched?.name || "404";
  document.body.classList.toggle("chat-mode", state.page === "chat");
  const ctx = { params, query: new URLSearchParams(location.search), path };
  view.innerHTML = `<div class="wrap" style="padding:5rem 0;display:grid;place-items:center"><span class="spinner"></span></div>`;
  let out;
  try { out = matched ? await matched.fn(ctx) : notFound(); }
  catch (err) { console.error(err); out = { title: "Error", html: `<div class="wrap empty"><h3>Something went wrong</h3><p>${esc(err.message || err)}</p><a class="btn btn-primary" href="/">Back to home</a></div>` }; }
  if (token !== renderToken) return;
  document.title = out.title ? `${out.title} — NOYON X TECH` : "NOYON X TECH — Full-Stack Web & App Developer";
  if (out.desc) $('meta[name="description"]')?.setAttribute("content", out.desc);
  view.innerHTML = `<div class="view">${out.html}</div>`;
  if (!/#/.test(location.href)) window.scrollTo(0, 0);
  await out.mount?.(view);
  markActive();
  $("#drawerHost").innerHTML = "";
}
const notFound = () => ({
  title: "Page not found",
  html: `<div class="wrap empty" style="min-height:60dvh"><h1 style="font-size:5rem">404</h1><h3>This page doesn't exist</h3><p>The link may be old or mistyped.</p><div class="cta-row"><a class="btn btn-primary" href="/">Go home</a><a class="btn btn-ghost" href="/workhistory">See work history</a></div></div>`
});

/* ============================================================ data */
let projCache = null;
async function getProjects(force) {
  if (projCache && !force && Date.now() - projCache.t < 60000) return projCache.list;
  const v2 = await probe("projects", "sort_order");
  let q = sb.from("projects").select("*").eq("published", true);
  q = v2 ? q.order("sort_order", { ascending: true }).order("created_at", { ascending: false }) : q.order("created_at", { ascending: false });
  const { data, error } = await q;
  if (error) throw error;
  projCache = { t: Date.now(), list: data || [] };
  return projCache.list;
}
const safeProjects = () => getProjects().catch(() => null);

/* ============================================================ shared fragments */
const btnWA = (cls = "btn btn-wa") => `<a class="${cls}" href="${waLink()}" target="_blank" rel="noopener">${icon("whatsapp", 20)}WhatsApp</a>`;
const btnFB = (cls = "btn btn-fb") => `<a class="${cls}" href="${SITE.facebook}" target="_blank" rel="noopener">${icon("facebook", 20)}Facebook</a>`;
const SERVICES = [
  ["globe", "Website development", "Business sites, portfolios, landing pages and online stores — fast, responsive and SEO-ready.", ["Custom HTML, CSS & JavaScript", "WordPress & e-commerce", "Mobile-first design"], "w3 hot"],
  ["server", "Backend & API development", "Server-side code and REST APIs in Node.js, PHP or Python, with login, payments and third-party integrations.", ["Node.js, PHP, Python", "REST APIs & integrations", "Authentication & roles"], "w3"],
  ["grid", "Web apps & dashboards", "Admin panels, management systems and tools built around your real workflow.", ["Dashboards & reports", "Live chat & notifications"], "w2"],
  ["phone", "Mobile apps", "Android and iOS apps from one codebase with Flutter or React Native.", ["Flutter, React Native", "API-connected apps"], "w2"],
  ["db", "Databases & security", "Well-designed MySQL, PostgreSQL or MongoDB databases with safe access and backups.", ["Data modelling", "Secure by default"], "w2"],
  ["refresh", "Redesign, fixes & support", "Modernise an old site, fix bugs, speed it up, handle hosting and deployment — without losing your data.", ["Bug fixing & performance", "Domain, hosting & deployment", "Ongoing maintenance"], "w6"]
];
const serviceTile = (s, list) => `<article class="tile ${s[4]}"><div class="ti">${icon(s[0], 24)}</div><h3>${s[1]}</h3><p>${s[2]}</p>${list ? `<ul>${s[3].map(x => `<li>${icon("check", 16)}${x}</li>`).join("")}</ul>` : ""}</article>`;
const TECH = ["HTML5", "CSS3", "JavaScript", "TypeScript", "React", "Next.js", "Node.js", "Express", "PHP", "Laravel", "WordPress", "Python", "Django", "Flutter", "React Native", "MySQL", "PostgreSQL", "MongoDB", "REST APIs", "Git", "Docker", "Linux"];
const workCard = p => `<a class="work" href="/workhistory/${esc(p.id)}">
  <div class="work-img">${p.image_url ? `<img src="${esc(p.image_url)}" alt="${esc(p.title)}" loading="lazy">` : `<div class="work-ph">${esc(initials(p.title))}</div>`}</div>
  <div class="work-body"><h3>${esc(p.title)}</h3><p>${esc(p.description || "")}</p>
  <div class="tags">${(p.technologies || []).slice(0, 4).map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>
  <div class="work-foot"><span>View details</span>${icon("arrow", 18)}</div></div></a>`;
const ctaBand = (title = "Have an idea? Let's build it.") => `<section class="section" style="padding-top:0"><div class="wrap"><div class="cta-band"><h2>${title}</h2><div class="cta-row"><a class="btn" href="/chat">${icon("chat", 18)}Chat with me</a><a class="btn btn-ghost" href="${waLink()}" target="_blank" rel="noopener">${icon("whatsapp", 18)}WhatsApp ${SITE.phone}</a></div></div></div></section>`;

/* ============================================================ pages */
route("/", async () => {
  const list = await safeProjects();
  const techCount = list ? new Set(list.flatMap(p => p.technologies || [])).size : 0;
  const marq = [...TECH, ...TECH].map(t => `<span>${t}</span>`).join("");
  return {
    title: "", desc: "NOYON X TECH — full-stack developer building websites, web apps, REST APIs, mobile apps, WordPress and e-commerce. Browse the work history, chat live or message on WhatsApp.",
    html: `
    <section class="hero"><div class="wrap hero-grid">
      <div>
        <span class="avail"><i></i>Available for new projects</span>
        <h1>Ideas into<br>digital reality.</h1>
        <p class="lead">I'm Noyon — a full-stack web and app developer. I build websites, web apps, APIs and mobile apps with modern tools, from HTML, CSS and JavaScript to Node.js, PHP and Python.</p>
        <div class="cta-row"><a class="btn btn-primary" href="/workhistory">View work history ${icon("arrow", 18)}</a><a class="btn btn-ghost" href="/chat">${icon("chat", 18)}Chat with me</a>${btnWA()}</div>
        <div class="social-row"><span>Find me on</span><a href="${waLink()}" target="_blank" rel="noopener">${icon("whatsapp", 18)}${SITE.phone}</a><a href="${SITE.facebook}" target="_blank" rel="noopener">${icon("facebook", 18)}${SITE.facebookLabel}</a></div>
      </div>
      <div class="hero-art" aria-hidden="true">
        <svg class="xmark" viewBox="0 0 400 400" fill="none" stroke-linecap="round" stroke-width="58"><path class="a" d="M70 70L330 330"/><path class="b" d="M330 70L70 330"/></svg>
        <div class="code-card"><div class="code-bar"><i></i><i></i><i></i></div><pre><span class="k">const</span> project = {
  stack: [<span class="s">"JavaScript"</span>, <span class="s">"Node.js"</span>],
  responsive: <span class="k">true</span>,
  realtime: <span class="k">true</span>,
};
<span class="c">// ship it</span>
<span class="k">await</span> project.launch();</pre></div>
        <div class="float-chip a">${icon("zap", 16)}Realtime</div><div class="float-chip b">${icon("shield", 16)}Secure auth</div>
      </div>
    </div></section>
    <div class="marquee" aria-label="Technologies"><div class="marquee-track">${marq}</div></div>
    <section class="section"><div class="wrap">
      <div class="sec-head"><h2>What I can build for you</h2><a class="link-arrow" href="/services">All services ${icon("arrow", 18)}</a></div>
      <div class="bento">${SERVICES.map(s => serviceTile(s, false)).join("")}</div>
    </div></section>
    <section class="section alt"><div class="wrap">
      <div class="sec-head"><h2>Recent work</h2><a class="link-arrow" href="/workhistory">Full work history ${icon("arrow", 18)}</a></div>
      ${list === null ? `<div class="empty"><h3>Work history is unavailable right now</h3><p>Please try again in a moment.</p></div>`
        : list.length ? `<div class="work-grid">${list.slice(0, 3).map(workCard).join("")}</div>`
        : `<div class="empty"><h3>New projects are on the way</h3><p>Published projects will appear here.</p><a class="btn btn-primary" href="/contact">Start a project</a></div>`}
      ${list?.length ? `<div class="stats" style="margin-top:2.5rem"><div class="stat"><b>${list.length}</b><span>Published projects</span></div><div class="stat"><b>${techCount}</b><span>Technologies used</span></div><div class="stat"><b>3</b><span>Ways to reach me</span></div></div>` : ""}
    </div></section>
    <section class="section"><div class="wrap">
      <div class="sec-head"><h2>How a project runs</h2><p>Simple, transparent and in your language — Bangla or English.</p></div>
      <div class="steps">
        <div class="step"><h3>Talk</h3><p>Tell me your idea on chat or WhatsApp. I ask the right questions.</p></div>
        <div class="step"><h3>Plan</h3><p>We agree on scope, pages, features and a delivery date.</p></div>
        <div class="step"><h3>Build</h3><p>I build in small steps and show you progress along the way.</p></div>
        <div class="step"><h3>Launch</h3><p>Deploy, test on real devices, and stay available for support.</p></div>
      </div>
    </div></section>
    ${ctaBand()}`
  };
});

route("/about", () => ({
  title: "About", desc: "About Noyon — full-stack web and app developer behind NOYON X TECH.",
  html: `<section class="page-hero"><div class="wrap"><h1>Hi, I'm Noyon.</h1><p class="lead">I'm the developer behind NOYON X TECH. I build practical, maintainable web products — from polished front ends to the APIs and databases behind them.</p></div></section>
  <section class="section" style="padding-top:2rem"><div class="wrap about-grid">
    <div class="skill-groups">
      <div class="skill-group"><h4>Front end</h4><div class="tags">${["HTML5", "CSS3", "JavaScript", "TypeScript", "React", "Next.js", "Tailwind CSS", "Bootstrap", "Responsive design"].map(t => `<span class="tag">${t}</span>`).join("")}</div></div>
      <div class="skill-group"><h4>Back end</h4><div class="tags">${["Node.js", "Express", "PHP", "Laravel", "Python", "Django", "REST APIs", "WebSockets"].map(t => `<span class="tag">${t}</span>`).join("")}</div></div>
      <div class="skill-group"><h4>Mobile apps</h4><div class="tags">${["Flutter", "React Native", "Android", "iOS"].map(t => `<span class="tag">${t}</span>`).join("")}</div></div>
      <div class="skill-group"><h4>Databases</h4><div class="tags">${["MySQL", "PostgreSQL", "MongoDB", "Firebase", "Redis"].map(t => `<span class="tag">${t}</span>`).join("")}</div></div>
      <div class="skill-group"><h4>CMS & e-commerce</h4><div class="tags">${["WordPress", "WooCommerce", "Shopify"].map(t => `<span class="tag">${t}</span>`).join("")}</div></div>
      <div class="skill-group"><h4>Tools & deployment</h4><div class="tags">${["Git & GitHub", "Docker", "Linux", "Nginx", "Postman", "Hosting & domains"].map(t => `<span class="tag">${t}</span>`).join("")}</div></div>
      <div class="skill-group"><h4>Design & SEO</h4><div class="tags">${["UI/UX", "Figma", "SEO", "Performance", "Accessibility"].map(t => `<span class="tag">${t}</span>`).join("")}</div></div>
      <div class="cta-row" style="margin-top:.5rem"><a class="btn btn-primary" href="/workhistory">See my work</a><a class="btn btn-ghost" href="/contact">Get in touch</a></div>
    </div>
    <div class="principles">
      <div class="principle"><div class="ti">${icon("chat", 20)}</div><div><h4>Clear communication</h4><p>You get straight answers and regular updates — on chat or WhatsApp, in Bangla or English.</p></div></div>
      <div class="principle"><div class="ti">${icon("shield", 20)}</div><div><h4>Secure by default</h4><p>Login, roles and access control are part of the build, not an afterthought.</p></div></div>
      <div class="principle"><div class="ti">${icon("code", 20)}</div><div><h4>Built to last</h4><p>Readable code and sensible structure so the project is easy to extend later.</p></div></div>
      <div class="principle"><div class="ti">${icon("globe", 20)}</div><div><h4>Works everywhere</h4><p>Tested on phones, tablets and desktops, in both dark and light themes.</p></div></div>
    </div></section>${ctaBand("Let's talk about your project.")}`
}));

route("/services", () => ({
  title: "Services", desc: "Website development, backend and API development, web apps, mobile apps, databases, redesign and support.",
  html: `<section class="page-hero"><div class="wrap"><h1>Services</h1><p class="lead">Everything you need to take an idea from sketch to a live, secure web product.</p></div></section>
  <section class="section" style="padding-top:2rem"><div class="wrap"><div class="bento">${SERVICES.map(s => serviceTile(s, true)).join("")}</div></div></section>
  <section class="section alt"><div class="wrap"><div class="sec-head"><h2>My toolbox</h2></div><div class="tags" style="gap:.6rem">${TECH.map(t => `<span class="chip">${t}</span>`).join("")}</div></div></section>${ctaBand("Need something specific?")}`
}));

route("/workhistory", async () => {
  let list; try { list = await getProjects(true); } catch (e) { return { title: "Work History", html: `<div class="wrap empty" style="min-height:50dvh"><h3>Work history is unavailable</h3><p>${esc(e.message)}</p></div>` }; }
  const counts = {}; list.forEach(p => (p.technologies || []).forEach(t => (counts[t] = (counts[t] || 0) + 1)));
  const techs = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10).map(x => x[0]);
  const cats = [...new Set(list.map(p => p.category).filter(Boolean))];
  return {
    title: "Work History", desc: "Projects built by NOYON X TECH: websites, APIs and web apps.",
    html: `<section class="page-hero"><div class="wrap"><h1>Work history</h1><p class="lead">Selected projects — each one built to be fast, responsive and easy to maintain.</p></div></section>
    <section class="section" style="padding-top:1rem"><div class="wrap">
      <div class="toolbar"><div class="search">${icon("search", 18)}<input id="wq" type="search" placeholder="Search projects" aria-label="Search projects"></div>
      <div class="filters" id="wf"><button class="chip active" data-t="">All</button>${cats.map(c => `<button class="chip" data-c="${esc(c)}">${esc(c)}</button>`).join("")}${techs.map(t => `<button class="chip" data-t="${esc(t)}">${esc(t)}</button>`).join("")}</div></div>
      <div id="wgrid" class="work-grid"></div><div id="wempty" class="empty hidden"><h3>No projects found</h3><p>Try a different search or filter.</p></div>
    </div></section>${ctaBand("Want something like this?")}`,
    mount() {
      let q = "", tech = "", cat = "";
      const draw = () => {
        const items = list.filter(p => (!tech || (p.technologies || []).includes(tech)) && (!cat || p.category === cat) && (!q || [p.title, p.description, ...(p.technologies || [])].join(" ").toLowerCase().includes(q)));
        $("#wgrid").innerHTML = items.map(workCard).join("");
        $("#wempty").classList.toggle("hidden", !!items.length);
        if (!list.length) $("#wempty").innerHTML = `<h3>Projects will appear here</h3><p>Published projects show up on this page.</p>`;
      };
      $("#wq").oninput = debounce(e => { q = e.target.value.trim().toLowerCase(); draw(); }, 120);
      $("#wf").onclick = e => {
        const b = e.target.closest(".chip"); if (!b) return;
        tech = b.dataset.t || ""; cat = b.dataset.c || "";
        $$("#wf .chip").forEach(x => x.classList.toggle("active", x === b)); draw();
      };
      draw();
    }
  };
}, { name: "work" });

route("/workhistory/:id", async ({ params }) => {
  const { data: p, error } = await sb.from("projects").select("*").eq("id", params.id).eq("published", true).maybeSingle();
  if (error || !p) return notFound();
  return {
    title: p.title, desc: (p.description || "").slice(0, 150),
    html: `<div class="wrap"><section class="page-hero" style="padding-bottom:1.5rem"><div class="crumbs"><a href="/workhistory">Work history</a>${icon("chevR", 14)}<span>${esc(p.title)}</span></div><h1 style="max-width:20ch">${esc(p.title)}</h1></section>
    <div class="detail"><div class="detail-img">${p.image_url ? `<img src="${esc(p.image_url)}" alt="${esc(p.title)}">` : `<div class="work-ph">${esc(initials(p.title))}</div>`}</div>
      <aside class="detail-side"><p>${esc(p.description || "")}</p>
      <div class="tags">${(p.technologies || []).map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>
      <div class="cta-row">${p.live_url ? `<a class="btn btn-primary" href="${esc(p.live_url)}" target="_blank" rel="noopener">${icon("external", 18)}Live demo</a>` : ""}${p.github_url ? `<a class="btn btn-ghost" href="${esc(p.github_url)}" target="_blank" rel="noopener">${icon("code", 18)}GitHub</a>` : ""}</div>
      <div class="cta-row"><a class="btn btn-soft" href="/chat">${icon("chat", 18)}Discuss a similar project</a></div></aside></div></div>`
  };
});

route("/contact", () => ({
  title: "Contact", desc: "Contact NOYON X TECH on WhatsApp 01765228154, Facebook or live chat.",
  html: `<section class="page-hero"><div class="wrap"><h1>Let's talk.</h1><p class="lead">Pick the channel you like. I reply as soon as I can.</p></div></section>
  <section class="section" style="padding-top:2rem"><div class="wrap contact-grid">
    <a class="contact-card" href="${waLink()}" target="_blank" rel="noopener"><div class="ti" style="background:#25d366;color:#04200d">${icon("whatsapp", 26)}</div><strong>WhatsApp</strong><span>${SITE.phone}</span><span class="link-arrow">Open WhatsApp ${icon("arrow", 16)}</span></a>
    <a class="contact-card" href="${SITE.facebook}" target="_blank" rel="noopener"><div class="ti" style="background:#1877f2">${icon("facebook", 26)}</div><strong>Facebook</strong><span>${SITE.facebookLabel}</span><span class="link-arrow">Open Facebook ${icon("arrow", 16)}</span></a>
    <a class="contact-card" href="/chat"><div class="ti" style="background:var(--accent);color:var(--on-accent)">${icon("chat", 26)}</div><strong>Live chat</strong><span>Message me right here on the website</span><span class="link-arrow">${state.user ? "Open chat" : "Log in to chat"} ${icon("arrow", 16)}</span></a>
  </div></section>`
}));

/* ---- auth pages ---- */
const pwField = (id, label, auto) => `<div class="field"><label for="${id}">${label}</label><div class="pw"><input id="${id}" type="password" autocomplete="${auto}" required><button type="button" data-show="${id}">Show</button></div></div>`;
const authBind = root => $$("[data-show]", root).forEach(b => b.onclick = () => { const i = $("#" + b.dataset.show); i.type = i.type === "password" ? "text" : "password"; b.textContent = i.type === "password" ? "Show" : "Hide"; });
const authMsg = (t, ok) => { const m = $("#fmsg"); m.textContent = t || ""; m.className = "form-msg " + (t ? (ok ? "ok" : "err") : ""); };
const friendly = m => /invalid login/i.test(m) ? "Email or password is incorrect." : /already registered/i.test(m) ? "This email already has an account. Try logging in." : /not confirmed/i.test(m) ? "Please confirm your email first, then log in." : m;

route("/login", () => ({
  title: "Log in",
  html: `<div class="auth"><form class="auth-card" id="loginForm" novalidate><h1>Welcome back</h1><p class="sub">Log in to chat with NOYON X TECH and manage your profile.</p>
    <div class="field"><label for="email">Email</label><input id="email" type="email" autocomplete="email" required></div>${pwField("password", "Password", "current-password")}
    <div class="form-msg" id="fmsg" role="alert"></div><button class="btn btn-primary btn-block" id="sub">Log in</button>
    <p class="auth-alt"><button type="button" class="text-link" id="forgot">Forgot password?</button></p>
    <p class="auth-alt">New here? <a href="/signup">Create an account</a></p></form></div>`,
  mount(v) {
    authBind(v);
    $("#loginForm").onsubmit = async e => {
      e.preventDefault(); const email = $("#email").value.trim(), password = $("#password").value;
      if (!email || !password) return authMsg("Enter your email and password.");
      $("#sub").disabled = true; authMsg("");
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) { $("#sub").disabled = false; return authMsg(friendly(error.message)); }
      toast("Logged in", "ok");
      setTimeout(() => go(new URLSearchParams(location.search).get("next") || "/profile", true), 150);
    };
    $("#forgot").onclick = () => go("/forgot");
  }
}), { name: "login" });

route("/signup", () => ({
  title: "Create account",
  html: `<div class="auth"><form class="auth-card" id="signForm" novalidate><h1>Create your account</h1><p class="sub">It takes a minute. Then you can message me directly.</p>
    <div class="field"><label for="name">Your name</label><input id="name" autocomplete="name" maxlength="60" required></div>
    <div class="field"><label for="email">Email</label><input id="email" type="email" autocomplete="email" required></div>${pwField("password", "Password (8+ characters)", "new-password")}${pwField("password2", "Confirm password", "new-password")}
    <div class="form-msg" id="fmsg" role="alert"></div><button class="btn btn-primary btn-block" id="sub">Create account</button>
    <p class="auth-alt">Already registered? <a href="/login">Log in</a></p></form></div>`,
  mount(v) {
    authBind(v);
    $("#signForm").onsubmit = async e => {
      e.preventDefault();
      const name = $("#name").value.trim(), email = $("#email").value.trim(), pw = $("#password").value;
      if (!name) return authMsg("Enter your name.");
      if (!email) return authMsg("Enter your email.");
      if (pw.length < 8) return authMsg("Use at least 8 characters for the password.");
      if (pw !== $("#password2").value) return authMsg("Passwords do not match.");
      $("#sub").disabled = true; authMsg("");
      const { data, error } = await sb.auth.signUp({ email, password: pw, options: { data: { display_name: name } } });
      $("#sub").disabled = false;
      if (error) return authMsg(friendly(error.message));
      if (data.session) { toast("Account created", "ok"); setTimeout(() => go("/profile", true), 150); }
      else authMsg("Account created. Check your email to confirm it, then log in.", true);
    };
  }
}), { name: "signup" });

route("/forgot", () => ({
  title: "Reset password",
  html: `<div class="auth"><form class="auth-card" id="fForm" novalidate><h1>Reset password</h1><p class="sub">Enter your email and we'll send a reset link.</p>
    <div class="field"><label for="email">Email</label><input id="email" type="email" autocomplete="email" required></div>
    <div class="form-msg" id="fmsg" role="alert"></div><button class="btn btn-primary btn-block" id="sub">Send reset link</button><p class="auth-alt"><a href="/login">Back to log in</a></p></form></div>`,
  mount() {
    $("#fForm").onsubmit = async e => {
      e.preventDefault(); const email = $("#email").value.trim(); if (!email) return authMsg("Enter your email.");
      $("#sub").disabled = true;
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
      $("#sub").disabled = false;
      authMsg(error ? error.message : "Reset link sent. Check your inbox.", !error);
    };
  }
}), { name: "forgot" });

/* ---- chat ---- */
route("/chat", chatPage, { auth: true, name: "chat" });
route("/chat/:id", chatPage, { auth: true, name: "chat" });
async function chatPage({ params }) {
  return {
    title: "Chat", html: `<div class="chat-page"><div class="wrap" id="chatRoot"><div class="chat-need"><span class="spinner"></span></div></div></div>`,
    async mount() {
      await state.svcReady;
      const root = $("#chatRoot"), svc = state.svc;
      if (!svc || svc.failed) { root.innerHTML = `<div class="chat-need"><h3>Chat is unavailable</h3><p class="muted">${esc(svc?.failed?.message || "Please refresh and try again.")}</p><button class="btn btn-primary" onclick="location.reload()">Refresh</button></div>`; return; }
      state.chatView = new ChatView({ root, svc, presence: state.presence, navigate: (id, replace) => go(id ? "/chat/" + id : "/chat", replace), onExit: () => go("/") });
      await state.chatView.select(params.id || null);
    }
  };
}

/* ---- profile ---- */
route("/profile", profilePage, { auth: true, name: "profile" });
route("/profile/:tab", profilePage, { auth: true, name: "profile" });

function profileNav(tab) {
  const items = [["", "Overview", "user"], ["edit", "Edit profile", "edit"], ["password", "Change password", "lock"], ["appearance", "Appearance", "sun"]];
  return `<nav class="prof-nav" aria-label="Profile">${items.map(([t, l, i]) => `<a href="/profile${t ? "/" + t : ""}" class="${tab === t ? "active" : ""}">${icon(i, 19)}${l}</a>`).join("")}<a href="/chat">${icon("chat", 19)}Messages</a><button id="pOut">${icon("logout", 19)}Sign out</button></nav>`;
}
async function profilePage({ params }) {
  const tab = params.tab || "";
  if (!["", "edit", "password", "appearance"].includes(tab)) return notFound();
  const u = state.user, p = state.profile || {};
  const name = p.display_name || u.user_metadata?.display_name || "";
  const shown = name || u.email.split("@")[0];
  const meta = u.user_metadata || {};
  let body = "";
  if (tab === "") {
    body = `<div class="prof-card"><div class="prof-cover"></div><div class="prof-id">${avatar({ name: shown, url: p.avatar_url, size: 96 })}<div style="padding-bottom:.4rem"><h2>${esc(shown)}</h2><p class="muted">${esc(u.email)}</p></div></div>
      <div class="prof-body"><div class="kv"><div><span>Display name</span><strong>${esc(name || "Not set")}</strong></div><div><span>Email</span><strong>${esc(u.email)}</strong></div><div><span>Phone</span><strong>${esc(meta.phone || "Not set")}</strong></div><div><span>About</span><strong>${esc(meta.bio || "Not set")}</strong></div><div><span>Member since</span><strong>${fmtDate(u.created_at)}</strong></div><div><span>Messages sent</span><strong id="msgCount">…</strong></div></div>
      <div class="cta-row" style="margin-top:1.4rem"><a class="btn btn-primary" href="/profile/edit">${icon("edit", 18)}Edit profile</a><a class="btn btn-ghost" href="/chat">${icon("chat", 18)}Open chat</a></div></div></div>`;
  } else if (tab === "edit") {
    body = `<div class="prof-card"><div class="p-title"><h2>Edit profile</h2><p>Your name and photo appear in chats.</p></div><form class="prof-body" id="editForm">
      <div class="avatar-edit"><div id="avPrev">${avatar({ name: shown, url: p.avatar_url, size: 88 })}</div><div class="cta-row"><label class="btn btn-soft btn-sm" style="cursor:pointer">${icon("camera", 18)}Change photo<input id="avFile" type="file" accept="image/png,image/jpeg,image/webp" hidden></label><button type="button" class="btn btn-ghost btn-sm" id="avRm">Remove</button></div></div>
      <div class="field"><label for="eName">Display name</label><input id="eName" maxlength="60" value="${esc(name)}" placeholder="Your name"></div>
      <div class="field-row"><div class="field"><label for="ePhone">Phone</label><input id="ePhone" type="tel" maxlength="24" value="${esc(meta.phone || "")}" placeholder="01XXXXXXXXX"></div><div class="field"><label for="eEmail">Email</label><input id="eEmail" value="${esc(u.email)}" disabled></div></div>
      <div class="field"><label for="eBio">About you</label><textarea id="eBio" maxlength="200" placeholder="A short line about you or your business">${esc(meta.bio || "")}</textarea><small>Up to 200 characters.</small></div>
      <div class="form-msg" id="fmsg" role="alert"></div><button class="btn btn-primary" id="sub">Save changes</button></form></div>`;
  } else if (tab === "password") {
    body = `<div class="prof-card"><div class="p-title"><h2>Change password</h2><p>${state.recovery ? "Set a new password for your account." : "Use at least 8 characters."}</p></div><form class="prof-body" id="pwForm" style="max-width:520px">
      ${state.recovery ? "" : pwField("cur", "Current password", "current-password")}${pwField("npw", "New password", "new-password")}<div class="strength" aria-hidden="true"><i id="sbar"></i></div><div style="height:1rem"></div>${pwField("cpw", "Confirm new password", "new-password")}
      <div class="form-msg" id="fmsg" role="alert"></div><div class="cta-row"><button class="btn btn-primary" id="sub">Update password</button><button type="button" class="btn btn-ghost" id="outAll">Sign out of all devices</button></div></form></div>`;
  } else {
    const cur = getThemePref();
    body = `<div class="prof-card"><div class="p-title"><h2>Appearance</h2><p>Choose how NOYON X TECH looks on this device.</p></div><div class="prof-body"><div class="theme-cards" id="themes">
      ${[["dark", "Dark", "moon"], ["light", "Light", "sun"], ["system", "System", "monitor"]].map(([k, l, i]) => `<button class="theme-card ${cur === k ? "sel" : ""}" data-theme-pick="${k}"><div class="pv ${k}"><i></i><b></b></div><strong>${icon(i, 18)}${l}</strong><small>${k === "system" ? "Follows your device" : k === "dark" ? "Easy on the eyes" : "Bright and clear"}</small></button>`).join("")}
      </div></div></div>`;
  }
  return {
    title: "Profile", html: `<div class="wrap"><div class="prof">${profileNav(tab)}<div>${body}</div></div></div>`,
    async mount() {
      $("#pOut").onclick = signOut;
      if (tab === "") sb.from("messages").select("id", { count: "exact", head: true }).eq("sender_id", u.id).then(r => { $("#msgCount").textContent = r.error ? "—" : r.count ?? 0; });
      if (tab === "edit") bindEdit(u, p, shown);
      if (tab === "password") bindPassword(u);
      if (tab === "appearance") $("#themes").onclick = e => {
        const b = e.target.closest("[data-theme-pick]"); if (!b) return;
        applyTheme(b.dataset.themePick); $$(".theme-card").forEach(x => x.classList.toggle("sel", x === b)); renderHeader(); toast(`Theme: ${b.dataset.themePick}`, "ok");
      };
    }
  };
}
function bindEdit(u, p, shown) {
  let newFile = null, remove = false;
  $("#avFile").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { newFile = await prepImage(f, { square: true, max: 512 }); remove = false; $("#avPrev").innerHTML = avatar({ name: shown, url: URL.createObjectURL(newFile), size: 88 }); }
    catch (err) { authMsg(err.message); }
  };
  $("#avRm").onclick = () => { remove = true; newFile = null; $("#avPrev").innerHTML = avatar({ name: $("#eName").value || shown, size: 88 }); };
  $("#editForm").onsubmit = async e => {
    e.preventDefault(); const sub = $("#sub"); sub.disabled = true; authMsg("");
    try {
      const display_name = $("#eName").value.trim();
      let avatar_url = p.avatar_url || null;
      if (remove) avatar_url = null;
      if (newFile) avatar_url = (await uploadPublic("profile-avatars", `${u.id}/avatar.jpg`, newFile, { upsert: true })) + "?v=" + Date.now();
      const up = await sb.from("profiles").update({ display_name, avatar_url, updated_at: new Date().toISOString() }).eq("id", u.id);
      if (up.error) throw up.error;
      const meta = await sb.auth.updateUser({ data: { display_name, phone: $("#ePhone").value.trim(), bio: $("#eBio").value.trim() } });
      if (meta.error) throw meta.error;
      state.user = meta.data.user; await loadProfile(); renderHeader();
      toast("Profile saved", "ok"); go("/profile");
    } catch (err) { if (sub.isConnected) authMsg(err.message || "Could not save profile."); }
    sub.disabled = false;
  };
}
function bindPassword(u) {
  authBind(document);
  const score = v => [v.length >= 8, /[A-Z]/.test(v) && /[a-z]/.test(v), /\d/.test(v), /[^A-Za-z0-9]/.test(v), v.length >= 12].filter(Boolean).length;
  $("#npw").oninput = e => { const s = score(e.target.value); const bar = $("#sbar"); bar.style.width = s * 20 + "%"; bar.style.background = s < 3 ? "var(--danger)" : s < 4 ? "var(--warn)" : "var(--ok)"; };
  $("#outAll").onclick = async () => { if (await confirmBox("Sign out everywhere?", "You will be logged out on all devices, including this one.", "Sign out all", true)) { await sb.auth.signOut({ scope: "global" }); } };
  $("#pwForm").onsubmit = async e => {
    e.preventDefault();
    const a = $("#npw").value, b = $("#cpw").value;
    if (a.length < 8) return authMsg("Use at least 8 characters.");
    if (a !== b) return authMsg("Passwords do not match.");
    $("#sub").disabled = true; authMsg("");
    if (!state.recovery) {
      const chk = await sb.auth.signInWithPassword({ email: u.email, password: $("#cur").value });
      if (chk.error) { $("#sub").disabled = false; return authMsg("Current password is incorrect."); }
    }
    const { error } = await sb.auth.updateUser({ password: a });
    $("#sub").disabled = false;
    if (error) return authMsg(error.message);
    state.recovery = false; $("#pwForm").reset(); $("#sbar").style.width = "0"; authMsg("Password updated.", true); toast("Password updated", "ok");
  };
}

/* ============================================================ boot */
shell();
await initAuth();
renderHeader(); renderFooter();
render();
