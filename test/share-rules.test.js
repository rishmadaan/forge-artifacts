// Runnable test: node test/share-rules.test.js
// What forge share may put on the link site, as rules over every route: an
// earlier version becomes public only when --all-versions was typed.
// Through the real launch command against a fake link site (test/fakehost.js).
// Each check names the version and compares its bytes, never a count. The
// routes of one check run at the same time, each on its own store.
// Split by time, one file per rule: run.js stops a file at 300 seconds, and
// Windows takes several times longer than Linux.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { check, done, run, git, treeState, start, twoMachines } = require("./helpers.js");
const { startFakeHost, sharedPages } = require("./fakehost.js");

(async () => {
  const host = await startFakeHost();
  const { H, ok, forge, fails, each, page, site, isPrivate, isPublic, doc, marks, lines } = sharedPages(host);

  await check("an earlier version never becomes public through forge share without --all-versions, on any route: v1 stays private", async () => {
    const routes = {
      "a first share": (p) => forge(p.store, "share", "proposal"),
      "a share with a note": (p) => forge(p.store, "share", "proposal", "sent", "to the team"),
      "a share after a rename": async (p) => { await forge(p.store, "rename", "proposal", "offer"); await forge(p.store, "share", "offer"); },
      "a share whose upload failed, then forge deploy": async (p) => {
        host.mode(p.store, "fail-before");
        await fails(3, p.store, "share", "proposal");
        host.mode(p.store, null);
        await forge(p.store, "deploy");
      },
      "a share whose upload failed, then the same share": async (p) => {
        host.mode(p.store, "fail-before");
        await fails(3, p.store, "share", "proposal");
        host.mode(p.store, null);
        await forge(p.store, "share", "proposal");
      },
    };
    await each(routes, async (what, go) => {
      const p = await page(host.store(), 2);
      await go(p);
      isPrivate(p, 1, what);
      isPublic(p, 2, what);
      assert.deepStrictEqual(marks(p.store, p.slug), ["held", "open"], what);
      assert.deepStrictEqual(doc(p.store, p.slug).takedowns, [], what + ": nothing was taken down, so no take-down is recorded");
      const hist = fs.readFileSync(path.join(site(p.store), "d", p.slug, "versions", "index.html"), "utf8");
      assert.ok(!hist.includes('href="../v1/"') && hist.includes('href="../v2/"'), what + ": the public history page lists v2 and not v1");
    });
  });

  await check("shared again after a whole take-down, v2 (public before) and v1 stay private", async () => {
    const p = await page(host.store(), 2);
    await forge(p.store, "share", "proposal");
    await p.publish(3, "--live");
    isPublic(p, 2, "after the --live update");
    await forge(p.store, "unshare", "proposal");
    const r = await forge(p.store, "share", "proposal");
    isPrivate(p, 1, "shared again");
    isPrivate(p, 2, "shared again");
    isPublic(p, 3, "shared again");
    assert.strictEqual(host.get(p.store, "/d/" + p.slug + "/v2/").status, 404, "v2's old address returns not found");
    assert.deepStrictEqual(lines(r).slice(0, 2), ["shared proposal (latest v3)", "kept private: v1, v2 (only the newest version is shared)"]);
    await forge(p.store, "unshare", "proposal");
    await forge(p.store, "share", "proposal", "--all-versions");
    for (const i of [1, 2, 3]) isPublic(p, i, "--all-versions releases what share held");
    assert.deepStrictEqual(marks(p.store, p.slug), ["open", "open", "open"]);
  });

  await check("a share made again after another machine's change decides again on the new state: v2, newest when it started, stays private", async () => {
    const { a, b } = twoMachines(() => host.store());
    const p = await page(a, 2);
    const s = start(a, ["share", "proposal"], { env: { ...H, FORGE_TEST_PAUSE: "after-commit:15000" } });
    await s.waitFor(/forge-test: paused at after-commit/);
    await forge(b, "sync");
    p.src.page("proposal.html", "Proposal", "TEXT-OF-V3.");
    ok(run(b, ["publish", "proposal.html"], { cwd: p.src.dir, env: H }), "b publishes v3");
    p.bytes[3] = treeState(path.join(b, "private", "d", p.slug, "v3"));
    const r = ok(await s.closed);
    assert.match(r.err, /making the change again from its new state/);
    isPrivate(p, 1, "after the retry");
    isPrivate(p, 2, "after the retry");
    isPublic(p, 3, "after the retry");
  });

  await check("share --all-versions puts up what share would hold and not v1, taken down by name; the lines say which", async () => {
    const p = await page(host.store(), 2);
    await forge(p.store, "unshare", "proposal", "--version", "1");
    await p.publish(3);
    let r = await forge(p.store, "share", "proposal");
    const links = ["public: " + host.baseUrl(host.projectOf(p.store)) + "/d/" + p.slug + "/", "private: http://127.0.0.1:8080/forge/d/" + p.slug + "/"];
    assert.deepStrictEqual(lines(r), ["shared proposal (latest v3)", "kept private: v1, v2 (only the newest version is shared)", ...links], "public: comes before private:");
    isPrivate(p, 2, "a plain share");
    assert.deepStrictEqual(marks(p.store, p.slug), ["down", "held", "open"], "the name's mark is not turned into share's");
    await forge(p.store, "unshare", "proposal");
    r = await forge(p.store, "share", "proposal", "--all-versions");
    assert.deepStrictEqual(lines(r), ["shared proposal (latest v3)", "also public: v2 (to take one down: forge unshare proposal --version N)",
      "kept private: v1 (you took it down by name; --all-versions never brings that back)", ...links]);
    isPrivate(p, 1, "--all-versions");
    isPublic(p, 2, "--all-versions");
    assert.ok(!doc(p.store, p.slug).shared.some((s) => s.note), "the option is not recorded as a note");
  });

  await check("a page already shared: a plain share takes nothing away and lists what is public; --all-versions is refused, changing nothing", async () => {
    const p = await page(host.store(), 2);
    await forge(p.store, "share", "proposal", "--all-versions");
    await p.publish(3, "--live");
    let r = await forge(p.store, "share", "proposal", "again");
    assert.deepStrictEqual(lines(r).slice(0, 2), ["recorded: proposal shared again, latest at share was v3", "also public: v1, v2 (to take one down: forge unshare proposal --version N)"]);
    for (const i of [1, 2, 3]) isPublic(p, i, "a plain share of a shared page");
    const refuse = () => {
      const head = git(p.store, ["rev-parse", "HEAD"]);
      r = run(p.store, ["share", "proposal", "--all-versions"], { env: H });
      assert.deepStrictEqual([r.status, r.out], [1, ""], r.all);
      assert.match(r.err, /^refusing: proposal is already shared, and --all-versions works only while a page is private; nothing was changed\.\n/);
      assert.strictEqual(git(p.store, ["rev-parse", "HEAD"]), head, "nothing committed");
      return r.err;
    };
    assert.match(refuse(), /\npublic now: v1, v2, v3\. \(As the store has it: the link site was not read\.\)\nshare holds no version of proposal back, so there is nothing to add\.\n$/);
    await forge(p.store, "unshare", "proposal");
    await forge(p.store, "share", "proposal");
    assert.match(refuse(), /\npublic now: v3\. Kept private: v1, v2\. \(As the store has it: the link site was not read\.\)\nTo put kept versions up too(?: \(in PowerShell\))?: forge unshare proposal, then forge share proposal --all-versions\n$/);
  });

  host.stop();
  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
