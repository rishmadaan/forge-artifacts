// Runnable test: node test/stop.test.js
// macOS and Linux: a stopped command stops. There the process a person or a
// tool starts launches the writer (a second process, which holds the store
// lock: lib/lock.js) and waits for it. A stop signal sent to the started
// process alone reaches the writer, and the started process ends after it.
// SIGKILL cannot be passed on; cli.test.js checks that the writer then keeps
// the lock until it ends.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { check, done, tmp, runAsync, git, makeStore, makeSrc, manifest, treeState, start, skipFile, CONFIG } = require("./helpers.js");
const { startFakeHost } = require("./fakehost.js");
if (process.platform === "win32") skipFile("on Windows no process launches the writer: stopping forge stops the writer itself");

const identity = (store) => ({ head: git(store, ["rev-parse", "HEAD"]), status: git(store, ["status", "--porcelain", "--untracked-files=all"]), tree: treeState(store) });
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

(async () => {
  await check("a stopped command stops: SIGTERM, SIGINT or SIGHUP to the process that was started, paused before the push, leaves the page private for good, and that process ends by the signal once the writer has ended", async () => {
    await Promise.all(["SIGTERM", "SIGINT", "SIGHUP"].map(async (sig) => {
      const store = makeStore();
      const src = makeSrc();
      src.page("plan.html", "Plan", "p");
      assert.strictEqual((await runAsync(store, ["publish", "plan.html"], { cwd: src.dir })).status, 0);
      const before = identity(store);
      const a = start(store, ["share", "plan"], { env: { FORGE_TEST_PAUSE: "after-commit:4000" } });
      await a.waitFor(/forge-test: paused at after-commit/);
      const t0 = Date.now();
      const holder = a.holder();
      a.c.kill(sig); // the started pid only, as a tool with a timeout does
      const ended = await new Promise((ok) => a.c.once("exit", (code, signal) => ok({ code, signal, writer: alive(holder) })));
      assert.deepStrictEqual(ended, { code: null, signal: sig, writer: false }, sig);
      await new Promise((r) => setTimeout(r, Math.max(0, 6000 - (Date.now() - t0)))); // past the pause: what a writer left running would do by now
      assert.deepStrictEqual(identity(store), before, sig + ": the store is as it was");
      assert.strictEqual(manifest(store).deliverables.plan.visibility, "private", sig);
      const r = await runAsync(store, ["recover"]);
      assert.match(r.out, /its change was not saved \(commit [0-9a-f]{12}: share: plan \(latest v1\)\)/, sig + ": " + r.all);
      const again = await runAsync(store, ["share", "plan"], { env: { FORGE_LOCK_WAIT: "0" } });
      assert.strictEqual(again.status, 0, sig + ": the store is free: " + again.all);
    }));
  });

  await check("a stopped command waits for its writer: however long that one takes to end, the process that was started ends after it, and passes on its exit code", async () => {
    const store = makeStore();
    const src = makeSrc();
    src.page("plan.html", "Plan", "p");
    // A stand-in for perl, the locked second process: told to stop, it takes a second to end.
    const dir = tmp("slowperl");
    const said = path.join(dir, "ended");
    fs.writeFileSync(path.join(dir, "perl"), "#!" + process.execPath + "\nif (process.argv.includes(" + JSON.stringify("publish") + ")) { process.on('SIGTERM', () => setTimeout(() => { require('fs').writeFileSync(" + JSON.stringify(said) + ", ''); process.exit(7); }, 1000)); setTimeout(() => {}, 20000); console.error('slow perl: ready'); } else process.exit(1);\n", { mode: 0o755 });
    const a = start(store, ["publish", "plan.html"], { cwd: src.dir, env: { PATH: dir + path.delimiter + process.env.PATH } });
    await a.waitFor(/slow perl: ready/);
    a.c.kill("SIGTERM");
    const ended = await new Promise((ok) => a.c.once("exit", (code, signal) => ok({ code, signal, writer: fs.existsSync(said) ? "ended" : "running" })));
    assert.deepStrictEqual(ended, { code: 7, signal: null, writer: "ended" });
  });

  // Every place a command can be stopped, on every kind of store. Then only
  // what a person would do: run forge recover, and the forge commands it
  // prints, in that order.
  const host = await startFakeHost();
  const H = host.env();
  const realGit = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  const slowGit = tmp("slowgit"); // stops between the two steps that remove the temporary copy
  fs.writeFileSync(path.join(slowGit, "git"), "#!/bin/sh\n'" + realGit + "' \"$@\"; s=$?\n[ \"$1 $2\" = 'worktree remove' ] && { touch \"$COPY_REMOVED\"; sleep 3; }\nexit $s\n", { mode: 0o755 });
  const slowNpx = tmp("slownpx"); // the stand-in upload tool, taking two seconds first
  fs.writeFileSync(path.join(slowNpx, "npx"), "#!/bin/sh\necho 'npx: started' >&2\nsleep 2\nexec '" + path.join(H.PATH.split(path.delimiter)[0], "npx") + "' \"$@\"\n", { mode: 0o755 });
  const before = (dir) => ({ PATH: dir + path.delimiter + H.PATH });
  const STOPS = {
    "while the copy is removed": [before(slowGit), null], // forge reads git's output itself, so this one says it in a file
    "during the upload": [before(slowNpx), /npx: started/],
  };
  const at = (point) => STOPS[point] || [{ FORGE_TEST_PAUSE: point + ":20000" }, new RegExp("paused at " + point)];
  const SHAPES = { "no remote": { host: true }, "remote, no host": { remote: true }, "remote and host": { remote: true, host: true } };
  const ROWS = [
    ...["before", "after-commit", "pushed", "cleanup", "while the copy is removed", "fast-forward", "during the upload", "deployed", "lines"].flatMap((p) => [["remote and host", p, "share"], ["remote and host", p, "unshare"]]),
    ...["before", "after-commit", "pushed", "while the copy is removed", "fast-forward", "lines"].map((p) => ["remote, no host", p, "publish"]),
    ...["after-commit", "pushed", "cleanup", "during the upload"].map((p) => ["no remote", p, "share"]),
    ...["while the copy is removed", "deployed"].map((p) => ["no remote", p, "unshare"]),
    ["remote and host", "fast-forward", "share", "half-updated"], // stopped inside git's own fast-forward
    ["remote and host", "deployed", "share", "offline"],
  ];

  async function stopped([shape, point, command, more]) {
    const has = SHAPES[shape];
    const store = has.host ? host.store() : makeStore({ ...CONFIG, baseUrl: undefined, host: undefined });
    const src = makeSrc();
    src.page("plan.html", "Plan", "p");
    const env = has.host ? H : {};
    const go = async (...args) => { const r = await runAsync(store, args, { cwd: src.dir, env }); assert.strictEqual(r.status, 0, "forge " + args.join(" ") + ": " + r.all); return r; };
    const truth = has.remote ? path.join(tmp("bare"), "store.git") : store; // where "saved" is decided
    if (has.remote) {
      git(store, ["clone", "-q", "--bare", store, truth]);
      git(store, ["remote", "add", "origin", truth]);
      git(store, ["fetch", "-q"]);
      git(store, ["branch", "-q", "-u", "origin/main"]);
    }
    if (command !== "publish") await go("publish", "plan.html");
    if (command === "unshare") await go("share", "plan");
    const [extra, sign] = at(point);
    const s = start(store, command === "publish" ? ["publish", "plan.html"] : [command, "plan"], { cwd: src.dir, env: { ...env, ...extra, COPY_REMOVED: path.join(src.dir, "removed") } });
    if (sign) await s.waitFor(sign);
    else for (const t = Date.now(); !fs.existsSync(path.join(src.dir, "removed")); await new Promise((ok) => setTimeout(ok, 20))) if (Date.now() - t > 20000) throw new Error("the copy was never removed");
    s.c.kill("SIGTERM");
    await new Promise((ok) => s.c.once("exit", ok));
    const saved = git(truth, ["log", "-1", "--format=%s", "HEAD"]).startsWith(command + ": plan");
    assert.strictEqual(saved, !["before", "after-commit"].includes(point), "saved or not, as the stop point says");
    if (more === "half-updated") fs.writeFileSync(path.join(store, ".git", "index.lock"), "");
    if (more === "offline") fs.renameSync(truth, truth + ".away");

    let r = await runAsync(store, ["recover"], { env });
    if (more === "offline") {
      assert.strictEqual(r.status, 4, r.all);
      assert.ok(/not known/.test(r.err) && !/not saved|nothing was saved/.test(r.all), r.all);
      fs.renameSync(truth + ".away", truth);
      r = await runAsync(store, ["recover"], { env });
    }
    assert.strictEqual(r.status, more === "half-updated" ? 1 : 0, "forge recover: " + r.all);
    if (saved) assert.ok(!/not saved|nothing was saved/.test(r.all), "recover says it was not saved: " + r.all);
    else if (point === "after-commit") assert.match(r.out, /was not saved/);
    // The forge commands it prints, in order; what forge recover --set-aside prints is followed in turn.
    const printed = (x) => [...x.all.matchAll(/forge (recover --set-aside|sync|list|deploy)\b/g)].map((m) => m[1]);
    const steps = printed(r);
    const ran = [];
    while (steps.length) {
      const step = steps.shift();
      const done = await go(...step.split(" "));
      ran.push(step);
      if (step.startsWith("recover")) steps.splice(0, steps.length, ...printed(done));
    }
    const d = (m) => Object.values(JSON.parse(m).deliverables).map((x) => x.visibility);
    const really = d(git(truth, ["show", "HEAD:manifest.json"]));
    const did = " (after forge recover, then: " + (ran.join(", ") || "nothing") + ")";
    assert.deepStrictEqual(d(fs.readFileSync(path.join(store, "manifest.json"), "utf8")), really, "this machine's copy and the store's remote" + did);
    const list = (await go("list")).out;
    if (really.length) assert.ok(list.includes("plan  (" + really[0] + ")"), "forge list" + did + ": " + list);
    if (has.host) assert.strictEqual(host.get(store, "/d/" + manifest(store).deliverables.plan.slug + "/").status, really[0] === "shared" ? 200 : 404, "the page's public link" + did);
    // The change is listed, and with a link site what undoes a share that should not have gone through.
    if (saved && more !== "half-updated") assert.ok(r.out.includes(command + ": plan") && (!has.host || r.out.includes("forge unshare")), "the saved change is listed: " + r.out);
  }

  await check("stopped anywhere, on any kind of store: forge recover never calls a saved change not saved, every command it prints works, and after them the store's remote, forge list and the link site agree (" + ROWS.length + " stops)", async () => {
    try {
      const failed = [];
      const left = [...ROWS];
      await Promise.all(Array.from({ length: 8 }, async () => {
        for (let row; (row = left.shift());) try { await stopped(row); } catch (e) { failed.push(row.join(", ") + ": " + e.message.split("\n").slice(0, 4).join("\n    ")); }
      }));
      assert.ok(!failed.length, failed.length + " stops failed\n  " + failed.sort().join("\n  "));
    } finally { host.stop(); }
  });

  await check("a stop signal that arrives while the writer is being started still reaches it", async () => {
    const store = makeStore();
    const src = makeSrc();
    src.page("plan.html", "Plan", "p");
    const before = identity(store);
    // Loaded into forge first: the signal comes at the very moment perl has been started.
    const hook = path.join(tmp("hook"), "hook.js");
    fs.writeFileSync(hook, "const cp = require('node:child_process'); const spawn = cp.spawn; cp.spawn = (...a) => { const c = spawn(...a); if (a[0] === 'perl') { console.error('writer: ' + c.pid); process.kill(process.pid, 'SIGTERM'); } return c; };\n");
    const a = start(store, ["publish", "plan.html"], { cwd: src.dir, env: { NODE_OPTIONS: "--require " + hook } });
    const ended = await new Promise((ok) => a.c.once("exit", (code, signal) => ok(signal)));
    const r = await a.closed;
    const writer = Number(/^writer: (\d+)$/m.exec(r.err)[1]);
    assert.strictEqual(ended, "SIGTERM");
    assert.ok(!alive(writer), "the writer ended first");
    assert.deepStrictEqual(identity(store), before);
  });

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
