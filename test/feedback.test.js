// Runnable test: node test/feedback.test.js
// forge feedback prints one block for whoever helps, and copies it with a
// clipboard tool. Every system (stand-ins for every clipboard tool forge may
// start, first on PATH, so the real clipboard is never reached):
//  - the grammar every line is held to is closed: its only open parts are
//    numbers and the commit's 12 hex digits (a check over the regexes' own
//    text, so it holds for states no check samples);
//  - the system and git lines are built from words in lib/feedback.js and
//    numbers, whatever the system or git says about itself (a custom label, a
//    path, a version's tail), fed to the builders on every system and, on
//    macOS and Linux, by a git stand-in;
//  - every line of the block is one of its fixed forms (a fixed phrase, a
//    version, a count, a yes/no fact), over every broken state: no store, an
//    incomplete store, a store the loader refuses, a failing check, a setting
//    file that does not parse, a manifest.json that does not parse, a token in
//    the environment, a secret command, a failing install check, no git;
//  - nothing private reaches it, checked down to any 6 letters in a row: a
//    private page's name inside a file name forge check names, the secret
//    command's text inside a setting file that does not parse, a token;
//  - the secret command is never started;
//  - it says whether this terminal finds the command (its own PATH);
//  - the clipboard tool receives exactly the block printed; "copied" only
//    when a tool exited 0, else the line says to select and copy it.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { check, done, run, tmp, makeStore, makeSrc, manifest, git, env, FORGE, WIN } = require("./helpers.js");

const TOKEN = "fbk_Tk29Lm4QpR7sT1vWz8Yb3Nc6Dh5Fj0Ga";
const SECRET = "fbk_Sx9Yw8Vu7Ts6Rq5Po4Nm3Lk2Ji1Hg0Fe";
const TOOLS = ["clip.exe", "pbcopy", "wl-copy", "xclip", "xsel"];

// Stand-ins for every clipboard tool, and a secret command: each clipboard
// stand-in records its standard input under its own name in log and exits
// with FAKE_CODE; the secret command records that it was started (in
// FAKE_STARTED) and prints a token. On Windows a program must be an .exe: this
// node under the tool's name, which a preloaded script turns into the
// stand-in (it does nothing in any other node).
const dir = tmp("feedback");
const bin = path.join(dir, "bin");
const log = path.join(dir, "log");
const started = path.join(dir, "secret-command-started");
fs.mkdirSync(bin);
fs.mkdirSync(log);
const rec = path.join(dir, "rec.js");
fs.writeFileSync(rec, [
  "const fs = require('fs'), path = require('path');",
  "const exe = path.basename(process.execPath).toLowerCase();",
  // Run as a script (macOS and Linux: the tool's name follows), or preloaded into every node (Windows: only under a stand-in's name).
  "const tool = process.argv[1] === __filename ? process.argv[2] : ['clip.exe', 'getsecret.exe'].includes(exe) ? exe : null;",
  "if (tool === 'getsecret' || tool === 'getsecret.exe') { fs.writeFileSync(process.env.FAKE_STARTED, 'started'); console.log(process.env.FAKE_SECRET); process.exit(0); }",
  "if (tool) { fs.writeFileSync(path.join(process.env.FAKE_LOG, tool), fs.readFileSync(0)); process.exit(Number(process.env.FAKE_CODE || 0)); }",
].join("\n") + "\n");
let secretCmd;
let preload = {};
if (WIN) {
  for (const t of ["clip.exe", "getsecret.exe"]) {
    try { fs.linkSync(process.execPath, path.join(bin, t)); } catch { fs.copyFileSync(process.execPath, path.join(bin, t)); }
  }
  // NODE_OPTIONS reads a backslash as an escape: the path goes with forward slashes.
  preload = { NODE_OPTIONS: "--require \"" + rec.split(path.sep).join("/") + "\"" };
  secretCmd = path.join(bin, "getsecret.exe") + " {name}";
} else {
  for (const t of [...TOOLS, "getsecret"]) fs.writeFileSync(path.join(bin, t), "#!/bin/sh\nexec '" + process.execPath + "' '" + rec + "' '" + t + "' \"$@\"\n", { mode: 0o755 });
  secretCmd = path.join(bin, "getsecret") + " {name}";
}
const STAND_IN = { ...preload, FAKE_LOG: log, FAKE_SECRET: SECRET, FAKE_STARTED: started };

