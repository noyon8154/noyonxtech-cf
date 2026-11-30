// WhatsApp-style chat: ChatService (data + realtime) and ChatView (DOM). Used by the site (mode "user") and admin inbox (mode "admin").
import { sb, cfg, esc, icon, avatar, fmtTime, dayLabel, dayKey, listTime, relTime, toast, modal, lightbox, prepImage, uploadPublic, uid, safeName, probe, isCoarse, isDesktop, debounce } from "./core.js";

const PAGE = 60;
const COLS = "id,conversation_id,sender_id,body,image_url,created_at";

class Emitter {
  #h = {};
  on(e, f) { (this.#h[e] ||= new Set()).add(f); return () => this.#h[e].delete(f); }
  emit(e, d) { (this.#h[e] || []).forEach(f => { try { f(d); } catch (err) { console.error(err); } }); }
}

export class ChatService extends Emitter {
  constructor({ me, mode, presence }) {
    super();
    Object.assign(this, { me, mode, presence });
    this.convs = [];            // enriched conversations, newest activity first
    this.profiles = new Map();  // admin mode: id -> profile
    this.store = new Map();     // convId -> {list, more, ids}
    this.activeId = null;
    this.hasRead = false;
    this.hasSeen = false;
    this.lastMsgs = [];
    this.poll = null;
    this.typingCh = null;
    this.typingFor = null;
    this.lastTypingSent = 0;
    this.realtime = "connecting";
  }

  async init() {
    this.hasRead = await probe("messages", "read_at");
    this.hasSeen = this.mode === "admin" ? await probe("profiles", "last_seen_at") : false;
    await this.refresh();
    this.subscribe();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) this.markRead(this.activeId); });
    return this;
  }

  get total() { return this.convs.reduce((n, c) => n + (c.unread || 0), 0); }
  conv(id) { return this.convs.find(c => c.id === id); }

  #readKey(id) { return `nxt-read:${this.me.id}:${id}`; }
  #base() {
    const k = `nxt-read-init:${this.me.id}`;
    let v = Number(localStorage.getItem(k));
    if (!v) { v = Date.now(); localStorage.setItem(k, String(v)); }
    return v;
  }
  #lastRead(id) { const v = localStorage.getItem(this.#readKey(id)); return v ? Number(v) : this.#base(); }
  #isIncoming(m) { return m.sender_id !== this.me.id; }
  #unreadOf(id, msgs) {
    const lr = this.#lastRead(id);
    return msgs.filter(m => m.conversation_id === id && this.#isIncoming(m) && (this.hasRead ? !m.read_at : +new Date(m.created_at) > lr)).length;
  }

