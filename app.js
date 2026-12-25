// Kodo Dojo — learn to code with the science of learning.
import { LUAU } from "./content/luau.js";
import { PYTHON } from "./content/python.js";
import { GLOSSARY, GLOSS_CATS } from "./content/glossary.js";
import { FIREBASE_CONFIG } from "./config.js";

// ───────────────────────── Data ─────────────────────────
const TRACKS = [LUAU, PYTHON];
const SOON = [
	{ id: "cpp", name: "C++", tagline: "Low-latency trading systems", glyph: "C++", color: "#9b8cff" },
	{ id: "ocaml", name: "OCaml", tagline: "Jane Street's language", glyph: "ML", color: "#ff9a4d" }
];
const LEVELS = ["Beginner", "Intermediate", "Advanced"];
const GRADABLE = new Set(["learn", "predict", "fill", "parsons", "bug", "mcq", "write"]);
const REVIEWABLE = new Set(["learn", "predict", "fill", "parsons", "bug", "mcq", "term"]);
const MASTERY = 0.8;
const DAY = 86400000;
const KIND_LABEL = { pre: "Guess first", learn: "Worked example", predict: "Predict the output", fill: "Complete the code", parsons: "Put it in order", bug: "Find the bug", mcq: "Concept check", write: "Write it yourself", term: "Vocabulary" };

const INDEX = new Map(); // "lu01:3" -> { track, lesson, idx, item }
for (const track of TRACKS) for (const lesson of track.lessons) lesson.items.forEach((item, idx) => INDEX.set(`${lesson.id}:${idx}`, { track, lesson, idx, item }));
// Glossary terms live in the same review system as "g:<id>" cards.
const GT = { id: "glossary", name: "Glossary", color: "#c792ff", runtime: "luau" };
const GL = { id: "gl", title: "Vocabulary", level: "", items: [] };
const GMAP = new Map(GLOSSARY.map((g) => [g.id, g]));
GLOSSARY.forEach((g, idx) => INDEX.set(`g:${g.id}`, { track: GT, lesson: GL, idx, item: { t: "term", g } }));
const catName = (c) => (GLOSS_CATS.find((x) => x.id === c) || {}).name || c;
const trackOf = (id) => TRACKS.find((t) => t.id === id);
const lessonOf = (id) => { for (const t of TRACKS) { const l = t.lessons.find((x) => x.id === id); if (l) return { track: t, lesson: l }; } return null; };

// ───────────────────────── State ─────────────────────────
const KEY = "kodo-dojo-v1";
const fresh = () => ({ v: 1, updatedAt: 0, settings: { name: "", goal: 50, cue: "" }, xpByDay: {}, lessons: {}, unlocked: {}, cards: {}, notes: {}, streak: { last: "", count: 0 }, tests: {} });
let S = load();
function load() {
	try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1) return { ...fresh(), ...s, settings: { ...fresh().settings, ...s.settings } }; } catch (_) {}
	return fresh();
}
let pushTimer = null;
function save() {
	S.updatedAt = Date.now();
	try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_) {}
	if (sync && sync.user) { clearTimeout(pushTimer); pushTimer = setTimeout(() => sync.push(S).catch(() => {}), 1500); }
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const yesterday = () => { const d = new Date(Date.now() - DAY); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
function addXP(n) { const k = today(); S.xpByDay[k] = (S.xpByDay[k] || 0) + n; }
function touchStreak() {
	const t = today();
	if (S.streak.last === t) return;
	S.streak.count = S.streak.last === yesterday() ? S.streak.count + 1 : 1;
	S.streak.last = t;
}
const streakNow = () => (S.streak.last === today() || S.streak.last === yesterday() ? S.streak.count : 0);
const dueCards = () => Object.entries(S.cards).filter(([k, c]) => c.due <= Date.now() && INDEX.has(k)).map(([k]) => k);

// ───────────────────────── Spaced repetition (SM-2) ─────────────────────────
function schedule(key, q) {
	const c = S.cards[key] || { ef: 2.5, iv: 0, reps: 0, due: 0, lapses: 0, last: 0 };
	const now = Date.now();
	if (q < 3) {
		c.reps = 0; c.iv = 0; c.lapses += 1; c.due = now + 10 * 60000;
		c.ef = Math.max(1.3, c.ef - 0.2);
	} else {
		c.reps += 1;
		c.iv = c.reps === 1 ? 1 : c.reps === 2 ? 3 : Math.round(c.iv * c.ef);
		if (q === 3) c.iv = Math.max(1, Math.round(c.iv * 0.6));
		if (q === 5) c.iv = Math.round(c.iv * 1.3) + 1;
		const fuzz = c.iv > 2 ? 1 + (Math.random() * 0.2 - 0.1) : 1;
		c.due = now + Math.round(c.iv * fuzz) * DAY;
		c.ef = Math.max(1.3, c.ef + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
	}
	c.last = now;
	S.cards[key] = c;
}

// ───────────────────────── Code runners (Web Workers) ─────────────────────────
const RT = {};
let pyReady = false;
function getRT(lang) {
	if (RT[lang]) return RT[lang];
	const file = lang === "luau" ? "./workers/luau-worker.js" : "./workers/py-worker.js";
	const w = new Worker(new URL(file, import.meta.url), { type: "module" });
	const rt = { w, pending: new Map(), seq: 0 };
	rt.ready = new Promise((r) => (rt.markReady = r));
	w.onmessage = (e) => {
		const d = e.data;
		if (d.ready) { rt.markReady(true); return; }
		const p = rt.pending.get(d.id);
		if (p) { clearTimeout(p.t); rt.pending.delete(d.id); p.res(d); }
	};
	w.onerror = (e) => {
		rt.markReady(false);
		for (const p of rt.pending.values()) { clearTimeout(p.t); p.res({ ok: false, out: "", err: `Runner failed to start: ${e.message || "unknown error"}` }); }
		rt.pending.clear(); w.terminate(); delete RT[lang];
		if (lang === "python") pyReady = false;
	};
	RT[lang] = rt;
	return rt;
}
async function post(lang, msg, ms) {
	const rt = getRT(lang);
	const ok = await Promise.race([rt.ready, new Promise((r) => setTimeout(() => r(false), 90000))]);
	if (!ok) return { ok: false, out: "", err: "The code runner couldn't start. Check your connection and try again." };
	return new Promise((res) => {
		const id = ++rt.seq;
		const t = setTimeout(() => {
			rt.pending.delete(id);
			rt.w.terminate(); delete RT[lang];
			if (lang === "python") pyReady = false;
			res({ ok: false, out: "", err: `Stopped after ${Math.round(ms / 1000)}s. Is there an infinite loop?` });
		}, ms);
		rt.pending.set(id, { res, t });
		rt.w.postMessage({ id, ...msg });
	});
}
async function warmPython() {
	if (pyReady) return { ok: true };
	const r = await post("python", { warm: true }, 180000);
	pyReady = !!r.ok;
	return r;
}
async function runCode(lang, code, { prelude = "", tests = "" } = {}, onStatus) {
	if (lang === "luau" && !RT.luau) onStatus && onStatus("Starting Luau…");
	if (lang === "python" && !pyReady) {
		onStatus && onStatus("Loading Python (first time only, ~12 MB)…");
		const w = await warmPython();
		if (!w.ok) return w;
	}
	return post(lang, { code, prelude, tests }, lang === "python" ? 15000 : 5000);
}

// ───────────────────────── Helpers ─────────────────────────
const $app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const norm = (s) => String(s).replace(/\s+/g, "");
function toast(msg, ms = 2200) {
	const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t);
	setTimeout(() => t.remove(), ms);
}
function ask(msg, yes = "Yes", no = "Cancel") {
	return new Promise((res) => {
		const d = document.createElement("div");
		d.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.6);display:grid;place-items:center;z-index:60;padding:20px";
		d.innerHTML = `<div class="card" style="max-width:360px;width:100%"><p style="color:var(--text);margin-bottom:14px">${esc(msg)}</p><div class="btn-row"><button class="btn" data-a="0">${esc(no)}</button><button class="btn primary" data-a="1">${esc(yes)}</button></div></div>`;
		d.querySelectorAll("button").forEach((b) => (b.onclick = () => { d.remove(); res(b.dataset.a === "1"); }));
		document.body.appendChild(d);
	});
}
function setAccent(color) {
	const r = document.documentElement;
	if (r.dataset.skin) { r.style.removeProperty("--accent"); return; }
	r.style.setProperty("--accent", color || "#7aa7ff");
}