// forge feedback with the stand-ins first on PATH (or alone, when noPath; or
// the folders in path, then the stand-ins).
function feedback(store, extra = {}, { code = 0, noPath = false, path: first = null } = {}) {
  for (const f of fs.readdirSync(log)) fs.rmSync(path.join(log, f));
  fs.rmSync(started, { force: true });
  const e = env(store, { ...STAND_IN, FAKE_CODE: String(code), ...extra });
  for (const k of Object.keys(e)) if (/^path$/i.test(k)) delete e[k];
  e.PATH = first ? [...first, bin].join(path.delimiter) : noPath ? bin : bin + path.delimiter + process.env.PATH;
  const r = spawnSync(process.execPath, [FORGE, "feedback"], { cwd: dir, env: e, encoding: "utf8", timeout: 120000 });
  // What each clipboard tool received, as text (clip.exe gets UTF-16 with a byte order mark).
  const got = {};
  for (const f of fs.readdirSync(log)) {
    const b = fs.readFileSync(path.join(log, f));
    got[f] = b[0] === 0xff && b[1] === 0xfe ? b.subarray(2).toString("utf16le") : b.toString("utf8");
  }
  return { status: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr + Object.values(got).join(""), got, started: fs.existsSync(started) };
}
const line = (r, k) => (r.out.split("\n").find((l) => l.startsWith(k + ": ")) || "").slice(k.length + 2);
// The block was copied by exactly one tool, which received exactly what was printed.
function copiedExactly(r) {
  const tool = (/^copied to the clipboard \(([^)]+)\)/m.exec(r.err) || [])[1];
  assert.ok(tool, "copied:\n" + r.err);
  assert.deepStrictEqual(Object.keys(r.got), [tool], "only the tool named received the block");
  assert.strictEqual(r.got[tool], r.out, "the clipboard tool received exactly the block");
}

