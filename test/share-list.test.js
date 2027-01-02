// Runnable test: node test/share-list.test.js
// What publish --live and forge list say about a page's earlier versions, and
// when forge list may vouch, from an older read, for what the link site serves.
// Through the real launch command against a fake link site (test/fakehost.js).
// Each check names the version and compares its bytes, never a count. The
// routes of one check run at the same time, each on its own store.
// Split by time, one file per rule: run.js stops a file at 300 seconds, and
// Windows takes several times longer than Linux.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { check, done, run, runAsync, git, twoMachines } = require("./helpers.js");
const { startFakeHost, sharedPages } = require("./fakehost.js");

(async () => {
  const host = await startFakeHost();
  const { H, ok, forge, fails, each, page, site, holding, isPrivate, isPublic, marks, lines } = sharedPages(host);

  await check("publish --live says which earlier versions are still public; forge list says the same, and which are kept off the link site", async () => {
    const p = await page(host.store(), 2);
    await forge(p.store, "share", "proposal");
    let r = await p.publish(3, "--live");
    assert.deepStrictEqual(lines(r).map((l) => l.replace(/:.*/, "")), ["published proposal v3 (shared)", "public", "private", "still public"], r.out);
    assert.strictEqual(lines(r)[3], "still public: v2 (to take one down for good: forge unshare proposal --version N)");
    r = await p.publish(4, "--live");
    assert.match(r.out, /^still public: v2, v3 \(/m);
    isPublic(p, 2, "after two updates");
    isPrivate(p, 1, "after two updates");
    let l = run(p.store, ["list"], { env: H }).out;
    assert.match(l, /^ {2}latest: {2}v4 \(\d{4}-\d{2}-\d{2}\), 4 version\(s\), also public: v2, v3, kept off the link site: v1$/m);
    const d = JSON.parse(run(p.store, ["list", "--json"], { env: H }).out).documents[0];
    assert.deepStrictEqual(Object.keys(d), ["name", "title", "visibility", "slug", "latest", "versions", "takenDown", "privateUrl", "publicUrl", "source", "shares"], "--json keeps its keys");
    assert.deepStrictEqual(d.takenDown, [1]);
    host.mode(p.store, "fail-before");
    assert.strictEqual(run(p.store, ["unshare", "proposal", "--version", "2"], { env: H }).status, 3);
    l = run(p.store, ["list"], { env: H }).out;
    assert.match(l, /also public: v3, kept off the link site: v1, v2 \(not confirmed: see the link site line\)$/m, "v2 is still served: " + l);
    host.mode(p.store, null);
  });

  await check("forge list says 'also public' as a fact only once the link site was confirmed; on a private page it names only versions taken down by name", async () => {
    const p = await page(host.store(), 2);
    const latest = () => /^ {2}latest: {2}(.*)$/m.exec(run(p.store, ["list"], { env: H }).out)[1].replace(/ \(\d{4}-\d{2}-\d{2}\)/, "");
    host.mode(p.store, "fail-before");
    await fails(3, p.store, "share", "proposal", "--all-versions");
    assert.strictEqual(latest(), "v2, 2 version(s), also public: v1 (not confirmed: see the link site line)", "v1 never reached the link site");
    host.mode(p.store, null);
    await forge(p.store, "deploy");
    assert.strictEqual(latest(), "v2, 2 version(s), also public: v1");
    await forge(p.store, "unshare", "proposal");
    await forge(p.store, "share", "proposal");
    await p.publish(3, "--live");
    await forge(p.store, "unshare", "proposal");
    assert.deepStrictEqual(marks(p.store, p.slug), ["held", "open", "open"]);
    assert.strictEqual(latest(), "v3, 3 version(s)", "v1, held by share, is not set apart from v2 and v3: none of them is public");
    await forge(p.store, "unshare", "proposal", "--version", "2");
    assert.strictEqual(latest(), "v3, 3 version(s), kept off the link site: v2");
  });

  // The rule: when forge list or --json calls the link site current, or the
  // text names a version as kept off without saying it is not confirmed, the
  // link site does not serve that version. Returns what --json said.
  function listIsTrue(p, store, what) {
    const text = run(store, ["list"], { env: H }).out;
    const j = JSON.parse(run(store, ["list", "--json"], { env: H }).out);
    const said = /kept off the link site: ([v\d, ]+\d)$/m.exec(text); // no tail after it
    const named = said ? said[1].split(", ").map((v) => Number(v.slice(1))) : [];
    const claimed = new Set([...named, ...(j.linkSite.state === "current" || /^link site: current/m.test(text) ? j.documents[0].takenDown : [])]);
    for (const n of claimed) {
      assert.deepStrictEqual(holding(site(store), "TEXT-OF-V" + n + "."), [], what + ": forge list vouches for v" + n + " being off the link site, which serves it:\n" + text);
    }
    return j.linkSite.state;
  }
  await check("forge list never vouches, from an older read, for a version the link site serves: v1, released and then taken down again by an upload that failed", async () => {
    const routes = {
      "another machine released v1, and this one's take-down failed": async () => {
        const { a, b } = twoMachines(() => host.store());
        const p = await page(a, 2);
        await forge(a, "share", "proposal"); // a remembers the site without v1
        await forge(b, "unshare", "proposal");
        await forge(b, "share", "proposal", "--all-versions");
        host.mode(a, "fail-before");
        await fails(3, a, "unshare", "proposal", "--version", "1");
        return [p, a, b];
      },
      "another machine released v1 and failed to take it down; this one only syncs": async () => {
        const { a, b } = twoMachines(() => host.store());
        const p = await page(a, 2);
        await forge(a, "share", "proposal");
        await forge(b, "unshare", "proposal");
        await forge(b, "share", "proposal", "--all-versions");
        host.mode(a, "fail-before");
        await fails(3, b, "unshare", "proposal", "--version", "1");
        await forge(a, "sync");
        return [p, a, b];
      },
      "one machine, its release of v1 landed unread, then its take-down failed": async () => {
        const a = host.store();
        const p = await page(a, 2);
        await forge(a, "share", "proposal");
        host.mode(a, "readback-fail");
        await fails(3, a, "unshare", "proposal");
        await fails(3, a, "share", "proposal", "--all-versions");
        host.mode(a, "fail-before");
        await fails(3, a, "unshare", "proposal", "--version", "1");
        return [p, a];
      },
    };
    await each(routes, async (what, go) => {
      const [p, ...stores] = await go();
      isPublic(p, 1, what + " (the route leaves v1 served)");
      for (const store of stores) listIsTrue(p, store, what);
      host.mode(stores[0], null);
      await forge(stores[0], "deploy");
      assert.strictEqual(listIsTrue(p, stores[0], what + ", then forge deploy"), "current", what + ": a new read is remembered");
      isPrivate(p, 1, what + ", then forge deploy", stores[0]);
    });
  });

  await check("one forge list --live is enough after a hand commit of config.json, or after public files changed and changed back: the next plain list says current", async () => {
    const p = await page(host.store(), 2);
    await forge(p.store, "share", "proposal");
    const state = (...flags) => listIsTrue(p, p.store, "list") && JSON.parse(run(p.store, ["list", "--json", ...flags], { env: H }).out).linkSite.state;
    const enough = (what) => assert.deepStrictEqual([state(), state("--live"), state()], ["unknown", "current", "current"], what);
    const file = path.join(p.store, "config.json");
    const c = JSON.parse(fs.readFileSync(file, "utf8"));
    c.brand.accent = "#3451b2";
    fs.writeFileSync(file, JSON.stringify(c, null, 2) + "\n");
    git(p.store, ["commit", "-qm", "store look", "config.json"]);
    enough("a hand commit of config.json");
    await forge(p.store, "regenerate"); // the new look, uploaded
    ok(await runAsync(p.store, ["unshare", "proposal"], { env: { ...H, FORGE_DEPLOY: "0" } }));
    ok(await runAsync(p.store, ["share", "proposal"], { env: { ...H, FORGE_DEPLOY: "0" } }));
    enough("taken down and shared again with no upload between");
  });

  await check("a remembered read whose store commit is not in this copy's history, or that names none (an older Forge wrote it), vouches for nothing until the next live read: v1 is listed as not confirmed", async () => {
    const p = await page(host.store(), 2);
    await forge(p.store, "share", "proposal");
    const file = path.join(p.store, ".git", "forge-linksite.json");
    const list = (...flags) => ok(run(p.store, ["list", ...flags], { env: H })).out;
    const fact = /kept off the link site: v1$/m;
    const { storeCommitAtRead, ...older } = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.strictEqual(storeCommitAtRead, git(p.store, ["rev-parse", "HEAD"]));
    const child = git(p.store, ["commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "not in the history"]);
    for (const rec of [{ ...older, storeCommitAtRead: child }, { ...older, storeCommitAtRead: "0".repeat(40) }, older]) {
      fs.writeFileSync(file, JSON.stringify(rec) + "\n");
      const text = list();
      assert.match(text, /kept off the link site: v1 \(not confirmed: see the link site line\)$/m, JSON.stringify(rec));
      assert.match(text, /^link site: not known /m, JSON.stringify(rec));
      assert.match(list("--live"), fact);
      assert.match(list(), fact, "the live read is remembered");
    }
  });

  host.stop();
  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