const KW = {
	luau: new Set("and break do else elseif end false for function if in local nil not or repeat return then true until while continue type export".split(" ")),
	python: new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" "))
};
const BUILTIN = {
	luau: new Set("print typeof type tostring tonumber pairs ipairs table string math task setmetatable getmetatable pcall error assert select coroutine self warn require".split(" ")),
	python: new Set("print len range int float str bool list dict set tuple sum min max round abs enumerate zip sorted isinstance type self super open any all map filter".split(" "))
};
const TOK = {
	luau: /(--[^\n]*)|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|`[^`\n]*`?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)/g,
	python: /(#[^\n]*)|("""[\s\S]*?"""|f?"(?:\\.|[^"\\\n])*"?|f?'(?:\\.|[^'\\\n])*'?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)/g
};
function hl(code, lang) {
	const re = new RegExp(TOK[lang].source, "g");
	let out = "", last = 0, m;
	while ((m = re.exec(code))) {
		out += esc(code.slice(last, m.index));
		const [t, c, s, n, w] = m;
		if (c) out += `<span class="tk-c">${esc(c)}</span>`;
		else if (s) out += `<span class="tk-s">${esc(s)}</span>`;
		else if (n) out += `<span class="tk-n">${esc(n)}</span>`;
		else if (w && KW[lang].has(w)) out += `<span class="tk-k">${esc(w)}</span>`;
		else if (w && BUILTIN[lang].has(w)) out += `<span class="tk-b">${esc(w)}</span>`;
		else out += esc(t);
		last = m.index + t.length;
	}
	return out + esc(code.slice(last));
}
function codeLines(code, lang, { tap = false } = {}) {
	return `<div class="code-lines">${code.split("\n").map((l, i) => `<div class="code-line${tap ? " tap" : ""}" data-line="${i + 1}"><span class="ln">${i + 1}</span><span>${hl(l, lang) || " "}</span></div>`).join("")}</div>`;
}

// ───────────────────────── Router ─────────────────────────
let session = null;
window.addEventListener("hashchange", route);
function go(h) { if (location.hash === h) route(); else location.hash = h; }
function route() {
	const [page, arg] = (location.hash || "#home").slice(1).split("-");
	if (session && page !== "session") session = null;
	document.body.classList.toggle("in-session", page === "session");
	$app.onclick = null;
	window.scrollTo(0, 0);
	setAccent(null);
	switch (page) {
		case "track": return viewTrack(arg);
		case "lesson": return startLesson(arg);
		case "review": return startReview();
		case "practice": return startPractice(arg, false);
		case "weak": return startPractice(arg, true);
		case "test": return startTest(arg);
		case "sandbox": return viewSandbox(arg);
		case "methods": return viewMethods();
		case "prefs": return viewSettings();
		case "notes": return viewNotes();
		case "glossary": return viewGlossary();
		case "symquiz": return startSymbolQuiz(arg);
		case "vocab": return startVocab();
		case "session": return session ? renderSession() : go("#home");
		default: return viewHome();
	}
}

// ───────────────────────── Progress helpers ─────────────────────────
function lessonUnlocked(track, i) {
	const L = track.lessons[i];
	if (i === 0 || S.unlocked[L.id] || S.lessons[L.id]) return true;
	return !!S.lessons[track.lessons[i - 1].id]?.mastered;
}
function currentLesson(track) {
	for (let i = 0; i < track.lessons.length; i++) if (lessonUnlocked(track, i) && !S.lessons[track.lessons[i].id]?.mastered) return i;
	return -1;
}
const masteredCount = (track) => track.lessons.filter((l) => S.lessons[l.id]?.mastered).length;

// ───────────────────────── Home ─────────────────────────
function viewHome() {
	const xp = S.xpByDay[today()] || 0;
	const goal = S.settings.goal || 50;
	const due = dueCards().length;
	const h = new Date().getHours();
	const hello = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
	$app.innerHTML = `
		<div class="topbar">
			<div class="brand"><div class="brand-mark">&lt;/&gt;</div><div><h1>Kodo Dojo</h1><div class="sub">${esc(hello)}${S.settings.name ? `, ${esc(S.settings.name)}` : ""}</div></div></div>
			<button class="icon-btn" id="themesBtn" aria-label="Change theme">◐</button>
			<button class="icon-btn" data-go="#prefs" aria-label="Settings">⚙︎</button>
		</div>
		<div class="card row">
			<div class="ring" style="--p:${Math.min(100, Math.round((xp / goal) * 100))}"><div>${xp}</div></div>
			<div class="grow"><h2>${xp >= goal ? "Daily goal hit" : "Today's goal"}</h2><p>${xp} / ${goal} XP · 🔥 ${streakNow()}-day streak</p></div>
		</div>
		${S.settings.cue
			? `<div class="card"><p class="small">YOUR PLAN</p><p style="color:var(--text);margin-top:4px">After ${esc(S.settings.cue)}, I practice Kodo for 10 minutes.</p></div>`
			: `<button class="card" style="width:100%;text-align:left" data-go="#prefs"><h2>Set your practice plan →</h2><p>People who decide exactly when and where they'll practice follow through far more often (Gollwitzer's implementation intentions). Takes 10 seconds.</p></button>`}
		<button class="btn ${due ? "primary" : ""} block" data-go="${due ? "#review" : "#practice-" + (TRACKS.find((t) => masteredCount(t))?.id || "luau")}" style="margin-bottom:6px">
			${due ? `Review ${due} card${due === 1 ? "" : "s"} due` : "All caught up · Mixed practice"}
		</button>
		<p class="small muted" style="margin:0 4px 4px">${due ? "Spaced review brings back what you're about to forget." : "Nothing is due. Reviews show up as you finish lessons."}</p>
		<div class="section-title">Languages</div>
		${TRACKS.map((t) => {
			const m = masteredCount(t), n = t.lessons.length;
			return `<button class="card track-card" data-go="#track-${t.id}">
				<div class="track-glyph" style="background:${t.color}">${esc(t.glyph)}</div>
				<div class="grow"><h2>${esc(t.name)}</h2><p>${esc(t.tagline)}</p><div class="bar" style="--accent:${t.color}"><i style="width:${(m / n) * 100}%;background:${t.color}"></i></div></div>
				<span class="chip">${m}/${n}</span></button>`;
		}).join("")}
		${SOON.map((t) => `<div class="card track-card locked"><div class="track-glyph" style="background:${t.color}">${esc(t.glyph)}</div><div class="grow"><h2>${esc(t.name)}</h2><p>${esc(t.tagline)}</p></div><span class="chip">Soon</span></div>`).join("")}
		<div class="section-title">Vocabulary</div>
		<button class="card gloss-promo" data-go="#glossary">
			<div class="promo-tiles">${["~=", "λ", "σ", "f( )"].map((sy, i) => symTile({ sym: sy, cat: ["luau", "general", "trading", "python"][i] }, "md")).join("")}</div>
			<div><h2>Glossary</h2><p>${GLOSSARY.length} terms and symbols, with a quiz and flashcards</p></div>
		</button>
		<div class="section-title">More</div>
		<div class="tools">
			<button class="tool" data-go="#methods"><b>The science</b><span>Why the lessons are built this way</span></button>
			<button class="tool" data-go="#notes"><b>My notes</b><span>Your own explanations</span></button>
		</div>`;
	bindGo();
	document.getElementById("themesBtn").onclick = openThemes;
}
function bindGo(root = $app) { root.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go))); }

// ───────────────────────── Track ─────────────────────────
function viewTrack(id) {
	const t = trackOf(id); if (!t) return go("#home");
	setAccent(t.color);
	const cur = currentLesson(t);
	const test = S.tests[t.id];
	$app.innerHTML = `
		<div class="topbar"><button class="icon-btn" data-go="#home" aria-label="Back">‹</button><div class="grow"><h1>${esc(t.name)}</h1><div class="sub">${masteredCount(t)} of ${t.lessons.length} lessons mastered</div></div></div>
		${cur >= 0 ? `<button class="btn primary block" data-go="#lesson-${t.lessons[cur].id}">${S.lessons[t.lessons[cur].id] ? "Retry" : "Start"}: ${esc(t.lessons[cur].title)}</button>` : `<div class="card"><h2>Track complete</h2><p>Keep it fresh with reviews and mixed practice.</p></div>`}
		<div class="section-title">Practice</div>
		<div class="tools">
			<button class="tool" data-go="#practice-${t.id}"><b>Mixed practice</b><span>Interleaved questions from lessons you've done</span></button>
			<button class="tool" data-go="#weak-${t.id}"><b>Weak spots</b><span>Targets what you miss most</span></button>
			<button class="tool" data-go="#test-${t.id}"><b>Proficiency test</b><span>${test ? `Last: ${Math.round(test.score * 100)}% · ${esc(test.level)}` : "Place out of what you already know"}</span></button>
			<button class="tool" data-go="#sandbox-${t.id}"><b>Sandbox</b><span>Run any ${esc(t.name)} code</span></button>
		</div>
		${LEVELS.map((lv) => {
			const ls = t.lessons.map((l, i) => ({ l, i })).filter((x) => x.l.level === lv);
			if (!ls.length) return "";
			return `<div class="section-title">${lv}</div><div class="level">${ls.map(({ l, i }) => {
				const p = S.lessons[l.id];
				const open = lessonUnlocked(t, i);
				const cls = p?.mastered ? "mastered" : i === cur ? "current" : !open ? "locked" : "";
				return `<button class="lesson-row ${cls}" ${open ? `data-go="#lesson-${l.id}"` : "disabled"}>
					<div class="num">${p?.mastered ? "✓" : open ? i + 1 : "🔒"}</div>
					<div class="grow"><b>${esc(l.title)}</b><div class="small muted">${p ? `Best ${Math.round(p.best * 100)}%${p.mastered ? " · mastered" : ` · ${Math.round(MASTERY * 100)}% to master`}` : open ? `${l.items.length} steps` : "Master the previous lesson to unlock"}</div></div>
				</button>`;
			}).join("")}</div>`;
		}).join("")}`;
	bindGo();
}

// ───────────────────────── Session building ─────────────────────────
function entry(key) { const x = INDEX.get(key); return { key, ...x, lang: x.track.runtime, prelude: x.lesson.prelude || "" }; }
function newSession(mode, entries, extra = {}) {
	session = { mode, queue: entries, i: 0, results: {}, xp: 0, retries: {}, ...extra };
	history.replaceState(null, "", "#session");
	route();
}
function startLesson(id) {
	const x = lessonOf(id); if (!x) return go("#home");
	const idx = x.track.lessons.indexOf(x.lesson);
	if (!lessonUnlocked(x.track, idx)) return go(`#track-${x.track.id}`);
	newSession("lesson", x.lesson.items.map((_, i) => entry(`${id}:${i}`)), { track: x.track, lesson: x.lesson });
}
function startReview() {
	const keys = shuffle(dueCards()).slice(0, 20);
	if (!keys.length) { toast("Nothing due right now"); return go("#home"); }
	newSession("review", keys.map(entry));
}
function practicePool(track) {
	const keys = [];
	for (const l of track.lessons) if (S.lessons[l.id]) l.items.forEach((it, i) => { if (REVIEWABLE.has(it.t)) keys.push(`${l.id}:${i}`); });
	return keys;
}
function startPractice(id, weak) {
	const t = trackOf(id); if (!t) return go("#home");
	let keys = practicePool(t);
	if (!keys.length) { toast("Finish a lesson first: practice draws from lessons you've done"); return go(`#track-${t.id}`); }
	if (weak) {
		const scored = keys.filter((k) => S.cards[k]).sort((a, b) => (S.cards[a].ef - S.cards[a].lapses * 0.3) - (S.cards[b].ef - S.cards[b].lapses * 0.3));
		const weakOnes = scored.filter((k) => S.cards[k].lapses > 0 || S.cards[k].ef < 2.5);
		keys = (weakOnes.length ? weakOnes : scored).slice(0, 10);
		if (!weakOnes.length) toast("No weak spots yet, so here's your lowest-rated material");
	} else keys = shuffle(keys).slice(0, 10);
	newSession(weak ? "weak" : "practice", shuffle(keys).map(entry), { track: t });
}
function startTest(id) {
	const t = trackOf(id); if (!t) return go("#home");
	const keys = [];
	for (const lv of LEVELS) {
		const pool = [];
		for (const l of t.lessons.filter((x) => x.level === lv)) l.items.forEach((it, i) => { if (["predict", "mcq", "bug", "fill"].includes(it.t)) pool.push(`${l.id}:${i}`); });
		keys.push(...shuffle(pool).slice(0, Math.round(t.test.size / LEVELS.length)));
	}
	newSession("test", keys.map(entry), { track: t });
}