  async refresh() {
    let q = sb.from("conversations").select("id,user_id,status,created_at").order("created_at", { ascending: false });
    if (this.mode === "user") q = q.eq("user_id", this.me.id);
    const { data: convs, error } = await q;
    if (error) { this.emit("error", error); return; }

    if (this.mode === "admin") {
      const pf = await sb.from("profiles").select("id,email,display_name,avatar_url,role,created_at" + (this.hasSeen ? ",last_seen_at" : "")).limit(2000);
      if (!pf.error) { this.profiles = new Map((pf.data || []).map(p => [p.id, p])); }
    }
    const cols = COLS + (this.hasRead ? ",read_at" : "");
    const ms = await sb.from("messages").select(cols).order("created_at", { ascending: false }).limit(1500);
    this.lastMsgs = ms.data || [];

    const last = new Map();
    for (const m of this.lastMsgs) if (!last.has(m.conversation_id)) last.set(m.conversation_id, m);

    const out = (convs || []).map(c => {
      const l = last.get(c.id) || null;
      return { ...c, last: l, lastAt: l ? l.created_at : c.created_at, unread: this.#unreadOf(c.id, this.lastMsgs), peer: this.peerOf(c) };
    });
    if (this.mode === "user" && !out.some(c => c.status === "open")) {
      out.push({ id: "new", user_id: this.me.id, status: "open", draft: true, created_at: new Date().toISOString(), lastAt: new Date(0).toISOString(), last: null, unread: 0, peer: this.peerOf({ user_id: this.me.id }) });
    }
    out.sort((a, b) => (a.draft ? -1 : b.draft ? 1 : 0) || new Date(b.lastAt) - new Date(a.lastAt));
    this.convs = out;
    this.emit("list"); this.emit("unread", this.total);
  }

  peerOf(c) {
    if (this.mode === "user") return { id: cfg.ADMIN_UID, name: "NOYON X TECH", brand: true, sub: "Web developer & backend engineer" };
    const p = this.profiles.get(c.user_id) || {};
    return { id: c.user_id, name: p.display_name || p.email || String(c.user_id).slice(0, 8), email: p.email, avatar: p.avatar_url, created_at: p.created_at, last_seen_at: p.last_seen_at };
  }

  /* ----- messages ----- */
  entry(id) { return this.store.get(id); }
  async open(id) {
    this.activeId = id;
    this.openTyping(id);
    if (id && id !== "new" && !this.store.has(id)) {
      const cols = "*";
      const r = await sb.from("messages").select(cols).eq("conversation_id", id).order("created_at", { ascending: false }).limit(PAGE);
      if (r.error) { toast("Could not load messages: " + r.error.message, "err"); this.store.set(id, { list: [], more: false, ids: new Set() }); }
      else {
        const list = (r.data || []).reverse();
        this.store.set(id, { list, more: (r.data || []).length === PAGE, ids: new Set(list.map(m => m.id)) });
      }
    }
    if (id === "new" && !this.store.has("new")) this.store.set("new", { list: [], more: false, ids: new Set() });
    this.markRead(id);
    return this.store.get(id);
  }
  async loadEarlier(id) {
    const e = this.store.get(id); if (!e || !e.list.length) return 0;
    const r = await sb.from("messages").select("*").eq("conversation_id", id).lt("created_at", e.list[0].created_at).order("created_at", { ascending: false }).limit(PAGE);
    if (r.error) { toast(r.error.message, "err"); return 0; }
    const older = (r.data || []).reverse().filter(m => !e.ids.has(m.id));
    older.forEach(m => e.ids.add(m.id));
    e.list = [...older, ...e.list]; e.more = (r.data || []).length === PAGE;
    return older.length;
  }
  setActive(id) { this.activeId = id; }
  isViewing(id) { return this.activeId === id && !document.hidden; }

  markRead(id) {
    if (!id || id === "new") return;
    const c = this.conv(id);
    localStorage.setItem(this.#readKey(id), String(Date.now()));
    if (c && c.unread) { c.unread = 0; this.emit("list"); this.emit("unread", this.total); }
    if (this.hasRead && c && c.last && this.#isIncoming(c.last) && !c.last.read_at) {
      sb.from("messages").update({ read_at: new Date().toISOString() }).eq("conversation_id", id).neq("sender_id", this.me.id).is("read_at", null).then(() => {});
    }
  }

  async send(convId, body, files = []) {
    let cid = convId;
    body = (body || "").trim();
    if (cid === "new") {
      const r = await sb.from("conversations").insert({ user_id: this.me.id }).select("id,user_id,status,created_at").single();
      if (r.error) throw r.error;
      cid = r.data.id;
      this.store.delete("new");
      this.store.set(cid, { list: [], more: false, ids: new Set() });
      await this.refresh();
      if (this.activeId === "new") this.activeId = cid;
      this.emit("converted", { from: "new", to: cid });
    }
    const jobs = files.length ? files : [null];
    const e = this.store.get(cid) || (this.store.set(cid, { list: [], more: false, ids: new Set() }), this.store.get(cid));
    for (let i = 0; i < jobs.length; i++) {
      const file = jobs[i];
      const text = i === 0 ? body : "";
      if (!file && !text) continue;
      const tmp = { id: "tmp-" + uid(), conversation_id: cid, sender_id: this.me.id, body: text || null, image_url: file ? URL.createObjectURL(file) : null, created_at: new Date().toISOString(), _tmp: true };
      e.list.push(tmp); this.emit("message", { convId: cid, msg: tmp, mine: true });
      try {
        let image_url = null;
        if (file) image_url = await uploadPublic("chat-attachments", `${this.me.id}/${uid()}-${safeName(file.name)}`, file);
        const r = await sb.from("messages").insert({ conversation_id: cid, sender_id: this.me.id, body: text || null, image_url }).select("*").single();
        if (r.error) throw r.error;
        const idx = e.list.findIndex(x => x.id === tmp.id);
        if (e.ids.has(r.data.id)) { // polling delivered it first
          if (idx >= 0) e.list.splice(idx, 1);
          this.emit("remove", { convId: cid, id: tmp.id });
          continue;
        }
        e.ids.add(r.data.id);
        if (idx >= 0) e.list[idx] = r.data;
        this.touch(r.data);
        this.emit("replace", { convId: cid, tmpId: tmp.id, msg: r.data });
      } catch (err) {
        e.list = e.list.filter(x => x.id !== tmp.id);
        this.emit("remove", { convId: cid, id: tmp.id });
        throw err;
      }
    }
    return cid;
  }

  touch(m) {
    const c = this.conv(m.conversation_id);
    if (c) {
      c.last = m; c.lastAt = m.created_at;
      this.convs.sort((a, b) => (a.draft ? -1 : b.draft ? 1 : 0) || new Date(b.lastAt) - new Date(a.lastAt));
    }
    this.lastMsgs.unshift(m);
    this.emit("list");
  }

  async setStatus(id, status) {
    const r = await sb.from("conversations").update({ status }).eq("id", id);
    if (r.error) throw r.error;
    const c = this.conv(id); if (c) c.status = status;
    this.emit("list");
  }

  /* ----- realtime ----- */
  subscribe() {
    this.ch = sb.channel("chat-svc-" + this.me.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, p => this.onInsert(p.new))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, p => this.onUpdate(p.new))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "conversations" }, () => this.refresh())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversations" }, p => {
        const c = this.conv(p.new.id); if (c) { c.status = p.new.status; this.emit("list"); }
      })
      .subscribe(st => {
        this.realtime = st; this.emit("realtime", st);
        if (st === "SUBSCRIBED") this.stopPoll();
        if (st === "CHANNEL_ERROR" || st === "TIMED_OUT") this.startPoll();
      });
  }
  startPoll() {
    if (this.poll) return;
    this.poll = setInterval(async () => {
      if (document.hidden) return;
      await this.refresh();
      const id = this.activeId, e = id && this.store.get(id);
      if (e && id !== "new") {
        const since = e.list.filter(m => !m._tmp).at(-1)?.created_at;
        let q = sb.from("messages").select("*").eq("conversation_id", id).order("created_at");
        if (since) q = q.gt("created_at", since);
        const r = await q;
        (r.data || []).forEach(m => this.onInsert(m, true));
      }
    }, 6000);
  }
  stopPoll() { clearInterval(this.poll); this.poll = null; }

  onInsert(m, quiet) {
    const e = this.store.get(m.conversation_id);
    if (e && e.ids.has(m.id)) return;
    const c = this.conv(m.conversation_id);
    if (!c) { this.refresh().then(() => { const x = this.store.get(m.conversation_id); if (!x) return; }); return; }
    if (e) { e.ids.add(m.id); e.list.push(m); }
    const incoming = this.#isIncoming(m);
    this.touch(m);
    if (incoming) {
      if (this.isViewing(m.conversation_id)) this.markRead(m.conversation_id);
      else { c.unread = (c.unread || 0) + 1; this.emit("unread", this.total); if (!quiet) this.emit("notify", { conv: c, msg: m }); }
    }
    this.emit("message", { convId: m.conversation_id, msg: m, mine: !incoming });
  }
  onUpdate(m) {
    const e = this.store.get(m.conversation_id);
    if (e) {
      const i = e.list.findIndex(x => x.id === m.id);
      if (i >= 0) { e.list[i] = { ...e.list[i], ...m }; this.emit("replace", { convId: m.conversation_id, tmpId: m.id, msg: e.list[i] }); }
    }
  }

  /* ----- typing indicator (broadcast, no DB) ----- */
  openTyping(id) {
    if (this.typingFor === id) return;
    if (this.typingCh) { try { sb.removeChannel(this.typingCh); } catch {} this.typingCh = null; }
    this.typingFor = id; this.typingReady = false;
    if (!id || id === "new") return;
    this.typingCh = sb.channel("typing-" + id, { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (payload?.uid === this.me.id) return;
        this.emit("typing", { convId: id, on: true });
        clearTimeout(this._tt); this._tt = setTimeout(() => this.emit("typing", { convId: id, on: false }), 3500);
      })
      .subscribe(st => { this.typingReady = st === "SUBSCRIBED"; });
  }
  sendTyping() {
    const now = Date.now();
    if (!this.typingCh || !this.typingReady || now - this.lastTypingSent < 2500) return;
    this.lastTypingSent = now;
    this.typingCh.send({ type: "broadcast", event: "typing", payload: { uid: this.me.id } });
  }

  destroy() {
    this.stopPoll();
    try { if (this.ch) sb.removeChannel(this.ch); if (this.typingCh) sb.removeChannel(this.typingCh); } catch {}
  }
}

