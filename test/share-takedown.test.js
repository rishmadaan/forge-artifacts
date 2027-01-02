// Runnable test: node test/share-takedown.test.js
// A version taken down by name never comes back, as a rule over every way to
// take one down and every command that could bring it back.
// Through the real launch command against a fake link site (test/fakehost.js).
// Each check names the version and compares its bytes, never a count. The
// routes of one check run at the same time, each on its own store.
// Split by time, one file per rule: run.js stops a file at 300 seconds, and
// Windows takes several times longer than Linux.
const assert = require("node:assert");
const { check, done, start, twoMachines } = require("./helpers.js");
const { startFakeHost, sharedPages } = require("./fakehost.js");

(async () => {
  const host = await startFakeHost();
  const { H, ok, forge, fails, each, page, isPrivate, isPublic, doc, marks } = sharedPages(host);

  // Every way to take v1 down by name, then every command that could bring it back.
  await check("a version taken down by name never becomes public again, on any route: v1 stays private", async () => {
    const takeDown = {
      "before sharing": async (p) => { await forge(p.store, "unshare", "proposal", "--version", "1"); await forge(p.store, "share", "proposal"); },
      "while public": async (p) => { await forge(p.store, "share", "proposal", "--all-versions"); await forge(p.store, "unshare", "proposal", "--version", "1"); },
      "while share held it, page shared": async (p) => {
        await forge(p.store, "share", "proposal");
        const r = await forge(p.store, "unshare", "proposal", "--version", "1");
        return () => assert.match(r.out, /^taken down: proposal v1; .*\/v1\/ now returns not found$/m);
      },
      "while share held it, page private again": async (p) => { await forge(p.store, "share", "proposal"); await forge(p.store, "unshare", "proposal"); await forge(p.store, "unshare", "proposal", "--version", "1"); await forge(p.store, "share", "proposal"); },
      "while share held it, upload failed": async (p) => {
        await forge(p.store, "share", "proposal");
        host.mode(p.store, "readback-fail");
        const r = await fails(3, p.store, "unshare", "proposal", "--version", "1");
        host.mode(p.store, null);
        return () => assert.ok(!/now returns not found|STILL WORKS/.test(r.all), "claims nothing unconfirmed: " + r.all);
      },
    };
    await each(takeDown, async (how, take) => {
      const p = await page(host.store(), 2);
      const said = await take(p);
      const still = (what) => isPrivate(p, 1, how + ", then " + what);
      still("nothing else");
      await forge(p.store, "share", "proposal"); still("share on a shared page");
      await fails(1, p.store, "share", "proposal", "--all-versions"); still("share --all-versions on a shared page");
      await p.publish(3, "--live"); still("publish --live");
      await forge(p.store, "unshare", "proposal"); await forge(p.store, "share", "proposal"); still("a re-share");
      await forge(p.store, "unshare", "proposal"); await forge(p.store, "share", "proposal", "--all-versions"); still("a re-share with --all-versions");
      isPublic(p, 2, how + ", then a re-share with --all-versions");
      await forge(p.store, "rename", "proposal", "offer"); still("a rename");
      await forge(p.store, "unshare", "offer"); await forge(p.store, "share", "offer", "--all-versions"); still("a re-share under the new name");
      await forge(p.store, "regenerate"); await forge(p.store, "deploy"); await forge(p.store, "sync"); still("regenerate, deploy and sync");
      // v1's bytes first, above; what was recorded and said, last.
      assert.strictEqual(marks(p.store, p.slug)[0], "down", how);
      assert.strictEqual(doc(p.store, p.slug).takedowns.filter((t) => t.version === 1).length, 1, how + ": the take-down is recorded once");
      if (typeof said === "function") said();
    });
  });

  await check("another machine takes v1 down by name while share --all-versions runs: the retry keeps v1 private", async () => {
    const { a, b } = twoMachines(() => host.store());
    const p = await page(a, 2);
    await forge(a, "share", "proposal"); // share holds v1
    await forge(a, "unshare", "proposal");
    await forge(b, "sync");
    const s = start(a, ["share", "proposal", "--all-versions"], { env: { ...H, FORGE_TEST_PAUSE: "after-commit:15000" } });
    await s.waitFor(/forge-test: paused at after-commit/);
    await forge(b, "unshare", "proposal", "--version", "1");
    const r = ok(await s.closed);
    assert.match(r.err, /making the change again from its new state/);
    isPrivate(p, 1, "after the retry");
    isPublic(p, 2, "after the retry");
    assert.match(r.out, /^kept private: v1 \(you took it down by name; --all-versions never brings that back\)$/m);
  });

  host.stop();
  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