// ───────────────────────── Session rendering ─────────────────────────
function renderSession() {
	const s = session;
	if (s.i >= s.queue.length) return finishSession();
	const e = s.queue[s.i];
	setAccent(e.track.color);
	const label = s.mode === "symquiz" ? `Symbol quiz${s.streak > 1 ? ` · ${s.streak} in a row` : ""}` : e.item.t === "term" ? `Vocabulary · ${catName(e.item.g.cat)}` : KIND_LABEL[e.item.t] + (s.mode === "review" || s.mode === "practice" || s.mode === "weak" ? ` · ${e.track.name} · ${e.lesson.title}` : "");
	$app.innerHTML = `
		<div class="session-top">
			<button class="icon-btn" id="quit" aria-label="Quit">✕</button>
			<div class="progress"><i style="width:${(s.i / s.queue.length) * 100}%"></i></div>
			<span class="small muted">${s.i + 1}/${s.queue.length}</span>
		</div>
		<div class="session-body"><div class="kind">${esc(label)}</div><div id="item"></div></div>
		<div class="sheet" id="sheet"><div class="sheet-inner"><button class="btn primary block" id="check" disabled>Check</button></div></div>`;
	document.getElementById("quit").onclick = async () => {
		if (s.mode === "lesson" && s.i > 0 && !(await ask("Leave this lesson? Your progress in it won't be saved.", "Leave", "Stay"))) return;
		if (s.mode !== "lesson" && Object.keys(s.results).length) save();
		session = null;
		go(s.mode === "symquiz" || s.mode === "vocab" ? "#glossary" : s.track ? `#track-${s.track.id}` : "#home");
	};
	const ctl = mountItem(document.getElementById("item"), e, s.mode);
	const checkBtn = document.getElementById("check");
	ctl.onChange = () => { checkBtn.disabled = !ctl.ready(); };
	checkBtn.onclick = async () => {
		if (!ctl.ready()) return;
		checkBtn.disabled = true;
		const res = await ctl.check();
		if (res.retry) { showSheet(e, res, ctl); return; }
		showSheet(e, res, ctl);
	};
	if (e.item.t === "learn" && s.mode === "lesson") checkBtn.textContent = "Check";
}

function showSheet(e, res, ctl) {
	const s = session;
	const item = e.item;
	const sheet = document.getElementById("sheet");
	const isPre = item.t === "pre";
	const first = !(e.key in s.results);
	if (res.retry) {
		s.results[e.key] = s.results[e.key] ?? { first: false };
		sheet.className = "sheet bad";
		sheet.innerHTML = `<div class="sheet-inner"><div class="verdict">Not yet</div><div class="why">${res.detail || ""}</div><button class="btn block" id="again">Try again</button></div>`;
		document.getElementById("again").onclick = () => {
			sheet.className = "sheet";
			sheet.innerHTML = `<div class="sheet-inner"><button class="btn primary block" id="check">Check</button></div>`;
			const btn = document.getElementById("check");
			ctl.onChange = () => { btn.disabled = !ctl.ready(); };
			btn.onclick = async () => { btn.disabled = true; showSheet(e, await ctl.check(), ctl); };
			ctl.retryShown && ctl.retryShown();
		};
		return;
	}
	const firstRight = first && res.correct && res.firstOverride !== false;
	if (!isPre && first) s.results[e.key] = { first: firstRight };
	if (!isPre && res.correct) s.xp += firstRight ? (item.t === "write" ? 20 : 10) : 4;
	if (isPre) s.xp += 2;
	const good = isPre || res.correct;
	if (s.mode === "symquiz" && first) { s.streak = res.correct ? (s.streak || 0) + 1 : 0; s.bestStreak = Math.max(s.bestStreak || 0, s.streak); }
	// "Didn't know" on a flashcard is an honest self-rating, not a wrong answer.
	const honest = item.t === "term" && !res.correct;
	let verdict = isPre ? (res.correct ? "Good guess!" : "Now you know.") : honest ? pick(["Now you know it.", "Good call being honest.", "Noted. This one's coming back."]) : res.correct ? pick(["Correct.", "Nice.", "Exactly.", "Locked in.", "Clean."]) : "Not quite.";
	if (s.mode === "symquiz" && res.correct && s.streak > 1) verdict += ` ${s.streak} in a row!`;
	const why = `${res.detail ? `${res.detail}` : ""}${item.why ? `<div style="margin-top:6px">${esc(item.why)}</div>` : ""}${isPre ? `<div class="small muted" style="margin-top:8px">Guessing before you're taught makes the real answer stick better, even when the guess is wrong.</div>` : ""}${honest ? `<div class="small muted">It'll come back soon, and each time it'll stick a bit better.</div>` : ""}`;
	sheet.className = `sheet ${honest ? "neutral" : good ? "good" : "bad"}`;
	const reviewish = ["review", "practice", "weak", "vocab"].includes(s.mode);
	let buttons = `<button class="btn ${honest ? "primary" : good ? "good" : "bad"} block" id="next">Continue</button>`;
	if (reviewish && res.correct && REVIEWABLE.has(item.t)) {
		buttons = `<div class="btn-row rate"><button class="btn" data-q="3">Hard<small>sooner</small></button><button class="btn good" data-q="4">Good<small>normal</small></button><button class="btn" data-q="5">Easy<small>later</small></button></div>`;
	}
	sheet.innerHTML = `<div class="sheet-inner"><div class="verdict">${verdict}</div><div class="why">${why}</div>${buttons}</div>`;
	const advance = (q) => {
		if (reviewish && REVIEWABLE.has(item.t)) {
			if (first || !res.correct) schedule(e.key, res.correct ? q : 1);
			if (!res.correct && !s.retries[e.key]) { s.retries[e.key] = 1; s.queue.push(e); }
			save();
		}
		if (s.mode === "lesson" && !isPre && !res.correct && item.t !== "write") {
			const n = s.retries[e.key] || 0;
			if (n < 2) { s.retries[e.key] = n + 1; s.queue.push(e); }
		}
		s.i += 1;
		renderSession();
	};
	sheet.querySelectorAll("[data-q]").forEach((b) => (b.onclick = () => advance(Number(b.dataset.q))));
	const nb = document.getElementById("next"); if (nb) nb.onclick = () => advance(4);
	if (!good && !honest) { const it = document.getElementById("item"); it.classList.add("shake"); setTimeout(() => it.classList.remove("shake"), 400); }
}

