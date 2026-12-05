// Runs every executable exercise through the real runtimes and checks the answer key.
// Usage: node tools/verify.mjs [luau|python]
import { createRequire } from "node:module";
import { runLuau } from "../engine/luau-core.js";
import { runPython } from "../engine/py-core.js";

const require = createRequire(import.meta.url);
const which = process.argv[2] || "all";
let fails = 0, checks = 0;
const bad = (lesson, i, item, msg) => { fails++; console.log(`✗ ${lesson.id} #${i} [${item.t}] ${msg}`); };

function fillCode(item) {
	let k = 0;
	return item.code.replace(/___/g, () => { const b = item.blanks[k++]; return Array.isArray(b) ? b[0] : b; });
}

async function verifyTrack(track, run) {
	for (const L of track.lessons) {
		const opts = { prelude: L.prelude || "" };
		for (const [i, it] of L.items.entries()) {
			const r = async (code, extra = {}) => run(code, { ...opts, ...extra });
			if (it.t === "learn") {
				checks++; const res = await r(it.code);
				if (!res.ok) bad(L, i, it, `learn code errors: ${res.err}`);
			} else if (it.t === "predict") {
				checks++; const res = await r(it.code);
				const want = it.opts[it.a];
				if (!res.ok) bad(L, i, it, `errors: ${res.err}`);
				else if (res.out.trim() !== want.trim()) bad(L, i, it, `output ${JSON.stringify(res.out)} != key ${JSON.stringify(want)}`);
				const dup = it.opts.filter((o) => o.trim() === res.out.trim()).length;
				if (dup > 1) bad(L, i, it, "duplicate correct option");
			} else if (it.t === "fill") {
				checks++; const code = fillCode(it);
				const res = await r(code);
				if (!res.ok) bad(L, i, it, `filled code errors: ${res.err}`);
				if ((it.code.match(/___/g) || []).length !== it.blanks.length) bad(L, i, it, "blank count mismatch");
			} else if (it.t === "parsons") {
				checks++; const res = await r(it.lines.join("\n"));
				if (!res.ok) bad(L, i, it, `errors: ${res.err}`);
				else if (it.expect != null && res.out.trim() !== it.expect.trim()) bad(L, i, it, `output ${JSON.stringify(res.out)} != ${JSON.stringify(it.expect)}`);
				if (new Set(it.lines).size !== it.lines.length && it.expect == null) bad(L, i, it, "duplicate lines need expect");
			} else if (it.t === "write") {
				checks++; const res = await r(it.solution, { tests: it.tests || "" });
				if (!res.ok) bad(L, i, it, `solution errors: ${res.err}`);
				else if (res.out.trim() !== it.expect.trim()) bad(L, i, it, `solution output ${JSON.stringify(res.out)} != ${JSON.stringify(it.expect)}`);
				for (const m of it.must || []) if (!new RegExp(m, "m").test(it.solution)) bad(L, i, it, `solution fails must /${m}/`);
				const st = await r(it.starter || "", { tests: it.tests || "" });
				if (st.ok && st.out.trim() === it.expect.trim()) bad(L, i, it, "starter already passes");
			} else if (it.t === "bug") {
				checks++;
				const lines = it.code.split("\n");
				if (it.line < 1 || it.line > lines.length) bad(L, i, it, "bug line out of range");
			} else if (["mcq", "pre"].includes(it.t)) {
				checks++;
				if (it.a == null || it.a >= it.opts.length) bad(L, i, it, "answer index out of range");
			}
			if (it.explain && (it.explain.a >= it.explain.opts.length)) bad(L, i, it, "explain index out of range");
		}
	}
}

if (which === "all" || which === "luau") {
	const { LuauState } = await import(require.resolve("luau-web", { paths: [process.env.RT || "/home/claude/rt"] }));
	const { LUAU } = await import("../content/luau.js");
	await verifyTrack(LUAU, (code, o) => runLuau(LuauState, code, o));
}
if (which === "all" || which === "python") {
	const pm = await import(`${process.env.RT || "/home/claude/rt"}/node_modules/pyodide/pyodide.mjs`); const loadPyodide = pm.loadPyodide;
	const py = await loadPyodide();
	const { PYTHON } = await import("../content/python.js");
	await verifyTrack(PYTHON, (code, o) => runPython(py, code, o));
}
console.log(`\n${checks} checks, ${fails} failures`);
process.exit(fails ? 1 : 0);
