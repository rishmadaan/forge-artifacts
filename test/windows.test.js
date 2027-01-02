// Runnable test: node test/windows.test.js
// Windows only (elsewhere it says so and stops): each mechanism Forge uses on
// Windows in place of the macOS and Linux one, observed at its boundary.
//  - the store lock: the writer holds it itself, a second writer waits or is
//    refused (exit 75), and a writer killed with taskkill /F frees it; a
//    git the writer started, or the upload tool real npm started for its
//    deploy, that outlives it keeps the store locked until it ends;
//  - recover --set-aside: git's index lock held open by another process is
//    never moved;
//  - npx and the secret command start with no shell: arguments with spaces,
//    &, ^, % and quotes arrive as typed, and a deploy works from a store and
//    a home folder whose paths have spaces;
//  - the loader refuses a store without the line-ending rule, and a clone of
//    a store holding two names that differ only in case (Windows keeps one);
//    a name Windows reserves stops git's own checkout;
//  - forge init onto an empty folder works, and never replaces a file;
//  - forge open hands the page's file:// link, spaces encoded, to Windows'
//    own opener (a stand-in for rundll32.exe records it);
//  - the commands forge prints for someone to run work as printed in
//    Windows PowerShell 5.1 (quoting.test.js does the same in sh elsewhere).
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const h = require("./helpers.js");
const { check, done, run, start, tmp, makeStore, makeSrc, manifest, git, env, FORGE, CONFIG, WIN, skipFile } = h;

if (!WIN) skipFile("Windows only");

