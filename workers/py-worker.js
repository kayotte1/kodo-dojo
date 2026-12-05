import { runPython } from "../engine/py-core.js";

const VERSION = "314.0.8";
const SOURCES = [
	`https://cdn.jsdelivr.net/npm/pyodide@${VERSION}/`,
	`https://cdn.jsdelivr.net/pyodide/v${VERSION}/full/`
];

let pyPromise = null;
async function getPy() {
	if (!pyPromise) {
		pyPromise = (async () => {
			let lastErr;
			for (const base of SOURCES) {
				try {
					const mod = await import(`${base}pyodide.mjs`);
					return await mod.loadPyodide({ indexURL: base });
				} catch (e) { lastErr = e; }
			}
			throw lastErr || new Error("Could not load Python");
		})();
		pyPromise.catch(() => { pyPromise = null; });
	}
	return pyPromise;
}

self.onmessage = async (e) => {
	const { id, code, prelude, tests, warm } = e.data;
	try {
		const py = await getPy();
		if (warm) { self.postMessage({ id, ok: true, out: "", err: null }); return; }
		const r = await runPython(py, code, { prelude, tests });
		self.postMessage({ id, ...r });
	} catch (err) {
		self.postMessage({ id, ok: false, out: "", err: `Python failed to load or run: ${String((err && err.message) || err)}` });
	}
};
self.postMessage({ ready: true });
