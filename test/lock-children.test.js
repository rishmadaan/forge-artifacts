// Runnable test: node test/lock-children.test.js
// macOS and Linux (windows.test.js checks the same on Windows): a writing
// command hands the store lock to the programs it starts to write the store
// or the link site (lib/lock.js), so one still running after the command was
// killed keeps the store locked until it ends, and nothing else gets it:
//  - a git paused inside a commit (its pre-commit hook waits) after its forge
//    was killed with SIGKILL: alive, named as a holder; a second writer is
//    refused (75) and changes nothing; once that git ends a later writer
//    lands alone, and the killed command's commit stays in the temporary
//    copy (forge recover removes it);
//  - a deploy's upload tool, started by real npm, paused after its forge was
//    killed: a second writer is refused (75), a later unshare waits for it
//    and deploys last, so the fake host does not serve the page it took
//    down; the tool reads its standard input as empty;
//  - a program git itself starts and leaves running (a hook's background
//    job here; git's credential cache daemon in real use) is never handed
//    the lock: the next writer runs at once;
//  - a command whose lock descriptor is not the lock file (a number left in
//    the environment) is refused while another command holds the lock.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { check, done, run, start, tmp, makeStore, makeSrc, manifest, git, env, FORGE, WIN, skipFile } = require("./helpers.js");

if (WIN) skipFile("it kills forge with POSIX signals and reads the perl lock's holders; windows.test.js checks the same with taskkill on Windows");

const docs = (store) => Object.fromEntries(Object.entries(manifest(store).deliverables).map(([n, d]) => [n, d.versions.map((v) => v.n)]));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(file, ms) {
  for (const t = Date.now(); !fs.existsSync(file); await sleep(100)) if (Date.now() - t > ms) throw new Error("never appeared: " + file);
}
// Every process under pid (ps on Linux and macOS; the program's name only).
function under(pid) {
  const all = spawnSync("ps", ["-A", "-o", "pid=,ppid=,comm="], { encoding: "utf8" }).stdout.trim().split("\n")
    .map((l) => l.trim().split(/\s+/)).map(([p, pp, ...n]) => ({ pid: Number(p), ppid: Number(pp), name: path.basename(n.join(" ")) }));
  const out = [];
  const walk = (p) => { for (const c of all.filter((x) => x.ppid === p && x.pid !== p)) { out.push(c); walk(c.pid); } };
  walk(pid);
  return out;
}
// forge killed: the writer holding the lock (the process perl became) and the
// forge that started it, both with SIGKILL, never the programs they started.
async function killForge(a) {
  const holder = a.holder();
  process.kill(holder, "SIGKILL");
  try { process.kill(a.c.pid, "SIGKILL"); } catch { /* already gone */ }
  if (a.c.exitCode === null && a.c.signalCode === null) await new Promise((ok) => a.c.once("exit", ok));
  for (const t = Date.now(); alive(holder); await sleep(50)) if (Date.now() - t > 10000) throw new Error("the writer did not end");
  return holder;
}