// ───────────────────────── Item controllers ─────────────────────────
function mountItem(root, e, mode) {
	const { item, lang } = e;
	const ctl = { onChange: () => {}, ready: () => false, check: async () => ({ correct: false }) };
	const changed = () => ctl.onChange();

	const optionsBlock = (opts, a, asCode) => {
		const order = shuffle(opts.map((o, i) => i));
		let sel = null;
		const html = `<div class="opts">${order.map((i) => `<button class="opt" data-i="${i}">${asCode ? `<pre>${esc(opts[i])}</pre>` : esc(opts[i])}</button>`).join("")}</div>`;
		const bind = () => root.querySelectorAll(".opt").forEach((b) => (b.onclick = () => {
			if (ctl.locked) return;
			root.querySelectorAll(".opt").forEach((x) => x.classList.remove("sel"));
			b.classList.add("sel"); sel = Number(b.dataset.i); changed();
		}));
		const grade = () => {
			ctl.locked = true;
			root.querySelectorAll(".opt").forEach((b) => { const i = Number(b.dataset.i); if (i === a) b.classList.add("right"); else if (i === sel) b.classList.add("wrong"); });
			return sel === a;
		};
		return { html, bind, grade, get sel() { return sel; } };
	};

	if (item.t === "pre" || item.t === "mcq") {
		const ob = optionsBlock(item.opts, item.a, !!item.codeOpts);
		root.innerHTML = `<p class="q">${esc(item.q)}</p>${item.sym ? symTile({ sym: item.sym, cat: item.symCat }, "xl") : ""}${ob.html}`;
		if (item.codeOpts) root.querySelector(".opts").classList.add("symopts");
		ob.bind();
		ctl.ready = () => ob.sel !== null;
		ctl.check = async () => { const ok = ob.grade(); return { correct: ok, detail: ok ? "" : `<b>Answer:</b> ${esc(item.opts[item.a])}` }; };
	}

	else if (item.t === "term") {
		const g = item.g;
		let revealed = false, knew = null;
		const draw = () => {
			root.innerHTML = `<p class="q">What's this called, and what does it do?</p>
				${symTile(g, "xl")}
				<p class="small muted" style="text-align:center;margin:-6px 0 14px">${esc(catName(g.cat))}</p>
				${!revealed ? `<button class="btn block" id="reveal">Reveal</button>` : `
				<div class="card gloss-reveal"><h2>${esc(g.term)}</h2><p style="color:var(--text);margin-bottom:10px">${esc(g.def)}</p><pre class="code">${hl(g.ex, g.lang)}</pre>${vsHTML(g)}</div>
				<p class="small muted" style="margin:0 2px 8px">Be honest. It keeps your schedule accurate.</p>
				<div class="btn-row"><button class="btn" data-k="0">Didn't know</button><button class="btn good" data-k="1">Knew it</button></div>`}`;
			const rb = root.querySelector("#reveal");
			if (rb) rb.onclick = () => { revealed = true; draw(); };
			root.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => {
				if (ctl.locked) return;
				knew = b.dataset.k === "1"; ctl.locked = true; changed();
				document.getElementById("check")?.click();
			}));
		};
		draw();
		ctl.ready = () => revealed && knew !== null;
		ctl.check = async () => ({ correct: knew });
	}

	else if (item.t === "predict") {
		const ob = optionsBlock(item.opts, item.a, true);
		root.innerHTML = `<p class="q">What does this print?</p>${codeLines(item.code, lang)}${ob.html}`;
		ob.bind();
		ctl.ready = () => ob.sel !== null;
		ctl.check = async () => ({ correct: ob.grade() });
	}

	else if (item.t === "learn") {
		const quick = mode !== "lesson";
		let step = quick ? item.steps.length : 0;
		const ob = optionsBlock(item.explain.opts, item.explain.a, false);
		const draw = () => {
			const s = item.steps[step - 1];
			root.innerHTML = `${quick ? "" : `<p class="text">${esc(item.text)}</p>`}${codeLines(item.code, lang)}
				${!quick && step < item.steps.length ? `<div class="step-note">${s ? `<b>Line ${s[0]}:</b> ${esc(s[1])}` : "<span class='muted'>Step through the code line by line. Read each line before you tap.</span>"}</div><button class="btn block" id="stepbtn">${step === 0 ? "Walk me through it" : "Next line"} ▸</button>` : ""}
				${step >= item.steps.length ? `${!quick && s ? `<div class="step-note"><b>Line ${s[0]}:</b> ${esc(s[1])}</div>` : ""}<p class="q" style="margin-top:6px">Explain it to yourself: ${esc(item.explain.q)}</p>${ob.html}` : ""}`;
			if (s) root.querySelectorAll(`.code-line[data-line="${s[0]}"]`).forEach((l) => l.classList.add("hl"));
			const sb = root.querySelector("#stepbtn"); if (sb) sb.onclick = () => { step++; draw(); };
			if (step >= item.steps.length) ob.bind();
		};
		draw();
		ctl.ready = () => step >= item.steps.length && ob.sel !== null;
		ctl.check = async () => { const ok = ob.grade(); return { correct: ok, detail: `${ok ? "" : `<b>Answer:</b> ${esc(item.explain.opts[item.explain.a])}<br>`}${esc(item.explain.why)}` }; };
	}

	else if (item.t === "fill") {
		const parts = item.code.split("___");
		const pre = parts.map((p, i) => hl(p, lang) + (i < parts.length - 1 ? `<input class="blank" data-b="${i}" size="4" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="blank ${i + 1}">` : "")).join("");
		root.innerHTML = `<p class="q">${esc(item.q)}</p><pre class="code">${pre}</pre>`;
		const inputs = [...root.querySelectorAll(".blank")];
		inputs.forEach((inp) => inp.addEventListener("input", () => { inp.size = Math.max(4, inp.value.length + 1); changed(); }));
		inputs.forEach((inp, i) => inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); if (inputs[i + 1]) inputs[i + 1].focus(); else document.getElementById("check")?.click(); } }));
		setTimeout(() => inputs[0]?.focus({ preventScroll: true }), 50);
		ctl.ready = () => inputs.every((i) => i.value.trim() !== "");
		ctl.check = async () => {
			let all = true;
			inputs.forEach((inp, i) => {
				const acc = [].concat(item.blanks[i]).map(norm);
				const ok = acc.includes(norm(inp.value));
				inp.classList.add(ok ? "right" : "wrong"); inp.disabled = true;
				all = all && ok;
			});
			const ans = item.blanks.map((b) => esc([].concat(b)[0])).join(", ");
			return { correct: all, detail: all ? "" : `<b>Answer:</b> <code>${ans}</code>` };
		};
	}

	else if (item.t === "parsons") {
		let order = shuffle(item.lines.map((_, i) => i));
		if (order.every((v, i) => item.lines[v] === item.lines[i]) && item.lines.length > 1) order = order.reverse();
		const placed = [];
		const draw = () => {
			const pool = order.filter((i) => !placed.includes(i));
			root.innerHTML = `<p class="q">${esc(item.q)}</p>
				<div class="zone-label">Your program (tap a line to send it back)</div>
				<div class="parsons-zone ${placed.length ? "filled" : ""}" id="ans">${placed.map((i, k) => `<button class="pline placed" data-k="${k}">${hl(item.lines[i], lang) || " "}</button>`).join("") || `<div class="small muted" style="padding:10px">Tap lines below in the order they should run.</div>`}</div>
				<div class="zone-label">Lines</div>
				<div class="parsons-zone filled" id="pool">${pool.map((i) => `<button class="pline" data-i="${i}">${hl(item.lines[i], lang) || " "}</button>`).join("") || `<div class="small muted" style="padding:10px">All placed.</div>`}</div>`;
			if (ctl.locked) return;
			root.querySelectorAll("#pool .pline").forEach((b) => (b.onclick = () => { placed.push(Number(b.dataset.i)); draw(); changed(); }));
			root.querySelectorAll("#ans .pline").forEach((b) => (b.onclick = () => { placed.splice(Number(b.dataset.k), 1); draw(); changed(); }));
		};
		draw();
		ctl.ready = () => placed.length === item.lines.length;
		ctl.check = async () => {
			ctl.locked = true;
			const ok = placed.every((i, k) => item.lines[i] === item.lines[k]);
			root.querySelectorAll("#ans .pline").forEach((b, k) => { b.style.borderColor = item.lines[placed[k]] === item.lines[k] ? "var(--good)" : "var(--bad)"; });
			return { correct: ok, detail: ok ? "" : `<b>Correct order:</b><pre class="code">${hl(item.lines.join("\n"), lang)}</pre>` };
		};
	}

	else if (item.t === "bug") {
		let sel = null;
		root.innerHTML = `<p class="q">${esc(item.q)}</p>${codeLines(item.code, lang, { tap: true })}`;
		root.querySelectorAll(".code-line").forEach((l) => (l.onclick = () => {
			if (ctl.locked) return;
			root.querySelectorAll(".code-line").forEach((x) => x.classList.remove("hl"));
			l.classList.add("hl"); sel = Number(l.dataset.line); changed();
		}));
		ctl.ready = () => sel !== null;
		ctl.check = async () => {
			ctl.locked = true;
			root.querySelectorAll(".code-line").forEach((x) => { x.classList.remove("hl"); const n = Number(x.dataset.line); if (n === item.line) x.classList.add("pick-good"); else if (n === sel) x.classList.add("pick-bad"); });
			const ok = sel === item.line;
			return { correct: ok, detail: `${ok ? "" : `<b>The bug is on line ${item.line}.</b> `}Fix:<pre class="code">${hl(item.fix, lang)}</pre>` };
		};
	}

	else if (item.t === "write") {
		let fails = 0, gaveUp = false;
		const draftKey = `kodo-draft-${e.key}`;
		root.innerHTML = `<p class="q">${esc(item.q)}</p>
			${editorHTML(localStorage.getItem(draftKey) ?? item.starter ?? "", lang)}
			<div class="btn-row" style="margin-top:4px"><button class="btn" id="run">▶ Run</button><button class="btn" id="hint" style="display:none">Hint</button><button class="btn" id="sol" style="display:none">Show solution</button></div>
			<div class="console" id="con"><span class="dim">Output appears here. Run as often as you like. Check when you think it's right.</span></div>`;
		const ed = root.querySelector(".editor");
		bindEditor(root, ed, lang, () => { localStorage.setItem(draftKey, ed.value); changed(); });
		const con = root.querySelector("#con");
		root.querySelector("#run").onclick = async () => {
			con.innerHTML = `<span class="spinner"></span> <span class="dim">Running…</span>`;
			const r = await runCode(lang, ed.value, { prelude: e.prelude }, (m) => (con.innerHTML = `<span class="spinner"></span> <span class="dim">${esc(m)}</span>`));
			con.innerHTML = consoleHTML(r);
		};
		root.querySelector("#hint").onclick = () => { con.innerHTML = `<span class="dim">Hint:</span> ${esc(item.hint || "Re-read the task and compare your output with the expected output exactly.")}`; };
		root.querySelector("#sol").onclick = () => {
			gaveUp = true; ed.value = item.solution; localStorage.setItem(draftKey, ed.value); changed();
			con.innerHTML = `<span class="dim">This is a worked solution. Read it line by line, then press Check. This item will come back in review.</span>`;
		};
		ctl.retryShown = () => { root.querySelector("#hint").style.display = ""; if (fails >= 2) root.querySelector("#sol").style.display = ""; };
		ctl.ready = () => ed.value.trim().length > 0;
		ctl.check = async () => {
			con.innerHTML = `<span class="spinner"></span> <span class="dim">Checking…</span>`;
			const r = await runCode(lang, ed.value, { prelude: e.prelude, tests: item.tests || "" }, (m) => (con.innerHTML = `<span class="spinner"></span> <span class="dim">${esc(m)}</span>`));
			con.innerHTML = consoleHTML(r);
			const missing = (item.must || []).filter((m) => !new RegExp(m, "m").test(ed.value));
			const outOk = r.ok && r.out.trim() === item.expect.trim();
			if (outOk && !missing.length) {
				localStorage.removeItem(draftKey);
				return { correct: true, detail: gaveUp ? "Solution studied. This counts as a miss toward mastery." : fails ? "Got there. Pushing through mistakes is how this sticks." : "", firstOverride: fails === 0 && !gaveUp };
			}
			fails++;
			let detail = "";
			if (!r.ok) detail = `<b>Error:</b> <code>${esc(r.err)}</code>`;
			else if (!outOk) detail = `<div class="diff"><div><div>Expected</div><pre class="code">${esc(item.expect)}</pre></div><div><div>Yours</div><pre class="code">${esc(r.out || "(nothing)")}</pre></div></div>`;
			else detail = `Your output is right, but the task asks for a specific technique or signature. Re-read the instructions.${item.hint ? `<br><span class="small">Hint: ${esc(item.hint)}</span>` : ""}`;
			return { correct: false, retry: true, detail };
		};
	}
	return ctl;
}

