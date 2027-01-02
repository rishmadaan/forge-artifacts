// Outcome rules: what a command reports comes from one outcome record (saved,
// site, local), each fact read from durable state, never from which call threw.
// Through the real launch command, against a fake link site (test/fakehost.js)
// or a dry run. Each check states a must-never over every route.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { check, suite, run, git, makeSrc, twoMachines, identity, worktrees, wrapped, pausedAt, publishPage, manifest, treeState } = require("./helpers.js");
const { startFakeHost } = require("./fakehost.js");

const NOTHING_CHANGED = /nothing (was )?changed/i;

suite(async () => {
  const host = await startFakeHost();
  const H = host.env();

  await check("the remote becomes unreachable after the upload: exit 3, no public line, no current record", async () => {
    const { a, bare } = twoMachines(() => host.store());
    publishPage(a, "plan", { env: H });
    const s = await pausedAt("deployed", a, ["share", "plan"], { env: H });
    fs.renameSync(bare, bare + ".away");
    const r = await s.finish();
    fs.renameSync(bare + ".away", bare);
    assert.strictEqual(r.status, 3, r.all);
    assert.ok(!/^public: /m.test(r.out), "no public line: " + r.out);
    assert.match(r.out, /^private: /m);
    assert.notStrictEqual(JSON.parse(run(a, ["list", "--json"], { env: H }).out).linkSite.state, "current");
  });

  await check("an ignored hand-made file at a path the other machine publishes keeps its bytes, and the path is named", () => {
    const { a, b } = twoMachines();
    const { src, slug } = publishPage(b, "plan");
    const rel = "private/d/" + slug + "/index.html";
    fs.mkdirSync(path.join(a, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(a, rel), "HAND-MADE BYTES");
    fs.appendFileSync(path.join(a, ".git", "info", "exclude"), "private/d/" + slug + "/\n");
    const s = run(a, ["sync"]);
    assert.notStrictEqual(s.status, 0, s.all);
    assert.ok(s.all.includes(rel), "sync names the path: " + s.all);
    assert.strictEqual(fs.readFileSync(path.join(a, rel), "utf8"), "HAND-MADE BYTES");
    src.page("other.html", "Other", "o");
    const w = run(a, ["publish", "other.html"], { cwd: src.dir });
    assert.ok(w.all.includes(rel), "a write names the path: " + w.all);
    assert.strictEqual(fs.readFileSync(path.join(a, rel), "utf8"), "HAND-MADE BYTES");
    assert.ok(!NOTHING_CHANGED.test(w.all), w.all);
  });

  await check("a take-down killed after the push: recover says saved, the second run exits 0, the last upload lacks the page, one take-down commit", async () => {
    const { a, bare } = twoMachines(() => host.store());
    const { slug } = publishPage(a, "plan", { env: H, share: true });
    const p = await pausedAt("pushed", a, ["unshare", "plan"], { env: H });
    process.kill(p.holder(), "SIGKILL");
    await p.finish();
    const rec = run(a, ["recover"], { env: H });
    assert.strictEqual(rec.status, 0, rec.all);
    assert.match(rec.out, /its change was saved \(commit [0-9a-f]{12}: unshare: plan \(whole document\)\)\n(.|\n)*Finish with: forge sync, then forge deploy\./);
    assert.deepStrictEqual(worktrees(a), []);
    const again = run(a, ["unshare", "plan"], { env: H });
    assert.strictEqual(again.status, 0, again.all);
    assert.match(again.out, /plan was already private; it is off the link site/);
    assert.ok(!host.uploads(a).pop().files.some((f) => f.includes(slug)), "the last upload lacks the page");
    assert.strictEqual(git(bare, ["log", "--format=%s"]).split("\n").filter((l) => l.startsWith("unshare: plan")).length, 1, "one take-down commit");
  });

  await check("the source moves away after the push: the publish still exits 0 with its result lines", async () => {
    const store = host.store();
    const src = makeSrc("plan");
    const s = await pausedAt("deployed", store, ["publish", "plan.html"], { cwd: src.dir, env: H });
    fs.rmSync(path.join(src.dir, "plan.html"));
    const r = await s.finish();
    assert.strictEqual(r.status, 0, r.all);
    assert.match(r.out, /^published plan v1 \(private\)$/m);
  });

  await check("rule: a failure at any step after the push never exits 1 and never says nothing changed", () => {
    for (const point of ["pushed", "fast-forward", "deployed", "lines"]) {
      const { a, bare } = twoMachines(() => host.store());
      const src = makeSrc("plan");
      assert.strictEqual(run(a, ["publish", "plan.html"], { cwd: src.dir, env: H }).status, 0);
      const r = run(a, ["share", "plan"], { env: { ...H, FORGE_TEST_THROW: point } });
      assert.strictEqual(r.status, 3, point + ": " + r.all);
      assert.ok(!NOTHING_CHANGED.test(r.all), point + ": " + r.all);
      // Inside the deploy a failure is the link site not confirmed; elsewhere a later step.
      assert.match(r.err, new RegExp((point === "deployed" ? "the link site is not confirmed" : "a later step failed") + ": forge-test: injected failure at " + point), point);
      assert.match(r.out, /^private: /m, point);
      // Reported where it happened, through report() (it names the commit), not
      // only by the top handler's last-resort catch.
      assert.match(r.err, /\(saved and pushed, commit [0-9a-f]{12}\)/, point + ": " + r.err);
      assert.strictEqual(JSON.parse(git(bare, ["show", "HEAD:manifest.json"])).deliverables.plan.visibility, "shared", point + ": saved");
    }
  });

  await check.notOnWindows("its git stand-in is a shell script", "the push lands but reports failure: with fetch failing exit 4 (not known), with fetch working it is saved", () => {
    for (const failFetch of [true, false]) {
      const { a, bare } = twoMachines();
      const src = makeSrc("plan");
      const env = wrapped({ WRAP_LOSE_ANSWER: "1", WRAP_FETCH_FAIL: failFetch ? "1" : "" });
      const r = run(a, ["publish", "plan.html"], { cwd: src.dir, env });
      assert.ok(fs.existsSync(env.WRAP_FLAG), "the push ran");
      assert.ok(git(bare, ["log", "--format=%s"]).includes("publish: plan v1"), "the remote really has it");
      assert.ok(!NOTHING_CHANGED.test(r.all), failFetch + ": " + r.all);
      if (failFetch) {
        assert.strictEqual(r.status, 4, r.all);
        assert.match(r.err, /^NOT KNOWN whether the change was saved: /m);
        assert.strictEqual(r.err.match(/(not known|could not confirm) whether/gi).length, 1, "said once: " + r.err);
        assert.match(r.err, /When online, run forge sync, then forge list: if the change is there, run forge deploy to finish; if it is not, run the same command again\./);
        assert.strictEqual(r.out, "");
      } else {
        assert.strictEqual(r.status, 0, r.all);
        assert.match(r.out, /^published plan v1 \(private\)$/m);
      }
    }
  });

  await check("a copy left half-updated with .git/index.lock: recover names it, not as hand edits, and touches nothing", () => {
    const { a, b } = twoMachines();
    const { src } = publishPage(b, "plan");
    git(a, ["fetch", "-q"]);
    const up = git(a, ["rev-parse", "@{u}"]);
    // What an interrupted fast-forward leaves: some incoming files written, the index lock still there.
    fs.writeFileSync(path.join(a, "manifest.json"), git(a, ["show", "@{u}:manifest.json"]) + "\n");
    const lockFile = path.join(a, ".git", "index.lock");
    fs.writeFileSync(lockFile, "");
    const before = identity(a);
    for (const args of [["recover"], ["publish", "plan.html"]]) {
      const r = run(a, args, { cwd: src.dir });
      assert.strictEqual(r.status, 1, r.all);
      assert.match(r.all, /a forge command was stopped while updating this machine's copy/);
      assert.match(r.all, new RegExp("safe on the store's remote at commit " + up.slice(0, 12)));
      assert.match(r.all, /will not repair it by guessing/);
      assert.ok(!/hand edit/i.test(r.all), r.all);
      assert.deepStrictEqual(identity(a), before, "nothing touched");
      assert.ok(fs.existsSync(lockFile));
    }
  });

  await check("a private publish with the link site unreadable prints its private link, says saved, and uploads nothing", () => {
    const store = host.store();
    const src = makeSrc();
    // The store's first publish creates the public master index; this check is about the next one.
    src.page("first.html", "First", "f");
    assert.strictEqual(run(store, ["publish", "first.html"], { cwd: src.dir, env: H }).status, 0);
    const n = host.uploads(store).length;
    host.mode(store, "readback-fail");
    src.page("plan.html", "Plan", "p");
    const r = run(store, ["publish", "plan.html"], { cwd: src.dir, env: H });
    host.mode(store, null);
    assert.strictEqual(r.status, 3, r.all);
    assert.match(r.out, /^published plan v1 \(private\)$/m);
    assert.match(r.out, /^private: http/m);
    assert.match(r.err, /saved; its private link works: http/);
    assert.strictEqual(host.uploads(store).length, n, "no upload");
  });

  await check("a link site with no marker yet (HTTP 404, never deployed) is levelled by a private publish: exit 0", () => {
    const store = host.store();
    const src = makeSrc("first");
    assert.strictEqual(run(store, ["publish", "first.html"], { cwd: src.dir }).status, 0, "saved with deploys off");
    src.page("plan.html", "Plan", "p");
    const r = run(store, ["publish", "plan.html"], { cwd: src.dir, env: H });
    assert.strictEqual(r.status, 0, r.all);
    assert.strictEqual(host.uploads(store).length, 1);
    assert.strictEqual(host.marker(store).tree, git(store, ["rev-parse", "HEAD:public"]));
  });

  await check("a store whose page list is over 1 MiB: publish, share, rename and unshare finish with exit 0 and their normal result lines", () => {
    const store = host.store();
    const src = makeSrc("other");
    publishPage(store, "plan", { env: H });
    // Share records are the one list a real store grows with no file behind each entry.
    const m = manifest(store);
    for (let i = 0; i < 4000; i++) m.deliverables.plan.shared.push({ date: "2026-01-01", note: "sent to a reader, number " + i + " " + "x".repeat(200), latestAtShare: 1 });
    fs.writeFileSync(path.join(store, "manifest.json"), JSON.stringify(m, null, 2) + "\n");
    git(store, ["commit", "-qam", "a long history"]);
    assert.ok(Number(git(store, ["cat-file", "-s", "HEAD:manifest.json"])) > 1024 * 1024, "the committed page list is over 1 MiB");
    for (const [args, line] of [
      [["publish", "other.html"], /^published other v1 \(private\)\nprivate: /],
      [["share", "other"], /^shared other \(latest v1\)\npublic: .*\nprivate: /],
      [["rename", "other", "another"], /^renamed other to another\nprivate: .*\npublic: /],
      [["unshare", "another"], /^taken down: another \(whole document\); it is off the link site\nold link: .* returns not found, checked from this computer\nsaved copies: .*\nprivate: /],
    ]) {
      const r = run(store, args, { cwd: src.dir, env: H });
      assert.strictEqual(r.status, 0, args[0] + " (the first lines): " + r.all.slice(0, 600));
      assert.match(r.out, line, args[0]);
    }
  });

  await check("words: derived-name refusal says SHARED and names both files, and the new-page command it prints makes a private page, the shared one untouched; share's done line; UTC times", () => {
    const store = host.store();
    const a = makeSrc();
    const b = makeSrc();
    a.page("plan.html", "Plan", "p");
    b.page("plan.html", "Plan B", "q");
    assert.strictEqual(run(store, ["publish", "plan.html"], { cwd: a.dir, env: H }).status, 0);
    host.mode(store, "readback-fail");
    const s = run(store, ["share", "plan"], { env: H });
    host.mode(store, null);
    assert.match(s.err, /done: share: plan \(latest v1\)/);
    assert.ok(!/now public/.test(s.all), s.all);
    assert.strictEqual(run(store, ["deploy"], { env: H }).status, 0);
    assert.match(run(store, ["list"], { env: H }).out, /link site: current.* UTC\)/);
    const key = (src) => require("../lib/core.js").toSourceKey(path.join(src.dir, "plan.html"));
    const { slug } = manifest(store).deliverables.plan;
    const pub = path.join(store, "public", "d", slug);
    const before = treeState(pub);
    const whole = identity(store);
    const d = run(store, ["publish", "plan.html"], { cwd: b.dir, env: H });
    assert.deepStrictEqual([d.status, d.out], [1, ""], d.all);
    assert.deepStrictEqual(identity(store), whole, "the refusal changed nothing in the store");
    assert.ok(d.err.includes("refusing: the name plan already belongs to a SHARED page (on the public link site) published from a different file: " + key(a)), d.err);
    assert.ok(d.err.includes('"plan is public at ' + host.baseUrl(host.projectOf(store)) + "/d/" + slug + "/, made from " + key(a) + "; replace it with " + key(b) + '?"'), d.err);
    // The way out it prints, run as printed but for the name to fill in (each word is plain or in single quotes, in every shell).
    const line = (d.err.match(/^ {2}forge (publish .* --name '<new-name>')$/m) || [])[1] || "";
    const n = run(store, line.replace("<new-name>", "plan-b").split(" ").map((w) => w.replace(/^'(.*)'$/, "$1")), { cwd: b.dir, env: H });
    assert.strictEqual(n.status, 0, n.all);
    assert.match(n.out, /^published plan-b v1 \(private\)$/m);
    const m = manifest(store).deliverables;
    assert.deepStrictEqual([m["plan-b"].visibility, m.plan.visibility, m.plan.versions.length], ["private", "shared", 1]);
    assert.ok(!fs.existsSync(path.join(store, "public", "d", m["plan-b"].slug)), "the new page has nothing in public/");
    assert.deepStrictEqual(treeState(pub), before, "the shared page's public files are as they were");
  });

  host.stop();
});