/* =========================================================== VIEW */
const EMOJI = "😀 😁 😂 🤣 😊 😍 😘 😎 🤔 😅 😢 😭 😡 🙏 👍 👎 👏 🙌 💪 🔥 ✨ 🎉 ❤️ 💙 💯 ✅ ❌ ⚡ 🚀 💻 📱 🌐 🛠️ 📌 📷 📎 ⏰ 👋 🤝 😴 🤯 🥳 😇 🙂 😉 😜 🤗 🫡 👀".split(" ");
export const DEFAULT_QUICK = [
  "Hello! Thanks for reaching out to NOYON X TECH. How can I help you today?",
  "আপনার বার্তার জন্য ধন্যবাদ। আমি শীঘ্রই উত্তর দিচ্ছি।",
  "Could you share more details about your project (features, deadline, budget)?",
  "I'll check this and get back to you shortly."
];
export function getQuickReplies() { try { const v = JSON.parse(localStorage.getItem("nxt-quick") || "null"); return Array.isArray(v) && v.length ? v : DEFAULT_QUICK; } catch { return DEFAULT_QUICK; } }

const fmtText = t => esc(t).replace(/(https?:\/\/[^\s<]+)/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);

export class ChatView {
  constructor({ root, svc, presence, navigate, onInfo, onExit }) {
    Object.assign(this, { root, svc, presence, navigate, onInfo, onExit });
    this.admin = svc.mode === "admin";
    this.id = null; this.filter = "all"; this.q = ""; this.files = []; this.typing = false;
    this.offs = [];
    this.build(); this.bind(); this.drawList();
  }