function consoleHTML(r) {
	if (!r) return "";
	let h = r.out ? esc(r.out) : r.ok ? `<span class="dim">(no output)</span>` : "";
	if (!r.ok) h += `${h ? "\n" : ""}<span class="err">${esc(r.err)}</span>`;
	return h;
}
function editorHTML(value, lang) {
	const keys = lang === "luau"
		? ["⇥", "(", ")", "{", "}", "[", "]", '"', "=", ".", ":", "..", "--", "~=", "#", "_", "+=", "end"]
		: ["⇥", "(", ")", "[", "]", "{", "}", '"', ":", "=", ".", "_", "#", "**", "->", "==", "f\"", "self"];
	return `<div class="keybar">${keys.map((k) => `<button type="button" data-k="${esc(k)}">${esc(k)}</button>`).join("")}</div>
		<textarea class="editor" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off">${esc(value)}</textarea>`;
}
function bindEditor(root, ed, lang, onInput) {
	const indent = lang === "python" ? "    " : "\t";
	const insert = (text) => {
		const s = ed.selectionStart, en = ed.selectionEnd;
		ed.setRangeText(text, s, en, "end");
		ed.focus(); onInput();
	};
	root.querySelectorAll(".keybar button").forEach((b) => {
		b.addEventListener("mousedown", (ev) => ev.preventDefault());
		b.onclick = () => insert(b.dataset.k === "⇥" ? indent : b.dataset.k);
	});
	ed.addEventListener("input", onInput);
	ed.addEventListener("keydown", (ev) => {
		if (ev.key === "Tab") { ev.preventDefault(); insert(indent); }
		else if (ev.key === "Enter") {
			ev.preventDefault();
			const before = ed.value.slice(0, ed.selectionStart);
			const line = before.split("\n").pop();
			let ws = line.match(/^\s*/)[0];
			const t = line.trim();
			if (lang === "python" ? /:\s*(#.*)?$/.test(t) : /(\bthen|\bdo|\belse|\brepeat|function\s*[\w.:]*\([^)]*\)[^)]*|\{)$/.test(t)) ws += indent;
			insert("\n" + ws);
		}
	});
}

// ───────────────────────── Finish ─────────────────────────
function finishSession() {
	const s = session;
	const keys = Object.keys(s.results);
	const firstRight = keys.filter((k) => s.results[k].first).length;
	const gradable = s.mode === "lesson" ? s.lesson.items.filter((it) => GRADABLE.has(it.t)).length : keys.length;
	const score = gradable ? firstRight / gradable : 1;
	addXP(s.xp); touchStreak();
	let body = "";
	if (s.mode === "lesson") {
		const L = s.lesson;
		const prev = S.lessons[L.id];
		const mastered = score >= MASTERY;
		S.lessons[L.id] = { best: Math.max(prev?.best || 0, score), mastered: !!(prev?.mastered || mastered), attempts: (prev?.attempts || 0) + 1, last: Date.now() };
		let scheduled = 0;
		L.items.forEach((it, i) => {
			const key = `${L.id}:${i}`;
			if (!REVIEWABLE.has(it.t)) return;
			if (S.cards[key] && prev) { if (!s.results[key]?.first) schedule(key, 1); return; }
			schedule(key, s.results[key]?.first ? 4 : 1); scheduled++;
		});
		let vocab = 0;
		for (const g of GLOSSARY) if (g.lesson === L.id && !S.cards[`g:${g.id}`]) { addTermCard(g.id, Date.now() + DAY); vocab++; }
		save();
		const idx = s.track.lessons.indexOf(L);
		const next = s.track.lessons[idx + 1];
		body = `
			<div class="big-score">${Math.round(score * 100)}%</div>
			<p class="muted" style="text-align:center;margin:4px 0 14px">${firstRight}/${gradable} right first try · +${s.xp} XP</p>
			<div class="card" style="border-color:${mastered ? "var(--good)" : "var(--warn)"}"><h2>${mastered ? "Mastered" : "Not yet mastered"}</h2><p>${mastered ? `You cleared the ${Math.round(MASTERY * 100)}% bar. ${next ? `"${esc(next.title)}" is unlocked.` : "That's the whole track!"}` : `You need ${Math.round(MASTERY * 100)}% to move on. Students who master each step before advancing learn much faster overall (Bloom's mastery learning). A retry now, while it's fresh, is the fastest path.`}</p></div>
			<div class="master"><div class="small muted">MASTER'S NOTE</div><div class="who">${esc(L.master.who)}</div><div>${esc(L.master.note)}</div></div>
			<div class="section-title" style="margin-top:6px">Explain it in your own words</div>
			<p class="small muted" style="margin:0 4px 8px">${esc(L.recap)} Writing your own explanation is one of the strongest memory boosters there is.</p>
			<textarea class="note" id="note" placeholder="Type your explanation…">${esc(S.notes[L.id] || "")}</textarea>
			<p class="small muted" style="margin:8px 4px 14px">${scheduled ? `${scheduled} cards added to your spaced review.` : ""}${vocab ? ` ${vocab} glossary term${vocab === 1 ? "" : "s"} too.` : ""}</p>
			<div class="btn-row">${mastered && next ? `<button class="btn primary" id="done" data-to="#lesson-${next.id}">Next lesson</button>` : `<button class="btn primary" id="done" data-to="#lesson-${L.id}">${mastered ? "Done" : "Retry now"}</button>`}<button class="btn" id="done2" data-to="#track-${s.track.id}">Back to track</button></div>`;
	} else if (s.mode === "test") {
		const byLevel = {};
		for (const k of keys) { const lv = INDEX.get(k).lesson.level; byLevel[lv] = byLevel[lv] || [0, 0]; byLevel[lv][1]++; if (s.results[k].first) byLevel[lv][0]++; }
		let placed = "None yet";
		const passed = [];
		for (const lv of LEVELS) { const [r, n] = byLevel[lv] || [0, 0]; if (n && r / n >= MASTERY) { passed.push(lv); placed = lv; } else break; }
		for (const l of s.track.lessons) if (passed.includes(l.level)) S.unlocked[l.id] = true;
		const firstAfter = s.track.lessons.find((l) => !passed.includes(l.level));
		if (firstAfter) S.unlocked[firstAfter.id] = true;
		S.tests[s.track.id] = { score, level: placed, at: Date.now() };
		save();
		body = `<div class="big-score">${Math.round(score * 100)}%</div>
			<p class="muted" style="text-align:center;margin:4px 0 14px">${esc(s.track.name)} proficiency</p>
			${LEVELS.map((lv) => { const [r, n] = byLevel[lv] || [0, 0]; return `<div class="card row"><div class="grow"><b>${lv}</b><div class="small muted">${r}/${n} correct</div></div><span class="chip ${n && r / n >= MASTERY ? "good" : "warn"}">${n && r / n >= MASTERY ? "Passed" : "Learn"}</span></div>`; }).join("")}
			<div class="card"><h2>Placement: ${esc(placed)}</h2><p>${passed.length ? `Lessons in ${passed.join(" and ")} are unlocked. Skim them or jump ahead. Mastery still requires completing them.` : "Start from the first lesson. You'll fly through what you know."}</p></div>
			<button class="btn primary block" id="done" data-to="#track-${s.track.id}">Back to ${esc(s.track.name)}</button>`;
	} else {
		save();
		body = `<div class="big-score">${Math.round(score * 100)}%</div>
			<p class="muted" style="text-align:center;margin:4px 0 14px">${firstRight}/${keys.length} right · +${s.xp} XP</p>
			<div class="card"><h2>${s.mode === "review" || s.mode === "vocab" ? "Review complete" : s.mode === "symquiz" ? `Best streak: ${s.bestStreak || 0}` : "Practice complete"}</h2><p>${s.mode === "review" || s.mode === "vocab" ? "Each card is rescheduled: the ones you knew come back in days or weeks, and the ones you missed come back soon." : s.mode === "symquiz" ? "Missed a few? Tap a term in the glossary and add it to review. Recognizing symbols on sight is what makes reading code fast." : "Mixing topics feels harder than doing one at a time. That's the point: it trains you to pick the right tool, not just repeat the last one."}</p></div>
			${s.mode === "symquiz" ? `<div class="btn-row"><button class="btn primary" id="done" data-to="#symquiz-${esc(s.cat || "all")}">Play again</button><button class="btn" id="done2" data-to="#glossary">Glossary</button></div>` : `<button class="btn primary block" id="done" data-to="${s.mode === "vocab" ? "#glossary" : s.track ? `#track-${s.track.id}` : "#home"}">Done</button>`}`;
	}
	$app.innerHTML = `<div class="topbar"><h1>${s.mode === "lesson" ? esc(s.lesson.title) : s.mode === "test" ? "Test results" : "Session complete"}</h1></div>${body}`;
	const saveNote = () => { const n = document.getElementById("note"); if (n && s.lesson) { S.notes[s.lesson.id] = n.value.trim(); save(); } };
	["done", "done2"].forEach((id) => { const b = document.getElementById(id); if (b) b.onclick = () => { saveNote(); session = null; go(b.dataset.to); }; });
}

// ───────────────────────── Sandbox ─────────────────────────
function viewSandbox(id) {
	const t = trackOf(id); if (!t) return go("#home");
	setAccent(t.color);
	const k = `kodo-sandbox-${t.id}`;
	const starter = t.runtime === "luau" ? `--!strict\nlocal function greet(name: string): string\n\treturn \`Hello, {name}!\`\nend\nprint(greet("Kodo"))\n` : `def greet(name: str) -> str:\n    return f"Hello, {name}!"\n\nprint(greet("Kodo"))\n`;
	$app.innerHTML = `<div class="topbar"><button class="icon-btn" data-go="#track-${t.id}" aria-label="Back">‹</button><div class="grow"><h1>${esc(t.name)} sandbox</h1><div class="sub">${t.runtime === "luau" ? "Real Luau VM. Roblox engine APIs aren't available here." : "Real CPython in your browser"}</div></div></div>
		${editorHTML(localStorage.getItem(k) ?? starter, t.runtime)}
		${t.runtime === "luau" ? `<label class="small muted" style="display:flex;gap:8px;align-items:center;margin:8px 2px"><input type="checkbox" id="mock"> Include Kodo's task + Signal mocks</label>` : ""}
		<div class="btn-row" style="margin-top:6px"><button class="btn primary" id="run">▶ Run</button><button class="btn" id="reset">Reset</button></div>
		<div class="console" id="con"><span class="dim">Output appears here.</span></div>`;
	bindGo();
	const ed = $app.querySelector(".editor");
	bindEditor($app, ed, t.runtime, () => localStorage.setItem(k, ed.value));
	const con = $app.querySelector("#con");
	$app.querySelector("#run").onclick = async () => {
		con.innerHTML = `<span class="spinner"></span> <span class="dim">Running…</span>`;
		const prelude = $app.querySelector("#mock")?.checked ? t.lessons.find((l) => l.prelude)?.prelude || "" : "";
		const r = await runCode(t.runtime, ed.value, { prelude }, (m) => (con.innerHTML = `<span class="spinner"></span> <span class="dim">${esc(m)}</span>`));
		con.innerHTML = consoleHTML(r);
	};
	$app.querySelector("#reset").onclick = () => { ed.value = starter; localStorage.setItem(k, starter); };
}

// ───────────────────────── Methods ─────────────────────────
const METHODS = [
	["Spaced repetition", "Hermann Ebbinghaus · Piotr Woźniak (SM-2)", "Memory fades on a predictable \"forgetting curve\". Reviewing just before you'd forget resets the curve and makes it flatter each time.", "Every question you answer becomes a review card on an SM-2 schedule: 1 day, 3 days, then intervals that grow with how easy you rate it."],
	["Retrieval practice", "Henry Roediger & Jeffrey Karpicke", "Pulling an answer out of memory strengthens it far more than re-reading. In their studies, students who tested themselves remembered much more a week later than students who re-studied.", "Almost every step makes you produce an answer: predict output, fill code, order lines, write programs."],
	["Worked examples → fading", "John Sweller (cognitive load theory)", "Beginners learn faster from studying solved examples than from solving problems from scratch, which overloads working memory. Support is then gradually removed.", "Each lesson goes worked example → fill-in-the-blank → reorder → write it yourself. Stuck on a write? You get a worked solution to study."],
	["Self-explanation", "Michelene Chi", "Learners who explain each step to themselves understand and transfer much better than those who just read.", "Worked examples end with a \"why\" question, and every lesson ends with you explaining the idea in your own words."],
	["Pretesting", "Nate Kornell, Robert Bjork et al.", "Trying to answer before you're taught, even when you guess wrong, improves later learning of that material.", "Every lesson opens with a \"Guess first\" question that's never scored against you."],
	["Interleaving & desirable difficulties", "Robert & Elizabeth Bjork · Doug Rohrer", "Mixing problem types feels harder but produces better long-term retention and teaches you to choose the right method.", "Reviews and Mixed practice shuffle topics, and even languages. Some questions directly contrast Luau with Python."],
	["Mastery learning", "Benjamin Bloom", "Students who must master each unit (about 80%) before moving on outperform those who move at a fixed pace. Bloom's tutoring research is where his famous \"2 sigma\" finding comes from.", "You need 80% right on first try to unlock the next lesson. Missed items come back at the end of the lesson."],
	["Deliberate practice", "K. Anders Ericsson", "Expert performance comes from focused practice on your specific weaknesses, with immediate feedback, not from more repetitions of what's easy.", "Weak spots builds sessions from the cards you miss most. Feedback is instant and explains why."],
	["Metacognitive ratings", "Nate Kornell & Robert Bjork", "Judging how well you know something, and checking that judgment against reality, sharpens study decisions.", "In reviews you rate each card Hard, Good or Easy, which tunes its next interval."],
	["Implementation intentions", "Peter Gollwitzer", "\"After X, I will do Y\" plans substantially raise follow-through compared with vague goals.", "Your practice plan lives on the home screen, next to a daily XP goal and streak."],
	["Chunking & segmenting", "George Miller · Richard Mayer", "Working memory holds only a few items at once. Material broken into small segments that you control is learned better.", "Lessons have 7 to 8 short steps, and worked examples reveal one line at a time at your pace."]
];
function viewMethods() {
	$app.innerHTML = `<div class="topbar"><button class="icon-btn" data-go="#home" aria-label="Back">‹</button><div class="grow"><h1>The science</h1><div class="sub">Why Kodo is built the way it is</div></div></div>
		<div class="card"><p style="color:var(--text)">These are among the best-replicated findings in the psychology of learning. No method makes coding effortless, but together they make each hour of practice count for much more than reading tutorials or watching videos.</p></div>
		${METHODS.map(([name, who, what, inapp]) => `<div class="card method"><h3>${esc(name)}</h3><div class="who">${esc(who)}</div><p>${esc(what)}</p><div class="inapp"><b>In Kodo:</b> ${esc(inapp)}</div></div>`).join("")}`;
	bindGo();
}

// ───────────────────────── Notes ─────────────────────────
function viewNotes() {
	const entries = Object.entries(S.notes).filter(([, v]) => v);
	$app.innerHTML = `<div class="topbar"><button class="icon-btn" data-go="#home" aria-label="Back">‹</button><div class="grow"><h1>My notes</h1><div class="sub">Your explanations, in your words</div></div></div>
		${entries.length ? entries.map(([id, v]) => { const x = lessonOf(id); return x ? `<div class="card"><div class="small muted">${esc(x.track.name)} · ${esc(x.lesson.level)}</div><h2>${esc(x.lesson.title)}</h2><p style="white-space:pre-wrap;color:var(--text)">${esc(v)}</p></div>` : ""; }).join("") : `<div class="card"><p>Finish a lesson and write your explanation. It'll show up here.</p></div>`}`;
	bindGo();
}

// ───────────────────────── Glossary ─────────────────────────
function symTile(g, size = "") {
	const len = [...String(g.sym)].length;
	const lc = len <= 3 ? "" : len <= 6 ? " len-m" : len <= 10 ? " len-l" : " len-xl";
	return `<div class="sym ${size} cat-${esc(g.cat || "general")}${lc}" aria-hidden="true"><span>${esc(g.sym)}</span></div>`;
}
function vsHTML(g) {
	if (!g.vs) return "";
	return `<div class="vs"><div><span class="vs-l" style="--c:#00A2FF">Luau</span><code>${esc(g.vs.luau)}</code></div><div><span class="vs-l" style="--c:#FFC83D">Python</span><code>${esc(g.vs.python)}</code></div></div>`;
}
function addTermCard(id, due = Date.now()) {
	const k = `g:${id}`;
	if (!S.cards[k]) S.cards[k] = { ef: 2.5, iv: 0, reps: 0, due, lapses: 0, last: Date.now() };
}
const inDeck = (id) => !!S.cards[`g:${id}`];
let gQuery = "", gCat = "all";
function termOfDay() {
	const d = new Date(); const n = Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / DAY);
	return GLOSSARY[(n * 37) % GLOSSARY.length];
}
function gCardHTML(g) {
	const lesson = lessonOf(g.lesson);
	return `<details class="gcard" data-id="${esc(g.id)}">
		<summary>${symTile(g)}<div class="grow"><b>${esc(g.term)}</b><div class="gdef">${esc(g.def)}</div></div><span class="chev">›</span></summary>
		<div class="gbody">
			<p>${esc(g.def)}</p>
			<pre class="code">${hl(g.ex, g.lang)}</pre>
			${vsHTML(g)}
			<div class="btn-row">
				${lesson ? `<button class="btn" data-go="#lesson-${esc(g.lesson)}">Learn: ${esc(lesson.lesson.title)}</button>` : ""}
				<button class="btn ${inDeck(g.id) ? "good" : ""}" data-deck="${esc(g.id)}">${inDeck(g.id) ? "In review ✓" : "+ Review"}</button>
			</div>
		</div>
	</details>`;
}
function filteredTerms() {
	const q = gQuery.trim().toLowerCase();
	return GLOSSARY.filter((g) => (gCat === "all" || g.cat === gCat) && (!q || g.term.toLowerCase().includes(q) || g.sym.toLowerCase().includes(q) || g.def.toLowerCase().includes(q)));
}
function viewGlossary() {
	const tod = termOfDay();
	const deck = GLOSSARY.filter((g) => inDeck(g.id)).length;
	const due = dueCards().filter((k) => k.startsWith("g:")).length;
	$app.innerHTML = `<div class="topbar"><button class="icon-btn" data-go="#home" aria-label="Back">‹</button><div class="grow"><h1>Glossary</h1><div class="sub">${GLOSSARY.length} terms · ${deck} in your review deck</div></div></div>
		<div class="card tod">
			<div class="small muted">TERM OF THE DAY</div>
			<div class="tod-row">${symTile(tod, "lg float")}<div class="grow"><h2>${esc(tod.term)}</h2><p>${esc(tod.def)}</p></div></div>
			<button class="btn block ${inDeck(tod.id) ? "good" : ""}" data-deck="${esc(tod.id)}">${inDeck(tod.id) ? "In review ✓" : "+ Add to review"}</button>
		</div>
		<div class="tools">
			<button class="tool game" data-go="#symquiz-${esc(gCat)}"><b>Symbol quiz</b><span>10 fast rounds: name the symbol, spot the syntax</span></button>
			<button class="tool" data-go="#vocab"><b>Vocab review${due ? ` · ${due}` : ""}</b><span>${due ? "Flashcards due now" : deck ? "Nothing due. Nice." : "Add terms to start"}</span></button>
		</div>
		<input class="gsearch" id="gq" type="search" placeholder="Search terms, symbols, meanings…" value="${esc(gQuery)}" autocapitalize="off" autocorrect="off" spellcheck="false">
		<div class="chips">${GLOSS_CATS.map((c) => `<button class="gchip ${gCat === c.id ? "on" : ""}" data-cat="${c.id}" style="--c:${c.color || "var(--accent)"}">${esc(c.name)}</button>`).join("")}</div>
		<div id="glist"></div>`;
	bindGo();
	const drawList = () => {
		const list = filteredTerms();
		const box = document.getElementById("glist");
		const missing = list.filter((g) => !inDeck(g.id)).length;
		box.innerHTML = list.length ? `${list.map(gCardHTML).join("")}${missing ? `<button class="btn block" id="addAll" style="margin-top:6px">+ Add all ${missing} shown to review</button>` : ""}` : `<div class="card"><p>No terms match "${esc(gQuery)}".</p></div>`;
		bindGo(box);
		const aa = document.getElementById("addAll");
		if (aa) aa.onclick = () => { list.forEach((g) => addTermCard(g.id)); save(); toast(`${missing} terms added to review`); viewGlossary(); };
	};
	$app.onclick = (ev) => {
		const b = ev.target.closest("[data-deck]");
		if (!b) return;
		ev.preventDefault();
		const id = b.dataset.deck, k = `g:${id}`;
		if (S.cards[k]) delete S.cards[k]; else addTermCard(id);
		save();
		document.querySelectorAll(`[data-deck="${CSS.escape(id)}"]`).forEach((x) => { const on = !!S.cards[k]; x.classList.toggle("good", on); x.textContent = on ? "In review ✓" : x.closest(".tod") ? "+ Add to review" : "+ Review"; });
		document.querySelector(".topbar .sub").textContent = `${GLOSSARY.length} terms · ${GLOSSARY.filter((g) => inDeck(g.id)).length} in your review deck`;
	};
	document.getElementById("gq").addEventListener("input", (ev) => { gQuery = ev.target.value; drawList(); });
	document.querySelectorAll(".gchip").forEach((c) => (c.onclick = () => {
		gCat = c.dataset.cat;
		document.querySelectorAll(".gchip").forEach((x) => x.classList.toggle("on", x === c));
		document.querySelector(".tool.game").dataset.go = `#symquiz-${gCat}`;
		drawList();
	}));
	drawList();
}
function startSymbolQuiz(cat = "all") {
	const pool = GLOSSARY.filter((g) => cat === "all" || g.cat === cat);
	const picks = shuffle(pool).slice(0, 10);
	const entries = picks.map((g, i) => {
		const symMode = i % 2 === 0;
		const seenT = new Set([g.term]), seenS = new Set([g.sym]);
		const distract = [];
		for (const x of shuffle(GLOSSARY.filter((x) => x.cat === g.cat)).concat(shuffle(GLOSSARY))) {
			if (distract.length === 3) break;
			if (seenT.has(x.term) || seenS.has(x.sym)) continue;
			seenT.add(x.term); seenS.add(x.sym); distract.push(x);
		}
		const opts = shuffle([g, ...distract]);
		const item = symMode
			? { t: "mcq", sym: g.sym, symCat: g.cat, q: `${catName(g.cat)}: what is this?`, opts: opts.map((o) => o.term), a: opts.indexOf(g), why: `${g.term}: ${g.def}` }
			: { t: "mcq", codeOpts: true, q: `Which one is "${g.term}"? (${catName(g.cat)})`, opts: opts.map((o) => o.sym), a: opts.indexOf(g), why: g.def };
		return { key: `gq:${g.id}:${i}`, track: GT, lesson: GL, idx: i, item, lang: g.lang, prelude: "" };
	});
	newSession("symquiz", entries, { cat, streak: 0, bestStreak: 0 });
}
function startVocab() {
	let keys = dueCards().filter((k) => k.startsWith("g:"));
	if (!keys.length) {
		const deck = GLOSSARY.filter((g) => inDeck(g.id)).map((g) => `g:${g.id}`);
		if (!deck.length) { toast("Add some terms to your review deck first"); return go("#glossary"); }
		toast("Nothing due, so here's a practice round from your deck");
		keys = deck;
	}
	newSession("vocab", shuffle(keys).slice(0, 15).map(entry));
}

