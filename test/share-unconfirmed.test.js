// Runnable test: node test/share-unconfirmed.test.js
// What Forge says about a version while the link site is not confirmed: never
// that it is private, or public.
// Through the real launch command against a fake link site (test/fakehost.js).
// Each check names the version and compares its bytes, never a count. The
// routes of one check run at the same time, each on its own store.
// Split by time, one file per rule: run.js stops a file at 300 seconds, and
// Windows takes several times longer than Linux.
const assert = require("node:assert");
const { check, done, runAsync, start, twoMachines } = require("./helpers.js");
const { startFakeHost, sharedPages } = require("./fakehost.js");

(async () => {
  const host = await startFakeHost();
  const { H, ok, forge, fails, each, page, isPrivate } = sharedPages(host);

  await check("with the link site not confirmed, no line says a version is private or public: v1 is held back, and may still be public", async () => {
    const routes = {
      "share": [(p) => p, ["share", "proposal"], /^held back: v1, but it may still be public until forge deploy succeeds$/m],
      "a re-share while the link site still serves v1 and v2": [async (p) => { await forge(p.store, "share", "proposal", "--all-versions"); await forge(p.store, "unshare", "proposal"); await forge(p.store, "share", "proposal", "--all-versions"); await p.publish(3, "--live"); ok(await runAsync(p.store, ["unshare", "proposal"], { env: { ...H, FORGE_DEPLOY: "0" } })); },
        ["share", "proposal"], /^held back: v1, v2, but they may still be public until forge deploy succeeds$/m],
      "share --all-versions, v1 taken down by name": [async (p) => { await forge(p.store, "unshare", "proposal", "--version", "1"); }, ["share", "proposal", "--all-versions"], /^held back: v1, but it may/m],
      "share --all-versions": [(p) => p, ["share", "proposal", "--all-versions"], /^also shared: v1, public once forge deploy succeeds, if not already \(to take one down: forge unshare proposal --version N\)$/m],
      "publish --live": [async (p) => { await forge(p.store, "share", "proposal"); p.src.page("proposal.html", "Proposal", "TEXT-OF-V3."); }, ["publish", "proposal.html", "--live"], /^also shared: v2, public once forge deploy succeeds, if not already \(to take one down for good: /m],
    };
    await each(routes, async (what, [prepare, args, want]) => {
      for (const mode of ["fail-before", "readback-fail", "dry run"]) {
        const p = await page(host.store(), 2);
        await prepare(p);
        host.mode(p.store, mode === "dry run" ? null : mode);
        const r = await runAsync(p.store, args, { cwd: p.src.dir, env: mode === "dry run" ? { ...H, FORGE_DEPLOY: "0" } : H });
        assert.strictEqual(r.status, mode === "dry run" ? 0 : 3, what + ", " + mode + ": " + r.all);
        assert.ok(!/kept private|also public|still public:|^public:/m.test(r.all), what + ", " + mode + ": states what was not confirmed:\n" + r.all);
        assert.match(r.out, want, what + ", " + mode);
        // readback-fail: the upload landed, so the link may show the new version already.
        if (args[0] === "publish" && mode !== "dry run") assert.match(r.err, /the public link \S+ may still show the previous version until forge deploy succeeds/, mode);
        host.mode(p.store, null);
      }
    });
  });

  await check("with the link site not confirmed, a repeated take-down of v1, and a share another machine undid, never say the link site lacks it", async () => {
    const { a, b } = twoMachines(() => host.store());
    const p = await page(a, 2);
    await forge(a, "unshare", "proposal", "--version", "1");
    const s = start(a, ["share", "proposal"], { env: { ...H, FORGE_TEST_PAUSE: "pushed:15000" } });
    await s.waitFor(/forge-test: paused at pushed/);
    ok(await runAsync(b, ["unshare", "proposal"], { env: { ...H, FORGE_DEPLOY: "0" } }));
    host.mode(a, "readback-fail");
    let r = await s.closed;
    assert.strictEqual(r.status, 3, r.all);
    assert.match(r.out, /^shared proposal, but another machine has since taken it down: its public link may still work until forge deploy succeeds$/m);
    assert.ok(!/is private now|no public link/.test(r.all), r.all);
    host.mode(a, null);
    await forge(a, "share", "proposal");
    host.mode(a, "readback-fail");
    r = await fails(3, a, "unshare", "proposal", "--version", "1");
    assert.ok(!/off the link site|confirmed not to serve/.test(r.all), "v1 is not known to be off the link site: " + r.all);
    assert.match(r.err, /\/v1\/ may STILL WORK until forge deploy succeeds/);
    host.mode(a, null);
    isPrivate(p, 1, "after both");
  });

  host.stop();
  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