// Every line's closed form, by its key. Any line may instead say it could not
// be found out: "NOT KNOWN: " and a fixed reason (a setting file's kind, an
// error code, or "error"). Built only from words, \d and the commit's
// [0-9a-f]{12} (the first check below holds it to that).
const fb = require("../lib/feedback.js");
const CODE = "(?:" + fb.CODES.join("|") + "|error)";
const V = "(?:\\d+\\.\\d+(?:\\.\\d+)?|version not read)";
const YN = "(?:yes|no)";
const FILES = "(?:manifest\\.json|TEMPLATE_VERSION|\\.git)";
const GRAMMAR = {
  forge: /^Forge \d+\.\d+\.\d+, commit (?:[0-9a-f]{12}|NOT KNOWN \((?:not a git checkout|not its own checkout|not read)\))$/,
  command: /^(?:forge|forgee|other)$/,
  "this terminal finds forge": /^(?:yes, this Forge|yes, but another program|no \(a terminal opened before the install, or not installed\))$/,
  system: new RegExp("^(?:Windows(?: 10| 11| Server \\d{4})?, version " + V + "|macOS, Darwin " + V + "|Linux, kernel " + V + "(?:, WSL)?|(?:aix|android|freebsd|netbsd|openbsd|sunos|cygwin|other), version " + V + ")$"),
  shell: /^(?:(?:bash|zsh|fish|sh|dash|ksh|tcsh|csh|pwsh|nu|other) \(the login shell, from SHELL\)|unknown|Git Bash \(from MSYSTEM\)|PowerShell 7, or a program started from it \(from PSModulePath\)|Windows PowerShell, or a program started from it \(from PSModulePath\))$/,
  node: /^(?:v\d+\.\d+\.\d+|version not read)$/,
  git: new RegExp("^(?:git version \\d+\\.\\d+(?:\\.\\d+)?|found, version not read|NOT FOUND \\((?:" + CODE + "|exit \\d+|ended by a signal)\\))$"),
  perl: new RegExp("^(?:found \\(v\\d+\\.\\d+\\.\\d+\\)|found, version not read|NOT FOUND \\((?:" + CODE + "|exit \\d+|ended by a signal)\\): the store lock needs it)$"),
  "setting file": /^(?:none|ok)$/,
  store: new RegExp("^(?:NOT KNOWN \\(the setting file cannot be used\\)|(?:from FORGE_WORKSPACE|from the setting file|the default); (?:present|absent|incomplete \\(missing: " + FILES + "(?:, " + FILES + ")*\\)); in the home folder: " + YN + "; spaces: " + YN + "; non-ASCII letters: " + YN + "; OneDrive: " + YN + ")$"),
  check: /^(?:OK|FAIL, \d+ problems? \((?:forge|forgee) check lists them\)|not run \(no store\)|not run: the store cannot be loaded \((?:forge|forgee) check says why\))$/,
  host: new RegExp("^(?:" + require("../lib/hosts/index.js").kinds.join("|") + "|a kind Forge does not know|none|none \\(no store\\)|NOT KNOWN \\(config\\.json could not be read\\))$"),
  token: /^(?:set in the environment|not in the environment; a secret command is configured \(not run\)|not in the environment, and no secret command is set|not in the environment; the setting file cannot be used|NOT KNOWN \(config\.json names no token\))$/,
  pages: /^(?:\d+|NOT KNOWN \(manifest\.json could not be read\))$/,
  install: new RegExp("^(?:NOT KNOWN \\(" + CODE + "\\)|(?:exit \\d+|ended by a signal)(?:; command: (?:forge|forgee))?(?:; \\d+ (?:stale|ok|MISSING|NOT OURS|linked|skipped|not linked by choice))*(?:; user PATH: (?:ok|MISSING|NOT KNOWN))?(?:; the command folder is not on PATH)?(?:; other lines: \\d+)?)$"),
};
GRAMMAR["this terminal finds forgee"] = GRAMMAR["this terminal finds forge"];
const NOT_KNOWN = new RegExp("^NOT KNOWN: (?:not valid JSON|cannot be read \\(" + CODE + "\\)|not one JSON object|store is not an absolute path|secretCommand has no \\{name\\}|" + CODE + ")$");
// The parts of a regex's text that match more than a fixed word: anything but
// \d, an escaped literal character and the one [0-9a-f]{12} (a character
// class, ., \w, \S and the like). Groups, | and quantifiers are structure.
function openParts(src) {
  const open = [];
  for (let i = 0; i < src.length; i++) {
    if (src[i] === "\\") {
      const n = src[++i];
      if (n !== "d" && !/[.()[\]{}|?*+^$\\/-]/.test(n)) open.push("\\" + n);
    } else if (src[i] === "[") {
      const end = src.indexOf("]", i + 1);
      if (!(src.slice(i, end + 1) === "[0-9a-f]" && src.startsWith("{12}", end + 1))) open.push(src.slice(i, end + 1));
      i = end;
    } else if (src[i] === ".") open.push(".");
  }
  return open;
}
// Every line of the block is one of its fixed forms, and so is what the clipboard tool received.
function grammar(r) {
  for (const text of [r.out, ...Object.values(r.got)]) {
    assert.ok(/^[\x00-\x7f]*$/.test(text), "the block is ASCII (every clipboard tool reads it alike):\n" + text);
    const lines = text.split("\n");
    assert.strictEqual(lines.pop(), "", "the block ends with a line end");
    assert.strictEqual(lines.shift(), "Forge feedback", text);
    const seen = new Set();
    for (const l of lines) {
      const i = l.indexOf(": ");
      const k = l.slice(0, i);
      const v = l.slice(i + 2);
      assert.ok(i > 0 && GRAMMAR[k], "a line with a key the block does not have: " + JSON.stringify(l));
      assert.ok(!seen.has(k), "the key " + k + " twice");
      seen.add(k);
      assert.ok(GRAMMAR[k].test(v) || NOT_KNOWN.test(v), "a line not in its fixed form: " + JSON.stringify(l));
    }
    for (const k of ["forge", "command", "system", "shell", "node", "git", "setting file", "store", "check", "host", "install", ...(WIN ? [] : ["perl"])]) assert.ok(seen.has(k), "no " + k + " line:\n" + text);
  }
}
// No 6 letters in a row of a private text appear in the output or what the clipboard received.
function noPieceOf(r, secret) {
  for (let i = 0; i + 6 <= secret.length; i++) {
    const piece = secret.slice(i, i + 6);
    assert.ok(!r.all.includes(piece), JSON.stringify(piece) + " (from " + JSON.stringify(secret) + ") is in the output or the clipboard:\n" + r.all);
  }
}