(async () => {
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
    fs.writeFileSync(path.join(store, ".git", "hooks", "pre-commit"), "#!/bin/sh\n[ -f '" + mark + "' ] && exit 0\necho paused > '" + mark + "'\ni=0\nwhile [ ! -f '" + go + "' ] && [ $i -lt 120 ]; do sleep 1; i=$((i+1)); done\nexit 0\n", { mode: 0o755 });
    const a = start(store, ["publish", "alpha.html"], { cwd: src.dir });
    try {
      await until(mark, 30000);
      const gits = under(a.holder()).filter((p) => p.name === "git");
      assert.ok(gits.length >= 1, "the git that runs the hook: " + JSON.stringify(under(a.c.pid)));
      await killForge(a);
      const running = gits.filter((p) => alive(p.pid));
      assert.ok(running.length >= 1, "a git forge started runs on after forge was killed");
      const refused = run(store, ["publish", "bravo.html"], { cwd: src.dir, env: { FORGE_LOCK_WAIT: "0" } });
      assert.strictEqual(refused.status, 75, "that git still runs, so the store is still locked:\n" + refused.all);
      assert.ok(running.some((p) => refused.err.includes("pid " + p.pid + ": git")), "the holder named is that git:\n" + refused.err);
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
    assert.match(r.out, /^removed a temporary copy of the store from an interrupted forge command: its change \(commit [0-9a-f]{12}: publish: alpha v1 \(private\)\) was not saved; run the interrupted command again/m, r.all);
    assert.strictEqual(run(store, ["check"]).status, 0);
    assert.strictEqual(git(store, ["status", "--porcelain"]), "");
  });

  // forge killed with SIGKILL while its deploy's upload tool runs. The tool is
  // started by real npm, as for a real host: npm's npx, then the shell npm
  // runs the package's command with, then node; a local package stands in for
  // the host's tool (no network), and holds its upload until told to go.
  // While it runs no other writer may take the store: a later unshare waits
  // for it, deploys last, and the page it took down is not served again (an
  // upload finishing after the unshare's would have put it back).
  // good test: it caught an upload that outlived its command without the lock, so an unshared page could come back (December 2026).
  await check("lock: a deploy's upload tool, started by real npm, still running after its forge was killed keeps the store locked; a later unshare waits for it and deploys last, so the page it took down is not served again", async () => {
    const realNpx = spawnSync("sh", ["-c", "command -v npx"], { encoding: "utf8" }).stdout.trim();
    assert.ok(realNpx, "npm's npx is on PATH");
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
      const input = path.join(dir, "stdin.log"); // what each call of the tool read from its standard input
      const pkg = path.join(dir, "fixture pkg");
      fs.mkdirSync(pkg);
      fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "forge-upload-fixture", version: "1.0.0", bin: { "forge-upload-fixture": "tool.js" } }));
      fs.writeFileSync(path.join(pkg, "host.js"), NPX);
      // The fake host's tool, read as wrangler; its first call waits for go before it uploads.
      fs.writeFileSync(path.join(pkg, "tool.js"), "#!/usr/bin/env node\nconst fs = require('fs');\nlet got;\ntry { got = 'read ' + fs.readFileSync(0).length + ' bytes'; } catch (e) { got = e.code; }\nfs.appendFileSync(process.env.STDIN_LOG, got + '\\n');\nprocess.argv.splice(2, 0, '--yes', 'wrangler@latest');\nif (fs.existsSync(process.env.MARK)) require('./host.js');\nelse { fs.writeFileSync(process.env.MARK, String(process.pid)); const t = Date.now(); (function wait() { if (fs.existsSync(process.env.GO)) return require('./host.js'); if (Date.now() - t > 120000) process.exit(1); setTimeout(wait, 100); })(); }\n", { mode: 0o755 });
      // forge runs this npx (lib/deploy.js); it runs real npm's, with the local package in place of the host's.
      const bin = path.join(dir, "bin");
      fs.mkdirSync(bin);
      fs.writeFileSync(path.join(bin, "npx"), "#!/bin/sh\nyes=$1\nshift 2\nexec \"$REAL_NPX\" \"$yes\" \"$PKG\" \"$@\"\n", { mode: 0o755 });
      const npm = { ...host.env(), REAL_NPX: realNpx, PKG: pkg, MARK: mark, GO: go, STDIN_LOG: input, npm_config_cache: path.join(dir, "npm cache"), npm_config_update_notifier: "false", npm_config_audit: "false", npm_config_fund: "false" };
      npm.PATH = bin + path.delimiter + npm.PATH;
      const head = () => git(store, ["rev-parse", "HEAD"]);
      const a = start(store, ["share", "alpha"], { env: npm });
      let u;
      let shared;
      try {
        await until(mark, 120000);
        const tool = Number(fs.readFileSync(mark, "utf8"));
        await killForge(a);
        assert.ok(alive(tool), "the upload tool runs on after forge was killed");
        shared = head();
        assert.match(git(store, ["log", "-1", "--format=%s"]), /^share: alpha/, "the share was saved before its deploy");
        const refused = run(store, ["publish", "bravo.html"], { cwd: src.dir, env: { ...host.env(), FORGE_LOCK_WAIT: "0" } });
        assert.strictEqual(refused.status, 75, "the upload tool still runs, so the store is still locked:\n" + refused.all);
        assert.ok(refused.err.includes("pid " + tool + ": node"), "the holder named is the upload tool:\n" + refused.err);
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
      assert.deepStrictEqual(fs.readFileSync(input, "utf8").trim().split("\n"), ["read 0 bytes", "read 0 bytes"], "each call of the tool read its standard input as empty");
    } finally {
      host.stop(); // its server would keep this file running
    }
  });

  await check("lock: a program git itself starts and leaves running (a hook's background job, as git's credential cache daemon) is never handed the lock: the next writer runs at once", async () => {
    const store = makeStore();
    const src = makeSrc();
    src.page("alpha.html", "Alpha", "a");
    src.page("bravo.html", "Bravo", "b");
    const dir = tmp("daemon");
    const pidFile = path.join(dir, "pid");
    // The first commit's hook leaves a program running, its output closed, as a daemon does.
    fs.writeFileSync(path.join(store, ".git", "hooks", "post-commit"), "#!/bin/sh\n[ -f '" + pidFile + "' ] && exit 0\nsleep 60 >/dev/null 2>&1 &\necho $! > '" + pidFile + "'\n", { mode: 0o755 });
    let daemon;
    try {
      const a = run(store, ["publish", "alpha.html"], { cwd: src.dir });
      assert.strictEqual(a.status, 0, a.all);
      daemon = Number(fs.readFileSync(pidFile, "utf8"));
      assert.ok(alive(daemon), "the hook's program runs on after git and forge ended");
      const b = run(store, ["publish", "bravo.html"], { cwd: src.dir, env: { FORGE_LOCK_WAIT: "0" } });
      assert.strictEqual(b.status, 0, "the program git started does not hold the store lock:\n" + b.all);
      assert.deepStrictEqual(docs(store), { alpha: [1], bravo: [1] });
    } finally {
      if (daemon && alive(daemon)) process.kill(daemon, "SIGKILL");
    }
  });

  await check("lock: a command handed a descriptor that is not the lock file (a number left in the environment) is refused while another command holds the lock, and changes nothing", async () => {
    const store = makeStore();
    const src = makeSrc();
    src.page("alpha.html", "Alpha", "a");
    src.page("bravo.html", "Bravo", "b");
    const a = start(store, ["publish", "alpha.html"], { cwd: src.dir, env: { FORGE_TEST_PAUSE: "before" } });
    await a.waitFor(/forge-test: paused at before/);
    const head = git(store, ["rev-parse", "HEAD"]);
    // Its descriptor 3 is another file, open; the environment names the store's lock file.
    const other = fs.openSync(path.join(tmp("other"), "not-the-lock"), "a+");
    const claim = { FORGE_LOCK_HELD: path.join(store, ".git", "forge.lock"), FORGE_LOCK_FD: "3" };
    const c = spawn(process.execPath, [FORGE, "publish", "bravo.html"], { cwd: src.dir, env: env(store, claim), stdio: ["ignore", "pipe", "pipe", other] });
    let err = "";
    c.stdout.on("data", (d) => (err += d));
    c.stderr.on("data", (d) => (err += d));
    const status = await new Promise((ok) => c.on("close", ok));
    fs.closeSync(other);
    assert.strictEqual(status, 1, err);
    assert.match(err, /refusing: started as the lock holder's command, but the store lock is not held; nothing was changed/);
    assert.strictEqual(git(store, ["rev-parse", "HEAD"]), head, "the claimant changed nothing");
    assert.strictEqual((await a.finish()).status, 0);
    assert.deepStrictEqual(docs(store), { alpha: [1] });
  });

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
