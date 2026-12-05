// Kodo Dojo — Luau track (Roblox)
// Item types: pre, learn, predict, fill, parsons, bug, mcq, write
// Every predict/fill/parsons/write item is verified by tools/verify.mjs against the real Luau VM.

const TASK_PRELUDE = `-- Kodo mock of Roblox's task scheduler (virtual clock, deterministic)
__clock = 0
local __queue = {}
local __seq = 0
local function __push(t, co, ...)
	__seq += 1
	table.insert(__queue, { t = t, s = __seq, co = co, args = table.pack(...) })
end
task = {}
function task.spawn(f, ...)
	local co = if type(f) == "thread" then f else coroutine.create(f)
	local ok, err = coroutine.resume(co, ...)
	if not ok then error(err, 0) end
	return co
end
function task.defer(f, ...)
	local co = if type(f) == "thread" then f else coroutine.create(f)
	__push(__clock, co, ...)
	return co
end
function task.delay(d, f, ...)
	local co = coroutine.create(f)
	__push(__clock + (d or 0), co, ...)
	return co
end
function task.wait(d)
	local start = __clock
	__push(__clock + (d or 0), coroutine.running())
	coroutine.yield()
	return __clock - start
end
function task.cancel(co)
	for i = #__queue, 1, -1 do
		if __queue[i].co == co then table.remove(__queue, i) end
	end
end
function now() return __clock end
function __run(main)
	task.spawn(main)
	local guard = 0
	while #__queue > 0 do
		guard += 1
		if guard > 20000 then error("scheduler ran too long (infinite loop?)") end
		table.sort(__queue, function(a, b) if a.t == b.t then return a.s < b.s end return a.t < b.t end)
		local job = table.remove(__queue, 1)
		__clock = job.t
		if coroutine.status(job.co) == "suspended" then
			local ok, err = coroutine.resume(job.co, table.unpack(job.args, 1, job.args.n))
			if not ok then error(err, 0) end
		end
	end
end
-- Kodo mock of RBXScriptSignal / RBXScriptConnection
Signal = {}
Signal.__index = Signal
function Signal.new() return setmetatable({ _handlers = {} }, Signal) end
function Signal:Connect(fn)
	local handlers = self._handlers
	local entry = { fn = fn }
	table.insert(handlers, entry)
	local conn = { Connected = true }
	function conn:Disconnect()
		if not self.Connected then return end
		self.Connected = false
		local i = table.find(handlers, entry)
		if i then table.remove(handlers, i) end
	end
	return conn
end
function Signal:Once(fn)
	local conn
	conn = self:Connect(function(...) conn:Disconnect() fn(...) end)
	return conn
end
function Signal:Fire(...)
	for _, e in ipairs(table.clone(self._handlers)) do e.fn(...) end
end
function Signal:Count() return #self._handlers end
`;