  build() {
    this.root.innerHTML = `
    <div class="wa" data-mode="${this.svc.mode}">
      <aside class="wa-side">
        <div class="wa-side-head"><h2>${this.admin ? "Inbox" : "Chats"}</h2><span class="wa-rt" title="Realtime status"></span></div>
        <div class="wa-search">${icon("search", 18)}<input type="search" placeholder="${this.admin ? "Search name, email or message" : "Search"}" aria-label="Search chats"></div>
        ${this.admin ? `<div class="wa-chips">${["all", "unread", "open", "closed"].map(f => `<button class="chip ${f === "all" ? "active" : ""}" data-f="${f}">${f[0].toUpperCase() + f.slice(1)}</button>`).join("")}</div>` : ""}
        <div class="wa-list" role="list"></div>
      </aside>
      <section class="wa-main">
        <div class="wa-empty">
          <div class="wa-empty-art">${icon("chat", 54)}</div>
          <h3>${this.admin ? "Select a conversation" : "Your messages"}</h3>
          <p>${this.admin ? "Pick a chat on the left to read and reply in realtime." : "Send a message to NOYON X TECH — replies appear here instantly."}</p>
        </div>
        <div class="wa-conv hidden">
          <header class="wa-head">
            <button class="icon-btn wa-back" aria-label="Back to chats">${icon("back", 22)}</button>
            <button class="wa-peer" type="button"><span class="wa-peer-av"></span><span class="wa-peer-txt"><strong></strong><small></small></span></button>
            <div class="wa-actions"></div>
          </header>
          <div class="wa-scroll"><div class="wa-msgs"></div></div>
          <button class="wa-jump hidden" aria-label="Jump to latest">${icon("chevR", 20)}<b class="badge hidden"></b></button>
          <div class="wa-att hidden"></div>
          <div class="wa-emoji hidden">${EMOJI.map(e => `<button type="button">${e}</button>`).join("")}</div>
          <footer class="wa-compose">
            <button class="icon-btn" data-emoji aria-label="Emoji">${icon("smile", 24)}</button>
            <label class="icon-btn" aria-label="Attach image" title="Attach image">${icon("clip", 22)}<input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden></label>
            <textarea rows="1" placeholder="Type a message" aria-label="Message"></textarea>
            <button class="wa-send" aria-label="Send message">${icon("send", 20)}</button>
          </footer>
        </div>
      </section>
    </div>`;
    const r = this.root;
    this.$ = {
      wa: r.querySelector(".wa"), list: r.querySelector(".wa-list"), search: r.querySelector(".wa-search input"),
      conv: r.querySelector(".wa-conv"), empty: r.querySelector(".wa-empty"), msgs: r.querySelector(".wa-msgs"), scroll: r.querySelector(".wa-scroll"),
      peerAv: r.querySelector(".wa-peer-av"), name: r.querySelector(".wa-peer-txt strong"), status: r.querySelector(".wa-peer-txt small"),
      actions: r.querySelector(".wa-actions"), ta: r.querySelector("textarea"), file: r.querySelector("input[type=file]"),
      att: r.querySelector(".wa-att"), emoji: r.querySelector(".wa-emoji"), jump: r.querySelector(".wa-jump"), rt: r.querySelector(".wa-rt"), compose: r.querySelector(".wa-compose")
    };
  }

