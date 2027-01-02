// Runnable test: node test/recover-kept.test.js
// forge recover keeps a temporary copy of the store whose change it cannot
// check (the store's remote cannot be reached), and its later sweep of
// temporary folders git no longer lists never takes that kept one for a stray
// and removes it. On Windows git names the folder in another form than the OS
// temp folder does (C:/Users/... against C:\Users\RUNNER~1\...), so the
// folders are compared by real path. Under a temporary folder whose name holds
// a letter outside ASCII the same holds: git lists a worktree's path as it is
// (it quotes only a lock's reason), so forge reads the real folder.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { check, done, run, start, git, twoMachines, makeSrc, tmp, tempEnv, treeState, GIT_ENV } = require("./helpers.js");

// lib/git.js read in this process, with git's settings as the children get them (no global config).
Object.assign(process.env, { GIT_CONFIG_GLOBAL: GIT_ENV.GIT_CONFIG_GLOBAL, GIT_CONFIG_NOSYSTEM: "1" });
const g = require("../lib/git.js");
process.env.FORGE_INVOKED_AS = "forge"; // the command's name in what closing() prints
const closing = require("../lib/recover.js");
const { PS } = require("../lib/command.js");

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
    assert.match(r.out, /^removed a temporary copy of the store from an interrupted forge command: its change was not saved \(commit [0-9a-f]{12}: publish: plan v1 \(private\)\)/m, r.all);
    assert.ok(!fs.existsSync(folder), "removed once checked");
  });

  await check("under a temporary folder named with a letter outside ASCII, an interrupted change recover cannot check is kept, its commit and files whole; git's listing names the real folder", async () => {
    const { a, bare } = twoMachines();
    const temp = path.join(tmp("temp"), "Zo\u00eb tmp");
    fs.mkdirSync(temp);
    const where = tempEnv(temp);
    const src = makeSrc();
    src.page("plan.html", "Plan", "p");
    const p = start(a, ["publish", "plan.html"], { cwd: src.dir, env: { ...where, FORGE_TEST_PAUSE: "after-commit:8000" } });
    await p.waitFor(/forge-test: paused at after-commit/);
    process.kill(p.holder(), "SIGKILL");
    await p.closed;
    const left = g.leftoverWorktrees(a);
    assert.strictEqual(left.length, 1, JSON.stringify(left));
    const folder = path.dirname(left[0].path);
    // native: Windows' short folder names (RUNNER~1) resolved too.
    assert.ok(fs.existsSync(folder) && fs.realpathSync.native(path.dirname(folder)) === fs.realpathSync.native(temp), "git's listing, as read, names the real folder: " + left[0].path);
    const commit = left[0].head;
    const files = treeState(left[0].path);
    assert.ok(files["manifest.json"], "the interrupted copy holds the store");
    const away = bare + ".away";
    fs.renameSync(bare, away);
    const r = run(a, ["recover"], { env: where });
    fs.renameSync(away, bare);
    assert.strictEqual(r.status, 4, r.all);
    assert.ok(r.out.includes("kept a temporary copy of the store from an interrupted forge command (commit " + commit.slice(0, 12) + ": publish: plan v1 (private))"), r.all);
    assert.ok(!/removed a temporary folder/.test(r.out), "the kept folder was swept as a stray:\n" + r.out);
    assert.strictEqual(git(left[0].path, ["rev-parse", "HEAD"]), commit, "the interrupted commit is still there");
    assert.deepStrictEqual(treeState(left[0].path), files, "and its files, byte for byte");
  });

  await check("the closing words, state by state: a step is named only where it works, and a state it can not get past is said instead", () => {
    const now = Date.UTC(2027, 0, 2, 14, 31);
    const saved = [{ at: Date.UTC(2027, 0, 2, 14, 20), subject: "unshare: plan (whole document)" }];
    const fine = { trouble: null, base: null, remote: true, saved, behind: false, config: null, host: true, now };
    const LIST = ["the last changes saved in the store, newest first (it is now 2027-01-02 14:31 UTC):", "  2027-01-02 14:20 UTC  unshare: plan (whole document)"];
    const THERE = "If yours is there, with the time you ran it, it was saved. ";
    const AGAIN = "If yours is not there and you still want it, run it again.";
    const STOP = "If it was a share you meant to stop, do neither: run forge unshare <name>.";
    const ONLINE = " Until the deploy succeeds, a page you took down may still be public.";
    const SITE = " Until then the link site may not show the store.";
    const mend = (how) => "config.json at commit x is not usable:\n  why\nMend config.json" + how + ", then run forge recover again. Until then the link site may not show the store.";
    const bad = { config: "config.json at commit x is not usable:\n  why", host: false };
    for (const [what, state, want] of [
      ["level, host", {}, { code: 0, out: [...LIST, THERE + "Finish with: forge deploy." + ONLINE, AGAIN, STOP], err: null }],
      ["behind, host", { behind: true }, { code: 0, out: [...LIST, THERE + "Finish with: forge sync, then forge deploy." + ONLINE, AGAIN, STOP], err: null }],
      ["level, no host", { host: false }, { code: 0, out: [...LIST, THERE + "This copy is level with the store, and the store has no host to deploy to.", AGAIN], err: null }],
      ["behind, no host", { host: false, behind: true }, { code: 0, out: [...LIST, THERE + "Finish with: forge sync.", AGAIN], err: null }],
      ["ahead, apart, half-updated or hand edits", { trouble: "the gate's words" }, { code: 1, out: [], err: "the gate's words" }],
      ["a copy in trouble, offline too", { trouble: "the gate's words", base: { kind: "unreachable", err: "git" } }, { code: 1, out: [], err: "the gate's words" }],
      ["config.json unreadable", bad, { code: 1, out: LIST, err: mend(", commit and push it") }],
      ["config.json unreadable, no remote", { ...bad, remote: false }, { code: 1, out: LIST, err: mend(" and commit it") }],
      ["config.json unreadable, behind", { ...bad, behind: true }, { code: 1, out: LIST, err: mend(" on the machine that pushed it, commit and push it") }],
      ["this copy does not load, level", { loads: "store x is not usable:\n  why" }, { code: 1, out: LIST, err: "store x is not usable:\n  why\nMend what that names, commit and push it, then run forge recover again." + SITE }],
      ["this copy does not load, level, no remote", { loads: "store x is not usable:\n  why", remote: false }, { code: 1, out: LIST, err: "store x is not usable:\n  why\nMend what that names and commit it, then run forge recover again." + SITE }],
      ["this copy does not load, behind", { loads: "store x is not usable:\n  why", behind: true, root: "/a b" }, { code: 1, out: LIST, err: "store x is not usable:\n  why\nThis copy is behind the store, so it may only be old. Bring it level, then run forge recover again" + PS + ":\n  git -C '/a b' pull --ff-only\n" + SITE.trim() }],
      ["neither config.json at the store's head nor this copy can be read", { ...bad, loads: "not said" }, { code: 1, out: LIST, err: mend(", commit and push it") }],
      ["remote unreachable", { base: { kind: "unreachable", message: "refusing", err: "git's\nwords" } }, { code: 4, out: [], err: "not known what was saved: the store's remote could not be reached. Run forge recover again when online.\n  git's\n  words" }],
      ["no upstream branch", { base: { kind: "diverged", message: "the error's words" } }, { code: 1, out: [], err: "the error's words" }],
    ]) assert.deepStrictEqual(closing({ ...fine, ...state }), want, what);
  });

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
