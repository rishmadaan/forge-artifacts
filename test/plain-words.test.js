// Runnable test: node test/plain-words.test.js
// What a person who types a little and reads the answer gets: a short screen
// for the command alone, two lines for a wrong command, and messages that say
// where a file is, never offer what the guide says to leave out, and never
// claim a link site was checked when there is none.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { check, done, run, runAsync, git, makeStore, makeSrc, manifest, treeState, tmp, env, ENGINE, CONFIG } = require("./helpers.js");
const { startFakeHost } = require("./fakehost.js");

const GUIDE = path.join(ENGINE, "SETUP.md");
const NOTE = "  (a file on this computer: it opens here only, and is not a link to send)";
const lines = (s) => s.trimEnd().split("\n");
// A store with no host and no address of its own, as forge init makes it.
const fresh = () => {
  const store = path.join(tmp("fresh"), "store");
  const r = run(store, ["init", store]);
  assert.strictEqual(r.status, 0, r.all);
  return store;
};
// Every mention of SETUP.md in a text is the guide's full path.
const pathsOnly = (text) => assert.ok(text.includes(GUIDE) && !text.split(GUIDE).join("").includes("SETUP.md"), "SETUP.md without its full path:\n" + text);

(async () => {
  const host = await startFakeHost();

  await check("the command alone, -help and help -help print one short screen, under the installed name, with the guide's full path, and make nothing; --help stays the full text", () => {
    const none = path.join(tmp("none"), "x");
    for (const name of ["forge", "forgee"]) {
      const e = { env: { FORGE_INVOKED_AS: name } };
      const r = run(none, [], e);
      assert.deepStrictEqual([r.status, r.err], [0, ""], r.all);
      assert.ok(lines(r.out).length <= 12 && lines(r.out).every((l) => l.length <= 80 || l.includes(GUIDE)), "one short screen, in an 80-column window:\n" + r.out);
      pathsOnly(r.out);
      assert.ok(fs.existsSync(GUIDE) && fs.readFileSync(GUIDE, "utf8").includes("\n## 5. Pick a host"), "the guide and its step 5 exist");
      const shown = [...r.out.matchAll(/^ {2}(\S+) (\S+)/gm)];
      assert.deepStrictEqual(shown.map((m) => m[2]), ["init", "publish", "open", "list", "share", "unshare"]);
      assert.ok(shown.every((m) => m[1] === name) && r.out.includes(name + " --help") && r.out.includes(name + " help <command>"), r.out);
      for (const a of [["-help"], ["help", "-help"]]) assert.strictEqual(run(none, a, e).out, r.out, a.join(" "));
      assert.match(run(none, ["--help"], e).out, new RegExp("^usage: " + name + " <command> \\[args\\]\\n[\\s\\S]*Exit codes of the commands that write the store"));
    }
    assert.ok(!fs.existsSync(none), "no store is made");
  });

  await check("an unknown command gets two lines, with or without help; delete, remove, rm and unpublish say there is no delete and name unshare", () => {
    const x = tmp("x");
    for (const a of [["frob"], ["help", "frob"], ["frob", "--help"]]) {
      const r = run(x, a);
      assert.deepStrictEqual([r.status, r.out, r.err], [1, "", "unknown command: frob\nTo see the commands: forge     Every command and rule: forge --help\n"], a.join(" "));
    }
    for (const c of ["delete", "remove", "rm", "unpublish"]) {
      for (const a of [[c, "report"], ["help", c]]) {
        const r = run(x, a);
        assert.deepStrictEqual([r.status, r.out, r.err], [1, "", "unknown command: " + c + "\nForge has no delete. To take a page off your link site: forge unshare <name>. Saved versions stay in your store.\n"], a.join(" "));
      }
    }
  });

  await check("publish and open say under a private: line that is a file address that it is not a link to send; a store served at an address does not", () => {
    const src = makeSrc();
    src.page("plan.html", "Plan", "p");
    // No browser can start: PATH holds one empty folder, so there is no opener to find (and WSL is hidden).
    const shut = { env: { PATH: tmp("nopath"), WSL_DISTRO_NAME: "", FORGE_TEST_PROC: tmp("noproc") } };
    const store = fresh();
    const served = makeStore(CONFIG);
    for (const s of [store, served]) {
      const p = run(s, ["publish", "plan.html"], { cwd: src.dir });
      assert.strictEqual(p.status, 0, p.all);
      const o = process.platform === "linux" ? run(s, ["open", "plan"], shut) : null;
      if (o) assert.ok(o.status === 1 && o.err.includes("could not open a browser (xdg-open: ENOENT)"), "no opener was found: " + o.all);
      for (const r of o ? [p, o] : [p]) {
        const l = lines(r.out);
        const at = l.findIndex((x) => x.startsWith("private: "));
        assert.ok(at >= 0, r.all);
        assert.strictEqual(l[at].startsWith("private: file:"), s === store, r.out);
        assert.strictEqual(l[at + 1] === NOTE, s === store, r.out);
        assert.strictEqual(r.out.includes("not a link to send"), s === store, r.out);
      }
    }
  });

  await check("unshare of a whole page with no host ends well, changes nothing and claims no check of a link site; an unknown name and one version still refuse", () => {
    const store = fresh();
    const src = makeSrc();
    for (const t of ["one", "two"]) {
      src.page("plan.html", "Plan", t);
      assert.strictEqual(run(store, ["publish", "plan.html"], { cwd: src.dir }).status, 0);
    }
    const state = () => ({ head: git(store, ["rev-parse", "HEAD"]), tree: treeState(store) });
    const before = state();
    const r = run(store, ["unshare", "plan"]);
    assert.deepStrictEqual([r.status, r.err], [0, ""], r.all);
    const l = lines(r.out);
    assert.strictEqual(l[0], "plan is private: nothing to take down");
    assert.ok(l.length === 2 && l[1].startsWith("private: file:") && l[1].includes(manifest(store).deliverables.plan.slug), r.out);
    assert.ok(!/link site|confirmed|taken down/.test(r.out), "no claim about a link site: " + r.out);
    const no = run(store, ["unshare", "nope"]);
    assert.ok(no.status === 1 && /nope/.test(no.err) && !/no host/.test(no.err), no.all);
    const one = run(store, ["unshare", "plan", "--version", "1"]);
    assert.ok(one.status === 1 && one.err.startsWith("refusing: this store has no host yet"), one.all);
    assert.deepStrictEqual(state(), before);
  });

  await check("every message that sends a person to SETUP.md gives its full path and step, and the no-host refusal leaves out --token-name", () => {
    const made = run(path.join(tmp("made"), "store"), ["init"], { env: { FORGE_WORKSPACE: path.join(tmp("made"), "store"), HOME: tmp("home") } });
    assert.strictEqual(made.status, 0, made.all);
    const store = fresh();
    const src = makeSrc();
    src.page("plan.html", "Plan", "p");
    const said = [made.out, run(store, ["publish", "plan.html"], { cwd: src.dir }).out, run(store, ["list"]).out];
    for (const a of [["share", "plan"], ["unshare", "plan", "--version", "1"], ["deploy"]]) {
      const r = run(store, a);
      assert.strictEqual(r.status, 1, r.all);
      assert.ok(!r.err.includes("--token-name"), r.err);
      assert.ok(r.err.includes("Use a new, empty project: an upload replaces what the project serves."), "the ready-made host line comes with the warning: " + r.err);
      said.push(r.err);
    }
    for (const t of said) {
      pathsOnly(t);
      assert.ok(t.includes(GUIDE + ", step 5"), t);
    }
  });

  await check("an upload says it is the link site that goes up and that private pages never do, and that is so; a failed one names the project and the guide", async () => {
    const store = host.store();
    const project = host.projectOf(store);
    const src = makeSrc();
    for (const n of ["open", "secret"]) {
      src.page(n + ".html", n, n);
      assert.strictEqual((await runAsync(store, ["publish", n + ".html"], { cwd: src.dir, env: host.env() })).status, 0);
    }
    const r = await runAsync(store, ["share", "open"], { env: host.env() });
    assert.strictEqual(r.status, 0, r.all);
    const m = /^uploading the link site \((\d+) files\) to Cloudflare Pages project (\S+); private pages are never uploaded \.\.\.$/m.exec(r.err);
    assert.ok(m && m[2] === project, r.err);
    const d = manifest(store).deliverables;
    const up = host.uploads(store).pop().files;
    assert.ok(up.some((f) => f.includes(d.open.slug)) && !up.some((f) => f.includes(d.secret.slug)), up.join(" "));
    host.mode(store, "fail-before");
    const bad = await runAsync(store, ["unshare", "open"], { env: host.env() });
    assert.strictEqual(bad.status, 3, bad.all);
    assert.ok(bad.err.includes("the project " + project + " (what each host needs: " + GUIDE + ", step 5)"), bad.err);
  });

  await check("the installer ends with the next step under the name it installed; --check does not say it", () => {
    for (const name of ["forge", "forgee"]) {
      const home = tmp("home");
      const e = env("x", { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, ".config"), FORGE_TEST_USER_PATH: path.join(home, "user-path.txt") });
      delete e.FORGE_WORKSPACE;
      const install = (...a) => spawnSync(process.execPath, [path.join(ENGINE, "bin", "install"), ...a], { env: e, encoding: "utf8" });
      const r = install("--command", name);
      assert.strictEqual(r.status, 0, r.stdout + r.stderr);
      assert.strictEqual(lines(r.stdout).pop(), "Forge is installed as " + name + ". Next: " + name + " init (skip it if you already have a store), then " + name + " publish <file.html>");
      assert.ok(!install("--check").stdout.includes("Next:"));
    }
  });

  host.stop();
  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