  bind() {
    const { $, svc } = this;
    const on = (el, ev, fn, o) => el.addEventListener(ev, fn, o);
    on($.search, "input", debounce(() => { this.q = $.search.value.trim().toLowerCase(); this.drawList(); }, 120));
    this.root.querySelectorAll("[data-f]").forEach(b => on(b, "click", () => {
      this.filter = b.dataset.f; this.root.querySelectorAll("[data-f]").forEach(x => x.classList.toggle("active", x === b)); this.drawList();
    }));
    on($.list, "click", e => { const it = e.target.closest("[data-id]"); if (it) this.navigate(it.dataset.id); });
    on(this.root.querySelector(".wa-back"), "click", () => {
      // a visitor with a single chat has no list to go back to (it would reopen at once), so leave the chat
      if (!this.admin && svc.convs.length <= 1 && this.onExit) this.onExit();
      else this.navigate(null);
    });
    on(this.root.querySelector(".wa-peer"), "click", () => { const c = svc.conv(this.id); if (c && this.admin) this.onInfo?.(c); });
    on($.ta, "input", () => { this.autoGrow(); this.updateSend(); if ($.ta.value) svc.sendTyping(); });
    on($.ta, "keydown", e => { if (e.key === "Enter" && !e.shiftKey && !isCoarse()) { e.preventDefault(); this.send(); } });
    on($.ta, "paste", e => { const fs = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith("image/")); if (fs.length) { e.preventDefault(); this.addFiles(fs); } });
    on(this.root.querySelector(".wa-send"), "click", () => this.send());
    on($.file, "change", () => { this.addFiles([...$.file.files]); $.file.value = ""; });
    on(this.root.querySelector("[data-emoji]"), "click", () => $.emoji.classList.toggle("hidden"));
    on($.emoji, "click", e => { const b = e.target.closest("button"); if (!b) return; this.insertAtCaret(b.textContent); });
    on($.msgs, "click", e => {
      const im = e.target.closest("[data-src]"); if (im) lightbox(im.dataset.src);
      if (e.target.closest("[data-earlier]")) this.earlier();
    });
    on($.scroll, "scroll", () => { if (this.nearBottom()) { $.jump.classList.add("hidden"); this.newBelow = 0; } else $.jump.classList.remove("hidden"); });
    on($.jump, "click", () => this.toBottom(true));
    ["dragover", "dragenter"].forEach(ev => on($.conv, ev, e => { e.preventDefault(); $.conv.classList.add("drop"); }));
    ["dragleave", "drop"].forEach(ev => on($.conv, ev, e => { e.preventDefault(); $.conv.classList.remove("drop"); if (ev === "drop") this.addFiles([...(e.dataTransfer?.files || [])].filter(f => f.type.startsWith("image/"))); }));