// ───────────────────────── Themes ─────────────────────────
const THEMES = [
	{ id: "ink", n: "Ink", j: "墨", d: "The original. Calm dark slate with colorful tracks.", bg: "#0e1117", fg: "#e8ecf2", sw: ["#7aa7ff", "#3ccf8e", "#ffc83d"] },
	{ id: "matrix", n: "Matrix", j: "緑", d: "Green code rain on pure black.", bg: "#000", fg: "#00ff41", rain: "#00ff41", sw: ["#00ff41", "#00b32c", "#0b2e13"] },
	{ id: "redpill", n: "Red pill", j: "赤", d: "The same rain, in warning red.", bg: "#000", fg: "#ff2a3d", rain: "#ff2a3d", sw: ["#ff2a3d", "#c3122a", "#33080d"] },
	{ id: "bluepill", n: "Blue pill", j: "青", d: "Cool electric-blue code rain.", bg: "#000", fg: "#2ad4ff", rain: "#2ad4ff", sw: ["#2ad4ff", "#1597c9", "#082733"] }
];
const themeNow = () => THEMES.find((t) => t.id === (localStorage.getItem("kodo-theme") || "ink")) || THEMES[0];
function applyTheme() {
	const t = themeNow();
	const r = document.documentElement;
	if (t.id === "ink") delete r.dataset.skin; else r.dataset.skin = t.id;
	const m = document.querySelector("meta[name=theme-color]"); if (m) m.content = t.bg;
	if (t.rain) startRain(t.rain); else stopRain();
	if (r.dataset.skin) r.style.removeProperty("--accent");
}
function themeGrid() {
	const cur = themeNow().id;
	return `<div class="themes">${THEMES.map((t) => `<button class="th ${cur === t.id ? "on" : ""}" data-theme="${t.id}" style="background:${t.bg};color:${t.fg}" aria-pressed="${cur === t.id}">
		${t.rain ? `<span class="th-rain" style="color:${t.rain}">ｱ0ｶ{ﾂ1ﾐ</span>` : ""}
		<span class="nm">${esc(t.n)}<small>${t.j}</small></span><span class="ds">${esc(t.d)}</span>
		<span class="sw">${t.sw.map((c) => `<i style="background:${c}"></i>`).join("")}</span></button>`).join("")}</div>`;
}
function bindThemeGrid(root, after) {
	root.querySelectorAll("[data-theme]").forEach((b) => (b.onclick = () => {
		localStorage.setItem("kodo-theme", b.dataset.theme); applyTheme();
		root.querySelectorAll("[data-theme]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
		after && after();
	}));
}
function openThemes() {
	const d = document.createElement("div");
	d.className = "modal";
	d.innerHTML = `<div class="modal-sheet"><h2 style="margin:0 0 4px">Theme</h2><p class="muted small" style="margin:0 0 12px">Changes instantly and is remembered on this device.</p>${themeGrid()}<button class="btn block" id="thDone" style="margin-top:12px">Done</button></div>`;
	document.body.appendChild(d);
	bindThemeGrid(d);
	d.querySelector("#thDone").onclick = () => d.remove();
	d.addEventListener("click", (ev) => { if (ev.target === d) d.remove(); });
}
let rain = null;
function stopRain() {
	if (!rain) return;
	cancelAnimationFrame(rain.raf); removeEventListener("resize", rain.resize); rain.canvas.remove(); rain = null;
}
function startRain(color) {
	if (rain && rain.color === color) return;
	stopRain();
	const canvas = document.createElement("canvas");
	canvas.id = "rain";
	document.body.prepend(canvas);
	const ctx = canvas.getContext("2d");
	const chars = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789{}[]()<>=+-*/%#:;~λσ";
	const fs = 16;
	const st = { canvas, color, raf: 0, cols: 0, drops: [], W: 0, H: 0 };
	st.resize = () => {
		st.W = canvas.width = innerWidth; st.H = canvas.height = innerHeight;
		st.cols = Math.ceil(st.W / fs);
		st.drops = Array.from({ length: st.cols }, () => Math.floor(Math.random() * -st.H / fs));
		ctx.fillStyle = "#000"; ctx.fillRect(0, 0, st.W, st.H);
	};
	st.resize();
	addEventListener("resize", st.resize);
	const step = () => {
		ctx.fillStyle = "rgba(0,0,0,0.085)"; ctx.fillRect(0, 0, st.W, st.H);
		ctx.font = `${fs}px ui-monospace, Menlo, monospace`;
		for (let i = 0; i < st.cols; i++) {
			const y = st.drops[i] * fs;
			if (y > 0) {
				ctx.fillStyle = color; ctx.globalAlpha = 0.85;
				ctx.fillText(chars[(Math.random() * chars.length) | 0], i * fs, y - fs);
				ctx.fillStyle = "#e9fff0"; ctx.globalAlpha = 0.95;
				ctx.fillText(chars[(Math.random() * chars.length) | 0], i * fs, y);
				ctx.globalAlpha = 1;
			}
			if (y > st.H && Math.random() > 0.975) st.drops[i] = 0;
			st.drops[i]++;
		}
	};
	if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
		for (let k = 0; k < 120; k++) step();
	} else {
		let last = 0;
		const frame = (t) => { st.raf = requestAnimationFrame(frame); if (document.hidden || t - last < 60) return; last = t; step(); };
		st.raf = requestAnimationFrame(frame);
	}
	rain = st;
}

