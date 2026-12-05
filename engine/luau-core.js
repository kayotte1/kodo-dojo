// Shared Luau runner used by the browser worker and the verification script.
// Builds one source chunk (optional prelude + learner code + hidden tests),
// runs it in a fresh LuauState, and returns { ok, out, err }.

const PRINT_SHIM = `print = function(...)
	local t = table.pack(...)
	for i = 1, t.n do t[i] = tostring(t[i]) end
	__out(table.concat(t, "\\t"))
end
warn = function(...)
	local t = table.pack(...)
	for i = 1, t.n do t[i] = tostring(t[i]) end
	__out("[warn] " .. table.concat(t, "\\t"))
end`;

export function buildLuauSource(code, { prelude = "", tests = "" } = {}) {
	const body = tests ? `${code}\n${tests}` : code;
	if (!prelude) return { src: body, offset: 0 };
	const head = `${prelude}\n__run(function()\n`;
	return { src: `${head}${body}\nend)`, offset: head.split("\n").length - 1 };
}

function fixLines(msg, offset) {
	if (!msg) return msg;
	let m = String(msg).replace(/\[string "[^"]*"\]:/g, "line ");
	if (offset) m = m.replace(/line (\d+)/g, (_, n) => `line ${Math.max(1, Number(n) - offset)}`);
	return m.replace(/^Error:\s*/, "");
}

export async function runLuau(LuauState, code, opts = {}) {
	const out = [];
	const state = await LuauState.createAsync({
		__out: (s) => { out.push(String(s)); if (out.length > 2000) throw new Error("too much output"); }
	});
	try {
		const shim = state.loadstring(PRINT_SHIM, "shim", false);
		if (typeof shim === "string") throw new Error(shim);
		await shim();
		const { src, offset } = buildLuauSource(code, opts);
		const fn = state.loadstring(src, "code", false);
		if (typeof fn === "string") return { ok: false, out: out.join("\n"), err: fixLines(fn, offset), kind: "compile" };
		try {
			await fn();
		} catch (e) {
			return { ok: false, out: out.join("\n"), err: fixLines(e && e.message, offset), kind: "runtime" };
		}
		return { ok: true, out: out.join("\n"), err: null };
	} finally {
		try { state.destroy(); } catch (_) {}
	}
}