    this.offs.push(
      svc.on("list", () => { this.drawList(); this.drawHead(); }),
      svc.on("message", ({ convId, msg, mine }) => { if (convId === this.id) this.appendMsg(msg, mine); }),
      svc.on("replace", ({ convId, tmpId, msg }) => { if (convId === this.id) this.replaceMsg(tmpId, msg); }),
      svc.on("remove", ({ convId, id }) => { if (convId === this.id) this.root.querySelector(`[data-mid="${id}"]`)?.remove(); }),
      svc.on("typing", ({ convId, on }) => { if (convId === this.id) { this.typing = on; this.drawStatus(); } }),
      svc.on("converted", ({ from, to }) => { if (this.id === from) { this.id = to; this.navigate(to, true); } }),
      svc.on("realtime", st => this.drawRt(st)),
      this.presence?.onChange(() => { this.drawList(); this.drawStatus(); })
    );
    this.drawRt(svc.realtime);
  }

  destroy() { this.offs.forEach(f => f && f()); this.offs = []; this.svc.setActive(null); this.svc.openTyping(null); }

  drawRt(st) {
    const ok = st === "SUBSCRIBED", bad = st === "CHANNEL_ERROR" || st === "TIMED_OUT" || st === "CLOSED";
    this.$.rt.className = "wa-rt " + (ok ? "ok" : bad ? "bad" : "");
    this.$.rt.title = ok ? "Realtime connected" : bad ? "Realtime unavailable — auto-refreshing every few seconds" : "Connecting…";
  }

  /* ----- list ----- */
  online(c) { return !!c.peer.brand || !!this.presence?.isOnline(c.peer.id); } // the site owner is always shown online
  preview(c) {
    const l = c.last;
    if (!l) return c.draft ? "Say hello 👋" : "No messages yet";
    const mine = l.sender_id === this.svc.me.id;
    const body = l.image_url && !l.body ? "📷 Photo" : (l.image_url ? "📷 " : "") + (l.body || "");
    return (mine ? "You: " : "") + body;
  }
  drawList() {
    const { svc, $ } = this;
    const items = svc.convs.filter(c => {
      if (this.filter === "unread" && !c.unread) return false;
      if (this.filter === "open" && c.status !== "open") return false;
      if (this.filter === "closed" && c.status !== "closed") return false;
      if (!this.q) return true;
      return [c.peer.name, c.peer.email, c.last?.body].some(x => String(x || "").toLowerCase().includes(this.q));
    });
    $.list.innerHTML = items.map(c => {
      const mine = c.last && c.last.sender_id === svc.me.id;
      const tick = mine && !c.draft ? `<span class="tick ${c.last.read_at ? "read" : ""}">${icon(svc.hasRead && c.last.read_at ? "check2" : "check", 15)}</span>` : "";
      const label = svc.mode === "user" && c.status === "closed" ? `<span class="pill off">Closed</span>` : "";
      return `<button class="wa-item ${c.id === this.id ? "sel" : ""} ${c.unread ? "unread" : ""}" data-id="${esc(c.id)}" role="listitem">
        ${avatar({ name: c.peer.name, url: c.peer.avatar, size: 50, online: this.online(c), brand: c.peer.brand })}
        <span class="wa-item-body">
          <span class="wa-item-top"><strong>${esc(c.peer.name)}</strong><time>${c.draft ? "" : listTime(c.lastAt)}</time></span>
          <span class="wa-item-bot"><span class="wa-prev">${tick}${esc(this.preview(c))}</span>${label}${c.unread ? `<b class="badge wa-badge">${c.unread > 99 ? "99+" : c.unread}</b>` : ""}${this.admin && c.status === "closed" ? '<span class="pill off">Closed</span>' : ""}</span>
        </span></button>`;
    }).join("") || `<div class="wa-none">${this.q || this.filter !== "all" ? "No chats match." : "No conversations yet."}</div>`;
  }

  /* ----- open / head ----- */
  async select(id) {
    const { svc, $ } = this;
    if (!id && svc.mode === "user") {
      const first = svc.convs.find(c => c.status === "open") || svc.convs[0];
      if (first && (isDesktop() || svc.convs.length === 1)) { id = first.id; this.navigate(id, true); }
    }
    if (!id) { this.id = null; svc.setActive(null); $.wa.classList.remove("in-chat"); $.conv.classList.add("hidden"); $.empty.classList.remove("hidden"); this.drawList(); return; }
    if (!svc.conv(id)) { toast("Conversation not found.", "err"); this.navigate(null, true); return; }
    this.id = id; this.typing = false; this.clearFiles();
    $.wa.classList.add("in-chat"); $.empty.classList.add("hidden"); $.conv.classList.remove("hidden");
    $.msgs.innerHTML = '<div class="wa-loading"><span class="spinner"></span></div>';
    await svc.open(id);
    if (this.id !== id) return;
    this.drawHead(); this.drawList(); this.drawMsgs(); this.toBottom();
    if (isDesktop()) $.ta.focus();
  }
  drawHead() {
    const c = this.svc.conv(this.id); if (!c) return;
    const { $ } = this;
    $.peerAv.innerHTML = avatar({ name: c.peer.name, url: c.peer.avatar, size: 42, brand: c.peer.brand, online: this.online(c) });
    $.name.textContent = c.peer.name;
    this.drawStatus();
    const closed = c.status === "closed";
    $.conv.classList.toggle("is-closed", closed);
    $.ta.disabled = closed; $.ta.placeholder = closed ? "This conversation is closed" : "Type a message";
    if (this.admin) {
      $.actions.innerHTML = `<button class="icon-btn" data-quick title="Quick replies" aria-label="Quick replies">${icon("zap", 21)}</button>
        <button class="icon-btn" data-info title="Contact info" aria-label="Contact info">${icon("info", 21)}</button>
        <button class="btn btn-sm btn-ghost" data-status>${closed ? "Reopen" : "Close chat"}</button>`;
      $.actions.querySelector("[data-info]").onclick = () => this.onInfo?.(c);
      $.actions.querySelector("[data-quick]").onclick = e => this.quickMenu(e.currentTarget);
      $.actions.querySelector("[data-status]").onclick = async () => {
        try { await this.svc.setStatus(c.id, closed ? "open" : "closed"); toast(closed ? "Conversation reopened" : "Conversation closed", "ok"); }
        catch (err) { toast(err.message.includes("one_open") || err.code === "23505" ? "This user already has another open conversation." : err.message, "err"); }
      };
    }
  }
  drawStatus() {
    const c = this.svc.conv(this.id); if (!c) return;
    let t;
    if (this.typing) t = "typing…";
    else if (this.online(c)) t = "online";
    else if (this.admin) t = c.peer.last_seen_at ? "last seen " + relTime(c.peer.last_seen_at) : (c.peer.email || "offline");
    else t = "offline · replies as soon as possible";
    this.$.status.textContent = t;
    this.$.status.className = this.typing || this.online(c) ? "live" : "";
  }
  quickMenu(anchor) {
    const items = getQuickReplies();
    const m = modal(`<h3>Quick replies</h3><p class="muted" style="margin-bottom:.8rem">Tap one to put it in the message box.</p><div class="quick-list">${items.map((q, i) => `<button class="quick-item" data-i="${i}">${esc(q)}</button>`).join("")}</div>`);
    m.el.querySelectorAll("[data-i]").forEach(b => b.onclick = () => { this.insertAtCaret(items[b.dataset.i]); m.close(); this.$.ta.focus(); });
  }

  /* ----- messages ----- */
  drawMsgs() {
    const e = this.svc.entry(this.id); if (!e) return;
    let prev = null, html = e.more ? `<div class="wa-earlier"><button class="chip" data-earlier>Load earlier messages</button></div>` : "";
    for (const m of e.list) { html += this.msgHTML(m, prev); prev = m; }
    if (!e.list.length) html += `<div class="wa-hint">${this.admin ? "No messages yet." : "No messages yet. Say hello — you'll hear back here."}</div>`;
    this.$.msgs.innerHTML = html;
    this.$.msgs.dataset.last = e.list.at(-1)?.id || "";
  }
  msgHTML(m, prev) {
    const mine = m.sender_id === this.svc.me.id;
    const newDay = !prev || dayKey(prev.created_at) !== dayKey(m.created_at);
    const first = newDay || !prev || prev.sender_id !== m.sender_id || (new Date(m.created_at) - new Date(prev.created_at) > 5 * 60e3);
    const tick = !mine ? "" : m._tmp ? `<span class="tick">${icon("clock", 13)}</span>` : `<span class="tick ${m.read_at ? "read" : ""}">${icon(this.svc.hasRead && m.read_at ? "check2" : "check", 15)}</span>`;
    return `${newDay ? `<div class="wa-day"><span>${dayLabel(m.created_at)}</span></div>` : ""}
      <div class="wa-row ${mine ? "out" : "in"} ${first ? "first" : ""}" data-mid="${esc(m.id)}" data-t="${esc(m.created_at)}"><div class="wa-bub ${m.image_url ? "has-img" : ""} ${m._tmp ? "sending" : ""}">
        ${m.image_url ? `<button class="wa-img" data-src="${esc(m.image_url)}" aria-label="Open image"><img src="${esc(m.image_url)}" alt="Shared image" loading="lazy"></button>` : ""}
        ${m.body ? `<div class="wa-txt">${fmtText(m.body)}</div>` : ""}
        <span class="wa-meta"><time>${fmtTime(m.created_at)}</time>${tick}</span></div></div>`;
  }
  appendMsg(m, mine) {
    const box = this.$.msgs; if (box.querySelector(`[data-mid="${m.id}"]`)) return;
    box.querySelector(".wa-hint")?.remove();
    const e = this.svc.entry(this.id), idx = e.list.findIndex(x => x.id === m.id);
    const prev = idx > 0 ? e.list[idx - 1] : null;
    const stick = mine || this.nearBottom();
    box.insertAdjacentHTML("beforeend", this.msgHTML(m, prev));
    if (stick) this.toBottom(true);
    else { this.newBelow = (this.newBelow || 0) + 1; const b = this.$.jump.querySelector(".badge"); b.textContent = this.newBelow; b.classList.remove("hidden"); this.$.jump.classList.remove("hidden"); }
  }
  replaceMsg(oldId, m) {
    const el = this.root.querySelector(`[data-mid="${oldId}"]`); if (!el) return;
    const e = this.svc.entry(this.id), idx = e.list.findIndex(x => x.id === m.id);
    const prev = idx > 0 ? e.list[idx - 1] : null;
    const tmp = document.createElement("div"); tmp.innerHTML = this.msgHTML(m, prev);
    const row = tmp.querySelector(".wa-row"); tmp.querySelector(".wa-day")?.remove();
    el.replaceWith(row);
  }
  async earlier() {
    const box = this.$.scroll, h = box.scrollHeight;
    const n = await this.svc.loadEarlier(this.id);
    if (n !== undefined) { this.drawMsgs(); box.scrollTop = box.scrollHeight - h; }
  }
  nearBottom() { const s = this.$.scroll; return s.scrollHeight - s.scrollTop - s.clientHeight < 140; }
  toBottom(smooth) {
    const s = this.$.scroll; this.newBelow = 0; this.$.jump.classList.add("hidden"); this.$.jump.querySelector(".badge").classList.add("hidden");
    const go = () => s.scrollTo({ top: s.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    go(); requestAnimationFrame(go); setTimeout(go, 250); // images may grow the list after layout
  }

  /* ----- composer ----- */
  autoGrow() { const t = this.$.ta; t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 140) + "px"; }
  updateSend() { this.root.querySelector(".wa-send").classList.toggle("ready", !!(this.$.ta.value.trim() || this.files.length)); }
  insertAtCaret(txt) {
    const t = this.$.ta, s = t.selectionStart ?? t.value.length, e = t.selectionEnd ?? s;
    t.value = t.value.slice(0, s) + txt + t.value.slice(e);
    t.selectionStart = t.selectionEnd = s + txt.length; this.autoGrow(); this.updateSend(); if (!isCoarse()) t.focus();
  }
  async addFiles(list) {
    const room = 4 - this.files.length;
    for (const f of list.slice(0, Math.max(room, 0))) {
      try {
        const p = await prepImage(f, { max: 1600 });
        if (p.size > 5 * 1024 * 1024) throw new Error("Image must be 5 MB or smaller.");
        this.files.push(Object.assign(p, { _url: URL.createObjectURL(p) }));
      } catch (err) { toast(err.message, "err"); }
    }
    if (list.length > room) toast("Up to 4 images per message.");
    this.drawAtt();
  }
  clearFiles() { this.files.forEach(f => URL.revokeObjectURL(f._url)); this.files = []; this.drawAtt(); }
  drawAtt() {
    const a = this.$.att;
    a.classList.toggle("hidden", !this.files.length);
    a.innerHTML = this.files.map((f, i) => `<div class="att"><img src="${f._url}" alt=""><button aria-label="Remove image" data-rm="${i}">${icon("x", 14)}</button></div>`).join("");
    a.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { const [x] = this.files.splice(+b.dataset.rm, 1); URL.revokeObjectURL(x._url); this.drawAtt(); });
    this.updateSend();
  }
  async send() {
    if (this.sending) return;
    const { $ } = this, c = this.svc.conv(this.id);
    if (!c || c.status === "closed") return;
    const body = $.ta.value.trim(), files = [...this.files];
    if (!body && !files.length) return;
    this.sending = true; $.emoji.classList.add("hidden");
    $.ta.value = ""; this.autoGrow(); this.files = []; this.drawAtt();
    try { await this.svc.send(this.id, body, files); }
    catch (err) {
      $.ta.value = body; this.files = files; this.drawAtt(); this.autoGrow(); this.updateSend();
      toast("Message not sent: " + (err.message || "unknown error"), "err");
    } finally { this.sending = false; }
  }
}