const docs = (store) => Object.fromEntries(Object.entries(manifest(store).deliverables).map(([n, d]) => [n, d.versions.map((v) => v.n)]));
const EXLOCK = 0x10000000;
// A process that holds a file open (exclusively when asked) until killed.
async function holdOpen(file, exclusive) {
  const c = spawn(process.execPath, ["-e", "const fs = require('fs'); fs.openSync(process.argv[1], " + (exclusive ? "fs.constants.O_RDWR | fs.constants.O_CREAT | " + EXLOCK : "'r+'") + "); console.log('held'); setInterval(() => {}, 1000)", file], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((ok, bad) => { c.stdout.once("data", ok); c.once("exit", () => bad(new Error("the holder ended early"))); });
  return { kill: () => new Promise((ok) => { c.once("exit", ok); spawnSync("taskkill", ["/F", "/PID", String(c.pid)]); }) };
}

(async () => {
  await check("lock: the writer holds the store lock itself; a second writer is refused (75, nothing changed); taskkill /F on the writer frees the store, it wrote nothing, and a competitor lands alone", async () => {
    const store = makeStore();
    const src = makeSrc();
    src.page("alpha.html", "Alpha", "a");
    src.page("bravo.html", "Bravo", "b");
    const head = git(store, ["rev-parse", "HEAD"]);
    const a = start(store, ["publish", "alpha.html"], { cwd: src.dir, env: { FORGE_TEST_PAUSE: "before:15000" } });
    await a.waitFor(/forge-test: paused at before/);
    const refused = run(store, ["publish", "bravo.html"], { cwd: src.dir, env: { FORGE_LOCK_WAIT: "0" } });
    assert.strictEqual(refused.status, 75, refused.all);
    assert.ok(refused.err.includes("forge: refused: another forge command has held the store lock for 0 seconds; nothing was changed; run the same command again"), refused.err);
    assert.strictEqual(git(store, ["rev-parse", "HEAD"]), head, "the refused writer changed nothing");
    const k = spawnSync("taskkill", ["/F", "/PID", String(a.c.pid)], { encoding: "utf8" });
    assert.strictEqual(k.status, 0, k.stdout + k.stderr);
    await a.closed;
    const b = run(store, ["publish", "bravo.html"], { cwd: src.dir, env: { FORGE_LOCK_WAIT: "10" } });
    assert.strictEqual(b.status, 0, b.all);
    await new Promise((r) => setTimeout(r, 300)); // anything the killed writer could still do
    assert.deepStrictEqual(docs(store), { bravo: [1] }, "the killed writer wrote nothing, the competitor landed");
    assert.strictEqual(git(store, ["rev-list", "--count", head + "..HEAD"]), "1");
    assert.strictEqual(run(store, ["check"]).status, 0);
    assert.strictEqual(git(store, ["status", "--porcelain"]), "");
  });

  // Forge killed with taskkill /F (no /T) while the git it started is still
  // writing, paused inside a commit (its pre-commit hook waits). While that git
  // runs, no second writer may take the store.
  // Every process under pid, from Windows' process list.
  const under = (pid) => {
    const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { '' + $_.ProcessId + ' ' + $_.ParentProcessId + ' ' + $_.Name }"], { encoding: "utf8" });
    const all = r.stdout.trim().split(/\r?\n/).map((l) => l.trim().split(" ")).map(([p, pp, ...n]) => ({ pid: Number(p), ppid: Number(pp), name: n.join(" ") }));
    const out = [];
    const walk = (p) => { for (const c of all.filter((x) => x.ppid === p && x.pid !== p)) { out.push(c); walk(c.pid); } };
    walk(pid);
    return out;
  };
  const until = (file, ms) => { for (let t = Date.now(); !fs.existsSync(file); ) { if (Date.now() - t > ms) throw new Error("never appeared: " + file); spawnSync(process.execPath, ["-e", "setTimeout(() => {}, 100)"]); } };
  const fwd = (p) => p.split(path.sep).join("/");
  // Forge's own end, not its output's: a program it started may hold its output open.
  const ended = (a) => new Promise((ok) => (a.c.exitCode !== null || a.c.signalCode !== null ? ok() : a.c.once("exit", ok)));
  await check("lock: a git still running inside a commit after its forge was killed keeps the store locked until it ends; its commit is left in the temporary copy, never in the store, and a later writer lands alone", async () => {
    const store = makeStore();
    const src = makeSrc();
    src.page("alpha.html", "Alpha", "a");
    src.page("bravo.html", "Bravo", "b");
    const head = git(store, ["rev-parse", "HEAD"]);
    const dir = tmp("hook");
    const mark = path.join(dir, "paused");
    const go = path.join(dir, "go");
    // Pauses the first commit forge makes (inside git commit, its index locked) until told to go; later commits pass.
    fs.writeFileSync(path.join(store, ".git", "hooks", "pre-commit"), "#!/bin/sh\n[ -f '" + fwd(mark) + "' ] && exit 0\necho paused > '" + fwd(mark) + "'\ni=0\nwhile [ ! -f '" + fwd(go) + "' ] && [ $i -lt 120 ]; do sleep 1; i=$((i+1)); done\nexit 0\n");
    const a = start(store, ["publish", "alpha.html"], { cwd: src.dir });
    try {
      until(mark, 30000);
      const gits = under(a.c.pid).filter((p) => /^git(\.exe)?$/i.test(p.name));
      assert.ok(gits.length >= 1, "the git that runs the hook: " + JSON.stringify(under(a.c.pid)));
      const k = spawnSync("taskkill", ["/F", "/PID", String(a.c.pid)], { encoding: "utf8" });
      assert.strictEqual(k.status, 0, k.stdout + k.stderr);
      await ended(a);
      const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
      assert.ok(gits.some((p) => alive(p.pid)), "a git forge started runs on after forge was killed");
      const refused = run(store, ["publish", "bravo.html"], { cwd: src.dir, env: { FORGE_LOCK_WAIT: "0" } });
      assert.strictEqual(refused.status, 75, "that git still runs, so the store is still locked:\n" + refused.all);
      assert.strictEqual(git(store, ["rev-parse", "HEAD"]), head, "the refused writer changed nothing");
    } finally {
      fs.writeFileSync(go, ""); // the hook ends, whatever happened above
    }
    // That git finishes its commit, in the temporary copy only, and ends; then the store is free.
    const b = run(store, ["publish", "bravo.html"], { cwd: src.dir, env: { FORGE_LOCK_WAIT: "60" } });
    assert.strictEqual(b.status, 0, b.all);
    assert.deepStrictEqual(docs(store), { bravo: [1] }, "the killed writer's change never reached the store; the later one landed");
    assert.strictEqual(git(store, ["log", "--format=%s", head + "..HEAD"]), "publish: bravo v1 (private)");
    const r = run(store, ["recover"]);
    assert.strictEqual(r.status, 0, r.all);
    assert.match(r.out, /^removed a temporary copy of the store from an interrupted forge command: its change was not saved \(commit [0-9a-f]{12}: publish: alpha v1 \(private\)\)/m, r.all);
    assert.strictEqual(run(store, ["check"]).status, 0);
    assert.strictEqual(git(store, ["status", "--porcelain"]), "");
  });

  // forge killed with taskkill /F (no /T) while its deploy's upload tool runs.
  // The tool is started by real npm, as for a real host: npm's own
  // npx-cli.js, then the Command Prompt running the .cmd file npm writes in
  // its cache, then node; a local package stands in for the host's tool (no
  // network), and holds its upload until told to go. While it runs no other
  // writer may take the store: a later unshare waits for it, deploys last, and
  // the page it took down is not served again (an upload finishing after the
  // unshare's would have put it back).
  await check("lock: a deploy's upload tool, started by real npm, still running after its forge was killed keeps the store locked; a later unshare waits for it and deploys last, so the page it took down is not served again", async () => {
    const realNpx = require("../lib/deploy.js").npxCommand();
    assert.ok(realNpx && realNpx.pre.length === 1, "npm's own npx-cli.js is on PATH: " + JSON.stringify(realNpx));
    const { startFakeHost, NPX } = require("./fakehost.js");
    const host = await startFakeHost();
    try {
      const store = host.store();
      const src = makeSrc();
      src.page("alpha.html", "Alpha", "a");
      src.page("bravo.html", "Bravo", "b");
      let r = run(store, ["publish", "alpha.html"], { cwd: src.dir, env: host.env() });
      assert.strictEqual(r.status, 0, r.all);
      const slug = manifest(store).deliverables.alpha.slug;
      const dir = tmp("npmupload");
      const mark = path.join(dir, "uploading"); // the tool's pid, written when it first runs
      const go = path.join(dir, "go");
      const pkg = path.join(dir, "fixture pkg");
      fs.mkdirSync(pkg);
      fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "forge-upload-fixture", version: "1.0.0", bin: { "forge-upload-fixture": "tool.js" } }));
      fs.writeFileSync(path.join(pkg, "host.js"), NPX);
      // The fake host's tool, read as wrangler; its first call waits for go before it uploads.
      fs.writeFileSync(path.join(pkg, "tool.js"), "#!/usr/bin/env node\nconst fs = require('fs');\nprocess.argv.splice(2, 0, '--yes', 'wrangler@latest');\nif (fs.existsSync(process.env.MARK)) require('./host.js');\nelse { fs.writeFileSync(process.env.MARK, String(process.pid)); const t = Date.now(); (function wait() { if (fs.existsSync(process.env.GO)) return require('./host.js'); if (Date.now() - t > 120000) process.exit(1); setTimeout(wait, 100); })(); }\n");
      // forge runs this npx-cli.js (lib/deploy.js); in its own process it runs real npm's, with the local package in place of the host's.
      const bin = path.join(dir, "bin");
      const cli = path.join(bin, "node_modules", "npm", "bin", "npx-cli.js");
      fs.mkdirSync(path.dirname(cli), { recursive: true });
      fs.writeFileSync(path.join(bin, "npx.cmd"), "@rem a stand-in: forge never runs this file\r\n");
      fs.writeFileSync(cli, "const a = process.argv.slice(2);\nprocess.argv = [process.argv[0], process.env.REAL_NPX, a[0], process.env.PKG, ...a.slice(2)];\nrequire(process.env.REAL_NPX);\n");
      const npm = { ...host.env(), PATH: bin + path.delimiter + process.env.PATH, REAL_NPX: realNpx.pre[0], PKG: pkg, MARK: mark, GO: go, npm_config_cache: path.join(dir, "npm cache"), npm_config_update_notifier: "false", npm_config_audit: "false", npm_config_fund: "false" };
      const head = () => git(store, ["rev-parse", "HEAD"]);
      const a = start(store, ["share", "alpha"], { env: npm });
      let u;
      let shared;
      try {
        until(mark, 120000);
        const tool = Number(fs.readFileSync(mark, "utf8"));
        const k = spawnSync("taskkill", ["/F", "/PID", String(a.c.pid)], { encoding: "utf8" });
        assert.strictEqual(k.status, 0, k.stdout + k.stderr);
        await ended(a);
        const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
        assert.ok(alive(tool), "the upload tool runs on after forge was killed");
        shared = head();
        assert.match(git(store, ["log", "-1", "--format=%s"]), /^share: alpha/, "the share was saved before its deploy");
        const refused = run(store, ["publish", "bravo.html"], { cwd: src.dir, env: { ...host.env(), FORGE_LOCK_WAIT: "0" } });
        assert.strictEqual(refused.status, 75, "the upload tool still runs, so the store is still locked:\n" + refused.all);
        assert.ok(refused.err.includes("a git or upload tool started by a forge command that was closed still does (in Task Manager: git.exe or node.exe)"), refused.err);
        assert.strictEqual(head(), shared, "the refused writer changed nothing");
        u = start(store, ["unshare", "alpha"], { env: { ...npm, FORGE_LOCK_WAIT: "120" } });
        await u.waitFor(/forge: waiting for another forge command on this store to finish/);
      } finally {
        fs.writeFileSync(go, ""); // the upload tool goes on, whatever happened above
      }
      const ur = await u.closed;
      assert.strictEqual(ur.status, 0, ur.all);
      assert.match(git(store, ["log", "-1", "--format=%s"]), /^unshare: alpha/);
      const marker = host.marker(store);
      assert.strictEqual(marker && marker.commit, head(), "the link site shows the unshare's commit, uploaded last");
      assert.ok(!Object.keys(host.live(store)).includes("d/" + slug + "/index.html"), "the unshared page is not on the link site: " + Object.keys(host.live(store)).join(", "));
      assert.strictEqual(host.get(store, "/d/" + slug + "/").status, 404);
      assert.deepStrictEqual(host.uploads(store).map((x) => x.marker.commit).slice(-2), [shared, head()], "the orphaned upload (the share) landed before the unshare's");
    } finally {
      host.stop(); // its server would keep this file running
    }
  });

  await check("lock: a writer that has to wait says so, naming no process, and runs once the holder ends; both land", async () => {
    const store = makeStore();
    const src = makeSrc();
    src.page("alpha.html", "Alpha", "a");
    src.page("bravo.html", "Bravo", "b");
    const a = start(store, ["publish", "alpha.html"], { cwd: src.dir, env: { FORGE_TEST_PAUSE: "before:3000" } });
    await a.waitFor(/forge-test: paused at before/);
    const b = run(store, ["publish", "bravo.html"], { cwd: src.dir });
    assert.strictEqual(b.status, 0, b.all);
    assert.ok(b.err.includes("forge: waiting for another forge command on this store to finish\n"), b.err);
    assert.ok(!/pid \d/.test(b.err), "no holder is named:\n" + b.err);
    assert.strictEqual((await a.closed).status, 0);
    assert.deepStrictEqual(docs(store), { alpha: [1], bravo: [1] });
    assert.strictEqual(git(store, ["status", "--porcelain"]), "");
  });

  await check("recover --set-aside never moves git's index lock while another process has it open, and moves it once that process has ended", async () => {
    const store = makeStore();
    const lock = path.join(store, ".git", "index.lock");
    fs.writeFileSync(lock, "");
    const holder = await holdOpen(lock, false);
    let r;
    try {
      r = run(store, ["recover", "--set-aside"]);
    } finally {
      await holder.kill();
    }
    assert.strictEqual(r.status, 1, r.all);
    assert.ok(r.err.includes("a process has git's index lock open in this copy of the store (Windows does not say which); nothing was set aside"), r.err);
    assert.ok(fs.existsSync(lock), "the lock was not moved");
    assert.ok(!fs.existsSync(path.join(store, ".git", "forge-hand-edits")), "nothing was set aside");
    r = run(store, ["recover", "--set-aside"]);
    assert.strictEqual(r.status, 0, r.all);
    assert.ok(!fs.existsSync(lock), "the lock was moved");
    const moved = (r.out.match(/kept at (.*)$/m) || [])[1];
    assert.ok(moved && fs.existsSync(moved), r.out);
  });

  await check("npx starts with no shell: arguments with spaces, &, ^, %, quotes and a trailing backslash reach npm's npx-cli.js exactly as given", () => {
    const bin = tmp("npxbin");
    fs.writeFileSync(path.join(bin, "npx.cmd"), "@rem a stand-in: forge never runs this file\r\n");
    const cli = path.join(bin, "node_modules", "npm", "bin", "npx-cli.js");
    fs.mkdirSync(path.dirname(cli), { recursive: true });
    const rec = path.join(bin, "argv.json");
    fs.writeFileSync(cli, "require('fs').writeFileSync(process.env.REC, JSON.stringify(process.argv.slice(2)));\n");
    const was = process.env.PATH;
    process.env.PATH = bin + path.delimiter + was;
    let npx;
    try {
      npx = require("../lib/deploy.js").npxCommand();
    } finally {
      process.env.PATH = was;
    }
    assert.deepStrictEqual(npx, { file: process.execPath, pre: [cli] });
    const weird = ["a b", "a&b", "x^y", "100%", "%PATH%", "say \"hi\" & bye", "C:\\dir with space\\", "'q'"];
    const r = spawnSync(npx.file, [...npx.pre, "--yes", "pkg@latest", ...weird], { env: { ...process.env, REC: rec }, encoding: "utf8" });
    assert.strictEqual(r.status, 0, r.stderr);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(rec, "utf8")), ["--yes", "pkg@latest", ...weird]);
  });

  await check("a deploy through the fake host works from a store, a home folder and a temp folder whose paths have spaces, & and %", async () => {
    const host = await require("./fakehost.js").startFakeHost();
    try {
      const odd = path.join(tmp("odd"), "Pat Q Doe & 100%");
      const home = path.join(odd, "home");
      const temp = path.join(odd, "temp");
      fs.mkdirSync(home, { recursive: true });
      fs.mkdirSync(temp, { recursive: true });
      const store = path.join(odd, "my store");
      const where = { HOME: home, USERPROFILE: home, TEMP: temp, TMP: temp, TMPDIR: temp };
      let r = run(store, ["init", store], { env: where });
      assert.strictEqual(r.status, 0, r.all);
      fs.writeFileSync(path.join(store, "config.json"), JSON.stringify({ ...CONFIG, baseUrl: host.baseUrl("spaced"), host: { kind: "cloudflare-pages", project: "spaced", accountId: "a", tokenSecret: "FORGE_FAKE_HOST_TOKEN" } }, null, 2) + "\n");
      git(store, ["commit", "-qam", "configure"]);
      const src = path.join(home, "pages & notes");
      fs.mkdirSync(src);
      fs.writeFileSync(path.join(src, "plan.html"), "<html><head><title>Plan</title></head><body>p</body></html>");
      r = run(store, ["publish", path.join(src, "plan.html")], { env: { ...where, ...host.env() } });
      assert.strictEqual(r.status, 0, r.all);
      r = run(store, ["share", "plan"], { env: { ...where, ...host.env() } });
      assert.strictEqual(r.status, 0, r.all);
      assert.match(r.out, /^public: /m, r.all);
      const slug = manifest(store).deliverables.plan.slug;
      const up = host.uploads(store);
      assert.ok(up.length >= 1 && up[up.length - 1].files.includes("d/" + slug + "/index.html"), JSON.stringify(up).slice(0, 400));
      assert.strictEqual(host.get(store, "/d/" + slug + "/").status, 200);
    } finally {
      host.stop();
    }
  });

  await check("the secret command starts with no shell: a program (node) is read; a .cmd file is refused with the reason, never run", () => {
    const cfg = tmp("cfg");
    const dir = tmp("secret");
    fs.writeFileSync(path.join(dir, "secret.js"), "process.stdout.write('value-for-' + process.argv[2])");
    fs.writeFileSync(path.join(dir, "secret.cmd"), "@echo should-never-run\r\n");
    const { readSecret } = require("../lib/secrets.js");
    const was = process.env.XDG_CONFIG_HOME;
    process.env.XDG_CONFIG_HOME = cfg;
    try {
      const set = (cmd) => { fs.mkdirSync(path.join(cfg, "forge"), { recursive: true }); fs.writeFileSync(path.join(cfg, "forge", "settings.json"), JSON.stringify({ secretCommand: cmd })); };
      set("node " + path.join(dir, "secret.js") + " {name}");
      assert.deepStrictEqual(readSecret("FORGE_WIN_TEST_NAME"), { value: "value-for-FORGE_WIN_TEST_NAME" });
      set(path.join(dir, "secret.cmd") + " {name}");
      const r = readSecret("FORGE_WIN_TEST_NAME");
      assert.strictEqual(r.value, null);
      assert.match(r.why, /^could not be started \(\w+\); on Windows it must name a program \(\.exe\), not a \.cmd or \.bat file$/, r.why);
    } finally {
      if (was === undefined) delete process.env.XDG_CONFIG_HOME;
      else process.env.XDG_CONFIG_HOME = was;
    }
  });

  await check("the loader refuses a store without the .gitattributes line (* -text), naming it; with it back, the store loads", () => {
    const store = makeStore();
    git(store, ["rm", "-q", ".gitattributes"]);
    git(store, ["commit", "-qm", "an older store"]);
    let r = run(store, ["list"]);
    assert.strictEqual(r.status, 1, r.all);
    assert.ok(r.err.includes("missing line in .gitattributes: * -text") && r.err.includes("then clone the store again into a new folder here and run forge store <that folder>"), "the refusal carries the way on:\n" + r.err);
    fs.writeFileSync(path.join(store, ".gitattributes"), "* -text\n");
    git(store, ["add", ".gitattributes"]);
    git(store, ["commit", "-qm", "keep file bytes"]);
    r = run(store, ["list"]);
    assert.strictEqual(r.status, 0, r.all);
  });

  // Built by git's plumbing, since no Windows folder holds both names; then a
  // real clone, as a store moved here would be.
  await check("a store holding two names that differ only in case (Logo.svg, logo.svg), cloned on Windows: the clone's index lists both, one file is on disk, and the loader refuses the clone naming both", () => {
    const store = makeStore();
    const dir = "private/d/qzcasepair1/v1/";
    for (const [name, body] of [["Logo.svg", "upper"], ["logo.svg", "lower"]]) {
      const blob = spawnSync("git", ["hash-object", "-w", "--stdin"], { cwd: store, input: "<svg>" + body + "</svg>\n", encoding: "utf8" }).stdout.trim();
      git(store, ["update-index", "--add", "--cacheinfo", "100644," + blob + "," + dir + name]);
    }
    git(store, ["commit", "-qm", "two names that differ only in case"]);
    const clone = path.join(tmp("clone"), "store");
    const c = spawnSync("git", ["clone", store, clone], { encoding: "utf8" });
    assert.strictEqual(c.status, 0, c.stderr);
    assert.deepStrictEqual(git(clone, ["ls-files", dir]).split("\n"), [dir + "Logo.svg", dir + "logo.svg"], "the clone's index lists both");
    assert.strictEqual(fs.readdirSync(path.join(clone, dir)).length, 1, "one file on disk");
    const r = run(clone, ["list"]);
    assert.strictEqual(r.status, 1, r.all);
    assert.ok(r.err.includes("names that differ only in upper and lower case, which a Windows folder holds as one: " + dir + "Logo.svg and " + dir + "logo.svg."), r.err);
    assert.ok(r.err.includes("this store cannot be used on Windows. Use it where it was made"), r.err);
  });

  // A big store's file list passes Node's default output buffer (1 MiB). The
  // stand-in: names put in the index alone (no files on disk), long enough
  // that 6,000 of them pass it, with a case pair at the very end.
  await check("the loader reads a file list over 1 MiB to its end (a case pair after it is named), and refuses a store whose list git cannot give", () => {
    const store = makeStore();
    const blob = spawnSync("git", ["hash-object", "-w", "--stdin"], { cwd: store, input: "", encoding: "utf8" }).stdout.trim();
    const dir = "private/d/qzbiglisting/v1/assets/";
    const lines = [];
    for (let i = 0; i < 6000; i++) lines.push("100644 " + blob + "\t" + dir + "diagram-" + "x".repeat(150) + "-" + String(i).padStart(4, "0") + ".svg");
    for (const name of ["Logo.svg", "logo.svg"]) lines.push("100644 " + blob + "\tprivate/d/qzbiglisting/v2/" + name);
    const u = spawnSync("git", ["update-index", "--add", "--index-info"], { cwd: store, input: lines.join("\n") + "\n", encoding: "utf8" });
    assert.strictEqual(u.status, 0, u.stderr);
    const listing = spawnSync("git", ["ls-files", "-z"], { cwd: store, maxBuffer: Infinity });
    assert.ok(listing.stdout.length > 1024 * 1024, "the list is over 1 MiB: " + listing.stdout.length + " bytes");
    let r = run(store, ["list"]);
    assert.strictEqual(r.status, 1, r.all);
    assert.ok(r.err.includes("names that differ only in upper and lower case, which a Windows folder holds as one: private/d/qzbiglisting/v2/Logo.svg and private/d/qzbiglisting/v2/logo.svg."), "the pair at the list's end is named:\n" + r.err);
    // A list git cannot give: an index that is not one.
    const broken = makeStore();
    fs.writeFileSync(path.join(broken, ".git", "index"), "not an index");
    r = run(broken, ["list"]);
    assert.strictEqual(r.status, 1, r.all);
    assert.ok(r.err.includes("git could not list the store's files (git ls-files), so names that differ only in upper and lower case could not be looked for"), r.err);
  });

  // Names Windows cannot hold at all (spec assumption 18): git's own checkout
  // stops, writing no file. Built with mktree, since Git for Windows refuses
  // to put such a name in an index.
  await check("a commit holding a name Windows reserves (aux.svg, con, nul.txt) cannot be checked out here: git's clone fails naming it, and writes no file", () => {
    for (const name of ["aux.svg", "con", "nul.txt"]) {
      const d = tmp("reserved");
      const bare = path.join(d, "bare.git");
      git(d, ["init", "-q", "--bare", bare]);
      const sh = (args, input) => { const r = spawnSync("git", args, { cwd: bare, input, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid" } }); assert.strictEqual(r.status, 0, args.join(" ") + ": " + r.stderr); return r.stdout.trim(); };
      const blob = sh(["hash-object", "-w", "--stdin"], "content\n");
      const sub = sh(["mktree"], "100644 blob " + blob + "\t" + name + "\n100644 blob " + blob + "\tok.svg\n");
      const top = sh(["mktree"], "040000 tree " + sub + "\td\n");
      sh(["update-ref", "refs/heads/main", sh(["commit-tree", top, "-m", "a reserved name"])]);
      const clone = path.join(d, "clone");
      const c = spawnSync("git", ["clone", "-b", "main", bare, clone], { encoding: "utf8" });
      assert.strictEqual(c.status, 128, name + ": " + c.stderr);
      assert.ok(c.stderr.includes("invalid path 'd/" + name + "'") && c.stderr.includes("unable to checkout working tree"), name + ": " + c.stderr);
      assert.ok(!fs.existsSync(path.join(clone, "d")), name + ": no file was written");
    }
  });

  await check("init onto an empty folder makes the store there; init onto a file refuses, and the file survives", () => {
    const empty = path.join(tmp("init"), "empty");
    fs.mkdirSync(empty);
    let r = run(empty, ["init", empty]);
    assert.strictEqual(r.status, 0, r.all);
    assert.ok(fs.existsSync(path.join(empty, "manifest.json")) && fs.existsSync(path.join(empty, ".gitattributes")));
    const file = path.join(tmp("init"), "taken");
    fs.writeFileSync(file, "someone's file\n");
    r = run(file, ["init", file]);
    assert.strictEqual(r.status, 1, r.all);
    assert.ok(r.err.includes("exists and is a file, not a folder"), "the refusal, not a raw error: " + r.err);
    assert.strictEqual(fs.readFileSync(file, "utf8"), "someone's file\n");
  });

  await check("forge open hands Windows' opener the page's file:// link with its spaces encoded, as one argument; its failure is exit 1 with the link to open by hand", () => {
    const dir = tmp("opener");
    const exe = path.join(dir, "rundll32.exe");
    // A stand-in for rundll32.exe: this node under that name, which a preloaded
    // script turns into a recorder (it does nothing in any other node).
    try { fs.linkSync(process.execPath, exe); } catch { fs.copyFileSync(process.execPath, exe); }
    const recorder = path.join(dir, "recorder.js");
    const log = path.join(dir, "opened.log");
    fs.writeFileSync(recorder, "if (require('path').basename(process.execPath).toLowerCase() === 'rundll32.exe') { require('fs').appendFileSync(process.env.FAKE_OPENER_LOG, JSON.stringify([require('path').basename(process.argv[1]), ...process.argv.slice(2)]) + '\\n'); process.exit(Number(process.env.FAKE_OPENER_CODE || 0)); }\n");
    // NODE_OPTIONS reads a backslash as an escape: the path goes with forward slashes.
    const opener = (code) => ({ PATH: dir + path.delimiter + process.env.PATH, NODE_OPTIONS: "--require \"" + recorder.split(path.sep).join("/") + "\"", FAKE_OPENER_LOG: log, FAKE_OPENER_CODE: String(code) });
    const base = path.join(tmp("open"), "with space");
    fs.mkdirSync(base);
    const store = path.join(base, "store");
    let r = run(store, ["init", store]);
    assert.strictEqual(r.status, 0, r.all);
    const src = makeSrc();
    r = run(store, ["publish", src.page("plan.html", "Plan", "p")]);
    assert.strictEqual(r.status, 0, r.all);
    const slug = manifest(store).deliverables.plan.slug;
    const link = pathToFileURL(path.join(store, "private", "d", slug, "index.html")).href;
    assert.ok(link.includes("with%20space") && !link.includes(" "), link);
    r = run(store, ["open", "plan"], { env: opener(0) });
    assert.strictEqual(r.status, 0, r.all);
    assert.ok(r.out.includes("private: " + link), r.out);
    const seen = () => fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    for (let i = 0; i < 50 && !fs.existsSync(log); i++) spawnSync(process.execPath, ["-e", "setTimeout(() => {}, 100)"]);
    assert.deepStrictEqual(seen(), [["url.dll,FileProtocolHandler", link]]);
    r = run(store, ["open", "plan"], { env: opener(1) });
    assert.strictEqual(r.status, 1, r.all);
    assert.ok(r.err.includes("could not open a browser (rundll32.exe: exit 1); open the link above by hand"), r.err);
  });

  // One printed line, run as printed in Windows PowerShell 5.1 (passed encoded,
  // so nothing re-reads it on the way), with forge standing for this engine.
  const ps = (line, store, cwd) => {
    const script = "function forge { & node '" + FORGE.split("'").join("''") + "' @args }\n" + line + "\nexit $LASTEXITCODE";
    const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { cwd, encoding: "utf8", env: env(store) });
    return { status: r.status, all: r.stdout + r.stderr };
  };
  // The same in Git Bash, for a line valid in both shells.
  const BASH = (() => {
    let d = path.dirname(spawnSync("where", ["git"], { encoding: "utf8" }).stdout.split(/\r?\n/)[0]);
    while (!fs.existsSync(path.join(d, "bin", "bash.exe")) && path.dirname(d) !== d) d = path.dirname(d);
    return path.join(d, "bin", "bash.exe");
  })();
  const gitBash = (line, store, cwd) => {
    const r = spawnSync(BASH, ["-c", line], { cwd, encoding: "utf8", env: env(store) });
    return { status: r.status, all: r.stdout + r.stderr };
  };
  // A store whose path holds a space, an apostrophe, & and %, with a bare remote.
  const oddStore = () => {
    const store = path.join(tmp("ps"), "Pat O'Brien & 100%", "store");
    const r = run(store, ["init", store]);
    assert.strictEqual(r.status, 0, r.all);
    fs.writeFileSync(path.join(store, "config.json"), JSON.stringify(CONFIG, null, 2) + "\n");
    git(store, ["commit", "-qam", "configure"]);
    const bare = path.join(tmp("remote"), "store.git");
    git(path.dirname(bare), ["init", "-q", "--bare", bare]);
    git(bare, ["symbolic-ref", "HEAD", "refs/heads/main"]);
    git(store, ["remote", "add", "origin", bare]);
    git(store, ["push", "-q", "-u", "origin", "HEAD"]);
    return { store, bare };
  };
  await check("PowerShell 5.1 runs as printed the lines that commit a hand-edited config.json (two lines, no &&) in a store whose path holds a space, an apostrophe, & and %", () => {
    const store = path.join(tmp("ps"), "Pat O'Brien & 100%", "store");
    let r = run(store, ["init", store]);
    assert.strictEqual(r.status, 0, r.all);
    fs.writeFileSync(path.join(store, "config.json"), JSON.stringify(CONFIG, null, 2) + "\n");
    git(store, ["commit", "-qam", "configure"]);
    const bare = path.join(tmp("remote"), "store.git");
    git(path.dirname(bare), ["init", "-q", "--bare", bare]);
    git(bare, ["symbolic-ref", "HEAD", "refs/heads/main"]);
    git(store, ["remote", "add", "origin", bare]);
    git(store, ["push", "-q", "-u", "origin", "HEAD"]);
    fs.writeFileSync(path.join(store, "config.json"), JSON.stringify({ ...CONFIG, brand: { ...CONFIG.brand, name: "Own look" } }, null, 2) + "\n");
    const src = makeSrc();
    src.page("hello.html", "Hello", "hi");
    r = run(store, ["publish", "hello.html"], { cwd: src.dir });
    assert.strictEqual(r.status, 1, r.all);
    assert.ok(!r.err.includes("&&"), r.err);
    const lines = r.err.split("\n").filter((l) => l.startsWith("  git -C ")).map((l) => l.trim());
    assert.strictEqual(lines.length, 2, r.err);
    for (const l of lines) {
      const x = ps(l, store);
      assert.strictEqual(x.status, 0, l + "\n" + x.all);
    }
    assert.strictEqual(git(store, ["status", "--porcelain"]), "", "committed");
    assert.strictEqual(git(bare, ["rev-parse", "HEAD"]), git(store, ["rev-parse", "HEAD"]), "and pushed");
    r = run(store, ["publish", "hello.html"], { cwd: src.dir });
    assert.strictEqual(r.status, 0, r.all);
  });

  await check("PowerShell 5.1 runs as printed the push and pull --rebase lines of the refusal for commits the remote lacks, in a store whose path holds a space, an apostrophe, & and %", () => {
    const { store, bare } = oddStore();
    fs.writeFileSync(path.join(store, "config.json"), JSON.stringify({ ...CONFIG, brand: { ...CONFIG.brand, name: "Own look" } }, null, 2) + "\n");
    git(store, ["commit", "-qam", "own look"]);
    const src = makeSrc();
    src.page("hello.html", "Hello", "hi");
    let r = run(store, ["publish", "hello.html"], { cwd: src.dir });
    assert.strictEqual(r.status, 1, r.all);
    assert.ok(r.err.includes("Push them first, then run the same command again (in PowerShell):") && r.err.includes("then push (in PowerShell):"), r.err);
    const lines = r.err.split("\n").filter((l) => l.startsWith("  git -C ")).map((l) => l.trim());
    assert.deepStrictEqual(lines.map((l) => l.split(" ").pop()), ["push", "--rebase"], r.err);
    for (const l of lines) {
      const x = ps(l, store);
      assert.strictEqual(x.status, 0, l + "\n" + x.all);
    }
    assert.strictEqual(git(bare, ["rev-parse", "HEAD"]), git(store, ["rev-parse", "HEAD"]), "pushed");
    r = run(store, ["publish", "hello.html"], { cwd: src.dir });
    assert.strictEqual(r.status, 0, r.all);
    // The same store with a config.json that does not load, mended on another machine: recover's own line.
    const good = fs.readFileSync(path.join(store, "config.json"), "utf8");
    const other = path.join(tmp("mended"), "store");
    const commit = (dir, text) => { fs.writeFileSync(path.join(dir, "config.json"), text); git(dir, ["commit", "-qam", "store setting"]); git(dir, ["push", "-q"]); };
    commit(store, "{ not json");
    git(path.dirname(other), ["clone", "-q", bare, other]);
    commit(other, good);
    r = run(store, ["recover"]);
    const pull = /^ {2}(git -C .* pull --ff-only)$/m.exec(r.err);
    assert.ok(r.status === 1 && pull && r.err.includes("recover again (in PowerShell):"), r.all);
    const x = ps(pull[1], store);
    assert.strictEqual(x.status, 0, pull[1] + "\n" + x.all);
    assert.strictEqual(run(store, ["recover"]).status, 0);
  });

  await check("the line recover --set-aside prints to bring hand edits back runs as printed in the store, in PowerShell 5.1 and in Git Bash", () => {
    for (const [name, sh] of [["PowerShell", ps], ["Git Bash", gitBash]]) {
      const store = makeStore();
      fs.writeFileSync(path.join(store, "notes.txt"), "a hand edit\n");
      const r = run(store, ["recover", "--set-aside"]);
      assert.strictEqual(r.status, 0, r.all);
      assert.ok(!fs.existsSync(path.join(store, "notes.txt")), "set aside");
      const line = (r.out.match(/a developer brings it back with: (git stash apply --index \S+)$/m) || [])[1];
      assert.ok(line, r.out);
      const x = sh(line, store, store);
      assert.strictEqual(x.status, 0, name + ": " + line + "\n" + x.all);
      assert.strictEqual(fs.readFileSync(path.join(store, "notes.txt"), "utf8"), "a hand edit\n", name + ": the edit is back");
    }
  });

  await check("PowerShell 5.1 runs as printed the line forge init prints when it cannot record the store, and forge then uses that store in that terminal", () => {
    const cfg = tmp("cfg");
    const dir = path.join(cfg, "forge");
    fs.mkdirSync(dir);
    const target = path.join(tmp("ps"), "Pat O'Brien & 100%", "pages");
    // The setting file cannot be written: the folder denies this user writing in it.
    const deny = spawnSync("icacls", [dir, "/deny", process.env.USERNAME + ":(W)"], { encoding: "utf8" });
    assert.strictEqual(deny.status, 0, deny.stdout + deny.stderr);
    let r;
    try {
      r = run(target, ["init", target], { env: { XDG_CONFIG_HOME: cfg, FORGE_WORKSPACE: "" } });
    } finally {
      spawnSync("icacls", [dir, "/remove:d", process.env.USERNAME]);
    }
    assert.strictEqual(r.status, 3, r.all);
    const at = r.err.indexOf("set it in this terminal (in PowerShell): ");
    assert.ok(at >= 0 && fs.existsSync(path.join(target, "manifest.json")), r.err);
    const line = r.err.slice(at + "set it in this terminal (in PowerShell): ".length).split("\n")[0];
    const x = ps(line + "\nforge list", "");
    assert.strictEqual(x.status, 0, line + "\n" + x.all);
    assert.ok(x.all.includes("nothing published yet"), "forge used the store the line names:\n" + x.all);
  });

  // Through the installed forge.cmd, the way a person's PowerShell runs it (the
  // launcher hands the line to the Command Prompt): the page is published from
  // that path, so forge received it exactly.
  await check("PowerShell 5.1 runs as printed, through an installed forge.cmd, a publish retry line carrying a path with a quote, &, spaces and a backslash (O'Brien & Notes\\Plan.html), said to be a PowerShell line, and forge publishes that file", () => {
    const store = path.join(tmp("ps"), "store");
    let r = run(store, ["init", store]);
    assert.strictEqual(r.status, 0, r.all);
    const src = makeSrc();
    const typed = "O'Brien & Notes\\Plan.html";
    src.page(typed, "Plan", "p");
    r = run(store, ["publish", typed, "--name", "Bad Name"], { cwd: src.dir });
    assert.strictEqual(r.status, 1, r.all);
    assert.ok(r.err.includes("Pick a name that fits (in PowerShell):\n"), r.err);
    const line = r.err.split("\n").find((l) => /^\s+forge publish .* --name 'bad-name'$/.test(l)).trim();
    // forge installed in a scratch home (its user PATH a scratch file), its folder first on this terminal's PATH.
    const home = tmp("pshome");
    const homeEnv = { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, ".config"), FORGE_TEST_USER_PATH: path.join(home, "user-path.txt") };
    // The caller's PATH may hold another program named forge (a stand-in here):
    // the installer gets a PATH of Windows' and node's folders only, as in
    // install-windows.test.js, so it reads and runs none of the caller's programs.
    const other = tmp("otherforge");
    fs.writeFileSync(path.join(other, "forge.cmd"), "@echo another program\r\n");
    const callerPath = other + ";" + process.env.PATH;
    const ienv = { ...process.env, ...homeEnv };
    for (const k of Object.keys(ienv)) if (/^path$/i.test(k)) delete ienv[k];
    ienv.PATH = [path.join(process.env.SystemRoot || "C:\\Windows", "System32"), path.dirname(process.execPath)].join(";");
    const i = spawnSync(process.execPath, [path.join(path.dirname(FORGE), "install")], { env: ienv, encoding: "utf8" });
    assert.strictEqual(i.status, 0, i.stdout + i.stderr);
    const bin = path.join(home, ".local", "bin");
    const script = "if ((Get-Command forge).Source -ne '" + path.join(bin, "forge.cmd").split("'").join("''") + "') { exit 9 }\n" + line + "\nexit $LASTEXITCODE";
    const e = env(store, homeEnv);
    for (const k of Object.keys(e)) if (/^path$/i.test(k)) delete e[k];
    e.PATH = bin + ";" + callerPath;
    const x = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { cwd: src.dir, encoding: "utf8", env: e });
    assert.strictEqual(x.status, 0, "as printed, through forge.cmd: " + line + "\n" + x.stdout + x.stderr);
    assert.ok(x.stdout.includes("published bad-name v1 (private)"), x.stdout + x.stderr);
    assert.strictEqual(manifest(store).deliverables["bad-name"].source.split(/[\\/]/).slice(-2).join("\\"), typed, "the source forge recorded is the typed path");
  });

  await check("PowerShell 5.1 runs the printed one-run --token-name line, its placeholders filled in", () => {
    const store = path.join(tmp("ps"), "store");
    let r = run(store, ["init", store]);
    assert.strictEqual(r.status, 0, r.all);
    const args = "--project p --account a --url https://p.example.invalid";
    r = run(store, ["host", "cloudflare-pages", ...args.split(" "), "--token-name", "FORGE_PS_HINT_TOKEN"]);
    assert.strictEqual(r.status, 1, r.all);
    const hint = r.err.split("\n").find((l) => l.includes("$env:NAME = (<your secret command> NAME); forge host cloudflare-pages ... --token-name NAME"));
    assert.ok(hint, r.err);
    const line = hint.slice(hint.indexOf("$env:NAME")).split("<your secret command> NAME").join("Write-Output not-a-real-token").split("NAME").join("FORGE_PS_HINT_TOKEN").split(" ... ").join(" " + args + " ");
    const x = ps(line, store);
    assert.strictEqual(x.status, 0, line + "\n" + x.all);
    assert.ok(x.all.includes("host set (dry run: not proven)"), x.all);
  });

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
