// PEWNY EGZAMIN – aplikacja dla uczniów (PWA). Logowanie i dane: Firebase. Bez konfiguracji działa w trybie podglądu.
const CFG = window.PE_CONFIG || {};
const SEED = window.PE_SEED || { students: [], plans: {}, tests: [] };
const DEMO = !CFG.firebase || !CFG.firebase.apiKey || String(CFG.firebase.apiKey).startsWith("WKLEJ");
const APP_URL = CFG.appUrl || location.origin + location.pathname.replace(/index\.html$/, "");

const root = document.getElementById("app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const pad = n => String(n).padStart(2, "0");
const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const today = () => iso(new Date());
const fmtDate = s => { if (!s) return ""; const d = new Date(s + "T12:00:00"); return d.toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "short" }); };
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const clone = o => JSON.parse(JSON.stringify(o));
const isObj = o => o && typeof o === "object" && !Array.isArray(o);
function deepMerge(a, b) { const out = isObj(a) ? { ...a } : {}; for (const [k, v] of Object.entries(b)) out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k], v) : v; return out; }
function genPass() { const c = "abcdefghjkmnpqrstuvwxyz23456789"; let s = ""; for (let i = 0; i < 8; i++) s += c[Math.floor(Math.random() * c.length)]; return s; }

/* ---------------- dane: tryb podglądu ---------------- */
function demoBackend() {
  const KEY = "pe_demo_v1"; let mem = null, cb = null, user = null;
  const seedInto = m => {
    for (const c of ["students", "plans", "tests", "assignments", "results", "planState", "users"]) m[c] = {};
    SEED.students.forEach(({ id, ...s }) => m.students[id] = s);
    Object.entries(SEED.plans).forEach(([k, v]) => m.plans[k] = v);
    SEED.tests.forEach(({ id, ...t }) => m.tests[id] = t);
    m.materials = {}; (SEED.materials || []).forEach(({ id, ...t }) => m.materials[id] = t);
  };
  const load = () => { if (mem) return mem; try { mem = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { } if (!mem) { mem = {}; seedInto(mem); } return mem; };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { } };
  return {
    demo: true,
    onAuth(f) { cb = f; try { user = JSON.parse(sessionStorage.getItem("pe_demo_user") || "null"); } catch (e) { } f(user); },
    async demoLogin(u) { user = u; try { sessionStorage.setItem("pe_demo_user", JSON.stringify(u)); } catch (e) { } cb(u); },
    async logout() { user = null; try { sessionStorage.removeItem("pe_demo_user"); } catch (e) { } cb(null); },
    async login() { throw new Error("W trybie podglądu użyj przycisków poniżej."); },
    async reset() { },
    async get(c, id) { const d = (load()[c] || {})[id]; return d ? { id, ...clone(d) } : null; },
    async list(c, f) { let a = Object.entries(load()[c] || {}).map(([id, d]) => ({ id, ...clone(d) })); if (f) a = a.filter(x => x[f[0]] === f[1]); return a; },
    async since(c, field, iso) { return Object.entries(load()[c] || {}).map(([id, d]) => ({ id, ...clone(d) })).filter(x => (x[field] || "") > iso); },
    async set(c, id, d) { const m = load(); (m[c] = m[c] || {})[id] = clone(d); save(); },
    async update(c, id, d) { const m = load(); m[c] = m[c] || {}; m[c][id] = deepMerge(m[c][id] || {}, clone(d)); save(); },
    async del(c, id) { const m = load(); if (m[c]) delete m[c][id]; save(); },
    watch(c, id, cb) { const d = (load()[c] || {})[id]; setTimeout(() => cb(d ? { id, ...clone(d) } : null), 0); return () => { }; },
    async push(c, id, f, v) { const m = load(); const d = (m[c] || {})[id]; if (d) { d[f] = [...(d[f] || []), v]; save(); } },
    async pull(c, id, f, vs) { const m = load(); const d = (m[c] || {})[id]; if (d) { d[f] = (d[f] || []).filter(x => !vs.includes(x)); save(); } },
    async createLogin() { return "demo-" + rid(); },
    async bulk(c, entries, onProg) { const m = load(); m[c] = m[c] || {}; for (const [id, d] of entries) m[c][id] = deepMerge(m[c][id] || {}, clone(d)); save(); onProg && onProg(entries.length); },
    wipe() { mem = null; try { localStorage.removeItem(KEY); } catch (e) { } }
  };
}

/* ---------------- dane: Firebase ---------------- */
async function fbBackend() {
  const base = "https://www.gstatic.com/firebasejs/10.12.2/";
  const { initializeApp } = await import(base + "firebase-app.js");
  const A = await import(base + "firebase-auth.js");
  const F = await import(base + "firebase-firestore.js");
  const fapp = initializeApp(CFG.firebase);
  const auth = A.getAuth(fapp);
  const db = F.getFirestore(fapp);
  let creator = null;
  const adminEmail = String(CFG.adminEmail || "").toLowerCase();
  return {
    demo: false,
    onAuth(f) {
      A.onAuthStateChanged(auth, async u => {
        if (!u) return f(null);
        if ((u.email || "").toLowerCase() === adminEmail) return f({ uid: u.uid, email: u.email, role: "admin", name: CFG.teacherName || "Laura" });
        let prof = null;
        try { const s = await F.getDoc(F.doc(db, "users", u.uid)); prof = s.exists() ? s.data() : null; } catch (e) { }
        const ids = Array.isArray(prof?.studentIds) && prof.studentIds.length ? prof.studentIds : (prof?.studentId ? [prof.studentId] : []);
        let pick = null; try { pick = localStorage.getItem("pe_sid_" + u.uid); } catch (e) { }
        const sid = ids.includes(pick) ? pick : (prof?.studentId || ids[0] || null), names = prof?.names || {};
        f({ uid: u.uid, email: u.email, role: "student", studentId: sid, studentIds: ids, names, name: names[sid] || prof?.name || u.email });
      });
    },
    login: (e, p) => A.signInWithEmailAndPassword(auth, e, p),
    logout: () => A.signOut(auth),
    reset: e => A.sendPasswordResetEmail(auth, e),
    async get(c, id) { const s = await F.getDoc(F.doc(db, c, id)); return s.exists() ? { ...s.data(), id: s.id } : null; },
    async list(c, f) { const q = f ? F.query(F.collection(db, c), F.where(f[0], "==", f[1])) : F.collection(db, c); const s = await F.getDocs(q); if (s.metadata && s.metadata.fromCache) throw new Error("Brak połączenia z internetem – spróbuj za chwilę."); return s.docs.map(d => ({ ...d.data(), id: d.id })); },
    async since(c, field, iso) { const s = await F.getDocs(F.query(F.collection(db, c), F.where(field, ">", iso))); if (s.metadata && s.metadata.fromCache) throw new Error("Brak połączenia z internetem – spróbuj za chwilę."); return s.docs.map(d => ({ ...d.data(), id: d.id })); },
    set: (c, id, d) => F.setDoc(F.doc(db, c, id), d),
    update: (c, id, d) => F.setDoc(F.doc(db, c, id), d, { merge: true }),
    del: (c, id) => F.deleteDoc(F.doc(db, c, id)),
    watch: (c, id, cb, err) => F.onSnapshot(F.doc(db, c, id), sn => cb(sn.exists() ? { ...sn.data(), id: sn.id } : null), e => err && err(e)),
    push: (c, id, field, v) => F.updateDoc(F.doc(db, c, id), { [field]: F.arrayUnion(v), updatedAt: new Date().toISOString() }),
    pull: (c, id, field, vs) => F.updateDoc(F.doc(db, c, id), { [field]: F.arrayRemove(...vs), updatedAt: new Date().toISOString() }),
    async bulk(c, entries, onProg) {
      for (let i = 0; i < entries.length; i += 400) {
        const b = F.writeBatch(db);
        for (const [id, d] of entries.slice(i, i + 400)) b.set(F.doc(db, c, id), d, { merge: true });
        await b.commit(); onProg && onProg(Math.min(i + 400, entries.length));
      }
    },
    async createLogin(email, pw) {
      if (!creator) creator = initializeApp(CFG.firebase, "creator");
      const ca = A.getAuth(creator);
      const r = await A.createUserWithEmailAndPassword(ca, email, pw);
      const id = r.user.uid; await A.signOut(ca); return id;
    }
  };
}

/* ---------------- stan ---------------- */
let B = null;
const S = { user: null, tab: "dzis", sel: null, showAll: false, view: null, data: null, busy: false };

function askDup(msg, nNew) {
  return new Promise(res => {
    const ov = document.createElement("div"); ov.className = "ov";
    ov.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><header><h2>⚠️ Część już była zadana</h2></header><div class="mb"><p style="white-space:pre-line">${esc(msg)}</p></div><footer><button class="btn" data-r="0">Anuluj</button><button class="btn" data-r="all">Zadaj wszystko, też powtórnie</button>${nNew ? `<button class="btn primary" data-r="skip">Zadaj bez powtórzeń (${nNew})</button>` : ""}</footer></div>`;
    document.body.appendChild(ov);
    ov.addEventListener("click", e => { const b = e.target.closest("[data-r]"); if (b || e.target === ov) { ov.remove(); res(b && b.dataset.r !== "0" ? b.dataset.r : null); } });
  });
}
function ask(msg, okLabel = "Tak") {
  return new Promise(res => {
    const ov = document.createElement("div"); ov.className = "ov";
    ov.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="mb"><p>${esc(msg)}</p></div><footer><button class="btn" data-r="0">Anuluj</button><button class="btn primary" data-r="1">${esc(okLabel)}</button></footer></div>`;
    document.body.appendChild(ov);
    ov.addEventListener("click", e => { const b = e.target.closest("[data-r]"); if (b || e.target === ov) { ov.remove(); res(!!(b && b.dataset.r === "1")); } });
  });
}
function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
function errMsg(e) {
  const c = e && e.code || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return "Nieprawidłowy e-mail lub hasło.";
  if (c.includes("email-already-in-use")) return "Na ten e-mail jest już konto.";
  if (c.includes("weak-password")) return "Hasło musi mieć co najmniej 6 znaków.";
  if (c.includes("invalid-email")) return "To nie wygląda na poprawny e-mail.";
  if (c.includes("permission-denied")) return "Brak uprawnień – sprawdź reguły bazy w Firebase.";
  if (c.includes("too-many-requests")) return "Za dużo prób. Spróbuj za kilka minut.";
  return (e && e.message) || "Coś poszło nie tak.";
}


/* ---------------- rozliczenia (wspólne) ---------------- */
const BAL_FROM = CFG.balanceFrom || "2026-11-01";
const SUBJ = { mat: "matematyka", ang: "angielski" };
const zl = n => (Math.round(n * 100) / 100).toLocaleString("pl-PL", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + " zł";
// jak w aplikacji dla korepetytorki: po północy zaplanowana lekcja z minionego dnia liczy się jako odbyta
const effStatus = l => l.status === "planned" && l.date < today() ? "done" : l.status;
const isCharge = p => p.kind === "charge";
function balanceOf(lessons, payments) {
  const done = lessons.filter(l => effStatus(l) === "done");
  const charges = payments.filter(isCharge), pays = payments.filter(p => !isCharge(p));
  const due = done.reduce((a, l) => a + (Number(l.price) || 0), 0) + charges.reduce((a, c) => a + (Number(c.amount) || 0), 0), paid = pays.reduce((a, p) => a + (Number(p.amount) || 0), 0);
  return { done, charges, pays, due, paid, bal: Math.round((due - paid) * 100) / 100 };
}
/* Które lekcje pokryła która wpłata: wpłaty po kolei (od najstarszej) spłacają lekcje i zaległości po kolei (od najstarszych); nadwyżka idzie na najbliższe zaplanowane lekcje. */
const dShort = d => d ? new Date(d + "T12:00:00").toLocaleDateString("pl-PL", { day: "numeric", month: "short" }) : "";
let PAIDMEMO = {};
/* przeciąganie lekcji w widoku tygodnia: mysz od razu, palec po przytrzymaniu */
let GDRAG = null, GDRAG_SKIP = 0;
function gdragStart(el, x, y) {
  const r = el.getBoundingClientRect(); GDRAG = { el, id: el.dataset.id, x0: x, y0: y, dy: y - r.top, on: false };
}
function gdragMove(x, y) {
  const g = GDRAG; if (!g) return false;
  if (!g.on) { if (Math.hypot(x - g.x0, y - g.y0) < 6) return false; g.on = true; g.el.classList.add("dragging"); g.tip = document.createElement("div"); g.tip.className = "gtip"; document.body.appendChild(g.tip); }
  g.el.style.transform = `translate(${x - g.x0}px, ${y - g.y0}px)`;
  const t = gdragTarget(x, y); g.tip.textContent = t ? `${fmtDate(t.date)} · ${t.time}` : "poza kalendarzem"; g.tip.style.left = x + 14 + "px"; g.tip.style.top = y + 14 + "px"; return true;
}
function gdragTarget(x, y, g = GDRAG) {
  const grid = document.querySelector(".ggrid"); if (!g || !grid) return null;
  const col = [...document.querySelectorAll(".gcol[data-date]")].find(c => { const r = c.getBoundingClientRect(); return x >= r.left && x <= r.right; }); if (!col) return null;
  const r = col.getBoundingClientRect(), PX = Number(grid.dataset.px), h0 = Number(grid.dataset.h0);
  let m = Math.round((h0 * 60 + (y - g.dy - r.top) / PX * 60) / 15) * 15; m = Math.max(6 * 60, Math.min(23 * 60, m));
  return { date: col.dataset.date, time: `${pad(Math.floor(m / 60))}:${pad(m % 60)}` };
}
async function gdragEnd(x, y) {
  const g = GDRAG; GDRAG = null; if (!g) return; if (g.tip) g.tip.remove(); if (!g.on) return;
  GDRAG_SKIP = Date.now(); g.el.classList.remove("dragging"); g.el.style.transform = "";
  const t = gdragTarget(x, y, g), l = S.data.lessons[g.id]; if (!t || !l || (t.date === l.date && t.time === l.time)) return;
  try { await patchDoc("lessons", l.id, { date: t.date, time: t.time, updatedAt: new Date().toISOString() }); toast(`Przeniesiono: ${lzName(l)} → ${fmtDate(t.date)}, ${t.time}`); } catch (e) { toast(errMsg(e)); }
  render();
}
document.addEventListener("mousedown", e => { const el = e.button === 0 && e.target.closest && e.target.closest(".gev[data-drag]"); if (el && S.user && S.user.role === "admin") gdragStart(el, e.clientX, e.clientY); });
document.addEventListener("mousemove", e => { if (GDRAG && gdragMove(e.clientX, e.clientY)) e.preventDefault(); });
document.addEventListener("mouseup", e => { if (GDRAG) gdragEnd(e.clientX, e.clientY); });
document.addEventListener("touchstart", e => { const el = e.target.closest && e.target.closest(".gev[data-drag]"); if (!el || !S.user || S.user.role !== "admin" || e.touches.length > 1) return; const tc = e.touches[0];
  const t = setTimeout(() => { gdragStart(el, tc.clientX, tc.clientY); GDRAG.on = true; el.classList.add("dragging"); GDRAG.tip = document.createElement("div"); GDRAG.tip.className = "gtip"; document.body.appendChild(GDRAG.tip); if (navigator.vibrate) navigator.vibrate(15); gdragMove(tc.clientX + 0.1, tc.clientY); }, 350);
  const cancel = () => clearTimeout(t); el.addEventListener("touchend", cancel, { once: true }); el.addEventListener("touchmove", ev => { const m = ev.touches[0]; if (!GDRAG && Math.hypot(m.clientX - tc.clientX, m.clientY - tc.clientY) > 8) cancel(); }, { once: true }); }, { passive: true });
document.addEventListener("touchmove", e => { if (GDRAG && GDRAG.on) { e.preventDefault(); const m = e.touches[0]; gdragMove(m.clientX, m.clientY); GDRAG.lx = m.clientX; GDRAG.ly = m.clientY; } }, { passive: false });
document.addEventListener("touchend", e => { if (GDRAG && GDRAG.on) { e.preventDefault(); gdragEnd(GDRAG.lx ?? GDRAG.x0, GDRAG.ly ?? GDRAG.y0); } else GDRAG = null; }, { passive: false });
document.addEventListener("click", e => { if (Date.now() - GDRAG_SKIP < 400 && e.target.closest && e.target.closest(".gev")) { e.stopPropagation(); e.preventDefault(); } }, true);
function paidMap(sid) {
  if (PAIDMEMO[sid]) return PAIDMEMO[sid];
  const L = lessonsArr().filter(l => l.studentId === sid), P = Object.values(S.data.payments || {}).filter(p => p.studentId === sid);
  let pool = P.filter(p => !isCharge(p)).reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const done = L.filter(l => effStatus(l) === "done").map(l => ({ d: l.date || "", t: l.time || "", amt: Number(l.price) || 0, id: l.id }))
    .concat(P.filter(isCharge).map(c => ({ d: c.date || "", t: "", amt: Number(c.amount) || 0 }))).sort((a, b) => (a.d + a.t).localeCompare(b.d + b.t));
  const fut = L.filter(l => effStatus(l) === "planned").map(l => ({ d: l.date || "", t: l.time || "", amt: Number(l.price) || 0, id: l.id, fut: 1 })).sort((a, b) => (a.d + a.t).localeCompare(b.d + b.t));
  const m = {};
  for (const x of done.concat(fut)) { if (!(x.amt > 0)) { if (x.id) m[x.id] = "free"; continue; } const st = pool >= x.amt - 0.001 ? "paid" : pool > 0.001 ? "part" : "unpaid"; pool = Math.max(0, pool - x.amt); if (x.id) m[x.id] = st; }
  return (PAIDMEMO[sid] = m);
}
function payChip(l) {
  const s = (S.data.students || {})[l.studentId]; if (!s || s.extBilling || S.user?.role !== "admin") return "";
  const st = effStatus(l); if (st !== "done" && st !== "planned") return ""; const p = paidMap(l.studentId)[l.id];
  if (st === "planned") return p === "paid" ? `<span class="chip ok">opłacona z góry</span>` : "";
  return p === "paid" ? `<span class="chip ok">opłacona</span>` : p === "part" ? `<span class="chip warn">częściowo opłacona</span>` : p === "unpaid" ? `<span class="chip bad">nieopłacona</span>` : "";
}
function payAlloc(lessons, payments) {
  const items = lessons.filter(l => effStatus(l) === "done").map(l => ({ d: l.date || "", amt: Number(l.price) || 0, lab: dShort(l.date) }))
    .concat(payments.filter(isCharge).map(c => ({ d: c.date || "", amt: Number(c.amount) || 0, lab: "zaległość z " + dShort(c.date) })))
    .filter(x => x.amt > 0).sort((a, b) => a.d.localeCompare(b.d));
  const fut = lessons.filter(l => effStatus(l) === "planned").sort((a, b) => ((a.date || "") + (a.time || "")).localeCompare((b.date || "") + (b.time || ""))).map(l => ({ d: l.date || "", amt: Number(l.price) || 0, lab: dShort(l.date), fut: true })).filter(x => x.amt > 0);
  const all = items.concat(fut); all.forEach(x => x.left = x.amt);
  const pays = payments.filter(p => !isCharge(p)).sort((a, b) => ((a.date || "") + (a.createdAt || "")).localeCompare((b.date || "") + (b.createdAt || "")));
  const by = {}; let i = 0;
  for (const p of pays) {
    let rem = Number(p.amount) || 0; const out = by[p.id] = [];
    while (rem > 0.001 && i < all.length) { const x = all[i], take = Math.min(rem, x.left); out.push({ lab: x.lab, part: take < x.amt - 0.001 ? take : 0, amt: x.amt, fut: !!x.fut }); x.left -= take; rem -= take; if (x.left <= 0.001) i++; }
    if (rem > 0.001) out.push({ lab: "nadpłata", part: rem, extra: true });
  }
  return { by, unpaid: items.filter(x => x.left > 0.001) };
}
function coverHtml(list) {
  if (!list || !list.length) return "";
  const f = x => x.extra ? `nadpłata ${zl(x.part)}` : x.lab + (x.part ? ` (${zl(x.part)} z ${zl(x.amt)})` : "");
  const past = list.filter(x => !x.fut && !x.extra), fut = list.filter(x => x.fut), ex = list.filter(x => x.extra);
  return `<span class="small" style="display:block;color:var(--ink-soft,#555)">${past.length ? "za lekcje: " + past.map(f).join(", ") : ""}${fut.length ? `${past.length ? " · " : ""}z góry: ${fut.map(f).join(", ")}` : ""}${ex.length ? `${past.length || fut.length ? " · " : ""}${ex.map(f).join(", ")}` : ""}</span>`;
}
const unpaidHtml = al => al.unpaid.length ? `<p class="small" style="margin:6px 0 0">Nieopłacone: <b>${al.unpaid.map(x => x.lab + (x.left < x.amt - 0.001 ? ` (brakuje ${zl(x.left)})` : "")).join(", ")}</b></p>` : "";
function nextLessons(lessons, n) {
  const t = today(), now = new Date(); const hm = pad(now.getHours()) + ":" + pad(now.getMinutes());
  return lessons.filter(l => l.status !== "cancelled" && l.status !== "moved" && (l.date > t || (l.date === t && (l.time || "99") >= hm))).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, n);
}
function balanceBlock(b) {
  const cls = b.bal > 0 ? "bad" : "ok";
  return `<div class="stat"><span class="small muted">${b.bal > 0 ? "Do zapłaty" : b.bal < 0 ? "Nadpłata" : "Stan"}</span><b style="color:var(--${cls})">${b.bal > 0 ? zl(b.bal) : b.bal < 0 ? zl(-b.bal) : "Wszystko opłacone"}</b><span class="small muted">${b.bal > 0 ? "za odbyte lekcje" : b.bal < 0 ? "nadpłata – na kolejne lekcje" : "dziękuję!"}</span></div>`;
}

const ADMIN_ONLY = ["adminTitle", "adminTopic", "adminSource"];
const pubTest = t => { const o = {}; for (const [k, v] of Object.entries(t)) if (!ADMIN_ONLY.includes(k) && k !== "id" && !k.startsWith("_")) o[k] = v; return o; };
const sortKeys = x => Array.isArray(x) ? x.map(sortKeys) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map(k => [k, sortKeys(x[k])])) : x;
const stable = x => JSON.stringify(sortKeys(x));
let SYNCING = false, SYNC_INFO = null, LAST_ACT = 0;
document.addEventListener("click", () => { LAST_ACT = Date.now(); }, true);
function syncBadge() {
  let b = document.getElementById("syncBadge");
  if (!SYNC_INFO) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement("div"); b.id = "syncBadge"; b.style.cssText = "position:fixed;left:12px;bottom:12px;font-size:12px;padding:6px 10px;border-radius:99px;background:var(--surface);color:var(--muted);z-index:50"; document.body.appendChild(b); }
  b.textContent = `Aktualizuję testy w bazie: ${SYNC_INFO.done}/${SYNC_INFO.total}`;
}
async function syncLocalTests(results, noWrite) {
  const taken = new Set(results.map(r => r.testId)); const used = new Set(Object.values(S.data.assignments || {}).map(x => x.testId)); const jobs = []; let SY = {}; try { SY = JSON.parse(localStorage.getItem("pe_synced") || "{}"); } catch (x) { } const h = x => { let n = 0; const t = stable(x); for (let i = 0; i < t.length; i++) n = (n * 31 + t.charCodeAt(i)) | 0; return String(n); }; const mark = id => p => { SY[id] = h(p); try { localStorage.setItem("pe_synced", JSON.stringify(SY)); } catch (x) { } }; const RB = Object.getPrototypeOf(B) || B;
  const sameShape = (x, y) => Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((q, i) => q.type === y[i].type && JSON.stringify(q.c) === JSON.stringify(y[i].c));
  for (const lt of (window.PE_ARKUSZE || [])) {
    const pub = pubTest(lt); const fs = S.data.tests[lt.id];
    let stale = false;
    if (fs) {
      const { id: _i, _pub, _local, ...cur } = fs;
      if (!taken.has(lt.id) && stable(cur) !== stable(pub)) { if (SY[lt.id] === h(pub)) { } else if (used.has(lt.id)) jobs.push(() => RB.set("tests", lt.id, pub).then(() => mark(lt.id)(pub))); else stale = true; }
      else if (taken.has(lt.id) && stable(cur.questions) !== stable(pub.questions) && sameShape(cur.questions, pub.questions)) { jobs.push(() => RB.update("tests", lt.id, { questions: pub.questions, yt: pub.yt || "", title: pub.title, topic: pub.topic, instructions: pub.instructions })); fs.questions = pub.questions; }
      else if (cur.title !== pub.title || cur.topic !== pub.topic || cur.instructions !== pub.instructions || (pub.yt || "") !== (cur.yt || "")) jobs.push(() => RB.update("tests", lt.id, { title: pub.title, topic: pub.topic, instructions: pub.instructions, yt: pub.yt || "" }));
    }
    S.data.tests[lt.id] = { ...(fs && taken.has(lt.id) ? fs : pub), id: lt.id, _pub: pub, _local: !fs || stale, title: lt.adminTitle || lt.title, topic: lt.adminTopic || lt.topic };
  }
  if (noWrite || !jobs.length || SYNCING) return;
  SYNCING = true; console.info("sync tests:", jobs.length); SYNC_INFO = { done: 0, total: jobs.length };
  (async () => {
    try {
      await new Promise(r => setTimeout(r, 15000));
      for (const f of jobs) {
        while (Date.now() - LAST_ACT < 15000) await new Promise(r => setTimeout(r, 3000));
        syncBadge(); await f().catch(e => console.warn("sync test", e)); SYNC_INFO.done++;
      }
    } finally { SYNCING = false; SYNC_INFO = null; syncBadge(); }
  })();
}

let TESTS_SYNCED = false;
async function fullTestsCheck() {
  let last = 0; try { last = Number(localStorage.getItem("pe_tests_full") || 0); } catch (x) { }
  if (Date.now() - last < 7 * 864e5 || !S.data || S.user?.role !== "admin") return;
  const all = await B.list("tests"); const local = new Set((window.PE_ARKUSZE || []).map(t => t.id));
  const only = all.filter(t => !local.has(t.id)); let added = 0;
  for (const t of only) if (!S.data.tests[t.id]) { S.data.tests[t.id] = t; added++; }
  try { localStorage.setItem("pe_fs_only", JSON.stringify(only.map(t => t.id))); localStorage.setItem("pe_tests_full", String(Date.now())); } catch (x) { }
  if (added && !document.querySelector(".ov") && !(S.view && S.view.type === "test")) render();
}
async function loadAdmin(light) {
  const by = a => Object.fromEntries(a.map(x => [x.id, x]));
  if (light && S.data && S.data.tests) {
    /* Oszczędzanie odczytów bazy (darmowy limit 50 tys./dzień): między pełnymi odświeżeniami (co 30 min) pobieramy tylko nowe wyniki uczniów. */
    let lastFull = 0; try { lastFull = Number(localStorage.getItem("pe_full_light") || 0); } catch (x) { }
    if (Date.now() - lastFull < 10 * 60000 && B.since) {
      const from = new Date(Math.min(lastRefresh || Date.now(), CACHE_AT || Date.now()) - 5 * 60000).toISOString(); CACHE_AT = 0;
      const got = (await Promise.all([B.since("results", "submittedAt", from), B.since("results", "doneAt", from)].map(p => p.catch(() => [])))).flat();
      for (const r of got) S.data.results[r.id] = r;
      const [stu, les, pay] = await Promise.all([["students", "updatedAt"], ["lessons", "updatedAt"], ["payments", "createdAt"]].map(([c, f]) => B.since(c, f, from).catch(() => [])));
      for (const x of stu) S.data.students[x.id] = x; for (const x of les) S.data.lessons[x.id] = x; for (const x of pay) S.data.payments[x.id] = x;
      const tomb = await B.get("settings", "deletions").catch(() => null);
      for (const v of Object.values((tomb && tomb.items) || {})) if (v.at >= from && S.data[v.c] && S.data[v.c][v.id]) delete S.data[v.c][v.id];
      const need = [...new Set(got.map(r => r.testId).filter(id => id && !S.data.tests[id]))];
      (await Promise.all(need.map(id => B.get("tests", id).catch(() => null)))).filter(Boolean).forEach(t => S.data.tests[t.id] = t);
      return;
    }
    try { localStorage.setItem("pe_full_light", String(Date.now())); } catch (x) { }
    const L = ["students", "assignments", "results", "planState", "mathProgress", "lessons", "payments", "engProgress"];
    const got = await Promise.all(L.map(c => B.list(c)));
    if (!got[0].length && Object.keys(S.data.students || {}).length) throw new Error("pusta lista uczniów – zostawiam poprzednie dane");
    L.forEach((c, i) => { S.data[c] = by(got[i]); });
    return;
  }
  const [students, plans, assignments, results, planState, mathProgress, materials, lessons, payments, engProgress] = await Promise.all(["students", "plans", "assignments", "results", "planState", "mathProgress", "materials", "lessons", "payments", "engProgress"].map(c => B.list(c)));
  if (!students.length && !DEMO && S.data && Object.keys(S.data.students || {}).length) throw new Error("pusta lista uczniów – zostawiam poprzednie dane");
  // testy z bazy pobieramy tylko te potrzebne (zadane, z wynikami albo istniejące tylko w bazie) – pełna lista testów to kilka MB
  let fsOnly = []; try { fsOnly = JSON.parse(localStorage.getItem("pe_fs_only") || "[]"); } catch (x) { }
  const need = [...new Set([...assignments.map(a => a.testId), ...results.map(r => r.testId), ...fsOnly].filter(Boolean))];
  const tests = (await Promise.all(need.map(id => B.get("tests", id).catch(() => null)))).filter(Boolean);
  setTimeout(() => fullTestsCheck().catch(() => {}), 5000);;
  const settingsApp = await B.get("settings", "app").catch(() => null);
  const results0 = results;
  S.data = { settings: settingsApp || {}, students: by(students), plans: by(plans), tests: by(tests), assignments: by(assignments), results: by(results), planState: by(planState), mathProgress: by(mathProgress), materials: (() => { const fsM = by(materials); const out = { ...Object.fromEntries((SEED.materials || []).map(m => [m.id, m])), ...fsM }; for (const m of SEED.materials || []) if (m.v && (!fsM[m.id] || (fsM[m.id].v || 0) < m.v)) out[m.id] = m; return out; })(), lessons: by(lessons), payments: by(payments), engProgress: by(engProgress) };
  if (TESTS_SYNCED) { await syncLocalTests(results0, true); return; }
  TESTS_SYNCED = true; await syncLocalTests(results0);
  setTimeout(() => trimRemovedResults().then(fixOpenMax).catch(e => console.warn("trim", e)), 8000);
  setTimeout(async () => { for (const id of ["649759f3-6cfc-4b6a-9830-ab5a591ea703", "7b6a72ed-4d27-423c-a8fc-8eaac658a845"]) { const st = S.data.students && S.data.students[id]; if (st && st.hidePay === undefined) { try { await B.update("students", id, { hidePay: true }); st.hidePay = true; } catch (e) { console.warn("hidePay", e); } } } }, 3000);
}
/* Stała punktacja: maksimum zawsze = zamknięte + otwarte (wcześniej przed oceną otwartych liczyło się tylko maksimum zamkniętych). Raz na wynik (pole maxV). */
async function fixOpenMax() {
  const RB = Object.getPrototypeOf(B) || B;
  for (const [id, r] of Object.entries(S.data.results || {})) {
    if (r.fc || (r.maxV || 0) >= 1 || typeof r.score !== "number") continue;
    const a = S.data.assignments[r.assignmentId || id]; if (a && a.only) continue;
    const t = S.data.tests[r.testId] || (window.PE_ARKUSZE || []).find(x => x.id === r.testId); if (!t || !t.questions) continue;
    const om = openMax(t); if (!om) continue;
    const cm = r.closedMax ?? maxTest(t), full = cm + om, upd = { maxV: 1 };
    if (r.max !== full) upd.max = full;
    if (r.firstMax != null && r.firstMax === cm) upd.firstMax = full;
    try { await RB.update("results", r.assignmentId || id, upd); Object.assign(r, upd); } catch (e) { console.warn("fixOpenMax", id, e); }
  }
}
/* Wyniki starszych matur: przelicz bez zadań usuniętych z arkuszy (poza wymaganiami od matury 2025). Raz na wynik (pole trim). */
const TRIM_V = 1;
async function trimRemovedResults() {
  const ARK = Object.fromEntries((window.PE_ARKUSZE || []).filter(t => t.questions && t.questions.some(q => q.removed)).map(t => [t.id, t]));
  for (const r of Object.values(S.data.results || {})) {
    const t = ARK[r.testId]; if (!t || (r.trim || 0) >= TRIM_V) continue;
    const a = S.data.assignments[r.assignmentId]; if (a && a.only) continue; // poprawki liczone osobno
    const cs = scoreTest(t, r.answers || {}, r.over), live = Object.keys(r.openPts || {}).filter(k => !(t.questions[k] || {}).removed).length;
    const upd = { closedScore: cs, closedMax: maxTest(t), score: cs + openSum(t, r.openPts), max: maxTest(t) + openMax(t), trim: TRIM_V };
    try { await Object.getPrototypeOf(B).update.call(B, "results", r.assignmentId || r.id, upd); Object.assign(r, upd); } catch (e) { console.warn("trim", r.id, e); }
  }
}
async function loadStudent(light) {
  const sid = S.user.studentId;
  const [assignments, results, lessons, payments, settings, me, engP, mathP] = await Promise.all([B.list("assignments", ["studentId", sid]), B.list("results", ["studentId", sid]), B.list("lessons", ["studentId", sid]).catch(() => []), B.list("payments", ["studentId", sid]).catch(() => []), B.get("settings", "app").catch(() => null), B.get("students", sid).catch(() => null), B.get("engProgress", sid).catch(() => null), B.get("mathProgress", sid).catch(() => null)]);
  const testIds = [...new Set(assignments.map(a => a.testId).filter(Boolean))];
  const tests = {};
  const prevT = (light && S.data && S.data.tests) || {};
  await Promise.all(testIds.map(async id => { if (prevT[id]) { tests[id] = prevT[id]; return; } const t = await B.get("tests", id).catch(e => { console.warn("test", id, e); return null; }); if (t) tests[id] = t; }));
  S.data = { assignments: Object.fromEntries(assignments.map(a => [a.id, a])), results: Object.fromEntries(results.map(r => [r.assignmentId || r.id, r])), tests, lessons, payments, settings, me, engP, mathP };
}

/* ---------------- ramka ---------------- */
const ADMIN_TABS = [["dzis", "Dziś"], ["kalendarz", "Kalendarz"], ["uczniowie", "Uczniowie"], ["platnosci", "Płatności"], ["zgory", "Rozliczenie z góry"], ["zadania", "Zadania domowe"], ["maturzysci", "Matura angielski"], ["matematyka", "Matura matematyka"], ["materialy", "Materiały"], ["testy", "Bank testów"], ["gry", "Gry"], ["notatki", "Notatki"], ["sklep", "Sklep"], ["ustawienia", "Ustawienia"]];
ADMIN_TABS.push(["wplaty", "Ostatnie wpłaty"]);
const NAV_GROUPS = [["dzis", "Dziś", ["dzis"]], ["kalendarz", "Kalendarz", ["kalendarz"]], ["uczniowie", "Uczniowie", ["uczniowie"]], ["platnosci", "Płatności", ["platnosci", "zgory", "wplaty"]], ["zad", "Zadania i materiały", ["zadania", "materialy", "testy", "gry", "notatki", "sklep"]], ["matura", "Matura", ["maturzysci", "matematyka"]], ["ustawienia", "Ustawienia", ["ustawienia"]]];
const SUB_LABELS = { zadania: "Zadania domowe", materialy: "Materiały", testy: "Bank testów", gry: "Gry", notatki: "Notatki", sklep: "Sklep", maturzysci: "Angielski", matematyka: "Matematyka" };
const groupOf = t => NAV_GROUPS.find(g => g[2].includes(t)) || NAV_GROUPS[0];
S.lastSub = {};
function subNav() { const g = groupOf(S.tab); if (g[0] !== "zad" && g[0] !== "matura") return ""; return `<div class="subtabs" role="tablist" style="margin-bottom:4px">${g[2].map(k => `<button data-act="tab" data-k="${k}" aria-selected="${S.tab === k}">${SUB_LABELS[k]}</button>`).join("")}</div>`; }
function frame(inner) {
  const u = S.user;
  const tabs = u && u.role === "admin" && !S.view ? `<nav class="tabs">${NAV_GROUPS.map(([g, l, ks]) => `<button data-act="tab" data-k="${ks.includes(S.tab) ? S.tab : (S.lastSub[g] && g !== "platnosci" ? S.lastSub[g] : ks[0])}" ${ks.includes(S.tab) ? 'aria-current="page"' : ""}>${l}</button>`).join("")}</nav>` : "";
  const pv = S.preview ? `<div class="pvbar"><span>👁 Podgląd: tak widzi aplikację <b>${esc(S.user.name)}</b>. Nic tu nie zapisuje się na koncie ucznia.</span><button class="btn sm" data-act="endPreview">← Wróć do swojego widoku</button></div>` : "";
  return `${pv}<header class="top"><div class="wrap topin ${tabs ? "" : "solo"}"><span class="brand"><span class="dot"></span>PEWNY EGZAMIN</span>
  ${u && u.role === "student" && (u.studentIds || []).length > 1 ? `<span class="seg sw" role="group" aria-label="Przełącz ucznia">${u.studentIds.map(id => `<button data-act="switchStu" data-id="${id}" aria-pressed="${id === u.studentId}">${esc((u.names || {})[id] || "Uczeń")}</button>`).join("")}</span>` : ""}${u ? `<span class="who">${esc(u.name || u.email)}${B.demo ? ' <span class="chip mus">podgląd</span>' : ""}<button class="btn sm ghost" data-act="logout">Wyloguj</button></span>` : ""}${tabs}</div></header>
  <main class="wrap">${inner}</main>`;
}
function installHint() {
  if (window.matchMedia && matchMedia("(display-mode: standalone)").matches) return "";
  let dismissed = false; try { dismissed = localStorage.getItem("pe_install_hidden") === "1"; } catch (e) { }
  if (dismissed) return "";
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  return `<div class="install"><span>📲 Dodaj aplikację na ekran telefonu: ${ios ? "w Safari kliknij <b>Udostępnij</b> → <b>Do ekranu początkowego</b>." : "w menu przeglądarki (⋮) wybierz <b>Zainstaluj aplikację</b> lub <b>Dodaj do ekranu głównego</b>."}</span><button class="btn sm ghost" data-act="hideInstall">Ukryj</button></div>`;
}

/* ---------------- logowanie ---------------- */
function renderLogin(msg) {
  const demoBtns = B.demo ? `<div class="notice"><b>Tryb podglądu</b><span class="small">Aplikacja nie jest jeszcze połączona z Firebase, więc dane zapisują się tylko w tej przeglądarce. Wejdź jako:</span>
    <div class="chips"><button class="btn sm primary" data-act="demoAdmin">Laura (nauczycielka)</button>${SEED.students.map(s => `<button class="btn sm" data-act="demoStudent" data-id="${s.id}">${esc(s.name)}</button>`).join("")}</div></div>` : "";
  root.innerHTML = frame(`<div class="login"><div class="logo"><b>PEWNY EGZAMIN</b><span>Strefa ucznia</span></div>
  ${demoBtns}
  <form class="panel" id="loginForm"><label class="f">E-mail<input type="email" name="email" autocomplete="username" required></label>
  <label class="f">Hasło<input type="password" name="pw" autocomplete="current-password" required></label>
  ${msg ? `<div class="notice bad small">${esc(msg)}</div>` : ""}
  <button class="btn primary block" type="submit">Zaloguj się</button>
  <button class="btn ghost sm" type="button" data-act="forgot">Nie pamiętam hasła</button></form></div>`);
}

/* ---------------- uczeń ---------------- */
function resultFor(aid) { return S.data.results[aid]; }

function studentResults() {
  const me = S.data.me || {}; const subs = me.subjects || [];
  const engOn = !!S.data.engP || subs.some(x => x.subject === "ang" && x.level === "PR") || (me.level === "PR" && /angielski/.test(me.subjectLabel || ""));
  const mathOn = !!S.data.mathP || !!me.mathMatura;
  const res = (x) => x && x.done ? (typeof x.pct === "number" ? pctChip(x.pct) : '<span class="chip ok">✓ zrobione</span>') : '<span class="muted small">–</span>';
  const avgOf = xs => { const p = xs.filter(x => x && x.done && typeof x.pct === "number"); return p.length ? Math.round(p.reduce((a, x) => a + x.pct, 0) / p.length) : null; };
  let out = "";
  if (engOn) {
    const t = (S.data.engP || {}).topics || {}; const V = ENG_AREAS.map((_, i) => t["v" + pad(i + 1)]), W = ENG_AREAS.map((_, i) => t["w" + pad(i + 1)]);
    const av = avgOf(V), aw = avgOf(W);
    out += `<section class="panel"><h2>Matura z angielskiego – działy</h2><div class="stats"><div class="stat"><span class="small muted">Testy ze słownictwa</span><b>${V.filter(x => x && x.done).length}/14${av === null ? "" : " · " + av + "%"}</b></div><div class="stat"><span class="small muted">Wypracowania</span><b>${W.filter(x => x && x.done).length}/14${aw === null ? "" : " · " + aw + "%"}</b></div></div>
    <details><summary class="small" style="cursor:pointer;color:var(--accent);font-weight:600">Pokaż wyniki z każdego działu</summary><div class="tablewrap"><table><thead><tr><th>Dział</th><th>Test</th><th>Wypracowanie</th></tr></thead><tbody>${ENG_AREAS.map((n, i) => `<tr><td style="white-space:normal">${i + 1}. ${esc(n)}</td><td>${res(V[i])}</td><td>${res(W[i])}</td></tr>`).join("")}</tbody></table></div></details></section>`;
  }
  if (mathOn) {
    const t = (S.data.mathP || {}).topics || {}; const M = MATH_TOPICS.map((_, i) => t[tkey(i)]); const am = avgOf(M);
    out += `<section class="panel"><h2>Matura z matematyki – działy</h2><div class="stats"><div class="stat"><span class="small muted">Działy zrobione</span><b>${M.filter(x => x && x.done).length}/${MATH_TOPICS.length}</b></div><div class="stat"><span class="small muted">Średni wynik</span><b>${am === null ? "–" : am + "%"}</b></div></div>
    <details><summary class="small" style="cursor:pointer;color:var(--accent);font-weight:600">Pokaż wyniki z każdego działu</summary><div class="tablewrap"><table><thead><tr><th>Dział</th><th>Wynik</th></tr></thead><tbody>${MATH_TOPICS.map((n, i) => `<tr><td style="white-space:normal">${i + 1}. ${esc(n)}</td><td>${res(M[i])}</td></tr>`).join("")}</tbody></table></div></details></section>`;
  }
  return out;
}
function dueChip(a) {
  if (!a.due) return '<span class="chip">bez terminu</span>';
  const d = Math.round((new Date(a.due + "T00:00:00") - new Date(today() + "T00:00:00")) / 864e5);
  const txt = d < 0 ? `opóźnione · ${-d} ${plural(-d, "dzień", "dni", "dni")}` : d === 0 ? "termin: dziś!" : d === 1 ? "termin: jutro" : `termin: ${fmtDate(a.due)}${d <= 7 ? ` · za ${d} dni` : ""}`;
  return `<span class="chip ${d < 0 ? "bad" : d <= 1 ? "warn" : "acc"}" style="white-space:nowrap;font-weight:700">${txt}</span>`;
}
function lateBanner(todo) {
  const lim = new Date(Date.now() - 7 * 864e5); const wk = `${lim.getFullYear()}-${String(lim.getMonth() + 1).padStart(2, "0")}-${String(lim.getDate()).padStart(2, "0")}`;
  const old = todo.filter(a => a.due && a.due < wk); if (!old.length) return "";
  const nm = a => esc(ownKind(a) ? (a.title || "Zadanie") : ((a.only ? "Poprawa: " : "") + ((S.data.tests[a.testId] || {}).title || "Test")));
  return `<section class="panel" role="alert" style="border:2px solid var(--bad);background:var(--bad-soft)"><h2 style="margin:0 0 6px;color:var(--bad)">⚠️ ${old.length === 1 ? "Masz zadanie" : `Masz ${old.length} ${plural(old.length, "zadanie", "zadania", "zadań")}`} opóźnione ponad tydzień</h2><p class="small" style="margin:0 0 6px">Zrób je jak najszybciej – bez tego trudno będzie iść dalej z materiałem.</p><ul class="small" style="margin:0;padding-left:18px">${old.map(a => `<li><b>${nm(a)}</b> – termin minął ${esc(fmtDate(a.due))}</li>`).join("")}</ul></section>`;
}
/* Kiedy uczeń oddał zadanie względem terminu (termin = do końca dnia). */
function lateOf(a, r) {
  if (!a || !r) return null; const when = r.submittedAt || r.doneAt; if (!when) return null;
  const dt = new Date(when); if (isNaN(dt)) return null; const day = dt.toLocaleDateString("sv-SE");
  const at = `${fmtDate(day)}, ${dt.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })}`;
  const days = a.due ? Math.round((new Date(day + "T00:00:00") - new Date(a.due + "T00:00:00")) / 864e5) : null;
  return { at, days, due: a.due, by: r.by };
}
function lateChip(a, r, long) {
  const L = lateOf(a, r); if (!L || L.by === "teacher") return "";
  const tip = `Oddane: ${L.at}${L.due ? ` · termin: ${fmtDate(L.due)}` : ""}${a.createdAt ? ` · zadane: ${fmtDate(String(a.createdAt).slice(0, 10))}` : ""}`;
  if (L.days == null) return long ? `<span class="chip" title="${esc(tip)}">oddane ${esc(L.at)}</span>` : "";
  if (L.days <= 0) return `<span class="chip ok" title="${esc(tip)}" style="white-space:nowrap">✓ w terminie${long ? ` · ${esc(L.at)}` : ""}</span>`;
  return `<span class="chip bad" title="${esc(tip)}" style="white-space:nowrap;font-weight:700">⏰ ${L.days} ${plural(L.days, "dzień", "dni", "dni")} po terminie${long ? ` · oddane ${esc(L.at)}` : ""}</span>`;
}
function punctuality(list) {
  const xs = list.map(a => lateOf(a, S.data.results[a.id])).filter(L => L && L.days != null && L.by !== "teacher");
  if (!xs.length) return ""; const ok = xs.filter(L => L.days <= 0).length, late = xs.filter(L => L.days > 0);
  const avg = late.length ? Math.round(late.reduce((s, L) => s + L.days, 0) / late.length * 10) / 10 : 0;
  return `<span class="chip ${ok === xs.length ? "ok" : ok / xs.length >= .7 ? "warn" : "bad"}" title="Liczone dla oddanych zadań z terminem">Terminowość: ${ok}/${xs.length} w terminie${late.length ? ` · spóźnione średnio ${String(avg).replace(".", ",")} ${avg % 1 ? "dnia" : plural(avg, "dzień", "dni", "dni")}` : ""}</span>`;
}
function waitChip(a) {
  if (!a.due) return '<span class="chip">czeka</span>';
  const d = Math.round((new Date(a.due + "T00:00:00") - new Date(today() + "T00:00:00")) / 864e5);
  return d < 0 ? `<span class="chip bad" style="white-space:nowrap;font-weight:700" title="Termin minął ${fmtDate(a.due)}">opóźnione · ${-d} ${plural(-d, "dzień", "dni", "dni")}</span>`
    : d === 0 ? '<span class="chip warn" style="white-space:nowrap">termin dziś</span>' : '<span class="chip">czeka</span>';
}
function customCard(a, r, late) {
  if (a.kind === "game") return `<div class="row" style="align-items:flex-start"><span class="grow"><b>🎮 ${esc(a.title || "Gra")}</b><span class="small muted">${esc(gameTypeLabel(a.gameType))}${r && a.due ? " · termin: " + fmtDate(a.due) : ""}</span></span><button class="btn sm ${r ? "" : "primary"}" data-act="stuGame" data-id="${a.id}">${r ? "Zagraj jeszcze raz" : "Zagraj"}</button>${r ? `<span class="chip ok">${r.max ? `${r.score}/${r.max}` : "zrobione"}</span>` : dueChip(a)}</div>`;
  const pdf = a.kind === "material" ? `<button class="btn sm" data-act="stuOpenMat" data-id="${a.id}">Otwórz</button><button class="btn sm" data-act="stuPdf" data-id="${a.id}">PDF</button>` : "";
  return `<div class="row" style="align-items:flex-start"><span class="grow"><b>${esc(a.title || "Zadanie")}</b>${a.desc ? `<span class="small" style="white-space:pre-wrap;display:block;margin-top:4px">${esc(a.desc)}</span>` : ""}${r && a.due ? `<span class="small muted">termin: ${fmtDate(a.due)}</span>` : ""}</span>
  ${pdf}${r ? '<span class="chip ok">zrobione</span>' : `${dueChip(a)}<button class="btn sm ghost" data-act="doneCustom" data-id="${a.id}" style="white-space:nowrap">☐ Oznacz jako zrobione</button>`}</div>`;
}
const ownKind = a => a.kind === "custom" || a.kind === "material" || a.kind === "game";
const kindLabel = a => a.kind === "game" ? "gra" : a.kind === "custom" ? "zadanie własne" : a.kind === "material" ? (a.atLesson ? "materiał · dany na lekcji" : "materiał (PDF)") : "test";
const taskTitle = a => ownKind(a) ? (a.title || "Zadanie własne") : (a.only ? "Poprawa: " : "") + ((S.data.tests[a.testId] || {}).title || a.testId) + (a.only ? ` (${a.only.length} ${plural(a.only.length, "zadanie", "zadania", "zadań")})` : "");
const splitKey = key => { const i = (key || "").search(/^##\s*Słówka/m); return i < 0 ? "" : key.slice(i); };
const givenTo = (sid, matId) => Object.values(S.data.assignments || {}).filter(a => a.studentId === sid && a.kind === "material" && a.matId === matId);
const matGivenNames = matId => [...new Set(Object.values(S.data.assignments || {}).filter(a => a.kind === "material" && a.matId === matId).map(a => sName(a.studentId)))];
function printDoc({ title, category, body, extra }) {
  let pa = document.getElementById("printArea"); if (!pa) { pa = document.createElement("div"); pa.id = "printArea"; document.body.appendChild(pa); }
  pa.innerHTML = `<div class="pbrand"><span>PEWNY EGZAMIN</span><span>${esc((MAT_CATS.find(c => c[0] === category) || ["", ""])[1])}</span></div>
  <div class="namebox"><span>Imię i nazwisko:</span><span>Data:</span></div><h1>${esc(title)}</h1><div class="md">${md(body || "")}</div>${extra || ""}`;
  const old = document.title; document.title = title.replace(/[:·]/g, " -").replace(/\s+/g, " ");
  setTimeout(() => { window.print(); document.title = old; }, 50);
}
function showMaterial(a) {
  const ov = document.createElement("div"); ov.className = "ov";
  ov.innerHTML = `<div class="modal" role="dialog" aria-modal="true" style="max-width:820px;width:100%"><header><h2>${esc(a.title || "Materiał")}</h2><button class="x" data-x>×</button></header>
  <div class="mb">${matKey(a.matId) ? `<p class="small muted" style="margin:0 0 8px">✏️ Wpisuj odpowiedzi w luki, klikaj wybrane opcje, a przy każdym zadaniu naciśnij „Sprawdź”.</p>` : ""}<div class="md">${matKey(a.matId) ? imd(a.body || "", matKey(a.matId), "a_" + a.id) : md(a.body || "")}</div>${a.vocab ? `<hr><div class="md">${md(a.vocab)}</div>` : ""}</div>
  <footer><button class="btn" data-pdf>Pobierz PDF</button><button class="btn primary" data-x>Zamknij</button></footer></div>`;
  document.body.appendChild(ov); imdLoadUid("a_" + a.id); ov.querySelectorAll(".izad[data-z]").forEach(sec => imdCross(sec));
  ov.addEventListener("click", e => { if (e.target === ov || e.target.closest("[data-x]")) ov.remove(); else if (e.target.closest("[data-pdf]")) { ov.remove(); printDoc({ title: a.title, category: a.category, body: a.body, extra: a.vocab ? `<div class="pbreak md">${md(a.vocab)}</div>` : "" }); } });
}
function assignFormHtml(sid) {
  const st = Object.values(S.data.students).sort((a, b) => a.name.localeCompare(b.name, "pl"));
  const ts = Object.values(S.data.tests).sort((a, b) => a.title.localeCompare(b.title, "pl"));
  return `<div class="frow">
  ${sid ? `<input type="hidden" name="sid" value="${sid}">` : `<label class="f">Uczeń<select name="sid" required>${st.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></label>`}
  <label class="f">Rodzaj<select name="kind" data-kindsel><option value="custom">Zadanie własne</option><option value="material">Materiał (zestaw PDF)</option><option value="test">Test z banku</option></select></label>
  <label class="f">Termin wykonania<input type="date" name="due" value="${defaultDue(sid)}" data-due></label></div>
  <div class="acts" data-duebtns><span class="small muted">Termin:</span><button type="button" class="btn sm ghost" data-due-set="next">do następnej lekcji</button><button type="button" class="btn sm ghost" data-due-set="week">za tydzień</button><button type="button" class="btn sm ghost" data-due-set="none">bez terminu</button><span class="small muted" data-due-info>${dueInfo(sid)}</span></div>
  <div data-kind="custom" style="display:grid;gap:12px"><label class="f">Tytuł<input name="title" placeholder="np. Zadania maturalne z funkcji"></label>
  <label class="f">Opis (opcjonalnie)<textarea name="desc" rows="3" placeholder="np. Arkusz maj 2023, zadania 5–12. Rozwiązania przynieś na lekcję."></textarea></label></div>
  <div data-kind="material" hidden style="display:grid;gap:8px"><input type="search" data-filter-for="mid" placeholder="Wpisz, żeby wyszukać materiał, np. zestaw 05, PLUS, praca" autocomplete="off"><label class="f">Materiał<select name="mid">${Object.values(S.data.materials || {}).sort((a, b) => (a.no || 0) - (b.no || 0)).map(m => { const g = sid ? givenTo(sid, m.id) : []; return `<option value="${m.id}">${g.length ? "✓ " : ""}${esc(m.title)}${g.length ? " (już dostał/a)" : ""}</option>`; }).join("")}</select></label><span class="small muted">Uczeń zobaczy przycisk „Pobierz PDF” – zestaw bez odpowiedzi, ze słówkami na końcu.</span></div>
  <div data-kind="test" hidden style="display:grid;gap:8px"><input type="search" data-filter-for="tid" placeholder="Wpisz, żeby wyszukać test, np. liczby, matura 2023, czytanka" autocomplete="off"><label class="f">Test<select name="tid">${ts.map(t => `<option value="${t.id}">${esc(t.title)} (${esc(t.level || "")})</option>`).join("")}</select></label></div>
  ${sid ? "" : `<details data-more-st><summary class="small" style="cursor:pointer">+ Zadaj też innym uczniom <span class="small muted" data-more-n></span></summary><div style="display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:8px">${st.map(s => `<label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="sids" value="${s.id}">${esc(s.name)}</label>`).join("")}</div></details>`}
  <div data-basket hidden style="display:grid;gap:6px;border:1px dashed var(--line);border-radius:10px;padding:10px"><span class="small muted">Lista do zadania (jeden termin):</span><div data-basket-list style="display:flex;flex-wrap:wrap;gap:6px"></div></div>
  <div class="acts"><button type="button" class="btn ghost" data-add-item>+ Dodaj do listy i wybierz kolejne</button><button class="btn primary" type="submit" data-submit-lbl>Zadaj</button></div>`;
}
async function addCustom(sid, title, desc, due) {
  const id = rid(); const a = { studentId: sid, kind: "custom", title, desc: desc || "", due: due || "", createdAt: new Date().toISOString() };
  await B.set("assignments", id, a); S.data.assignments[id] = { id, ...a }; return id;
}
function giveTestModal(tid) {
  const t = S.data.tests[tid]; if (!t) return;
  const had = sid => Object.values(S.data.assignments).filter(a => a.studentId === sid && a.testId === tid);
  const g = [...new Set(Object.values(S.data.assignments).filter(a => a.testId === tid).map(a => sName(a.studentId)))];
  openModal({ title: `Zadaj: ${t.title}`, submit: "Zadaj", body: `${g.length ? `<p class="small">Już dostali: <b>${esc(g.join(", "))}</b></p>` : ""}
  <label class="f">Uczeń<select name="sid" required><option value="">Wybierz ucznia…</option>${activeStudents().map(s => `<option value="${s.id}">${had(s.id).length ? "✓ " : ""}${esc(s.name)}</option>`).join("")}</select></label>
  <details><summary class="small" style="cursor:pointer">+ Zadaj też innym uczniom</summary><div style="display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:8px">${activeStudents().map(s => `<label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="sids" value="${s.id}">${had(s.id).length ? "✓ " : ""}${esc(s.name)}</label>`).join("")}</div></details>
  <label class="f">Termin wykonania<input type="date" name="due" value="${weekAhead()}" data-due></label>
  <div class="acts"><span class="small muted">Termin:</span><button type="button" class="btn sm ghost" data-due-set="next">do następnej lekcji</button><button type="button" class="btn sm ghost" data-due-set="week">za tydzień</button><button type="button" class="btn sm ghost" data-due-set="none">bez terminu</button><span class="small muted" data-due-info></span></div>
  <p class="small muted">Kilka różnych testów z jednym terminem zadasz w „Zadania domowe” → „+ Dodaj do listy”.</p>`,
    onMount: (f, ov) => wireDue(ov),
    onSubmit: async fd => {
      const sids = [...new Set([String(fd.get("sid") || ""), ...fd.getAll("sids")].filter(Boolean))]; if (!sids.length) { toast("Wybierz ucznia."); return false; }
      const dup = sids.filter(sid => had(sid).length); let go = sids;
      if (dup.length) { const r = await askDup(`Ten test dostał/a już: ${dup.map(sName).join(", ")}.`, sids.length - dup.length); if (!r) return false; if (r === "skip") go = sids.filter(x => !dup.includes(x)); }
      const due = String(fd.get("due") || "");
      for (const sid of go) await addAssignment(sid, tid, due); sids.length = 0; sids.push(...go);
      toast(`Zadane: ${sids.map(sName).join(", ")}`); return true;
    } });
}
function giveMatModal(m) {
  const g = matGivenNames(m.id);
  openModal({ title: `Daj: ${m.title}`, submit: "Zapisz", body: `${g.length ? `<p class="small">Już dostali: <b>${esc(g.join(", "))}</b></p>` : ""}
  <label class="f">Uczeń<select name="sid" required><option value="">Wybierz ucznia…</option>${activeStudents().map(s => `<option value="${s.id}">${givenTo(s.id, m.id).length ? "✓ " : ""}${esc(s.name)}</option>`).join("")}</select></label>
  <label class="check"><input type="radio" name="how" value="app" checked> Zadaj w aplikacji – uczeń pobierze PDF bez odpowiedzi</label>
  <label class="check"><input type="radio" name="how" value="lesson"> Dałam na lekcji – tylko zapisz, że go ma</label>
  <label class="f">Termin wykonania (przy zadaniu w aplikacji)<input type="date" name="due" value="${weekAhead()}" data-due></label>
  <div class="acts"><span class="small muted">Termin:</span><button type="button" class="btn sm ghost" data-due-set="next">do następnej lekcji</button><button type="button" class="btn sm ghost" data-due-set="week">za tydzień</button><button type="button" class="btn sm ghost" data-due-set="none">bez terminu</button><span class="small muted" data-due-info></span></div>`,
    onMount: (f, ov) => wireDue(ov),
    onSubmit: async fd => { const sid = String(fd.get("sid") || ""); if (!sid) { toast("Wybierz ucznia."); return false; } const ok = await giveMaterial(sid, m, { due: String(fd.get("due") || ""), atLesson: fd.get("how") === "lesson" }); if (ok) toast("Zapisane"); return ok; } });
}
async function giveMaterial(sid, m, { due = "", atLesson = false, noAsk = false } = {}) {
  const was = givenTo(sid, m.id);
  if (was.length && !noAsk && !(await ask(`${sName(sid)} dostał/a już „${m.title}” (${fmtDate((was[0].createdAt || "").slice(0, 10))}). Dać jeszcze raz?`, "Daj mimo to"))) return false;
  const id = rid(); const now = new Date().toISOString();
  const a = { studentId: sid, kind: "material", matId: m.id, title: m.title, category: m.category || "", body: m.body || "", vocab: splitKey(m.key), due: atLesson ? "" : due, atLesson, createdAt: now };
  await B.set("assignments", id, a); S.data.assignments[id] = { id, ...a };
  if (atLesson) { const r = { assignmentId: id, studentId: sid, kind: "material", doneAt: now, by: "teacher" }; await B.set("results", id, r); S.data.results[id] = r; }
  return true;
}
function currentItem(f) {
  const k = f.get("kind");
  if (k === "test") { const id = f.get("tid"); const t = S.data.tests[id]; return id && t ? { kind: "test", id, label: t.title } : null; }
  if (k === "material") { const id = f.get("mid"); const m = (S.data.materials || {})[id]; return m ? { kind: "material", id, label: m.title } : null; }
  const title = String(f.get("title") || "").trim(); return title ? { kind: "custom", title, desc: String(f.get("desc") || "").trim(), label: title } : null;
}
async function submitAssign(f) {
  const items = f.getAll("item").map(x => JSON.parse(x));
  const sids = [...new Set([f.get("sid"), ...f.getAll("sids")].filter(Boolean))];
  if (items.length || sids.length > 1) {
    const list = items.length ? items : [currentItem(f)].filter(Boolean);
    if (!list.length) { toast(f.get("kind") === "custom" ? "Wpisz tytuł zadania." : "Wybierz, co zadać."); return false; }
    const due = f.get("due");
    const isDup = (sid, it) => (it.kind === "test" && Object.values(S.data.assignments).some(a => a.studentId === sid && a.testId === it.id)) || (it.kind === "material" && givenTo(sid, it.id).length > 0);
    const dup = []; let tot = 0; for (const sid of sids) for (const it of list) { tot++; if (isDup(sid, it)) dup.push(`${sName(sid)}: ${it.label}`); }
    let skip = false; if (dup.length) { const r = await askDup(`Już było zadane:\n${dup.slice(0, 10).join("\n")}${dup.length > 10 ? `\n…i ${dup.length - 10} więcej` : ""}`, tot - dup.length); if (!r) return false; skip = r === "skip"; }
    S.busy = true; let n = 0;
    try { for (const sid of sids) for (const it of list) { if (skip && isDup(sid, it)) continue;
      if (it.kind === "test") await addAssignment(sid, it.id, due);
      else if (it.kind === "material") await giveMaterial(sid, S.data.materials[it.id], { due, noAsk: true });
      else await addCustom(sid, it.title, it.desc, due);
      n++; } } catch (e) { toast(errMsg(e)); S.busy = false; return false; }
    S.busy = false; toast(`Zadane: ${n} ${n === 1 ? "zadanie" : n < 5 ? "zadania" : "zadań"}${sids.length > 1 ? ` (${sids.length} uczniów)` : ""}${due ? " · termin " + fmtDate(due) : ""}`); return true;
  }
  const sid = f.get("sid"), due = f.get("due");
  if (f.get("kind") === "test") {
    if (!f.get("tid")) { toast("Wybierz test."); return false; }
    const was = Object.values(S.data.assignments).find(a => a.studentId === sid && a.testId === f.get("tid"));
    if (was && !(await askDup(`${sName(sid)} dostał/a już ten test${was.due ? " (termin " + fmtDate(was.due) + ")" : ""}.`, 0))) return false;
    await addAssignment(sid, f.get("tid"), due);
  }
  else if (f.get("kind") === "material") {
    const m = S.data.materials[f.get("mid")]; if (!m) { toast("Wybierz materiał."); return false; }
    if (!(await giveMaterial(sid, m, { due }))) return false;
  }
  else { const title = String(f.get("title") || "").trim(); if (!title) { toast("Wpisz tytuł zadania."); return false; } await addCustom(sid, title, String(f.get("desc") || "").trim(), due); }
  toast("Zadane"); return true;
}
function nextLessonDate(sid) { if (!sid) return null; const t = today(); const l = Object.values(S.data.lessons || {}).filter(x => x.studentId === sid && x.status === "planned" && x.date > t).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0]; return l ? l.date : null; }
const weekAhead = () => iso(new Date(Date.now() + 7 * 864e5));
function defaultDue(sid) { return nextLessonDate(sid) || weekAhead(); }
function dueInfo(sid) { const d = nextLessonDate(sid); return d ? `najbliższa lekcja: ${fmtDate(d)}` : (sid ? "brak zaplanowanej lekcji" : ""); }
function wireDue(scope) {
  scope.querySelectorAll("form").forEach(f => {
    const due = f.querySelector("[data-due]"); if (!due || f.dataset.dueWired) return; f.dataset.dueWired = "1";
    const sidOf = () => (f.querySelector("[name=sid]") || {}).value;
    const mark = () => { const v = due.value, nx = nextLessonDate(sidOf()); f.querySelectorAll("[data-due-set]").forEach(b => { const k = b.dataset.dueSet; b.setAttribute("aria-pressed", String(k === "none" ? !v : k === "next" ? !!v && v === nx : !!v && v === weekAhead() && v !== nx)); }); };
    f.addEventListener("click", e => { const b = e.target.closest("[data-due-set]"); if (!b) return; const k = b.dataset.dueSet; due.value = k === "next" ? (nextLessonDate(sidOf()) || weekAhead()) : k === "week" ? weekAhead() : ""; if (k === "next" && !nextLessonDate(sidOf())) toast("Brak zaplanowanej lekcji – ustawiłam termin za tydzień."); else toast(due.value ? "Termin: " + fmtDate(due.value) : "Bez terminu"); mark(); if (k === "week") b.setAttribute("aria-pressed", "true"); });
    due.addEventListener("change", mark); mark();
    const sel = f.querySelector("select[name=sid]"); if (sel) sel.addEventListener("change", () => { due.value = defaultDue(sel.value); const i = f.querySelector("[data-due-info]"); if (i) i.textContent = dueInfo(sel.value); mark(); });
  });
}
function wireFilter(scope) {
  scope.querySelectorAll("[data-filter-for]").forEach(inp => {
    if (inp.dataset.wired) return; inp.dataset.wired = "1";
    const sel = inp.closest("form").querySelector(`select[name=${inp.dataset.filterFor}]`); if (!sel) return;
    const all = [...sel.options].map(o => ({ v: o.value, t: o.textContent, n: norm(o.textContent) }));
    inp.addEventListener("input", () => {
      const words = norm(inp.value).split(/\s+/).filter(Boolean); const cur = sel.value;
      const hit = all.filter(o => words.every(w => o.n.includes(w)));
      sel.innerHTML = hit.map(o => `<option value="${esc(o.v)}">${esc(o.t)}</option>`).join("") || `<option value="">— nic nie pasuje —</option>`;
      if (hit.some(o => o.v === cur)) sel.value = cur;
      sel.size = hit.length > 1 && words.length ? Math.min(hit.length, 6) : 0;
    });
    inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); sel.size = 0; sel.focus(); } });
    sel.addEventListener("change", () => { sel.size = 0; });
  });
}
function wireKind(scope) {
  wireDue(scope); wireFilter(scope);
  const sel = scope.querySelector("[data-kindsel]"); if (!sel) return;
  const upd = () => scope.querySelectorAll("[data-kind]").forEach(d => { d.hidden = d.dataset.kind !== sel.value; });
  sel.addEventListener("change", upd); upd();
  const form = sel.closest("form"); if (!form || form.dataset.basketWired) return; form.dataset.basketWired = "1";
  const box = form.querySelector("[data-basket]"), lst = form.querySelector("[data-basket-list]"), btn = form.querySelector("[data-submit-lbl]");
  const refresh = () => { const n = lst.children.length; const ns = form.querySelectorAll("[name=sids]:checked").length; if (box) box.hidden = !n;
    const extra = [...new Set([...(form.querySelector("[name=sid]") ? [form.querySelector("[name=sid]").value] : []), ...[...form.querySelectorAll("[name=sids]:checked")].map(x => x.value)])].length;
    const mn = form.querySelector("[data-more-n]"); if (mn) mn.textContent = ns ? `(zaznaczono ${ns})` : "";
    if (btn) btn.textContent = n ? `Zadaj wszystko z listy (${n})${extra > 1 ? ` · ${extra} uczniów` : ""}` : extra > 1 ? `Zadaj ${extra} uczniom` : "Zadaj"; };
  form.addEventListener("change", e => { if (e.target.name === "sids" || e.target.name === "sid") refresh(); });
  form.addEventListener("click", e => {
    const rm = e.target.closest("[data-rm-item]"); if (rm) { rm.parentElement.remove(); refresh(); return; }
    if (!e.target.closest("[data-add-item]")) return;
    const it = currentItem(new FormData(form)); if (!it) { toast(sel.value === "custom" ? "Wpisz tytuł zadania." : "Wybierz, co dodać."); return; }
    if ([...lst.querySelectorAll("input[name=item]")].some(x => { const o = JSON.parse(x.value); return o.kind === it.kind && (o.id ? o.id === it.id : o.title === it.title); })) { toast("To już jest na liście."); return; }
    const chip = document.createElement("span"); chip.className = "chip"; chip.style.cssText = "display:inline-flex;gap:6px;align-items:center";
    chip.innerHTML = `${esc(it.label)}<input type="hidden" name="item" value="${esc(JSON.stringify(it))}"><button type="button" class="btn sm ghost" data-rm-item aria-label="Usuń z listy" style="padding:0 4px">×</button>`;
    lst.appendChild(chip);
    if (it.kind === "custom") { form.querySelector("[name=title]").value = ""; form.querySelector("[name=desc]").value = ""; }
    refresh(); toast("Dodano do listy");
  });
  refresh();
}
async function markCustomDone(aid) {
  if (S.preview) { toast("To tylko podgląd – nic nie zapisuję."); throw new Error("Podgląd – bez zapisu."); }
  const a = S.data.assignments[aid]; const sid = S.user.role === "admin" ? a.studentId : S.user.studentId;
  const r = { assignmentId: aid, studentId: sid, kind: "custom", doneAt: new Date().toISOString(), by: S.user.role === "admin" ? "teacher" : "student" };
  await B.set("results", aid, r); S.data.results[aid] = r;
}
/* ---------- podgląd widoku ucznia (dla Laury) ---------- */
function previewAs(sid) {
  const st = S.data.students[sid]; if (!st) return;
  const A = Object.values(S.data.assignments).filter(a => a.studentId === sid);
  const tests = {}; for (const a of A) if (a.testId && S.data.tests[a.testId]) { const t = S.data.tests[a.testId]; tests[a.testId] = { ...(t._pub || t), id: a.testId }; }
  const results = {}; for (const r of Object.values(S.data.results)) if (r.studentId === sid) results[r.assignmentId || r.id] = r;
  S.preview = { user: S.user, data: S.data, tab: S.tab, view: S.view };
  S.data = { assignments: Object.fromEntries(A.map(a => [a.id, a])), results, tests, lessons: Object.values(S.data.lessons).filter(l => l.studentId === sid), payments: Object.values(S.data.payments).filter(p => p.studentId === sid), settings: S.data.settings, me: st, engP: S.data.engProgress[sid] || null, mathP: S.data.mathProgress[sid] || null };
  const sib = st.uid ? Object.values(S.preview.data.students).filter(x => x.uid === st.uid && !x.archived) : [];
  S.user = { role: "student", studentId: sid, name: st.name, uid: "preview", ...(sib.length > 1 ? { studentIds: sib.map(x => x.id), names: Object.fromEntries(sib.map(x => [x.id, x.name])) } : {}) }; S.view = null;
  undoBtn(); render(); window.scrollTo(0, 0);
}
function endPreview() { const p = S.preview; if (!p) return; S.user = p.user; S.data = p.data; S.tab = p.tab; S.view = p.view; S.preview = null; undoBtn(); render(); }
const ARCH_DAYS = 14;
function isArch(a) { return a.archived === true; }
const isMatTest = id => !!id && Object.values(MATURA_RE).some(re => re instanceof RegExp && (re.test(id) || re.test(String(id).replace(/-s$/, ""))));
const isFuture = a => !!(a.sched && a.from && a.from > today()); // tylko zadania zaplanowane z polem sched pojawiają się od daty "from"
function renderStudent() {
  if (!S.user.studentId) { root.innerHTML = frame(`<div class="notice bad">Twoje konto nie jest jeszcze przypisane do ucznia. Napisz do swojej korepetytorki.</div>`); return; }
  if (S.view && S.view.type === "test") return renderTest();
  if (S.view && S.view.type === "note") return renderNote();
  if (S.view && S.view.type === "game") return renderGame();
  if (S.stab === "notatki") { root.innerHTML = frame(renderNotatki()); return; }
  if (S.stab === "tablica") { root.innerHTML = frame(stuTabs() + renderBoard(S.user.studentId)); return; }
  if (S.stab === "sklep" && (S.data.me || {}).noShop) S.stab = "zad";
  if (S.stab === "sklep") { root.innerHTML = frame(renderSklep()); return; }
  const as = Object.values(S.data.assignments).filter(a => !isFuture(a)).sort((a, b) => (a.due || "").localeCompare(b.due || ""));
  const stuArch = a => isArch(a) && !(isMatTest(a.testId) && resultFor(a.id));
  const arch = as.filter(stuArch).reverse(); const live = as.filter(a => !stuArch(a));
  const todo = live.filter(a => !resultFor(a.id)).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999")), done0 = live.filter(a => resultFor(a.id)).reverse();
  const done = done0.filter(a => !isKidIn(a, done0));
  const kidTxt = a => { const ks = kidsIn(a, done0); return ks.length ? `<span class="small muted" style="display:block;margin-top:3px">↻ ${ks.map((x, i) => { const rr = resultFor(x.id); return `poprawa${ks.length > 1 ? " " + (i + 1) : ""}: ${resPend(rr) ? "czeka na ocenę" : rr.score + "/" + rr.max}`; }).join(" · ")}</span>` : ""; };
  const card = a => { const t = S.data.tests[a.testId]; const r = resultFor(a.id); const late = !r && a.due && a.due < today();
    if (ownKind(a)) return customCard(a, r, late);
    return `<button class="row" data-act="openTest" data-id="${a.id}"><span class="grow"><b>${a.only ? "Poprawa: " : ""}${esc(t ? t.title : "Test")}${a.only ? ` <span class="chip">${a.only.length} ${plural(a.only.length, "zadanie", "zadania", "zadań")}</span>` : ""}</b><span class="small muted">${t && t.topic ? esc(t.topic) : ""}${r && a.due ? (t && t.topic ? " · " : "") + "termin: " + fmtDate(a.due) : ""}</span>${r ? kidTxt(a) : ""}</span>
    ${r ? (resPend(r) ? pendChip(resPend(r)) : `<span class="chip ${pctCls(pct(r.score, r.max))}">${r.score}/${r.max} · ${pct(r.score, r.max)}%</span>`) : dueChip(a)}</button>`; };
  const nx = nextLessons(S.data.lessons || [], 3); const b = balanceOf(S.data.lessons || [], S.data.payments || []), AL = payAlloc(S.data.lessons || [], S.data.payments || []);
  const bank = S.data.settings && S.data.settings.bank; const month = new Date().toLocaleDateString("pl-PL", { month: "long", year: "numeric" });
  const title = S.data.settings && S.data.settings.titleTpl ? S.data.settings.titleTpl.replace("{imie}", S.user.name).replace("{miesiac}", month) : "";
  const top = `<section class="panel"><h2>Najbliższa lekcja</h2>${nx.length ? `<p style="font-size:20px;font-weight:600">${esc(fmtDate(nx[0].date))}, ${esc(nx[0].time || "")} <span class="chip acc">${esc(SUBJ[nx[0].subject] || nx[0].subject || "")}</span></p>${nx.length > 1 ? `<p class="small muted">Potem: ${nx.slice(1).map(l => esc(fmtDate(l.date) + ", " + (l.time || ""))).join(" · ")}</p>` : ""}` : '<p class="empty">Brak zaplanowanych lekcji.</p>'}</section>
  ${S.data.me && S.data.me.hidePay ? "" : `<section class="panel"><h2>Płatności</h2><div class="stats">${balanceBlock(b)}</div>
  ${unpaidHtml(AL)}${b.pays.length ? `<div class="tablewrap"><table><thead><tr><th>Data wpłaty</th><th>Kwota</th><th>Za lekcje</th></tr></thead><tbody>${b.pays.sort((x, y) => (y.date || "").localeCompare(x.date || "")).map(p => `<tr><td>${esc(fmtDate(p.date))}</td><td>${zl(Number(p.amount) || 0)}</td><td style="white-space:normal">${coverHtml(AL.by[p.id])}</td></tr>`).join("")}</tbody></table></div>` : ""}
  ${bank && bank.account ? `<details><summary class="small" style="cursor:pointer;color:var(--accent);font-weight:600">Dane do przelewu</summary><p class="small" style="margin-top:8px">Odbiorca: ${esc(bank.recipient || "")}<br>Numer konta: <b style="user-select:all">${esc(bank.account)}</b>${title ? `<br>Tytuł: ${esc(title)}` : ""}</p></details>` : ""}</section>`}`;
  root.innerHTML = frame(`${installHint()}${stuTabs()}<div class="head"><div><p class="eyebrow">Twoje konto</p><h1>Cześć, ${esc(S.user.name.split(" ")[0])}!</h1></div></div>${lateBanner(todo)}${top}${studentResults()}${studentMatury()}
  <section class="list"><h2>Do zrobienia</h2>${todo.length ? todo.map(card).join("") : '<p class="empty">Wszystko zrobione. 🎉</p>'}${(() => { const fut = Object.values(S.data.assignments).filter(a => isFuture(a) && !isArch(a)).map(a => a.from).sort(); return fut.length ? `<p class="small muted" style="margin:6px 2px">Zaplanowane: jeszcze ${fut.length} ${plural(fut.length, "zadanie", "zadania", "zadań")} z serii – kolejne pojawi się ${esc(fmtDate(fut[0]))}.</p>` : ""; })()}</section>
  <section class="list"><h2>Zrobione</h2>${done.length ? done.map(card).join("") : '<p class="empty">Tu pojawią się Twoje wyniki.</p>'}</section>
  ${arch.length ? `<details class="list" style="margin-top:8px"><summary style="cursor:pointer"><h2 style="display:inline">Archiwum (${arch.length})</h2></summary><div class="list" style="margin-top:10px">${arch.map(card).join("")}</div></details>` : ""}`);
}

/* ---------------- test (rozwiązywanie i przegląd) ---------------- */
function groupQuestions(t) {
  const groups = (t.passages || []).map((p, i) => ({ p, i, qs: [] }));
  const loose = [];
  (t.questions || []).forEach((q, n) => { if (q.removed) return; const g = groups[q.p ?? (groups.length ? 0 : -1)]; (g ? g.qs : loose).push(n); });
  if (loose.length || !groups.length) groups.push({ p: null, i: -1, qs: loose });
  return groups;
}
function passageHtml(p) {
  const paras = String(p.text || "").split(/\n\s*\n/).map(x => { const m = x.match(/^\[([A-H])\]\s*/); return `<p>${m ? `<span class="pl">${m[1]}</span> ` : ""}${esc(m ? x.slice(m[0].length) : x)}</p>`; }).join("");
  return `<div class="passage">${p.title ? `<h3>${esc(p.title)}</h3>` : ""}${p.intro ? `<p class="small muted">${esc(p.intro)}</p>` : ""}${paras}</div>`;
}
/* ---------- zdjęcia rozwiązań zadań otwartych ---------- */
function compressImg(file, maxW = 1280, q = 0.6) {
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => { const im = new Image(); im.onerror = rej; im.onload = () => { const sc = Math.min(1, maxW / Math.max(im.width, im.height)); const c = document.createElement("canvas"); c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc); const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", q)); }; im.src = fr.result; }; fr.readAsDataURL(file); });
}
function shrinkData(url, maxW, q) { return new Promise(res => { const im = new Image(); im.onload = () => { const sc = Math.min(1, maxW / Math.max(im.width, im.height)); const c = document.createElement("canvas"); c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc); const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", q)); }; im.src = url; }); }
async function fitPhotos(photos) {
  const size = p => Object.values(p).flat().reduce((a, u) => a + u.length, 0);
  let out = photos; const steps = [[1100, 0.55], [900, 0.5], [750, 0.45], [600, 0.4]];
  for (const [w, q] of steps) { if (size(out) < 850000) break; const n = {}; for (const [k, arr] of Object.entries(out)) n[k] = await Promise.all(arr.map(u => shrinkData(u, w, q))); out = n; }
  return size(out) < 950000 ? out : null;
}
function photoBox(n, list, editable) {
  return `<div class="phs">${(list || []).map((u, i) => `<span class="ph"><img src="${u}" alt="Zdjęcie rozwiązania ${i + 1}" data-zoom>${editable ? `<button type="button" class="phx" data-act="phDel" data-n="${n}" data-i="${i}" aria-label="Usuń zdjęcie">×</button>` : ""}</span>`).join("")}
  ${editable ? `<label class="btn sm mustard phadd">📷 Dodaj zdjęcie rozwiązania<input type="file" accept="image/*" data-photo="${n}" hidden multiple></label>` : ""}</div>`;
}
const openMax = t => t.questions.reduce((s, q) => s + (q.type === "open" && !q.removed ? q.pts || 0 : 0), 0);
const liveQ = t => (t.questions || []).map((q, n) => [q, n]).filter(([q]) => !q.removed); // zadania usunięte (poza wymaganiami) zostają w tablicy, żeby nie przesunąć numerów odpowiedzi
/* ---------- poprawa: test złożony tylko z wybranych zadań ---------- */
const grpKey = q => String(q.label || "").replace(/\.\d+\.?$/, "").replace(/\.$/, "");
/* Termin do kolejki: jeśli zadanie ma niezrobioną poprawę, liczy się termin poprawy. */
function effDueMap() { const m = {}; for (const x of Object.values(S.data.assignments || {})) if (x.redoOf && !S.data.results[x.id] && x.due && (!m[x.redoOf] || x.due > m[x.redoOf])) m[x.redoOf] = x.due; return m; }
const redosOf = a => a ? Object.values(S.data.assignments || {}).filter(x => x.redoOf === a.id).sort((x, y) => String(x.createdAt || "").localeCompare(String(y.createdAt || ""))) : [];
function redoBadge(a, r) {
  const rs = redosOf(a); let h = "";
  if (rs.length) { const last = rs[rs.length - 1], done = !!S.data.results[last.id]; h += ` <span class="chip ${done ? "ok" : "warn"}" title="Błędne zadania zadane ponownie">↻ poprawa: ${done ? "zrobiona" : "czeka"}</span>`; }
  if (r && r.firstScore != null && !a.only) h += ` <span class="chip" title="Wynik po poprawie, pierwotnie ${r.firstScore}/${r.firstMax ?? r.max}">było ${r.firstScore}/${r.firstMax ?? r.max}</span>`;
  return h;
}
/* Poprawa i poprawa poprawy to jeden łańcuch: zawsze liczymy od PIERWOTNEGO zadania (wyniki poprawek i tak się do niego scalają). */
function chainRoot(a) { let x = a, g = 0; while (x && x.redoOf && S.data.assignments[x.redoOf] && g++ < 20) x = S.data.assignments[x.redoOf]; return x; }
const chainRedos = root => root ? Object.values(S.data.assignments || {}).filter(x => x.redoOf && x.id !== root.id && chainRoot(x) === root).sort((x, y) => String(x.createdAt || "").localeCompare(String(y.createdAt || ""))) : [];
const chainPending = root => chainRedos(root).filter(x => !S.data.results[x.id]);
/* Listy zadań: poprawy nie stoją jako osobne wiersze, tylko pod swoim pierwotnym zadaniem. */
const isKidIn = (a, list) => !!(a.redoOf && chainRoot(a) && chainRoot(a) !== a && list.includes(chainRoot(a)));
const kidsIn = (root, list) => list.filter(x => isKidIn(x, list) && chainRoot(x) === root).sort((x, y) => String(x.createdAt || "").localeCompare(String(y.createdAt || "")));
const groupOpen = a => !S.data.results[a.id] || chainPending(a).length > 0;
const resChip = r => resPend(r) ? pendChip(resPend(r)) : `<span class="chip ${pctCls(pct(r.score, r.max))}">${r.score}/${r.max}</span>`;
/* Co zaznaczyć do poprawy: po wcześniejszej poprawie – tylko jej zadania, które dalej są źle; inaczej wszystkie błędne. */
function redoPick(root, t, r) { const w = wrongIdx(t, r); const done = chainRedos(root).filter(x => S.data.results[x.id]); const last = done[done.length - 1]; if (!last || !last.only) return w; const o = new Set(last.only); return w.filter(i => o.has(i)); }
function redoInfo(a) {
  return chainRedos(chainRoot(a)).map(x => { const r = S.data.results[x.id]; const n = (x.only || []).length;
    return `<span class="chip ${r ? "ok" : "warn"}" style="white-space:nowrap">Zadano ponownie: ${n} ${plural(n, "zadanie", "zadania", "zadań")}${x.due ? " · termin " + fmtDate(x.due) : ""} · ${r ? (resPend(r) ? "zrobione · ⚠️ do oceny" : `zrobione ${r.score}/${r.max}`) : "czeka"}</span>`; }).join("");
}
function subsetTest(t, only) {
  if (!only || !only.length) return t;
  const shown = new Set();
  const qs = only.map(i => {
    const q = { ...t.questions[i], _orig: i };
    const g = grpKey(q);
    if (!q.imgs) { for (let j = i - 1; j >= 0; j--) { const p = t.questions[j]; if (grpKey(p) !== g) break; if (p.imgs) { if (!shown.has(g)) { q.imgs = p.imgs; if (p.tr) q.tr = p.tr; } break; } } }
    if (q.imgs) shown.add(g);
    if (q.label && !q.label.startsWith("Zadanie") && q.imgs) {/* nagłówek grupy pokazany */ }
    return q;
  });
  return { ...t, questions: qs, title: t.title, _only: only };
}
const testForAssign = a => { const t = S.data.tests[a.testId]; if (!t) return null; return a.only ? subsetTest({ id: a.testId, ...t }, a.only) : { id: a.testId, ...t }; };
function wrongIdx(t, r) {
  const out = []; t.questions.forEach((q, n) => { if (q.removed) return;
    if (q.type === "open") { const g = (r.openPts || {})[n]; if (g == null || g < (q.pts || 0)) out.push(n); }
    else if (qScore(q, (r.answers || {})[n], (r.over || {})[n]) < qMax(q)) out.push(n);
  });
  return out;
}
function redoTestModal() {
  const v = S.view; const a = chainRoot(v.assignment) || v.assignment; const r = S.data.results[a.id] || v.result; const t = testForAssign(a) || v.test; const sid = a.studentId;
  if (chainPending(a).length) { toast("Poprawa jest już zadana i czeka na ucznia."); return; }
  const wrong = new Set(wrongIdx(t, r)), pick = new Set(redoPick(a, t, r));
  const orig = i => (t.questions[i]._orig ?? i);
  openModal({ title: `Zadaj ponownie błędne: ${t.title}`, submit: "Zadaj zaznaczone", wide: true, body: `
  <p class="small muted">${chainRedos(a).some(x => S.data.results[x.id]) ? "Zaznaczone są zadania z ostatniej poprawy, które dalej wyszły źle. Oznaczenie „źle” widać przy wszystkich błędnych zadaniach z całego testu – możesz dodać inne." : "Zaznaczone są zadania za mniej niż pełne punkty (u otwartych także te jeszcze nieocenione). Możesz odznaczyć albo dodać inne."}</p>
  <div class="acts"><button type="button" class="btn sm ghost" data-allw="1">zaznacz wszystkie</button><button type="button" class="btn sm ghost" data-allw="0">odznacz wszystkie</button></div>
  <div style="display:flex;flex-wrap:wrap;gap:6px 14px">${t.questions.map((q, i) => q.removed ? "" : `<label class="check" style="min-width:96px"><input type="checkbox" name="w" value="${orig(i)}" ${pick.has(i) ? "checked" : ""}> ${esc((q.label || "Zadanie " + (i + 1)).replace(/^Zadanie\s*/, "").replace(/\.$/, ""))}${wrong.has(i) ? ' <span class="chip bad" style="padding:0 6px">źle</span>' : ""}</label>`).join("")}</div>
  <label class="f">Termin wykonania<input type="date" name="due" value="${defaultDue(sid)}" data-due></label>
  <div class="acts"><span class="small muted">Termin:</span><button type="button" class="btn sm ghost" data-due-set="next">do następnej lekcji</button><button type="button" class="btn sm ghost" data-due-set="week">za tydzień</button><button type="button" class="btn sm ghost" data-due-set="none">bez terminu</button><span class="small muted" data-due-info>${dueInfo(sid)}</span></div>
  <input type="hidden" name="sid" value="${sid}">`,
    onMount: (f, ov) => { wireDue(ov); f.addEventListener("click", e => { const b = e.target.closest("[data-allw]"); if (b) f.querySelectorAll("[name=w]").forEach(c => { c.checked = b.dataset.allw === "1"; }); }); },
    onSubmit: async fd => {
      const only = fd.getAll("w").map(Number).sort((x, y) => x - y); if (!only.length) { toast("Zaznacz co najmniej jedno zadanie."); return false; }
      const tt = S.data.tests[a.testId]; if (tt && tt._local) { await B.set("tests", a.testId, tt._pub || pubTest(tt)); tt._local = false; }
      const id = rid(); const d = { studentId: sid, testId: a.testId, only, redoOf: a.id, due: String(fd.get("due") || ""), createdAt: new Date().toISOString() };
      await B.set("assignments", id, d); S.data.assignments[id] = { id, ...d };
      toast(`Zadane ponownie: ${only.length} ${plural(only.length, "zadanie", "zadania", "zadań")}`); return true;
    } });
}
const qMax = q => q.type === "open" ? 0 : q.type === "multi" ? q.c.length : (q.pts || 1);
const normAns = x => String(x || "").replace(/[’‘`´]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!?,;]+$/, "").toLowerCase();
const mathNorm = x => normAns(x).replace(/\s+/g, "").replace(/²/g, "^2").replace(/[−–—]/g, "-").replace(/;/g, ",").replace(/</g, "[").replace(/>/g, "]").replace(/^x(∈|=|\\in)/, "").replace(/\.(?=\d)/g, ",").replace(/∞/g, "inf").replace(/\+inf/g, "inf");
const textOk = (q, a) => { const N = q.math ? mathNorm : normAns; const v = N(a); if (!v) return false; return (q.acc || []).some(x => N(x) === v) && !(q.caseI && /\bi\b/.test(String(a).replace(/[A-Z]/g, ""))); };
const qScore = (q, a, ov) => { if (q.type === "open") return 0; if (ov === 1) return qMax(q); if (ov === 0) return 0; if (a === undefined) return 0; if (q.type === "text") return textOk(q, a) ? (q.pts || 1) : 0; if (q.type === "multi") return Math.min(q.c.length, (a || []).filter(x => q.c.includes(x)).length); return a === q.c ? (q.pts || 1) : 0; };
const scoreTest = (t, answers, over) => t.questions.reduce((s, q, n) => s + (q.removed ? 0 : qScore(q, answers[n], (over || {})[n])), 0);
const maxTest = t => t.questions.reduce((s, q) => s + (q.removed ? 0 : qMax(q)), 0);
const openPts = t => t.questions.reduce((s, q) => s + (q.type === "open" && !q.removed ? q.pts || 0 : 0), 0);
const openSum = (t, op) => Object.entries(op || {}).reduce((a, [n, x]) => a + ((t.questions[n] || {}).removed ? 0 : x), 0);
const ytId = u => { const m = String(u || "").match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/); return m ? m[1] : ""; };
function ytBox(t) {
  const id = ytId(t.yt); if (!id) return "";
  return `<div class="ytbox"><p class="eyebrow">🎧 Nagranie do zadań</p><div class="ytframe"><iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0" title="Nagranie" allow="accelerometer; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe></div><p class="small muted">Nagranie nie działa? <a href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener">Otwórz je na YouTube</a>. Słuchaj po kolei i zaznaczaj odpowiedzi – na maturze każdy tekst słyszysz dwa razy.</p></div>`;
}
function qHtml(q, n, answers, mode) {
  const mine = answers[n]; const review = mode !== "take";
  const isMulti = q.type === "multi";
  const sel = v => isMulti ? (mine || []).includes(v) : mine === v;
  const good = v => isMulti ? q.c.includes(v) : q.c === v;
  const opt = (val, letter, label) => {
    const pressed = sel(val); const right = good(val);
    let cls = "bub"; if (review && right) cls += " right"; else if (review && pressed && !right) cls += " wrong";
    return `<button class="opt ${review && right ? "isright" : ""}" data-act="ans" data-n="${n}" data-v='${JSON.stringify(val)}' aria-pressed="${pressed}" ${review ? "disabled" : ""}><span class="${cls}">${letter}</span>${label ? `<span>${esc(label)}</span>` : ""}</button>`;
  };
  const imgs = (q.imgs || []).map(u => `<img class="qimg" src="${esc(u)}" alt="${esc(q.label || "Zadanie")}" loading="lazy">`).join("");
  const label = q.label || `Zadanie ${n + 1}.`;
  const intro = (q.intro ? `<div class="notice small">${esc(q.intro)}</div>` : "") + (q.tr ? `<details class="trbox" ${mode === "take" ? "open" : ""}><summary>📄 Tekst nagrania (czytasz zamiast słuchać)</summary>${q.tr.map(u => `<img class="qimg" src="${esc(u)}" alt="Tekst nagrania" loading="lazy">`).join("")}</details>` : "");
  const rv = (S.view || {}).result || {}; const isAdmin = S.user && S.user.role === "admin";
  if (q.type === "text") {
    const ov = (rv.over || {})[n]; const pts = qScore(q, mine, ov);
    const input = mode === "take" ? `<input type="text" class="tin" data-txt="${n}" value="${esc(mine || "")}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(q.hint || "wpisz odpowiedź")}">`
      : `<div class="tans ${mode === "key" ? "" : pts ? "ok" : "bad"}">${mode === "key" ? esc((q.acc || [])[0] || "") : esc(mine || "– brak odpowiedzi –")}</div>`;
    let rev = "";
    if (review && mode !== "key") rev = `<span class="verdict ${pts ? "ok" : "bad"}">${pts ? "Dobrze" : "Źle"}${ov !== undefined ? " · decyzja nauczycielki" : ""}</span>${isAdmin && mode === "result" ? ` <button type="button" class="btn sm ghost" data-act="ovr" data-n="${n}" data-v="${pts ? 0 : 1}">${pts ? "Nie uznaj" : "Uznaj odpowiedź"}</button>${ov !== undefined ? ` <button type="button" class="btn sm ghost" data-act="ovr" data-n="${n}" data-v="">Przywróć automat</button>` : ""}` : ""}`;
    if (review) rev += `<div class="expl"><b>${q.e ? "Wyjaśnienie" : "Poprawne odpowiedzi"}</b><span>${esc(q.e || "")}${(q.acc || []).length > 1 ? `<br><span class="small muted">Akceptowane m.in.: ${esc(q.acc.slice(0, 8).join(" / "))}</span>` : ""}</span></div>`;
    return `${intro}${q.imgs ? `<div class="q qgrp">${(q.imgs || []).map(u => `<img class="qimg" src="${esc(u)}" alt="Zadanie" loading="lazy">`).join("")}</div>` : ""}<div class="q qitem"><span class="qn">${esc(label)}</span>${q.t ? `<div class="qt">${esc(q.t)}</div>` : ""}${input}${rev}</div>`;
  }
  if (q.type === "open" && q.write) {
    const g = (rv.openPts || {})[n]; const txt = mode === "take" ? (mine ?? q.start ?? "") : (mine || "");
    const wc = s => (String(s).trim().match(/\S+/g) || []).length;
    if (q.short) { const gr = mode === "result" ? (isAdmin ? `<label class="f gpts" style="margin-top:6px">Punkty<span style="display:flex;gap:8px;align-items:center"><input type="number" min="0" max="${q.pts}" step="1" data-gpts="${n}" value="${g ?? ""}" style="width:90px"> <span class="muted">/ ${q.pts} pkt</span></span></label>` : `<span class="verdict ${g == null ? "" : g >= q.pts ? "ok" : "bad"}">${g == null ? "Czeka na sprawdzenie" : `${g}/${q.pts} pkt`}</span>`) : "";
      return `<div class="q"><span class="qn">${esc(label)} <span class="chip">wpisz wynik · sprawdza nauczycielka</span></span>${q.t ? `<p class="qt" style="margin:6px 0 8px">${esc(q.t)}</p>` : ""}${mode === "take" ? `<input type="text" data-essay="${n}" value="${esc(txt)}" placeholder="Twój wynik" style="max-width:320px">` : `<div class="essayout" style="min-height:0">${esc(txt) || "<i>– brak odpowiedzi –</i>"}</div>`}${gr}</div>`; }
    const body = mode === "take" ? `<textarea class="essay" rows="16" data-essay="${n}">${esc(txt)}</textarea><span class="small muted" data-wc="${n}">Liczba wyrazów: ${wc(txt)}${q.words ? ` (wymagane ${q.words[0]}–${q.words[1]})` : ""}</span>`
      : mode === "result" ? `<div class="essayout">${esc(txt) || "<i>– brak tekstu –</i>"}</div><span class="small muted">Liczba wyrazów: ${wc(txt)}${q.words ? ` (wymagane ${q.words[0]}–${q.words[1]})` : ""}</span>
        ${isAdmin ? `<label class="f gpts">Punkty za wypowiedź<span style="display:flex;gap:8px;align-items:center"><input type="number" min="0" max="${q.pts}" step="1" data-gpts="${n}" value="${g ?? ""}" style="width:90px"> <span class="muted">/ ${q.pts} pkt</span></span></label>` : `<span class="verdict ${g == null ? "" : "ok"}">${g == null ? "Czeka na ocenę" : `Ocena: ${g}/${q.pts} pkt`}</span>`}
        ${(() => { const fb = ((rv.openFb || {})[n] || ""); return isAdmin ? `<label class="f gpts">Opinia dla ucznia <span class="small muted">(uczeń zobaczy ją pod swoim tekstem)</span><textarea rows="4" data-gfb="${n}" placeholder="Co poszło dobrze, co poprawić…">${esc(fb)}</textarea></label>` : fb ? `<div class="expl" style="border-left-color:#5b2a86;background:#f6efff"><b>💬 Opinia nauczycielki</b><span style="white-space:pre-line">${esc(fb)}</span></div>` : ""; })()}` : "";
    return `${intro}<div class="q">${(q.imgs || []).map(u => `<img class="qimg" src="${esc(u)}" alt="Zadanie" loading="lazy">`).join("")}<span class="qn"><span class="chip">wypowiedź pisemna · ${q.pts} pkt</span></span>${q.t ? `<p class="qt" style="white-space:pre-line;margin:6px 0 10px">${esc(q.t)}</p>` : ""}${body}${review && q.e ? `<div class="expl"><b>${/Przykładowy/.test(q.e) ? "Ocena i przykładowa odpowiedź" : "Jak będzie oceniana"}</b><span style="white-space:pre-line">${esc(q.e)}</span></div>` : ""}</div>`;
  }
  if (q.type === "open") {
    return `<div class="q"><span class="qn">${q.imgs ? "" : esc(label) + " "}<span class="chip">zadanie otwarte · ${q.pts} pkt</span></span>${imgs}${q.t ? `<div class="qt">${esc(q.t)}</div>` : ""}
    ${(() => { const v = S.view || {}; const r = v.result || {};
      if (mode === "take") return `<p class="small muted">Rozwiąż w zeszycie albo na kartce, zrób zdjęcie i dodaj je tutaj. Rozwiązanie zobaczysz po oddaniu testu.</p>${photoBox(n, (v.photos || {})[n], true)}`;
      const critH = S.user && S.user.role === "admin" && q.crit && q.crit.length ? `<details class="crit" style="margin-top:8px"><summary class="small" style="cursor:pointer;color:var(--accent);font-weight:600">📋 Klucz CKE – zasady punktowania (widzisz tylko Ty)</summary><div style="display:grid;gap:6px;margin-top:8px">${q.crit.map(u => `<img class="qimg" src="${esc(u)}" alt="Zasady oceniania CKE" loading="lazy" style="background:#fff">`).join("")}</div></details>` : "";
      if (mode !== "result") return (q.e ? `<div class="expl"><b>Rozwiązanie</b><span>${esc(q.e)}</span></div>` : "") + critH;
      const ph = (r.photos || {})[n]; const g = (r.openPts || {})[n]; const admin = S.user && S.user.role === "admin";
      return `${ph && ph.length ? `<div class="small muted">Zdjęcie rozwiązania:</div>${photoBox(n, ph, false)}` : '<p class="small muted">Brak zdjęcia rozwiązania.</p>'}
      ${admin ? `<label class="f gpts">Punkty za to zadanie<span style="display:flex;gap:8px;align-items:center"><input type="number" min="0" max="${q.pts}" step="0.5" inputmode="decimal" data-gpts="${n}" value="${g ?? ""}" style="width:90px"> <span class="muted">/ ${q.pts} pkt</span></span></label>`
        : `<span class="verdict ${g == null ? "" : g === q.pts ? "ok" : "bad"}">${g == null ? "Czeka na sprawdzenie" : `Ocena: ${g}/${q.pts} pkt`}</span>`}
      ${q.e ? `<div class="expl"><b>Rozwiązanie</b><span>${esc(q.e)}</span></div>` : ""}${critH}`; })()}</div>`;
  }
  const L = q.L || (q.type === "tf" ? null : "ABCDEFGH".split(""));
  const bare = !q.o && q.type !== "tf";
  const opts = q.type === "tf" ? opt(true, "P", "Prawda") + opt(false, "F", "Fałsz") : (q.o || q.Lb || L.slice(0, (q.L || []).length || 4)).map((o, k) => opt(k, q.Lb ? q.Lb[k] : L[k], q.o ? o : "")).join("");
  let verdict = "";
  if (review) {
    const pts = qScore(q, mine), max = qMax(q);
    const word = mine === undefined || (isMulti && !(mine || []).length) ? (mode === "key" ? "" : "Brak odpowiedzi") : pts === max ? "Dobrze" : pts > 0 ? "Częściowo" : "Źle";
    verdict = `<span class="verdict ${pts === max ? "ok" : "bad"}">${word}${max > 1 && mode !== "key" ? ` · ${pts}/${max} pkt` : ""}</span>${q.e ? `<div class="expl"><b>Wyjaśnienie</b><span>${esc(q.e)}</span></div>` : ""}`;
  }
  const chips = `${isMulti ? ` <span class="chip">wybierz ${q.k || q.c.length}</span>` : ""}${qMax(q) > 1 ? ` <span class="chip">${qMax(q)} pkt</span>` : ""}`;
  if (q.label && !q.label.startsWith("Zadanie") && q.imgs) return `${intro}<div class="q qgrp">${imgs}</div><div class="q qitem"><span class="qn">${esc(q.label)}${chips}</span><div class="opts${bare ? " inline" : ""}">${opts}</div>${verdict}</div>`;
  if (q.label && !q.label.startsWith("Zadanie")) return `<div class="q qitem"><span class="qn">${esc(q.label)}${chips}</span><div class="opts${bare ? " inline" : ""}">${opts}</div>${verdict}</div>`;
  return `${intro}<div class="q">${q.imgs ? (chips ? `<span class="qn">${chips}</span>` : "") : `<span class="qn">${esc(label)}${q.type === "tf" ? " Prawda czy fałsz?" : ""}${chips}</span>`}${imgs}${q.t ? `<div class="qt">${esc(q.t)}</div>` : ""}<div class="opts${bare ? " inline" : ""}">${opts}</div>${verdict}</div>`;
}
function testBody(t, answers, mode) {
  return groupQuestions(t).map(g => `${g.p ? passageHtml(g.p) : ""}${g.qs.map(n => qHtml(t.questions[n], n, answers, mode)).join("")}`).join("");
}
/* ---------------- Fiszki ---------------- */
function fcShuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function fcStart(idx, practice) { const v = S.view; v.fc = { queue: fcShuffle(idx), total: idx.length, known: 0, miss: {}, flipped: false, rounds: 1, practice: !!practice, dir: (v.fc && v.fc.dir) || (v.test && v.test.sides ? "en" : "pl") }; v.mode = "take"; }
function renderCards() {
  const v = S.view, t = v.test, Q = t.questions;
  const head = `<div class="head"><div><button class="btn sm ghost" data-act="back" style="justify-self:start">← Wróć</button><p class="eyebrow">Fiszki · ${esc(t.topic || "")}${t.level ? " · " + esc(t.level) : ""}</p><h1>${esc(t.title)}</h1>${v.who ? `<p class="muted">${esc(v.who)}</p>` : ""}</div>${v.mode === "key" && S.user.role === "admin" && !S.preview ? `<div class="acts"><button class="btn primary" data-act="giveTest" data-id="${esc(t.id)}">Zadaj uczniowi</button></div>` : ""}</div>`;
  const SD = t.sides || ["Angielski", "Polski"];
  const list = ix => `<div class="tablewrap"><table><thead><tr><th>${esc(SD[0])}</th><th>${esc(SD[1])}</th></tr></thead><tbody>${ix.map(i => `<tr><td><b>${esc(Q[i].f)}</b></td><td>${esc(Q[i].b)}</td></tr>`).join("")}</tbody></table></div>`;
  let body = "";
  if (v.mode === "key") body = `<div class="notice small">Podgląd zestawu: ${Q.length} fiszek. Uczeń przegląda je po jednej, odwraca i zaznacza „Umiem” albo „Jeszcze nie” (pomyłkę może cofnąć przyciskiem „Odznacz”). Fiszki, których nie umie, wracają na koniec, aż przerobi wszystkie.</div><section class="panel">${list(Q.map((_, i) => i))}</section>`;
  else if (v.mode === "result" && !v.fc) {
    const r = v.result || {}; const hard = r.hard || [];
    body = `<div class="scorecard"><span class="score">${r.score}/${r.max}</span><div><b>${pct(r.score, r.max)}% za pierwszym razem</b><p class="small muted">Zestaw przerobiony do końca${r.rounds ? ` · ${r.rounds} ${r.rounds === 1 ? "runda" : r.rounds < 5 ? "rundy" : "rund"}` : ""}. ${hard.length ? `${t.sides ? "Trudne fiszki" : "Trudne słówka"}: ${hard.length}.` : t.sides ? "Wszystko umiane od razu!" : "Wszystkie słówka umiane od razu!"}</p></div></div>
    ${S.user.role !== "admin" || S.preview ? `<div class="acts" style="margin:14px 0">${hard.length ? `<button class="btn primary" data-act="fcAgain" data-k="hard">Powtórz trudne (${hard.length})</button>` : ""}<button class="btn" data-act="fcAgain" data-k="all">Przejdź cały zestaw jeszcze raz</button></div>` : ""}
    ${hard.length ? `<section class="panel"><h2>${t.sides ? "Trudne fiszki" : "Trudne słówka"}</h2>${list(hard)}</section>` : ""}`;
  } else {
    const f = v.fc; if (!f.queue.length) { body = ""; }
    else {
      const q = Q[f.queue[0]]; const front = f.dir === "pl" ? q.b : q.f, back = f.dir === "pl" ? q.f : q.b;
      body = `<div class="fcbar"><span class="muted small">${f.practice ? "Powtórka (wynik się nie zapisuje) · " : ""}Umiem: <b>${f.known}/${f.total}</b> · zostało ${f.queue.length}</span><span class="pills" style="margin:0">${t.sides ? `<button data-act="fcDir" data-k="en" aria-pressed="${f.dir === "en"}">${esc(SD[0])} → ${esc(SD[1]).toLowerCase()}</button><button data-act="fcDir" data-k="pl" aria-pressed="${f.dir === "pl"}">${esc(SD[1])} → ${esc(SD[0]).toLowerCase()}</button>` : `<button data-act="fcDir" data-k="pl" aria-pressed="${f.dir === "pl"}">PL → EN</button><button data-act="fcDir" data-k="en" aria-pressed="${f.dir === "en"}">EN → PL</button>`}</span></div>
      <div class="fcprog"><span style="width:${Math.round(f.known / f.total * 100)}%"></span></div>
      <button class="fcard${f.flipped ? " on" : ""}" data-act="fcFlip" aria-label="Odwróć fiszkę"><span class="fcside">${f.flipped ? "" : `<span class="small muted">${t.sides ? (f.dir === "en" ? "odpowiedź?" : "pytanie?") : f.dir === "pl" ? "po angielsku?" : "po polsku?"}</span>`}<b>${esc(front)}</b>${f.flipped ? `<span class="fcback">${esc(back)}</span>` : `<span class="small muted">kliknij, żeby odwrócić</span>`}</span></button>
      <div class="fcbtns">${f.flipped ? `<button class="btn" data-act="fcNo">✗ Jeszcze nie</button><button class="btn primary" data-act="fcYes">✓ Umiem</button>` : `<button class="btn primary" data-act="fcFlip">Pokaż odpowiedź</button>`}</div>${f.hist && f.hist.length ? `<div style="text-align:center;margin-top:10px"><button class="btn sm ghost" data-act="fcUndo" title="Cofnij ostatnie „Umiem” / „Jeszcze nie”">↶ Odznacz ostatnią</button></div>` : ""}`;
    }
  }
  root.innerHTML = frame(`${head}${body}`);
}
async function fcAnswer(ok) {
  const v = S.view, f = v.fc; (f.hist = f.hist || []).push({ queue: f.queue.slice(), known: f.known, miss: { ...f.miss } }); if (f.hist.length > 50) f.hist.shift(); const i = f.queue.shift();
  if (ok) f.known++; else { f.miss[i] = (f.miss[i] || 0) + 1; f.queue.push(i); }
  f.flipped = false;
  if (!f.queue.length) {
    const hard = Object.keys(f.miss).map(Number).sort((a, b) => a - b), rounds = 1 + Math.max(0, ...Object.values(f.miss));
    if (f.practice) toast("Powtórka skończona!");
    else {
      const res = { assignmentId: v.assignment ? v.assignment.id : "", studentId: S.user.studentId, testId: v.test.id, fc: true, answers: {}, hard, rounds, score: f.total - hard.length, max: f.total, closedScore: f.total - hard.length, closedMax: f.total, submittedAt: new Date().toISOString() };
      if (v.assignment && !S.preview) { try { await B.set("results", v.assignment.id, res); S.data.results[v.assignment.id] = res; } catch (e) { toast(errMsg(e)); } }
      else toast("To tylko podgląd – wynik się nie zapisze.");
      v.result = res;
    }
    v.fc = null; v.mode = v.result ? "result" : "key";
  }
  renderCards();
}
function renderTest() {
  const v = S.view; const t = v.test;
  if (t.kind === "fiszki") { if (v.mode === "take" && !v.fc) fcStart(t.questions.map((_, i) => i)); return renderCards(); }
  const closedQ = liveQ(t).filter(([q]) => q.type !== "open");
  const filled = (q, a) => a !== undefined && a !== "" && !(q.type === "multi" && !(a || []).length);
  const total = closedQ.length; const answered = closedQ.filter(([q, n]) => filled(q, v.answers[n])).length;
  let top = "", bottom = "";
  if (v.mode === "take") {
    bottom = `<div class="submitbar"><span class="muted">Odpowiedzi: <b>${answered}/${total}</b><span class="small" id="draftInfo" style="display:block;font-weight:400">${draftLabel(v.draftAt)}</span></span><span style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">${S.preview ? "" : `<button class="btn ghost" data-act="saveDraft">Zapisz wersję roboczą</button>`}<button class="btn primary" data-act="submitTest" ${S.busy ? "disabled" : ""}>Oddaj test</button></span></div>`;
  } else if (v.mode === "result") {
    const r = v.result;
    const op = openPts(t); const nOpen = t.questions.filter(q => q.type === "open" && !q.removed).length; const graded = Object.keys(r.openPts || {}).filter(n => !(t.questions[n] || {}).removed).length;
    const cs = r.closedScore ?? (graded ? null : r.score), cm = r.closedMax ?? (graded ? null : r.max);
    const og = openSum(t, r.openPts);
    const pd = resPend(r); top = `<div class="scorecard"><span class="score">${pd ? "⚠️" : `${r.score}/${r.max}`}</span><div><b>${pd ? "Wynik pojawi się po sprawdzeniu zadań otwartych" : `${pct(r.score, r.max)}%`}${r.firstScore != null && !v.assignment?.only ? ` <span class="chip ok" style="vertical-align:middle">poprawione · pierwotnie ${r.firstScore}/${r.firstMax ?? r.max}</span>` : ""}</b><p class="small muted">${op ? `${t.subject === "ang" ? "Sprawdzane automatycznie" : "Zadania zamknięte"}: ${cs ?? "–"}/${cm ?? "–"} pkt · ${t.subject === "ang" ? "wypowiedź pisemna" : "zadania otwarte"}: ${graded ? `${og}/${op} pkt${graded < nOpen ? ` (sprawdzone ${graded} z ${nOpen})` : ""}` : `${op} pkt – ${t.subject === "ang" ? "czeka" : "czekają"} na sprawdzenie`}` : "Przejrzyj wyjaśnienia przy pytaniach, zwłaszcza tam, gdzie jest „Źle”."}</p></div></div>`;
  } else top = `<div class="notice small">Podgląd z kluczem odpowiedzi i wyjaśnieniami.</div>`;
  root.innerHTML = frame(`<div class="head"><div><button class="btn sm ghost" data-act="back" style="justify-self:start">← Wróć</button><p class="eyebrow">${esc(t.topic || "")}${t.level ? " · " + esc(t.level) : ""}</p><h1>${v.assignment && v.assignment.only ? "Poprawa: " : ""}${esc(t.title)}</h1>${v.assignment && v.assignment.only ? `<p class="small muted">Tylko zadania, które poprzednio wyszły źle (${v.assignment.only.length}).</p>` : ""}${v.who ? `<p class="muted">${esc(v.who)}</p>` : ""}</div>${v.mode === "key" && S.user.role === "admin" && !S.preview ? `<div class="acts"><button class="btn primary" data-act="giveTest" data-id="${esc(t.id)}">Zadaj uczniowi</button></div>` : ""}${v.mode === "result" && S.user.role === "admin" && !S.preview && v.result ? `<div class="acts" style="flex-direction:column;align-items:flex-end;gap:6px">${redoInfo(v.assignment)}${(() => { const ro = chainRoot(v.assignment), rr = S.data.results[ro.id] || v.result, tt = testForAssign(ro) || t, n = chainRedos(ro).length;
    if (chainPending(ro).length) return `<span class="small muted" style="max-width:320px;text-align:right">Poprawa jest już zadana i czeka na ucznia. Następną zadasz, gdy ją odda (albo usuń tamtą w „Zadaniach”).</span>`;
    return `<button class="btn ${n ? "ghost" : "mustard"}" data-act="redoTest">${n ? "Zadaj poprawę jeszcze raz" : "Zadaj ponownie błędne"} (${redoPick(ro, tt, rr).length})</button>`; })()}</div>` : ""}</div>
  ${top}${v.mode === "result" && v.assignment && v.result && lateOf(v.assignment, v.result) ? `<p class="small" style="margin:8px 0 0">${lateChip(v.assignment, v.result, true)}</p>` : ""}${v.mode === "result" || (v.mode === "key" && S.user.role === "admin" && !S.preview) ? '<div data-tnotes></div>' : ""}<div class="sheet">${t.instructions ? `<p class="muted">${esc(t.instructions)}</p>` : ""}${ytBox(t)}${testBody(t, v.answers, v.mode)}</div>${bottom}`);
  if (v.mode === "result" || v.mode === "key") fillTNotes(t);
}
async function submitTest() {
  if (S.preview) { toast("To tylko podgląd – test nie zostanie oddany."); return; }
  const v = S.view; const t = v.test;
  const need = t.questions.filter(q => q.type !== "open" && !q.removed).length; const got = t.questions.filter((q, n) => q.type !== "open" && !q.removed && v.answers[n] !== undefined && String(v.answers[n]).trim() !== "" && !(q.type === "multi" && !(v.answers[n] || []).length)).length;
  if (got < need && !(await ask("Nie odpowiedziałeś/aś na wszystkie pytania. Oddać mimo to?", "Oddaj"))) return;
  const score = scoreTest(t, v.answers);
  const nOpen = t.questions.filter(q => q.type === "open" && !q.write && !q.removed).length, nPh = Object.values(v.photos || {}).filter(a => a.length).length;
  const nW = t.questions.map((q, i) => [q, i]).filter(([q, i]) => q.type === "open" && q.write && !q.removed && !String(v.answers[i] || "").replace(q.start || "", "").trim()).length;
  if (nW && !(await ask("Wypowiedź pisemna jest pusta. Oddać test bez niej?", "Oddaj"))) return;
  if (nOpen && nPh < nOpen && !(await ask(`Zdjęcia dodałeś/aś do ${nPh} z ${nOpen} zadań otwartych. Bez zdjęcia nauczycielka nie przyzna punktów. Oddać mimo to?`, "Oddaj"))) return;
  let photos = {}; if (nPh) { S.busy = true; renderTest(); photos = await fitPhotos(v.photos); S.busy = false; if (!photos) { renderTest(); toast("Zdjęcia są za duże – usuń część z nich i spróbuj jeszcze raz."); return; } }
  const res = { assignmentId: v.assignment.id, studentId: S.user.studentId, testId: t.id, answers: v.answers, score, max: maxTest(t) + openMax(t), closedScore: score, closedMax: maxTest(t), photos, submittedAt: new Date().toISOString() };
  S.busy = true; renderTest();
  try { await B.set("results", v.assignment.id, res); draftClear(v.assignment.id); S.data.results[v.assignment.id] = res; S.view = { ...v, mode: "result", result: res }; }
  catch (e) { toast(errMsg(e)); }
  S.busy = false; renderTest(); window.scrollTo(0, 0);
}

/* ---------------- Laura: Maturzyści ---------------- */
function planStudents() { return Object.values(S.data.students).filter(s => S.data.plans[s.id]).sort((a, b) => (a.order ?? 99) - (b.order ?? 99)); }
function nextIndex(plan, st) { const t = today(); const i = plan.lessons.findIndex(l => !(st.done || {})[l.n] && l.date >= t); return i < 0 ? plan.lessons.findIndex(l => !(st.done || {})[l.n]) : i; }
function assignmentFor(sid, testId) { return Object.values(S.data.assignments).find(a => a.studentId === sid && a.testId === testId); }
function renderMaturzysci() {
  const list = planStudents();
  if (!list.length) return `<div class="notice">Nie ma jeszcze planów. Wejdź w <b>Ustawienia</b> i kliknij „Wczytaj plany, czytanki i materiały”.</div>`;
  if (S.sel === "__all") return renderEngOverview(list);
  if (!S.sel || !S.data.plans[S.sel]) S.sel = list[0].id;
  const s = S.data.students[S.sel], plan = S.data.plans[S.sel], st = S.data.planState[S.sel] || {};
  const doneN = plan.lessons.filter(l => (st.done || {})[l.n]).length;
  const res = Object.values(S.data.results).filter(r => r.studentId === s.id && typeof r.score === "number" && !r.fc && !resPend(r));
  const avg = res.length ? Math.round(res.reduce((a, r) => a + pct(r.score, r.max), 0) / res.length) : null;
  const ni = nextIndex(plan, st);
  const shown = S.showAll ? plan.lessons.map((l, i) => [l, i]) : plan.lessons.map((l, i) => [l, i]).filter(([l, i]) => i >= Math.max(0, ni) - 1);
  const lessonHtml = ([l, i]) => {
    const done = !!(st.done || {})[l.n]; const isNext = i === ni;
    const hw = (l.hw || []).map(h => {
      let act = "";
      if (h.testId) {
        const t = S.data.tests[h.testId]; const a = assignmentFor(s.id, h.testId); const r = a && S.data.results[a.id];
        act = !t ? '<span class="chip">czytanka do przygotowania</span>'
          : r ? `<button class="btn sm ghost" data-act="viewResult" data-id="${a.id}">${resPend(r) ? "⚠️ do oceny" : `wynik ${r.score}/${r.max}`}</button>`
          : a ? `<span class="chip acc">zadane, termin ${fmtDate(a.due)}</span>`
          : `<button class="btn sm mustard" data-act="assignFromPlan" data-test="${h.testId}" data-i="${i}">Zadaj w aplikacji</button>`;
        if (t) act = `<button class="btn sm ghost" data-act="previewTest" data-id="${h.testId}">podgląd</button>` + act;
      }
      return `<div class="hwi"><span class="t">${esc(h.text)}</span>${act}</div>`;
    }).join("");
    return `<details class="lesson ${done ? "done" : ""} ${isNext ? "next" : ""}" ${isNext ? "open" : ""}><summary><span class="num">${l.n}</span><span class="date">${fmtDate(l.date)}${l.time ? ", " + l.time : ""}</span><span class="ttl">${esc(l.title)}</span>
    <span class="chips">${l.phase ? `<span class="chip ${l.phase === "Arkusze" ? "mus" : "acc"}">${esc(l.phase)}</span>` : ""}${done ? '<span class="chip ok">zrobione</span>' : isNext ? '<span class="chip mus">następna</span>' : ""}</span></summary>
    <div class="lbody">${(l.blocks || []).length ? `<p class="eyebrow">Materiał</p><ul class="mat" style="margin:4px 0 8px">${l.blocks.map(b => `<li>${esc(b.what)}</li>`).join("")}</ul>` : ""}
    ${(l.mats || []).length ? `<div class="chips"><span class="eyebrow">Zestaw do pracy</span>${l.mats.map(k => { const id = "z" + pad(k); const m = S.data.materials[id]; const p = S.sel === "michal" && S.data.materials[id + "p"]; return (m ? `<button class="btn sm mustard" data-act="openMat" data-id="${id}">Zestaw ${pad(k)}</button>` : `<span class="chip">Zestaw ${pad(k)} – do przygotowania</span>`) + (p ? `<button class="btn sm primary" data-act="openMat" data-id="${id}p">Zestaw ${pad(k)} PLUS</button>` : ""); }).join("")}</div>` : ""}
    ${hw ? `<div class="hw"><p class="eyebrow">Praca domowa</p>${hw}</div>` : ""}
    <label class="f">Twoje notatki<textarea data-note="${l.n}" placeholder="np. co poszło słabo, co powtórzyć">${esc((st.notes || {})[l.n] || "")}</textarea></label>
    <div class="chips"><label class="check"><input type="checkbox" data-act="toggleDone" data-n="${l.n}" ${done ? "checked" : ""}> Lekcja zrobiona</label>
    <button class="btn sm" data-act="saveNote" data-n="${l.n}">Zapisz notatkę</button>
    <button class="btn sm ghost" data-act="shift" data-i="${i}" title="Ta i kolejne lekcje przesuwają się o jeden termin">Przesuń od tej lekcji o termin</button></div></div></details>`;
  };
  return `<div class="head"><div><p class="eyebrow">Angielski · matura rozszerzona</p><h1>Maturzyści</h1></div></div>
  ${engPills(list)}
  <section class="panel"><div class="head"><div><h2>${esc(s.name)} ${s.goal ? `<span class="chip mus">cel: ${esc(s.goal)}</span>` : ""}</h2><p class="muted small">${esc(plan.schedule || "")}</p></div>${!(plan.lessons || []).length ? `<button class="btn sm ghost" data-act="engDel" data-id="${s.id}">Usuń z maturzystów</button>` : ""}</div>
  ${plan.profile ? `<p>${esc(plan.profile)}</p>` : ""}
  <div class="stats"><div class="stat"><span class="small muted">Średnia z testów w aplikacji</span><b>${avg === null ? "–" : avg + "%"}</b></div><div class="stat"><span class="small muted">Materiał do</span><b>${esc(plan.materialEnd || "31 mar")}</b></div></div>
  ${plan.approach ? `<details><summary class="small" style="cursor:pointer;color:var(--accent);font-weight:600">Jak pracujemy z tą osobą</summary><ul class="small">${plan.approach.map(x => `<li>${esc(x)}</li>`).join("")}</ul></details>` : ""}</section>
  <div class="pills"><button data-act="engView" data-k="testy" aria-pressed="${S.engView !== "matury"}">Testy z działów 1–14</button><button data-act="engView" data-k="matury" aria-pressed="${S.engView === "matury"}">Matury próbne</button></div>
  ${S.engView === "matury" ? `<section class="panel"><p class="small muted">Wynik z aplikacji (część bez słuchania + słuchanie) pokazuje się sam. Jeśli arkusz był na papierze, wpisz łączne punkty.</p></section>${[["R", "Poziom rozszerzony"], ["P", "Poziom podstawowy"]].filter(([k]) => maturaSheets(k).length).map(([k, h], i) => `<h2${i ? ' style="margin-top:18px"' : ""}>${h}</h2><div class="list">${maturaRows(k, s.id, (S.data.engProgress[s.id] || {}).topics, "e")}</div>`).join("")}` : renderEngTests(s.id)}`;
}
const engPills = list => { const others = Object.values(S.data.students).filter(x => !S.data.plans[x.id] && !x.archived).sort((a, b) => a.name.localeCompare(b.name, "pl"));
  return `<div class="pills"><button data-act="sel" data-id="__all" aria-pressed="${S.sel === "__all"}">Przegląd</button>${list.map(x => `<button data-act="sel" data-id="${x.id}" aria-pressed="${x.id === S.sel}">${esc(x.name)}</button>`).join("")}</div>${S.sel === "__all" && others.length ? `<details style="margin:6px 0 10px"><summary class="small muted" style="cursor:pointer">+ Dopisz maturzystę z angielskiego</summary><div class="frow" style="margin-top:6px"><label class="f">Uczeń<select id="engAddSel">${others.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("")}</select></label><button class="btn" data-act="engAdd">Dopisz</button></div></details>` : ""}`; };
const ENG_SHORT = ["Czł.", "Dom", "Eduk.", "Praca", "Ż. pryw.", "Żyw.", "Zakupy", "Podr.", "Kult.", "Sport", "Zdrow.", "Nauka", "Przyr.", "Ż. społ."];
function renderEngOverview(list) {
  const cellOf = x => x && x.done ? (typeof x.pct === "number" ? pctChip(x.pct) : '<span class="chip ok">✓</span>') : '<span class="muted">–</span>';
  const table = (kind, title) => {
    const rows = list.map(s => { const t = (S.data.engProgress[s.id] || {}).topics || {}; const st = engStats(s.id)[kind];
      return `<tr><td><button class="btn sm ghost" data-act="sel" data-id="${s.id}">${esc(s.name)}</button></td><td>${st.done}/14</td><td>${st.avg === null ? "–" : pctChip(st.avg)}</td>${ENG_AREAS.map((_, i) => `<td>${cellOf(t[kind + pad(i + 1)])}</td>`).join("")}</tr>`; }).join("");
    return `<section class="panel"><h2>${title}</h2><div class="tablewrap"><table class="compact"><thead><tr><th>Uczeń</th><th>Działy</th><th>Średnia</th>${ENG_AREAS.map((n, i) => `<th title="${i + 1}. ${esc(n)}">${esc(ENG_SHORT[i])}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div></section>`;
  };
  return `<div class="head"><div><p class="eyebrow">Angielski · matura rozszerzona</p><h1>Maturzyści</h1></div></div>${engPills(list)}
  <section class="panel"><p class="small muted">Kliknij imię, żeby wpisać wyniki. Po najechaniu na skrót zobaczysz pełną nazwę działu.<br>${PCT_LEGEND}</p></section>
  ${table("v", "Testy ze słownictwa")}${table("w", "Wypracowania")}
  ${["R", "P"].map(k => maturaTable(k, list, id => S.data.engProgress[id], "sel")).join("")}`;
}
const ENG_AREAS = ["Człowiek", "Miejsce zamieszkania", "Edukacja", "Praca", "Życie prywatne", "Żywienie", "Zakupy i usługi", "Podróżowanie i turystyka", "Kultura", "Sport", "Zdrowie", "Nauka i technika", "Świat przyrody", "Życie społeczne"];
function engStats(sid) {
  const t = (S.data.engProgress[sid] || {}).topics || {}; const out = {};
  for (const kind of ["v", "w"]) { const xs = ENG_AREAS.map((_, i) => t[kind + pad(i + 1)]).filter(x => x && x.done); const p = xs.filter(x => typeof x.pct === "number"); out[kind] = { done: xs.length, avg: p.length ? Math.round(p.reduce((a, x) => a + x.pct, 0) / p.length) : null }; }
  return out;
}
function renderEngTests(sid) {
  const t = (S.data.engProgress[sid] || {}).topics || {}; const st = engStats(sid);
  const lastMax = kind => { const xs = Object.entries(t).filter(([kk, x]) => kk[0] === kind && x && typeof x.max === "number").sort((a, b) => String(b[1].date || "").localeCompare(String(a[1].date || ""))); return xs.length ? xs[0][1].max : null; };
  const cell = (k, label) => { const x = t[k] || {}; return `<div style="display:grid;gap:4px;min-width:150px"><span class="small muted">${label}</span><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label class="check"><input type="checkbox" data-edone="${k}" ${x.done ? "checked" : ""}> zrobione</label><input type="number" min="0" step="0.5" inputmode="decimal" data-epts="${k}" value="${typeof x.pts === "number" ? x.pts : ""}" placeholder="pkt" style="width:64px" aria-label="${label}: punkty"><span class="muted">na</span><input type="number" min="1" step="0.5" inputmode="decimal" data-emax="${k}" value="${typeof x.max === "number" ? x.max : (lastMax(k[0]) ?? "")}" placeholder="max" style="width:64px" aria-label="${label}: maksymalna liczba punktów">${pctChip(x.pct)}</div>${k.startsWith("v") ? redoCell("eng", k, ENG_AREAS[Number(k.slice(1)) - 1], x, true) : ""}</div>`; };
  return `<section class="panel"><div class="stats"><div class="stat"><span class="small muted">Testy ze słownictwa</span><b>${st.v.done}/14${st.v.avg === null ? "" : " · " + st.v.avg + "%"}</b></div><div class="stat"><span class="small muted">Wypracowania</span><b>${st.w.done}/14${st.w.avg === null ? "" : " · " + st.w.avg + "%"}</b></div></div>
  <p class="small muted">Wpisz punkty i na ile punktów był test – procent policzy się sam, a zadanie oznaczy jako zrobione. Maksimum podpowiada się z ostatnio wpisanego. Wypracowanie możesz też tylko odhaczyć.</p></section>
  <div class="list">${ENG_AREAS.map((n, i) => `<div class="row"><span class="num">${i + 1}</span><span class="grow"><b>${esc(n)}</b></span>${cell("v" + pad(i + 1), "Test")}${cell("w" + pad(i + 1), "Wypracowanie")}</div>`).join("")}</div>`;
}
async function saveEng(sid, k, patch) {
  const ep = S.data.engProgress[sid] || { id: sid, topics: {} }; ep.topics = ep.topics || {};
  ep.topics[k] = { ...(ep.topics[k] || {}), ...patch, date: new Date().toISOString() }; S.data.engProgress[sid] = ep;
  await B.update("engProgress", sid, { topics: { [k]: ep.topics[k] } });
}


/* ---------------- Laura: matura z matematyki (wyniki z działów) ---------------- */
const MATH_TOPICS = ["Liczby", "Logarytmy", "Procenty", "Wartość bezwzględna", "Równania i nierówności", "Funkcja liniowa", "Równanie prostej", "Układ równań liniowych", "Funkcja kwadratowa", "Wielomiany i wyrażenia algebraiczne", "Funkcje i wykresy", "Ciągi", "Trygonometria", "Planimetria", "Stereometria", "Geometria analityczna", "Statystyka", "Kombinatoryka", "Rachunek prawdopodobieństwa", "Dowody algebraiczne"];
const MATH_DEFAULT = ["1755f4c6-dab0-4b23-85db-fde8d315a6a6", "42c91f5f-fdf2-40f1-a126-5dd12ecbfb10", "d746ae16-319c-41cc-86d1-7580ed07586b", "c30636f9-f61c-41b7-925f-0aa9c2c74a46", "maja", "dc67cb6a-8864-4384-ab7a-dd2df65a7bc1", "f1759b5c-8e20-4498-8b8a-c6d78ce16c3b"];
const MATH_SHORT = ["Liczby", "Log.", "Proc.", "|x|", "Równ./nier.", "F. lin.", "Prosta", "Układy", "F. kw.", "Wielom.", "Funkcje", "Ciągi", "Tryg.", "Planim.", "Stereo.", "Geom. an.", "Stat.", "Komb.", "Prawd.", "Dowody"];
const MATH_KEYS = ["t01", "t02", "t03", "t20", "t04", "t05", "t06", "t07", "t08", "t09", "t10", "t11", "t12", "t13", "t14", "t15", "t16", "t17", "t18", "t19"];
const tkey = i => MATH_KEYS[i];
const pctCls = p => "r" + (p >= 90 ? 6 : p >= 75 ? 5 : p >= 60 ? 4 : p >= 45 ? 3 : p >= 30 ? 2 : 1);
const PCT_LEGEND = `<span class="pctleg">Wyniki: <span class="chip r6">90–100%</span> <span class="chip r5">75–89%</span> <span class="chip r4">60–74%</span> <span class="chip r3">45–59%</span> <span class="chip r2">30–44%</span> <span class="chip r1">&lt; 30%</span> · próg zaliczenia 60%</span>`;
function resPend(r) {
  if (!r || r.fc || typeof r.score !== "number") return 0;
  const a = S.data.assignments[r.assignmentId || r.id], t = S.data.tests[r.testId] || (window.PE_ARKUSZE || []).find(x => x.id === r.testId); if (!t || !t.questions) return 0;
  const qAt = k => t.questions[a && a.only ? a.only[k] : k], idx = a && a.only ? a.only.map((_, k) => k) : t.questions.map((_, k) => k);
  const isOpen = q => q && q.type === "open" && !q.removed;
  return Math.max(0, idx.filter(k => isOpen(qAt(k))).length - Object.keys(r.openPts || {}).filter(k => isOpen(qAt(k))).length);
}
const pendChip = n => `<span class="chip warn" style="white-space:nowrap" title="Czeka na ocenę zadań otwartych${n ? " (" + n + ")" : ""} – wynik pojawi się po sprawdzeniu">⚠️ do oceny</span>`;
const pctChip = p => p === undefined || p === null || p === "" ? "" : `<span class="chip ${pctCls(p)}">${p}%</span>`;
function mathStats(sid) {
  const t = (S.data.mathProgress[sid] || {}).topics || {};
  const vals = MATH_TOPICS.map((_, i) => t[tkey(i)]).filter(x => x && x.done);
  const withPct = vals.filter(x => typeof x.pct === "number");
  return { done: vals.length, avg: withPct.length ? Math.round(withPct.reduce((a, x) => a + x.pct, 0) / withPct.length) : null };
}
/* ---------- matury próbne: tabele wyników ---------- */
const MATURA_RE = { e8: /^mat-e8-\d{4}-\d{2}$/, ce8: /^mat-e8-p\d{4}$/, mat: /^mat-\d{4}-\d{2}-pp$/, pp: /^ang-pp-\d{4}-\d{2}$/, pr: /^ang-pr-\d{4}-\d{2}$/, cmat: /^mat-p\d{4}-pp$/, cpp: /^ang-pp-p\d{4}$/, cpr: /^ang-pr-p\d{4}$/ };
const MATURA_KEY = { e8: "e8", ce8: "ce", mat: "mp", pp: "pp", pr: "pr", cmat: "cm", cpp: "cp", cpr: "cr" };
const isCke = k => k[0] === "c";
const maturaLabel = (kind, n) => (isCke(kind) ? "Próbna CKE " : "Matura próbna ") + n;
const MATURA_NAME = { E: "Matematyka – egzamin ósmoklasisty (arkusze CKE i próbne CKE)", M: "Matematyka – matury (maj–sierpień i próbne CKE)", P: "Angielski – matury, poziom podstawowy (maj–sierpień i próbne CKE)", R: "Angielski – matury, poziom rozszerzony (maj–sierpień i próbne CKE)", mat: "Matematyka – matury próbne", pp: "Angielski – matury próbne, poziom podstawowy", pr: "Angielski – matury próbne, poziom rozszerzony", cmat: "Matematyka – próbne CKE (grudzień / marzec)", cpp: "Angielski – próbne CKE (grudzień / marzec), poziom podstawowy", cpr: "Angielski – próbne CKE (grudzień / marzec), poziom rozszerzony" };
const MATURA_GROUP = { E: ["e8", "ce8"], M: ["mat", "cmat"], P: ["pp", "cpp"], R: ["pr", "cpr"] };
const sheetYM = id => { const m = id.match(/(\d{4})-(\d{2})/) || id.match(/p(\d{2})(\d{2})/); return m ? (m[1].length === 2 ? "20" + m[1] : m[1]) + "-" + m[2] : id; };
const sheetLabel = x => (x.e8 ? (x.cke ? "Próbny egzamin ósmoklasisty CKE " : "Egzamin ósmoklasisty ") : x.cke ? "Próbna CKE " : "Matura ") + (x.when || "");
function maturaSheets(kind) {
  if (MATURA_GROUP[kind]) return MATURA_GROUP[kind].flatMap(k => maturaSheets(k).map(x => ({ ...x, cke: isCke(k), e8: /e8$/.test(k), ym: sheetYM(x.id) }))).sort((a, b) => a.ym.localeCompare(b.ym)).map((x, i) => ({ ...x, n: i + 1 }));
  const src = (window.PE_ARKUSZE || []).filter(t => MATURA_RE[kind].test(t.id)).sort((a, b) => a.id.localeCompare(b.id));
  return src.map((t, i) => { const m = String(t.adminTitle || "").match(/(?:Matura|CKE|ósmoklasisty)\s+(\S+\s+\d{4})/i);
    return { id: t.id, n: i + 1, key: MATURA_KEY[kind] + pad(i + 1), when: m ? m[1] : "", listen: !/mat$|e8$/.test(kind) && (window.PE_ARKUSZE || []).some(x => x.id === t.id + "-s") ? t.id + "-s" : null }; });
}
function appResultFor(sid, testId) {
  // ostatnie pełne podejście (nowe zadanie z całym testem nadpisuje starsze); „poprawa błędnych” się nie liczy – bierzemy wynik pierwszej wersji
  let best = null;
  for (const a of Object.values(S.data.assignments || {})) {
    if (a.testId !== testId || (a.studentId && a.studentId !== sid) || a.only) continue;
    const r = S.data.results[a.id]; if (r && typeof r.score === "number" && r.max) { if (!best || String(r.submittedAt || r.doneAt || "") > String(best.submittedAt || best.doneAt || "")) best = { ...r, aid: a.id }; }
  }
  if (!best) return null;
  return best.firstScore != null && best.firstMax ? { ...best, score: best.firstScore, max: best.firstMax, corrected: { score: best.score, max: best.max } } : best;
}
function maturaCell(sid, sh, topics) {
  const r1 = appResultFor(sid, sh.id), r2 = sh.listen ? appResultFor(sid, sh.listen) : null;
  if (r1 || r2) { const sc = (r1 ? r1.score : 0) + (r2 ? r2.score : 0), mx = (r1 ? r1.max : 0) + (r2 ? r2.max : 0);
    const def = (window.PE_ARKUSZE || []).find(x => x.id === sh.id); const nOpen = def ? def.questions.filter(q => q.type === "open" && !q.removed).length : 0;
    const pend = r1 && nOpen ? nOpen - Object.keys(r1.openPts || {}).filter(k => !(def.questions[k] || {}).removed).length : 0;
    const one = r => r ? { pct: Math.round(r.score / r.max * 100), pts: r.score, max: r.max, app: true } : null;
    return { pct: Math.round(sc / mx * 100), pts: sc, max: mx, app: true, pend: Math.max(0, pend), part: sh.listen && !(r1 && r2) ? (r1 ? "bez słuchania" : "tylko słuchanie") : "", zad: one(r1) && { ...one(r1), pend: Math.max(0, pend) }, sl: one(r2), fix: (r1 && r1.corrected) || null, a1: r1 ? r1.aid : null, a2: r2 ? r2.aid : null }; }
  const x = (topics || {})[sh.key]; if (x && typeof x.pct === "number") return { pct: x.pct, pts: x.pts, max: x.max, app: false };
  return null;
}
function maturaAvg(cells) { const c = cells.filter(x => x && !x.pend); return c.length ? Math.round(c.reduce((a, x) => a + x.pct, 0) / c.length) : null; }
function maturaTable(kind, list0, progOf, selAct) {
  const sh = maturaSheets(kind); if (!sh.length) return "";
  const skipK = st => (st.skipMat || []).includes(kind); const list = list0.filter(st => !skipK(st)), hidden = list0.filter(skipK);
  const hidBtn = st => `<button class="btn sm ghost" data-act="matSkip" data-id="${st.id}" data-k="${kind}" data-v="1" title="Nie pokazuj ${esc(st.name)} w tej tabeli (np. nie pisze tego poziomu)" style="padding:2px 6px">✕</button>`;
  const eng = !/mat$|^M$|^E$|e8$/.test(kind);
  const td = (c, i, aid) => `<td title="${esc(sheetLabel(sh[i]))}${c ? ` · ${c.pts}/${c.max} pkt${c.part ? " · " + c.part : ""}${c.pend ? ` · ${c.pend} zad. otwartych czeka na ocenę – wynik niepełny` : ""}${c.fix ? ` · pierwsza wersja (po poprawie: ${c.fix.score}/${c.fix.max})` : ""}${c.app ? " · z aplikacji" : " · wpisane"}` : ""}">${c ? (aid ? `<button type="button" data-act="viewResult" data-id="${aid}" style="border:0;background:none;padding:0;cursor:pointer;font:inherit" aria-label="Otwórz arkusz">${c.pend ? pendChip(c.pend) : pctChip(c.pct)}</button>` : (c.pend ? pendChip(c.pend) : pctChip(c.pct))) : '<span class="muted">–</span>'}</td>`;
  const line = (first, label, cells, strong, ids, noTot) => { const av = maturaAvg(cells); return `<tr${strong ? ' class="mrazem"' : ""}>${first}${eng ? `<td class="small">${label}</td>` : ""}<td>${cells.filter(Boolean).length}${noTot ? "" : "/" + sh.length}</td><td>${av === null ? "–" : pctChip(av)}</td>${cells.map((c, i) => td(c, i, ids ? ids[i] : null)).join("")}</tr>`; };
  const rows = list.map(s => { const cells = sh.map(x => maturaCell(s.id, x, (progOf(s.id) || {}).topics)); const nm = (selAct ? `<button class="btn sm ghost" data-act="${selAct}" data-id="${s.id}">${esc(s.name)}</button>` : `<b class="small">${esc(s.name)}</b>`) + hidBtn(s);
    const aidOf = k => cells.map(c => c && c.app ? (k === 1 ? c.a1 : k === 2 ? c.a2 : (c.a1 || c.a2)) || null : null);
    if (!eng) return line(`<td>${nm}</td>`, "", cells, false, aidOf(0));
    return line(`<td rowspan="3" style="vertical-align:top;border-bottom:2px solid #d9cdf0">${nm}</td>`, "zadania", cells.map(c => c ? (c.app ? c.zad : null) : null), false, aidOf(1))
      + (() => { const ex = (s.noListen || []).includes(kind); return line("", `słuchanie${ex ? ' <span class="chip" title="Zwolniona z kolejnych słuchań – brakujące nie są liczone">zwolniona</span>' : ""} <button class="btn sm ghost" data-act="noListen" data-id="${s.id}" data-k="${kind}" data-v="${ex ? 0 : 1}" style="padding:1px 6px" title="${ex ? "Przywróć słuchania" : "Zwolnij z kolejnych słuchań w tej tabeli"}">${ex ? "przywróć" : "zwolnij"}</button>`, cells.map(c => c ? (c.app ? c.sl : null) : null), false, aidOf(2), ex); })()
      + line("", "razem", cells, true, aidOf(0)); }).join("");
  return `<section class="panel"><h2>${MATURA_NAME[kind]}</h2><p class="small muted">${eng ? "Dla każdego ucznia: wynik z zadań (bez słuchania), ze słuchania i razem; wynik wpisany ręcznie widać tylko w „razem”. " : ""}${MATURA_GROUP[kind] ? "Arkusze ułożone od najstarszego, próbne CKE (grudzień / marzec) są w swoich miejscach i mają podpis „CKE”. " : ""}Liczy się pierwsza wersja – „poprawa błędnych” nie zmienia wyniku. Jeśli zadasz cały arkusz jeszcze raz, w tabeli pojawi się nowszy wynik.</p><div class="tablewrap"><table class="compact"><thead><tr><th>Uczeń</th>${eng ? "<th>Część</th>" : ""}<th>Zrobione</th><th>Średnia</th>${sh.map(x => `<th title="${esc(sheetLabel(x))}"${x.cke ? ' style="background:var(--accent-soft)"' : ""}>${x.n}<br><span class="small muted" style="font-weight:400">${esc(x.when.replace(/(\S+)\s+20(\d\d)/, (m, a, b) => a.slice(0, 3) + " " + b))}${x.cke ? "<br>CKE" : ""}</span></th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>${hidden.length ? `<p class="small muted" style="margin-top:8px">Ukryci w tej tabeli: ${hidden.map(st => `${esc(st.name)} <button class="btn sm ghost" data-act="matSkip" data-id="${st.id}" data-k="${kind}" data-v="0" style="padding:2px 6px">pokaż</button>`).join(" · ")}</p>` : ""}</section>`;
}
function maturaLinks(c, act) {
  if (!c || !c.app) return "";
  const b = (id, l) => id ? `<button class="btn sm ghost" data-act="${act}" data-id="${id}">${l}</button>` : "";
  return c.a1 && c.a2 ? b(c.a1, "🔍 Zadania") + b(c.a2, "🎧 Słuchanie") : b(c.a1 || c.a2, "🔍 Zobacz odpowiedzi");
}
function maturaRows(kind, sid, topics, attr) {
  const sh = maturaSheets(kind); const P = attr === "m" ? ["mpts", "mmax"] : ["epts", "emax"];
  return sh.map(x => { const app = maturaCell(sid, x, {}); const t = (topics || {})[x.key] || {};
    const def = (window.PE_ARKUSZE || []).find(y => y.id === x.id); const rm = def ? def.questions.filter(q => q.removed).map(q => q.label.replace(/^Zadanie\s*/, "").replace(/\.$/, "")) : [];
    const newMax = rm.length ? maxTest(def) + openMax(def) : null;
    const dflt = typeof t.max === "number" ? t.max : (newMax || (attr === "m" ? mathMaxDefault(x.key) : null));
    const rmNote = rm.length && !app ? `<span class="small" style="flex-basis:100%;color:var(--warn,#b45309)">Bez zadań ${esc([...new Set(rm)].join(", "))} (poza wymaganiami od 2025) – licz na ${newMax} pkt${typeof t.max === "number" && t.max !== newMax ? `, teraz wpisane na ${t.max}` : ""}.</span>` : "";
    return `<div class="row" style="flex-wrap:wrap"><span class="num">${x.n}</span><span class="grow"><b>${x.cke ? "Próbna CKE" : "Matura"} ${esc(x.when)}</b></span>${maturaLinks(app, "viewResult")}
    ${app ? `<span class="small muted">w aplikacji: ${app.pts}/${app.max} pkt${app.part ? " (" + app.part + ")" : ""}${app.pend ? ` · ${app.pend} zad. otwartych do oceny` : ""}</span>${app.pend ? pendChip(app.pend) : pctChip(app.pct)}` : `<span style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><input type="number" min="0" step="0.5" inputmode="decimal" data-${P[0]}="${x.key}" value="${typeof t.pts === "number" ? t.pts : ""}" placeholder="pkt" style="width:72px" aria-label="Punkty: ${esc(sheetLabel(x))}"><span class="muted">na</span><input type="number" min="1" step="0.5" inputmode="decimal" data-${P[1]}="${x.key}" value="${dflt ?? ""}" placeholder="max" style="width:72px" aria-label="Maksimum: ${esc(sheetLabel(x))}"><span class="muted small">pkt</span></span>${pctChip(t.pct)}`}${rmNote}</div>`; }).join("");
}
function studentMatury() {
  const me = S.data.me || {}; const out = [];
  for (const kind of ["E", "M", "P", "R"]) {
    const topics = ((kind === "M" || kind === "E" ? S.data.mathP : S.data.engP) || {}).topics || {};
    const done = maturaSheets(kind).map(x => [x, maturaCell(me.id || S.user.studentId, x, topics)]).filter(([, c]) => c);
    if (done.length) out.push(`<h3 style="margin:10px 0 4px">${{ E: "Egzamin ósmoklasisty – matematyka", M: "Matematyka", P: "Angielski – poziom podstawowy", R: "Angielski – poziom rozszerzony" }[kind]} ${maturaAvg(done.map(d => d[1])) === null ? "" : `<span class="small muted">· średnia ${maturaAvg(done.map(d => d[1]))}%</span>`}</h3><div class="tablewrap"><table><thead><tr><th>Arkusz</th><th>Punkty</th><th>Wynik</th></tr></thead><tbody>${done.map(([x, c]) => `<tr><td>${esc(sheetLabel(x))}${c.app ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">${maturaLinks(c, "openTest")}</div>` : ""}</td><td>${c.pend ? '<span class="small muted">czeka na ocenę zadań otwartych</span>' : `${c.pts}/${c.max}`}</td><td>${c.pend ? pendChip(c.pend) : pctChip(c.pct)}</td></tr>`).join("")}</tbody></table></div>`);
  }
  return out.length ? `<section class="panel"><h2>Arkusze egzaminacyjne – Twoje wyniki</h2>${out.join("")}</section>` : "";
}
function renderMatematyka() {
  const list = Object.values(S.data.students).filter(s => s.mathMatura).sort((a, b) => a.name.localeCompare(b.name, "pl"));
  const others = Object.values(S.data.students).filter(s => !s.mathMatura).sort((a, b) => a.name.localeCompare(b.name, "pl"));
  const addForm = `<div class="frow"><label class="f">Dopisz maturzystę<select id="mathAddSel">${others.map(s => `<option value="${s.id}">${esc(s.name)}${s.klasa ? " (" + esc(s.klasa) + ")" : ""}</option>`).join("")}</select></label><button class="btn" data-act="mathAdd">Dopisz</button></div>`;
  const head = `<div class="head"><div><p class="eyebrow">Testy z działów · wyniki wpisujesz ręcznie</p><h1>Matura z matematyki</h1></div></div>`;
  if (!list.length) {
    const found = MATH_DEFAULT.filter(id => S.data.students[id]).map(id => S.data.students[id].name);
    return head + `<section class="panel"><p>Nie ma jeszcze maturzystów z matematyki.</p>${found.length ? `<div><button class="btn primary" data-act="mathDefaults">Dodaj: ${esc(found.join(", "))}</button></div>` : '<p class="small muted">Najpierw zaimportuj uczniów w Ustawieniach.</p>'}${others.length ? addForm : ""}</section>`;
  }
  if (!S.selM || (S.selM !== "__all" && S.selM !== "__mat" && !list.find(s => s.id === S.selM))) S.selM = "__all";
  if (S.selM === "__mat" && !maturaSheets("mat").length) S.selM = "__all";
  const pills = `<div class="pills"><button data-act="selM" data-id="__all" aria-pressed="${S.selM === "__all"}">Przegląd działów</button><button data-act="selM" data-id="__mat" aria-pressed="${S.selM === "__mat"}">Matury próbne</button>${list.map(s => `<button data-act="selM" data-id="${s.id}" aria-pressed="${s.id === S.selM}">${esc(s.name)}</button>`).join("")}</div>`;
  if (S.selM === "__all") {
    const rows = list.map(s => { const t = (S.data.mathProgress[s.id] || {}).topics || {}; const st = mathStats(s.id);
      return `<tr><td><button class="btn sm ghost" data-act="selM" data-id="${s.id}">${esc(s.name)}</button></td><td>${st.done}/${MATH_TOPICS.length}</td><td>${st.avg === null ? "–" : pctChip(st.avg)}</td>${MATH_TOPICS.map((_, i) => { const x = t[tkey(i)]; return `<td>${x && x.done ? (typeof x.pct === "number" ? pctChip(x.pct) : '<span class="chip ok">✓</span>') : '<span class="muted">–</span>'}</td>`; }).join("")}</tr>`; }).join("");
    return head + pills + `<section class="panel"><p class="small muted">Kliknij imię, żeby wpisać wyniki. Po najechaniu na skrót zobaczysz pełną nazwę działu.<br>${PCT_LEGEND}</p><div class="tablewrap"><table class="compact"><thead><tr><th>Uczeń</th><th>Działy</th><th>Średnia</th>${MATH_TOPICS.map((n, i) => `<th title="${i + 1}. ${esc(n)}">${esc(MATH_SHORT[i])}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div></section>` + maturaTable("M", list, id => S.data.mathProgress[id], "selM") + `<section class="panel">${others.length ? addForm : ""}</section>`;
  }
  if (S.selM === "__mat") return head + pills + `<section class="panel"><p class="small muted">Wyniki z aplikacji wpisują się same. Arkusz robiony na papierze wpisz u konkretnego ucznia (kliknij imię). Po najechaniu na wynik zobaczysz punkty i datę arkusza.<br>${PCT_LEGEND}</p></section>` + maturaTable("M", list, id => S.data.mathProgress[id], "selM") + (() => { const e8 = new Set(Object.values(S.data.assignments).filter(a => /^mat-e8-/.test(a.testId || "")).map(a => a.studentId)); const l8 = Object.values(S.data.students).filter(s => e8.has(s.id)).sort((a, b) => a.name.localeCompare(b.name, "pl")); return l8.length ? maturaTable("E", l8, id => S.data.mathProgress[id], "") : `<section class="panel"><h2>${MATURA_NAME.E}</h2><p class="small muted">Tabela pojawi się, gdy zadasz komuś arkusz egzaminu ósmoklasisty (np. w oknie „Seria”).</p></section>`; })();
  const s = S.data.students[S.selM]; const t = (S.data.mathProgress[s.id] || {}).topics || {}; const st = mathStats(s.id);
  const items = MATH_TOPICS.map((n, i) => { const k = tkey(i); const x = t[k] || {};
    return `<div class="row"><span class="num">${i + 1}</span><span class="grow"><b>${esc(n)}</b>${x.date ? `<span class="small muted">wpisane ${new Date(x.date).toLocaleDateString("pl-PL")}</span>` : ""}</span>
    <label class="check"><input type="checkbox" data-mdone="${k}" ${x.done ? "checked" : ""}> zrobione</label>
    <span style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><input type="number" min="0" step="0.5" inputmode="decimal" data-mpts="${k}" value="${typeof x.pts === "number" ? x.pts : ""}" placeholder="pkt" style="width:72px" aria-label="Punkty: ${esc(n)}"><span class="muted">na</span><input type="number" min="1" step="0.5" inputmode="decimal" data-mmax="${k}" value="${typeof x.max === "number" ? x.max : (mathMaxDefault(k) ?? "")}" placeholder="max" style="width:72px" aria-label="Maksymalna liczba punktów: ${esc(n)}"><span class="muted small">pkt</span></span>${pctChip(x.pct)}${redoCell("mat", k, n, x)}</div>`; }).join("");
  return head + pills + `<section class="panel"><div class="head"><div><h2>${esc(s.name)}</h2><p class="small muted">${esc(s.klasa || "")}</p></div><button class="btn sm ghost" data-act="mathRemove" data-id="${s.id}">Usuń z maturzystów</button></div>
  <div class="stats"><div class="stat"><span class="small muted">Działy zrobione</span><b>${st.done}/${MATH_TOPICS.length}</b></div><div class="stat"><span class="small muted">Średni wynik</span><b>${st.avg === null ? "–" : st.avg + "%"}</b></div></div>
  <p class="small muted">Wpisz, ile punktów uczeń zdobył i na ile był test – procent liczy się sam, a dział oznacza się jako zrobiony. Maksymalna liczba punktów podpowiada się z wyników innych uczniów.</p></section><div class="list">${items}</div>
  <section class="panel" style="margin-top:18px"><h2>Matury próbne</h2><p class="small muted">Wynik z aplikacji pokazuje się sam. Jeśli arkusz był na papierze, wpisz punkty. Próbne CKE (grudzień / marzec) są w kolejności dat, razem z pozostałymi.</p></section><div class="list">${maturaRows("M", s.id, t, "m")}</div>`;
}
function redoCell(subj, k, name, x, compact) {
  const redo = x.redo ? `<span class="small muted">zadane ponownie ${fmtDate(x.redo.slice(0, 10))}</span>` : "";
  return `<div class="redo" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;${compact ? "" : "flex-basis:100%;padding-left:34px"}"><input type="text" data-wrong="${k}" data-wsubj="${subj}" value="${esc(x.wrong || "")}" placeholder="błędne zadania, np. 3, 7, 12" style="width:${compact ? 170 : 230}px;font-size:14px;padding:6px 8px" aria-label="Błędne zadania: ${esc(name)}"><button class="btn sm" data-act="redoTopic" data-k="${k}" data-subj="${subj}" ${x.wrong ? "" : "disabled"}>Zadaj ponownie</button>${redo}</div>`;
}
function redoTopicModal(subj, k) {
  const sid = subj === "mat" ? S.selM : S.sel; const prog = (subj === "mat" ? S.data.mathProgress : S.data.engProgress)[sid] || {}; const x = (prog.topics || {})[k] || {};
  const name = subj === "mat" ? MATH_TOPICS[MATH_KEYS.indexOf(k)] : ENG_AREAS[Number(k.slice(1)) - 1];
  const list = String(x.wrong || "").replace(/\s+/g, " ").trim();
  openModal({ title: `Zadaj ponownie: ${name}`, submit: "Zadaj", body: `
  <label class="f">Tytuł zadania<input name="title" value="${esc(`Poprawa: ${subj === "mat" ? name : "test ze słownictwa – " + name} – zadania ${list}`)}"></label>
  <label class="f">Opis (zobaczy uczeń)<textarea name="desc" rows="3">${esc(`Rozwiąż jeszcze raz zadania ${list} z testu ${subj === "mat" ? "z działu „" + name + "”" : "ze słownictwa „" + name + "”"}, które poprzednio wyszły źle. Sprawdź, gdzie był błąd.`)}</textarea></label>
  <label class="f">Termin wykonania<input type="date" name="due" value="${defaultDue(sid)}" data-due></label>
  <div class="acts"><span class="small muted">Termin:</span><button type="button" class="btn sm ghost" data-due-set="next">do następnej lekcji</button><button type="button" class="btn sm ghost" data-due-set="week">za tydzień</button><button type="button" class="btn sm ghost" data-due-set="none">bez terminu</button><span class="small muted" data-due-info>${dueInfo(sid)}</span></div>
  <input type="hidden" name="sid" value="${sid}">`,
    onMount: (f, ov) => wireDue(ov),
    onSubmit: async fd => {
      const title = String(fd.get("title") || "").trim(); if (!title) { toast("Wpisz tytuł."); return false; }
      await addCustom(sid, title, String(fd.get("desc") || "").trim(), String(fd.get("due") || ""));
      if (subj === "mat") await saveMath(sid, k, { redo: new Date().toISOString() }); else await saveEng(sid, k, { redo: new Date().toISOString() });
      toast(`Zadane: ${sName(sid)}`); return true;
    } });
}
function mathMaxDefault(k) { for (const p of Object.values(S.data.mathProgress || {})) { const x = (p.topics || {})[k]; if (x && typeof x.max === "number") return x.max; } return null; }
async function saveMath(sid, k, patch) {
  const mp = S.data.mathProgress[sid] || { id: sid, topics: {} }; mp.topics = mp.topics || {};
  mp.topics[k] = { ...(mp.topics[k] || {}), ...patch, date: new Date().toISOString() }; S.data.mathProgress[sid] = mp;
  await B.update("mathProgress", sid, { topics: { [k]: mp.topics[k] } });
}


/* ---------------- Laura: materiały na lekcje ---------------- */
const MAT_CATS = [["ang-pr", "Angielski – rozszerzenie"], ["ang-c1", "Angielski – C1 PLUS"], ["ang-pp", "Angielski – podstawa"], ["mat", "Matematyka"]];
(function () { const st = document.createElement("style"); st.textContent = `.md{max-width:780px;display:grid;gap:12px}.md h2{font-size:20px;margin-top:14px;padding-top:14px;border-top:1px solid var(--line)}.md h3{font-size:16px;margin-top:6px}.md p{line-height:1.65}.md .mdq{margin:0;background:var(--surface);border-left:3px solid var(--mustard);padding:10px 16px;border-radius:6px;display:grid;gap:8px}.md ol,.md ul{margin:0;padding-left:24px;display:grid;gap:6px}.md ul.mdsub{list-style:none;padding-left:4px;margin-top:4px;gap:2px}.md table td,.md table th{white-space:normal;vertical-align:top}.keybox{border:1px dashed var(--accent);border-radius:var(--r);padding:16px;background:var(--accent-soft)}#printArea{display:none}
@media print{@page{size:A4;margin:16mm 15mm}body{background:#fff!important;padding:0!important}#app,.toast,.ov{display:none!important}#printArea{display:block!important;color:#000;font:11.5pt/1.5 var(--f)}
#printArea .pbrand{display:flex;justify-content:space-between;align-items:baseline;border-bottom:2px solid #5b2a86;padding-bottom:6px;margin-bottom:14px;font-size:9pt;color:#5b2a86;font-weight:700;letter-spacing:.08em}
#printArea h1{font-size:18pt;margin:0 0 10px}#printArea .md{max-width:none;gap:8px}#printArea .md h2{font-size:14pt;border-top:1px solid #bbb;margin-top:10px;padding-top:10px}
#printArea .md .mdq{background:#f4f1f8;border-left:3px solid #d9a21b;break-inside:avoid}#printArea table{break-inside:avoid;width:100%;border-collapse:collapse}#printArea th,#printArea td{border:1px solid #ccc;padding:4px 7px;white-space:normal;font-size:10.5pt}
#printArea .pbreak{break-before:page;page-break-before:always}#printArea p,#printArea li{orphans:3;widows:3}#printArea .md ol>li{break-inside:avoid}
#printArea .namebox{display:flex;gap:24px;margin-bottom:12px;font-size:10.5pt}#printArea .namebox span{flex:1;border-bottom:1px solid #999;padding-bottom:2px}}`; document.head.appendChild(st); })();
function inl(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, "$1<i>$2</i>"); }
function md(src) {
  const L = String(src || "").replace(/\r/g, "").split("\n"); const out = []; let i = 0;
  const special = l => /^(#{2,3}\s|>|\s*\||\d+\.\s|-\s)/.test(l);
  while (i < L.length) {
    const l = L[i]; let m;
    if (!l.trim()) { i++; continue; }
    if ((m = l.match(/^(#{2,3})\s+(.*)/))) { const h = m[1].length; out.push(`<h${h}>${inl(m[2])}</h${h}>`); i++; continue; }
    if (l.startsWith(">")) { const q = []; while (i < L.length && L[i].startsWith(">")) { q.push(L[i].replace(/^>\s?/, "")); i++; } out.push(`<blockquote class="mdq">${md(q.join("\n"))}</blockquote>`); continue; }
    if (l.trim().startsWith("|")) {
      const rows = []; while (i < L.length && L[i].trim().startsWith("|")) { rows.push(L[i].trim()); i++; }
      const cells = r => r.replace(/^\||\|$/g, "").split("|").map(c => c.trim());
      const body = rows.filter((r, k) => !(k === 1 && /^\|[\s:|-]+\|$/.test(r)));
      out.push(`<div class="tablewrap"><table>${body.map((r, k) => `<tr>${cells(r).map(c => k === 0 ? `<th>${inl(c)}</th>` : `<td>${inl(c)}</td>`).join("")}</tr>`).join("")}</table></div>`); continue;
    }
    if (/^\d+\.\s/.test(l) || /^-\s/.test(l)) {
      const ordered = /^\d+\.\s/.test(l); const re = ordered ? /^\d+\.\s/ : /^-\s/; const items = [];
      while (i < L.length && (re.test(L[i]) || (/^\s{2,}-\s/.test(L[i]) && items.length))) { if (re.test(L[i])) items.push({ t: L[i].replace(re, ""), sub: [] }); else items[items.length - 1].sub.push(L[i].replace(/^\s+-\s/, "")); i++; }
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map(it => `<li>${inl(it.t)}${it.sub.length ? `<ul class="mdsub">${it.sub.map(x => `<li>${inl(x)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</${tag}>`); continue;
    }
    const p = []; while (i < L.length && L[i].trim() && !special(L[i])) { p.push(L[i]); i++; }
    out.push(`<p>${inl(p.join(" "))}</p>`);
  }
  return out.join("");
}
/* ---------------- materiały interaktywne (luki, łączenie, wybór, „Sprawdź”) ---------------- */
const IMD = {};
function imdKey(key) {
  const K = {};
  let cur = null;
  for (const line of String(key || "").split("\n")) {
    const m = line.match(/^\*\*Zadanie (\d+):\*\*\s*(.*)$/);
    if (!m) { const q = cur && line.match(/^(\d+)\.\s+(.*)$/); if (q) cur[q[1]] = q[2].trim(); else if (/^(\*\*|##)/.test(line)) cur = null; continue; }
    const z = m[1], it = {}; K[z] = it; cur = m[2].trim() ? null : it;
    for (const part of m[2].split(/\s·\s/)) { const q = part.trim().match(/^(\d+)\s*\.?\s*([\s\S]*)$/); if (q) it[q[1]] = q[2].trim(); }
  }
  return K;
}
const imdNorm = s => " " + String(s || "").toLowerCase().replace(/[’‘`´]/g, "'").replace(/…/g, " ")
  .replace(/\bcan't\b/g, "cannot").replace(/\bwon't\b/g, "will not").replace(/\bshan't\b/g, "shall not").replace(/n't\b/g, " not")
  .replace(/'ll\b/g, " will").replace(/'re\b/g, " are").replace(/'ve\b/g, " have").replace(/'m\b/g, " am").replace(/'d\b/g, " would")
  .replace(/[.,!?;:"„”()]/g, " ").replace(/\s+/g, " ").trim() + " ";
function imdAlts(ans) {
  let a = String(ans || "").replace(/\*/g, "");
  a = a.replace(/\s*\(([^)]*)\)/g, (all, x) => /[ąćęłńóśźż]|nie |zostaje|pasuje|BrE|AmE|zob|:/i.test(x) || /^[A-H]$/.test(x) ? "" : all);
  const out = [];
  for (let alt of a.split(/\s\/\s/)) {
    alt = alt.trim(); if (!alt) continue;
    let vs = [alt];
    for (let g = 0; g < 4; g++) { const nx = []; for (const v of vs) { const m = v.match(/(\w)?\(([^)]+)\)/); if (!m) { nx.push(v); continue; } nx.push(v.replace(m[0], (m[1] || "") + m[2]), v.replace(m[0], (m[1] || ""))); } vs = nx; }
    out.push(...vs);
  }
  return out;
}
/* Słowa z ramki zawsze w kolejności innej niż kolejność luk (stała dla danego materiału). */
function imdMix(w, seed) {
  let h = 2166136261; for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
  let best = w.slice();
  for (let k = 0; k < 40; k++) { const x = w.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } best = x; if (x.filter((v, i) => v === w[i]).length <= 1) break; }
  return w.length > 2 ? best : w;
}
function imd(body, key, uid) {
  const K = imdKey(key); IMD[uid] = { K, store: {} };
  const parts = String(body || "").replace(/\r/g, "").split(/^(?=\*\*Zadanie \d+\.\*\*)/m);
  return parts.map(sec => {
    const zm = sec.match(/^\*\*Zadanie (\d+)\.\*\*/); if (!zm || !K[zm[1]]) return md(sec);
    if (!Object.keys(K[zm[1]]).length) return `<section class="izad" data-uid="${uid}">${md(sec)}<textarea class="iopen iessay" rows="10" placeholder="Napisz tutaj swoją wypowiedź…"></textarea><p class="small muted iwc">0 słów</p></section>`;
    const z = zm[1], A = K[z], isLet = n => /^[A-Ha-h]$/.test(String(A[n] || "").replace(/\s*\(.*$/, "").trim());
    const st = IMD[uid].store[z] = { choices: {}, bank: [], pp: {} }; let tbl = false, lastN = null, bankDone = false;
    const L = sec.split("\n").map(line => {
      if (!bankDone && /^>\s*[^*(>]+(\s·\s[^·]+){2,}$/.test(line) && !/\*\*\(/.test(line)) { bankDone = true; st.bank = imdMix(line.replace(/^>\s*/, "").split(/\s·\s/).map(x => x.trim()).filter(Boolean), uid + "|" + z); return "⟦W⟧"; }
      if (line.startsWith(">")) return line.replace(/\*\*\((\d+)\)\*\*\s*_{3,}/g, (a, n) => `**(${n})** ⟦B¦${n}⟧`);
      if (line.trim().startsWith("|")) {
        const cells = line.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());
        if (/^luka$/i.test(cells[0])) { tbl = true; return line; }
        if (/^[\s:|-]+$/.test(line.trim())) return line;
        if (tbl && /^\d+$/.test(cells[0])) return "| " + cells[0] + " | " + cells.slice(1).map((c, i) => `⟦T¦${cells[0]}¦${"ABCD"[i]}⟧${c}`).join(" | ") + " |";
        const c0 = cells[0].match(/^(\d+)\.\s/), c1 = (cells[1] || "").match(/^([a-hA-H])\.\s/);
        if (c0 || c1) return "| " + [c0 ? cells[0] + ` ⟦L¦${c0[1]}⟧` : cells[0], c1 ? `⟦X¦${c1[1].toUpperCase()}⟧` + cells[1] : (cells[1] || ""), ...cells.slice(2)].join(" | ") + " |";
        return line;
      }
      let m;
      if ((m = line.match(/^\s{2,}-\s([A-H])\.\s(.*)$/)) && lastN) return `    - ⟦M¦${lastN}¦${m[1]}⟧**${m[1]}.** ${m[2]}`;
      if ((m = line.match(/^-\s([A-H])\.\s(.*)$/))) return `- ⟦X¦${m[1]}⟧**${m[1]}.** ${m[2]}`;
      if ((m = line.match(/^(\d+)\.\s(.*)$/))) {
        const n = m[1]; let t = m[2]; lastN = n; if (A[n] == null) return line;
        if (/\*[^*]+ \/ [^*]+\*/.test(t)) { let i = 0; t = t.replace(/\*([^*]+ \/ [^*]+)\*/g, (a, x) => { st.choices[n + "_" + i] = x.split(/\s\/\s/).map(y => y.trim()); return `⟦C¦${n}¦${i++}⟧`; }); return `${n}. ${t}`; }
        if (/\s_{3}\s*$/.test(t)) return `${n}. ${t.replace(/\s_{3}\s*$/, " ⟦PF¦" + n + "⟧")}`;
        let k = 0; const t2 = t.replace(/_{4,}|……/g, () => `⟦G¦${n}¦${k++}⟧`);
        if (k === 1) { const g = t.split(/_{4,}|……/); st.pp[n] = [g[0].split("→").pop().replace(/\(\*\*[A-Z' ]+\*\*\)/g, "").trim(), (g[1] || "").replace(/\([^)]*\)/g, "").trim()]; }
        if (k) return `${n}. ${t2}`;
        return `${n}. ${t} ⟦${isLet(n) ? "L" : "O"}¦${n}⟧`;
      }
      return line;
    }).join("\n");
    let h = md(L);
    h = h.replace(/<p>⟦W⟧<\/p>/, st.bank.length ? `<div class="ibank">${st.bank.map((w, i) => `<span class="ichip" draggable="true" data-w="${esc(w)}">${esc(w)}</span>`).join("")}</div>` : "")
      .replace(/<li>⟦M¦(\d+)¦([A-H])⟧/g, '<li class="iopt" data-n="$1" data-v="$2">')
      .replace(/<td>⟦T¦(\d+)¦([A-D])⟧/g, '<td class="iopt" data-n="$1" data-v="$2">')
      .replace(/<(li|td)>⟦X¦([A-H])⟧/g, '<$1 data-xl="$2">')
      .replace(/⟦G¦(\d+)¦(\d+)⟧/g, '<input class="igap" data-n="$1" data-k="$2" autocomplete="off" autocapitalize="off" spellcheck="false">')
      .replace(/⟦B¦(\d+)⟧/g, (a, n) => tbl ? `<span class="itsel" data-n="${n}">…</span>` : isLet(n) ? `<input class="ilet" data-n="${n}" maxlength="1" autocomplete="off">` : `<input class="igap" data-n="${n}" data-k="0" autocomplete="off" autocapitalize="off" spellcheck="false">`)
      .replace(/⟦C¦(\d+)¦(\d+)⟧/g, (a, n, i) => `<span class="ich">${(st.choices[n + "_" + i] || []).map(o => `<button type="button" class="ichb" data-n="${n}" data-i="${i}" data-v="${esc(o)}">${esc(o)}</button>`).join('<span class="muted">/</span>')}</span>`)
      .replace(/⟦PF¦(\d+)⟧/g, '<span class="ipf"><button type="button" class="ichb" data-n="$1" data-i="0" data-v="P">P</button><button type="button" class="ichb" data-n="$1" data-i="0" data-v="F">F</button></span>')
      .replace(/⟦L¦(\d+)⟧/g, '<input class="ilet" data-n="$1" maxlength="1" autocomplete="off">')
      .replace(/⟦O¦(\d+)⟧/g, '<textarea class="iopen" data-n="$1" rows="2" placeholder="Twoja odpowiedź"></textarea>');
    return `<section class="izad" data-uid="${uid}" data-z="${z}">${h}<div class="ichk"><button type="button" class="btn sm primary" data-ichk>Sprawdź</button><button type="button" class="btn sm ghost" data-ishow hidden>Pokaż poprawne</button><button type="button" class="btn sm ghost" data-iclr>Wyczyść</button><span class="ires small"></span></div></section>`;
  }).join("");
}
function imdItems(sec) {
  const by = {};
  sec.querySelectorAll("[data-n]").forEach(el => { if (el.closest(".izad") !== sec || el.classList.contains("ichip")) return; (by[el.dataset.n] = by[el.dataset.n] || []).push(el); });
  return by;
}
function imdVal(els) {
  const opts = els.filter(e => e.classList.contains("iopt"));
  if (opts.length && els.some(e => e.classList.contains("igap"))) return { kind: "pick", vals: [(opts.find(c => c.classList.contains("sel")) || {}).dataset?.v || ""], els: [opts], single: opts };
  const gaps = els.filter(e => e.classList.contains("igap")).sort((a, b) => a.dataset.k - b.dataset.k);
  if (gaps.length) return { kind: "gap", vals: gaps.map(g => g.value), els: gaps };
  const let_ = els.find(e => e.classList.contains("ilet")); if (let_) return { kind: "let", vals: [let_.value], els: [let_] };
  const op = els.find(e => e.tagName === "TEXTAREA"); if (op) return { kind: "open", vals: [op.value], els: [op] };
  const chs = els.filter(e => e.classList.contains("ichb") || e.classList.contains("iopt"));
  if (chs.length) { const groups = {}; chs.forEach(c => (groups[c.dataset.i || "0"] = groups[c.dataset.i || "0"] || []).push(c)); const keys = Object.keys(groups).sort(); return { kind: "pick", vals: keys.map(k => (groups[k].find(c => c.classList.contains("sel")) || {}).dataset?.v || ""), els: keys.map(k => groups[k]), single: chs }; }
  const ts = els.find(e => e.classList.contains("itsel")); if (ts) return { kind: "let", vals: [ts.dataset.v || ""], els: [ts] };
  return null;
}
function imdOk(kind, vals, ans, pp) {
  if (vals.every(v => !String(v).trim())) return false;
  let alts = imdAlts(ans);
  if (pp && vals.length === 1) { const pre = imdNorm(pp[0]).trim(), post = imdNorm(pp[1]).trim(); const ex = []; for (const a of alts) { let x = imdNorm(a).trim(); if (pre && x.startsWith(pre + " ")) x = x.slice(pre.length).trim(); if (post && x.endsWith(" " + post)) x = x.slice(0, -post.length).trim(); ex.push(x); if (pre) ex.push(imdNorm(pp[0] + " " + vals[0]).trim()); } const vv = imdNorm(vals[0]).trim(); if (ex.includes(vv) || alts.some(a => imdNorm(a).trim() === imdNorm(pp[0] + " " + vals[0] + " " + pp[1]).trim() || imdNorm(a).trim() === imdNorm(pp[0] + " " + vals[0]).trim())) return true; }
  if (kind === "let" || (kind === "pick" && vals.length === 1 && /^[A-HPF]$/.test(vals[0]))) { const a = String(ans).replace(/\s*\(.*$/, "").trim().toUpperCase(); return vals[0].trim().toUpperCase() === a; }
  if (kind === "pick" && vals.length > 1) { const parts = String(ans).split(/\s*[,;]\s*|\s·\s/); return vals.every((v, i) => imdAlts(parts[i] || parts[0]).some(a => imdNorm(a) === imdNorm(v))); }
  const joined = imdNorm(vals.join(" "));
  if (alts.some(a => imdNorm(a) === joined)) return true;
  if (vals.length > 1) return alts.some(a => { const ps = a.split(/\s*…\s*|\s*,\s*/); return ps.length === vals.length && ps.every((p, i) => imdNorm(p) === imdNorm(vals[i])); });
  return false;
}
function imdCheck(sec, show) {
  const uid = sec.dataset.uid, z = sec.dataset.z, A = (IMD[uid] && IMD[uid].K[z]) || {}; const by = imdItems(sec);
  let ok = 0, tot = 0, open = 0;
  sec.querySelectorAll(".iref").forEach(e => e.remove()); sec.querySelectorAll(".icorr").forEach(e => e.classList.remove("icorr"));
  for (const n of Object.keys(A)) {
    const els = by[n]; if (!els) continue; const v = imdVal(els); if (!v) continue;
    const ans = A[n];
    if (v.kind === "open") { open++; v.els[0].insertAdjacentHTML("afterend", `<span class="iref">Klucz: ${esc(ans)}</span>`); continue; }
    tot++; const good = imdOk(v.kind, v.vals, ans, v.kind === "gap" && IMD[uid].store[z] ? IMD[uid].store[z].pp[n] : null); if (good) ok++;
    const flat = v.kind === "pick" ? v.els.flat().filter(c => c.classList.contains("sel")) : v.els;
    els.forEach(e => e.classList.remove("ok", "bad"));
    if (flat.length) flat.forEach(e => e.classList.add(good ? "ok" : "bad")); else (v.els.flat ? v.els.flat() : v.els).forEach(e => e.classList.add("bad"));
    if (!good && show && v.kind === "pick" && v.single && v.single[0].classList.contains("iopt")) { const L = String(ans).replace(/\s*\(.*$/, "").trim().toUpperCase(); v.single.forEach(o => o.classList.toggle("icorr", o.dataset.v === L)); const ts = sec.querySelector(`.itsel[data-n="${n}"]`), co = v.single.find(o => o.dataset.v === L); if (ts && co) ts.insertAdjacentHTML("afterend", ` <span class="iref">✓ ${esc(co.textContent.trim())}</span>`); continue; }
    if (!good && show) { const last = (v.kind === "pick" ? v.els.flat() : v.els).slice(-1)[0]; const host = last.closest("li,td,span.ich,span.ipf") || last; host.insertAdjacentHTML(host.tagName === "TD" || host.tagName === "LI" ? "beforeend" : "afterend", ` <span class="iref">✓ ${esc(String(ans).replace(/\s*\(\*[^)]*\)/g, ""))}</span>`); }
  }
  const r = sec.querySelector(".ires"); r.innerHTML = tot ? `<b style="color:var(--${ok === tot ? "ok" : ok >= tot / 2 ? "warn" : "bad"})">Dobrze: ${ok}/${tot}</b>${open ? ` · ${open} do porównania z kluczem` : ""}` : (open ? "Porównaj swoje odpowiedzi z kluczem." : "");
  const sb = sec.querySelector("[data-ishow]"); if (sb) sb.hidden = ok === tot;
}
function imdCross(sec) {
  const lets = [...sec.querySelectorAll("input.ilet")].filter(i => i.closest(".izad") === sec).map(i => i.value.trim().toUpperCase()).filter(Boolean);
  const chosen = [...sec.querySelectorAll(".itsel")].map(s => s.dataset.v).filter(Boolean);
  sec.querySelectorAll("[data-xl]").forEach(e => e.classList.toggle("iused", lets.includes(e.dataset.xl.toUpperCase())));
  const vals = [...sec.querySelectorAll("input.igap")].map(i => imdNorm(i.value)).filter(v => v.trim());
  sec.querySelectorAll(".ichip").forEach(c => { const w = imdNorm(c.dataset.w), ws = w.trim().split(" "); c.classList.toggle("iused", vals.some(v => v === w || (ws.length > 1 && v.trim().split(" ").slice(-1)[0] === ws.slice(-1)[0] && v.trim()[0] === ws[0][0]) || (ws.length === 1 && ws[0].length > 3 && v.trim().startsWith(ws[0].slice(0, -1))))); });
  void chosen;
}
let IMD_FOCUS = null;
document.addEventListener("focusin", e => { if (e.target.matches && e.target.matches("input.igap")) IMD_FOCUS = e.target; });
document.addEventListener("input", e => {
  const t = e.target; if (!t.closest || !t.closest(".izad")) return; const sec = t.closest(".izad");
  if (t.classList.contains("ilet")) t.value = t.value.toUpperCase();
  if (t.classList.contains("iessay")) { const w = (t.value.match(/[A-Za-z0-9'’-]+/g) || []).length; const c = sec.querySelector(".iwc"); if (c) c.textContent = w + " słów"; return; }
  t.classList.remove("ok", "bad");
  if (t.classList.contains("igap")) { const os = [...sec.querySelectorAll(`li.iopt[data-n="${t.dataset.n}"]`)]; if (os.length) { const v = imdNorm(t.value).trim(); os.forEach(o => { o.classList.remove("ok", "bad"); o.classList.toggle("sel", !!v && (imdNorm(o.textContent.replace(/^\s*[A-H]\.\s*/, "")).trim() === v || v.toUpperCase() === o.dataset.v)); }); } }
  imdCross(sec);
});
document.addEventListener("click", e => {
  const t = e.target; const sec = t.closest && t.closest(".izad"); if (!sec) return;
  const opt = t.closest(".ichb, .iopt");
  if (opt && opt.dataset.n) {
    const grp = [...sec.querySelectorAll(`[data-n="${opt.dataset.n}"]`)].filter(x => (x.classList.contains("ichb") || x.classList.contains("iopt")) && (x.dataset.i || "0") === (opt.dataset.i || "0"));
    const was = opt.classList.contains("sel"); grp.forEach(x => x.classList.remove("sel", "ok", "bad")); if (!was) opt.classList.add("sel");
    if (opt.tagName === "LI") { const txt = was ? "" : opt.textContent.replace(/^\s*[A-H]\.\s*/, "").trim(); sec.querySelectorAll(`input.igap[data-n="${opt.dataset.n}"]`).forEach(g => { g.value = txt; g.classList.remove("ok", "bad"); }); }
    if (opt.tagName === "TD") { const s = sec.querySelector(`.itsel[data-n="${opt.dataset.n}"]`); if (s) { s.dataset.v = was ? "" : opt.dataset.v; s.textContent = was ? "…" : opt.textContent; s.classList.remove("ok", "bad"); } }
    return;
  }
  const chip = t.closest(".ichip");
  if (chip) { let inp = IMD_FOCUS && IMD_FOCUS.closest(".izad") === sec && IMD_FOCUS.isConnected ? IMD_FOCUS : null; if (!inp || inp.value.trim()) inp = [...sec.querySelectorAll("input.igap")].find(i => !i.value.trim()) || inp; if (inp) { inp.value = chip.dataset.w; inp.classList.remove("ok", "bad"); const all = [...sec.querySelectorAll("input.igap")]; const nx = all[all.indexOf(inp) + 1]; (nx || inp).focus(); imdCross(sec); } return; }
  if (t.closest("[data-ichk]")) { imdCheck(sec, false); return; }
  if (t.closest("[data-ishow]")) { imdCheck(sec, true); return; }
  if (t.closest("[data-iclr]")) { sec.querySelectorAll("input,textarea").forEach(i => { i.value = ""; i.classList.remove("ok", "bad"); }); sec.querySelectorAll(".sel,.ok,.bad,.icorr").forEach(x => x.classList.remove("sel", "ok", "bad", "icorr")); sec.querySelectorAll(".itsel").forEach(s => { s.dataset.v = ""; s.textContent = "…"; }); sec.querySelectorAll(".iref").forEach(x => x.remove()); sec.querySelector(".ires").textContent = ""; imdCross(sec); }
});
document.addEventListener("dragstart", e => { const c = e.target.closest && e.target.closest(".ichip"); if (c) e.dataTransfer.setData("text/plain", c.dataset.w); });
document.addEventListener("dragover", e => { if (e.target.matches && e.target.matches("input.igap")) e.preventDefault(); });
document.addEventListener("drop", e => { const t = e.target; if (!(t.matches && t.matches("input.igap"))) return; e.preventDefault(); t.value = e.dataTransfer.getData("text/plain"); t.classList.remove("ok", "bad"); imdCross(t.closest(".izad")); });
const matKey = id => ((S.data.materials || {})[id] || {}).key || ((window.PE_SEED && window.PE_SEED.materials || []).find(x => x.id === id) || {}).key || "";
(() => { const st = document.createElement("style"); st.textContent = `
.izad{border-top:1px solid var(--line);padding-top:6px;margin-top:14px}
.ichk{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0 4px}
.igap{font:inherit;border:0;border-bottom:2px solid var(--accent);background:var(--accent-soft);border-radius:4px 4px 0 0;padding:1px 6px;min-width:90px;width:auto;field-sizing:content;max-width:100%;color:var(--fg)}
.ilet{font:inherit;font-weight:700;width:2.2em;text-align:center;border:2px solid var(--accent);border-radius:6px;padding:1px 0;margin-left:6px;text-transform:uppercase;background:var(--bg);color:var(--fg)}
.iopen{display:block;width:100%;font:inherit;margin-top:6px;border:1px solid var(--line);border-radius:8px;padding:6px 8px}
.igap.ok,.ilet.ok,.iopen.ok{border-color:var(--ok);background:var(--ok-soft)}.igap.bad,.ilet.bad,.itsel.bad{border-color:var(--bad);background:var(--bad-soft)}
.ich{display:inline-flex;gap:2px;align-items:center;white-space:nowrap}
.ichb{font:inherit;font-style:italic;border:1px solid var(--line);background:var(--bg);color:var(--fg);border-radius:6px;padding:0 7px;cursor:pointer;margin:1px}
.ipf .ichb{font-style:normal;font-weight:700;min-width:2em}
.ichb.sel{background:var(--accent);color:var(--on-accent);border-color:var(--accent)}.ichb.sel.ok{background:var(--ok);border-color:var(--ok)}.ichb.sel.bad{background:var(--bad);border-color:var(--bad)}
.iopt{cursor:pointer;border-radius:6px;transition:background .1s}.iopt:hover{background:var(--accent-soft)}
li.iopt.sel,td.iopt.sel{background:var(--accent-soft);outline:2px solid var(--accent)}li.iopt.sel.ok,td.iopt.sel.ok{background:var(--ok-soft);outline-color:var(--ok)}li.iopt.sel.bad,td.iopt.sel.bad{background:var(--bad-soft);outline-color:var(--bad)}
.itsel{display:inline-block;min-width:70px;text-align:center;border-bottom:2px solid var(--accent);background:var(--accent-soft);border-radius:4px 4px 0 0;padding:0 6px;font-weight:600}.itsel.ok{border-color:var(--ok);background:var(--ok-soft)}
.iused{text-decoration:line-through;opacity:.45}
.iopt.icorr{outline:2px dashed var(--ok);background:var(--ok-soft)}
.ibank{display:flex;flex-wrap:wrap;gap:6px;padding:10px;border:1px dashed var(--accent);border-radius:10px;margin:8px 0;background:var(--surface)}
.ichip{cursor:grab;user-select:none;padding:4px 10px;border-radius:99px;background:var(--bg);border:1px solid var(--accent);color:var(--accent);font-weight:600;font-size:14px}
.ichip.iused{background:transparent}
.iref{display:inline-block;margin-left:6px;font-size:13px;font-weight:600;color:var(--ok)}textarea+.iref{display:block;margin:4px 0 0}
`; document.head.appendChild(st); })();
function renderMaterialy() {
  const all = Object.values(S.data.materials).sort((a, b) => (a.no || 0) - (b.no || 0) || a.title.localeCompare(b.title, "pl"));
  const cat = S.matCat || "all";
  let list = cat === "all" ? all : all.filter(m => m.category === cat);
  const ns = S.matNot || ""; if (ns) list = list.filter(m => !givenTo(ns, m.id).length);
  const used = id => planStudents().filter(s => S.data.plans[s.id].lessons.some(l => (l.mats || []).some(k => "z" + pad(k) === id))).map(s => s.name);
  return `<div class="head"><div><p class="eyebrow">Wspólne dla wszystkich uczniów</p><h1>Materiały na lekcje</h1></div></div>
  <div class="pills"><button data-act="matCat" data-k="all" aria-pressed="${cat === "all"}">Wszystkie</button>${MAT_CATS.map(([k, l]) => `<button data-act="matCat" data-k="${k}" aria-pressed="${cat === k}">${l}</button>`).join("")}</div>
  ${searchBox("mat", "np. słowotwórstwo, Człowiek, Present Perfect, zestaw 01")}
  <label class="f" style="max-width:360px">Pokaż tylko te, których nie dostał/a<select id="matNot"><option value="">— wszyscy —</option>${activeStudents().map(s => `<option value="${s.id}" ${s.id === ns ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>
  <div class="list">${list.map(m => { const u = used(m.id); return `<button class="row" data-act="openMat" data-id="${m.id}" data-s-mat="${esc(matText(m))}"><span class="grow"><b>${esc(m.title)}</b><span class="small muted">${esc(m.topic || "")}${u.length ? " · w planie: " + esc(u.join(", ")) : ""}</span>${(() => { const g = matGivenNames(m.id); return g.length ? `<span class="small" style="color:var(--ok);font-weight:600">✓ dostali: ${esc(g.join(", "))}</span>` : ""; })()}</span><span class="chip acc">${esc((MAT_CATS.find(c => c[0] === m.category) || ["", ""])[1])}</span></button>`; }).join("") || '<p class="empty">Brak materiałów w tej kategorii.</p>'}</div>
  <form class="panel" id="importMat"><h2>Dodaj materiał z kodu</h2><p class="small muted">Wklej kod materiału, który przygotuje Ci Claude.</p><textarea name="json" rows="4" placeholder='{"id":"z02","title":"...","body":"..."}'></textarea><div><button class="btn primary" type="submit">Dodaj materiał</button></div></form>`;
}

function printMat(withKey) {
  const m = S.data.materials[S.view.id]; if (!m) return;
  let pa = document.getElementById("printArea"); if (!pa) { pa = document.createElement("div"); pa.id = "printArea"; document.body.appendChild(pa); }
  pa.innerHTML = `<div class="pbrand"><span>PEWNY EGZAMIN</span><span>${esc((MAT_CATS.find(c => c[0] === m.category) || ["", ""])[1])}</span></div>
  <div class="namebox"><span>Imię i nazwisko:</span><span>Data:</span></div><h1>${esc(m.title)}</h1><div class="md">${md(m.body)}</div>
  ${withKey && m.key ? `<div class="pbreak" style="color:#888;font-size:10pt;text-align:center;padding-top:40mm">Ta strona jest celowo pusta.<br>Odpowiedzi znajdziesz na następnej stronie – najpierw rozwiąż wszystkie zadania.</div><div class="pbreak md"><h2 style="border:0;margin-top:0;padding-top:0">Odpowiedzi</h2>${md(m.key)}</div>` : ""}`;
  const old = document.title; document.title = m.title.replace(/[:·]/g, " -").replace(/\s+/g, " ") + (withKey ? "" : " (bez odpowiedzi)");
  setTimeout(() => { window.print(); document.title = old; }, 50);
}
/* ---------------- tablica (wspólna, na żywo) ---------------- */
const BW = 1000, BH = 1400;
const BD = { sid: null, pages: [], pid: null, doc: null, unsub: null, tool: "pen", color: "#1d1d1d", w: 3, grid: true, mine: [], cur: null, erase: new Set(), loading: false };
const B_COLORS = [["#1d1d1d", "czarny"], ["#1f5fd6", "niebieski"], ["#d62828", "czerwony"], ["#1c8a3c", "zielony"], ["#7a3fc0", "fioletowy"]];
const isBoardView = () => (S.view && S.view.type === "board") || (S.user && S.user.role === "student" && S.stab === "tablica" && !S.view);
function boardStop() { if (BD.unsub) { try { BD.unsub(); } catch (e) { } } BD.unsub = null; BD.sid = null; BD.pid = null; BD.pages = []; BD.doc = null; }
const bParse = s => { const [id, color, w, pts] = String(s).split("|"); return { id, color, w: Number(w) || 3, p: (pts || "").split(" ").filter(Boolean).map(xy => xy.split(",").map(Number)) }; };
const bEnc = st => `${st.id}|${st.color}|${st.w}|${st.p.map(([x, y]) => x + "," + y).join(" ")}`;
function boardHtml(sid) {
  const st = S.data.students[sid] || S.data.me || {};
  const back = S.user.role === "admin" ? `<button class="btn sm ghost" data-act="back">← Wróć</button>` : "";
  const sw = B_COLORS.map(([c, n]) => `<button class="bsw${BD.tool === "pen" && BD.color === c ? " on" : ""}" data-bd="color" data-c="${c}" title="${n}" style="background:${c}"></button>`).join("");
  return `${back}<div class="head" style="margin-top:6px"><div><p class="eyebrow">Tablica${S.user.role === "admin" ? " · " + esc(st.name || "") : ""}</p><h1 style="font-size:22px">Wspólna tablica</h1></div>
  <div class="acts"><select id="bPage" aria-label="Strona" style="width:auto">${BD.pages.map(p => `<option value="${p.id}" ${p.id === BD.pid ? "selected" : ""}>${esc(p.title || "Strona")}</option>`).join("")}</select><button class="btn sm" data-bd="new">+ Nowa strona</button>${S.user.role === "admin" && BD.pid ? `<button class="btn sm ghost danger" data-bd="delpage">Usuń stronę</button>` : ""}</div></div>
  <div class="btool">${sw}<button class="btn sm${BD.tool === "hl" ? " primary" : " ghost"}" data-bd="hl" title="Zakreślacz">🖍️</button>
  <button class="btn sm${BD.w === 2 ? " primary" : " ghost"}" data-bd="w" data-w="2" title="Cienko">━</button><button class="btn sm${BD.w === 5 ? " primary" : " ghost"}" data-bd="w" data-w="5" title="Grubo"><b>━</b></button>
  <button class="btn sm${BD.tool === "eraser" ? " primary" : " ghost"}" data-bd="eraser" title="Gumka – przeciągnij po linii, żeby ją usunąć">🧽 Gumka</button>
  <button class="btn sm ghost" data-bd="undo" title="Cofnij moją ostatnią linię">↶ Cofnij</button><button class="btn sm ghost" data-bd="grid">${BD.grid ? "▦ Kratka" : "▢ Bez kratki"}</button><button class="btn sm ghost" data-bd="clear">Wyczyść</button><span class="small muted" id="bStat" style="margin-left:auto"></span></div>
  <div class="bwrap"><canvas id="bCanvas" aria-label="Tablica do rysowania"></canvas></div>
  <p class="small muted" style="margin-top:6px">Ty i ${S.user.role === "admin" ? "uczeń" : "korepetytorka"} widzicie tę samą stronę na żywo. Wszystko zapisuje się samo.</p>`;
}
const BOARD_CSS = `.btool{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0;position:sticky;top:0;background:#fff;z-index:5;padding:6px 0}.bsw{width:28px;height:28px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 1px #ccc;cursor:pointer}.bsw.on{box-shadow:0 0 0 3px #d4a017}.bwrap{border:1px solid #ddd;border-radius:10px;overflow:hidden;background:#fff}#bCanvas{display:block;width:100%;touch-action:none;cursor:crosshair}`;
function renderBoard(sid) {
  if (!document.getElementById("bcss")) { const st = document.createElement("style"); st.id = "bcss"; st.textContent = BOARD_CSS; document.head.appendChild(st); }
  setTimeout(() => boardMount(sid), 0);
  return boardHtml(sid);
}
async function boardMount(sid) {
  const cv = document.getElementById("bCanvas"); if (!cv) return;
  if (BD.sid !== sid) { boardStop(); BD.sid = sid; BD.mine = []; BD.loading = true;
    try { const L = await B.list("boards", ["studentId", sid]); BD.pages = L.sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || ""))); }
    catch (e) { BD.loading = false; const s = document.getElementById("bStat"); if (s) s.textContent = "Nie udało się wczytać tablicy: " + errMsg(e); return; }
    BD.loading = false;
    if (!BD.pages.length) await boardNewPage(true); else boardPick(BD.pages[BD.pages.length - 1].id, true);
    if (isBoardView()) render(); return; }
  const fit = () => { const r = cv.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1; cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.width * BH / BW * dpr); cv.style.height = (r.width * BH / BW) + "px"; boardDraw(); };
  fit(); if (!cv._ro) { cv._ro = new ResizeObserver(() => fit()); cv._ro.observe(cv.parentElement); }
  const pt = e => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * BW), Math.round((e.clientY - r.top) / r.height * BH)]; };
  cv.onpointerdown = e => { if (!BD.doc) return; cv.setPointerCapture(e.pointerId); e.preventDefault();
    if (BD.tool === "eraser") { BD.erase = new Set(); boardEraseAt(pt(e)); return; }
    BD.cur = { id: Math.random().toString(36).slice(2, 9), color: BD.tool === "hl" ? "#ffd23f88" : BD.color, w: BD.tool === "hl" ? 22 : BD.w, p: [pt(e)] }; };
  cv.onpointermove = e => { if (!(e.buttons || e.pointerType === "touch")) return;
    if (BD.tool === "eraser" && BD.erase) { boardEraseAt(pt(e)); return; }
    if (!BD.cur) return; const p = pt(e), q = BD.cur.p[BD.cur.p.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 2.5) return; BD.cur.p.push(p); boardDraw(); };
  cv.onpointerup = cv.onpointercancel = async () => {
    if (BD.tool === "eraser" && BD.erase && BD.erase.size) { const rm = [...BD.erase]; BD.erase = null; try { await B.pull("boards", BD.pid, "strokes", rm); } catch (e) { toast(errMsg(e)); } return; }
    BD.erase = null; const st = BD.cur; BD.cur = null; if (!st) return; if (st.p.length === 1) st.p.push([st.p[0][0] + 1, st.p[0][1]]);
    const enc = bEnc(st); BD.mine.push(enc); (BD.doc.strokes = BD.doc.strokes || []).push(enc); boardDraw();
    if (JSON.stringify(BD.doc.strokes).length > 850000) toast("Ta strona jest prawie pełna – dodaj nową stronę.");
    try { await B.push("boards", BD.pid, "strokes", enc); } catch (e) { toast("Nie zapisało się: " + errMsg(e)); } };
}
function boardEraseAt([x, y]) {
  const L = (BD.doc && BD.doc.strokes) || []; let hit = false;
  for (const s of L) { if (BD.erase.has(s)) continue; const st = bParse(s); if (st.p.some(([a, b]) => Math.hypot(a - x, b - y) < 14 + st.w / 2)) { BD.erase.add(s); hit = true; } }
  if (hit) { BD.doc.strokes = L.filter(s => !BD.erase.has(s)); boardDraw(); }
}
function boardPick(pid, quiet) {
  if (BD.unsub) { try { BD.unsub(); } catch (e) { } }
  BD.pid = pid; BD.doc = BD.pages.find(p => p.id === pid) || null;
  BD.unsub = B.watch("boards", pid, d => { if (!d || BD.pid !== pid) return; if (BD.erase) d.strokes = (d.strokes || []).filter(s => !BD.erase.has(s)); BD.doc = d; const i = BD.pages.findIndex(p => p.id === pid); if (i >= 0) BD.pages[i] = d; boardDraw(); }, e => { const s = document.getElementById("bStat"); if (s) s.textContent = "Brak połączenia na żywo: " + errMsg(e); });
  if (!quiet) render();
}
async function boardNewPage(quiet) {
  const id = BD.sid + "_" + Date.now().toString(36); const d = { studentId: BD.sid, title: `Strona ${BD.pages.length + 1} · ${fmtDate(today())}`, createdAt: new Date().toISOString(), strokes: [] };
  try { await B.set("boards", id, d); } catch (e) { toast("Nie udało się dodać strony: " + errMsg(e)); return; }
  BD.pages.push({ ...d, id }); boardPick(id, quiet);
}
function boardDraw() {
  const cv = document.getElementById("bCanvas"); if (!cv || !cv.width) return; const g = cv.getContext("2d"); const k = cv.width / BW;
  g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
  if (BD.grid) { g.strokeStyle = "#e7e3ef"; g.lineWidth = 1; g.beginPath(); for (let x = 25; x < BW; x += 25) { g.moveTo(x * k, 0); g.lineTo(x * k, cv.height); } for (let y = 25; y < BH; y += 25) { g.moveTo(0, y * k); g.lineTo(cv.width, y * k); } g.stroke(); }
  const all = ((BD.doc && BD.doc.strokes) || []).map(bParse); if (BD.cur) all.push(BD.cur);
  g.lineCap = "round"; g.lineJoin = "round";
  for (const st of all) { if (!st.p.length) continue; g.strokeStyle = st.color; g.lineWidth = st.w * k; g.beginPath(); g.moveTo(st.p[0][0] * k, st.p[0][1] * k);
    for (let i = 1; i < st.p.length - 1; i++) { const [x1, y1] = st.p[i], [x2, y2] = st.p[i + 1]; g.quadraticCurveTo(x1 * k, y1 * k, (x1 + x2) / 2 * k, (y1 + y2) / 2 * k); }
    const l = st.p[st.p.length - 1]; g.lineTo(l[0] * k, l[1] * k); g.stroke(); }
  const s = document.getElementById("bStat"); if (s && !/Brak|Nie udało/.test(s.textContent)) s.textContent = BD.doc ? "● na żywo" : (BD.loading ? "Wczytuję…" : "");
}
async function boardAct(el) {
  const a = el.dataset.bd;
  if (a === "color") { BD.tool = "pen"; BD.color = el.dataset.c; render(); }
  else if (a === "hl") { BD.tool = BD.tool === "hl" ? "pen" : "hl"; render(); }
  else if (a === "w") { BD.w = Number(el.dataset.w); if (BD.tool !== "pen") BD.tool = "pen"; render(); }
  else if (a === "eraser") { BD.tool = BD.tool === "eraser" ? "pen" : "eraser"; render(); }
  else if (a === "grid") { BD.grid = !BD.grid; render(); }
  else if (a === "new") await boardNewPage();
  else if (a === "undo") { const L = (BD.doc && BD.doc.strokes) || []; for (let i = BD.mine.length - 1; i >= 0; i--) { const s = BD.mine[i]; BD.mine.splice(i, 1); if (L.includes(s)) { BD.doc.strokes = L.filter(x => x !== s); boardDraw(); try { await B.pull("boards", BD.pid, "strokes", [s]); } catch (e) { toast(errMsg(e)); } break; } } }
  else if (a === "clear") { if (!(await ask("Wyczyścić całą tę stronę tablicy? Zniknie też u drugiej osoby.", "Wyczyść"))) return; BD.doc.strokes = []; boardDraw(); try { await B.update("boards", BD.pid, { strokes: [], updatedAt: new Date().toISOString() }); } catch (e) { toast(errMsg(e)); } }
  else if (a === "delpage") { if (!(await ask("Usunąć tę stronę tablicy na stałe?", "Usuń"))) return; const id = BD.pid; try { await B.del("boards", id); } catch (e) { toast(errMsg(e)); return; } BD.pages = BD.pages.filter(p => p.id !== id); if (BD.pages.length) boardPick(BD.pages[BD.pages.length - 1].id); else await boardNewPage(); }
}
document.addEventListener("change", e => { if (e.target && e.target.id === "bPage") boardPick(e.target.value); });
document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-bd]"); if (b) { e.preventDefault(); e.stopPropagation(); boardAct(b); } }, true);

/* ---------------- notatki ---------------- */
let NOTES = null, NOTES_ERR = "";
async function loadNotes() {
  if (NOTES) return NOTES;
  try {
    const cfg = await B.get("settings", "notes"); if (!cfg || !cfg.key) { NOTES_ERR = S.user.role === "admin" ? "Notatki nie są jeszcze aktywne – otwórz link aktywacyjny, który dostałaś." : "Notatki będą dostępne wkrótce."; return null; }
    const res = await fetch("notatki.bin?v=" + (window.PE_NOTES_V || Date.now())); const bin = Uint8Array.from(atob((await res.text()).trim()), c => c.charCodeAt(0));
    const kb = Uint8Array.from(atob(cfg.key.replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - cfg.key.length % 4) % 4)), c => c.charCodeAt(0));
    const k = await crypto.subtle.importKey("raw", kb, "AES-GCM", false, ["decrypt"]);
    const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bin.slice(0, 12) }, k, bin.slice(12));
    NOTES = JSON.parse(new TextDecoder().decode(raw)); NOTES.byId = {};
    for (const sj of NOTES.subjects) for (const lv of sj.levels) lv.dzialy.forEach((dz, di) => dz.notes.forEach((n, ni) => { NOTES.byId[n.id] = { n, sj, lv, dz, di, ni }; }));
    return NOTES;
  } catch (e) { console.warn("notes", e); NOTES_ERR = "Nie udało się wczytać notatek. Sprawdź internet i odśwież stronę."; return null; }
}
function katexOf(tex, display) { try { return window.katex ? katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: "ignore" }) : esc(tex); } catch (e) { return esc(tex); } }
function noteHtml(src, opts = {}) {
  const M = []; const ph = h => { M.push(h); return "\u0001" + (M.length - 1) + "\u0002"; };
  let t = String(src || "").replace(/\r/g, "");
  t = t.replace(/\$\$([\s\S]+?)\$\$/g, (m, x) => "\n\n" + ph(`<div class="nmath">${katexOf(x.trim(), true)}</div>`) + "\n\n");
  t = t.replace(/\$([^$\n]+?)\$/g, (m, x) => ph(katexOf(x, false)));
  const BOX = { wzor: ["Wzór", "📐"], uwaga: ["Uwaga", "⚠️"], przyklad: ["Przykład", "✏️"], krok: ["Krok po kroku", "🪜"], wazne: ["Zapamiętaj", "⭐"], regula: ["Reguła", "📘"], slowka: ["Słowa-klucze", "🔑"] };
  const parts = []; const L = t.split("\n"); let buf = [];
  const flush = () => { if (buf.length) { parts.push({ md: buf.join("\n") }); buf = []; } };
  for (let i = 0; i < L.length; i++) {
    const m = L[i].match(/^:::(\w+)\s*(.*)$/);
    if (!m) { buf.push(L[i]); continue; }
    flush(); const inner = []; i++; while (i < L.length && L[i].trim() !== ":::") inner.push(L[i++]);
    parts.push({ box: m[1], title: m[2], body: inner });
  }
  flush();
  let chk = 0;
  const html = parts.map(p => {
    if ("md" in p) return md(p.md);
    if (p.box === "sprawdz") {
      const items = p.body.filter(l => /^-\s/.test(l)).map(l => { const m = l.replace(/^-\s+/, "").match(/^(.*?)\s*=>\s*(.*?)\s*(?:;;\s*(.*))?$/); return m ? { q: m[1], a: m[2], acc: (m[3] || "").split("|").map(x => x.trim()).filter(Boolean) } : null; }).filter(Boolean);
      if (opts.print) return `<section class="nbox sprawdz"><h3>✅ Sprawdź się</h3><ol>${items.map(x => `<li>${inl(x.q)}<div class="nprline"></div></li>`).join("")}</ol></section><section class="nbox sprawdz pans"><h3>Odpowiedzi do „Sprawdź się”</h3><ol>${items.map(x => `<li>${inl(x.a)}</li>`).join("")}</ol></section>`;
      return `<section class="nbox sprawdz"><h3>✅ Sprawdź się <span class="small muted" style="font-weight:400">– tylko dla Ciebie, nikt tego nie sprawdza</span></h3><ol class="nchk">${items.map(x => { const id = chk++; return `<li data-nq="${id}"><div>${inl(x.q)}</div>
        <div class="nchkrow">${x.acc.length ? `<input type="text" data-nin="${id}" data-acc="${esc(JSON.stringify(x.acc))}" placeholder="Twoja odpowiedź" autocomplete="off" autocapitalize="off" spellcheck="false"><button type="button" class="btn sm" data-act="nCheck" data-id="${id}">Sprawdź</button>` : ""}<button type="button" class="btn sm ghost" data-act="nShow" data-id="${id}">Pokaż odpowiedź</button></div>
        <div class="nres" data-nres="${id}" hidden></div><div class="nans" data-nans="${id}" hidden>Odpowiedź: ${inl(x.a)}</div></li>`; }).join("")}</ol></section>`;
    }
    const [lab, ico] = BOX[p.box] || ["", "•"];
    return `<section class="nbox ${p.box === "regula" ? "wzor regula" : p.box === "slowka" ? "wazne slowka" : p.box}"><h3>${ico} ${inl(p.title || lab)}</h3>${md(p.body.join("\n"))}</section>`;
  }).join("");
  return html.replace(/<p>\s*(\u0001\d+\u0002)\s*<\/p>/g, "$1").replace(/==(.+?)==/g, "<mark>$1</mark>").replace(/__(.+?)__/g, "<u>$1</u>").replace(/\u0001(\d+)\u0002/g, (m, k) => M[+k]);
}
const NSTATE = { get() { try { return JSON.parse(localStorage.getItem("pe_notes_ui") || "{}"); } catch (e) { return {}; } }, set(o) { try { localStorage.setItem("pe_notes_ui", JSON.stringify({ ...NSTATE.get(), ...o })); } catch (e) { } } };
function notesShell(inner) { return S.user.role === "admin" ? inner : stuTabs() + inner; }
function stuTabs() { const t = S.stab || "zad"; return `<div class="subtabs" role="tablist" style="margin:4px 0 14px"><button data-act="stab" data-k="zad" aria-selected="${t === "zad"}">📋 Moje zadania</button><button data-act="stab" data-k="notatki" aria-selected="${t === "notatki"}">📚 Notatki</button><button data-act="stab" data-k="tablica" aria-selected="${t === "tablica"}">🖊️ Tablica</button>${(window.PE_SHOP || {}).items && !(S.data.me || {}).noShop ? `<button data-act="stab" data-k="sklep" aria-selected="${t === "sklep"}">🛒 Sklep</button>` : ""}</div>`; }
const zlp = v => v.toLocaleString("pl-PL", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }) + " zł";
function renderSklep() {
  const SH = window.PE_SHOP || { items: [] }; const groups = [...new Set(SH.items.map(x => x.group))];
  const card = x => `<a class="shopcard" href="${esc(x.url)}" target="_blank" rel="noopener">${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy">` : '<div class="shopimg"></div>'}<div class="shopbody"><b>${esc(x.name)}</b><span class="small muted">${esc(x.desc)}</span>
    <div class="shopfoot"><span class="shopprice">${zlp(x.price)}${x.regular > x.price ? ` <s class="muted small">${zlp(x.regular)}</s>` : ""}</span><span class="btn sm primary">Zobacz w sklepie ↗</span></div></div></a>`;
  const h = `<div class="head"><div><p class="eyebrow">PEWNY EGZAMIN</p><h1>Sklep</h1></div><div class="acts"><a class="btn" href="${esc(SH.url || "https://pewnyegzamin.com/sklep/")}" target="_blank" rel="noopener">Cały sklep ↗</a></div></div>
  <p class="small muted" style="margin:-4px 0 12px">Kursy i notatki, które przygotowałam. Kliknięcie otwiera produkt w sklepie pewnyegzamin.com.</p>
  ${groups.map(g => `<section style="display:grid;gap:10px;margin-bottom:18px"><h2 style="margin:0">${esc(g)}</h2><div class="shopgrid">${SH.items.filter(x => x.group === g).map(card).join("")}</div></section>`).join("")}`;
  return S.user.role === "admin" ? h : stuTabs() + h;
}
(function () { const st = document.createElement("style"); st.textContent = `.shopgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}.shopcard{display:grid;grid-template-rows:auto 1fr;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--surface);color:inherit;text-decoration:none;transition:transform .15s,box-shadow .15s}.shopcard:hover{transform:translateY(-2px);box-shadow:0 6px 18px rgba(0,0,0,.08)}
.shopcard img,.shopimg{width:100%;aspect-ratio:4/3;object-fit:cover;background:var(--accent-soft)}.shopbody{display:grid;gap:6px;padding:12px 14px;align-content:start}.shopfoot{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px}.shopprice{font-weight:700;font-size:17px;color:var(--accent)}.shopbody .small{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}@media (max-width:600px){.shopcard img,.shopimg{aspect-ratio:16/9}}`; document.head.appendChild(st); })();
function renderNotatki() {
  if (!NOTES) { const h = `<div class="head"><div><p class="eyebrow">Teoria, wzory i przykłady</p><h1>Notatki</h1></div></div><p class="empty">${NOTES_ERR ? esc(NOTES_ERR) : "Wczytywanie notatek…"}</p>`;
    if (!NOTES_ERR) loadNotes().then(() => { if (!S.view && (S.tab === "notatki" || S.stab === "notatki")) render(); });
    return notesShell(h); }
  const ui = NSTATE.get(); const sj = NOTES.subjects.find(x => x.id === ui.sj) || NOTES.subjects[0]; const lv = sj.levels.find(x => x.id === ui.lv) || sj.levels[0];
  const q = norm(S.q.notes || "");
  const hits = q ? NOTES.subjects.flatMap(x => x.levels.flatMap(l => l.dzialy.flatMap(d => d.notes.filter(n => n.body && norm(n.title + " " + d.name + " " + n.body).includes(q)).map(n => ({ n, d, l, x }))))) : null;
  const noteBtn = (n, sub) => n.body ? `<button class="row" data-act="noteOpen" data-id="${n.id}"><span class="grow"><b>${esc(n.title)}</b>${sub ? `<span class="small muted">${esc(sub)}</span>` : ""}</span><span class="muted">›</span></button>` : `<div class="row" style="opacity:.55"><span class="grow">${esc(n.title)}</span><span class="small muted">w przygotowaniu</span></div>`;
  const list = hits ? `<section class="panel"><h2>Wyniki wyszukiwania (${hits.length})</h2><div class="list">${hits.length ? hits.map(h => noteBtn(h.n, `${h.x.name} · ${h.d.name}`)).join("") : '<p class="empty">Nic nie znaleziono. Spróbuj innego słowa.</p>'}</div></section>`
    : lv.dzialy.map((d, i) => { const ready = d.notes.filter(n => n.body).length; return `<details class="panel ndz" ${ready ? "open" : ""}><summary><span class="num">${i + 1}</span><b>${esc(d.name)}</b>${ready ? "" : '<span class="small muted">w przygotowaniu</span>'}</summary><div class="list">${d.notes.map(n => noteBtn(n)).join("")}</div></details>`; }).join("");
  return notesShell(`<div class="head"><div><p class="eyebrow">Teoria, wzory i przykłady</p><h1>Notatki</h1></div></div>
  <div class="pills">${NOTES.subjects.map(x => `<button data-act="nSj" data-id="${x.id}" aria-pressed="${x.id === sj.id}">${esc(x.name)}</button>`).join("")}${NOTES.subjects.length < 2 ? '<button disabled aria-pressed="false" title="wkrótce">Angielski – wkrótce</button>' : ""}</div>
  <div class="seg" style="margin:10px 0">${sj.levels.map(l => `<button data-act="nLv" data-id="${l.id}" aria-pressed="${l.id === lv.id}">${esc(l.name)}</button>`).join("")}</div>
  ${lv.info ? `<p class="small muted" style="margin:0 0 8px">${esc(lv.info)}</p>` : ""}
  <label class="f" style="max-width:520px"><span class="eyebrow">Szukaj w notatkach</span><input type="search" data-nsearch value="${esc(S.q.notes || "")}" placeholder="${sj.id === "ang" ? "np. present perfect, since, rozprawka" : "np. logarytm, delta, mediana"}" autocomplete="off"></label>
  <div data-nlist style="display:grid;gap:12px;margin-top:12px">${list}</div>`);
}
function renderNote() {
  if (!NOTES) { if (!NOTES_ERR) { root.innerHTML = frame('<p class="empty">Wczytywanie notatki…</p>'); loadNotes().then(() => render()); return; } S.view = null; return render(); }
  const x = NOTES.byId[S.view.id]; if (!x || !x.n.body) { S.view = null; return render(); }
  const sib = x.dz.notes.filter(n => n.body); const k = sib.indexOf(x.n); const prev = sib[k - 1], next = sib[k + 1];
  const nav = `<div class="nnav">${prev ? `<button class="btn sm" data-act="noteOpen" data-id="${prev.id}">← ${esc(prev.title)}</button>` : "<span></span>"}${next ? `<button class="btn sm" data-act="noteOpen" data-id="${next.id}">${esc(next.title)} →</button>` : ""}</div>`;
  root.innerHTML = frame(`<div class="head"><div><button class="btn sm ghost" data-act="back" style="justify-self:start">${S.view.ret ? "← Wróć do testu" : "← Wszystkie notatki"}</button><p class="eyebrow">${esc(x.sj.name)} · ${esc(x.lv.name.split(" – ")[0])} · ${esc(x.dz.name)}</p><h1>${esc(x.n.title)}</h1></div>
  <div class="acts"><button class="btn primary" data-act="notePrint">🖨 Drukuj / PDF</button></div></div>
  <article class="md note">${noteHtml(x.n.body)}</article>${nav}`);
}
function printNote() {
  const x = NOTES && NOTES.byId[S.view.id]; if (!x) return;
  let pa = document.getElementById("printArea"); if (!pa) { pa = document.createElement("div"); pa.id = "printArea"; document.body.appendChild(pa); }
  pa.innerHTML = `<div class="pbrand"><span>PEWNY EGZAMIN</span><span>${esc(x.sj.name)} · ${esc(x.dz.name)}</span></div><h1>${esc(x.n.title)}</h1><div class="md note">${noteHtml(x.n.body, { print: true })}</div>`;
  const old = document.title; document.title = (x.n.title + " – notatka").replace(/[:·„”]/g, "").replace(/\s+/g, " ");
  setTimeout(() => { window.print(); document.title = old; }, 80);
}
function noteCheck(id) {
  const inp = root.querySelector(`[data-nin="${id}"]`), out = root.querySelector(`[data-nres="${id}"]`); if (!inp || !out) return;
  const nn = x => mathNorm(String(x).replace(/[’‘`]/g, "'").replace(/[.!]+\s*$/, "")); const v = nn(inp.value); const acc = JSON.parse(inp.dataset.acc || "[]").map(nn);
  out.hidden = false; if (!inp.value.trim()) { out.className = "nres"; out.textContent = "Wpisz odpowiedź."; return; }
  const ok = acc.includes(v); out.className = "nres " + (ok ? "ok" : "bad"); out.textContent = ok ? "Dobrze! 🎉" : "Jeszcze nie – spróbuj ponownie albo zobacz odpowiedź.";
}
/* ---------- notatki pod testem: „Chcesz poćwiczyć więcej?” ---------- */
let TNOTES = null;
async function loadTNotes(force) { if (TNOTES && !force) return TNOTES; try { const d = await B.get("settings", "testNotes"); TNOTES = (d && d.map) || {}; } catch (e) { TNOTES = TNOTES || {}; } return TNOTES; }
const TN_STOP = new Set("test testy zadan zadania zadanie zestaw zestawy maturalny powtorkowy poziom podstawowy rozszerzony matura maturalna proba probna quiz kartkowka sprawdzian czesc oraz dla the and wpisz wybor tekst".split(" "));
const tnWords = x => norm(x).replace(/[^a-z0-9]+/g, " ").split(" ").filter(w => w.length > 2 && !TN_STOP.has(w));
const tnSame = (a, b) => a === b || (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5)) || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));
function tnAuto(t) {
  if (!NOTES || /Arkusz|słuch|E-maile|Wypracowania|Czytanka/i.test((t.topic || "") + " " + (t.title || "")) || t.kind === "fiszki") return [];
  const eng = t.subject === "ang"; const head = tnWords(String(t.title || "").split(/[:–(]/)[0] + " " + (t.topic || "")); const all = tnWords((t.title || "") + " " + (t.topic || ""));
  if (!all.length) return [];
  const hits = [];
  for (const sj of NOTES.subjects) {
    if ((sj.id === "ang" || /ang/i.test(sj.name)) !== eng) continue;
    for (const lv of sj.levels) for (const dz of lv.dzialy) {
      const dw = tnWords(dz.name); const dScore = head.filter(w => dw.some(d => tnSame(w, d))).length;
      for (const n of dz.notes) { if (!n.body) continue; const nw = tnWords(n.title); const nScore = all.filter(w => nw.some(d => tnSame(w, d))).length;
        const sc = dScore * 3 + nScore * 2; if (sc >= 3) hits.push({ id: n.id, sc }); }
    }
  }
  const seen = new Set(); return hits.sort((a, b) => b.sc - a.sc).filter(h => !seen.has(h.id) && seen.add(h.id)).slice(0, 4).map(h => h.id);
}
function tnList(t) { const ex = (TNOTES || {})[t.id]; const ids = Array.isArray(ex) ? ex : tnAuto(t); return { ids: ids.filter(id => NOTES.byId[id] && NOTES.byId[id].n.body), manual: Array.isArray(ex) }; }
async function fillTNotes(t) {
  const admin = S.user.role === "admin" && !S.preview;
  await Promise.all([loadNotes(), loadTNotes()]);
  const el = root.querySelector("[data-tnotes]"); if (!el || !S.view || !S.view.test || S.view.test.id !== t.id) return;
  if (!NOTES) { el.innerHTML = admin ? `<p class="small muted">Notatki pod testem pojawią się, gdy notatki będą aktywne.</p>` : ""; return; }
  const { ids, manual } = tnList(t);
  const card = id => { const x = NOTES.byId[id]; return `<button type="button" class="tncard" data-act="noteOpen" data-id="${esc(id)}"><span class="tnico">📖</span><span class="grow"><b>${esc(x.n.title)}</b><span class="small muted">${esc(x.dz.name)}</span></span><span class="tngo">Otwórz ›</span></button>`; };
  if (!ids.length && !admin) { el.innerHTML = ""; return; }
  el.innerHTML = `<section class="tnbox"><div class="tnhead"><div><h2>📚 Chcesz poćwiczyć więcej?</h2><p class="small muted" style="margin:2px 0 0">${ids.length ? "Tu masz notatki do tego tematu – teoria, przykłady i krótkie „Sprawdź się”." : "Do tego testu nie ma jeszcze dopasowanych notatek."}</p></div>${admin ? `<div class="acts"><span class="small muted">${manual ? "wybrane przez Ciebie" : ids.length ? "dobrane automatycznie" : ""}</span><button type="button" class="btn sm" data-act="tnPick" data-id="${esc(t.id)}">🔗 Wybierz notatki</button></div>` : ""}</div>${ids.length ? `<div class="tngrid">${ids.map(card).join("")}</div>` : ""}</section>`;
}
async function tnPick(tid) {
  await Promise.all([loadNotes(), loadTNotes(true)]); if (!NOTES) { toast("Notatki nie są aktywne."); return; }
  const t = S.data.tests[tid] || (window.PE_ARKUSZE || []).find(x => x.id === tid) || { id: tid }; const cur = new Set(tnList(t).ids);
  const groups = NOTES.subjects.flatMap(sj => sj.levels.flatMap(lv => lv.dzialy.map(dz => ({ name: `${sj.name} · ${lv.name.split(" – ")[0]} · ${dz.name}`, notes: dz.notes.filter(n => n.body) })))).filter(g => g.notes.length);
  openModal({ title: `Notatki pod testem: ${t.title || tid}`, submit: "Zapisz", wide: true,
    body: `<p class="small muted" style="margin-top:0">Zaznacz notatki, które uczeń zobaczy po oddaniu tego testu. Bez wyboru aplikacja dobiera je sama po nazwie testu i działu.</p>
    <label class="f"><span class="eyebrow">Szukaj</span><input type="search" data-tnq placeholder="np. trygonometria, present perfect" autocomplete="off"></label>
    <div style="display:grid;gap:10px;max-height:52vh;overflow:auto;margin-top:8px">${groups.map(g => `<fieldset class="tnfs" data-tng="${esc(norm(g.name))}"><legend class="small"><b>${esc(g.name)}</b></legend>${g.notes.map(n => `<label class="check" data-tnn="${esc(norm(n.title + " " + g.name))}"><input type="checkbox" name="n" value="${esc(n.id)}" ${cur.has(n.id) ? "checked" : ""}> ${esc(n.title)}</label>`).join("")}</fieldset>`).join("")}</div>`,
    foot: `<button type="button" class="btn ghost" data-tnauto>Przywróć automatyczne</button>`,
    onMount: (f, ov) => {
      f.querySelector("[data-tnq]").addEventListener("input", e => { const q = norm(e.target.value); f.querySelectorAll("[data-tnn]").forEach(l => l.hidden = q && !l.dataset.tnn.includes(q)); f.querySelectorAll(".tnfs").forEach(fs => fs.hidden = ![...fs.querySelectorAll("[data-tnn]")].some(l => !l.hidden)); });
      ov.querySelector("[data-tnauto]").addEventListener("click", async () => { try { await B.update("settings", "testNotes", { map: { [tid]: null } }); TNOTES[tid] = null; toast("Przywrócono automatyczny dobór."); ov.remove(); render(); } catch (e) { toast(errMsg(e)); } });
    },
    onSubmit: async fd => { const ids = fd.getAll("n"); await B.update("settings", "testNotes", { map: { [tid]: ids } }); TNOTES[tid] = ids; toast(ids.length ? `Zapisano (${ids.length})` : "Zapisano – pod tym testem nie będzie notatek."); return true; } });
}
(function () { const st = document.createElement("style"); st.textContent = `.tnbox{border:2px solid var(--accent);background:var(--accent-soft);border-radius:16px;padding:16px 18px;margin:14px 0;display:grid;gap:12px}.tnhead{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start}.tnhead h2{margin:0;font-size:20px}.tngrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}.tncard{display:flex;align-items:center;gap:12px;text-align:left;padding:14px 16px;border-radius:12px;border:1px solid var(--line);background:var(--surface);color:inherit;cursor:pointer;font:inherit;transition:transform .12s,box-shadow .12s}.tncard:hover{transform:translateY(-1px);box-shadow:0 4px 14px rgba(0,0,0,.08)}.tncard .grow{display:grid;gap:2px}.tnico{font-size:26px}.tngo{color:var(--accent);font-weight:700;white-space:nowrap}.tnfs{border:1px solid var(--line);border-radius:10px;padding:8px 12px;display:grid;gap:4px}.note{max-width:820px}.note mark{background:#fff1a8;padding:0 2px;border-radius:3px}.note u{text-decoration-color:var(--accent);text-decoration-thickness:2px;text-underline-offset:3px}
.nmath{overflow-x:auto;padding:4px 0}.nbox{border-radius:12px;padding:12px 16px;display:grid;gap:8px;border:1px solid var(--line);background:var(--surface)}.nbox h3{margin:0;font-size:16px}.nbox p,.nbox ul,.nbox ol{margin:0}
.nbox.wzor{background:var(--accent-soft);border:2px solid var(--accent)}.nbox.wzor h3{color:var(--accent)}.nbox.uwaga{background:var(--bad-soft);border-color:#efb7b2}.nbox.uwaga h3{color:var(--bad)}
.nbox.przyklad{background:#eef6ff;border-color:#bcd6f5}.nbox.przyklad h3{color:#1d4f91}.nbox.krok{background:var(--mustard-soft);border-color:#ecd28b}.nbox.krok h3{color:var(--mustard-ink)}
.nbox.wazne{background:var(--ok-soft);border-color:#a9d8bb}.nbox.wazne h3{color:var(--ok)}.nbox.sprawdz{background:var(--bg);border:2px dashed var(--line)}
.nchk{display:grid;gap:14px;padding-left:22px}.nchkrow{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:6px}.nchkrow input{max-width:220px}.nres{font-weight:600;font-size:14px;margin-top:4px}.nres.ok{color:var(--ok)}.nres.bad{color:var(--bad)}.nans{margin-top:4px;background:var(--surface);border-radius:8px;padding:6px 10px}
.nnav{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;max-width:820px;margin:18px 0 8px}.ndz summary{display:flex;gap:10px;align-items:center;cursor:pointer;list-style:none}.ndz summary::-webkit-details-marker{display:none}.ndz summary b{flex:1}.ndz .list{margin-top:10px}
@media print{#undoBtn{display:none!important}#printArea .nbox{break-inside:avoid;border-width:1px;-webkit-print-color-adjust:exact;print-color-adjust:exact}#printArea .nbox.sprawdz.pans{break-before:page}#printArea .nprline{border-bottom:1px dotted #999;height:22px}#printArea .note{gap:8px}#printArea mark{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`; document.head.appendChild(st); })();
function imdSnap() { return [...document.querySelectorAll(".izad")].map(sec => ({ z: sec.dataset.z, uid: sec.dataset.uid, v: [...sec.querySelectorAll("input,textarea")].map(i => i.value), sel: [...sec.querySelectorAll(".ichb,.iopt")].map(o => o.classList.contains("sel")), ts: [...sec.querySelectorAll(".itsel")].map(t => [t.dataset.v || "", t.textContent]) })); }
function imdRestore(snap) {
  for (const x of snap || []) { const sec = document.querySelector(`.izad[data-uid="${x.uid}"]${x.z ? `[data-z="${x.z}"]` : ":not([data-z])"}`); if (!sec) continue;
    sec.querySelectorAll("input,textarea").forEach((i, k) => { if (x.v[k] != null) i.value = x.v[k]; }); sec.querySelectorAll(".ichb,.iopt").forEach((o, k) => o.classList.toggle("sel", !!x.sel[k])); sec.querySelectorAll(".itsel").forEach((t, k) => { if (x.ts[k]) { t.dataset.v = x.ts[k][0]; t.textContent = x.ts[k][1]; } }); if (x.z) imdCross(sec); }
}
/* Odpowiedzi wpisane w materiałach zapisują się w przeglądarce i wracają po ponownym otwarciu. */
const IMD_LS = "pe_imd_";
function imdSaveUid(uid) { if (!uid) return; const snap = imdSnap().filter(x => x.uid === uid); const has = snap.some(x => x.v.some(v => v) || x.sel.some(Boolean) || x.ts.some(t => t[0]));
  try { if (has) localStorage.setItem(IMD_LS + uid, JSON.stringify({ at: Date.now(), snap })); else localStorage.removeItem(IMD_LS + uid); } catch (e) { } }
function imdLoadUid(uid) { try { const d = JSON.parse(localStorage.getItem(IMD_LS + uid) || "null"); if (d && d.snap) imdRestore(d.snap); } catch (e) { } }
let IMD_T = {}; const imdQueue = el => { const sec = el && el.closest && el.closest(".izad"); if (!sec) return; const uid = sec.dataset.uid; clearTimeout(IMD_T[uid]); IMD_T[uid] = setTimeout(() => imdSaveUid(uid), 300); };
document.addEventListener("input", e => imdQueue(e.target));
document.addEventListener("click", e => setTimeout(() => imdQueue(e.target), 0));
document.addEventListener("drop", e => setTimeout(() => imdQueue(e.target), 0));
function renderMat() {
  const m = S.data.materials[S.view.id]; if (!m) { S.view = null; return render(); }
  const snap = imdSnap();
  root.innerHTML = frame(`<div class="head"><div><button class="btn sm ghost" data-act="back" style="justify-self:start">← Wróć</button><p class="eyebrow">${esc((MAT_CATS.find(c => c[0] === m.category) || ["", ""])[1])}</p><h1>${esc(m.title)}</h1></div>
  <div class="acts">${m.key ? `<button class="btn ${S.view.showKey ? "" : "mustard"}" data-act="toggleKey">${S.view.showKey ? "Ukryj klucz" : "Pokaż klucz odpowiedzi"}</button>` : ""}
  <button class="btn mustard" data-act="giveMat">Daj uczniowi</button><button class="btn primary" data-act="printMat" data-key="1">PDF z odpowiedziami</button><button class="btn" data-act="printMat" data-key="0">PDF bez odpowiedzi</button></div></div>
  ${m.key ? `<p class="small muted" style="margin:0 0 8px">✏️ Wpisuj odpowiedzi w luki, klikaj wybrane opcje, a przy każdym zadaniu naciśnij „Sprawdź”. Słowa z ramek możesz kliknąć albo przeciągnąć do luki.</p>` : ""}<article class="md">${m.key ? imd(m.body, m.key, "m_" + m.id) : md(m.body)}</article>
  ${m.key && S.view.showKey ? `<section class="keybox md"><h2 style="border:0;margin:0;padding:0">Klucz odpowiedzi</h2>${md(m.key)}</section>` : ""}`);
  imdLoadUid("m_" + m.id); imdRestore(snap);
}


/* ---------------- wyszukiwarka ---------------- */
const norm = x => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");
S.q = S.q || {};
function searchBox(key, ph) { return `<label class="f"><span class="eyebrow">Szukaj</span><input type="search" id="q-${key}" data-filter="${key}" value="${esc(S.q[key] || "")}" placeholder="${esc(ph)}" autocomplete="off"></label><p class="small muted" id="qn-${key}"></p>`; }
function applyFilter(key) {
  const inp = root.querySelector(`[data-filter="${key}"]`); if (!inp) return;
  const words = norm(inp.value).split(/\s+/).filter(Boolean); let shown = 0, total = 0;
  root.querySelectorAll(`[data-s-${key}]`).forEach(el => { total++; const ok = words.every(w => el.getAttribute(`data-s-${key}`).includes(w)); el.hidden = !ok; if (ok) shown++; });
  if (key === "gry" && words.length) root.querySelectorAll("details.list").forEach(d => { d.open = [...d.querySelectorAll("[data-s-gry]")].some(x => !x.hidden); });
  const info = root.querySelector(`#qn-${key}`); if (info) info.textContent = words.length ? (shown ? `Znaleziono: ${shown} z ${total}` : "Nic nie znaleziono – spróbuj innego słowa.") : "";
}
const testText = t => norm([t.title, t.topic, t.level, (t.passages || []).map(p => p.title + " " + p.text).join(" "), (t.questions || []).map(q => (q.t || "") + " " + (q.f || "") + " " + (q.b || "") + " " + (q.o || []).join(" ")).join(" ")].join(" "));
const matText = m => norm([m.title, m.topic, (MAT_CATS.find(c => c[0] === m.category) || ["", ""])[1], m.body, m.key].join(" "));


/* ---------------- Laura: płatności ---------------- */
function renderPlatnosci() {
  const L = Object.values(S.data.lessons), P = Object.values(S.data.payments);
  const rows = Object.values(S.data.students).filter(s => !s.extBilling).map(s => { const ls = L.filter(l => l.studentId === s.id), ps = P.filter(p => p.studentId === s.id); return { s, ls, ps, b: balanceOf(ls, ps), nx: nextLessons(ls, 1)[0] }; })
    .filter(r => r.ls.length || r.ps.length).sort((a, b) => b.b.bal - a.b.bal || a.s.name.localeCompare(b.s.name, "pl"));
  if (S.selP && S.data.students[S.selP]) {
    const r = rows.find(x => x.s.id === S.selP) || { s: S.data.students[S.selP], ls: [], ps: [], b: balanceOf([], []) }; r.al = payAlloc(r.ls || [], Object.values(S.data.payments || {}).filter(p => p.studentId === (r.s && r.s.id)));
    const recent = r.ls.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const t = today(); const past = recent.filter(l => l.date < t || l.status !== "planned" && l.date <= t).slice(-30), up = recent.filter(l => l.date >= t).slice(0, 6);
    const lrow = l => { const st = effStatus(l); return `<div class="row"><span class="grow"><b>${esc(fmtDate(l.date))}, ${esc(l.time || "")}</b><span class="small muted">${esc(SUBJ[l.subject] || l.subject || "")} · ${zl(Number(l.price) || 0)}${l.note ? " · " + esc(l.note) : ""}</span></span><span class="chip ${st === "done" ? "ok" : st === "cancelled" ? "bad" : ""}">${st === "done" ? "odbyta" : st === "cancelled" ? "odwołana" : "zaplanowana"}</span>${payChip(l)}<button class="btn sm ghost" data-act="lessonToggle" data-id="${l.id}">${st === "cancelled" ? "Przywróć" : "Odwołaj"}</button></div>`; };
    return `<div class="head"><div><button class="btn sm ghost" data-act="selP" data-id="" style="justify-self:start">← Wszyscy</button><p class="eyebrow">Rozliczenie · to samo widzi uczeń</p><h1>${esc(r.s.name)}</h1></div></div>
    <div class="stats">${balanceBlock(r.b)}</div>${unpaidHtml(r.al)}
    <form class="panel" id="addPay"><h2>Dodaj wpłatę</h2><div class="frow"><label class="f">Kwota (zł)<input type="number" name="amount" min="1" step="0.01" required></label><label class="f">Data<input type="date" name="date" value="${today()}" required></label><label class="f">Sposób<select name="method"><option>przelew</option><option>gotówka</option><option>BLIK</option></select></label><button class="btn primary" type="submit">Dodaj</button></div></form>
    <section class="panel"><h2>Wpłaty</h2>${r.b.pays.length ? r.b.pays.sort((a, b) => (b.date || "").localeCompare(a.date || "")).map(p => `<div class="row"><span class="grow"><b>${zl(Number(p.amount) || 0)}</b><span class="small muted">${esc(fmtDate(p.date))} · ${esc(p.method || "")}</span>${coverHtml(r.al.by[p.id])}</span><button class="btn sm ghost" data-act="delPay" data-id="${p.id}">usuń</button></div>`).join("") : '<p class="empty">Brak wpłat.</p>'}</section>
    <section class="panel"><h2>Najbliższe lekcje</h2><div class="list">${up.map(lrow).join("") || '<p class="empty">Brak.</p>'}</div></section>
    <section class="panel"><h2>Ostatnie lekcje</h2><p class="small muted">Lekcja z minionego dnia liczy się jako odbyta, chyba że ją odwołasz – tak jak w aplikacji dla korepetytorki.</p><div class="list">${past.reverse().map(lrow).join("") || '<p class="empty">Jeszcze żadnych.</p>'}</div></section>`;
  }
  const allP = Object.values(S.data.payments).filter(p => !isCharge(p)).sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, 15);
  return `<div class="head"><div><p class="eyebrow">Stan na dziś · to samo widzi uczeń</p><h1>Płatności</h1></div><div class="acts"><button class="btn primary" data-act="newPayment">+ Wpłata</button><button class="btn" data-act="newCharge">+ Zaległość</button><button class="btn" data-act="tab" data-k="wplaty">Ostatnie wpłaty</button><button class="btn mustard" data-act="tab" data-k="zgory">Rozliczenie z góry</button></div></div>
  <div class="list">${rows.map(r => `<button class="row" data-act="selP" data-id="${r.s.id}"><span class="grow"><b>${esc(r.s.name)}${r.s.hidePay ? ' <span class="chip" title="Uczeń nie widzi płatności w aplikacji">🙈 ukryte</span>' : ""}</b><span class="small muted">za lekcje ${zl(r.b.due)} · wpłaty ${zl(r.b.paid)}${r.nx ? " · następna: " + esc(fmtDate(r.nx.date) + ", " + (r.nx.time || "")) : ""}</span></span><span class="chip ${r.b.bal > 0 ? "bad" : "ok"}">${r.b.bal > 0 ? "do zapłaty " + zl(r.b.bal) : r.b.bal < 0 ? "nadpłata " + zl(-r.b.bal) : "opłacone"}</span></button>`).join("") || '<p class="empty">Brak danych.</p>'}</div>
`;
}

/* ---------------- Laura: zadania ---------------- */
function renderZadania() {
  const st = Object.values(S.data.students).sort((a, b) => a.name.localeCompare(b.name, "pl"));
  const ts = Object.values(S.data.tests).sort((a, b) => a.title.localeCompare(b.title, "pl"));
  const isDoneA = a => !groupOpen(a);
  const ED = effDueMap(), eDue = a => ED[a.id] || a.due;
  const allA0 = Object.values(S.data.assignments).sort((a, b) => { const da = isDoneA(a), db = isDoneA(b); if (da !== db) return da ? 1 : -1; return da ? (eDue(b) || "").localeCompare(eDue(a) || "") : (eDue(a) || "9999").localeCompare(eDue(b) || "9999"); });
  const allA = allA0.filter(a => !isKidIn(a, allA0));
  const kidCells = a => kidsIn(a, allA0).map((x, i, L) => { const rr = S.data.results[x.id]; return `<span class="small" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:6px;padding-left:10px;border-left:3px solid var(--line, #e3dcef)">↻ Poprawa${L.length > 1 ? " " + (i + 1) : ""} · ${(x.only || []).length} ${plural((x.only || []).length, "zadanie", "zadania", "zadań")}${x.due ? " · termin " + fmtDate(x.due) : ""} ${rr ? `<button class="btn sm ghost" data-act="viewResult" data-id="${x.id}" style="padding:2px 8px">${resPend(rr) ? "⚠️ do oceny" : rr.score + "/" + rr.max}</button>${lateChip(x, rr)}` : `<span class="chip warn">czeka</span><button class="btn sm ghost" data-act="delAssign" data-id="${x.id}" style="padding:2px 8px">usuń</button>`}</span>`; }).join("");
  const nArchA = allA.filter(isArch).length; if (!nArchA) S.showArchZ = false;
  const as = allA.filter(a => isArch(a) === !!S.showArchZ);
  return `<div class="head"><div><p class="eyebrow">Testy i zadania własne</p><h1>Zadania domowe</h1></div></div>
  ${S.showArchZ ? "" : `<form class="panel" id="assignForm" style="display:grid;gap:12px"><h2>Zadaj zadanie</h2>${assignFormHtml(null)}</form>`}
  <section class="panel"><div class="row" style="padding:0;border:0;background:none"><h2 class="grow" style="margin:0">${S.showArchZ ? "Archiwum zadań" : "Wszystkie zadania"}<span class="small muted" style="display:block;font-weight:400">Zadania przenosisz do archiwum sama przyciskiem „do archiwum” – znikają wtedy z listy u Ciebie i u ucznia.</span></h2>${nArchA || S.showArchZ ? `<button class="btn sm ghost" data-act="toggleArchZ">${S.showArchZ ? "← Aktualne zadania" : `Archiwum (${nArchA})`}</button>` : ""}</div>${as.length ? `<div class="tablewrap"><table><thead><tr><th>Uczeń</th><th>Zadanie</th><th>Termin</th><th>Wynik</th><th></th></tr></thead><tbody>
  ${as.map(a => { const r = S.data.results[a.id]; const s = S.data.students[a.studentId]; const cu = ownKind(a);
    return `<tr class="${r && !cu ? "click" : ""}" ${r && !cu ? `data-act="viewResult" data-id="${a.id}"` : ""}><td>${esc(s ? s.name : "?")}</td><td style="white-space:normal">${esc(taskTitle(a))}${isFuture(a) ? ` <span class="small muted">· uczeń zobaczy od ${esc(fmtDate(a.from))}</span>` : ""}${cu ? ` <span class="chip">${a.kind === "material" ? "materiał" : a.kind === "game" ? "gra" : "własne"}</span>` : ""}${r && a.kind !== "material" ? ` ${lateChip(a, r)}` : ""}${kidCells(a)}</td><td>${ED[a.id] ? `<span title="Termin poprawy (pierwotnie ${esc(fmtDate(a.due))})">${fmtDate(ED[a.id])}</span>` : fmtDate(a.due)}</td><td>${cu ? (r ? `<span class="chip ok" title="${r.by === "teacher" ? "odhaczone przez Ciebie" : "odhaczone przez ucznia"}">${a.kind === "game" && r.max ? `${r.score}/${r.max}` : "zrobione"}${r.by === "student" && a.kind !== "game" ? " (uczeń)" : ""}</span> <button class="btn sm ghost" data-act="undoneCustom" data-id="${a.id}" title="Cofnij odhaczenie">↺ nie zrobione</button>` : `${a.due && a.due < today() ? waitChip(a) + " " : ""}<button class="btn sm" data-act="doneCustom" data-id="${a.id}">Odhacz</button>`) : r ? (resPend(r) ? pendChip(resPend(r)) : `<span class="chip ${pctCls(pct(r.score, r.max))}">${r.score}/${r.max} · ${pct(r.score, r.max)}%</span>`) : waitChip(a)}${redoBadge(a, r)}</td>
    <td style="white-space:nowrap"><button class="btn sm ghost" data-act="archAssign" data-id="${a.id}" data-v="${isArch(a) ? 0 : 1}">${isArch(a) ? "↩ przywróć" : "do archiwum"}</button>${r ? "" : `<button class="btn sm ghost" data-act="delAssign" data-id="${a.id}">usuń</button>`}</td></tr>`; }).join("")}</tbody></table></div>` : `<p class="empty">${S.showArchZ ? "Archiwum jest puste." : "Nic jeszcze nie zadano."}</p>`}</section>`;
}

/* ---------------- Laura: bank testów ---------------- */
const CEFR = ["A1", "A2", "B1", "B2", "B2+", "C1", "C2"];
function testGroup(t) {
  const L = t.level || "", title = t.title || "";
  const subj = t.subject || (CEFR.includes(L) || /angiel|czytanka/i.test(title) ? "ang" : /matem/i.test(title) ? "mat" : "");
  let k, lab, r;
  if (t.kind === "fiszki") { const lv = { PP: "podstawa", PR: "rozszerzenie" }[L] || L; return { key: subj + "|F" + L, label: (SUBJ_UP[subj] || "Inne") + " · fiszki – " + lv, rank: ({ mat: 0, ang: 100 }[subj] ?? 200) + 40 + (L === "PR" ? 1 : 0) }; }
  if (L === "SP") { const m = title.match(/(\d)\s*klas/i) || title.match(/klas[aiey]?\s*(\d)/i); if (m) { k = "kl" + m[1]; lab = "klasa " + m[1]; r = Number(m[1]); } else { k = "SP"; lab = "szkoła podstawowa"; r = 9; } }
  else if (subj === "mat" && (L === "PP" || L === "PR") && !(/^matura\b|arkusz/i.test(title) || /^matura\b/i.test(t.adminTitle || "") || /^mat-\d{4}-/.test(t.id || ""))) { k = "LO"; lab = "liceum"; r = 9.5; }
  else if (L === "E8") { k = "E8"; lab = "egzamin ósmoklasisty"; r = 9.2; }
  else if (L === "PP") { k = "PP"; lab = "matura podstawowa"; r = 10; }
  else if (L === "PR") { k = "PR"; lab = "matura rozszerzona"; r = 11; }
  else if (CEFR.includes(L)) { k = L; lab = "poziom " + L; r = 12 + CEFR.indexOf(L); }
  else { k = L || "inne"; lab = L || "inne"; r = 30; }
  return { key: subj + "|" + k, label: (SUBJ_UP[subj] || "Inne") + " · " + lab, rank: ({ mat: 0, ang: 100 }[subj] ?? 200) + r };
}
function renderTesty() {
  const ts = Object.values(S.data.tests).sort((a, b) => a.title.localeCompare(b.title, "pl", { numeric: true }));
  const groups = {}; ts.forEach(t => { const g = testGroup(t); (groups[g.key] = groups[g.key] || { ...g, list: [] }).list.push(t); });
  const gl = Object.values(groups).sort((a, b) => a.rank - b.rank);
  if (S.tGrp && !groups[S.tGrp]) S.tGrp = "";
  const row = t => `<div class="row" data-s-testy="${esc(testText(t))}"><span class="grow"><b>${esc(t.title)}</b><span class="small muted">${esc(t.topic || "")} · ${t.kind === "fiszki" ? t.questions.length + " fiszek" : t.questions.length + " pytań"}${t.passages && t.passages.length ? " · z tekstem" : ""}</span></span><span class="chip acc">${esc(t.level || "")}</span><button class="btn sm" data-act="previewTest" data-id="${t.id}">Podgląd</button><button class="btn sm primary" data-act="giveTest" data-id="${t.id}">Zadaj</button></div>`;
  const shown = S.tGrp ? [groups[S.tGrp]] : gl;
  return `<div class="head"><div><p class="eyebrow">Czytanki i testy</p><h1>Bank testów</h1></div></div>
  <div class="pills"><button data-act="tGrp" data-k="" aria-pressed="${!S.tGrp}">Wszystkie (${ts.length})</button>${gl.map(g => `<button data-act="tGrp" data-k="${esc(g.key)}" aria-pressed="${S.tGrp === g.key}">${esc(g.label)} (${g.list.length})</button>`).join("")}</div>
  ${searchBox("testy", "np. Człowiek, B2+, personality, czytanka 1")}
  ${shown.map(g => `${S.tGrp ? "" : `<h3 style="margin:18px 0 6px">${esc(g.label)}</h3>`}<div class="list">${g.list.map(row).join("")}</div>`).join("") || '<p class="empty">Brak testów.</p>'}
`;
}

/* ---------------- Laura: uczniowie ---------------- */
function loginModal(s) {
  const ov = document.createElement("div"); ov.className = "ov";
  ov.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><header><h2>Konto dla: ${esc(s.name)}</h2><button class="x" data-x>×</button></header>
  <form class="mb" id="mkLogin"><label class="f">E-mail ucznia<input type="email" name="email" required></label><label class="f">Hasło startowe<input name="pw" value="${genPass()}" minlength="6" required></label>
  <p class="small muted">Uczeń może później zmienić hasło przyciskiem „Nie pamiętam hasła”.</p><div id="mkOut"></div>
  <footer style="padding:0;border:0"><button class="btn" type="button" data-x>Zamknij</button><button class="btn primary" type="submit">Utwórz konto</button></footer></form></div>`;
  document.body.appendChild(ov);
  ov.addEventListener("click", e => { if (e.target === ov || e.target.closest("[data-x]")) { ov.remove(); render(); } });
  ov.querySelector("#mkLogin").addEventListener("submit", async e => {
    e.preventDefault(); const f = new FormData(e.target); const email = f.get("email").trim(), pw = f.get("pw").trim();
    const btn = e.target.querySelector("[type=submit]"); btn.disabled = true;
    try {
      const uid = await B.createLogin(email, pw);
      await B.set("users", uid, { role: "student", studentId: s.id, name: s.name, email });
      await B.update("students", s.id, { loginEmail: email, uid });
      S.data.students[s.id] = { ...s, loginEmail: email, uid };
      const msg = `Cześć ${s.name}! Tu Twoja aplikacja z zadaniami:\n${APP_URL}\n\nE-mail: ${email}\nHasło: ${pw}\n\nNa telefonie dodaj ją do ekranu głównego, będzie jak zwykła aplikacja.`;
      ov.querySelector("#mkOut").innerHTML = `<p class="small"><b>Gotowe.</b> Skopiuj i wyślij uczniowi:</p><pre class="copy">${esc(msg)}</pre><button class="btn sm" type="button" id="cp">Kopiuj wiadomość</button>`;
      ov.querySelector("#cp").onclick = () => { navigator.clipboard && navigator.clipboard.writeText(msg).then(() => toast("Skopiowano")); };
      btn.remove();
    } catch (err) { toast(errMsg(err)); btn.disabled = false; }
  });
}

/* ---------------- Laura: ustawienia ---------------- */
function renderUstawienia() {
  return `<div class="head"><div><p class="eyebrow">Konfiguracja</p><h1>Ustawienia</h1></div></div>
  ${contactPanelHtml()}
  <section class="panel"><h2>Plany i czytanki startowe</h2><p class="small muted">Wczytuje uczniów-maturzystów, ich plany lekcji, czytanki i materiały na lekcje. Istniejące zapisy (zrobione lekcje, notatki, wyniki) zostają. Plany zostaną nadpisane wersją z pliku.</p>
  <div class="chips"><button class="btn primary" data-act="seed">Wczytaj plany, czytanki i materiały</button></div></section>
  <section class="panel"><h2>Import z poprzedniej aplikacji</h2><p class="small muted">Wgraj plik <b>przeniesienie-ze-starej-aplikacji.json</b>. Przeniesie lekcje z kalendarza, wpłaty, zaległości i dane kontaktowe uczniów. Lekcje i wpłaty dodane już w tej aplikacji zostaną – import tylko uzupełnia dane ze starej.</p>
  <label class="f">Plik z danymi<input type="file" id="importFile" accept=".json,application/json"></label><p class="small muted" id="importStatus"></p></section>
  <section class="panel"><h2>Link dla uczniów</h2><pre class="copy">${esc(APP_URL)}</pre></section>
  ${B.demo ? `<section class="panel"><h2>Tryb podglądu</h2><p class="small muted">Dane zapisują się tylko w tej przeglądarce. Po połączeniu z Firebase znikną z aplikacji i zaczniesz na czysto.</p><div><button class="btn" data-act="wipe">Wyczyść dane podglądu</button></div></section>` : ""}`;
}
async function seedAll() {
  S.busy = true;
  for (const s of SEED.students || []) { const { id, ...d } = s; await B.update("students", id, d); }
  for (const [k, v] of Object.entries(SEED.plans || {})) await B.set("plans", k, v);
  for (const t of SEED.tests) { const { id, ...d } = t; await B.set("tests", id, d); }
  for (const m of SEED.materials || []) { const { id, ...d } = m; await B.set("materials", id, d); }
  S.busy = false; await loadAdmin(); toast("Wczytano plany i czytanki"); render();
}

/* ================= KOREPETYCJE: kalendarz, dziś, uczniowie, płatności (przeniesione z aplikacji dla korepetytorki) ================= */
const DOWS = ["pon", "wt", "śr", "czw", "pt", "sob", "nd"];
const MONN = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
const MONG = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];
const SUBJ_UP = { mat: "Matematyka", ang: "Angielski" }, SUBJ_SHORT = { mat: "mat", ang: "ang" }, LVL = { PP: "podstawa", PR: "rozszerzenie" };
const STATUS = { planned: "zaplanowana", done: "odbyta", cancelled: "odwołana", moved: "przełożona" };
const STATUS_CLS = { planned: "acc", done: "ok", cancelled: "", moved: "warn" };
const parseD = s => new Date(s + "T12:00:00");
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return iso(d); };
const mondayOf = s => addDays(s, -((parseD(s).getDay() + 6) % 7));
const longDate = s => parseD(s).toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" });
const monthLabel = ym => { const [y, m] = ym.split("-").map(Number); return `${MONN[m - 1]} ${y}`; };
const byDT = (a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || ""));
const plural = (n, a, b, c) => n === 1 ? a : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? b : c;
const num = v => { const x = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(x) ? Math.round(x * 100) / 100 : 0; };
const subjectsOf = s => { if (!s) return []; if (Array.isArray(s.subjects) && s.subjects.length) return s.subjects; return s.subject ? [{ subject: s.subject, level: s.level || "PP", rate: Number(s.rate) || 0 }] : []; };
const rateFor = (s, subj) => { const a = subjectsOf(s); const x = a.find(y => y.subject === subj) || a[0]; return x ? Number(x.rate) || 0 : 0; };
const lessonSubj = l => l.subject || (subjectsOf(S.data.students[l.studentId])[0] || {}).subject || "";
const multiSubj = sid => subjectsOf(S.data.students[sid]).length > 1;
const sName = sid => (S.data.students[sid] || {}).name || "?";
const lzName = l => sName(l.studentId) + (multiSubj(l.studentId) ? " (" + (SUBJ_SHORT[lessonSubj(l)] || "") + ")" : "");
const lessonsArr = () => Object.values(S.data.lessons || {});
const activeStudents = (all) => Object.values(S.data.students).filter(s => all || !s.archived).sort((a, b) => a.name.localeCompare(b.name, "pl"));
const studentOpts = sel => activeStudents().map(s => `<option value="${s.id}" ${s.id === sel ? "selected" : ""}>${esc(s.name)}</option>`).join("");
const opts = (o, sel) => Object.entries(o).map(([k, v]) => `<option value="${k}" ${k === sel ? "selected" : ""}>${esc(v)}</option>`).join("");
const statusChip = st => `<span class="chip ${STATUS_CLS[st] || ""}">${STATUS[st] || st}</span>`;
const balFor = sid => balanceOf(lessonsArr().filter(l => l.studentId === sid), Object.values(S.data.payments || {}).filter(p => p.studentId === sid));
const panel = (title, inner, sub, acts) => `<section class="panel"><div class="phead"><h2>${title}</h2>${acts || ""}</div>${sub ? `<p class="small muted">${sub}</p>` : ""}${inner}</section>`;
const emptyP = t => `<p class="empty">${t}</p>`;
const schoolYearEnd = () => { const d = new Date(); const y = d.getMonth() >= 7 ? d.getFullYear() + 1 : d.getFullYear(); return `${y}-06-26`; };
const endTime = (t, dur) => { const [h, m] = (t || "00:00").split(":").map(Number); const x = h * 60 + m + (Number(dur) || 60); return { mins: x, str: `${pad(Math.floor(x % 1440 / 60))}:${pad(x % 60)}` }; };
const settings = () => S.data.settings || {};

async function putDoc(c, id, data) { await B.set(c, id, data); (S.data[c] = S.data[c] || {})[id] = { id, ...data }; }
async function patchDoc(c, id, d) { await B.update(c, id, d); S.data[c][id] = { ...(S.data[c][id] || { id }), ...d }; }
/* Usunięcia zapisujemy w settings/deletions, żeby inne urządzenia przy szybkim odświeżeniu też je usunęły. */
let TOMB = [], tombT = 0;
const TOMB_C = ["lessons", "payments", "students", "assignments", "results"];
function tombFlush() {
  const add = TOMB; TOMB = []; if (!add.length || DEMO || !B.get) return;
  (async () => { const cur = (await B.get("settings", "deletions").catch(() => null)) || {}; const old = Date.now() - 21 * 86400000;
    const items = Object.fromEntries(Object.entries(cur.items || {}).filter(([, v]) => Date.parse(v.at) > old)); for (const x of add) items[x.c + "/" + x.id] = { c: x.c, id: x.id, at: x.at };
    await B.set("settings", "deletions", { items }); })().catch(e => console.warn("tomb", e));
}
async function delDoc(c, id) { await B.del(c, id); delete S.data[c][id]; if (TOMB_C.includes(c)) { TOMB.push({ c, id, at: new Date().toISOString() }); clearTimeout(tombT); tombT = setTimeout(tombFlush, 400); } }

function openModal({ title, body, submit, foot = "", wide = false, onMount, onSubmit }) {
  const ov = document.createElement("div"); ov.className = "ov";
  ov.innerHTML = `<div class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true"><header><h2>${esc(title)}</h2><button class="x" type="button" data-x aria-label="Zamknij">×</button></header>
  <form class="mb" novalidate>${body}<footer style="padding:0;border:0;justify-content:space-between"><span class="acts">${foot}</span><span class="acts"><button class="btn" type="button" data-x>Anuluj</button>${submit ? `<button class="btn primary" type="submit">${esc(submit)}</button>` : ""}</span></footer></form></div>`;
  const close = () => { ov.remove(); render(); };
  ov.addEventListener("click", e => { if (e.target === ov || e.target.closest("[data-x]")) close(); });
  const f = ov.querySelector("form");
  f.addEventListener("submit", async e => {
    e.preventDefault(); const btn = f.querySelector("[type=submit]"); if (btn) btn.disabled = true;
    try { if (await onSubmit(new FormData(f), f)) close(); } catch (err) { toast(errMsg(err)); }
    if (btn) btn.disabled = false;
  });
  document.body.appendChild(ov); onMount && onMount(f, ov);
  const first = f.querySelector("input:not([type=hidden]),select,textarea"); if (first && !("ontouchstart" in window)) first.focus();
  return { ov, close };
}

/* ---------- automatyczne odhaczanie (jak w starej aplikacji: po północy) ---------- */
let autoBusy = false;
async function mergeRedos() {
  const RB = Object.getPrototypeOf(B) || B; let n = 0;
  /* Poprawa poprawy: wyniki scalamy zawsze z PIERWOTNYM testem (a.only to numery zadań w całym teście).
     Naprawa danych: wcześniej poprawa poprawy była wpisywana do wyniku poprzedniej poprawy (inna numeracja zadań) i psuła jej punkty. */
  const rootOf = a => { let x = a, g = 0; while (x && x.redoOf && S.data.assignments[x.redoOf] && S.data.assignments[x.redoOf].only && g++ < 20) x = S.data.assignments[x.redoOf]; return x && x.redoOf ? x.redoOf : null; };
  for (const a of Object.values(S.data.assignments || {})) {
    if (!a.redoOf || !a.only || !a.only.length) continue;
    const rr = S.data.results[a.id], t = S.data.tests[a.testId];
    if (!rr || !t || !t.questions || !rr.redoApplied) continue;
    const answers = {}, over = {}, op = {}; a.only.forEach((_, j) => { if ((rr.answers || {})[j] !== undefined) answers[j] = rr.answers[j]; if ((rr.over || {})[j] != null) over[j] = rr.over[j]; if ((rr.openPts || {})[j] != null) op[j] = rr.openPts[j]; });
    const sub = subsetTest(t, a.only), cs = scoreTest(sub, answers, over);
    const fix = { answers, over, openPts: op, closedScore: cs, closedMax: maxTest(sub), score: cs + openSum(sub, op), max: maxTest(sub) + openMax(sub), redoApplied: null, firstScore: null, firstMax: null, correctedAt: null };
    try { await RB.update("results", a.id, fix); Object.assign(rr, fix); for (const k of ["redoApplied", "firstScore", "firstMax", "correctedAt"]) delete rr[k]; n++; } catch (e) { console.warn("fix redo", e); }
  }
  const touched = new Set();
  for (const a of Object.values(S.data.assignments || {}).sort((x, y) => (x.createdAt || "").localeCompare(y.createdAt || ""))) {
    if (!a.redoOf || !a.only || !a.only.length) continue;
    const rootId = rootOf(a); const rr = S.data.results[a.id], ro = rootId && S.data.results[rootId], t = S.data.tests[a.testId];
    if (!rr || !ro || !t || !t.questions) continue;
    const sig = stable({ a: rr.answers || {}, o: rr.over || {}, p: rr.openPts || {} });
    if ((ro.redoApplied || {})[a.id] === sig && !touched.has(rootId)) continue;
    const answers = { ...(ro.answers || {}) }, over = { ...(ro.over || {}) }, openPtsM = { ...(ro.openPts || {}) };
    a.only.forEach((i, j) => {
      const ans = (rr.answers || {})[j]; if (ans !== undefined) answers[i] = ans; else delete answers[i];
      const ov = (rr.over || {})[j]; if (ov != null) over[i] = ov; else delete over[i];
      const g = (rr.openPts || {})[j]; if (g != null) openPtsM[i] = g; else if (t.questions[i] && t.questions[i].type === "open") delete openPtsM[i];
    });
    const cs = scoreTest(t, answers, over), og = openSum(t, openPtsM);
    const upd = { answers, over, openPts: openPtsM, closedScore: cs, score: cs + og, firstScore: ro.firstScore ?? ro.score, firstMax: ro.firstMax ?? ro.max, correctedAt: rr.submittedAt || new Date().toISOString(), redoApplied: { ...(ro.redoApplied || {}), [a.id]: sig } };
    try { await RB.update("results", rootId, upd); Object.assign(ro, upd); touched.add(rootId); n++; } catch (e) { console.warn("merge redo", e); }
  }
  return n;
}
async function autoComplete() {
  if (!S.user || S.user.role !== "admin" || autoBusy || !S.data || !S.data.lessons) return;
  const t = today(); const due = lessonsArr().filter(l => l.status === "planned" && l.date < t);
  if (!due.length) return;
  autoBusy = true; UNDO.off = true;
  try { const d = { status: "done", autoDone: true, updatedAt: new Date().toISOString() }; await B.bulk("lessons", due.map(l => [l.id, d])); for (const l of due) Object.assign(S.data.lessons[l.id], d); }
  catch (e) { console.warn("auto", e); }
  UNDO.off = false; autoBusy = false;
}
/* odświeżanie danych w tle – żeby było widać, co uczniowie oddali/odhaczyli na swoich telefonach */
let refreshBusy = false, lastRefresh = Date.now();
async function silentRefresh(force) {
  if (refreshBusy || !S.user || S.preview || S.busy || (S.view && S.view.type === "test") || isBoardView()) return;
  if (!force && Date.now() - lastRefresh < (S.user.role === "admin" ? 60000 : 300000)) return;
  const ae = document.activeElement;
  if (document.querySelector(".ov") || (ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName))) return;
  refreshBusy = true;
  try { if (S.user.role === "admin") { await loadAdmin(true); await mergeRedos().catch(() => 0); } else await loadStudent(true); lastRefresh = Date.now(); saveCache(); if (!document.querySelector(".ov") && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) { const y = window.scrollY; render(); window.scrollTo(0, y); } }
  catch (e) { console.warn("refresh", e); } finally { refreshBusy = false; }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") silentRefresh(); });
window.addEventListener("focus", () => silentRefresh());
setInterval(() => { if (document.visibilityState === "visible") silentRefresh(true); }, 600000);
let lastDay = today();
setInterval(async () => { if (today() !== lastDay) { lastDay = today(); await autoComplete(); if (S.user && S.user.role === "admin" && !document.querySelector(".ov")) render(); } }, 60000);

/* ---------- wiersz lekcji ---------- */
function lessonRow(l, { quick = false, showDate = false, showName = true } = {}) {
  const struck = l.status === "moved" || l.status === "cancelled";
  return `<div class="row${struck ? " struck" : ""}"><span class="time">${showDate ? esc(fmtDate(l.date)) + " · " : ""}${esc(l.time || "")}</span>
  <span class="grow"><button class="link" type="button" data-act="editLesson" data-id="${l.id}">${showName ? esc(lzName(l)) : `${esc(SUBJ[lessonSubj(l)] || "")} · ${l.duration || 60} min`}</button>
  <span class="small muted">${showName ? `${l.duration || 60} min · ` : ""}${struck ? "nie liczy się do płatności" : zl(Number(l.price) || 0)}${l.note ? " · " + esc(l.note.split("\n").pop()) : ""}</span></span>
  ${statusChip(l.status)}${payChip(l)}${quick && l.status === "planned" ? `<button class="btn sm" data-act="setStatus" data-id="${l.id}" data-s="done">Odbyta</button><button class="btn sm ghost" data-act="moveLesson" data-id="${l.id}">Przełóż</button><button class="btn sm ghost" data-act="setStatus" data-id="${l.id}" data-s="cancelled">Odwołana</button>` : ""}</div>`;
}

/* ---------- Dziś ---------- */
function renderDzis() {
  const t = today(); const L = lessonsArr();
  const todayL = L.filter(l => l.date === t).sort(byDT);
  const tomorrow = L.filter(l => l.date === addDays(t, 1) && l.status === "planned").sort(byDT);
  const weekAgo = addDays(t, -7);
  const autoD = L.filter(l => l.autoDone && l.status === "done" && l.date >= weekAgo && l.date < t).sort(byDT).reverse();
  const overdue = Object.values(S.data.assignments).filter(a => !a.archived && a.due && a.due < t && !S.data.results[a.id] && S.data.students[a.studentId] && !S.data.students[a.studentId].archived).sort((a, b) => a.due.localeCompare(b.due));
  const debt = activeStudents().filter(s => !s.extBilling).map(s => [s, balFor(s.id).bal]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  return `<div class="head"><div><p class="eyebrow">${esc(longDate(t))}</p><h1>Dziś</h1></div><div class="acts"><button class="btn primary" data-act="newLesson" data-date="${t}">+ Lekcja</button><button class="btn" data-act="newPayment">+ Wpłata</button></div></div>
  <div class="grid2">
  ${panel("Lekcje dzisiaj", todayL.length ? `<div class="list">${todayL.map(l => lessonRow(l, { quick: true })).join("")}</div>` : emptyP("Dziś bez lekcji."))}
  ${panel("Jutro", tomorrow.length ? `<div class="list">${tomorrow.map(l => lessonRow(l)).join("")}</div>` : emptyP("Jutro bez lekcji."))}
  ${panel("Oznaczone automatycznie", autoD.length ? `<div class="list">${autoD.map(l => `<div class="row"><span class="time">${esc(fmtDate(l.date))} · ${esc(l.time)}</span><span class="grow"><button class="link" type="button" data-act="editLesson" data-id="${l.id}">${esc(lzName(l))}</button><span class="small muted">${zl(Number(l.price) || 0)}</span></span>${statusChip(l.status)}<button class="btn sm ghost" data-act="moveLesson" data-id="${l.id}">Przełóż</button><button class="btn sm ghost" data-act="setStatus" data-id="${l.id}" data-s="cancelled">Jednak odwołana</button></div>`).join("")}</div>` : emptyP("W ostatnim tygodniu nic nie oznaczyło się samo."), "Lekcje, których nie oznaczyłaś, po północy zmieniają się na odbyte i nalicza się płatność. Jeśli któraś się nie odbyła, popraw ją tutaj.")}
  ${panel("Zaległe płatności", debt.length ? `<div class="list">${debt.map(([s, b]) => `<div class="row"><span class="grow"><button class="link" type="button" data-act="stOpen" data-id="${s.id}">${esc(s.name)}</button></span><b style="color:var(--bad)">${zl(b)}</b><button class="btn sm" data-act="newPayment" data-sid="${s.id}">+ Wpłata</button></div>`).join("")}</div>` : emptyP("Nikt nie zalega z płatnością."))}
  ${(() => { const todo = Object.values(S.data.results).filter(r => { const aa = S.data.assignments[r.assignmentId]; const t = aa ? testForAssign(aa) : S.data.tests[r.testId]; if (!t || !t.questions) return false; const n = t.questions.filter(q => q.type === "open" && !q.removed).length; return n && Object.keys(r.openPts || {}).filter(k => !(t.questions[k] || {}).removed).length < n; }).sort((a, b) => (a.submittedAt || "").localeCompare(b.submittedAt || ""));
    return todo.length ? panel("Do sprawdzenia", `<div class="list">${todo.map(r => { const a = S.data.assignments[r.assignmentId]; const ph = Object.values(r.photos || {}).filter(x => x.length).length; return `<div class="row"><span class="grow"><b>${esc(sName(r.studentId))}</b><span class="small muted">${esc((S.data.tests[r.testId] || {}).title || "")} · oddane ${esc(fmtDate((r.submittedAt || "").slice(0, 10)))} · zdjęcia: ${ph}</span></span>${a ? `<button class="btn sm primary" data-act="viewResult" data-id="${a.id}">Sprawdź</button>` : ""}</div>`; }).join("")}</div>`, "Zadania otwarte czekają na Twoje punkty.") : ""; })()}
  ${panel("Zadania po terminie", overdue.length ? `<div class="list">${overdue.map(a => `<div class="row"><span class="grow"><button class="link" type="button" data-act="stOpen" data-id="${a.studentId}">${esc(sName(a.studentId))}</button><span class="small muted">${esc(taskTitle(a))}</span></span><span class="chip bad">termin ${esc(fmtDate(a.due))}</span></div>`).join("")}</div>` : emptyP("Brak zaległych zadań."))}
  </div>`;
}

/* ---------- Kalendarz ---------- */
function renderKalendarz() {
  S.calMode = S.calMode || "grid"; S.calAnchor = S.calAnchor || today();
  const a = S.calAnchor, t = today(); const L = lessonsArr(); let body, label;
  const lz = l => `<button class="lz ${l.status}" data-act="editLesson" data-id="${l.id}"><b>${esc(l.time || "")}</b> ${esc(lzName(l))}</button>`;
  if (S.calMode === "grid") {
    const m = mondayOf(a); const days = [...Array(7)].map((_, i) => addDays(m, i)); const PX = 52;
    label = `${fmtDate(days[0])} – ${fmtDate(days[6])} ${parseD(days[6]).getFullYear()}`;
    const mins = x => { const [h, mm] = (x || "00:00").split(":").map(Number); return h * 60 + (mm || 0); };
    const wk = L.filter(l => l.date >= days[0] && l.date <= days[6] && l.time);
    let h0 = 8, h1 = 21; for (const l of wk) { h0 = Math.min(h0, Math.floor(mins(l.time) / 60)); h1 = Math.max(h1, Math.ceil((mins(l.time) + (Number(l.duration) || 60)) / 60)); }
    h1 = Math.min(24, h1); const hours = [...Array(h1 - h0)].map((_, i) => h0 + i);
    const nowM = (() => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); })();
    const col = (d, i) => {
      const ls = wk.filter(l => l.date === d).sort(byDT).map(l => ({ l, s: mins(l.time), e: mins(l.time) + (Number(l.duration) || 60) }));
      const act = ls.filter(x => x.l.status !== "cancelled" && x.l.status !== "moved"); ls.filter(x => !act.includes(x)).forEach(x => { x.k = 0; x.n = 1; x.bg = 1; });
      const lanes = []; for (const x of act) { let k = lanes.findIndex(end => end <= x.s); if (k < 0) { k = lanes.length; lanes.push(0); } lanes[k] = x.e; x.k = k; }
      for (const x of act) x.n = Math.max(1, ...act.filter(y => y.s < x.e && y.e > x.s).map(y => y.k + 1));
      return `<div class="gcol ${d === t ? "today" : ""}" data-date="${d}" style="height:${hours.length * PX}px">${hours.map(h => `<button class="gslot" style="top:${(h - h0) * PX}px;height:${PX}px" data-act="newLesson" data-date="${d}" data-time="${pad(h)}:00" aria-label="Dodaj lekcję ${esc(fmtDate(d))} ${h}:00"></button>`).join("")}${d === t && nowM >= h0 * 60 && nowM <= h1 * 60 ? `<div class="gnow" style="top:${(nowM - h0 * 60) / 60 * PX}px"></div>` : ""}${ls.map(x => `<button class="gev ${x.l.status}" data-act="editLesson" data-id="${x.l.id}"${x.l.status === "planned" ? ` data-drag="1"` : ""} style="${x.bg ? "z-index:1;" : ""}top:${(x.s - h0 * 60) / 60 * PX}px;height:${Math.max(20, (x.e - x.s) / 60 * PX - 2)}px;left:calc(${x.k * 100 / x.n}% + 1px);width:calc(${100 / x.n}% - 2px)" title="${esc(x.l.time)}–${esc(endTime(x.l.time, x.l.duration).str)} ${esc(lzName(x.l))}"><b>${esc(x.l.time)}</b> ${esc(lzName(x.l))}</button>`).join("")}</div>`;
    };
    body = `<div class="gwrap"><div class="ggrid" data-h0="${h0}" data-px="${PX}"><div class="ghead gcorner"></div>${days.map((d, i) => `<div class="ghead ${d === t ? "today" : ""}"><span class="gdow">${DOWS[i]}</span><span class="gnum">${parseD(d).getDate()}</span></div>`).join("")}
      <div class="gtimes" style="height:${hours.length * PX}px">${hours.map(h => `<span style="top:${(h - h0) * PX}px">${h}:00</span>`).join("")}</div>${days.map(col).join("")}</div></div>`;
  } else if (S.calMode === "week") {
    const m = mondayOf(a); const days = [...Array(7)].map((_, i) => addDays(m, i));
    label = `${fmtDate(days[0])} – ${fmtDate(days[6])} ${parseD(days[6]).getFullYear()}`;
    body = `<div class="week">${days.map((d, i) => { const ls = L.filter(l => l.date === d).sort(byDT); return `<section class="day ${d === t ? "today" : ""}"><h3><span>${DOWS[i]} ${parseD(d).getDate()}</span><button class="add" data-act="newLesson" data-date="${d}" aria-label="Dodaj lekcję: ${esc(fmtDate(d))}">+</button></h3>${ls.map(lz).join("")}${ls.some(l => l.status === "planned") && d >= t ? `<button class="dayx" data-act="cancelDay" data-date="${d}" title="Odwołaj wszystkie zaplanowane lekcje tego dnia (np. święto)">odwołaj dzień</button>` : ""}</section>`; }).join("")}</div>`;
  } else {
    const ad = parseD(a); const first = iso(new Date(ad.getFullYear(), ad.getMonth(), 1)); const start = mondayOf(first);
    label = monthLabel(first.slice(0, 7));
    const cells = []; for (let i = 0; i < 42; i++) { const d = addDays(start, i); if (i >= 35 && parseD(d).getMonth() !== ad.getMonth()) break; cells.push(d); }
    body = `<div class="month">${DOWS.map(x => `<div class="mh">${x}</div>`).join("")}${cells.map(d => { const ls = L.filter(l => l.date === d).sort(byDT); const out = parseD(d).getMonth() !== ad.getMonth(); const act = ls.filter(l => l.status !== "moved" && l.status !== "cancelled").length;
      return `<button class="mday ${out ? "out" : ""} ${d === t ? "today" : ""}" data-act="gotoWeek" data-date="${d}"><span class="d">${parseD(d).getDate()}</span>${ls.slice(0, 3).map(l => `<span class="e ${l.status}">${esc(l.time || "")} ${esc(lzName(l))}</span>`).join("")}${ls.length > 3 ? `<span class="e">+${ls.length - 3}</span>` : ""}${act ? `<span class="cnt">${act} ${plural(act, "lekcja", "lekcje", "lekcji")}</span>` : ""}</button>`; }).join("")}</div>`;
  }
  return `<div class="head"><div><p class="eyebrow">Kalendarz</p><h1>Lekcje</h1></div><div class="acts"><button class="btn primary" data-act="newLesson" data-date="${a >= t ? a : t}">+ Lekcja</button></div></div>
  <div class="toolbar"><button class="btn sm" data-act="calMove" data-d="-1" aria-label="Wstecz">‹</button><button class="btn sm" data-act="calMove" data-d="1" aria-label="Dalej">›</button><button class="btn sm ghost" data-act="calToday">Dziś</button><span class="lbl">${esc(label)}</span><span style="flex:1"></span><div class="seg" role="group" aria-label="Widok"><button data-act="calMode" data-m="grid" aria-pressed="${S.calMode === "grid"}">Tydzień</button><button data-act="calMode" data-m="week" aria-pressed="${S.calMode === "week"}">Lista</button><button data-act="calMode" data-m="month" aria-pressed="${S.calMode === "month"}">Miesiąc</button></div></div>
  ${body}
  <p class="small muted">Kliknij lekcję, żeby ją przełożyć, odwołać, zmienić cenę albo dodać notatkę. ${S.calMode === "grid" ? "Kliknij puste pole w siatce, żeby dodać lekcję o tej godzinie." : "Plus przy dniu dodaje lekcję."}</p>`;
}

function gcalUrl(l, st, until) {
  const s = l.date.replace(/-/g, "") + "T" + (l.time || "00:00").replace(":", "") + "00"; const e = endTime(l.time, l.duration);
  const ed = (e.mins >= 1440 ? addDays(l.date, 1) : l.date).replace(/-/g, "") + "T" + e.str.replace(":", "") + "00";
  const p = new URLSearchParams({ action: "TEMPLATE", text: `Korepetycje: ${st ? st.name : ""}${st ? " (" + (SUBJ_UP[lessonSubj(l)] || "") + ")" : ""}`, dates: `${s}/${ed}`, ctz: "Europe/Warsaw", details: "Lekcja PEWNY EGZAMIN" });
  if (st && st.email) p.set("add", st.email);
  if (until) p.set("recur", "RRULE:FREQ=WEEKLY;UNTIL=" + until.replace(/-/g, "") + "T235959Z");
  return "https://calendar.google.com/calendar/render?" + p.toString();
}

function lessonForm(id, pre = {}) {
  if (!activeStudents().length && !id) { toast("Najpierw dodaj ucznia."); return; }
  const l = id ? S.data.lessons[id] : { date: pre.date || today(), time: pre.time || "16:00", duration: 60, status: "planned", studentId: pre.sid || "", note: "" };
  const st = id ? S.data.students[l.studentId] : null;
  const SER_END = id && l.seriesId ? lessonsArr().filter(x => x.seriesId === l.seriesId).map(x => x.date).sort().pop() : "";
  const later = id && l.seriesId ? lessonsArr().filter(x => x.seriesId === l.seriesId && x.date > l.date && x.status === "planned").sort(byDT) : [];
  let foot = "";
  if (id) {
    const series = l.seriesId ? lessonsArr().filter(x => x.seriesId === l.seriesId).sort(byDT) : [];
    foot = `<button type="button" class="btn ghost danger" data-lact="del">Usuń</button>${l.status === "planned" || l.status === "done" ? `<button type="button" class="btn" data-lact="move">Przełóż</button>` : ""}<a class="btn" href="${esc(gcalUrl(l, st))}" target="_blank" rel="noopener">Kalendarz Google</a>${series.length > 1 ? `<a class="btn" href="${esc(gcalUrl(series[0], st, series[series.length - 1].date))}" target="_blank" rel="noopener">Cała seria w Kalendarzu</a>` : ""}`;
  }
  const m = openModal({
    title: id ? `Lekcja: ${sName(l.studentId)}` : "Nowa lekcja", foot, submit: id ? "Zapisz" : "Dodaj lekcję", body: `
  <label class="f">Uczeń<select name="studentId" required>${id && !S.data.students[l.studentId] ? `<option value="${esc(l.studentId)}">${esc(sName(l.studentId))}</option>` : ""}${!id && !l.studentId ? `<option value="">Wybierz ucznia…</option>` : ""}${id && S.data.students[l.studentId] && S.data.students[l.studentId].archived ? `<option value="${l.studentId}" selected>${esc(sName(l.studentId))}</option>` : ""}${studentOpts(l.studentId)}</select></label>
  <label class="f">Przedmiot<select name="subject" data-lsubj></select></label>
  <div class="frow"><label class="f">Data<input name="date" type="date" required value="${esc(l.date)}"></label><label class="f">Godzina<input name="time" type="time" required value="${esc(l.time || "")}"></label><label class="f">Czas (min)<input name="duration" type="number" min="15" step="5" value="${esc(l.duration || 60)}"></label></div>
  <div class="frow">${id ? `<label class="f">Status<select name="status">${opts(STATUS, l.status)}</select></label>` : ""}<label class="f">Cena (zł)<input name="price" type="number" min="0" step="1" inputmode="decimal" value="${id ? esc(l.price ?? "") : ""}" placeholder="stawka ucznia"></label></div>
  ${later.length ? `<fieldset><legend>Zmiany zastosuj do</legend><label class="check"><input type="radio" name="scope" value="one" checked> tylko tej lekcji</label><label class="check"><input type="radio" name="scope" value="series"> tej i ${later.length} ${plural(later.length, "kolejnej", "kolejnych", "kolejnych")} z serii (do ${esc(fmtDate(later[later.length - 1].date))})</label><span class="small muted">W całej serii zmienią się godzina, czas trwania, przedmiot, cena i dzień tygodnia. Notatka i status zmienią się tylko w tej lekcji.</span></fieldset>` : ""}
  ${id && l.seriesId ? `<label class="f">Seria trwa do (ostatnia lekcja)<input name="seriesEnd" type="date" value="${esc(SER_END)}"><span class="small muted">Zmień, żeby skrócić albo przedłużyć całą serię.</span></label>` : ""}
  ${id ? "" : `<label class="check"><input type="checkbox" name="repeat" data-lrep> Powtarzaj co tydzień</label><label class="f" data-luntil hidden>Do kiedy<input name="until" type="date" value="${schoolYearEnd()}"></label>`}
  <label class="f">Notatka z lekcji<textarea name="note" rows="3" placeholder="Co przerobiłyście, co na następny raz">${esc(l.note || "")}</textarea></label>`,
    onMount: f => {
      const r = f.querySelector("[data-lrep]"); if (r) r.addEventListener("change", () => { f.querySelector("[data-luntil]").hidden = !r.checked; });
      const ss = f.querySelector("[name=studentId]"), sj = f.querySelector("[data-lsubj]"), pr = f.querySelector("[name=price]");
      const fill = keep => { const s = S.data.students[ss.value]; const subs = subjectsOf(s); const want = keep || sj.value; sj.innerHTML = subs.length ? subs.map(x => `<option value="${x.subject}" ${x.subject === want ? "selected" : ""}>${esc(SUBJ_UP[x.subject] || "")} (${esc(LVL[x.level] || "")}) · ${esc(zl(Number(x.rate) || 0))}</option>`).join("") : `<option value="">—</option>`; pr.placeholder = s ? "stawka: " + zl(rateFor(s, sj.value)) : "stawka ucznia"; };
      fill(id ? lessonSubj(l) : "");
      const upd = () => { const s = S.data.students[ss.value]; if (!s) { pr.value = ""; return; } pr.value = rateFor(s, sj.value); pr.placeholder = "stawka: " + zl(rateFor(s, sj.value)); };
      if (!id) upd();
      ss.addEventListener("change", () => { fill(""); upd(); }); sj.addEventListener("change", upd);
      f.addEventListener("click", async e => {
        const b = e.target.closest("[data-lact]"); if (!b) return;
        if (b.dataset.lact === "move") { m.ov.remove(); moveForm(id); }
        else if (b.dataset.lact === "del") {
          const fut = l.seriesId ? lessonsArr().filter(x => x.seriesId === l.seriesId && x.date >= l.date && x.status === "planned" && x.id !== id) : [];
          m.ov.remove();
          if (fut.length) {
            openModal({ title: "Usuń lekcję", submit: "Usuń", body: `<p>Usunąć tylko tę lekcję czy też ${fut.length} ${plural(fut.length, "kolejną zaplanowaną", "kolejne zaplanowane", "kolejnych zaplanowanych")} z tej serii?</p><label class="check"><input type="radio" name="w" value="one" checked> tylko tę</label><label class="check"><input type="radio" name="w" value="all"> tę i kolejne z serii</label><p class="small muted">Odbytych lekcji nie usuwam. Jeśli lekcja się nie odbyła, lepiej ustaw ją jako odwołaną.</p>`,
              onSubmit: async fd => { await delDoc("lessons", id); if (fd.get("w") === "all") await Promise.all(fut.map(x => delDoc("lessons", x.id))); toast("Usunięto"); return true; } });
          } else if (await ask("Usunąć tę lekcję? Jeśli się nie odbyła, lepiej ustaw ją jako odwołaną.", "Usuń")) { await delDoc("lessons", id); toast("Usunięto"); render(); } else render();
        }
      });
    },
    onSubmit: async fd => {
      const sid = String(fd.get("studentId") || ""); if (!sid) { toast("Wybierz ucznia."); return false; }
      const date = String(fd.get("date")), time = String(fd.get("time")); if (!date || !time) { toast("Podaj datę i godzinę."); return false; }
      const subject = String(fd.get("subject") || "") || (subjectsOf(S.data.students[sid])[0] || {}).subject || "";
      const priceIn = String(fd.get("price") || "").trim(); const price = priceIn ? num(priceIn) : rateFor(S.data.students[sid], subject);
      const { id: _x, ...old } = id ? l : {};
      const base = { ...old, studentId: sid, subject, date, time, duration: num(fd.get("duration")) || 60, price, note: String(fd.get("note") || "").trim(), status: id ? String(fd.get("status")) : "planned", updatedAt: new Date().toISOString() };
      if (id && base.status !== "done") base.autoDone = false;
      if (id) {
        await putDoc("lessons", id, base);
        const newEnd = String(fd.get("seriesEnd") || ""); let endMsg = "";
        const applyEnd = async () => { if (l.seriesId && newEnd && newEnd !== SER_END) { const r = await setSeriesEnd(l.seriesId, newEnd); endMsg = r.del ? ` · usunięto ${r.del} z końca serii` : r.add ? ` · dodano ${r.add} na końcu serii` : ""; } };
        if (fd.get("scope") === "series" && later.length) {
          const shift = Math.round((parseD(date) - parseD(l.date)) / 864e5);
          const batch = later.map(x => { const { id: xid, ...rest } = x; return [xid, { ...rest, studentId: sid, subject, time, duration: base.duration, price, date: addDays(x.date, shift), updatedAt: base.updatedAt }]; });
          await B.bulk("lessons", batch); for (const [k, v] of batch) S.data.lessons[k] = { id: k, ...v };
          const n = batch.length;
          await applyEnd(); toast(`Zmieniono ${n + 1} ${plural(n + 1, "lekcję", "lekcje", "lekcji")} w serii${endMsg}`); return true;
        }
        await applyEnd(); toast("Zapisano lekcję" + endMsg); return true;
      }
      if (fd.get("repeat")) {
        const until = String(fd.get("until") || ""); if (!until || until < date) { toast("Data końca musi być po pierwszej lekcji."); return false; }
        const seriesId = rid(); let d = date, n = 0; const batch = [];
        while (d <= until && n < 60) { batch.push([rid(), { ...base, date: d, seriesId, createdAt: base.updatedAt }]); d = addDays(d, 7); n++; }
        await B.bulk("lessons", batch); for (const [k, v] of batch) S.data.lessons[k] = { id: k, ...v };
        toast(`Dodano ${n} ${plural(n, "lekcję", "lekcje", "lekcji")}`); return true;
      }
      await putDoc("lessons", rid(), { ...base, createdAt: base.updatedAt }); toast("Dodano lekcję"); return true;
    }
  });
}
async function setSeriesEnd(seriesId, end) {
  const all = lessonsArr().filter(x => x.seriesId === seriesId).sort(byDT);
  if (!all.length || !end) return { del: 0, add: 0 };
  const del = all.filter(x => x.date > end && x.status === "planned");
  await Promise.all(del.map(x => delDoc("lessons", x.id)));
  const rest = all.filter(x => x.date <= end), tpl = rest[rest.length - 1]; let add = 0;
  if (tpl) {
    const now = new Date().toISOString(); const { id: _i, movedTo, movedToDate, movedToTime, autoDone, ...b } = tpl; const batch = []; let d = addDays(tpl.date, 7);
    while (d <= end && batch.length < 60) { batch.push([rid(), { ...b, date: d, status: "planned", note: "", createdAt: now, updatedAt: now }]); d = addDays(d, 7); }
    if (batch.length) { await B.bulk("lessons", batch); for (const [k, v] of batch) S.data.lessons[k] = { id: k, ...v }; add = batch.length; }
  }
  return { del: del.length, add };
}
function endDateForm(sid) {
  const t = today(); const ls = lessonsArr().filter(l => l.studentId === sid && l.date >= t && l.status === "planned").sort(byDT);
  const last = ls.length ? ls[ls.length - 1].date : schoolYearEnd();
  openModal({ title: `Data końca zajęć: ${sName(sid)}`, submit: "Zapisz", body: `<p class="small muted">Teraz ostatnia zaplanowana lekcja: <b>${ls.length ? esc(fmtDate(last)) : "brak"}</b>. Wcześniejsza data usunie zaplanowane lekcje po niej (odbyte i odwołane zostają). Późniejsza data dopisze kolejne lekcje co tydzień w tych samych dniach i godzinach.</p>
  <label class="f">Ostatni dzień zajęć<input type="date" name="end" required value="${esc(last)}"></label>`,
    onSubmit: async fd => {
      const end = String(fd.get("end") || ""); if (!end) return false;
      const sids = [...new Set(lessonsArr().filter(l => l.studentId === sid && l.seriesId && l.date >= addDays(t, -14)).map(l => l.seriesId))];
      let del = 0, add = 0;
      for (const x of sids) { const r = await setSeriesEnd(x, end); del += r.del; add += r.add; }
      const single = lessonsArr().filter(l => l.studentId === sid && !l.seriesId && l.date > end && l.status === "planned");
      await Promise.all(single.map(l => delDoc("lessons", l.id))); del += single.length;
      toast(del || add ? `${del ? "Usunięto " + del + " " + plural(del, "lekcję", "lekcje", "lekcji") : ""}${del && add ? ", " : ""}${add ? "dodano " + add + " " + plural(add, "lekcję", "lekcje", "lekcji") : ""}` : "Bez zmian"); render(); return true;
    } });
}
function moveForm(id) {
  const l = S.data.lessons[id]; if (!l) return;
  openModal({
    title: `Przełóż lekcję: ${lzName(l)}`, submit: "Przełóż", body: `
  <p>Obecny termin: <b>${esc(longDate(l.date))}, ${esc(l.time)}</b></p>
  <div class="frow"><label class="f">Nowa data<input type="date" name="date" required value="${esc(l.date)}"></label><label class="f">Nowa godzina<input type="time" name="time" required value="${esc(l.time)}"></label></div>
  ${l.status === "done" ? `<p class="small" style="color:var(--bad)">Ta lekcja jest oznaczona jako odbyta. Po przełożeniu będzie znowu zaplanowana, a płatność za stary termin zniknie – naliczy się dopiero po nowej lekcji.</p>` : ""}<p class="small muted">Lekcja przesunie się w kalendarzu na nowy termin. W notatce zapisze się, skąd została przeniesiona. Uczeń od razu zobaczy nowy termin w aplikacji.</p>`,
    onSubmit: async fd => {
      const date = String(fd.get("date") || ""), time = String(fd.get("time") || "");
      if (!date || !time) { toast("Podaj nową datę i godzinę."); return false; }
      if (date === l.date && time === l.time) { toast("Wybierz inny termin."); return false; }
      const { id: _i, seriesId, movedTo, movedToDate, movedToTime, ...rest } = l;
      await putDoc("lessons", id, { ...rest, date, time, status: "planned", autoDone: false, movedFromDate: l.movedFromDate || l.date, note: (l.note ? l.note + "\n" : "") + `Przełożona z ${fmtDate(l.date)}, ${l.time}`, updatedAt: new Date().toISOString() });
      S.calAnchor = date; toast(`Przełożono na ${fmtDate(date)}, ${time}`); return true;
    }
  });
}

/* ---------- Uczniowie ---------- */
function studentForm(sid) {
  const s = sid ? S.data.students[sid] : {};
  openModal({
    title: sid ? "Edytuj ucznia" : "Nowy uczeń", submit: sid ? "Zapisz zmiany" : "Dodaj ucznia",
    foot: sid ? `<button type="button" class="btn ghost" data-arch>${s.archived ? "Przywróć z archiwum" : "Przenieś do archiwum"}</button>` : "", body: `
  <label class="f">Imię<input name="name" required value="${esc(s.name || "")}"></label>
  <fieldset><legend>Przedmioty i stawki</legend>${Object.entries(SUBJ_UP).map(([k, v]) => { const x = subjectsOf(s).find(y => y.subject === k); return `<div class="frow" style="align-items:end"><label class="check"><input type="checkbox" name="subj_${k}" ${x || (!sid && k === "mat") ? "checked" : ""}> ${v}</label><label class="f">Poziom<select name="lvl_${k}">${opts(LVL, x ? x.level : "PP")}</select></label><label class="f">Stawka (zł)<input name="rate_${k}" type="number" min="0" step="1" inputmode="decimal" value="${x ? esc(x.rate) : ""}"></label></div>`; }).join("")}</fieldset>
  <div class="frow"><label class="f">Klasa<input name="klasa" value="${esc(s.klasa || "")}" placeholder="np. 3 LO"></label><label class="f">Cel (opcjonalnie)<input name="goal" value="${esc(s.goal || "")}" placeholder="np. 70–80%"></label></div>
  <div class="frow"><label class="f">Telefon ucznia<input name="phone" type="tel" value="${esc(s.phone || "")}"></label><label class="f">E-mail ucznia<input name="email" type="email" value="${esc(s.email || "")}"></label></div>
  <div class="frow"><label class="f">Telefon rodzica<input name="parentPhone" type="tel" value="${esc(s.parentPhone || "")}"></label><label class="f">E-mail rodzica<input name="parentEmail" type="email" value="${esc(s.parentEmail || "")}"></label></div>
  <label class="check"><input type="checkbox" name="noShop" ${s.noShop ? "checked" : ""}> Ukryj sklep w aplikacji tego ucznia</label>
  <label class="check"><input type="checkbox" name="extBilling" ${s.extBilling ? "checked" : ""}> Rozliczany przez firmę (poza aplikacją) – bez salda i płatności</label>
  <label class="f">Notatki (widzisz je tylko ty)<textarea name="notes" rows="3">${esc(s.notes || "")}</textarea></label>`,
    onMount: (f, ov) => { const a = f.querySelector("[data-arch]"); if (a) a.addEventListener("click", async () => { await patchDoc("students", sid, { archived: !s.archived }); toast(s.archived ? "Przywrócono" : "Przeniesiono do archiwum"); ov.remove(); render(); }); },
    onSubmit: async fd => {
      const name = String(fd.get("name") || "").trim(); if (!name) { toast("Wpisz imię ucznia."); return false; }
      const g = k => String(fd.get(k) || "").trim();
      const subjects = Object.keys(SUBJ_UP).filter(k => fd.get("subj_" + k)).map(k => ({ subject: k, level: g("lvl_" + k), rate: num(fd.get("rate_" + k)) }));
      if (!subjects.length) { toast("Zaznacz co najmniej jeden przedmiot."); return false; }
      const now = new Date().toISOString();
      const data = { name, subjects, subject: subjects[0].subject, level: subjects[0].level, rate: subjects[0].rate, subjectLabel: subjects.map(x => SUBJ[x.subject]).join(" + "), phone: g("phone"), email: g("email"), parentPhone: g("parentPhone"), parentEmail: g("parentEmail"), notes: g("notes"), klasa: g("klasa"), goal: g("goal"), noShop: !!fd.get("noShop"), extBilling: !!fd.get("extBilling"), updatedAt: now };
      if (sid) await patchDoc("students", sid, data); else await putDoc("students", rid(), { ...data, createdAt: now });
      toast(sid ? "Zapisano zmiany" : "Dodano ucznia"); return true;
    }
  });
}
function renderUczniowie() {
  const show = S.showArch ? activeStudents(true).filter(s => s.archived) : activeStudents();
  const narch = activeStudents(true).filter(s => s.archived).length;
  const t = today();
  return `<div class="head"><div><p class="eyebrow">${show.length} ${plural(show.length, "uczeń", "uczniów", "uczniów")}${S.showArch ? " w archiwum" : ""}</p><h1>Uczniowie</h1></div><div class="acts"><button class="btn primary" data-act="newStudent">+ Uczeń</button></div></div>
  ${searchBox("ucz", "Szukaj ucznia")}
  <div class="list">${show.map(s => { const b = balFor(s.id); const nx = lessonsArr().filter(l => l.studentId === s.id && l.status === "planned" && l.date >= t).sort(byDT)[0]; const open = Object.values(S.data.assignments).filter(a => a.studentId === s.id && !S.data.results[a.id]).length;
    return `<button class="row" data-act="stOpen" data-id="${s.id}" data-s-ucz="${esc(norm(s.name + " " + (s.klasa || "")))}"><span class="grow"><b>${esc(s.name)}</b><span class="small muted">${esc(subjectsOf(s).map(x => SUBJ[x.subject] + " · " + zl(Number(x.rate) || 0)).join(" + "))}${s.klasa ? " · " + esc(s.klasa) : ""}${nx ? " · następna: " + esc(fmtDate(nx.date) + ", " + nx.time) : ""}</span></span>
    ${open ? `<span class="chip">${open} ${plural(open, "zadanie", "zadania", "zadań")}</span>` : ""}${s.loginEmail ? '<span class="chip ok">ma konto</span>' : ""}${s.extBilling ? `<span class="chip">rozlicza firma</span>` : `<span class="chip ${b.bal > 0 ? "bad" : "ok"}">${b.bal > 0 ? "do zapłaty " + zl(b.bal) : b.bal < 0 ? "nadpłata " + zl(-b.bal) : "opłacone"}</span>`}</button>`; }).join("") || emptyP("Brak uczniów.")}</div>
  ${narch || S.showArch ? `<p><button class="btn sm ghost" data-act="toggleArch">${S.showArch ? "← Aktywni uczniowie" : `Archiwum (${narch})`}</button></p>` : ""}`;
}
function reminderText(s) {
  const t = today(), ddmm = d => d.slice(8, 10) + "." + d.slice(5, 7);
  const todo = Object.values(S.data.assignments).filter(a => a.studentId === s.id && !S.data.results[a.id] && !isArch(a) && !isFuture(a));
  if (!todo.length) return "";
  const cnt = n => `${n} ${plural(n, "zadanie", "zadania", "zadań")}`;
  const join = xs => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " i " + xs[xs.length - 1];
  const byDate = list => { const m = {}; list.forEach(a => (m[a.due] = m[a.due] || 0, m[a.due]++)); return Object.keys(m).sort().map(d => [d, m[d]]); };
  const late = todo.filter(a => a.due && a.due < t), soon = todo.filter(a => a.due && a.due >= t), none = todo.filter(a => !a.due);
  const lines = ["Hej, przypominam o zadaniach domowych."];
  if (late.length) lines.push("", "Po terminie: " + join(byDate(late).map(([d, n]) => `${cnt(n)} (${ddmm(d)})`)));
  if (soon.length) lines.push("", "Zbliżający się termin: " + join(byDate(soon).map(([d, n]) => `${cnt(n)} ${ddmm(d)}`)));
  if (none.length) lines.push("", "Bez terminu: " + cnt(none.length));
  return lines.join("\n");
}

function studentModal(s) {
  const ov = document.createElement("div"); ov.className = "ov";
  S.openStudent = s.id; saveState();
  const mo = new MutationObserver(() => { if (!ov.isConnected) { mo.disconnect(); if (S.openStudent === s.id) { S.openStudent = null; saveState(); } } }); setTimeout(() => mo.observe(document.body, { childList: true, subtree: true }), 0);
  const draw = () => {
    s = S.data.students[s.id] || s;
    const t = today(); const ls = lessonsArr().filter(l => l.studentId === s.id).sort(byDT);
    const up = ls.filter(l => l.date >= t && l.status === "planned").slice(0, 5), past = ls.filter(l => l.date < t || l.status !== "planned" && l.date <= t).reverse().slice(0, 12);
    const P = Object.values(S.data.payments).filter(p => p.studentId === s.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const b = balFor(s.id), AL = payAlloc(lessonsArr().filter(l => l.studentId === s.id), Object.values(S.data.payments || {}).filter(p => p.studentId === s.id));
    const ED = effDueMap(); const asAll0 = Object.values(S.data.assignments).filter(a => a.studentId === s.id).sort((a, b) => { const da = !groupOpen(a), db = !groupOpen(b); if (da !== db) return da ? 1 : -1; return da ? (ED[b.id] || b.due || "").localeCompare(ED[a.id] || a.due || "") : (ED[a.id] || a.due || "9999").localeCompare(ED[b.id] || b.due || "9999"); });
    const asAll = asAll0.filter(a => !isKidIn(a, asAll0)); const as = asAll.filter(a => !isArch(a)), asArch = asAll.filter(isArch); let ROWS;
    const kidLines = a => kidsIn(a, asAll0).map((x, i) => { const rr = S.data.results[x.id]; return `<span class="small" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:6px;padding-left:10px;border-left:3px solid var(--line, #e3dcef)">↻ Poprawa${kidsIn(a, asAll0).length > 1 ? " " + (i + 1) : ""} · ${x.only ? x.only.length + " " + plural(x.only.length, "zadanie", "zadania", "zadań") : ""}${x.due ? " · termin " + fmtDate(x.due) : ""} ${rr ? resChip(rr) + lateChip(x, rr) : `${waitChip(x)}<input type="date" value="${esc(x.due || "")}" data-mdue="${x.id}" aria-label="Termin poprawy" style="width:auto;padding:3px 6px;font-size:12px"><button class="btn sm ghost" type="button" data-mact="del" data-id="${x.id}">usuń</button>`}</span>`; }).join("");
    const sec = S.stSec || "zad";
    const tabsH = [["zad", "Zadania"], ["lek", "Lekcje"], ["wpl", "Płatności"], ["dane", "Dane"]].map(([k, l]) => `<button type="button" data-msec="${k}" aria-selected="${sec === k}">${l}</button>`).join("");
    let inner = "";
    if (sec === "zad") inner = `<form class="panel" style="padding:14px 16px;display:grid;gap:12px" id="stAssign"><h3>Zadaj zadanie</h3>${assignFormHtml(s.id)}</form>
    <section><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h3 style="margin:0">Zadania ucznia ${punctuality(asAll0.filter(a => a.kind !== "material"))}</h3><span style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="btn sm" data-series>🗂 Seria (fiszki / czytanki / matury)</button><button type="button" class="btn sm" data-remind>💬 Przypomnienie o zadaniach</button></span></div>${(ROWS = [...as, ...asArch].map(a => { const r = S.data.results[a.id];
      return `<div class="row"><span class="grow"><b>${esc(taskTitle(a))}</b><span class="small muted">${kindLabel(a)}${a.due ? " · termin: " + fmtDate(a.due) : ""}${isFuture(a) ? " · uczeń zobaczy od " + fmtDate(a.from) : ""}${r && r.firstScore != null && !a.only ? ` · pierwszy wynik ${r.firstScore}/${r.firstMax ?? r.max}` : ""}</span>${r && a.kind !== "material" ? `<span style="display:block;margin-top:4px">${lateChip(a, r, true)}</span>` : ""}${kidLines(a)}</span>${r ? (ownKind(a) ? `<span class="chip ok">zrobione${r.by === "student" ? " (uczeń)" : ""}</span><button class="btn sm ghost" type="button" data-mact="undone" data-id="${a.id}" title="Cofnij odhaczenie">↺</button>` : (resPend(r) ? pendChip(resPend(r)) : `<span class="chip ${pctCls(pct(r.score, r.max))}">${r.score}/${r.max}</span>`)) : (ownKind(a) ? `${/bad|warn/.test(waitChip(a)) ? waitChip(a) : ""}<button class="btn sm" type="button" data-mact="done" data-id="${a.id}">Odhacz</button>` : waitChip(a))}${r ? "" : `<input type="date" value="${esc(a.due || "")}" data-mdue="${a.id}" aria-label="Termin" style="width:auto;padding:5px 8px;font-size:13px"><button class="btn sm ghost" type="button" data-mact="del" data-id="${a.id}">usuń</button>`}</div>`; }), "")}${as.length ? `<div class="list">${ROWS.slice(0, as.length).join("")}</div>` : `<p class="empty">${asArch.length ? "Brak aktualnych zadań." : "Nic jeszcze nie zadano."}</p>`}${asArch.length ? `<details style="margin-top:12px"><summary class="small" style="cursor:pointer">Archiwum (${asArch.length})</summary><div class="list" style="margin-top:8px">${ROWS.slice(as.length).join("")}</div></details>` : ""}</section>`;
    else if (sec === "lek") inner = `<div class="acts"><button class="btn sm primary" type="button" data-mact="newLesson">+ Lekcja</button><button class="btn sm" type="button" data-mact="endDate">📅 Data końca zajęć</button></div>
    <section><h3>Najbliższe</h3>${up.length ? `<div class="list">${up.map(l => lessonRow(l, { showDate: true, showName: false })).join("")}</div>` : emptyP("Brak zaplanowanych lekcji.")}</section>
    <section><h3>Historia</h3>${past.length ? `<div class="list">${past.map(l => lessonRow(l, { showDate: true, showName: false })).join("")}</div>` : emptyP("Jeszcze nic.")}</section>`;
    else if (sec === "wpl") inner = `<div class="stats">${balanceBlock(b)}</div>${unpaidHtml(AL)}<div class="acts"><button class="btn sm primary" type="button" data-mact="newPayment">+ Wpłata</button><button class="btn sm" type="button" data-mact="newCharge">+ Zaległość</button><button class="btn sm ghost" type="button" data-mact="hidePay" title="Czy uczeń widzi w swojej aplikacji saldo, wpłaty i dane do przelewu">${s.hidePay ? "🙈 Ukryte przed uczniem – pokaż" : "👁 Uczeń widzi płatności – ukryj"}</button></div>
    ${P.length ? `<div class="list">${P.map(p => `<div class="row"><span class="grow"><b>${isCharge(p) ? "zaległość " : ""}${zl(Number(p.amount) || 0)}</b><span class="small muted">${esc(fmtDate(p.date))}${p.method ? " · " + esc(p.method) : ""}${p.note ? " · " + esc(p.note) : ""}</span>${isCharge(p) ? "" : coverHtml(AL.by[p.id])}</span>${isCharge(p) ? '<span class="chip warn">doliczone</span>' : '<span class="chip ok">wpłata</span>'}<button class="btn sm ghost" type="button" data-mact="delPay" data-id="${p.id}">usuń</button></div>`).join("")}</div>` : emptyP("Brak wpłat.")}`;
    else inner = `<dl class="kv">${[["Przedmioty", subjectsOf(s).map(x => `${SUBJ[x.subject]} (${LVL[x.level] || ""}) · ${zl(Number(x.rate) || 0)}`).join(", ")], ["Klasa", s.klasa], ["Cel", s.goal], ["Telefon", s.phone], ["E-mail", s.email], ["Telefon rodzica", s.parentPhone], ["E-mail rodzica", s.parentEmail], ["Konto w aplikacji", s.loginEmail || "brak"], ["Notatki", s.notes]].filter(x => x[1]).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
    <div class="acts"><button class="btn sm primary" type="button" data-mact="edit">Edytuj dane</button><button class="btn sm" type="button" data-mact="preview">👁 Zobacz jak uczeń</button>${s.loginEmail ? "" : `<button class="btn sm mustard" type="button" data-mact="login">Utwórz konto w aplikacji</button>`}</div>
    ${(() => { const mates = activeStudents().filter(x => x.id !== s.id && x.uid && (!s.uid || x.uid === s.uid)); const shared = s.uid ? activeStudents().filter(x => x.id !== s.id && x.uid === s.uid) : [];
      if (shared.length) return `<p class="small" style="margin-top:10px">👥 Wspólne konto z: <b>${shared.map(x => esc(x.name)).join(", ")}</b> – po zalogowaniu przełączają się u góry ekranu. <button class="btn sm ghost" type="button" data-mact="unlinkAcc">Odłącz ${esc(s.name)}</button></p>`;
      if (s.uid || !mates.length) return "";
      return `<div class="panel" style="margin-top:10px;padding:10px"><p class="small" style="margin:0 0 6px">👥 <b>Wspólne konto</b> – np. dla rodzeństwa: ${esc(s.name)} loguje się tym samym e-mailem co inny uczeń i przełącza się między profilami.</p><div class="acts"><select id="linkTo">${mates.map(x => `<option value="${x.id}">${esc(x.name)} (${esc(x.loginEmail || "")})</option>`).join("")}</select><button class="btn sm" type="button" data-mact="linkAcc">Połącz konta</button></div></div>`; })()}`;
    ov.innerHTML = `<div class="modal wide" role="dialog" aria-modal="true"><header><div><h2>${esc(s.name)}</h2><span class="small muted">${esc(subjectsOf(s).map(x => SUBJ[x.subject]).join(" + "))}${s.klasa ? " · " + esc(s.klasa) : ""} · <span style="color:var(--${b.bal > 0 ? "bad" : "ok"})">${b.bal > 0 ? "do zapłaty " + zl(b.bal) : b.bal < 0 ? "nadpłata " + zl(-b.bal) : "opłacone"}</span></span></div><button class="btn sm" type="button" data-mact="board" style="margin-left:auto;margin-right:8px">🖊️ Tablica</button><button class="x" data-x aria-label="Zamknij">×</button></header>
    <div class="mb"><div class="subtabs" role="tablist">${tabsH}</div>${inner}</div></div>`;
    wireKind(ov);
    const fa = ov.querySelector("#stAssign"); if (fa) fa.addEventListener("submit", async e => { e.preventDefault(); try { if (await submitAssign(new FormData(e.target))) draw(); } catch (err) { toast(errMsg(err)); } });
  };
  const saveDue = async (d, allowEmpty) => {
    const a = S.data.assignments[d.dataset.mdue] || {}; const v = d.value;
    if (v ? !(/^(20\d\d)-\d\d-\d\d$/.test(v)) : !allowEmpty) return;
    if (v === (a.due || "")) { if (allowEmpty && d.dataset.saved) draw(); return; }
    const patch = { due: v }; if (a.from && (!v || v <= a.from)) patch.from = ""; // termin przed startem serii – uczeń ma to zobaczyć od razu
    try { await patchDoc("assignments", d.dataset.mdue, patch); toast((v ? "Termin zmieniony: " + fmtDate(v) : "Usunięto termin") + ("from" in patch ? " · uczeń widzi to już teraz" : "")); if (document.activeElement !== d) draw(); else d.dataset.saved = "1"; } catch (err) { toast(errMsg(err)); }
  };
  ov.addEventListener("change", e => { const d = e.target.closest("[data-mdue]"); if (d) saveDue(d, false); });
  ov.addEventListener("focusout", e => { const d = e.target.closest("[data-mdue]"); if (d) saveDue(d, true); });
  ov.addEventListener("click", async e => {
    if (e.target.closest("[data-series]")) { seriesModal(s, draw); return; }
    if (e.target.closest("[data-remind]")) { const txt = reminderText(s); if (!txt) { toast("Uczeń nie ma zadań do zrobienia."); return; } msgModal(txt, "Przypomnienie: " + s.name); return; }
    if (e.target === ov || e.target.closest("[data-x]")) { ov.remove(); render(); return; }
    const sb = e.target.closest("[data-msec]"); if (sb) { S.stSec = sb.dataset.msec; draw(); return; }
    const el = e.target.closest("[data-act=editLesson],[data-act=moveLesson],[data-act=setStatus]");
    if (el) { e.stopPropagation(); ov.remove(); await handleLessonAct(el); return; }
    const b = e.target.closest("[data-mact]"); if (!b) return;
    try {
      const k = b.dataset.mact;
      if (k === "done") { await markCustomDone(b.dataset.id); draw(); }
      else if (k === "undone") { if (await ask("Oznaczyć to zadanie jako NIE zrobione?", "Tak, cofnij")) { await B.del("results", b.dataset.id); delete S.data.results[b.dataset.id]; toast("Cofnięto"); draw(); } }
      else if (k === "del") { if (await ask("Usunąć to zadanie?", "Usuń")) { await delDoc("assignments", b.dataset.id); draw(); } }
      else if (k === "edit") { ov.remove(); studentForm(s.id); }
      else if (k === "board") { ov.remove(); S.view = { type: "board", sid: s.id }; render(); window.scrollTo(0, 0); }
      else if (k === "preview") { ov.remove(); previewAs(s.id); }
      else if (k === "login") { ov.remove(); loginModal(s); }
      else if (k === "linkAcc") { const o = S.data.students[ov.querySelector("#linkTo").value]; if (!o || !o.uid) return; if (!await ask(`Połączyć ${s.name} z kontem ${o.name} (${o.loginEmail})? Po zalogowaniu będzie można przełączać się między ich profilami.`, "Połącz")) return;
        const u = await B.get("users", o.uid).catch(() => null) || { role: "student", studentId: o.id, name: o.name, email: o.loginEmail };
        const ids = [...new Set([...(u.studentIds || [u.studentId || o.id]), s.id])], names = { ...(u.names || {}), [o.id]: o.name, [s.id]: s.name };
        for (const id of ids) names[id] = (S.data.students[id] || {}).name || names[id];
        await B.set("users", o.uid, { ...u, studentIds: ids, names }); await B.update("students", s.id, { loginEmail: o.loginEmail, uid: o.uid }); Object.assign(s, { loginEmail: o.loginEmail, uid: o.uid });
        toast("Połączono – wspólne konto"); draw(); }
      else if (k === "unlinkAcc") { if (!await ask(`Odłączyć ${s.name} od wspólnego konta? Ten profil zniknie z przełącznika.`, "Odłącz")) return;
        const u = await B.get("users", s.uid).catch(() => null);
        if (u) { const ids = (u.studentIds || [u.studentId]).filter(x => x !== s.id), names = { ...(u.names || {}) }; delete names[s.id]; await B.set("users", s.uid, { ...u, studentIds: ids, studentId: ids.includes(u.studentId) ? u.studentId : ids[0], names }); }
        await B.update("students", s.id, { loginEmail: "", uid: "" }); Object.assign(s, { loginEmail: "", uid: "" }); toast("Odłączono"); draw(); }
      else if (k === "newLesson") { ov.remove(); lessonForm(null, { sid: s.id }); }
      else if (k === "endDate") { ov.remove(); endDateForm(s.id); }
      else if (k === "newPayment") { ov.remove(); paymentForm(s.id); }
      else if (k === "newCharge") { ov.remove(); chargeForm(s.id); }
      else if (k === "hidePay") { const v = !s.hidePay; await B.update("students", s.id, { hidePay: v }); s.hidePay = v; toast(v ? "Uczeń nie widzi już płatności" : "Uczeń znowu widzi płatności"); draw(); }
      else if (k === "delPay") { if (await ask("Usunąć ten wpis?", "Usuń")) { await delDoc("payments", b.dataset.id); draw(); } }
    } catch (err) { toast(errMsg(err)); }
  });
  document.body.appendChild(ov); draw();
}
async function handleLessonAct(el) {
  const act = el.dataset.act, id = el.dataset.id;
  if (act === "editLesson") lessonForm(id);
  else if (act === "moveLesson") moveForm(id);
  else if (act === "setStatus") { const st = el.dataset.s; const d = { status: st, updatedAt: new Date().toISOString() }; if (st !== "done") d.autoDone = false; await patchDoc("lessons", id, d); toast(st === "done" ? "Oznaczono jako odbytą" : st === "cancelled" ? "Lekcja odwołana – nie liczy się do płatności" : "Zapisano"); render(); }
}

/* ---------- Płatności: formularze ---------- */
function paymentForm(sid, amt, note) {
  if (!activeStudents().length) { toast("Najpierw dodaj ucznia."); return; }
  const def = amt != null ? amt : (sid && balFor(sid).bal > 0 ? balFor(sid).bal : "");
  openModal({
    title: "Nowa wpłata", submit: "Dodaj wpłatę", body: `
  <label class="f">Uczeń<select name="studentId" required>${sid ? "" : `<option value="">Wybierz ucznia…</option>`}${studentOpts(sid)}</select></label>
  <div class="frow"><label class="f">Kwota (zł)<input name="amount" type="number" min="0" step="0.01" inputmode="decimal" required value="${esc(def)}"></label><label class="f">Data<input name="date" type="date" required value="${today()}"></label><label class="f">Forma<select name="method">${opts({ przelew: "przelew", gotówka: "gotówka", BLIK: "BLIK" }, "przelew")}</select></label></div>
  <label class="f">Notatka<input name="note" placeholder="np. za listopad" value="${esc(note || "")}"></label>`,
    onSubmit: async fd => {
      const s = String(fd.get("studentId") || ""); const amount = num(fd.get("amount"));
      if (!s) { toast("Wybierz ucznia."); return false; } if (!(amount > 0)) { toast("Wpisz kwotę większą od zera."); return false; }
      await putDoc("payments", rid(), { studentId: s, amount, date: String(fd.get("date")), method: String(fd.get("method")), note: String(fd.get("note") || "").trim(), createdAt: new Date().toISOString() });
      toast("Wpłata dodana"); return true;
    }
  });
}
function chargeForm(sid) {
  openModal({
    title: "Zaległa płatność", submit: "Dodaj zaległość", body: `
  <p class="small muted">Dla nieopłaconych lekcji, których nie ma w kalendarzu. Kwota doliczy się do salda ucznia, a gdy zapłaci, dodaj zwykłą wpłatę.</p>
  <label class="f">Uczeń<select name="studentId" required>${sid ? "" : `<option value="">Wybierz ucznia…</option>`}${studentOpts(sid)}</select></label>
  <div class="frow"><label class="f">Liczba lekcji<input name="count" type="number" min="0" step="1" inputmode="numeric" placeholder="np. 4" data-ccount></label><label class="f">Kwota (zł)<input name="amount" type="number" min="0" step="0.01" inputmode="decimal" required data-camt></label></div>
  <div class="frow"><label class="f">Data<input name="date" type="date" required value="${today()}"></label><label class="f">Opis<input name="note" placeholder="np. 4 lekcje do 26.10"></label></div>`,
    onMount: f => { const ss = f.querySelector("[name=studentId]"), cn = f.querySelector("[data-ccount]"), am = f.querySelector("[data-camt]"); const calc = () => { const s = S.data.students[ss.value]; if (s && cn.value) am.value = num(cn.value) * rateFor(s); }; cn.addEventListener("input", calc); ss.addEventListener("change", calc); },
    onSubmit: async fd => {
      const s = String(fd.get("studentId") || ""); const amount = num(fd.get("amount")); const cnt = num(fd.get("count"));
      if (!s) { toast("Wybierz ucznia."); return false; } if (!(amount > 0)) { toast("Wpisz kwotę."); return false; }
      const note = String(fd.get("note") || "").trim() || (cnt ? `${cnt} ${plural(cnt, "lekcja", "lekcje", "lekcji")} do ${fmtDate(String(fd.get("date")))}` : "zaległość");
      await putDoc("payments", rid(), { kind: "charge", studentId: s, amount, count: cnt || null, date: String(fd.get("date")), note, createdAt: new Date().toISOString() });
      toast("Zaległość doliczona"); return true;
    }
  });
}

/* ---------- Rozliczenie z góry ---------- */
function upfront(ym) {
  const start = ym + "-01"; const [y, m] = ym.split("-").map(Number); const next = iso(new Date(y, m, 1));
  const L = lessonsArr().filter(l => l.status === "planned" || l.status === "done");
  const sum = a => Math.round(a.reduce((s, l) => s + (Number(l.price) || 0), 0) * 100) / 100;
  return activeStudents().map(s => {
    const mine = L.filter(l => l.studentId === s.id);
    const inM = mine.filter(l => l.date >= start && l.date < next).sort(byDT);
    const monthSum = sum(inM); const doneM = sum(inM.filter(l => effStatus(l) === "done")); const before = sum(mine.filter(l => effStatus(l) === "planned" && l.date < start));
    const adj = Math.round((balFor(s.id).bal - doneM + before) * 100) / 100;
    const order = subjectsOf(s).map(x => x.subject);
    const bySubj = [...new Set(inM.map(l => lessonSubj(l)))].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map(k => { const ls = inM.filter(l => lessonSubj(l) === k); return { subject: k, ls, sum: sum(ls) }; });
    return { id: s.id, s, inM, bySubj, monthSum, adj, pay: Math.round((monthSum + adj) * 100) / 100 };
  }).filter(r => r.inM.length || Math.abs(r.adj) > 0.004);
}
function upMsg(r, ym) {
  const [y, m] = ym.split("-").map(Number); const ml = monthLabel(ym); const n = r.inM.length;
  const toKid = S.upTo === "uczen"; const st = settings(); const c = st.contact || {};
  const subs = [...new Set((r.inM.length ? r.inM.map(l => lessonSubj(l)) : subjectsOf(r.s).map(x => x.subject)))].map(k => ({ mat: "matematyki", ang: "angielskiego" })[k]).filter(Boolean).join(" i ");
  let t = toKid ? `Cześć ${r.s.name}!\n\n` : `Dzień dobry!\n\n`;
  t += `Przesyłam rozliczenie korepetycji${subs ? " z " + subs : ""} za ${ml}${toKid ? "" : ` (${r.s.name})`}:\n`;
  if (r.bySubj.length > 1) { for (const g of r.bySubj) { const k = g.ls.length; const pr = [...new Set(g.ls.map(l => Number(l.price) || 0))]; t += `• ${SUBJ[g.subject] || ""}: ${k} ${plural(k, "lekcja", "lekcje", "lekcji")} (${g.ls.map(l => parseD(l.date).getDate()).join(", ")} ${MONG[m - 1]})${pr.length === 1 ? ` × ${zl(pr[0])}` : ""} – ${zl(g.sum)}\n`; } }
  else { const pr = [...new Set(r.inM.map(l => Number(l.price) || 0))]; t += `• ${n} ${plural(n, "lekcja", "lekcje", "lekcji")}${n ? ` (${r.inM.map(l => parseD(l.date).getDate()).join(", ")} ${MONG[m - 1]})` : ""}${n > 1 && pr.length === 1 ? ` × ${zl(pr[0])}` : ""} – ${zl(r.monthSum)}\n`; }
  if (r.adj > 0.004) t += `• zaległość z poprzednich zajęć – ${zl(r.adj)}\n`; else if (r.adj < -0.004) t += `• nadpłata do odjęcia – ${zl(-r.adj)}\n`;
  if (r.pay <= 0) t += `\nZa ten miesiąc nic nie trzeba dopłacać, wszystko jest już opłacone.`;
  else {
    t += `\nDo zapłaty: ${zl(r.pay)}.`;
    const b = st.bank || {};
    if (b.account) { const title = (st.titleTpl || "Korepetycje – {imie} – {miesiac}").replace(/\{imie\}/g, r.s.name).replace(/\{miesiac\}/g, ml); t += `\n\nDane do przelewu:\n${b.recipient ? b.recipient + "\n" : ""}${b.account}\nTytuł: ${title}`; }
  }
  t += `\n\nWszystkie lekcje i płatności widać też w aplikacji: ${APP_URL}`;
  const sig = (c.name || "").trim().split(/\s+/)[0];
  t += `\n\n${toKid ? "Do zobaczenia na zajęciach!" : "Dziękuję i pozdrawiam"}${sig ? "\n" + sig : ""}`;
  return t;
}
function renderWplaty() {
  const P = Object.values(S.data.payments).filter(p => !isCharge(p)).sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || "").localeCompare(a.createdAt || ""));
  const n = S.wplN || 40; const sum = P.reduce((a, p) => a + (Number(p.amount) || 0), 0);
  return `<p><button class="btn sm ghost" data-act="tab" data-k="platnosci">← Płatności</button></p><div class="head"><div><p class="eyebrow">${P.length} ${plural(P.length, "wpłata", "wpłaty", "wpłat")} · razem ${zl(sum)}</p><h1>Ostatnie wpłaty</h1></div><div class="acts"><button class="btn primary" data-act="newPayment">+ Wpłata</button></div></div>
  ${P.length ? `<div class="list">${P.slice(0, n).map(p => `<div class="row"><span class="grow"><b>${esc(sName(p.studentId))} · ${zl(Number(p.amount) || 0)}</b><span class="small muted">${esc(fmtDate(p.date))}${p.method ? " · " + esc(p.method) : ""}${p.note ? " · " + esc(p.note) : ""}</span></span><button class="btn sm ghost" data-act="delPay" data-id="${p.id}">usuń</button></div>`).join("")}</div>${P.length > n ? `<p><button class="btn sm" data-act="morePay">Pokaż więcej</button></p>` : ""}` : emptyP("Brak wpłat.")}`;
}
function renderZgory() {
  if (!S.upMonth) { const d = new Date(); const nx = new Date(d.getFullYear(), d.getMonth() + (d.getDate() > 20 ? 1 : 0), 1); S.upMonth = `${nx.getFullYear()}-${pad(nx.getMonth() + 1)}`; }
  const ym = S.upMonth; const allRows = upfront(ym), rows = allRows.filter(r => !r.s.extBilling); const total = rows.reduce((s, r) => s + Math.max(0, r.pay), 0);
  const months = (() => { const d0 = new Date(); const out = []; for (let i = -6; i <= 12; i++) { const d = new Date(d0.getFullYear(), d0.getMonth() + i, 1); out.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`); } if (!out.includes(ym)) out.push(ym); return out.sort(); })();
  const adjCell = a => a > 0.004 ? `<span style="color:var(--bad)">+${zl(a)} zaległość</span>` : a < -0.004 ? `<span style="color:var(--ok)">−${zl(-a)} nadpłata</span>` : "—";
  return `<p><button class="btn sm ghost" data-act="tab" data-k="platnosci">← Płatności</button></p><div class="head"><div><p class="eyebrow">Rozliczenie z góry</p><h1>${esc(monthLabel(ym))}</h1></div><div class="acts"><div class="seg" role="group" aria-label="Wiadomość do"><button data-act="upTo" data-v="rodzic" aria-pressed="${S.upTo !== "uczen"}">Do rodzica</button><button data-act="upTo" data-v="uczen" aria-pressed="${S.upTo === "uczen"}">Do ucznia</button></div><button class="btn sm" data-act="upMove" data-d="-1" aria-label="Poprzedni miesiąc">‹</button><select id="upmonth" style="width:auto">${months.map(k => `<option value="${k}" ${k === ym ? "selected" : ""}>${esc(monthLabel(k))}</option>`).join("")}</select><button class="btn sm" data-act="upMove" data-d="1" aria-label="Następny miesiąc">›</button><button class="btn sm mustard" data-act="toSkarbonka">🐷 Wyślij do Skarbonki</button></div></div>
  <div class="stats"><div class="stat" style="background:#eef7f1"><span class="small muted">Prognoza zarobków w miesiącu</span><b>${zl(allRows.reduce((s, r) => s + r.monthSum, 0))}</b><span class="small muted">wszystkie zaplanowane lekcje, jeśli każdy zapłaci (bez zaległości i nadpłat)</span></div><div class="stat"><span class="small muted">Razem do zebrania</span><b>${zl(total)}</b><span class="small muted">${rows.filter(r => r.pay > 0).length} ${plural(rows.filter(r => r.pay > 0).length, "uczeń", "uczniów", "uczniów")}</span></div><div class="stat"><span class="small muted">Zaplanowane lekcje w miesiącu</span><b>${rows.reduce((s, r) => s + r.inM.length, 0)}</b><span class="small muted">bez odwołanych</span></div></div>
  ${panel("Ile komu policzyć", rows.length ? `<div class="tablewrap"><table><thead><tr><th>Uczeń</th><th>Lekcje</th><th>Za miesiąc</th><th>Saldo</th><th>Do zapłaty</th><th></th></tr></thead><tbody>${rows.map(r => `<tr><td><button class="link" type="button" data-act="stOpen" data-id="${r.id}">${esc(r.s.name)}</button></td><td style="white-space:normal">${r.bySubj.map(g => `<div>${r.bySubj.length > 1 ? esc(SUBJ[g.subject]) + ": " : ""}${g.ls.length} <span class="small muted">(${g.ls.map(l => parseD(l.date).getDate()).join(", ")})</span></div>`).join("") || "0"}</td><td>${zl(r.monthSum)}</td><td>${adjCell(r.adj)}</td><td><b>${r.pay > 0 ? zl(r.pay) : "0 zł"}</b></td><td><div class="acts" style="flex-wrap:nowrap"><button class="btn sm" data-act="copyMsg" data-id="${r.id}">Wiadomość</button>${r.pay > 0 ? `<button class="btn sm ghost" data-act="newPayment" data-sid="${r.id}" data-amt="${r.pay}" data-note="za ${esc(monthLabel(ym))}">+ Wpłata</button>` : ""}</div></td></tr>`).join("")}</tbody></table></div>` : emptyP(`Brak zaplanowanych lekcji na ${esc(monthLabel(ym))}.`), "Za miesiąc to wszystkie zaplanowane lekcje w tym miesiącu po ich cenie. Saldo dolicza zaległości i odejmuje nadpłaty. Odwołana albo przełożona lekcja sama zmniejszy kwotę.")}`;
}
function seriesModal(s, redraw) {
  const ARK = Object.fromEntries((window.PE_ARKUSZE || []).map(x => [x.id, x.title])); const ttl = t => ARK[t.id] || t.title || "";
  const T = Object.values(S.data.tests); const num = t => { const m = ttl(t).match(/^(?:Fiszki|Czytanka) (\d+)/) || ttl(t).match(/^(?:Matura próbna|Próbna CKE)( \d+)? –/) || (/^(ang-slow|ang-wyp|mat-karta)-/.test(t.id) && ttl(t).match(/^(\d+)\. /)); return m ? +(m[1] || 1) : 0; };
  const MP = (subj, L, sl) => t => t.subject === subj && t.level === L && /^(Matura próbna|Próbna CKE|Egzamin ósmoklasisty|Próbny egzamin ósmoklasisty)/.test(ttl(t)) && /słuchanie/.test(ttl(t)) === sl;
  const dkey = id => { let m = String(id).match(/-p(\d{4})/); if (m) return +m[1]; m = String(id).match(/-(\d{4})-(\d{2})/); return m ? (+m[1] % 100) * 100 + +m[2] : 0; };
  const matList = (subj, L, sl) => { const main = T.filter(MP(subj, L, false)).sort((a, b) => dkey(a.id) - dkey(b.id)); const pos = Object.fromEntries(main.map((t, i) => [t.id, i + 1])); const m = {};
    if (!sl) main.forEach((t, i) => { m[i + 1] = t; }); else T.filter(MP(subj, L, true)).forEach(t => { const n = pos[t.id.replace(/-s$/, "")]; if (n) m[n] = t; }); return m; };
  const GR = [["fPP", "Fiszki – podstawa", t => t.kind === "fiszki" && t.level === "PP" && /^ang-fiszki-pp-/.test(t.id)], ["fPR", "Fiszki – rozszerzenie", t => t.kind === "fiszki" && t.level === "PR" && /^ang-fiszki-pr-/.test(t.id)],
    ...["A2", "B1", "B2", "B2+", "C1"].map(L => ["c" + L, "Czytanki " + L, t => t.level === L && /^Czytanka \d+/.test(ttl(t))]),
    ["mE8", "Egzaminy ósmoklasisty – matematyka", ["mat", "E8", false]], ["mPP", "Matury – matematyka PP", ["mat", "PP", false]], ["aPP", "Matury – angielski PP", ["ang", "PP", false]], ["aPPs", "Matury – angielski PP, słuchanie", ["ang", "PP", true]], ["aPR", "Matury – angielski PR", ["ang", "PR", false]], ["aPRs", "Matury – angielski PR, słuchanie", ["ang", "PR", true]],
    ["zS", "Angielski – słownictwo (działy CKE)", t => /^ang-slow-\d/.test(t.id)], ["zW", "Angielski – wypracowania (działy CKE)", t => /^ang-wyp-\d/.test(t.id)]];
  const list = f => { if (Array.isArray(f)) return matList(...f); const m = {}; T.filter(f).forEach(t => { const n = num(t); if (n && !m[n]) m[n] = t; }); return m; };
  const G = GR.map(([k, l, f]) => ({ k, l, m: list(f) })).filter(g => Object.keys(g.m).length);
  const maxN = Math.max(...G.map(g => Math.max(...Object.keys(g.m).map(Number))));
  const ov = document.createElement("div"); ov.className = "ov";
  ov.innerHTML = `<div class="modal" role="dialog" aria-label="Seria zadań"><header><h2>Seria – ${esc(s.name)}</h2></header><form class="mb" data-sf>
  ${[["Fiszki", /^f/], ["Czytanki", /^c/], ["Matury (maj–sierpień i próbne CKE, od najstarszej)", /^[ma]P/], ["Egzamin ósmoklasisty (arkusze CKE i próbne CKE, od najstarszego)", /^mE/], ["Z Twoich formularzy Google (po kolei, dział po dziale)", /^z/]].map(([h, re]) => { const gs = G.filter(g => re.test(g.k)); return gs.length ? `<div style="display:grid;gap:6px"><b class="small">${h}</b><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px 14px">${gs.map(g => `<label class="small" style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="checkbox" name="${g.k}" style="width:18px;height:18px;flex:none;padding:0;accent-color:var(--accent)"><span>${esc(g.l.replace(/^(Fiszki|Czytanki|Matury) – |^Czytanki /, ""))} <span class="muted">(${Object.keys(g.m).length})</span></span></label>`).join("")}</div></div>` : ""; }).join("")}
  <div class="frow"><label class="f">Od nr<input type="number" name="start" min="1" max="${maxN}" value="1"></label><label class="f">Do nr<input type="number" name="end" min="1" max="${maxN}" value="${maxN}"></label><label class="f">Co ile dni<input type="number" name="every" min="1" max="60" value="10"></label><label class="f">Pierwszy termin<input type="date" name="first" value="${addDays(today(), 10)}"></label></div>
  <p class="small muted" style="margin:0">Pozycje z tym samym numerem (np. fiszki 3 i czytanka 3, albo arkusz i jego słuchanie) mają ten sam termin. Matury idą od najstarszej, razem z próbnymi CKE z grudnia i marca. Uczeń widzi od razu wszystkie, ułożone po terminach. To, co już było zadane, jest pomijane bez zostawiania przerw w terminach.</p>
  <div data-dupw class="notice warn" hidden></div><label class="small" data-dupopt hidden style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="redo" style="width:18px;height:18px;flex:none;padding:0">zadaj też powtórnie to, co już było zadane</label>
  <div data-prev class="small" style="max-height:220px;overflow:auto;border:1px dashed var(--line);border-radius:10px;padding:8px 10px"></div></form>
  <footer><button class="btn" data-x type="button">Anuluj</button><button class="btn primary" data-go type="button">Zadaj serię</button></footer></div>`;
  document.body.appendChild(ov);
  const form = ov.querySelector("[data-sf]");
  const plan = () => { const f = new FormData(form); const sel = G.filter(g => f.get(g.k)); const st = +f.get("start") || 1, en = +f.get("end") || maxN, ev = +f.get("every") || 10, first = f.get("first") || today(); const out = []; const redo = !!f.get("redo"); let k = 0;
    for (let n = st; n <= en; n++) { const row = [];
      for (const g of sel) { const t = g.m[n]; if (!t) continue; const had = Object.values(S.data.assignments).some(a => a.studentId === s.id && a.testId === t.id); row.push({ t, had }); }
      if (!row.length) continue;
      if (!redo && row.every(x => x.had)) { row.forEach(x => out.push({ ...x, due: "", from: "" })); continue; } // wszystko już zadane – bez dziury w terminach
      const due = addDays(first, k * ev), from = k ? addDays(first, (k - 1) * ev) : ""; k++;
      row.forEach(x => out.push({ ...x, due, from })); } return out; };
  const prev = () => { const P = plan(), D = P.filter(x => x.had), redo = new FormData(form).get("redo"), N = redo ? P.length : P.length - D.length;
    const w = ov.querySelector("[data-dupw]"); w.hidden = !D.length; ov.querySelector("[data-dupopt]").hidden = !D.length;
    w.innerHTML = D.length ? `⚠️ <b>${D.length} ${plural(D.length, "pozycja była już zadana", "pozycje były już zadane", "pozycji było już zadanych")}</b>: ${esc(D.slice(0, 6).map(x => (/^(Matura|Próbna|Słuchanie)/.test(x.t.title) ? x.t.title.replace(/ \(.*\)$/, "") : x.t.title.replace(/:.*/, "").replace(/ \(.*/, "") + (x.t.kind === "fiszki" ? " " + (x.t.level === "PP" ? "podst." : "rozsz.") : " " + x.t.level))).join(", "))}${D.length > 6 ? "…" : ""}. ${redo ? "Zostaną zadane jeszcze raz." : (D.length === 1 ? "Pominę ją" : "Pominę je") + " – reszta zostanie dodana bez dubli."}` : "";
    ov.querySelector("[data-prev]").innerHTML = P.length ? P.map(x => `<div${x.had && !redo ? ' class="muted"' : ""}>${x.due && !(x.had && !redo) ? fmtDate(x.due) : "—"} – ${esc(x.t.title)}${x.t.adminTitle && x.t.adminTitle !== x.t.title ? ` <span class="muted">(${esc(x.t.adminTitle.replace(/ \(.*\)$/, ""))})</span>` : ""}${x.had ? ` <span class="chip warn">${redo ? "już zadane – zadam ponownie" : "już zadane – pominę"}</span>` : ""}</div>`).join("") : "Zaznacz, co ma być w serii.";
    ov.querySelector("[data-go]").textContent = N ? `Zadaj serię (${N})` : "Zadaj serię"; };
  form.addEventListener("input", prev); prev();
  ov.addEventListener("click", async e => {
    if (e.target === ov || e.target.closest("[data-x]")) { ov.remove(); return; }
    const go = e.target.closest("[data-go]"); if (!go) return;
    const P = new FormData(form).get("redo") ? plan() : plan().filter(x => !x.had); if (!P.length) { toast("Wszystko z tej serii już było zadane."); return; }
    go.disabled = true; go.textContent = "Zapisuję…";
    try { for (const x of P) { const tt = x.t; if (tt._local) { await B.set("tests", tt.id, tt._pub || pubTest(tt)); tt._local = false; } const id = rid(); const a = { studentId: s.id, testId: tt.id, due: x.due, createdAt: new Date().toISOString() }; await B.set("assignments", id, a); S.data.assignments[id] = { id, ...a }; }
      ov.remove(); toast(`Zadano ${P.length} ${plural(P.length, "pozycję", "pozycje", "pozycji")}.`); redraw && redraw(); }
    catch (err) { go.disabled = false; go.textContent = "Zadaj serię"; toast("Nie udało się zapisać: " + (err.message || err)); }
  });
}
function msgModal(text, title) {
  openModal({ title, body: `<textarea rows="14" readonly style="font-size:14px">${esc(text)}</textarea>`, foot: `<button type="button" class="btn primary" data-copy>Kopiuj</button>`, onMount: f => f.querySelector("[data-copy]").addEventListener("click", () => { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast("Skopiowano – wklej w Messengerze albo SMS-ie"), () => { f.querySelector("textarea").select(); toast("Zaznaczone – skopiuj Ctrl+C"); }); }) });
}

/* ---------- Ustawienia: kontakt i przelew ---------- */
function contactPanelHtml() {
  const st = settings(); const b = st.bank || {}, c = st.contact || {};
  return `<form class="panel" id="contactForm" style="display:grid;gap:12px"><h2>Kontakt i dane do przelewu</h2><p class="small muted">Uczniowie widzą je w swojej aplikacji, a wiadomości z rozliczeniem biorą z nich numer konta.</p>
  <div class="frow"><label class="f">Imię i nazwisko<input name="cname" value="${esc(c.name || "")}"></label><label class="f">Telefon<input name="cphone" value="${esc(c.phone || "")}"></label><label class="f">E-mail<input name="cemail" value="${esc(c.email || "")}"></label></div>
  <div class="frow"><label class="f">Odbiorca przelewu<input name="recipient" value="${esc(b.recipient || "")}"></label><label class="f">Bank<input name="bank" value="${esc(b.bank || "")}"></label></div>
  <label class="f">Numer konta<input name="account" value="${esc(b.account || "")}"></label>
  <label class="f">Tytuł przelewu<input name="titleTpl" value="${esc(st.titleTpl || "Korepetycje – {imie} – {miesiac}")}"><span class="small muted">{imie} i {miesiac} wstawią się same.</span></label>
  <div><button class="btn primary" type="submit">Zapisz</button></div></form>`;
}
async function saveContact(f) {
  const g = k => String(f.get(k) || "").trim();
  const d = { contact: { name: g("cname"), phone: g("cphone"), email: g("cemail") }, bank: { recipient: g("recipient"), bank: g("bank"), account: g("account") }, titleTpl: g("titleTpl") };
  await B.update("settings", "app", d); S.data.settings = { ...settings(), ...d }; toast("Zapisano");
}

/* ---------- obsługa akcji ---------- */
async function korepAct(act, el) {
  if (act === "newLesson") { lessonForm(null, { date: el.dataset.date, sid: el.dataset.sid, time: el.dataset.time }); return true; }
  if (act === "editLesson" || act === "moveLesson" || act === "setStatus") { await handleLessonAct(el); return true; }
  if (act === "newPayment") { paymentForm(el.dataset.sid || "", el.dataset.amt != null ? Number(el.dataset.amt) : undefined, el.dataset.note); return true; }
  if (act === "newCharge") { chargeForm(el.dataset.sid || ""); return true; }
  if (act === "newStudent") { studentForm(null); return true; }
  if (act === "tGrp") { S.tGrp = el.dataset.k; render(); return true; }
  if (act === "toggleArchZ") { S.showArchZ = !S.showArchZ; render(); return true; }
  if (act === "toggleArch") { S.showArch = !S.showArch; render(); return true; }
  if (act === "calMove") { const d = Number(el.dataset.d); S.calAnchor = S.calMode !== "month" ? addDays(S.calAnchor, 7 * d) : (() => { const a = parseD(S.calAnchor); return iso(new Date(a.getFullYear(), a.getMonth() + d, 1)); })(); render(); return true; }
  if (act === "cancelDay") {
    const d = el.dataset.date; const ls = lessonsArr().filter(l => l.date === d && l.status === "planned");
    if (!ls.length) return true;
    if (!(await ask(`Odwołać wszystkie zaplanowane lekcje w dniu ${longDate(d)}? (${ls.length}: ${ls.map(l => sName(l.studentId)).join(", ")}). Nie będą się liczyć do płatności. Cofniesz to przyciskiem „Cofnij”.`, "Odwołaj wszystkie"))) return true;
    const now = new Date().toISOString();
    for (const l of ls) await patchDoc("lessons", l.id, { status: "cancelled", autoDone: false, updatedAt: now, note: (l.note ? l.note + "\n" : "") + "Odwołana – dzień wolny" });
    toast(`Odwołano ${ls.length} ${plural(ls.length, "lekcję", "lekcje", "lekcji")}`); render(); return true;
  }
  if (act === "morePay") { S.wplN = (S.wplN || 40) + 40; render(); return true; }
  if (act === "calToday") { S.calAnchor = today(); render(); return true; }
  if (act === "calMode") { S.calMode = el.dataset.m; render(); return true; }
  if (act === "gotoWeek") { S.calAnchor = el.dataset.date; S.calMode = "grid"; render(); return true; }
  if (act === "upTo") { S.upTo = el.dataset.v; render(); return true; }
  if (act === "upMove") { const [y, m] = S.upMonth.split("-").map(Number); const d = new Date(y, m - 1 + Number(el.dataset.d), 1); S.upMonth = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; render(); return true; }
  if (act === "toSkarbonka") { const ym = S.upMonth, [y, m] = ym.split("-").map(Number), start = ym + "-01", next = iso(new Date(y, m, 1));
    const items = Object.values(S.data.students).map(s => { const ls = lessonsArr().filter(l => l.studentId === s.id && l.date >= start && l.date < next && (effStatus(l) === "done" || l.status === "planned" && l.date === today() && (l.time || "00:00").split(":").reduce((a, v, i) => a + (i ? +v : v * 60), 0) + (Number(l.duration) || 60) <= new Date().getHours() * 60 + new Date().getMinutes())); return { name: s.name, amount: Math.round(ls.reduce((a, l) => a + (Number(l.price) || 0), 0) * 100), lessons: ls.length, minutes: ls.reduce((a, l) => a + (Number(l.duration) || 60), 0) }; }).filter(x => x.lessons).sort((a, b) => a.name.localeCompare(b.name, "pl"));
    const text = "SKARBONKA:" + JSON.stringify({ v: 2, ym, items }); const tot = items.reduce((a, x) => a + x.amount, 0) / 100;
    openModal({ title: `Do Skarbonki: ${monthLabel(ym)}`, body: `<p class="small muted">Odbyte lekcje w tym miesiącu: ${items.reduce((a, x) => a + x.lessons, 0)} · zarobione ${zl(tot)}. Liczą się tylko lekcje, które już się odbyły (dzisiejsze po ich zakończeniu). Odwołane i przyszłe nie. Skopiuj i wklej w Skarbonce w zakładce Rozliczenie.</p><textarea rows="4" readonly style="font-size:12px">${esc(text)}</textarea>`, foot: `<button type="button" class="btn primary" data-copy>Kopiuj</button>`, onMount: f => f.querySelector("[data-copy]").addEventListener("click", () => { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast("Skopiowano – wklej w Skarbonce"), () => { f.querySelector("textarea").select(); toast("Zaznaczone – skopiuj Ctrl+C"); }); }) });
    return true; }
  if (act === "copyMsg") { const r = upfront(S.upMonth).find(x => x.id === el.dataset.id); if (r) msgModal(upMsg(r, S.upMonth), `Wiadomość: ${r.s.name}`); return true; }
  return false;
}

/* ---------------- render ---------------- */
/* zapamiętanie miejsca w adresie strony – po odświeżeniu wraca tam, gdzie byłaś */
/* Po odświeżeniu: wróć do tej samej zakładki, otwartego testu/wyniku, karty ucznia i miejsca na stronie. */
let LOC_DONE = false;
const SS = { get(k) { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch (e) { return null; } }, set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };
function viewDesc() {
  const v = S.view; if (!v) return null;
  if (v.type === "mat") return { k: "m", id: v.id, from: v.from };
  if (v.type === "note") return { k: "n", id: v.id };
  if (v.type === "test" && v.assignment && v.mode === "result" && v.who) return { k: "r", id: v.assignment.id };
  if (v.type === "test" && v.assignment) return { k: "a", id: v.assignment.id };
  if (v.type === "test" && v.mode === "key" && v.test) return { k: "t", id: v.test.id };
  return null;
}
function openView(d) {
  if (!d || !S.data) return false;
  if (d.k === "n") { S.view = { type: "note", id: d.id }; loadNotes().then(() => { if (S.view && S.view.type === "note") { const y = window.scrollY; render(); window.scrollTo(0, y); } }); return true; }
  if (d.k === "m" && S.data.materials && S.data.materials[d.id]) { S.view = { type: "mat", id: d.id, showKey: false, from: d.from || S.tab }; return true; }
  if (d.k === "t" && S.data.tests[d.id]) { const t = S.data.tests[d.id]; S.view = { type: "test", mode: "key", test: { id: d.id, ...t }, answers: Object.fromEntries(t.questions.map((q, n) => [n, q.c])) }; return true; }
  const a = S.data.assignments[d.id]; if (!a) return false; const t = testForAssign(a); if (!t) return false; const r = S.data.results[a.id];
  if (d.k === "r" && r) { const st = (S.data.students || {})[a.studentId]; S.view = { type: "test", mode: "result", test: t, assignment: a, answers: r.answers || {}, result: r, who: (st ? st.name : "") + " · oddane " + new Date(r.submittedAt).toLocaleDateString("pl-PL") }; return true; }
  if (r) { S.view = { type: "test", mode: "result", test: t, assignment: a, answers: r.answers || {}, result: r }; return true; }
  const dr = draftLoad(a.id); S.view = { type: "test", mode: "take", test: t, assignment: a, answers: dr.answers, draftAt: dr.at };
  IDB.get("draftph:" + a.id).then(ph => { if (ph && S.view && S.view.assignment === a && S.view.mode === "take" && !S.view.photos) { S.view.photos = ph; const y = window.scrollY; renderTest(); window.scrollTo(0, y); } });
  return true;
}
function restoreLoc() {
  if (LOC_DONE || !S.data) return; LOC_DONE = true;
  const nk = location.hash.match(/^#notekey=([\w-]{20,})$/);
  if (nk) { history.replaceState(null, "", location.pathname + "#notatki"); if (S.user.role === "admin") B.set("settings", "notes", { key: nk[1] }).then(() => { NOTES = null; NOTES_ERR = ""; toast("Notatki aktywowane ✓"); if (S.tab === "notatki") render(); }).catch(e => toast("Nie udało się aktywować notatek: " + (e.message || e))); }
  const st = SS.get("pe_loc") || {};
  if (S.user.role === "admin") loadLoc();
  if (st.uid === S.user.uid) { if (st.stab) S.stab = st.stab; if (st.view) openView(st.view); S.reopenStudent = st.modal || null; S.restoreAt = st.at || null; }
}
function afterRestoreRender() {
  if (S.reopenStudent && S.user.role === "admin" && S.data.students[S.reopenStudent]) { const sid = S.reopenStudent; S.reopenStudent = null; studentModal(S.data.students[sid]); }
  if (S.restoreAt) { const at = S.restoreAt; S.restoreAt = null; let user = false; const stop = () => { user = true; };
    ["wheel", "touchstart", "keydown", "mousedown"].forEach(ev => window.addEventListener(ev, stop, { once: true, passive: true }));
    const go = () => { if (user) return; const el = anchors()[at.i]; if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - at.off); };
    [0, 150, 500, 1200, 2500].forEach(ms => setTimeout(go, ms)); }
}
const anchors = () => [...document.querySelectorAll("#app .q, #app .panel, #app .row, #app tr, #app h2, #app h1")];
function anchorNow() { const L = anchors(); for (let i = 0; i < L.length; i++) { const r = L[i].getBoundingClientRect(); if (r.bottom > 60) return { i, off: Math.round(r.top) }; } return null; }
function saveState() { if (!LOC_DONE || !S.user) return; SS.set("pe_loc", { uid: S.user.uid, view: viewDesc(), stab: S.stab || null, modal: S.openStudent || null, at: window.scrollY > 30 ? anchorNow() : null }); }
let _scT = 0; window.addEventListener("scroll", () => { clearTimeout(_scT); _scT = setTimeout(saveState, 250); }, { passive: true });
window.addEventListener("pagehide", saveState);
function saveLoc() {
  saveState();
  if (!S.user || S.user.role !== "admin" || !LOC_DONE) return;
  let h = S.tab;
  if (S.view && S.view.type === "mat") h = "materialy/" + S.view.id;
  else if (S.tab === "platnosci" && S.selP) h += "/" + S.selP;
  else if (S.tab === "matematyka" && S.selM && S.selM !== "__all") h += "/" + S.selM;
  else if (S.tab === "maturzysci" && S.sel) h += "/" + S.sel;
  else if (S.tab === "kalendarz" && S.calAnchor) h += "/" + (S.calMode || "week") + "/" + S.calAnchor;
  else if (S.tab === "zgory" && S.upMonth) h += "/" + S.upMonth;
  try { if (location.hash !== "#" + h) history.replaceState(null, "", "#" + h); } catch (e) { }
}
function loadLoc() {
  const [tab, a, b] = decodeURIComponent(location.hash.slice(1)).split("/");
  if (!tab || !ADMIN_TABS.some(t => t[0] === tab)) return;
  S.tab = tab;
  if (tab === "materialy" && a && S.data.materials[a]) S.view = { type: "mat", id: a, showKey: false, from: "materialy" };
  else if (tab === "platnosci" && a) S.selP = a;
  else if (tab === "matematyka" && a) S.selM = a;
  else if (tab === "maturzysci" && a) S.sel = a;
  else if (tab === "kalendarz" && a && b) { S.calMode = a; S.calAnchor = b; }
  else if (tab === "zgory" && a) S.upMonth = a;
}
function render() {
  if (BD.unsub && !isBoardView()) boardStop();
  PAIDMEMO = {};
  if (!S.user) return renderLogin();
  if (S.user.role !== "admin") return renderStudent();
  saveLoc();
  if (S.view && S.view.type === "test") return renderTest();
  if (S.view && S.view.type === "mat") return renderMat();
  if (S.view && S.view.type === "note") return renderNote();
  if (S.view && S.view.type === "game") return renderGame();
  if (S.view && S.view.type === "board") { root.innerHTML = frame(renderBoard(S.view.sid)); return; }
  const t = S.tab;
  S.lastSub[groupOf(t)[0]] = t;
  const html = subNav() + (t === "dzis" ? renderDzis() : t === "kalendarz" ? renderKalendarz() : t === "wplaty" ? renderWplaty() : t === "zgory" ? renderZgory() : t === "zadania" ? renderZadania() : t === "testy" ? renderTesty() : t === "gry" ? renderGry() : t === "notatki" ? renderNotatki() : t === "sklep" ? renderSklep() : t === "uczniowie" ? renderUczniowie() : t === "ustawienia" ? renderUstawienia() : t === "matematyka" ? renderMatematyka() : t === "materialy" ? renderMaterialy() : t === "platnosci" ? renderPlatnosci() : renderMaturzysci());
  root.innerHTML = frame(html);
  applyFilter("testy"); applyFilter("mat"); applyFilter("ucz"); applyFilter("gry"); wireKind(root);
}

/* ---------------- gry (klasy 1–4) ---------------- */
const GRY = () => window.PE_GRY || { SETS: [], TYPES: [], mount() { } };
const gTypes = words => GRY().typesFor ? GRY().typesFor(words) : GRY().TYPES;
const gQA = words => !!(GRY().isQA && GRY().isQA(words));
const gameTypeLabel = t => t === "all" || !t ? "wszystkie gry – uczeń wybiera" : (((GRY().ALL_TYPES || GRY().TYPES).find(x => x[0] === t) || [])[1] || t);
let GAMES_OWN = null, GAMES_LOADING = false;
async function loadOwnGames() { if (GAMES_OWN || GAMES_LOADING) return; GAMES_LOADING = true; try { const d = await B.get("settings", "games").catch(() => null); GAMES_OWN = (d && d.sets) || {}; } finally { GAMES_LOADING = false; } if (S.tab === "gry" && !S.view) render(); }
const allGameSets = () => [...Object.values(GAMES_OWN || {}).sort((a, b) => (a.title || "").localeCompare(b.title || "", "pl")).map(x => ({ ...x, own: true })), ...GRY().SETS];
const gameSet = id => allGameSets().find(x => x.id === id);
const gameTitle = g => (g.grp ? g.grp + " · " : "") + g.title;
function gameThumb(g, i) {
  const bgs = ["linear-gradient(160deg,#4aa0ff,#1f5fc4)", "linear-gradient(160deg,#8b5cf6,#5b2fb0)", "linear-gradient(160deg,#7fd36b,#2f8f4a)", "linear-gradient(160deg,#ff8ac2,#ffb15c)", "linear-gradient(160deg,#2a2370,#140f3a)", "linear-gradient(160deg,#ffb84d,#f2711c)"];
  const cols = ["#e5484d", "#2f80ed", "#f2a900", "#27ae60", "#9b51e0", "#f2711c"];
  const em = g.words.slice(0, 6);
  const isE = p => p && !/^[A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż0-9 ]+$/.test(p);
  return `<div style="aspect-ratio:4/3;border-radius:12px;background:${bgs[i % bgs.length]};display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:12px;box-sizing:border-box">${em.map((w, k) => `<span style="background:${(k + i) % 3 === 1 ? "#fff" : cols[(k + i) % cols.length]};border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:${isE(w.pic) ? "30px" : "12px"};font-weight:800;color:${(k + i) % 3 === 1 ? "#5b2fb0" : "#fff"};box-shadow:0 3px 0 rgba(0,0,0,.18);overflow:hidden;text-align:center;padding:2px;line-height:1.1">${esc(isE(w.pic) ? w.pic : (w.pic || w.en))}</span>`).join("")}</div>`;
}
const GRY_GROUPS = [["", "Wszystkie"], ["own", "Twoje"], ["Klasa 1", "Klasa 1"], ["Klasa 2", "Klasa 2"], ["Klasa 3", "Klasa 3"], ["Klasa 4", "Klasa 4"], ["Bugs Team 1", "Bugs Team 1"], ["Bugs Team 2", "Bugs Team 2"], ["Bugs Team 3", "Bugs Team 3"], ["tem", "Tematy"]];
function renderGry() {
  if (!GAMES_OWN) loadOwnGames();
  const grp = S.gryGrp || "";
  const sets = allGameSets().filter(g => !grp || (grp === "own" ? g.own : grp === "tem" ? !g.own && !g.grp : g.grp === grp));
  const lvl = g => /^Klasa \d/.test(g.grp || "") ? "Kl. " + g.grp.slice(6) : g.grp === "Bugs Team 1" ? "Kl. 1" : g.grp === "Bugs Team 2" ? "Kl. 2" : g.grp === "Bugs Team 3" ? "Kl. 3" : g.own ? "Twój zestaw" : "Kl. 1–4";
  const card = (g, i) => `<div class="gcard" data-s-gry="${esc(norm((g.grp || "") + " " + g.title + " " + g.words.map(w => w.en + " " + w.pl + " " + (w.q || "")).join(" ")))}">
    <button class="gcard-b" data-act="gameOpen" data-set="${esc(g.id)}">${gameThumb(g, i)}<span class="gcard-t">${esc(g.title)}</span></button>
    <span class="small muted">${g.words.length} ${gQA(g.words) ? plural(g.words.length, "pytanie", "pytania", "pytań") + " · zdania" : plural(g.words.length, "słówko", "słówka", "słówek")}${g.grp ? " · " + esc(g.grp) : ""}</span>
    <span class="gcard-tags"><span>${esc(lvl(g))}</span><span>Angielski</span>${g.own ? `<button class="btn sm ghost" data-act="gameEdit" data-set="${esc(g.id)}">Edytuj</button><button class="btn sm ghost" data-act="gameDel" data-set="${esc(g.id)}">Usuń</button>` : ""}</span></div>`;
  return `<style>.ggrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:18px}.gcard{display:flex;flex-direction:column;gap:6px}.gcard-b{border:1px solid var(--line);background:#fff;border-radius:14px;padding:8px;cursor:pointer;text-align:left;display:flex;flex-direction:column;gap:8px;font-family:inherit;transition:box-shadow .15s,transform .15s}.gcard-b:hover{box-shadow:0 6px 18px rgba(60,30,120,.15);transform:translateY(-2px)}.gcard-t{font-size:17px;font-weight:700;color:var(--accent);line-height:1.25;padding:0 4px 4px}.gcard-tags{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.gcard-tags>span{border:1px solid var(--line);border-radius:6px;padding:2px 8px;font-size:13px}</style>
  <div class="head"><div><p class="eyebrow">Angielski dla klas 1–4</p><h1>Gry</h1></div><div class="acts"><button class="btn primary" data-act="gameNew">+ Nowy zestaw</button></div></div>
  ${searchBox("gry", "np. animals, kolory, food, safari")}
  <div class="acts" style="margin:0 0 14px">${GRY_GROUPS.map(([k, l]) => `<button class="btn sm ${grp === k ? "primary" : "ghost"}" data-act="gryGrp" data-k="${k}">${esc(l)}</button>`).join("")}</div>
  ${GAMES_OWN === null && grp === "own" ? '<p class="small muted">Wczytuję Twoje zestawy…</p>' : sets.length ? `<div class="ggrid">${sets.map(card).join("")}</div>` : `<p class="empty">${grp === "own" ? "Nie masz jeszcze własnych zestawów – kliknij „+ Nowy zestaw”." : "Brak zestawów."}</p>`}`;
}
function parseWords(txt) {
  return String(txt || "").split("\n").map(l => l.trim()).filter(Boolean).map(l => { const p = l.split(/\s*[|;\t]\s*|\s+[–-]\s+/).map(x => x.trim()); return { en: p[0] || "", pl: p[1] || "", pic: p[2] || "" }; }).filter(w => w.en);
}
function gameSetModal(g) {
  openModal({ title: g ? "Edytuj zestaw" : "Nowy zestaw słówek", submit: "Zapisz", body: `<label class="f">Nazwa<input name="title" required value="${esc(g ? g.title : "")}" placeholder="np. My classroom – moja klasa"></label>
  <label class="f">Słówka (jedno w linii: angielski | polski | emoji)<textarea name="words" rows="10" placeholder="cat | kot | 🐱&#10;dog | pies | 🐶&#10;window | okno | 🪟">${esc(g ? g.words.map(w => [w.en, w.pl, w.pic].filter((x, i) => x || i < 2).join(" | ")).join("\n") : "")}</textarea></label>
  <p class="small muted">Emoji dodasz z klawiatury telefonu albo skrótem Win + . (kropka) na komputerze. Bez emoji gra pokaże polskie słowo. Najlepiej 6–12 słówek.</p>`,
    onSubmit: async fd => { const title = String(fd.get("title") || "").trim(), words = parseWords(fd.get("words")); if (!title) { toast("Wpisz nazwę."); return false; } if (words.length < 4) { toast("Dodaj co najmniej 4 słówka."); return false; }
      const id = g ? g.id : "w-" + rid(); const sets = { ...(GAMES_OWN || {}), [id]: { id, title, words } }; await B.set("settings", "games", { sets }); GAMES_OWN = sets; toast("Zapisane"); render(); return true; } });
}
function gameTypeSelect(name = "gtype", words) { return `<label class="f">Gra<select name="${name}"><option value="all">Wszystkie gry – uczeń wybiera</option>${gTypes(words).map(([k, l, ic]) => `<option value="${k}">${ic} ${esc(l)}</option>`).join("")}</select></label>`; }
function gameGiveModal(g) {
  openModal({ title: `Zadaj grę: ${gameTitle(g)}`, submit: "Zadaj", body: `<label class="f">Uczeń<select name="sid" required><option value="">Wybierz ucznia…</option>${activeStudents().map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></label>
  <details><summary class="small" style="cursor:pointer">+ Zadaj też innym uczniom</summary><div style="display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:8px">${activeStudents().map(s => `<label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="sids" value="${s.id}">${esc(s.name)}</label>`).join("")}</div></details>
  ${gameTypeSelect("gtype", g.words)}
  <label class="f">Termin wykonania<input type="date" name="due" value="${weekAhead()}" data-due></label>
  <div class="acts"><span class="small muted">Termin:</span><button type="button" class="btn sm ghost" data-due-set="next">do następnej lekcji</button><button type="button" class="btn sm ghost" data-due-set="week">za tydzień</button><button type="button" class="btn sm ghost" data-due-set="none">bez terminu</button><span class="small muted" data-due-info></span></div>`,
    onMount: (f, ov) => wireDue(ov),
    onSubmit: async fd => { const sids = [...new Set([String(fd.get("sid") || ""), ...fd.getAll("sids")].filter(Boolean))]; if (!sids.length) { toast("Wybierz ucznia."); return false; }
      const gt = String(fd.get("gtype") || "all"), due = String(fd.get("due") || "");
      for (const sid of sids) { const id = rid(); const a = { studentId: sid, kind: "game", title: gameTitle(g), setId: g.id, gameType: gt, words: g.words, due, createdAt: new Date().toISOString() }; await B.set("assignments", id, a); S.data.assignments[id] = { id, ...a }; }
      toast(`Zadane: ${sids.map(sName).join(", ")}`); return true; } });
}
function gameLinkModal(g) {
  const link = gt => APP_URL + "#gra=" + GRY().enc({ t: gameTitle(g), g: gt, w: g.words.map(w => w.q ? [w.en, w.pl, w.pic, w.q, w.x] : [w.en, w.pl, w.pic]) });
  openModal({ title: `Link do gry: ${gameTitle(g)}`, body: `${gameTypeSelect("gtype", g.words)}<label class="f">Link (działa bez logowania)<textarea rows="3" readonly data-glink style="font-size:12px">${esc(link("all"))}</textarea></label><p class="small muted">Wyślij link uczniowi lub rodzicowi. Wynik z gry przez link nie zapisuje się w aplikacji – jeśli chcesz widzieć wynik, użyj „Zadaj”.</p>`,
    foot: `<button type="button" class="btn primary" data-gcopy>Kopiuj link</button>`,
    onMount: f => { const ta = f.querySelector("[data-glink]"), sel = f.querySelector("[name=gtype]"); sel.addEventListener("change", () => { ta.value = link(sel.value); }); f.querySelector("[data-gcopy]").addEventListener("click", () => { (navigator.clipboard ? navigator.clipboard.writeText(ta.value) : Promise.reject()).then(() => toast("Skopiowano link"), () => { ta.select(); toast("Zaznaczone – skopiuj Ctrl+C"); }); }); } });
}
function gameMenu(title, words) { return `<div class="head"><div>${S.user ? `<button class="btn sm ghost" data-act="${S.pubGame ? "" : "back"}" style="justify-self:start">← Wróć</button>` : ""}<p class="eyebrow">Wybierz grę</p><h1>${esc(title || "Gry")}</h1></div></div>
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px">${gTypes(words).map(([k, l, ic]) => `<button class="panel" data-act="gamePick" data-type="${k}" style="cursor:pointer;text-align:center;font-size:18px;font-weight:700;border:2px solid var(--line)"><span style="font-size:44px;display:block">${ic}</span>${esc(l)}</button>`).join("")}</div>`; }
function renderGame() {
  const v = S.view; const type = v.gameType && v.gameType !== "all" ? v.gameType : v.pick;
  if (!type) { root.innerHTML = frame(gameMenu(v.title, v.words)); return; }
  const g = v.setId && S.user.role === "admin" ? gameSet(v.setId) : null;
  root.innerHTML = frame(`${g ? `<div class="acts" style="margin:0 0 12px"><button class="btn sm ghost" data-act="back">← Wszystkie gry</button><span class="grow"></span><button class="btn sm mustard" data-act="gameGive" data-set="${esc(g.id)}">Zadaj uczniowi</button><button class="btn sm" data-act="gameLink" data-set="${esc(g.id)}">Link</button>${g.own ? `<button class="btn sm ghost" data-act="gameEdit" data-set="${esc(g.id)}">Edytuj słówka</button>` : ""}</div>` : ""}<div id="gameBox"></div>`);
  GRY().mount(document.getElementById("gameBox"), { words: v.words, type, title: v.title, switchable: S.user.role === "admin" || v.gameType === "all",
    onExit: () => { if (v.gameType === "all" && v.pick) { v.pick = null; render(); } else { S.view = null; render(); } },
    onDone: async res => {
      if (v.aid && S.user.role !== "admin" && !S.preview && !resultFor(v.aid)) {
        const r = { assignmentId: v.aid, studentId: S.user.studentId, kind: "game", gameType: type, score: res.score, max: res.max, note: res.note || "", doneAt: new Date().toISOString(), by: "student" };
        try { await B.set("results", v.aid, r); S.data.results[v.aid] = r; toast("Super! Wynik zapisany ⭐"); } catch (e) { toast(errMsg(e)); }
      }
      S.view = null; render();
    } });
}
function renderPublicGame() {
  const d = S.pubGame; const words = (d.w || []).map(([en, pl, pic, q, x]) => q ? { en, pl, pic, q, x: x || [] } : { en, pl, pic }); const type = d.g && d.g !== "all" ? d.g : S.pubPick;
  const top = `<header class="top"><div class="wrap topin solo"><span class="brand"><span class="dot"></span>PEWNY EGZAMIN</span></div></header>`;
  if (!type) { root.innerHTML = `${top}<main class="wrap">${gameMenu(d.t, words)}</main>`; root.querySelectorAll("[data-act=gamePick]").forEach(b => b.onclick = () => { S.pubPick = b.dataset.type; renderPublicGame(); }); return; }
  root.innerHTML = `${top}<main class="wrap"><div id="gameBox"></div></main>`;
  GRY().mount(document.getElementById("gameBox"), { words, type, title: d.t, switchable: !d.g || d.g === "all", onExit: d.g && d.g !== "all" ? null : () => { S.pubPick = null; renderPublicGame(); }, onDone: d.g && d.g !== "all" ? null : () => { S.pubPick = null; renderPublicGame(); } });
}
function gameAct(act, el) {
  if (act === "gryGrp") { S.gryGrp = el.dataset.k; render(); return true; }
  if (act === "gameOpen") { const g = gameSet(el.dataset.set); if (g) { S.view = { type: "game", title: gameTitle(g), words: g.words, gameType: gTypes(g.words)[0][0], setId: g.id }; render(); window.scrollTo(0, 0); } return true; }
  if (act === "gamePlay") { const g = gameSet(el.dataset.set); if (g) { S.view = { type: "game", title: gameTitle(g), words: g.words, gameType: el.dataset.type }; render(); window.scrollTo(0, 0); } return true; }
  if (act === "gamePick") { if (S.view && S.view.type === "game") { S.view.pick = el.dataset.type; render(); } return true; }
  if (act === "gameGive") { const g = gameSet(el.dataset.set); if (g) gameGiveModal(g); return true; }
  if (act === "gameLink") { const g = gameSet(el.dataset.set); if (g) gameLinkModal(g); return true; }
  if (act === "gameNew") { gameSetModal(null); return true; }
  if (act === "gameEdit") { const g = gameSet(el.dataset.set); if (g) gameSetModal(g); return true; }
  if (act === "gameDel") { const g = gameSet(el.dataset.set); if (!g) return true; ask(`Usunąć zestaw „${g.title}”? Zadane już gry u uczniów zostaną.`, "Usuń").then(async ok => { if (!ok) return; const sets = { ...GAMES_OWN }; delete sets[g.id]; await B.set("settings", "games", { sets }); GAMES_OWN = sets; toast("Usunięto"); render(); }); return true; }
  return false;
}

/* ---------------- akcje ---------------- */
async function addAssignment(sid, tid, due) {
  const tt = S.data.tests[tid]; if (tt && tt._local) { await B.set("tests", tid, tt._pub || pubTest(tt)); tt._local = false; }
  const id = rid(); const a = { studentId: sid, testId: tid, due: due || "", createdAt: new Date().toISOString() };
  await B.set("assignments", id, a); S.data.assignments[id] = { id, ...a }; return id;
}
root.addEventListener("click", async e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  const act = el.dataset.act;
  try {
    if (act === "endPreview") { endPreview(); return; }
    if (act === "logout" && S.preview) { endPreview(); return; }
    if (S.user && S.user.role === "admin" && await korepAct(act, el)) return;
    if (act === "tab") { S.tab = el.dataset.k; S.view = null; render(); window.scrollTo(0, 0); }
    else if (act === "switchStu" && S.preview) { const id = el.dataset.id; if (id === S.user.studentId) return; const P = S.preview; S.user = P.user; S.data = P.data; S.tab = P.tab; S.view = P.view; S.preview = null; previewAs(id); }
    else if (act === "switchStu") { const id = el.dataset.id; if (!S.user || id === S.user.studentId) return; try { localStorage.setItem("pe_sid_" + S.user.uid, id); } catch (er) { }
      S.user = { ...S.user, studentId: id, name: (S.user.names || {})[id] || S.user.name }; S.view = null; S.data = null; root.innerHTML = frame('<p class="empty">Ładowanie…</p>'); await loadStudent(); saveCache(); render(); window.scrollTo(0, 0); }
    else if (act === "logout") { S.view = null; const k = cacheKey(S.user); if (k) await IDB.del(k); await B.logout(); }
    else if (act === "hideInstall") { try { localStorage.setItem("pe_install_hidden", "1"); } catch (x) { } render(); }
    else if (act === "demoAdmin") B.demoLogin({ uid: "demo-admin", role: "admin", name: "Laura", email: "podglad" });
    else if (act === "demoStudent") { const s = SEED.students.find(x => x.id === el.dataset.id); B.demoLogin({ uid: "demo-" + s.id, role: "student", studentId: s.id, name: s.name, email: "podglad" }); }
    else if (act === "forgot") { const em = root.querySelector("#loginForm [name=email]").value.trim(); if (!em) return toast("Wpisz najpierw swój e-mail."); await B.reset(em); toast("Wysłaliśmy link do zmiany hasła na " + em); }
    else if (act === "selP") { S.selP = el.dataset.id || null; render(); window.scrollTo(0, 0); }
    else if (act === "lessonToggle") { const l = S.data.lessons[el.dataset.id]; const ns = l.status === "cancelled" ? "planned" : "cancelled"; await B.update("lessons", l.id, { status: ns, updatedAt: new Date().toISOString() }); l.status = ns; toast(ns === "cancelled" ? "Lekcja odwołana" : "Lekcja przywrócona"); render(); }
    else if (act === "delPay") { if (!(await ask("Usunąć tę wpłatę?", "Usuń"))) return; await B.del("payments", el.dataset.id); delete S.data.payments[el.dataset.id]; render(); }
    else if (act === "openMat") { S.view = { type: "mat", id: el.dataset.id, showKey: false, from: S.tab }; render(); window.scrollTo(0, 0); }
    else if (act === "printMat") printMat(el.dataset.key === "1");
    else if (act === "stab") { S.stab = el.dataset.k; saveState(); render(); window.scrollTo(0, 0); }
    else if (act === "nSj") { NSTATE.set({ sj: el.dataset.id, lv: null }); render(); }
    else if (act === "nLv") { NSTATE.set({ lv: el.dataset.id }); render(); }
    else if (act === "noteOpen") { const ret = S.view && S.view.type === "note" ? S.view.ret : S.view && S.view.type === "test" ? S.view : null; S.view = { type: "note", id: el.dataset.id, from: S.tab, ret }; render(); window.scrollTo(0, 0); }
    else if (act === "tnPick") tnPick(el.dataset.id);
    else if (act === "notePrint") printNote();
    else if (act === "nCheck") noteCheck(el.dataset.id);
    else if (act === "nShow") { const a = root.querySelector(`[data-nans="${el.dataset.id}"]`); if (a) a.hidden = !a.hidden; }
    else if (act === "toggleKey") { S.view.showKey = !S.view.showKey; const y = window.scrollY; render(); window.scrollTo(0, y); }
    else if (act === "matCat") { S.matCat = el.dataset.k; render(); }
    else if (act === "engView") { S.engView = el.dataset.k; render(); }
    else if (act === "engAdd") { const id = root.querySelector("#engAddSel").value; if (!id) return; const pl = { lessons: [], createdAt: new Date().toISOString() }; try { await B.set("plans", id, pl); S.data.plans[id] = { ...pl, id }; toast(`${S.data.students[id].name} dopisany do maturzystów z angielskiego`); render(); } catch (e) { toast(errMsg(e)); } }
    else if (act === "engDel") { const id = el.dataset.id; const pl = S.data.plans[id]; if (!pl || (pl.lessons || []).length) return; if (!(await ask("Usunąć tę osobę z listy maturzystów z angielskiego? Wyniki zostaną zapisane.", "Usuń z listy"))) return; try { await B.del("plans", id); delete S.data.plans[id]; S.sel = "__all"; render(); } catch (e) { toast(errMsg(e)); } }
    else if (act === "noListen") { const st = S.data.students[el.dataset.id]; if (!st) return; const k = el.dataset.k; const cur = (st.noListen || []).filter(x => x !== k); try { await patchDoc("students", st.id, { noListen: el.dataset.v === "1" ? [...cur, k] : cur }); toast(el.dataset.v === "1" ? `${st.name}: zwolniona ze słuchań` : `${st.name}: słuchania przywrócone`); render(); } catch (e) { toast(errMsg(e)); } }
    else if (act === "matSkip") { const st = S.data.students[el.dataset.id]; if (!st) return; const k = el.dataset.k; const cur = (st.skipMat || []).filter(x => x !== k); try { await patchDoc("students", st.id, { skipMat: el.dataset.v === "1" ? [...cur, k] : cur }); toast(el.dataset.v === "1" ? `${st.name} ukryty w tej tabeli` : `${st.name} znowu widoczny`); render(); } catch (e) { toast(errMsg(e)); } }
    else if (act === "selM") { S.selM = el.dataset.id; render(); window.scrollTo(0, 0); }
    else if (act === "mathDefaults") { for (const id of MATH_DEFAULT.filter(id => S.data.students[id])) { await B.update("students", id, { mathMatura: true }); S.data.students[id].mathMatura = true; } toast("Dodano maturzystów"); render(); }
    else if (act === "mathAdd") { const id = root.querySelector("#mathAddSel").value; if (!id) return; await B.update("students", id, { mathMatura: true }); S.data.students[id].mathMatura = true; S.selM = id; render(); }
    else if (act === "mathRemove") { if (!(await ask("Usunąć tę osobę z listy maturzystów z matematyki? Wpisane wyniki zostaną zapisane.", "Usuń z listy"))) return; await B.update("students", el.dataset.id, { mathMatura: false }); S.data.students[el.dataset.id].mathMatura = false; S.selM = "__all"; render(); }
    else if (act === "sel") { S.sel = el.dataset.id; S.showAll = false; render(); }
    else if (act === "toggleAll") { S.showAll = !S.showAll; render(); }
    else if (act === "redoTest") { await mergeRedos().catch(() => 0); redoTestModal(); }
    else if (act === "redoTopic") { redoTopicModal(el.dataset.subj, el.dataset.k); }
    else if (act === "giveTest") { giveTestModal(el.dataset.id); }
    else if (act === "giveMat") { giveMatModal(S.data.materials[S.view.id]); }
    else if (act === "stOpen") { studentModal(S.data.students[el.dataset.id]); }
    else if (act === "stuGame") { const a = S.data.assignments[el.dataset.id]; if (a) { S.view = { type: "game", title: a.title, words: a.words || [], gameType: a.gameType || "all", aid: a.id }; render(); window.scrollTo(0, 0); } }
    else if (gameAct(act, el)) { }
    else if (act === "stuOpenMat") { const a = S.data.assignments[el.dataset.id]; if (a) showMaterial(a); }
    else if (act === "stuPdf") { const a = S.data.assignments[el.dataset.id]; if (a) printDoc({ title: a.title, category: a.category, body: a.body, extra: a.vocab ? `<div class="pbreak md">${md(a.vocab)}</div>` : "" }); }
    else if (act === "undoneCustom") { if (!(await ask("Oznaczyć to zadanie jako NIE zrobione? Wróci do listy „Do zrobienia” u ucznia.", "Tak, cofnij"))) return; await B.del("results", el.dataset.id); delete S.data.results[el.dataset.id]; toast("Cofnięto – zadanie znów do zrobienia"); render(); }
    else if (act === "doneCustom") { if (S.user.role !== "admin" && !(await ask("Na pewno masz to zadanie zrobione?", "Tak, zrobione"))) return; await markCustomDone(el.dataset.id); toast(S.user.role === "admin" ? "Odhaczone" : "Super, zapisane!"); render(); }
    else if (act === "openTest") {
      const a = S.data.assignments[el.dataset.id]; const t = testForAssign(a); if (!t) return toast("Nie znaleziono testu.");
      const r = S.data.results[a.id];
      const dr = draftLoad(a.id), draft = dr.answers;
      S.view = r ? { type: "test", mode: "result", test: t, assignment: a, answers: r.answers || {}, result: r } : { type: "test", mode: "take", test: t, assignment: a, answers: draft, draftAt: dr.at };
      if (!r) IDB.get("draftph:" + a.id).then(ph => { if (ph && S.view && S.view.assignment === a && S.view.mode === "take" && !S.view.photos) { S.view.photos = ph; const y = window.scrollY; renderTest(); window.scrollTo(0, y); } });
      render(); window.scrollTo(0, 0);
    }
    else if (act === "ovr") {
      const r = S.view.result, aid = S.view.assignment.id, n = el.dataset.n; const over = { ...(r.over || {}) };
      if (el.dataset.v === "") delete over[n]; else over[n] = Number(el.dataset.v);
      const cs = scoreTest(S.view.test, r.answers || {}, over), cm = maxTest(S.view.test); const op = r.openPts || {}; const has = Object.keys(op).filter(k => !(S.view.test.questions[k] || {}).removed).length;
      const upd = { over, closedScore: cs, closedMax: cm, score: cs + openSum(S.view.test, op), max: cm + openMax(S.view.test) };
      await B.update("results", aid, upd); Object.assign(r, upd); S.data.results[aid] = r; const y = window.scrollY; renderTest(); window.scrollTo(0, y); toast(`Zapisano · wynik ${upd.score}/${upd.max}`);
    }
    else if (act === "phDel") { const n = el.dataset.n; S.view.photos[n].splice(Number(el.dataset.i), 1); draftSave(true, true); const y = window.scrollY; renderTest(); window.scrollTo(0, y); }
    else if (act === "ans") { if (S.view.mode !== "take") return; const n = el.dataset.n, val = JSON.parse(el.dataset.v), q = S.view.test.questions[n];
      if (q.type === "multi") { let a = (S.view.answers[n] || []).slice(); a = a.includes(val) ? a.filter(x => x !== val) : [...a, val]; if (a.length > (q.k || q.c.length)) a.shift(); S.view.answers[n] = a.sort(); } else S.view.answers[n] = val; draftSave(true); const y = window.scrollY; renderTest(); window.scrollTo(0, y); }
    else if (act === "fcFlip") { S.view.fc.flipped = !S.view.fc.flipped; renderCards(); }
    else if (act === "fcYes") await fcAnswer(true);
    else if (act === "fcNo") await fcAnswer(false);
    else if (act === "fcUndo") { const f = S.view.fc, h = f && f.hist && f.hist.pop(); if (h) { f.queue = h.queue; f.known = h.known; f.miss = h.miss; f.flipped = true; renderCards(); } }
    else if (act === "fcDir") { S.view.fc.dir = el.dataset.k; S.view.fc.flipped = false; renderCards(); }
    else if (act === "fcAgain") { const r = S.view.result || {}; const ix = el.dataset.k === "hard" && (r.hard || []).length ? r.hard : S.view.test.questions.map((_, i) => i); fcStart(ix, true); renderCards(); window.scrollTo(0, 0); }
    else if (act === "saveDraft") draftSave(false);
    else if (act === "submitTest") await submitTest();
    else if (act === "back") { S.view = (S.view && S.view.ret) || null; render(); }
    else if (act === "previewTest") { const t = S.data.tests[el.dataset.id]; S.view = { type: "test", mode: "key", test: { id: el.dataset.id, ...t }, answers: Object.fromEntries(t.questions.map((q, n) => [n, q.c])) }; render(); window.scrollTo(0, 0); }
    else if (act === "viewResult") { const a = S.data.assignments[el.dataset.id]; const r = S.data.results[a.id]; const t = testForAssign(a); const s = S.data.students[a.studentId];
      S.view = { type: "test", mode: "result", test: t, assignment: a, answers: r.answers || {}, result: r, who: (s ? s.name : "") + " · oddane " + new Date(r.submittedAt).toLocaleDateString("pl-PL") }; render(); window.scrollTo(0, 0); }
    else if (act === "assignFromPlan") {
      const plan = S.data.plans[S.sel]; const i = +el.dataset.i; const nextL = plan.lessons[i + 1];
      const due = nextL ? nextL.date : iso(new Date(Date.now() + 7 * 864e5));
      await addAssignment(S.sel, el.dataset.test, due); toast("Zadane – termin " + fmtDate(due)); render();
    }
    else if (act === "toggleDone") { const n = el.dataset.n; const st = S.data.planState[S.sel] || { id: S.sel }; st.done = { ...(st.done || {}), [n]: el.checked }; S.data.planState[S.sel] = st; await B.update("planState", S.sel, { done: { [n]: el.checked } }); render(); }
    else if (act === "saveNote") { const n = el.dataset.n; const v = root.querySelector(`textarea[data-note="${n}"]`).value; const st = S.data.planState[S.sel] || { id: S.sel }; st.notes = { ...(st.notes || {}), [n]: v }; S.data.planState[S.sel] = st; await B.update("planState", S.sel, { notes: { [n]: v } }); toast("Notatka zapisana"); }
    else if (act === "shift") {
      const plan = S.data.plans[S.sel]; const i = +el.dataset.i; const L = plan.lessons;
      if (!(await ask(`Lekcja ${L[i].n} i wszystkie kolejne przesuną się o jeden termin (np. gdy lekcja wypadła).`, "Przesuń"))) return;
      const slots = L.map(l => ({ date: l.date, time: l.time }));
      const last = new Date(L[L.length - 1].date + "T12:00:00"); last.setDate(last.getDate() + (plan.perWeek === 2 ? 3 : 7));
      for (let k = L.length - 1; k >= i; k--) { const s2 = k + 1 < L.length ? slots[k + 1] : { date: iso(last), time: L[k].time }; L[k].date = s2.date; L[k].time = s2.time; }
      await B.set("plans", S.sel, plan); toast("Przesunięto"); render();
    }
    else if (act === "archAssign") {
      const id = el.dataset.id, a = S.data.assignments[id]; if (!a) { toast("Nie znaleziono zadania – odśwież stronę i spróbuj ponownie."); return; }
      const v = el.dataset.v === "1", prev = a.archived;
      a.archived = v; render(); toast(v ? "Przeniesiono do archiwum" : "Przywrócono z archiwum");
      try { await Promise.race([B.update("assignments", id, { archived: v }), new Promise((_, rej) => setTimeout(() => rej(new Error("Brak odpowiedzi serwera" + (SYNC_INFO ? ` (w tle trwa aktualizacja testów ${SYNC_INFO.done}/${SYNC_INFO.total})` : " – zapis nie dochodzi do bazy"))), 10000))]); }
      catch (e2) { a.archived = prev; render(); toast("Nie udało się zapisać archiwum: " + errMsg(e2)); }
    }
    else if (act === "delAssign") { if (!(await ask("Usunąć to zadanie?", "Usuń"))) return; await B.del("assignments", el.dataset.id); delete S.data.assignments[el.dataset.id]; render(); }
    else if (act === "makeLogin") loginModal(S.data.students[el.dataset.id]);
    else if (act === "seed") { if (!S.busy) await seedAll(); }
    else if (act === "wipe") { if (await ask("Wyczyścić dane podglądu?", "Wyczyść")) { B.wipe(); await loadAdmin(); render(); toast("Wyczyszczono"); } }
  } catch (err) { console.error(err); toast(errMsg(err)); }
});
root.addEventListener("input", e => {
  if (e.target.matches("[data-nsearch]")) { S.q.notes = e.target.value; const pos = e.target.selectionStart; render(); const n = root.querySelector("[data-nsearch]"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (er) { } } return; }
  const ds = e.target.dataset || {};
  if ((ds.txt !== undefined || ds.essay !== undefined) && S.view && S.view.mode === "take") {
    const n = ds.txt ?? ds.essay; S.view.answers[n] = e.target.value;
    if (ds.essay !== undefined) { const q = S.view.test.questions[n]; const w = (e.target.value.trim().match(/\S+/g) || []).length; const el = root.querySelector(`[data-wc="${n}"]`); if (el) el.textContent = `Liczba wyrazów: ${w}${q.words ? ` (wymagane ${q.words[0]}–${q.words[1]})` : ""}`; }
    const bar = root.querySelector(".submitbar b"); if (bar) { const t = S.view.test; const cq = liveQ(t).filter(([q]) => q.type !== "open"); bar.textContent = `${cq.filter(([q, i]) => { const a = S.view.answers[i]; return a !== undefined && String(a).trim() !== "" && !(q.type === "multi" && !(a || []).length); }).length}/${cq.length}`; }
    draftSave(true);
    return;
  }
  const k = ds.filter; if (!k) return; S.q[k] = e.target.value; applyFilter(k); });
root.addEventListener("change", async e => {
  if (e.target.dataset.wrong !== undefined) {
    const k = e.target.dataset.wrong, subj = e.target.dataset.wsubj, v = e.target.value.trim();
    try { if (subj === "mat") await saveMath(S.selM, k, { wrong: v }); else await saveEng(S.sel, k, { wrong: v }); toast(v ? "Zapisano błędne zadania" : "Wyczyszczono"); const y = window.scrollY; render(); window.scrollTo(0, y); } catch (err) { toast(errMsg(err)); }
    return;
  }
  if (e.target.dataset.edone || e.target.dataset.epts !== undefined || e.target.dataset.emax !== undefined) {
    try {
      if (e.target.dataset.edone) await saveEng(S.sel, e.target.dataset.edone, { done: e.target.checked });
      else { const k = e.target.dataset.epts || e.target.dataset.emax; const row = e.target.closest(".row");
        const ptsV = row.querySelector(`[data-epts="${k}"]`).value.trim(), maxV = row.querySelector(`[data-emax="${k}"]`).value.trim();
        const pts = ptsV === "" ? null : Math.max(0, +ptsV), max = maxV === "" ? null : Math.max(0, +maxV);
        if (pts === null) { if (e.target.dataset.epts !== undefined) { await saveEng(S.sel, k, { pts: null, pct: null }); toast("Wyczyszczono"); } else return; }
        else if (!max) { toast("Wpisz też, na ile punktów był test."); return; }
        else if (pts > max) { toast("Punktów jest więcej niż maksimum – sprawdź liczby."); return; }
        else { const pct = Math.round(pts / max * 100); await saveEng(S.sel, k, { pts, max, pct, done: true }); toast("Zapisano: " + pct + "%"); } }
      const y = window.scrollY; render(); window.scrollTo(0, y);
    } catch (err) { toast(errMsg(err)); }
    return;
  }
  if (e.target.dataset.mdone || e.target.dataset.mpts !== undefined || e.target.dataset.mmax !== undefined) {
    try {
      if (e.target.dataset.mdone) await saveMath(S.selM, e.target.dataset.mdone, { done: e.target.checked });
      else {
        const k = e.target.dataset.mpts || e.target.dataset.mmax; const row = e.target.closest(".row");
        const ptsV = row.querySelector(`[data-mpts="${k}"]`).value.trim(), maxV = row.querySelector(`[data-mmax="${k}"]`).value.trim();
        const pts = ptsV === "" ? null : Math.max(0, +ptsV), max = maxV === "" ? null : Math.max(0, +maxV);
        if (pts === null) { await saveMath(S.selM, k, { pts: null, max, pct: null }); }
        else if (!max) { toast("Wpisz też, na ile punktów był test."); return; }
        else { if (pts > max) { toast("Punktów jest więcej niż maksimum – sprawdź liczby."); return; } await saveMath(S.selM, k, { pts, max, pct: Math.round(pts / max * 100), done: true }); toast("Zapisano: " + Math.round(pts / max * 100) + "%"); }
      }
      render();
    } catch (err) { toast(errMsg(err)); }
    return;
  }
  if (e.target.dataset && e.target.dataset.photo !== undefined && S.view && S.view.mode === "take") {
    const n = e.target.dataset.photo; const files = [...e.target.files]; if (!files.length) return;
    S.view.photos = S.view.photos || {}; S.view.photos[n] = S.view.photos[n] || [];
    try { for (const f of files.slice(0, 3)) S.view.photos[n].push(await compressImg(f)); } catch (err) { toast("Nie udało się wczytać zdjęcia."); }
    draftSave(true, true); const y = window.scrollY; renderTest(); window.scrollTo(0, y); toast("Zdjęcie dodane"); return;
  }
  if (e.target.dataset && e.target.dataset.gpts !== undefined && S.view && S.view.result) {
    const n = e.target.dataset.gpts, q = S.view.test.questions[n], r = S.view.result, aid = S.view.assignment.id;
    const raw = e.target.value.trim(); const op = { ...(r.openPts || {}) };
    if (raw === "") delete op[n]; else { const v = Math.round(Number(raw.replace(",", ".")) * 2) / 2; if (!(v >= 0 && v <= q.pts)) { toast(`Wpisz od 0 do ${q.pts} pkt.`); return; } op[n] = v; }
    const cs = scoreTest(S.view.test, r.answers || {}, r.over), cm = maxTest(S.view.test); const has = Object.keys(op).filter(k => !(S.view.test.questions[k] || {}).removed).length;
    const upd = { openPts: op, closedScore: cs, closedMax: cm, score: cs + openSum(S.view.test, op), max: cm + openMax(S.view.test), gradedAt: new Date().toISOString() };
    try { await B.update("results", aid, upd); Object.assign(r, upd); S.data.results[aid] = r; const y = window.scrollY; renderTest(); window.scrollTo(0, y); toast(`Zapisano · wynik ${upd.score}/${upd.max}`); } catch (err) { toast(errMsg(err)); }
    return;
  }
  if (e.target.dataset && e.target.dataset.gfb !== undefined && S.view && S.view.result) {
    const n = e.target.dataset.gfb, r = S.view.result, aid = S.view.assignment.id; const fb = { ...(r.openFb || {}) }; const v = e.target.value.trim();
    if (v) fb[n] = v; else delete fb[n];
    try { await B.update("results", aid, { openFb: fb }); r.openFb = fb; S.data.results[aid] = r; toast("Zapisano opinię"); } catch (err) { toast(errMsg(err)); }
    return;
  }
  if (e.target.id === "matNot") { S.matNot = e.target.value; render(); return; }
  if (e.target.id === "upmonth") { S.upMonth = e.target.value; render(); return; }
  if (e.target.id !== "importFile" || !e.target.files[0]) return;
  const st = root.querySelector("#importStatus");
  try {
    const data = JSON.parse(await e.target.files[0].text());
    if (data.format !== "pewny-egzamin-export") throw new Error("To nie jest plik eksportu z poprzedniej aplikacji.");
    data.payments = { ...(data.payments || {}) };
    for (const [cid, c] of Object.entries(data.charges || {})) data.payments["ch-" + cid] = { ...c, kind: "charge" };
    delete data.charges;
    const cols = [["students", "uczniów"], ["lessons", "lekcji"], ["payments", "wpłat"], ["settings", "ustawień"], ["plans", "planów"], ["tests", "testów"], ["materials", "materiałów"]];
    const cut = data.exportedAt || ""; let skipped = 0;
    if (cut && ["lessons", "payments"].some(c => Object.keys(data[c] || {}).length) && !(await ask("Ten plik pochodzi ze starej aplikacji. Lekcje i wpłaty, które zmieniłaś już tutaj, zostaną nietknięte – dograją się tylko brakujące. Kontynuować?", "Importuj"))) { st.textContent = ""; e.target.value = ""; return; }
    for (const [c, label] of cols) {
      let entries = Object.entries(data[c] || {}); if (!entries.length) continue;
      if (cut && ["lessons", "payments", "students"].includes(c)) entries = entries.filter(([id]) => { const x = (S.data[c] || {})[id]; const keep = !x || ((x.updatedAt || x.createdAt || "") <= cut && c !== "students"); if (x && !keep && c !== "students") skipped++; return c === "students" ? true : keep; });
      if (cut && c === "students") entries = entries.map(([id, d]) => { const x = S.data.students[id]; if (!x) return [id, d]; const o = {}; for (const [k, v] of Object.entries(d)) if (x[k] === undefined || x[k] === "") o[k] = v; return [id, o]; }).filter(([, d]) => Object.keys(d).length);
      if (!entries.length) continue;
      await B.bulk(c, entries, n => { st.textContent = `Importuję ${label}: ${n}/${entries.length}…`; });
    }
    if (data.remove) for (const [c, ids] of Object.entries(data.remove)) { let n = 0; for (const id of ids) if (S.data[c] && S.data[c][id]) { await B.del(c, id); st.textContent = `Usuwam nieaktualne: ${++n}…`; } }
    if (data.mirror) for (const c of ["lessons", "payments"]) {
      const keep = new Set(Object.keys(data[c] || {})); const cut = data.exportedAt || ""; const gone = Object.entries(S.data[c] || {}).filter(([id, x]) => !keep.has(id) && !(x.createdAt && cut && x.createdAt > cut)).map(([id]) => id);
      let n = 0; for (const id of gone) { await B.del(c, id); st.textContent = `Usuwam nieaktualne (${c}): ${++n}/${gone.length}…`; }
    }
    await loadAdmin(); render();
    if (skipped) toast(`Pominięto ${skipped} lekcji/wpłat zmienionych już w tej aplikacji.`);
    toast(`Zaimportowano: ${Object.keys(data.students || {}).length} uczniów, ${Object.keys(data.lessons || {}).length} lekcji, ${Object.keys(data.payments || {}).length} wpłat`);
  } catch (err) { if (st) st.textContent = ""; toast(err instanceof SyntaxError ? "Plik jest uszkodzony – pobierz go jeszcze raz." : errMsg(err)); }
});
root.addEventListener("submit", async e => {
  e.preventDefault(); const f = new FormData(e.target); const id = e.target.id;
  try {
    if (id === "loginForm") { try { await B.login(f.get("email").trim(), f.get("pw")); } catch (err) { renderLogin(errMsg(err)); } }
    else if (id === "contactForm") { await saveContact(f); render(); }
    else if (id === "assignForm") { if (await submitAssign(f)) render(); }
    else if (id === "addStudent") { const sid = rid(); const d = { name: f.get("name").trim(), subjectLabel: f.get("subj"), level: f.get("level") }; await B.set("students", sid, d); S.data.students[sid] = { id: sid, ...d }; render(); }
    else if (id === "addPay") {
      const pid = rid(); const d = { studentId: S.selP, amount: Math.round(Number(f.get("amount")) * 100) / 100, date: f.get("date"), method: f.get("method"), note: "", createdAt: new Date().toISOString() };
      await B.set("payments", pid, d); S.data.payments[pid] = { id: pid, ...d }; toast("Wpłata dodana"); render();
    }
    else if (id === "importMat") {
      let v = JSON.parse(f.get("json")); if (!Array.isArray(v)) v = [v]; let n = 0;
      for (const m of v) { if (!m.title || !m.body) throw new Error("W kodzie brakuje tytułu albo treści."); const { id: mid, ...d } = m; const k = mid || rid(); await B.set("materials", k, d); S.data.materials[k] = { id: k, ...d }; n++; }
      toast("Dodano materiałów: " + n); render();
    }
    else if (id === "importForm") {
      let v = JSON.parse(f.get("json")); if (!Array.isArray(v)) v = [v]; let n = 0;
      for (const t of v) { if (!t.title || !Array.isArray(t.questions)) throw new Error("W kodzie brakuje tytułu albo pytań."); const { id: tid, ...d } = t; const k = tid || rid(); await B.set("tests", k, d); S.data.tests[k] = { id: k, ...d }; n++; }
      toast("Dodano: " + n); render();
    }
  } catch (err) { toast(err instanceof SyntaxError ? "Kod testu ma błąd – skopiuj go jeszcze raz w całości." : errMsg(err)); }
});


/* ---------------- cofanie zmian (Laura) ---------------- */
const UNDO = { stack: [], cur: null, last: 0, off: false };
const stripId = d => { if (!d) return null; const { id, ...rest } = d; return rest; };
function undoRec(c, id, prior) {
  const now = Date.now();
  if (!UNDO.cur) { UNDO.cur = { at: now, items: new Map() }; UNDO.stack.push(UNDO.cur); if (UNDO.stack.length > 30) UNDO.stack.shift(); }
  UNDO.last = now; const k = c + "/" + id;
  if (!UNDO.cur.items.has(k)) UNDO.cur.items.set(k, { c, id, prior: prior ? clone(prior) : null });
  undoBtn();
}
for (const ev of ["click", "change", "submit"]) document.addEventListener(ev, e => { if (!(e.target && e.target.id === "undoBtn")) UNDO.cur = null; }, true);
function withUndo(B) {
  const isAdmin = () => S.user && S.user.role === "admin" && !UNDO.off;
  const cached = (c, id) => S.data && S.data[c] && typeof S.data[c] === "object" && !Array.isArray(S.data[c]) ? S.data[c][id] : undefined;
  // stan „przed” bierzemy z pamięci aplikacji (bez dodatkowego zapytania do serwera – to spowalniało każdy zapis)
  const before = async (c, id) => { const x = cached(c, id); if (x !== undefined) return stripId(x); try { return stripId(await B.get(c, id)); } catch (e) { return null; } };
  const W = Object.create(B);
  for (const m of ["set", "update", "del"]) W[m] = async (c, id, d) => { WRITE_SEQ++; if (isAdmin()) undoRec(c, id, await before(c, id)); const res = await B[m](c, id, d); PAIDMEMO = {}; setTimeout(saveCache, 0); return res; };
  W.bulk = async (c, entries, onProg) => { if (isAdmin()) for (const [id] of entries) { const x = cached(c, id); undoRec(c, id, x === undefined ? null : stripId(x)); } const res = await B.bulk(c, entries, onProg); setTimeout(saveCache, 0); return res; };
  return W;
}
function undoBtn() {
  let b = document.getElementById("undoBtn");
  if (!(S.user && S.user.role === "admin") || !UNDO.stack.length) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement("button"); b.id = "undoBtn"; b.type = "button"; b.className = "btn"; b.style.cssText = "position:fixed;right:max(16px,env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:39;box-shadow:var(--shadow);background:var(--bg)"; b.addEventListener("click", undoLast); document.body.appendChild(b); }
  const n = UNDO.stack[UNDO.stack.length - 1].items.size;
  b.textContent = "↶ Cofnij" + (n > 1 ? ` (${n} zmian)` : "");
}
async function undoLast() {
  const e = UNDO.stack.pop(); UNDO.cur = null; if (!e) return;
  const b = document.getElementById("undoBtn"); if (b) { b.disabled = true; b.textContent = "Cofam…"; }
  UNDO.off = true;
  try {
    const items = [...e.items.values()].reverse();
    const restore = items.filter(x => x.prior), remove = items.filter(x => !x.prior);
    const byCol = {}; for (const x of restore) (byCol[x.c] = byCol[x.c] || []).push(x);
    for (const [c, xs] of Object.entries(byCol)) { if (xs.length > 5) { for (const x of xs) await B.del(c, x.id).catch(() => { }); await B.bulk(c, xs.map(x => [x.id, x.prior])); } else for (const x of xs) await B.set(c, x.id, x.prior); }
    for (const x of remove) await B.del(x.c, x.id);
    await loadAdmin(); render(); toast("Cofnięto");
  } catch (err) { toast("Nie udało się cofnąć: " + errMsg(err)); }
  finally { UNDO.off = false; if (b) b.disabled = false; undoBtn(); }
}

document.addEventListener("click", e => { const im = e.target.closest("img[data-zoom]"); if (!im) return; const o = document.createElement("div"); o.className = "zoomov"; o.innerHTML = `<img src="${im.src}" alt="Powiększone zdjęcie">`; o.addEventListener("click", () => o.remove()); document.body.appendChild(o); });
/* ---------------- pamięć podręczna danych (szybki start) ---------------- */
const IDB = (() => { let p; const db = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open("pe-cache", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction("kv", mode); const q = fn(t.objectStore("kv")); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  return { get: k => tx("readonly", s => s.get(k)).catch(() => null), set: (k, v) => tx("readwrite", s => s.put(v, k)).catch(() => null), del: k => tx("readwrite", s => s.delete(k)).catch(() => null) }; })();
/* ---------------- wersja robocza testu (zapis na urządzeniu) ---------------- */
function draftSave(silent, withPhotos) {
  const v = S.view; if (!v || !v.assignment || v.mode !== "take" || S.preview) return;
  const id = v.assignment.id, at = Date.now();
  try { localStorage.setItem("pe_draft_" + id, JSON.stringify({ answers: v.answers || {}, at })); } catch (e) { }
  if (withPhotos || !silent) { if (v.photos && Object.keys(v.photos).length) IDB.set("draftph:" + id, v.photos); else IDB.del("draftph:" + id); }
  v.draftAt = at; const el = document.getElementById("draftInfo"); if (el) el.textContent = draftLabel(at);
  if (!silent) toast("Zapisano wersję roboczą – możesz wrócić do testu później");
}
const draftLabel = at => at ? `Wersja robocza zapisana ${new Date(at).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })}` : "Odpowiedzi zapisują się automatycznie na tym urządzeniu";
function draftLoad(id) {
  let d = null; try { d = JSON.parse(localStorage.getItem("pe_draft_" + id) || "null"); } catch (e) { }
  if (!d) { try { const old = JSON.parse(sessionStorage.getItem("pe_draft_" + id) || "null"); if (old) d = { answers: old, at: 0 }; } catch (e) { } }
  return d && d.answers ? d : { answers: {}, at: 0 };
}
function draftClear(id) { try { localStorage.removeItem("pe_draft_" + id); sessionStorage.removeItem("pe_draft_" + id); } catch (e) { } IDB.del("draftph:" + id); }
const cacheKey = u => u ? "data:" + (u.uid || u.email || u.role) + (u.studentIds && u.studentIds.length > 1 ? ":" + u.studentId : "") : null;
let cacheTimer = null, WRITE_SEQ = 0;
function saveCache(now) {
  if (DEMO || !S.user || !S.data || S.preview) return;
  if (S.user.role === "admin" && !Object.keys(S.data.students || {}).length) return;
  clearTimeout(cacheTimer);
  cacheTimer = setTimeout(() => {
    try {
      const d = { ...S.data };
      if (S.user.role === "admin" && d.tests) { const t = {}; for (const [k, v] of Object.entries(d.tests)) if (!v._local) { const { _pub, _local, ...rest } = v; t[k] = rest; } d.tests = t; }
      IDB.set(cacheKey(S.user), { v: 1, at: Date.now(), role: S.user.role, data: JSON.parse(JSON.stringify(d)) });
    } catch (e) { console.warn("cache", e); }
  }, now ? 0 : 800);
}
let CACHE_AT = 0;
async function loadCache(u) {
  if (DEMO) return false;
  const c = await IDB.get(cacheKey(u)); if (!c || c.v !== 1 || c.role !== u.role || !c.data) return false;
  if (Date.now() - c.at > 14 * 864e5) return false;
  S.data = c.data; CACHE_AT = c.at;
  if (S.data.materials) for (const m of SEED.materials || []) { const cur = S.data.materials[m.id]; if (m.v && (!cur || (cur.v || 0) < m.v)) S.data.materials[m.id] = m; }
  if (u.role === "admin") await syncLocalTests(Object.values(S.data.results || {}), true);
  return true;
}
const safeToRerender = () => !document.querySelector(".ov") && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) && !(S.view && S.view.type === "test" && S.view.mode === "take");
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveCache(true); });
window.addEventListener("pagehide", () => saveCache(true));
/* ---------------- start ---------------- */
(async () => {
  if (location.hash.startsWith("#gra=")) { try { const d = window.PE_GRY.dec(location.hash.slice(5)); S.pubGame = d; renderPublicGame(); } catch (e) { root.innerHTML = `<div class="wrap"><div class="notice bad" style="margin-top:40px">Ten link do gry jest niepełny. Poproś o nowy link.</div></div>`; } return; }
  try { B = withUndo(DEMO ? demoBackend() : await fbBackend()); }
  catch (e) { root.innerHTML = `<div class="wrap"><div class="notice bad" style="margin-top:40px">Nie udało się połączyć z Firebase. Sprawdź plik config.js. (${esc(e.message)})</div></div>`; return; }
  B.onAuth(async u => {
    S.user = u; S.view = null; S.data = null; UNDO.stack = []; UNDO.cur = null; undoBtn(); LOC_DONE = false;
    if (u) {
      const fresh = async () => { const seq = WRITE_SEQ; if (u.role === "admin") { let lf = 0; try { lf = Number(localStorage.getItem("pe_full_light") || 0); } catch (x) { } if (cached && Date.now() - lf < 30 * 60000 && Date.now() - CACHE_AT < 30 * 60000) await loadAdmin(true); else await loadAdmin(); if (WRITE_SEQ !== seq) await loadAdmin(true); await autoComplete(); mergeRedos().catch(() => {}); } else { await loadStudent(); if (WRITE_SEQ !== seq) await loadStudent(true); } saveCache(); };
      let cached = false; try { cached = await loadCache(u); } catch (e) { cached = false; }
      if (cached) {
        restoreLoc(); render(); afterRestoreRender();
        fresh().then(() => { if (S.user !== u) return; lastRefresh = Date.now(); if (safeToRerender()) { const y = window.scrollY; render(); window.scrollTo(0, y); } }).catch(e => { console.warn("fresh load", e); toast("Nie udało się pobrać danych: " + errMsg(e) + (e && e.code ? " (" + e.code + ")" : "")); });
        return;
      }
      root.innerHTML = frame('<p class="empty">Ładowanie…</p>');
      try { await fresh(); } catch (e) { root.innerHTML = frame(`<div class="notice bad">${esc(errMsg(e))}</div>`); return; }
    }
    restoreLoc(); render(); afterRestoreRender();
  });
  if ("serviceWorker" in navigator && location.protocol === "https:" && !DEMO) navigator.serviceWorker.register("sw.js").catch(() => { });
})();