export const LUAU = {
	id: "luau",
	name: "Luau",
	tagline: "Roblox scripting, the strict way",
	color: "#00A2FF",
	glyph: "Lu",
	runtime: "luau",
	lessons: [
		// ───────────────────────── BEGINNER ─────────────────────────
		{
			id: "lu01", level: "Beginner", title: "Hello, Luau",
			master: { who: "Brian Kernighan", note: "Co-author of the C book that made \"hello, world\" every programmer's first program. His point: get something tiny running first, then grow it." },
			items: [
				{ t: "pre", q: "Guess before you learn: what does print do in Luau?", opts: ["Sends a document to a printer", "Shows a value in the Output window", "Saves the script", "Creates a variable"], a: 1, why: "print writes values to Output. In Roblox Studio that's the Output panel; in this app it's the console under your code." },
				{ t: "learn", text: "A script runs top to bottom, one line at a time. The first line, --!strict, turns on Luau's strictest type checking. Professionals put it at the top of every script so mistakes get caught before the game runs. Lines starting with -- are comments, and Luau ignores them.",
					code: `--!strict\n-- This is a comment\nprint("Hello, Luau")\nprint(2 + 3)`,
					steps: [[1, "Strict mode: Luau checks your types as strictly as it can."], [2, "A comment, for humans only."], [3, "Text in quotes is a string. print shows it."], [4, "Without quotes, 2 + 3 is math. print shows 5."]],
					explain: { q: "Why does line 4 print 5 instead of the text 2 + 3?", opts: ["print always does math", "There are no quotes, so Luau treats it as an expression and works it out", "Comments change how print works", "--!strict converts text to numbers"], a: 1, why: "Quotes mean \"literal text\". Without them Luau works out the expression first." } },
				{ t: "predict", code: `print("5" .. "5")\nprint(5 + 5)`, opts: ["55\n10", "10\n10", "55\n55", "Error"], a: 0, why: ".. joins (concatenates) strings. + adds numbers." },
				{ t: "fill", q: "Make this print the word Ready.", code: `print(___)`, blanks: [["\"Ready\"", "'Ready'"]], why: "Text needs quotes. Single or double quotes both work." },
				{ t: "parsons", q: "Put the lines in the right order: strict mode, then a comment, then the greeting.", lines: [`--!strict`, `-- greet the player`, `print("Welcome to Gunhill")`], why: "--!strict must be the very first line or Luau ignores it." },
				{ t: "bug", q: "One line breaks this script. Tap it.", code: `--!strict\nprint("Score:")\nprint(Hello)`, line: 3, fix: `print("Hello")`, why: "Without quotes, Hello is read as a variable name, and there is no variable called Hello. Strict mode reports an unknown global." },
				{ t: "write", q: "Write a script that starts with --!strict and prints exactly two lines:\nKodo Dojo\n10", starter: `--!strict\n`, expect: "Kodo Dojo\n10", must: ["^\\s*--!strict"], hint: "Two print calls. One gets a string, the other gets a number (or math that equals 10).", solution: `--!strict\nprint("Kodo Dojo")\nprint(10)` }
			],
			recap: "In your own words: what's the difference between print(\"2+2\") and print(2+2)?"
		},
		{
			id: "lu02", level: "Beginner", title: "Variables & types",
			master: { who: "Tony Hoare", note: "Inventor of quicksort. He called his invention of the null reference his \"billion-dollar mistake\", which is why Luau makes you be explicit about values that can be nil." },
			items: [
				{ t: "pre", q: "Guess: what does the word local do in front of a variable?", opts: ["Makes it visible to every script", "Limits it to the block where it's declared", "Makes it a number", "Saves it to DataStore"], a: 1, why: "local keeps a variable inside its block (scope). Always use local; globals are slower and leak between code." },
				{ t: "learn", text: "A variable is a named box holding a value. In strict Luau you can add a type after a colon: local health: number = 100. Luau's basic types are number, string, boolean, and nil, which means \"no value\". A ? after a type means the value might also be nil.",
					code: `--!strict\nlocal playerName: string = "Jerrell"\nlocal health: number = 100\nlocal isAlive: boolean = true\nlocal target: string? = nil\nhealth = health - 25\nprint(playerName, health, isAlive, target)`,
					steps: [[2, "A string variable with a type annotation."], [3, "A number."], [4, "A boolean is true or false."], [5, "string? means \"a string, or nil\". Right now it's nil."], [6, "Reassign: take the old value, subtract 25, store it back."], [7, "print with several values puts a tab between them."]],
					explain: { q: "Why is target typed as string? (with a question mark) instead of plain string?", opts: ["It's a typo", "It's allowed to be nil, and the ? says so out loud", "? makes it a global", "? means it's a question"], a: 1, why: "Strict mode won't let you put nil in a plain string variable. The ? marks it as optional." } },
				{ t: "predict", code: `local coins = 10\ncoins = coins + 5\ncoins = coins * 2\nprint(coins)`, opts: ["30", "20", "25", "15"], a: 0, why: "10 + 5 = 15, then 15 * 2 = 30. Each line uses the current value." },
				{ t: "predict", code: `local x = 4\nx += 3\nx -= 1\nprint(x)`, opts: ["6", "7", "8", "Error: += doesn't exist"], a: 0, why: "Luau has compound assignment: x += 3 means x = x + 3. 4 + 3 - 1 = 6." },
				{ t: "fill", q: "Give the variable a type: it holds a player's level.", code: `--!strict\nlocal level: ___ = 7\nprint(level)`, blanks: [["number"]], why: "Levels are numbers. Luau has one number type for both whole numbers and decimals." },
				{ t: "mcq", q: "In --!strict, which line is a type error?", opts: ["local a: number = 5", "local b: string = \"hi\"", "local c: number = \"5\"", "local d: boolean = false"], a: 2, why: "\"5\" in quotes is a string, not a number. Strict mode reports this before the game runs." },
				{ t: "write", q: "Create a typed local walkSpeed = 16, then double it with *= and print it. Expected output: 32", starter: `--!strict\n`, expect: "32", must: ["local\\s+walkSpeed\\s*:\\s*number", "\\*="], hint: "local walkSpeed: number = 16, then walkSpeed *= 2", solution: `--!strict\nlocal walkSpeed: number = 16\nwalkSpeed *= 2\nprint(walkSpeed)` }
			],
			recap: "Explain why professionals always write local and add types in strict mode."
		},
		{
			id: "lu03", level: "Beginner", title: "Math & strings",
			master: { who: "Roberto Ierusalimschy", note: "Lead designer of Lua, the language Luau grew from. Lua stays deliberately small, so a few tools like strings, numbers and tables do almost everything." },
			items: [
				{ t: "pre", q: "Guess: what is 7 // 2 in Luau?", opts: ["3.5", "3", "4", "1"], a: 1, why: "// is floor division: divide, then round down. 7 / 2 is 3.5, and 7 // 2 is 3." },
				{ t: "learn", text: "Arithmetic: + - * / work as usual. ^ is a power, % is the remainder, and // is floor division. For strings, .. joins them, # gives the length, and string.format builds text from a template. In %.1f, the .1 means one decimal place.",
					code: `--!strict\nlocal kills, deaths = 17, 5\nprint(kills % deaths)\nprint(kills // deaths)\nlocal kd = kills / deaths\nprint(string.format("K/D: %.1f", kd))\nprint(#"Gunhill")`,
					steps: [[2, "Two variables declared on one line."], [3, "17 % 5 is the remainder, 2."], [4, "17 // 5 is 3, rounded down."], [5, "17 / 5 = 3.4"], [6, "%.1f inserts the number with 1 decimal place."], [7, "# gives the length of a string: 7 characters."]],
					explain: { q: "What would string.format(\"%.2f\", 3.4) produce?", opts: ["3.4", "3.40", "3", "%.2f"], a: 1, why: ".2 means exactly two decimal places, so it adds a trailing zero." } },
				{ t: "predict", code: `print(2 ^ 3, 10 % 3, 9 // 2)`, opts: ["8\t1\t4", "6\t1\t4.5", "8\t3\t4", "9\t1\t4"], a: 0, why: "2^3 = 8, 10 % 3 = 1 (remainder), 9 // 2 = 4." },
				{ t: "predict", code: `local name = "Kay"\nlocal msg = "Hi " .. name .. "!"\nprint(#msg)`, opts: ["7", "3", "6", "8"], a: 0, why: "msg is \"Hi Kay!\": H, i, space, K, a, y, ! makes 7 characters." },
				{ t: "fill", q: "Use Luau string interpolation (backticks) to print: Level 5", code: `local lvl = 5\nprint(\`Level ___\`)`, blanks: [["{lvl}"]], why: "Inside backtick strings, {expression} is replaced by its value. It's modern Luau and easier to read than chains of .." },
				{ t: "fill", q: "Print the cash with exactly 2 decimals: $12.50", code: `local cash = 12.5\nprint(string.format("$___", cash))`, blanks: [["%.2f"]], why: "%.2f means a decimal number with 2 places." },
				{ t: "write", q: "Given seconds = 135, print the time as minutes:seconds with 2-digit seconds. Expected output: 2:15\n(Use // and %.)", starter: `--!strict\nlocal seconds: number = 135\n`, expect: "2:15", must: ["//", "%"], hint: "minutes = seconds // 60, remainder = seconds % 60, then string.format(\"%d:%02d\", m, s).", solution: `--!strict\nlocal seconds: number = 135\nlocal m = seconds // 60\nlocal s = seconds % 60\nprint(string.format("%d:%02d", m, s))` }
			],
			recap: "When would you use % in a game? Think of round timers or every-Nth-wave logic."
		},
		{
			id: "lu04", level: "Beginner", title: "Decisions: if / else",
			master: { who: "Edsger Dijkstra", note: "Pioneer of structured programming. \"Simplicity is prerequisite for reliability.\" Keep your conditions simple and readable." },
			items: [
				{ t: "pre", q: "Guess: which symbol means \"not equal\" in Luau?", opts: ["!=", "<>", "~=", "=/="], a: 2, why: "Luau uses ~= for not-equal, unlike many other languages that use !=." },
				{ t: "learn", text: "if checks a condition. If it's true, that block runs. elseif checks the next condition, and else catches everything left over. Every if ends with end. Comparisons are == (equal), ~= (not equal), < > <= >=. Combine conditions with and, or, not. In Luau only false and nil count as false. 0 and \"\" count as true.",
					code: `--!strict\nlocal health = 35\nif health <= 0 then\n\tprint("Dead")\nelseif health < 50 then\n\tprint("Low health")\nelse\n\tprint("Healthy")\nend`,
					steps: [[2, "health is 35."], [3, "Is 35 <= 0? No, skip this block."], [5, "Is 35 < 50? Yes."], [6, "This runs and prints Low health."], [7, "else is skipped because a branch already matched."], [9, "end closes the whole if."]],
					explain: { q: "If health were 0, what would print?", opts: ["Dead", "Low health", "Dead and Low health", "Healthy"], a: 0, why: "Only the first matching branch runs. 0 <= 0 is true, so it prints Dead and skips the rest." } },
				{ t: "predict", code: `local coins = 0\nif coins then\n\tprint("truthy")\nelse\n\tprint("falsy")\nend`, opts: ["truthy", "falsy", "Error", "nil"], a: 0, why: "This trips up people who know other languages: in Luau, 0 is truthy. Only false and nil are falsy." },
				{ t: "predict", code: `local isVIP = true\nlocal level = 3\nprint(isVIP and level >= 5)\nprint(isVIP or level >= 5)\nprint(not isVIP)`, opts: ["false\ntrue\nfalse", "true\ntrue\nfalse", "false\nfalse\nfalse", "false\ntrue\ntrue"], a: 0, why: "and needs both to be true (level 3 >= 5 is false). or needs one. not flips true to false." },
				{ t: "fill", q: "Print Open only when the door is NOT locked.", code: `local locked = false\nif ___ locked then\n\tprint("Open")\nend`, blanks: [["not"]], why: "not locked is true when locked is false." },
				{ t: "parsons", q: "Build a rank checker: 100 or more is Gold, otherwise Silver. Expected output: Gold", lines: [`local xp = 120`, `if xp >= 100 then`, `\tprint("Gold")`, `else`, `\tprint("Silver")`, `end`], expect: "Gold", why: "if, then the true block, else, the false block, end." },
				{ t: "bug", q: "Tap the line that won't work in Luau.", code: `local team = "Red"\nif team != "Blue" then\n\tprint("Not blue")\nend`, line: 2, fix: `if team ~= "Blue" then`, why: "Luau's not-equal is ~=. Writing != is a syntax error." },
				{ t: "write", q: "Given ammo = 0 and reserve = 30, print Reload if ammo is 0 and reserve is more than 0. Print Empty if both are 0. Otherwise print Fire.\nExpected output: Reload", starter: `--!strict\nlocal ammo: number = 0\nlocal reserve: number = 30\n`, expect: "Reload", must: ["if", "elseif|else"], hint: "Check if ammo == 0 and reserve > 0 first, then elseif ammo == 0 for Empty, else Fire.", solution: `--!strict\nlocal ammo: number = 0\nlocal reserve: number = 30\nif ammo == 0 and reserve > 0 then\n\tprint("Reload")\nelseif ammo == 0 then\n\tprint("Empty")\nelse\n\tprint("Fire")\nend` }
			],
			recap: "Why is it dangerous to assume 0 is false in Luau? Give a game example."
		},
		{
			id: "lu05", level: "Beginner", title: "Loops",
			master: { who: "Ken Thompson", note: "Co-creator of Unix. \"When in doubt, use brute force.\" A simple loop that works beats a clever one you can't debug." },
			items: [
				{ t: "pre", q: "Guess: how many times does for i = 1, 3 do run?", opts: ["2", "3", "4", "Forever"], a: 1, why: "Numeric for loops include both ends: 1, 2, 3." },
				{ t: "learn", text: "for i = start, stop, step do repeats with a counter, and step is optional (default 1). while condition do repeats as long as the condition is true. break exits a loop early. In Roblox, a loop that never yields freezes the game, so long-running loops call task.wait(). You'll learn that in Advanced.",
					code: `--!strict\nfor i = 1, 3 do\n\tprint("Wave", i)\nend\nlocal fuel = 3\nwhile fuel > 0 do\n\tfuel -= 1\nend\nprint("Fuel:", fuel)`,
					steps: [[2, "i takes 1, then 2, then 3."], [3, "Runs once for each value of i."], [5, "Start with 3 fuel."], [6, "Keep looping while fuel > 0."], [7, "Each pass burns 1. Without this line the loop would never end."], [9, "Prints Fuel: 0 after the loop finishes."]],
					explain: { q: "What happens if you delete line 7?", opts: ["It runs 3 times anyway", "fuel never changes, so the loop runs forever and freezes", "Error on line 6", "It runs once"], a: 1, why: "The loop's exit depends on fuel changing. This is the classic infinite loop." } },
				{ t: "predict", code: `for i = 10, 1, -3 do\n\tprint(i)\nend`, opts: ["10\n7\n4\n1", "10\n7\n4", "1\n4\n7\n10", "10\n9\n8"], a: 0, why: "A step of -3 counts down: 10, 7, 4, 1. 1 is included because it doesn't go past the stop value." },
				{ t: "predict", code: `local total = 0\nfor i = 1, 5 do\n\tif i == 4 then break end\n\ttotal += i\nend\nprint(total)`, opts: ["6", "10", "15", "4"], a: 0, why: "It adds 1 + 2 + 3 = 6, then i == 4 hits break before adding 4." },
				{ t: "fill", q: "Count down from 3 to 1.", code: `for i = 3, 1, ___ do\n\tprint(i)\nend`, blanks: [["-1"]], why: "Counting down needs a negative step." },
				{ t: "parsons", q: "Sum the even numbers from 2 to 10. Expected output: 30", lines: [`local sum = 0`, `for n = 2, 10, 2 do`, `\tsum += n`, `end`, `print(sum)`], expect: "30", why: "A step of 2 visits 2, 4, 6, 8, 10. Their sum is 30." },
				{ t: "bug", q: "This loop is meant to print 1 to 5 but never stops. Tap the bad line.", code: `local i = 1\nwhile i <= 5 do\n\tprint(i)\n\ti = 1\nend`, line: 4, fix: `\ti += 1`, why: "It resets i to 1 every pass instead of increasing it." },
				{ t: "write", q: "Print the multiples of 7 from 7 to 35 on one line, separated by spaces.\nExpected output: 7 14 21 28 35", starter: `--!strict\nlocal parts: {string} = {}\n`, expect: "7 14 21 28 35", must: ["for"], hint: "Loop i = 7, 35, 7 and table.insert(parts, tostring(i)), then print(table.concat(parts, \" \")).", solution: `--!strict\nlocal parts: {string} = {}\nfor i = 7, 35, 7 do\n\ttable.insert(parts, tostring(i))\nend\nprint(table.concat(parts, " "))` }
			],
			recap: "Describe an infinite loop and the two ways to stop one (break, or a condition that changes)."
		},
		{
			id: "lu06", level: "Beginner", title: "Functions",
			master: { who: "Kent Beck", note: "Creator of Extreme Programming. \"Make it work, make it right, make it fast,\" in that order. Small functions make all three easier." },
			items: [
				{ t: "pre", q: "Guess: what does return do inside a function?", opts: ["Restarts the function", "Sends a value back to whoever called it, and exits", "Prints a value", "Deletes the function"], a: 1, why: "return hands a result back and ends the function immediately." },
				{ t: "learn", text: "A function is a reusable, named block of code. Parameters are its inputs. In strict Luau you type both the inputs and the return value: (a: number, b: number): number. Calling the function runs it with real values called arguments. Functions can return several values at once.",
					code: `--!strict\nlocal function damage(base: number, mult: number): number\n\treturn base * mult\nend\nlocal function minMax(a: number, b: number): (number, number)\n\treturn math.min(a, b), math.max(a, b)\nend\nprint(damage(20, 1.5))\nlocal lo, hi = minMax(9, 4)\nprint(lo, hi)`,
					steps: [[2, "Two number parameters, and it returns a number."], [3, "Computes and returns base * mult."], [5, "(number, number) means it returns two numbers."], [6, "Returns two values."], [8, "Call it with 20 and 1.5, which prints 30."], [9, "Catch both return values in two variables."]],
					explain: { q: "Why put types on parameters?", opts: ["It makes the code run faster on every device", "Strict mode then catches wrong arguments, like damage(\"20\", 2), before the game runs", "It's required by Lua", "So print works"], a: 1, why: "Types turn runtime bugs into editor warnings. That's the point of --!strict." } },
				{ t: "predict", code: `local function f(x: number): number\n\tif x > 10 then\n\t\treturn 1\n\tend\n\treturn 2\nend\nprint(f(50), f(5))`, opts: ["1\t2", "1\t1", "2\t2", "1\t2\t2"], a: 0, why: "return exits immediately. f(50) returns 1 before reaching return 2." },
				{ t: "predict", code: `local function greet(name: string?): string\n\treturn "Hi " .. (name or "guest")\nend\nprint(greet(nil))\nprint(greet("Kay"))`, opts: ["Hi guest\nHi Kay", "Hi nil\nHi Kay", "Error", "Hi \nHi Kay"], a: 0, why: "name or \"guest\" gives a fallback when name is nil. It's a common Luau pattern for optional values." },
				{ t: "fill", q: "Complete the return type.", code: `local function isEven(n: number): ___\n\treturn n % 2 == 0\nend`, blanks: [["boolean"]], why: "A comparison like == produces true or false, which is a boolean." },
				{ t: "parsons", q: "Build a typed clamp function. Expected output: 100", lines: [`local function clampHealth(h: number): number`, `\treturn math.clamp(h, 0, 100)`, `end`, `print(clampHealth(250))`], expect: "100", why: "Define the function first, then call it. math.clamp limits a value to a range." },
				{ t: "bug", q: "This should print 8, but prints nil. Tap the bug.", code: `local function cube(n: number)\n\tlocal r = n * n * n\nend\nprint(cube(2))`, line: 2, fix: `\treturn n * n * n`, why: "The function computes r but never returns it. A function without return gives back nothing, which prints as nil. Adding a return type (: number) would make strict mode catch this." },
				{ t: "write", q: "Write a typed function xpForLevel(level: number): number that returns 100 * level^2. Print xpForLevel(3).\nExpected output: 900", starter: `--!strict\n`, tests: ``, expect: "900", must: ["function\\s+xpForLevel\\s*\\(\\s*level\\s*:\\s*number\\s*\\)\\s*:\\s*number"], hint: "return 100 * level ^ 2", solution: `--!strict\nlocal function xpForLevel(level: number): number\n\treturn 100 * level ^ 2\nend\nprint(xpForLevel(3))` }
			],
			recap: "Explain the difference between print inside a function and return from a function."
		},
		// ───────────────────────── INTERMEDIATE ─────────────────────────
		{
			id: "lu07", level: "Intermediate", title: "Tables as arrays",
			master: { who: "Rob Pike", note: "Co-creator of Go. One of his rules of programming: data dominates. Choose the right data structure and the algorithm usually becomes obvious." },
			items: [
				{ t: "pre", q: "Guess: in Luau, what index does the first item of an array have?", opts: ["0", "1", "-1", "It depends"], a: 1, why: "Lua and Luau arrays start at 1, not 0 as in Python, JavaScript or C++." },
				{ t: "learn", text: "A table with values in order is an array. The type {string} means an array of strings. Use table.insert to add, # for the length, and ipairs to loop in order. table.find returns the index of a value, or nil. table.remove(t, i) removes item i and shifts the rest down.",
					code: `--!strict\nlocal inventory: {string} = {"Sword", "Shield"}\ntable.insert(inventory, "Potion")\nprint(#inventory)\nfor i, item in ipairs(inventory) do\n\tprint(i, item)\nend\nprint(table.find(inventory, "Shield"))`,
					steps: [[2, "An array of strings with 2 items."], [3, "Add Potion at the end."], [4, "Length is now 3."], [5, "ipairs gives the index and the value, in order."], [6, "Prints 1 Sword, 2 Shield, 3 Potion."], [8, "Shield is at index 2."]],
					explain: { q: "What does inventory[4] give?", opts: ["Error", "nil", "Potion", "0"], a: 1, why: "Reading past the end of a table gives nil, not an error. That's why a nil check matters." } },
				{ t: "predict", code: `local t = {10, 20, 30}\ntable.remove(t, 1)\nprint(t[1], #t)`, opts: ["20\t2", "nil\t2", "10\t2", "20\t3"], a: 0, why: "Removing index 1 shifts everything down, so 20 becomes t[1] and the length is 2." },
				{ t: "predict", code: `local scores = {5, 9, 2}\ntable.sort(scores, function(a, b) return a > b end)\nprint(table.concat(scores, ","))`, opts: ["9,5,2", "2,5,9", "5,9,2", "9,2,5"], a: 0, why: "The comparison a > b sorts in descending order." },
				{ t: "fill", q: "Loop over the array in order.", code: `local names = {"A", "B"}\nfor i, n in ___(names) do\n\tprint(i, n)\nend`, blanks: [["ipairs"]], why: "ipairs walks an array from index 1 upward." },
				{ t: "parsons", q: "Find the highest score. Expected output: 42", lines: [`local scores: {number} = {12, 42, 7}`, `local best = -math.huge`, `for _, s in ipairs(scores) do`, `\tif s > best then best = s end`, `end`, `print(best)`], expect: "42", why: "Start at negative infinity so any real score beats it. _ means \"I don't need the index\"." },
				{ t: "bug", q: "The author expected 0-based indexing. Tap the line that prints nil.", code: `local weapons = {"Glock", "AK"}\nprint(weapons[0])`, line: 2, fix: `print(weapons[1])`, why: "Index 0 doesn't exist in this array. Luau starts at 1." },
				{ t: "write", q: "Write a typed function total(prices: {number}): number that adds up the array. Then print total({5, 10, 2.5}).\nExpected output: 17.5", starter: `--!strict\n`, expect: "17.5", must: ["function\\s+total\\s*\\(\\s*prices\\s*:\\s*\\{\\s*number\\s*\\}\\s*\\)\\s*:\\s*number", "ipairs"], hint: "local sum = 0, loop with ipairs, sum += p, return sum.", solution: `--!strict\nlocal function total(prices: {number}): number\n\tlocal sum = 0\n\tfor _, p in ipairs(prices) do\n\t\tsum += p\n\tend\n\treturn sum\nend\nprint(total({5, 10, 2.5}))` }
			],
			recap: "When is an array the right structure, and when isn't it? Hint: think about looking things up by name."
		},
		{
			id: "lu08", level: "Intermediate", title: "Tables as dictionaries",
			master: { who: "Fred Brooks", note: "Author of The Mythical Man-Month. His point: show someone your data tables and they'll understand your program. The shape of your data explains the code." },
			items: [
				{ t: "pre", q: "Guess: how do you look up a player's coins in coins = {Kay = 50}?", opts: ["coins[1]", "coins.Kay", "coins(\"Kay\")", "coins->Kay"], a: 1, why: "Dictionaries map keys to values. coins.Kay and coins[\"Kay\"] mean the same thing." },
				{ t: "learn", text: "A dictionary maps keys to values. The type {[string]: number} means string keys with number values. pairs loops over every key, but in no guaranteed order. Setting a key to nil removes it. # does not count dictionary entries, only array items.",
					code: `--!strict\nlocal prices: {[string]: number} = {\n\tGlock = 500,\n\tAK = 2700,\n}\nprices["Vest"] = 1000\nprices.Glock = nil\nlocal count = 0\nfor name, cost in pairs(prices) do\n\tcount += 1\nend\nprint(count, prices.AK, prices.Glock)`,
					steps: [[2, "String keys, number values."], [6, "Add a new key."], [7, "Setting it to nil deletes Glock."], [9, "pairs visits every remaining key. Order isn't guaranteed."], [12, "2 keys left (AK and Vest). Glock is now nil."]],
					explain: { q: "Why can't you rely on the order pairs visits keys in?", opts: ["Luau shuffles on purpose", "Dictionaries store keys in hash order, so if order matters, sort the keys into an array first", "pairs is broken", "It's alphabetical"], a: 1, why: "When you need a stable order, like a leaderboard, copy the keys into an array and table.sort it." } },
				{ t: "predict", code: `local stats = {hp = 100, armor = 50}\nstats.hp -= 30\nprint(stats.hp + stats.armor, stats.speed)`, opts: ["120\tnil", "150\tnil", "120\t0", "Error"], a: 0, why: "70 + 50 = 120. A missing key reads as nil." },
				{ t: "predict", code: `local t = {1, 2, 3, x = 10, y = 20}\nprint(#t)`, opts: ["3", "5", "2", "0"], a: 0, why: "# only counts the array part (1, 2, 3). The keys x and y aren't counted." },
				{ t: "fill", q: "Type this dictionary: player names (string) to their kill count (number).", code: `--!strict\nlocal kills: {[___]: number} = {}`, blanks: [["string"]], why: "{[KeyType]: ValueType}" },
				{ t: "parsons", q: "Count how many times each item appears. Expected output: 2", lines: [`local drops = {"gem", "coin", "gem"}`, `local counts: {[string]: number} = {}`, `for _, d in ipairs(drops) do`, `\tcounts[d] = (counts[d] or 0) + 1`, `end`, `print(counts.gem)`], expect: "2", why: "(counts[d] or 0) handles the first time a key appears, when it's still nil." },
				{ t: "bug", q: "This should print 3 owners, but prints 0. Tap the bug.", code: `local owners = {Kay = true, Rell = true, Max = true}\nprint(#owners)`, line: 2, fix: `-- count with pairs:\nlocal n = 0 for _ in pairs(owners) do n += 1 end print(n)`, why: "# doesn't count dictionary keys. Loop with pairs to count them." },
				{ t: "write", q: "Write a typed function richest(bank: {[string]: number}): string that returns the name with the most money. Print richest({Kay = 50, Rell = 900, Max = 300}).\nExpected output: Rell", starter: `--!strict\n`, expect: "Rell", must: ["pairs"], hint: "Track bestName and bestAmount while looping with pairs.", solution: `--!strict\nlocal function richest(bank: {[string]: number}): string\n\tlocal bestName, bestAmount = "", -math.huge\n\tfor name, amount in pairs(bank) do\n\t\tif amount > bestAmount then\n\t\t\tbestName, bestAmount = name, amount\n\t\tend\n\tend\n\treturn bestName\nend\nprint(richest({Kay = 50, Rell = 900, Max = 300}))` }
			],
			recap: "Explain when you'd store players in a dictionary keyed by UserId instead of an array."
		},
		{
			id: "lu09", level: "Intermediate", title: "Scope & closures",
			master: { who: "John Carmack", note: "Lead programmer of Doom and Quake. He has long recommended stepping through code line by line in a debugger to see what it really does, not what you think it does. Tracing scope is exactly that habit." },
			items: [
				{ t: "pre", q: "Guess: can a function use a local variable declared outside it?", opts: ["Never", "Yes, if the variable was declared before the function, in an enclosing scope", "Only globals", "Only numbers"], a: 1, why: "Inner functions can see locals from their enclosing scopes. A function that keeps a variable alive this way is called a closure." },
				{ t: "learn", text: "A local only exists inside its block: a function, an if, a loop or do...end. An inner function can capture an outer local and keep it alive even after the outer function returns. That's a closure. It's how Roblox code keeps private state like cooldowns and counters.",
					code: `--!strict\nlocal function makeCounter(): () -> number\n\tlocal count = 0\n\treturn function(): number\n\t\tcount += 1\n\t\treturn count\n\tend\nend\nlocal nextId = makeCounter()\nprint(nextId(), nextId(), nextId())`,
					steps: [[2, "Returns a function type: () -> number."], [3, "count is local to this call of makeCounter."], [4, "Return a new function that captures count."], [5, "Each call changes the same captured count."], [9, "nextId holds the inner function, and count lives on inside it."], [10, "Prints 1 2 3."]],
					explain: { q: "If you call makeCounter() a second time, does the new counter start at 1?", opts: ["Yes, each call creates a fresh count", "No, it continues from 3", "Error", "It starts at 0 and stays there"], a: 0, why: "Every call runs local count = 0 again, so each counter gets its own private variable." } },
				{ t: "predict", code: `local x = 1\ndo\n\tlocal x = 2\n\tprint(x)\nend\nprint(x)`, opts: ["2\n1", "2\n2", "1\n1", "1\n2"], a: 0, why: "The inner local x shadows the outer one only inside the do...end block." },
				{ t: "predict", code: `local fns = {}\nfor i = 1, 3 do\n\tfns[i] = function() return i * 10 end\nend\nprint(fns[1](), fns[3]())`, opts: ["10\t30", "30\t30", "10\t10", "nil\tnil"], a: 0, why: "In Luau each loop pass gets a fresh i, so each function captures its own value." },
				{ t: "fill", q: "Return a function that adds n to its input.", code: `local function adder(n: number): (number) -> number\n\treturn ___(x: number): number\n\t\treturn x + n\n\tend\nend\nprint(adder(5)(10))`, blanks: [["function"]], why: "An anonymous function: function(params) ... end" },
				{ t: "parsons", q: "Build a cooldown checker with private state. Expected output: true\nfalse", lines: [`local function makeCooldown(sec: number)`, `\tlocal last = -math.huge`, `\treturn function(now: number): boolean`, `\t\tif now - last < sec then return false end`, `\t\tlast = now`, `\t\treturn true`, `\tend`, `end`, `local canFire = makeCooldown(2)`, `print(canFire(10))`, `print(canFire(11))`], expect: "true\nfalse", why: "last is private to the closure. At time 11, only 1 second has passed, which is less than 2, so it returns false." },
				{ t: "bug", q: "This prints nil instead of 5. Tap the bug.", code: `if true then\n\tlocal speed = 5\nend\nprint(speed)`, line: 2, fix: `-- declare speed outside the if:\nlocal speed = 0\nif true then speed = 5 end`, why: "speed only exists inside the if block. Outside it, speed is an unknown global. Strict mode flags this." },
				{ t: "write", q: "Write makeBank(start: number) that returns two functions, deposit(n) and balance(). Both share a private balance. Then run:\nlocal dep, bal = makeBank(100)\ndep(50)\nprint(bal())\nExpected output: 150", starter: `--!strict\n`, tests: `local dep, bal = makeBank(100)\ndep(50)\nprint(bal())`, expect: "150", must: ["function\\s+makeBank"], hint: "local money = start, then return function(n) money += n end, function() return money end", solution: `--!strict\nfunction makeBank(start: number): ((number) -> (), () -> number)\n\tlocal money = start\n\tlocal function deposit(n: number)\n\t\tmoney += n\n\tend\n\tlocal function balance(): number\n\t\treturn money\n\tend\n\treturn deposit, balance\nend` }
			],
			recap: "In your own words: what is a closure, and why is it useful for a cooldown?"
		},
		{
			id: "lu10", level: "Intermediate", title: "Errors: pcall & assert",
			master: { who: "Brian Kernighan", note: "\"Debugging is twice as hard as writing the code in the first place.\" Write code that fails loudly and clearly, so the bugs come to you." },
			items: [
				{ t: "pre", q: "Guess: what does pcall do?", opts: ["Calls a player", "Runs a function and catches any error instead of crashing", "Prints and calls", "Pauses the script"], a: 1, why: "pcall stands for protected call. It returns ok, result, or false, errorMessage." },
				{ t: "learn", text: "error(msg) stops the current code with a message. assert(cond, msg) raises an error when the condition is false. pcall(fn, ...) runs fn safely: it returns true plus the results, or false plus the error. In Roblox, wrap anything that can fail outside your control, such as DataStore calls and HTTP requests, in pcall.",
					code: `--!strict\nlocal function withdraw(balance: number, amt: number): number\n\tassert(amt > 0, "amount must be positive")\n\tif amt > balance then\n\t\terror("insufficient funds", 0)\n\tend\n\treturn balance - amt\nend\nlocal ok, result = pcall(withdraw, 100, 500)\nprint(ok, result)\nprint(pcall(withdraw, 100, 40))`,
					steps: [[3, "Guard: crash early on bad input."], [5, "error with level 0 means no file or line prefix in the message."], [9, "pcall calls withdraw(100, 500) safely."], [10, "Prints false and insufficient funds."], [11, "Success: true 60."]],
					explain: { q: "Why use pcall around DataStore:GetAsync in Roblox?", opts: ["It's faster", "Roblox servers can throttle or fail requests, and without pcall one failure crashes the whole script", "It's required syntax", "It makes the data private"], a: 1, why: "External services fail sometimes. pcall lets you retry or fall back instead of crashing." } },
				{ t: "predict", code: `local ok, err = pcall(function()\n\terror("boom", 0)\nend)\nprint(ok, err)`, opts: ["false\tboom", "true\tboom", "false\tnil", "Error: boom"], a: 0, why: "pcall caught the error. ok is false and err holds the message." },
				{ t: "predict", code: `local ok, v = pcall(function() return 7 * 6 end)\nprint(ok, v)`, opts: ["true\t42", "false\t42", "42\ttrue", "true\tnil"], a: 0, why: "No error, so it returns true followed by the function's results." },
				{ t: "fill", q: "Crash with a clear message if qty isn't positive.", code: `local qty = 3\n___(qty > 0, "qty must be positive")`, blanks: [["assert"]], why: "assert(condition, message) raises the message when the condition is false." },
				{ t: "parsons", q: "Retry a flaky call up to 3 times. Expected output: attempt 3 ok", lines: [`local tries = 0`, `local function flaky(): string`, `\ttries += 1`, `\tif tries < 3 then error("busy", 0) end`, `\treturn "ok"`, `end`, `for attempt = 1, 3 do`, `\tlocal ok, res = pcall(flaky)`, `\tif ok then print("attempt " .. attempt .. " " .. res) break end`, `end`], expect: "attempt 3 ok", why: "This is the standard retry pattern for DataStore and HTTP calls. Real code adds task.wait between attempts (backoff)." },
				{ t: "mcq", q: "A pcall returns false. What should production code usually do?", opts: ["Ignore it", "Log the error with context (warn), then retry or fall back safely", "Kick the player", "Call error() again immediately"], a: 1, why: "Swallowing errors silently hides bugs. Log them, then recover on purpose." },
				{ t: "write", q: "Write safeDivide(a: number, b: number): (boolean, number | string). It should return false, \"divide by zero\" when b is 0, and otherwise true and a / b. Use error inside and pcall in the wrapper.\nTests print: false divide by zero\ntrue 2.5", starter: `--!strict\nlocal function divide(a: number, b: number): number\n\tif b == 0 then error("divide by zero", 0) end\n\treturn a / b\nend\n`, tests: `print(safeDivide(1, 0))\nprint(safeDivide(5, 2))`, expect: "false\tdivide by zero\ntrue\t2.5", must: ["pcall"], hint: "function safeDivide(a, b) return pcall(divide, a, b) end", solution: `--!strict\nlocal function divide(a: number, b: number): number\n\tif b == 0 then error("divide by zero", 0) end\n\treturn a / b\nend\nfunction safeDivide(a: number, b: number): (boolean, number | string)\n\treturn pcall(divide, a, b)\nend` }
			],
			recap: "Explain the difference between assert and pcall: one raises errors, one catches them."
		},
		{
			id: "lu11", level: "Intermediate", title: "Types & module patterns",
			master: { who: "Yaron Minsky", note: "Jane Street engineer and OCaml advocate who coined \"make illegal states unrepresentable\". Design your types so bugs can't even be written." },
			items: [
				{ t: "pre", q: "Guess: what does a type alias like type Item = {name: string, price: number} do?", opts: ["Creates an item in the game", "Names a table shape so strict mode can check every use of it", "Makes a class", "Nothing at runtime, and it's useless"], a: 1, why: "Types don't exist at runtime, but they let the checker catch typos and missing fields everywhere." },
				{ t: "learn", text: "type gives a name to a table shape. A field with ? is optional. A union like \"Idle\" | \"Running\" restricts a value to exact strings, so typos become errors. A ModuleScript returns one table, and other scripts require() it. export type lets them use your types too.",
					code: `--!strict\ntype State = "Idle" | "Running" | "Dead"\ntype Item = {\n\tname: string,\n\tprice: number,\n\tstock: number?,\n}\nlocal Shop = {}\nfunction Shop.label(item: Item): string\n\treturn item.name .. " $" .. item.price\nend\nlocal state: State = "Running"\nprint(Shop.label({name = "Vest", price = 1000}), state)`,
					steps: [[2, "A union of literal strings. State can only be one of these three."], [3, "A named table shape."], [6, "stock is optional, so you can leave it out."], [8, "Module pattern: a table of functions."], [9, "Functions live on the table: Shop.label."], [12, "state = \"Runing\" (a typo) would be a type error."]],
					explain: { q: "Why use \"Idle\" | \"Running\" | \"Dead\" instead of string?", opts: ["It's faster", "A typo like \"Runing\" becomes a compile-time error instead of a silent bug", "Strings can't be compared", "Required by Roblox"], a: 1, why: "This is \"make illegal states unrepresentable\": the type only allows valid values." } },
				{ t: "mcq", q: "In a ModuleScript, what must the script end with?", opts: ["end", "return <the module table>", "print(module)", "export"], a: 1, why: "require() gives back whatever the ModuleScript returns, which is usually a single table." },
				{ t: "fill", q: "Make the field optional.", code: `type Profile = {\n\tname: string,\n\tclan: string___,\n}`, blanks: [["?"]], why: "string? means a string or nil." },
				{ t: "predict", code: `type Vec = {x: number, y: number}\nlocal function len(v: Vec): number\n\treturn math.sqrt(v.x ^ 2 + v.y ^ 2)\nend\nprint(len({x = 3, y = 4}))`, opts: ["5", "7", "25", "12"], a: 0, why: "The 3-4-5 triangle: sqrt(9 + 16) = 5." },
				{ t: "parsons", q: "Write a tiny module and use it. Expected output: 15", lines: [`local MathUtil = {}`, `function MathUtil.sum(list: {number}): number`, `\tlocal s = 0`, `\tfor _, n in ipairs(list) do s += n end`, `\treturn s`, `end`, `print(MathUtil.sum({4, 5, 6}))`], expect: "15", why: "Same shape as a ModuleScript: build a table, attach functions, use it." },
				{ t: "bug", q: "Strict mode flags one line. Which one?", code: `--!strict\ntype Mode = "Easy" | "Hard"\nlocal a: Mode = "Easy"\nlocal b: Mode = "Medium"`, line: 4, fix: `local b: Mode = "Hard"`, why: "\"Medium\" isn't in the union, so the type checker rejects it." },
				{ t: "write", q: "Define type Weapon = {name: string, damage: number, fireRate: number}. Write dps(w: Weapon): number that returns damage * fireRate. Print dps for {name = \"AK\", damage = 30, fireRate = 10}.\nExpected output: 300", starter: `--!strict\n`, expect: "300", must: ["type\\s+Weapon", "dps\\s*\\(\\s*w\\s*:\\s*Weapon\\s*\\)\\s*:\\s*number"], hint: "local function dps(w: Weapon): number return w.damage * w.fireRate end", solution: `--!strict\ntype Weapon = {name: string, damage: number, fireRate: number}\nlocal function dps(w: Weapon): number\n\treturn w.damage * w.fireRate\nend\nprint(dps({name = "AK", damage = 30, fireRate = 10}))` }
			],
			recap: "Explain \"make illegal states unrepresentable\" using a game example."
		},
		// ───────────────────────── ADVANCED ─────────────────────────
		{
			id: "lu12", level: "Advanced", title: "OOP with metatables",
			master: { who: "Barbara Liskov", note: "Turing Award winner whose work on abstract data types shaped object-oriented programming. Hide the internals and expose a small, honest interface." },
			items: [
				{ t: "pre", q: "Guess: what does __index do in a metatable?", opts: ["Counts items", "Tells Luau where to look when a key is missing from the table", "Sorts the table", "Makes the table read-only"], a: 1, why: "If obj.foo is missing, Luau checks the metatable's __index. That's how objects find shared methods on a class." },
				{ t: "learn", text: "The Luau class pattern: a Class table holds the methods, Class.__index = Class, and Class.new() creates an object with setmetatable(data, Class). Calling obj:method() passes obj as self. Strict code also declares a type for the object.",
					code: `--!strict\nlocal Gun = {}\nGun.__index = Gun\ntype Gun = typeof(setmetatable({} :: {ammo: number, mag: number}, Gun))\nfunction Gun.new(mag: number): Gun\n\treturn setmetatable({ammo = mag, mag = mag}, Gun)\nend\nfunction Gun.fire(self: Gun): boolean\n\tif self.ammo <= 0 then return false end\n\tself.ammo -= 1\n\treturn true\nend\nlocal g = Gun.new(2)\nprint(g:fire(), g:fire(), g:fire(), g.ammo)`,
					steps: [[2, "The class table holds the methods."], [3, "Missing keys on an object fall back to Gun."], [4, "The object type: its fields plus the Gun methods."], [6, "Each object gets its own fields, sharing Gun as its metatable."], [8, "Methods take self, the object being used."], [13, "g:fire() is shorthand for Gun.fire(g). Three shots, two rounds: true true false 0."]],
					explain: { q: "Why put fire on Gun instead of copying it into every object?", opts: ["Luau requires it", "Every gun shares one copy of the method through __index, which saves memory and keeps a single source of truth", "So it runs faster", "Objects can't hold functions"], a: 1, why: "Shared methods live on the class, and per-object data lives on the object." } },
				{ t: "predict", code: `local A = {}\nA.__index = A\nfunction A.hi(self) return "A:" .. self.n end\nlocal o = setmetatable({n = 1}, A)\nlocal p = setmetatable({n = 2}, A)\nprint(o:hi(), p:hi())`, opts: ["A:1\tA:2", "A:1\tA:1", "Error", "A:2\tA:2"], a: 0, why: "Both objects share hi, but self is different for each call." },
				{ t: "mcq", q: "What's the difference between g.fire(g) and g:fire()?", opts: ["Nothing, : just passes g as the first argument automatically", "The colon version is slower", "The dot version can't access fields", "The colon version makes a copy"], a: 0, why: "The colon is syntax sugar for passing self." },
				{ t: "fill", q: "Finish the constructor so objects find the class methods.", code: `local Car = {}\nCar.__index = Car\nfunction Car.new(speed: number)\n\treturn ___({speed = speed}, Car)\nend`, blanks: [["setmetatable"]], why: "setmetatable(obj, Class) links the object to its class." },
				{ t: "parsons", q: "Build a Wallet class. Expected output: 75", lines: [`local Wallet = {}`, `Wallet.__index = Wallet`, `function Wallet.new(start: number)`, `\treturn setmetatable({cash = start}, Wallet)`, `end`, `function Wallet:spend(n: number)`, `\tself.cash -= n`, `end`, `local w = Wallet.new(100)`, `w:spend(25)`, `print(w.cash)`], expect: "75", why: "function Wallet:spend is sugar for function Wallet.spend(self, n)." },
				{ t: "bug", q: "Calling the method errors with \"attempt to index nil\". Tap the bug.", code: `local Dog = {}\nDog.__index = Dog\nfunction Dog:speak() return self.name .. " barks" end\nlocal d = setmetatable({name = "Rex"}, Dog)\nprint(d.speak())`, line: 5, fix: `print(d:speak())`, why: "d.speak() passes no self, so self is nil. Use the colon: d:speak()." },
				{ t: "write", q: "Create a class Health with Health.new(max: number), :damage(n) that never drops below 0, and :isDead(): boolean. Tests run:\nlocal h = Health.new(50)\nh:damage(30) print(h.current, h:isDead())\nh:damage(30) print(h.current, h:isDead())\nExpected output: 20 false / 0 true (tab-separated)", starter: `--!strict\n`, tests: `local h = Health.new(50)\nh:damage(30) print(h.current, h:isDead())\nh:damage(30) print(h.current, h:isDead())`, expect: "20\tfalse\n0\ttrue", must: ["__index", "setmetatable"], hint: "Store current = max. In damage use math.max(0, self.current - n). isDead returns self.current <= 0.", solution: `--!strict\nHealth = {}\nHealth.__index = Health\nfunction Health.new(max: number)\n\treturn setmetatable({max = max, current = max}, Health)\nend\nfunction Health:damage(n: number)\n\tself.current = math.max(0, self.current - n)\nend\nfunction Health:isDead(): boolean\n\treturn self.current <= 0\nend` }
			],
			recap: "Explain __index in plain words, as if teaching a friend who's never seen a metatable."
		},
		{
			id: "lu13", level: "Advanced", title: "The task library",
			prelude: TASK_PRELUDE,
			master: { who: "Donald Knuth", note: "Author of The Art of Computer Programming. \"Premature optimization is the root of all evil.\" Use the modern task scheduler correctly first; tune it later." },
			items: [
				{ t: "pre", q: "Guess: why do Roblox engineers use task.wait() instead of wait()?", opts: ["They're identical", "wait() is deprecated and throttled; task.wait() runs on the modern scheduler and resumes precisely", "task.wait is shorter", "wait() only works on the client"], a: 1, why: "Legacy wait() and spawn() are deprecated. They can be delayed by throttling. The task library replaces them." },
				{ t: "learn", text: "task.spawn(fn) runs fn right away on a new thread. task.defer(fn) runs it a bit later, after the current code finishes. task.delay(t, fn) runs it after t seconds. task.wait(t) pauses the current thread and returns the time actually waited. task.cancel(thread) stops a scheduled thread. This lesson runs on a virtual clock that mimics Roblox's scheduler, and now() shows the virtual time.",
					code: `--!strict\nprint("A")\ntask.defer(function() print("D (deferred)") end)\ntask.spawn(function()\n\tprint("B (spawned, runs now)")\n\ttask.wait(1)\n\tprint("E after 1s at", now())\nend)\nprint("C")`,
					steps: [[2, "Runs first: prints A."], [3, "Deferred: queued until the current code finishes."], [4, "spawn runs immediately..."], [5, "...so B prints before C."], [6, "This thread sleeps for 1 second. Control returns to the main code."], [9, "C prints. Then the deferred D runs. E prints at time 1."]],
					explain: { q: "What order prints?", opts: ["A B C D E", "A C B D E", "A D B C E", "A B D C E"], a: 0, why: "spawn runs immediately (B), then the main code continues (C), then deferred work (D), then the 1-second wake-up (E)." } },
				{ t: "predict", code: `task.delay(2, function() print("boom at", now()) end)\ntask.delay(1, function() print("tick at", now()) end)\nprint("armed")`, opts: ["armed\ntick at\t1\nboom at\t2", "boom at\t2\ntick at\t1\narmed", "armed\nboom at\t2\ntick at\t1", "tick at\t1\nboom at\t2\narmed"], a: 0, why: "Delays fire by time, not by the order you wrote them. The main code prints armed first." },
				{ t: "predict", code: `local t = task.delay(5, function() print("never") end)\ntask.cancel(t)\ntask.wait(6)\nprint("done at", now())`, opts: ["done at\t6", "never\ndone at\t6", "done at\t5", "Error"], a: 0, why: "task.cancel removed the delayed thread before it ran." },
				{ t: "fill", q: "Pause this loop for 0.5 seconds each pass, the modern way.", code: `for i = 1, 3 do\n\tprint(i)\n\ttask.___(0.5)\nend`, blanks: [["wait"]], why: "task.wait(seconds) yields this thread. Never use the deprecated wait()." },
				{ t: "parsons", q: "Run a round timer that ticks every second for 3 seconds, then ends. Expected output: 3\n2\n1\nround over at 3", lines: [`task.spawn(function()`, `\tfor s = 3, 1, -1 do`, `\t\tprint(s)`, `\t\ttask.wait(1)`, `\tend`, `\tprint("round over at", now())`, `end)`], expect: "3\n2\n1\nround over at\t3", why: "Put long loops in their own thread with task.spawn so they don't block other code." },
				{ t: "mcq", q: "A while true do loop with no yield runs on the server. What happens?", opts: ["It runs in the background", "It never yields, so the script hangs and Roblox eventually kills it with a timeout error", "Roblox adds a wait for you", "Nothing"], a: 1, why: "Luau is single-threaded per VM. Infinite loops must call task.wait() somewhere." },
				{ t: "write", q: "Write startRegen(hp: {value: number}, max: number): thread. It should task.spawn a loop that adds 10 to hp.value every 1 second until it reaches max (clamp it), then stops, and return the thread. Tests:\nlocal hp = {value = 70}\nstartRegen(hp, 100)\ntask.wait(5)\nprint(hp.value, now())\nExpected output: 100 5", starter: `--!strict\n`, tests: `local hp = {value = 70}\nstartRegen(hp, 100)\ntask.wait(5)\nprint(hp.value, now())`, expect: "100\t5", must: ["task\\.spawn", "task\\.wait"], hint: "return task.spawn(function() while hp.value < max do task.wait(1) hp.value = math.min(max, hp.value + 10) end end)", solution: `--!strict\nfunction startRegen(hp: {value: number}, max: number): thread\n\treturn task.spawn(function()\n\t\twhile hp.value < max do\n\t\t\ttask.wait(1)\n\t\t\thp.value = math.min(max, hp.value + 10)\n\t\tend\n\tend)\nend` }
			],
			recap: "Explain task.spawn vs task.defer vs task.delay with a gun-reload example."
		},
		{
			id: "lu14", level: "Advanced", title: "Connections & cleanup",
			prelude: TASK_PRELUDE,
			master: { who: "Grace Hopper", note: "Built one of the first compilers and helped popularize the word \"debugging\" (her team found a literal moth in a relay). Leaked connections are the bugs that slowly eat a live server." },
			items: [
				{ t: "pre", q: "Guess: what happens if you :Connect to an event and never :Disconnect?", opts: ["Nothing, Roblox cleans it up", "The handler stays alive and keeps firing, a memory and logic leak, until the instance is destroyed", "It disconnects after 1 minute", "Error"], a: 1, why: "Connections live until you disconnect them or the instance is destroyed. Leaked connections cause duplicate firing and memory growth." },
				{ t: "learn", text: "signal:Connect(fn) returns an RBXScriptConnection. Store it and call :Disconnect() when the thing it serves goes away, such as a player leaving, a round ending or a tool being unequipped. A common pattern is a cleanup list (often called a Janitor or Maid): collect every connection and disconnect them all at once. :Once(fn) disconnects itself after the first fire. This lesson uses Kodo's Signal mock, which matches Roblox's API.",
					code: `--!strict\nlocal Touched = Signal.new()\nlocal connections: {any} = {}\ntable.insert(connections, Touched:Connect(function(who) print("hit", who) end))\ntable.insert(connections, Touched:Connect(function() print("sfx") end))\nTouched:Fire("Kay")\nfor _, c in ipairs(connections) do c:Disconnect() end\ntable.clear(connections)\nTouched:Fire("Rell")\nprint("handlers left:", Touched:Count())`,
					steps: [[2, "A signal, like Part.Touched."], [3, "The cleanup list."], [4, "Store every connection you make."], [6, "Both handlers fire."], [7, "Teardown: disconnect everything."], [8, "Empty the list so it doesn't hold dead references."], [9, "Nothing prints. No handlers are left."]],
					explain: { q: "Where should this teardown run in a real game?", opts: ["Never", "When the owner goes away: Players.PlayerRemoving, a round ending, a tool's Unequipped, or a component's Destroy method", "Every frame", "Only in Studio"], a: 1, why: "Tie the lifetime of each connection to the object it serves." } },
				{ t: "predict", code: `local s = Signal.new()\nlocal n = 0\nlocal c = s:Connect(function() n += 1 end)\ns:Fire() s:Fire()\nc:Disconnect()\ns:Fire()\nprint(n, c.Connected)`, opts: ["2\tfalse", "3\tfalse", "2\ttrue", "3\ttrue"], a: 0, why: "Two fires counted, then it was disconnected. Connected becomes false." },
				{ t: "predict", code: `local s = Signal.new()\ns:Once(function(x) print("first", x) end)\ns:Fire(1)\ns:Fire(2)\nprint(s:Count())`, opts: ["first\t1\n0", "first\t1\nfirst\t2\n0", "first\t1\n1", "first\t2\n0"], a: 0, why: "Once disconnects itself after the first fire." },
				{ t: "bug", q: "Every time a player respawns, the damage handler stacks up and fires multiple times. Tap the leak.", code: `local Damaged = Signal.new()\nlocal function onSpawn()\n\tDamaged:Connect(function(n) print("ouch", n) end)\nend\nonSpawn() onSpawn()\nDamaged:Fire(10)`, line: 3, fix: `-- store and disconnect the old one:\nif conn then conn:Disconnect() end\nconn = Damaged:Connect(function(n) print("ouch", n) end)`, why: "Each spawn adds another connection and none are ever disconnected, so one hit prints twice. Real Roblox code also connects to the new Humanoid each respawn and cleans up on death." },
				{ t: "fill", q: "Disconnect the stored connection.", code: `local conn = Signal.new():Connect(function() end)\nconn:___()\nprint(conn.Connected)`, blanks: [["Disconnect"]], why: "RBXScriptConnection:Disconnect() stops the handler. Connected becomes false." },
				{ t: "parsons", q: "Build a minimal Janitor class. Expected output: 0", lines: [`local Janitor = {}`, `Janitor.__index = Janitor`, `function Janitor.new() return setmetatable({items = {}}, Janitor) end`, `function Janitor:Add(conn) table.insert(self.items, conn) return conn end`, `function Janitor:Cleanup()`, `\tfor _, c in ipairs(self.items) do c:Disconnect() end`, `\ttable.clear(self.items)`, `end`, `local sig, j = Signal.new(), Janitor.new()`, `j:Add(sig:Connect(function() end))`, `j:Cleanup()`, `print(sig:Count())`], expect: "0", why: "One object owns every connection, and one call tears them all down. Production libraries like Trove and Janitor follow this pattern and also handle Instances and threads." },
				{ t: "write", q: "Write a class Round with Round.new(sig), which connects to sig and counts fires in self.hits, and :End(), which disconnects. It must be safe to call twice. Tests:\nlocal s = Signal.new()\nlocal r = Round.new(s)\ns:Fire() s:Fire()\nr:End() r:End()\ns:Fire()\nprint(r.hits, s:Count())\nExpected output: 2 0", starter: `--!strict\n`, tests: `local s = Signal.new()\nlocal r = Round.new(s)\ns:Fire() s:Fire()\nr:End() r:End()\ns:Fire()\nprint(r.hits, s:Count())`, expect: "2\t0", must: ["Disconnect"], hint: "In new, self.conn = sig:Connect(function() self.hits += 1 end). In End: if self.conn then self.conn:Disconnect() self.conn = nil end", solution: `--!strict\nRound = {}\nRound.__index = Round\nfunction Round.new(sig)\n\tlocal self = setmetatable({hits = 0, conn = nil}, Round)\n\tself.conn = sig:Connect(function()\n\t\tself.hits += 1\n\tend)\n\treturn self\nend\nfunction Round:End()\n\tif self.conn then\n\t\tself.conn:Disconnect()\n\t\tself.conn = nil\n\tend\nend` }
			],
			recap: "Explain why your gun system should disconnect its input connections when the tool is unequipped."
		},
		{
			id: "lu15", level: "Advanced", title: "Zero-trust RemoteEvents",
			master: { who: "Ross Anderson", note: "Cambridge security engineering pioneer. Security means assuming the other side is hostile. In Roblox, every client is a potential exploiter." },
			items: [
				{ t: "pre", q: "Guess: an exploiter can fire your RemoteEvent with ANY arguments. What should the server trust?", opts: ["Whatever the client sends", "Only the player argument Roblox adds automatically. Every other argument must be validated", "Only numbers", "Values under 100"], a: 1, why: "OnServerEvent's first parameter (player) comes from Roblox and can't be spoofed. Everything after it comes from the client and might be fake." },
				{ t: "learn", text: "Zero trust means the server validates type, range, ownership, rate and physical plausibility for every remote call. Declare client arguments as unknown, then narrow them with typeof checks before use. Reject NaN (it fails x == x), infinities and huge numbers. Look prices up on the server; never accept a price from the client.",
					code: `--!strict\nlocal PRICES: {[string]: number} = {Glock = 500, Vest = 1000}\nlocal function validateBuy(itemId: unknown, qty: unknown): (boolean, string)\n\tif typeof(itemId) ~= "string" then return false, "bad item type" end\n\tif PRICES[itemId] == nil then return false, "unknown item" end\n\tif typeof(qty) ~= "number" or qty ~= qty then return false, "bad qty" end\n\tif qty % 1 ~= 0 or qty < 1 or qty > 10 then return false, "qty out of range" end\n\treturn true, "ok"\nend\nprint(validateBuy("Glock", 2))\nprint(validateBuy("Glock", 0/0))\nprint(validateBuy({}, 1))`,
					steps: [[2, "Prices live on the server only."], [3, "Client data comes in typed as unknown, which forces you to check it."], [4, "Type check: typeof narrows unknown to string."], [5, "Whitelist: the item must exist."], [6, "qty ~= qty is only true for NaN, so this rejects it."], [7, "Must be a whole number from 1 to 10."]],
					explain: { q: "Why check qty ~= qty?", opts: ["It's always false", "NaN is the only value not equal to itself, and NaN passes < and > checks that should fail", "Luau needs it", "To check for nil"], a: 1, why: "Every comparison with NaN is false, so qty < 1 doesn't catch it. Exploiters send 0/0 to slip past naive checks." } },
				{ t: "predict", code: `local x = 0/0\nprint(x < 1, x > 10, x ~= x)`, opts: ["false\tfalse\ttrue", "true\tfalse\tfalse", "false\tfalse\tfalse", "true\ttrue\ttrue"], a: 0, why: "NaN fails every comparison, so only x ~= x is true. That's why range checks alone are not enough." },
				{ t: "mcq", q: "A client fires BuyItem:FireServer(\"Vest\", 1, 1) where the last argument is the price. What's correct?", opts: ["Charge the price the client sent", "Ignore the client's price and look it up from a server-side table", "Charge whichever is higher", "Kick the player for sending a price"], a: 1, why: "Never trust values the server can determine itself. The price, damage, cooldowns and positions belong to the server." },
				{ t: "mcq", q: "Which belongs on the server for a gun system?", opts: ["Hit validation: ray origin near the character, target in range, fire-rate limit, ammo count", "Muzzle flash effects", "Crosshair UI", "Recoil camera shake"], a: 0, why: "The client handles visuals and feel. The server decides outcomes such as damage, ammo and hits." },
				{ t: "fill", q: "Narrow the unknown value safely before using it as a string.", code: `local function check(v: unknown): boolean\n\treturn ___(v) == "string" and #(v :: string) <= 20\nend\nprint(check("hi"), check(5))`, blanks: [["typeof"]], why: "typeof works on every Luau value, including Roblox types like Vector3. It's the standard guard." },
				{ t: "parsons", q: "Build a per-player rate limiter: at most 3 calls per second. Expected output: true\ntrue\ntrue\nfalse\ntrue", lines: [`local lastCalls: {[number]: {number}} = {}`, `local function allow(userId: number, now: number): boolean`, `\tlocal list = lastCalls[userId] or {}`, `\tlastCalls[userId] = list`, `\twhile #list > 0 and now - list[1] >= 1 do table.remove(list, 1) end`, `\tif #list >= 3 then return false end`, `\ttable.insert(list, now)`, `\treturn true`, `end`, `for _, t in ipairs({0, 0.1, 0.2, 0.3, 1.05}) do print(allow(1, t)) end`], expect: "true\ntrue\ntrue\nfalse\ntrue", why: "A sliding window drops calls older than 1 second. In a real game, clear lastCalls[userId] on PlayerRemoving so it doesn't leak." },
				{ t: "write", q: "Write validateHit(shooterPos: unknown, targetPos: unknown, maxRange: number): boolean. Positions are tables {x: number, y: number, z: number}. Return false unless both are tables whose x, y, z are finite numbers (not NaN, not ±math.huge) and the distance is <= maxRange.\nTests print: true false false false", starter: `--!strict\nlocal function isFinite(n: unknown): boolean\n\treturn typeof(n) == "number" and n == n and n ~= math.huge and n ~= -math.huge\nend\n`, tests: `print(validateHit({x=0,y=0,z=0}, {x=3,y=4,z=0}, 10))\nprint(validateHit({x=0,y=0,z=0}, {x=300,y=0,z=0}, 10))\nprint(validateHit({x=0,y=0,z=0}, {x=0/0,y=0,z=0}, 10))\nprint(validateHit("hax", {x=1,y=1,z=1}, 10))`, expect: "true\nfalse\nfalse\nfalse", must: ["typeof"], hint: "Write a helper isVec(v) that checks typeof(v) == \"table\" and isFinite on each of x, y, z. Then compute math.sqrt(dx^2 + dy^2 + dz^2) <= maxRange.", solution: `--!strict\nlocal function isFinite(n: unknown): boolean\n\treturn typeof(n) == "number" and n == n and n ~= math.huge and n ~= -math.huge\nend\nlocal function isVec(v: unknown): boolean\n\tif typeof(v) ~= "table" then return false end\n\tlocal t = v :: {[string]: unknown}\n\treturn isFinite(t.x) and isFinite(t.y) and isFinite(t.z)\nend\nfunction validateHit(shooterPos: unknown, targetPos: unknown, maxRange: number): boolean\n\tif not isVec(shooterPos) or not isVec(targetPos) then return false end\n\tlocal a = shooterPos :: {x: number, y: number, z: number}\n\tlocal b = targetPos :: {x: number, y: number, z: number}\n\tlocal dx, dy, dz = a.x - b.x, a.y - b.y, a.z - b.z\n\treturn math.sqrt(dx * dx + dy * dy + dz * dz) <= maxRange\nend` }
			],
			recap: "List every check your gun system's Fire remote should perform on the server."
		}
	],
	test: { title: "Luau proficiency test", size: 15 }
};