// A setting file holding a secret command (and, when broken, cut off so it does not parse).
function settingFile(text) {
  const cfg = path.join(tmp("cfg"), "xdg");
  fs.mkdirSync(path.join(cfg, "forge"), { recursive: true });
  fs.writeFileSync(path.join(cfg, "forge", "settings.json"), text);
  return cfg;
}

(async () => {
  await check("the grammar every line is held to is closed: no character class, ., \\w or \\S, only words, \\d and the commit's one [0-9a-f]{12}", () => {
    const all = [...Object.entries(GRAMMAR), ["NOT KNOWN", NOT_KNOWN]];
    for (const [k, re] of all) assert.deepStrictEqual(openParts(re.source), [], "the " + k + " line's grammar has an open part: " + re.source);
    assert.strictEqual(all.map(([, re]) => re.source.split("[0-9a-f]{12}").length - 1).reduce((a, b) => a + b), 1, "the commit's hex digits, once");
    // The check itself sees an open part (so its silence above means something).
    for (const open of ["^[A-Za-z]+$", "^a.b$", "^\\w+$", "^\\S+$"]) assert.ok(openParts(open).length, open);
  });

  await check("the system and git lines are words and numbers whatever the system or git says: a custom label, a path, a name and a version's tail never reach them, on all three systems", () => {
    const HOSTILE = "qzsyslab-zebrqx /home/qzpath-zebrqx C:\\Users\\qzuser-zebrqx";
    const cases = [
      ["win32", "10.0.26300.qzrel-zebrqx", "Windows 11 " + HOSTILE, false, "Windows 11, version 10.0.26300"],
      ["win32", "10.0.26100", "Windows Server 2025 " + HOSTILE, false, "Windows Server 2025, version 10.0.26100"],
      ["win32", "10.0.19045", HOSTILE, false, "Windows, version 10.0.19045"],
      ["darwin", "24.1.0-" + HOSTILE, "", false, "macOS, Darwin 24.1.0"],
      ["linux", "7.0.0-44-" + HOSTILE, "", true, "Linux, kernel 7.0.0, WSL"],
      ["linux", HOSTILE, HOSTILE, false, "Linux, kernel version not read"],
      ["qzplat-zebrqx", "14.1-" + HOSTILE, HOSTILE, false, "other, version 14.1"],
    ];
    for (const [platform, release, edition, wsl, want] of cases) {
      const got = fb.system(platform, release, edition, wsl);
      assert.strictEqual(got, want, platform + " " + release);
      assert.ok(GRAMMAR.system.test(got), got);
    }
    for (const [out, want] of [["git version 2.43.0.qzgitsec-zebrqx\n", "git version 2.43.0"], ["git version 2.56.1.windows.2", "git version 2.56.1"], ["git version qzgitsec-zebrqx", null], ["qzgitsec-zebrqx", null]]) {
      assert.strictEqual(fb.git(out), want, out);
      if (want) assert.ok(GRAMMAR.git.test(want), want);
    }
  });

  await check("feedback with no store: exit 0, every line in its fixed form, the store absent; a stand-in clipboard tool receives exactly the block, then it says copied", () => {
    const store = path.join(tmp("nostore"), "store");
    const r = feedback(store);
    assert.strictEqual(r.status, 0, r.all);
    grammar(r);
    // A checkout prints its commit; a copy with no .git (test/mutate.js runs one) says it is not a checkout.
    assert.match(line(r, "forge"), fs.existsSync(path.join(path.dirname(FORGE), "..", ".git")) ? /^Forge \d+\.\d+\.\d+, commit [0-9a-f]{12}$/ : /^Forge \d+\.\d+\.\d+, commit NOT KNOWN \(not a git checkout\)$/);
    assert.strictEqual(line(r, "node"), process.version);
    assert.strictEqual(line(r, "setting file"), "none");
    assert.strictEqual(line(r, "store"), "from FORGE_WORKSPACE; absent; in the home folder: no; spaces: no; non-ASCII letters: no; OneDrive: no");
    assert.strictEqual(line(r, "check"), "not run (no store)");
    assert.strictEqual(line(r, "host"), "none (no store)");
    assert.match(line(r, "install"), /^exit 1; command: forge; \d+ MISSING/, "the install check fails in a scratch home, and says so");
    assert.ok(!/^pages: /m.test(r.out), "no page count without a store");
    assert.ok(!r.all.includes(store), "the store's path is never printed");
    copiedExactly(r);
  });

  await check("feedback never prints a token: one in the environment is 'set in the environment', and neither its value nor any config.json value but the host kind is in its output or the clipboard", () => {
    const store = makeStore();
    const config = JSON.parse(fs.readFileSync(path.join(store, "config.json"), "utf8"));
    const values = [config.baseUrl, config.privateBaseUrl, config.host.project, config.host.accountId, config.host.tokenSecret, config.brand.name, config.brand.indexTagHtml];
    const r = feedback(store, { [config.host.tokenSecret]: TOKEN });
    assert.strictEqual(r.status, 0, r.all);
    grammar(r);
    assert.strictEqual(line(r, "token"), "set in the environment");
    assert.strictEqual(line(r, "host"), config.host.kind);
    for (const v of [TOKEN, ...values]) assert.ok(!r.all.includes(v), JSON.stringify(v) + " is in the output or the clipboard:\n" + r.all);
    copiedExactly(r);
  });

  await check("feedback never runs the secret command: with the token not in the environment and a secret command set, it says one is configured (not run), and the command was never started", () => {
    const store = makeStore();
    const cfg = settingFile(JSON.stringify({ secretCommand: secretCmd }));
    // The stand-in records being started when it is (so its silence below means something).
    const ran = spawnSync(secretCmd.split(" ")[0], ["NAME"], { env: { ...process.env, ...STAND_IN }, encoding: "utf8" });
    assert.ok(ran.stdout.includes(SECRET) && fs.existsSync(started), "the stand-in records being started:\n" + ran.stdout + ran.stderr);
    const r = feedback(store, { XDG_CONFIG_HOME: cfg });
    assert.strictEqual(r.status, 0, r.all);
    grammar(r);
    assert.strictEqual(line(r, "setting file"), "ok");
    assert.strictEqual(line(r, "token"), "not in the environment; a secret command is configured (not run)");
    assert.strictEqual(r.started, false, "the secret command was started");
    for (const v of [SECRET, secretCmd.split(" ")[0]]) assert.ok(!r.all.includes(v), JSON.stringify(v) + " is in the output:\n" + r.all);
    copiedExactly(r);
  });

  await check("a private page's name inside a file name forge check names (public/copy-<name>.html): feedback counts the problems and prints no piece of the name, title or slug", () => {
    const store = makeStore();
    const src = makeSrc();
    let r = run(store, ["publish", src.page("qzpriv-zebrqx.html", "Qzvexily Plans", "q")], { cwd: src.dir });
    assert.strictEqual(r.status, 0, r.all);
    const slug = manifest(store).deliverables["qzpriv-zebrqx"].slug;
    fs.copyFileSync(path.join(store, "private", "d", slug, "v1", "index.html"), path.join(store, "public", "copy-qzpriv-zebrqx.html"));
    const c = run(store, ["check"]);
    assert.ok(c.err.includes("public/copy-qzpriv-zebrqx.html"), "forge check itself names the file:\n" + c.all);
    const n = c.err.split("\n").filter((l) => l.startsWith("forge check FAIL: ")).length;
    r = feedback(store);
    assert.strictEqual(r.status, 0, r.all);
    grammar(r);
    assert.strictEqual(line(r, "check"), "FAIL, " + n + " problems (forge check lists them)");
    assert.strictEqual(line(r, "pages"), "1");
    for (const s of ["qzpriv-zebrqx", "Qzvexily"]) noPieceOf(r, s);
    assert.ok(!r.all.includes(slug), "the slug is in the output:\n" + r.all);
    copiedExactly(r);
  });

  await check("a broken setting file (a secret command, then something that does not parse): feedback says so in fixed words and prints no piece of the command, in the block, the install line or the clipboard", () => {
    const store = makeStore();
    const canary = "qzvault xkget kv/qzteam-zebrqx/";
    const cfg = settingFile("{\"store\": \"/h/x\", \"secretCommand\": " + canary + "{name}}\n");
    // Node's parser message, which the setting file's error carries, quotes the command.
    assert.throws(() => JSON.parse(fs.readFileSync(path.join(cfg, "forge", "settings.json"), "utf8")), (e) => /qzvault/.test(e.message));
    for (const ws of [store, ""]) {
      const r = feedback(ws, { XDG_CONFIG_HOME: cfg });
      assert.strictEqual(r.status, 0, r.all);
      grammar(r);
      assert.strictEqual(line(r, "setting file"), "NOT KNOWN: not valid JSON");
      if (ws) assert.strictEqual(line(r, "token"), "not in the environment; the setting file cannot be used");
      else assert.strictEqual(line(r, "store"), "NOT KNOWN (the setting file cannot be used)");
      assert.match(line(r, "install"), /^exit 1; other lines: \d+$/, "the install check refuses, and only its line count is shown");
      noPieceOf(r, canary);
      copiedExactly(r);
    }
  });

  await check("an incomplete store (no manifest.json) is reported incomplete, not absent, and the loader is still run", () => {
    const store = makeStore();
    fs.rmSync(path.join(store, "manifest.json"));
    const r = feedback(store);
    assert.strictEqual(r.status, 0, r.all);
    grammar(r);
    assert.match(line(r, "store"), /^from FORGE_WORKSPACE; incomplete \(missing: manifest\.json\); /);
    assert.strictEqual(line(r, "check"), "not run: the store cannot be loaded (forge check says why)");
    assert.strictEqual(line(r, "pages"), "NOT KNOWN (manifest.json could not be read)");
  });

  await check("whether this terminal finds the command, by its own PATH: an installed forge on it is this Forge; a terminal without the command folder on its PATH does not find it", () => {
    const h = tmp("installed-home");
    const homeEnv = { HOME: h, USERPROFILE: h, XDG_CONFIG_HOME: path.join(h, ".config"), FORGE_TEST_USER_PATH: path.join(h, "user-path.txt") };
    const BIN = path.join(h, ".local", "bin");
    const i = spawnSync(process.execPath, [path.join(path.dirname(FORGE), "install")], { env: { ...env(""), ...homeEnv, PATH: bin }, encoding: "utf8" });
    assert.strictEqual(i.status, 0, i.stdout + i.stderr);
    const store = makeStore();
    let r = feedback(store, homeEnv, { path: [BIN] });
    assert.strictEqual(r.status, 0, r.all);
    grammar(r);
    assert.strictEqual(line(r, "this terminal finds forge"), "yes, this Forge");
    assert.match(line(r, "install"), /^exit 0; command: forge; \d+ ok; 2 linked/);
    r = feedback(store, homeEnv, { noPath: true });
    grammar(r);
    assert.strictEqual(line(r, "this terminal finds forge"), "no (a terminal opened before the install, or not installed)");
  });

  await check("every other broken state keeps every line in its fixed form: a store the loader refuses, a manifest.json that does not parse, a check problem quoting a config value", () => {
    // The loader refuses: a page shared, then the host removed.
    let store = makeStore();
    const src = makeSrc();
    let r = run(store, ["publish", src.page("qzhost-zebrqx.html", "Qzhost", "q")], { cwd: src.dir });
    assert.strictEqual(r.status, 0, r.all);
    r = run(store, ["share", "qzhost-zebrqx"]);
    assert.strictEqual(r.status, 0, r.all);
    let c = JSON.parse(fs.readFileSync(path.join(store, "config.json"), "utf8"));
    delete c.host;
    delete c.baseUrl;
    fs.writeFileSync(path.join(store, "config.json"), JSON.stringify(c, null, 2) + "\n");
    git(store, ["commit", "-qam", "no host"]);
    assert.ok(run(store, ["list"]).err.includes("page(s) are shared (qzhost-zebrqx)"), "the loader refuses it, naming the page");
    r = feedback(store);
    grammar(r);
    assert.strictEqual(line(r, "check"), "not run: the store cannot be loaded (forge check says why)");
    assert.strictEqual(line(r, "host"), "none");
    noPieceOf(r, "qzhost-zebrqx");
    // A manifest.json that does not parse: the parser's message quotes it.
    store = makeStore();
    fs.writeFileSync(path.join(store, "manifest.json"), "{\"deliverables\": {\"qzmani-zebrqx\": x}}\n");
    r = feedback(store);
    grammar(r);
    assert.strictEqual(line(r, "pages"), "NOT KNOWN (manifest.json could not be read)");
    noPieceOf(r, "qzmani-zebrqx");
    // A config problem that quotes a value (brand.iconFile).
    store = makeStore();
    c = JSON.parse(fs.readFileSync(path.join(store, "config.json"), "utf8"));
    c.brand.iconFile = "qzicon-zebrqx.svg";
    fs.writeFileSync(path.join(store, "config.json"), JSON.stringify(c, null, 2) + "\n");
    git(store, ["commit", "-qam", "an icon that is not there"]);
    r = feedback(store);
    grammar(r);
    assert.strictEqual(line(r, "check"), "not run: the store cannot be loaded (forge check says why)");
    noPieceOf(r, "qzicon-zebrqx");
  });

  await check("a clipboard tool that fails never yields 'copied': exit 0, the block printed, the line says to select and copy it", () => {
    const r = feedback(path.join(tmp("nostore"), "store"), {}, { code: 1 });
    assert.strictEqual(r.status, 0, r.all);
    assert.ok(r.out.startsWith("Forge feedback\n"), r.out);
    assert.ok(!/copied to the clipboard/.test(r.err), r.err);
    assert.ok(r.err.includes("not copied (no clipboard tool here took it): select the block above, copy it, and paste it, with a screenshot, where you ask for help"), r.err);
    assert.ok(Object.keys(r.got).length >= 1 && Object.values(r.got).every((t) => t === r.out), "each tool tried was handed the block: " + Object.keys(r.got));
  });

  await check("no git on PATH (and no perl): exit 0, each a line saying so; the block is still copied", () => {
    const store = makeStore();
    const r = feedback(store, {}, { noPath: true });
    assert.strictEqual(r.status, 0, r.all);
    grammar(r);
    assert.match(line(r, "git"), /^NOT FOUND \(ENOENT\)$/);
    assert.strictEqual(line(r, "forge"), line(r, "forge").replace(/commit .*/, "") + "commit NOT KNOWN (not a git checkout)");
    if (!WIN) assert.match(line(r, "perl"), /^NOT FOUND \(ENOENT\): the store lock needs it$/);
    copiedExactly(r);
  });

  // macOS and Linux: a git stand-in. (On Windows a stand-in must be an .exe, and
  // node.exe under git's name would answer --version itself: the builder's check
  // above feeds the same text there.)
  if (!WIN) {
    await check("a git that prints a name and a path after its version: the git line is its numbers only", () => {
      const gitbin = tmp("hostile-git");
      fs.writeFileSync(path.join(gitbin, "git"), "#!/bin/sh\n[ \"$1\" = --version ] && { echo 'git version 2.43.0.qzgitsec-zebrqx /home/qzpath-zebrqx'; exit 0; }\nexit 1\n", { mode: 0o755 });
      const r = feedback(path.join(tmp("nostore"), "store"), {}, { path: [gitbin, path.dirname(process.execPath)] });
      assert.strictEqual(r.status, 0, r.all);
      grammar(r);
      assert.strictEqual(line(r, "git"), "git version 2.43.0");
      for (const s of ["qzgitsec-zebrqx", "qzpath-zebrqx"]) noPieceOf(r, s);
      copiedExactly(r);
    });
  }

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
