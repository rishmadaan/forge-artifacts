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
const { check, done, tmp, runAsync, git, makeStore, makeSrc, manifest, treeState, start, skipFile } = require("./helpers.js");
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
      assert.match(r.out, /\(commit [0-9a-f]{12}: share: plan \(latest v1\)\) was not saved; run the interrupted command again/, sig + ": " + r.all);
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

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
