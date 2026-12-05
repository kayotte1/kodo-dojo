import { LuauState } from "../vendor/luau-web/index.js";
import { runLuau } from "../engine/luau-core.js";

self.onmessage = async (e) => {
	const { id, code, prelude, tests } = e.data;
	try {
		const r = await runLuau(LuauState, code, { prelude, tests });
		self.postMessage({ id, ...r });
	} catch (err) {
		self.postMessage({ id, ok: false, out: "", err: String((err && err.message) || err) });
	}
};
// Initialize the WASM runtime before reporting ready, so run timeouts only measure user code.
try { const s = await LuauState.createAsync(); s.destroy(); } catch (_) {}
self.postMessage({ ready: true });
