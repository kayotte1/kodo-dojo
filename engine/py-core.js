// Shared Python runner (Pyodide) used by the browser worker and the verification script.

function cleanTrace(msg, offset) {
	const text = String(msg || "");
	const lines = text.trim().split("\n");
	const last = lines[lines.length - 1] || text;
	let lineNo = null;
	for (const l of lines) {
		const m = l.match(/File "<exec>", line (\d+)/);
		if (m) lineNo = Number(m[1]) - offset;
	}
	return lineNo && lineNo > 0 ? `line ${lineNo}: ${last}` : last;
}

export async function runPython(py, code, { prelude = "", tests = "" } = {}) {
	const out = [];
	let buf = "";
	const push = (s) => { out.push(s); if (out.length > 2000) throw new Error("too much output"); };
	py.setStdout({ batched: push });
	py.setStderr({ batched: push });
	const head = prelude ? `${prelude}\n` : "";
	const offset = head ? head.split("\n").length - 1 : 0;
	const src = `${head}${code}${tests ? `\n${tests}` : ""}`;
	const g = py.globals.get("dict")();
	try {
		await py.runPythonAsync(src, { globals: g });
		return { ok: true, out: out.join("\n"), err: null };
	} catch (e) {
		return { ok: false, out: out.join("\n"), err: cleanTrace(e && e.message, offset), kind: "runtime" };
	} finally {
		try { g.destroy(); } catch (_) {}
		void buf;
	}
}
