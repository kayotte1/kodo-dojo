// Optional Firebase cloud sync (email + password). Loaded only when configured.
const FB_VERSION = "13.4.0";
const SOURCES = [
	(m) => `https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-${m}.js`,
	(m) => `https://cdn.jsdelivr.net/npm/firebase@${FB_VERSION}/${m}/+esm`
];

async function loadModule(name) {
	let last;
	for (const src of SOURCES) {
		try { return await import(src(name)); } catch (e) { last = e; }
	}
	throw last;
}

export function parseConfig(text) {
	if (!text) return null;
	if (typeof text === "object") return text;
	try { return JSON.parse(text); } catch (_) {}
	const pick = (k) => { const m = text.match(new RegExp(`${k}\\s*:\\s*["']([^"']+)["']`)); return m ? m[1] : undefined; };
	const cfg = { apiKey: pick("apiKey"), authDomain: pick("authDomain"), projectId: pick("projectId"), appId: pick("appId"), storageBucket: pick("storageBucket"), messagingSenderId: pick("messagingSenderId") };
	return cfg.apiKey && cfg.projectId ? cfg : null;
}

export async function createSync(config, { onUser, onRemote }) {
	const [appMod, authMod, fsMod] = await Promise.all([loadModule("app"), loadModule("auth"), loadModule("firestore")]);
	// Use the default app name on purpose: Kotoba Dojo runs on the same domain with the same
	// Firebase project, so whoever is signed in to Kotoba is signed in here automatically.
	const app = appMod.getApps().find((a) => a.name === "[DEFAULT]") || appMod.initializeApp(config);
	const auth = authMod.getAuth(app);
	const db = fsMod.getFirestore(app);
	let user = null;
	let unsub = null;
	const ref = () => fsMod.doc(db, "users", user.uid, "apps", "kodo-dojo");

	authMod.onAuthStateChanged(auth, (u) => {
		user = u;
		if (unsub) { unsub(); unsub = null; }
		if (u) {
			unsub = fsMod.onSnapshot(ref(), (snap) => {
				if (snap.exists() && !snap.metadata.hasPendingWrites) onRemote(snap.data().state);
			}, () => {});
		}
		onUser(u ? { email: u.email, uid: u.uid } : null);
	});

	return {
		get user() { return user; },
		async signIn(email, pw) { await authMod.signInWithEmailAndPassword(auth, email, pw); },
		async signUp(email, pw) { await authMod.createUserWithEmailAndPassword(auth, email, pw); },
		async signOut() { await authMod.signOut(auth); },
		async resetPassword(email) { await authMod.sendPasswordResetEmail(auth, email); },
		async pull() {
			if (!user) return null;
			const snap = await fsMod.getDoc(ref());
			return snap.exists() ? snap.data().state : null;
		},
		async push(state) {
			if (!user) return;
			await fsMod.setDoc(ref(), { state, updatedAt: fsMod.serverTimestamp() });
		}
	};
}

// Merge two progress states without losing work done on either device.
export function mergeStates(a, b) {
	if (!a) return b;
	if (!b) return a;
	const out = structuredClone(a.updatedAt >= b.updatedAt ? a : b);
	const other = a.updatedAt >= b.updatedAt ? b : a;
	for (const [k, v] of Object.entries(other.cards || {})) {
		const mine = out.cards[k];
		if (!mine || (v.last || 0) > (mine.last || 0)) out.cards[k] = v;
	}
	for (const [k, v] of Object.entries(other.lessons || {})) {
		const mine = out.lessons[k];
		if (!mine) out.lessons[k] = v;
		else out.lessons[k] = { ...mine, best: Math.max(mine.best || 0, v.best || 0), mastered: !!(mine.mastered || v.mastered), attempts: Math.max(mine.attempts || 0, v.attempts || 0) };
	}
	for (const [k, v] of Object.entries(other.xpByDay || {})) out.xpByDay[k] = Math.max(out.xpByDay[k] || 0, v);
	for (const [k, v] of Object.entries(other.unlocked || {})) if (v) out.unlocked[k] = true;
	for (const [k, v] of Object.entries(other.notes || {})) if (!out.notes[k]) out.notes[k] = v;
	for (const [k, v] of Object.entries(other.tests || {})) if (!out.tests[k] || (v.at || 0) > (out.tests[k].at || 0)) out.tests[k] = v;
	if ((other.streak?.count || 0) > (out.streak?.count || 0) && other.streak?.last >= (out.streak?.last || "")) out.streak = other.streak;
	out.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0);
	return out;
}