// ───────────────────────── Settings & sync ─────────────────────────
let sync = null, syncUser = null, syncErr = "", syncMsg = "", syncEmail = "", syncReady = null;
function initSync() { syncReady = initSyncInner(); return syncReady; }
async function initSyncInner() {
	const { parseConfig, createSync, mergeStates } = await import("./sync.js");
	const cfg = FIREBASE_CONFIG || parseConfig(localStorage.getItem("kodo-fbcfg"));
	if (!cfg) return;
	try {
		sync = await createSync(cfg, {
			onUser: async (u) => {
				syncUser = u;
				if (u) {
					try { const remote = await sync.pull(); S = mergeStates(S, remote); save(); await sync.push(S); } catch (e) { syncErr = e.message; }
				}
				if ((location.hash || "").startsWith("#prefs")) viewSettings();
			},
			onRemote: (remote) => {
				if (!remote || remote.updatedAt <= S.updatedAt) return;
				S = mergeStates(S, remote);
				try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_) {}
				if (!session && ["", "#home", "#"].includes(location.hash)) viewHome();
			}
		});
	} catch (e) { syncErr = `Couldn't load Firebase: ${e.message}`; }
}
function viewSettings() {
	const hasCfg = !!(FIREBASE_CONFIG || localStorage.getItem("kodo-fbcfg"));
	$app.innerHTML = `<div class="topbar"><button class="icon-btn" data-go="#home" aria-label="Back">‹</button><div class="grow"><h1>Settings</h1></div></div>
		<div class="card">
			<div class="field"><label>Your name</label><input id="name" value="${esc(S.settings.name)}" placeholder="Optional"></div>
			<div class="field"><label>Daily goal</label><select id="goal">${[[20, "Casual: 20 XP (about 5 min)"], [50, "Regular: 50 XP (about 10 min)"], [100, "Serious: 100 XP (about 20 min)"], [200, "Intense: 200 XP (about 40 min)"]].map(([v, l]) => `<option value="${v}" ${S.settings.goal === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
			<div class="field"><label>Practice plan: "After ___, I practice Kodo for 10 minutes."</label><input id="cue" value="${esc(S.settings.cue)}" placeholder="e.g. I get home from school, my morning coffee"></div>
			<button class="btn primary block" id="saveSet">Save</button>
		</div>
		<div class="section-title">Theme</div>
		<div class="card" id="themeCard">${themeGrid()}</div>
		<div class="section-title">Cloud sync</div>
		<div class="card">
			${!hasCfg ? `<p style="margin-bottom:10px">Sync progress between your PC and iPhone with Firebase (free tier). Paste your Firebase web config below. You can reuse Kotoba's project. Or put it in config.js so friends don't need this step.</p>
				<div class="field"><textarea id="cfg" rows="5" placeholder='{ "apiKey": "...", "authDomain": "...", "projectId": "...", "appId": "..." }'></textarea></div>
				<button class="btn block" id="saveCfg">Save config</button>`
			: syncUser ? `<p style="margin-bottom:10px">Signed in as <b style="color:var(--text)">${esc(syncUser.email)}</b>. Progress syncs automatically.</p><button class="btn block" id="out">Sign out</button>`
			: `<p style="margin-bottom:10px">Kodo shares accounts with Kotoba Dojo. If you're signed in to Kotoba on this device, you'll be signed in here automatically. Otherwise, sign in with the <b style="color:var(--text)">same email and password you use for Kotoba</b>.</p>
				<div class="field"><input id="em" type="email" placeholder="Email" autocomplete="email" value="${esc(syncEmail)}" autocapitalize="off"></div>
				<div class="field"><input id="pw" type="password" placeholder="Password (6+ characters)" autocomplete="current-password"></div>
				<div class="btn-row"><button class="btn primary" id="in">Sign in</button><button class="btn" id="up">Create account</button></div>
				<button class="btn block" id="forgot" style="margin-top:10px">Forgot password?</button>
				${!FIREBASE_CONFIG ? `<button class="btn block" id="clrCfg" style="margin-top:10px">Remove Firebase config</button>` : ""}`}
			${syncErr ? `<p class="small" style="color:var(--bad);margin-top:10px">${esc(syncErr)}</p>` : ""}
			${syncMsg ? `<p class="small" style="color:var(--good);margin-top:10px">${esc(syncMsg)}</p>` : ""}
		</div>
		<div class="section-title">Your data</div>
		<div class="card">
			<div class="btn-row"><button class="btn" id="exp">Export progress</button><button class="btn" id="imp">Import</button></div>
			<input type="file" id="file" accept="application/json" style="display:none">
			<button class="btn block bad" id="reset" style="margin-top:10px">Reset all progress</button>
		</div>
		<p class="small muted" style="text-align:center">Kodo Dojo · ${TRACKS.reduce((n, t) => n + t.lessons.length, 0)} lessons · every exercise is checked against the real runtimes</p>`;
	bindGo();
	bindThemeGrid(document.getElementById("themeCard"));
	const $ = (id) => document.getElementById(id);
	$("saveSet").onclick = () => { S.settings.name = $("name").value.trim(); S.settings.goal = Number($("goal").value); S.settings.cue = $("cue").value.trim().replace(/^after\s+/i, ""); save(); toast("Saved"); };
	if ($("saveCfg")) $("saveCfg").onclick = async () => {
		const { parseConfig } = await import("./sync.js");
		const cfg = parseConfig($("cfg").value.trim());
		if (!cfg) return toast("That doesn't look like a Firebase config");
		localStorage.setItem("kodo-fbcfg", JSON.stringify(cfg)); syncErr = "";
		await initSync(); viewSettings();
	};
	if ($("clrCfg")) $("clrCfg").onclick = () => { localStorage.removeItem("kodo-fbcfg"); location.reload(); };
	const AUTH_MSG = {
		"auth/email-already-in-use": "That email already has an account, probably from Kotoba. Tap Sign in instead, using your Kotoba password.",
		"auth/invalid-credential": "Email or password doesn't match an account. Check for typos, or tap Forgot password.",
		"auth/wrong-password": "Wrong password. Tap Forgot password to reset it.",
		"auth/user-not-found": "No account with that email. Check the spelling, or tap Create account.",
		"auth/invalid-email": "That doesn't look like a valid email address.",
		"auth/missing-email": "Type your email first.",
		"auth/missing-password": "Type your password first.",
		"auth/weak-password": "Password needs at least 6 characters.",
		"auth/too-many-requests": "Too many tries. Wait a few minutes, or reset your password.",
		"auth/network-request-failed": "Couldn't reach Firebase. Check your internet connection.",
		"auth/operation-not-allowed": "Email/password sign-in is turned off in your Firebase project (Authentication → Sign-in method)."
	};
	const auth = async (fn, btn) => {
		syncEmail = $("em").value.trim(); syncErr = ""; syncMsg = "";
		const label = btn.textContent; btn.disabled = true; btn.innerHTML = `<span class="spinner"></span>`;
		try {
			if (!sync && syncReady) await syncReady;
			if (!sync) throw { code: "kodo/not-ready" };
			if (fn === "resetPassword") {
				if (!syncEmail) throw { code: "auth/missing-email" };
				await sync.resetPassword(syncEmail);
				syncMsg = `If ${syncEmail} has an account, a reset link is on its way. Check spam too.`;
			} else {
				const pw = $("pw").value;
				if (!syncEmail) throw { code: "auth/missing-email" };
				if (!pw) throw { code: "auth/missing-password" };
				await sync[fn](syncEmail, pw);
				return;
			}
		} catch (e) {
			syncErr = AUTH_MSG[e.code] || (e.code === "kodo/not-ready" ? (syncErr || "Couldn't load Firebase. Check your connection and reopen the app.") : `Something went wrong: ${(e.code || e.message || "unknown error").replace("auth/", "").replace(/-/g, " ")}`);
		}
		btn.disabled = false; btn.textContent = label;
		viewSettings();
	};
	if ($("in")) $("in").onclick = (ev) => auth("signIn", ev.currentTarget);
	if ($("up")) $("up").onclick = (ev) => auth("signUp", ev.currentTarget);
	if ($("forgot")) $("forgot").onclick = (ev) => auth("resetPassword", ev.currentTarget);
	if ($("out")) $("out").onclick = async () => { syncErr = ""; syncMsg = ""; await sync.signOut(); };
	$("exp").onclick = () => {
		const blob = new Blob([JSON.stringify(S, null, 2)], { type: "application/json" });
		const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `kodo-progress-${today()}.json`; a.click();
	};
	$("imp").onclick = () => $("file").click();
	$("file").onchange = async () => {
		try { const d = JSON.parse(await $("file").files[0].text()); if (d.v !== 1) throw 0; S = { ...fresh(), ...d }; save(); toast("Progress imported"); go("#home"); }
		catch (_) { toast("That file isn't a Kodo export"); }
	};
	$("reset").onclick = async () => { if (await ask("Erase all progress on this device? This can't be undone.", "Erase", "Cancel")) { S = fresh(); save(); go("#home"); } };
}

// ───────────────────────── Boot ─────────────────────────
applyTheme();
route();
initSync();
setTimeout(() => getRT("luau"), 300);
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
