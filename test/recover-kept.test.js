// Runnable test: node test/recover-kept.test.js
// forge recover keeps a temporary copy of the store whose change it cannot
// check (the store's remote cannot be reached), and its later sweep of
// temporary folders git no longer lists never takes that kept one for a stray
// and removes it. On Windows git names the folder in another form than the OS
// temp folder does (C:/Users/... against C:\Users\RUNNER~1\...), so the
// folders are compared by real path.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { check, done, run, start, git, twoMachines, makeSrc } = require("./helpers.js");

const worktrees = (store) => git(store, ["worktree", "list", "--porcelain"]).split("\n").filter((l) => l.startsWith("worktree ")).map((l) => l.slice(9)).filter((p) => path.basename(path.dirname(p)).startsWith("forge-wt-"));

(async () => {
  await check("an interrupted change recover cannot check is kept, folder and all, through the stray sweep; once the remote answers, recover removes it", async () => {
    const { a, bare } = twoMachines();
    const src = makeSrc();
    src.page("plan.html", "Plan", "p");
    const p = start(a, ["publish", "plan.html"], { cwd: src.dir, env: { FORGE_TEST_PAUSE: "after-commit:8000" } });
    await p.waitFor(/forge-test: paused at after-commit/);
    process.kill(p.holder(), "SIGKILL");
    await p.closed;
    const left = worktrees(a);
    assert.strictEqual(left.length, 1, "one temporary copy left");
    const folder = path.dirname(left[0]);
    assert.ok(fs.existsSync(folder), folder);
    const away = bare + ".away";
    fs.renameSync(bare, away);
    let r = run(a, ["recover"]);
    assert.strictEqual(r.status, 4, r.all);
    assert.match(r.out, /^kept a temporary copy of the store from an interrupted forge command \(commit [0-9a-f]{12}: publish: plan v1 \(private\)\)/m, r.all);
    assert.ok(!/removed a temporary folder/.test(r.out), "the kept folder was swept as a stray:\n" + r.out);
    assert.ok(fs.existsSync(path.join(folder, "store", "manifest.json")), "the kept copy is still there, whole");
    assert.deepStrictEqual(worktrees(a).length, 1, "git still lists it");
    fs.renameSync(away, bare);
    r = run(a, ["recover"]);
    assert.strictEqual(r.status, 0, r.all);
    assert.match(r.out, /^removed a temporary copy of the store from an interrupted forge command: its change \(commit [0-9a-f]{12}: publish: plan v1 \(private\)\) was not saved; run the interrupted command again/m, r.all);
    assert.ok(!fs.existsSync(folder), "removed once checked");
  });

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
