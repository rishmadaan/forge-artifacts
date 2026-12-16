// Runnable test: node test/feedback.test.js
// forge feedback prints one block for whoever helps, and copies it with a
// clipboard tool. Every system (stand-ins for every clipboard tool forge may
// start, first on PATH, so the real clipboard is never reached):
//  - no token or secret value, no secret command, no config.json value but
//    the host kind, and no page name, title or slug ever appears in its
//    output or in what the clipboard tool received: a token in the
//    environment, one a secret command prints, a check problem and a loader
//    refusal that name a page, a manifest.json that does not parse;
//  - it works, exit 0, with no store, a store the loader refuses, no git on
//    PATH, and an install check that fails (no install in the scratch home);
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

// Stand-ins for every clipboard tool, and a secret command: each records its
// standard input under its own name in log and exits with FAKE_CODE. On
// Windows a program must be an .exe: this node under the tool's name, which a
// preloaded script turns into the stand-in (it does nothing in any other node).
const dir = tmp("feedback");
const bin = path.join(dir, "bin");
const log = path.join(dir, "log");
fs.mkdirSync(bin);
fs.mkdirSync(log);
const rec = path.join(dir, "rec.js");
fs.writeFileSync(rec, [
  "const fs = require('fs'), path = require('path');",
  "const exe = path.basename(process.execPath).toLowerCase();",
  // Run as a script (macOS and Linux: the tool's name follows), or preloaded into every node (Windows: only under a stand-in's name).
  "const tool = process.argv[1] === __filename ? process.argv[2] : ['clip.exe', 'getsecret.exe'].includes(exe) ? exe : null;",
  "if (tool === 'getsecret' || tool === 'getsecret.exe') { console.log(process.env.FAKE_SECRET); process.exit(0); }",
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

// forge feedback with the stand-ins first on PATH (or alone, when noPath).
function feedback(store, extra = {}, { code = 0, noPath = false } = {}) {
  for (const f of fs.readdirSync(log)) fs.rmSync(path.join(log, f));
  const e = env(store, { ...preload, FAKE_LOG: log, FAKE_CODE: String(code), FAKE_SECRET: SECRET, ...extra });
  for (const k of Object.keys(e)) if (/^path$/i.test(k)) delete e[k];
  e.PATH = noPath ? bin : bin + path.delimiter + process.env.PATH;
  const r = spawnSync(process.execPath, [FORGE, "feedback"], { cwd: dir, env: e, encoding: "utf8", timeout: 120000 });
  // What each clipboard tool received, as text (clip.exe gets UTF-16 with a byte order mark).
  const got = {};
  for (const f of fs.readdirSync(log)) {
    const b = fs.readFileSync(path.join(log, f));
    got[f] = b[0] === 0xff && b[1] === 0xfe ? b.subarray(2).toString("utf16le") : b.toString("utf8");
  }
  return { status: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr + Object.values(got).join(""), got };
}
const line = (r, k) => (r.out.split("\n").find((l) => l.startsWith(k + ": ")) || "").slice(k.length + 2);
// The block was copied by exactly one tool, which received exactly what was printed.
function copiedExactly(r) {
  const tool = (/^copied to the clipboard \(([^)]+)\)/m.exec(r.err) || [])[1];
  assert.ok(tool, "copied:\n" + r.err);
  assert.deepStrictEqual(Object.keys(r.got), [tool], "only the tool named received the block");
  assert.strictEqual(r.got[tool], r.out, "the clipboard tool received exactly the block");
}

(async () => {
  await check("feedback with no store: exit 0, one block with every line, the store's absence a line; a stand-in clipboard tool receives exactly the block, then it says copied", () => {
    const store = path.join(tmp("nostore"), "store");
    const r = feedback(store);
    assert.strictEqual(r.status, 0, r.all);
    assert.ok(r.out.startsWith("Forge feedback\n"), r.out);
    for (const k of ["forge", "command", "system", "shell", "node", "git", "store", "check", "host", "install check", ...(WIN ? [] : ["perl"])]) assert.ok(line(r, k), "a " + k + " line:\n" + r.out);
    assert.match(line(r, "forge"), /^Forge \d+\.\d+\.\d+, commit /);
    assert.strictEqual(line(r, "node"), process.version);
    assert.strictEqual(line(r, "store"), store + " (from FORGE_WORKSPACE): no store there");
    assert.strictEqual(line(r, "check"), "not run (no store)");
    assert.strictEqual(line(r, "host"), "none (no store)");
    assert.match(line(r, "install check"), /^exit 1$/, "the install check fails in a scratch home, and says so");
    assert.ok(!/^pages: /m.test(r.out), "no page count without a store");
    copiedExactly(r);
  });

  await check("feedback never prints a token: one in the environment, and one a secret command prints, each 'token: found'; neither value, the secret command, nor a config.json value but the host kind is in its output or the clipboard", () => {
    const store = makeStore();
    const cfg = path.join(tmp("cfg"), "xdg");
    fs.mkdirSync(path.join(cfg, "forge"), { recursive: true });
    fs.writeFileSync(path.join(cfg, "forge", "settings.json"), JSON.stringify({ secretCommand: secretCmd }));
    const config = JSON.parse(fs.readFileSync(path.join(store, "config.json"), "utf8"));
    const values = [config.baseUrl, config.privateBaseUrl, config.host.project, config.host.accountId, config.host.tokenSecret, config.brand.name, config.brand.indexTagHtml];
    for (const [what, extra] of [["environment", { [config.host.tokenSecret]: TOKEN }], ["secret command", { XDG_CONFIG_HOME: cfg }]]) {
      const r = feedback(store, extra);
      assert.strictEqual(r.status, 0, r.all);
      assert.strictEqual(line(r, "token"), "found", what + ":\n" + r.out);
      assert.strictEqual(line(r, "host"), config.host.kind);
      for (const v of [TOKEN, SECRET, secretCmd.split(" ")[0], ...values]) assert.ok(!r.all.includes(v), what + ": " + JSON.stringify(v) + " is in the output or the clipboard:\n" + r.all);
      copiedExactly(r);
    }
  });

  // A page whose name, title and slug feedback must never print.
  function storeWithPage() {
    const store = makeStore();
    const src = makeSrc();
    const r = run(store, ["publish", src.page("zebra-quokka.html", "Quokka Secret Plans", "q")], { cwd: src.dir });
    assert.strictEqual(r.status, 0, r.all);
    return { store, slug: manifest(store).deliverables["zebra-quokka"].slug };
  }
  const named = (r, slug) => ["zebra-quokka", "Quokka", slug].filter((w) => r.all.includes(w));

  await check("a check problem that names a page is printed with the page's name and slug hidden, exit 0", () => {
    const { store, slug } = storeWithPage();
    fs.rmSync(path.join(store, "private", "d", slug, "index.html"));
    assert.ok(run(store, ["check"]).err.includes("zebra-quokka: stable copy missing"), "forge check itself names the page");
    const r = feedback(store);
    assert.strictEqual(r.status, 0, r.all);
    assert.strictEqual(line(r, "check"), "FAIL: <hidden>: stable copy missing: private/d/<hidden>/index.html");
    assert.strictEqual(line(r, "pages"), "1");
    assert.deepStrictEqual(named(r, slug), [], "no page name, title or slug:\n" + r.all);
  });

  await check("a store the loader refuses (shared pages, no host): exit 0, its first problem with the page's name hidden", () => {
    const { store, slug } = storeWithPage();
    let r = run(store, ["share", "zebra-quokka"]);
    assert.strictEqual(r.status, 0, r.all);
    const c = JSON.parse(fs.readFileSync(path.join(store, "config.json"), "utf8"));
    delete c.host;
    delete c.baseUrl;
    fs.writeFileSync(path.join(store, "config.json"), JSON.stringify(c, null, 2) + "\n");
    git(store, ["commit", "-qam", "no host"]);
    assert.ok(run(store, ["list"]).err.includes("page(s) are shared (zebra-quokka)"), "the loader refuses it, naming the page");
    r = feedback(store);
    assert.strictEqual(r.status, 0, r.all);
    assert.strictEqual(line(r, "check"), "FAIL: config.json has no host, but 1 page(s) are shared (<hidden>); set the host back with forge host");
    assert.strictEqual(line(r, "host"), "none");
    assert.deepStrictEqual(named(r, slug), [], "no page name, title or slug:\n" + r.all);
  });

  await check("a config.json problem that quotes one of its values: exit 0, printed with the value hidden", () => {
    const store = makeStore();
    const c = JSON.parse(fs.readFileSync(path.join(store, "config.json"), "utf8"));
    c.brand.iconFile = "quokka-icon.svg";
    fs.writeFileSync(path.join(store, "config.json"), JSON.stringify(c, null, 2) + "\n");
    git(store, ["commit", "-qam", "an icon that is not there"]);
    const r = feedback(store);
    assert.strictEqual(r.status, 0, r.all);
    assert.strictEqual(line(r, "check"), "FAIL: config.json: brand.iconFile not found in the store: <hidden>");
    assert.ok(!r.all.includes("quokka"), r.all);
  });

  await check("a manifest.json that does not parse: exit 0, the problem without the parser's quote of the file", () => {
    const store = makeStore();
    fs.writeFileSync(path.join(store, "manifest.json"), "{\"deliverables\": {\"zebra-quokka\": x}}\n");
    const r = feedback(store);
    assert.strictEqual(r.status, 0, r.all);
    assert.strictEqual(line(r, "check"), "FAIL: manifest.json is not valid JSON");
    assert.strictEqual(line(r, "pages"), "NOT KNOWN: manifest.json could not be read");
    assert.ok(!r.all.includes("zebra-quokka"), r.all);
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
    assert.match(line(r, "git"), /^NOT FOUND \(ENOENT\)$/);
    assert.match(line(r, "forge"), /^Forge \d+\.\d+\.\d+, commit NOT KNOWN: not a git checkout/);
    if (!WIN) assert.match(line(r, "perl"), /^NOT FOUND \(ENOENT\): the store lock needs it$/);
    copiedExactly(r);
  });

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
