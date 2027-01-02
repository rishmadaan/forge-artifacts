// Runnable test: node test/share-rules.test.js
// What sharing may put on the link site, as rules over every route, through
// the real launch command against a fake link site (test/fakehost.js):
// an earlier version becomes public only when --all-versions was typed; a
// version taken down by name never comes back; and Forge calls a version
// private, or public, only once the link site was confirmed. Each check names
// the version that stayed private and compares its bytes, never a count.
// The routes of one check run at the same time, each on its own store.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { check, done, run, runAsync, git, makeSrc, manifest, treeState, start, twoMachines } = require("./helpers.js");
const { startFakeHost } = require("./fakehost.js");

const doc = (store, slug) => Object.values(manifest(store).deliverables).find((d) => d.slug === slug);
const marks = (store, slug) => doc(store, slug).versions.map((v) => (v.heldByShare ? "held" : v.takenDown ? "down" : "open"));
const lines = (r) => r.out.trim().split("\n");

(async () => {
  const host = await startFakeHost();
  const H = host.env();
  const ok = (r, what = "") => { assert.strictEqual(r.status, 0, what + ": " + r.all); return r; };
  const forge = async (store, ...args) => ok(await runAsync(store, args, { env: H }), args.join(" "));
  const fails = async (code, store, ...args) => { const r = await runAsync(store, args, { env: H }); assert.strictEqual(r.status, code, args.join(" ") + ": " + r.all); return r; };
  const each = (routes, go) => Promise.all(Object.entries(routes).map(([what, route]) => go(what, route)));

  // A page proposal with versions 1..n, each holding its own text; bytes[i]
  // is version i as it was frozen.
  async function page(store, n) {
    const src = makeSrc();
    const p = { store, src, bytes: {}, slug: null };
    p.publish = async (i, ...flags) => {
      src.page("proposal.html", "Proposal", "TEXT-OF-V" + i + ".");
      const r = ok(await runAsync(store, ["publish", "proposal.html", ...flags], { cwd: src.dir, env: H }), "publish v" + i);
      p.slug = p.slug || manifest(store).deliverables.proposal.slug;
      const at = ["public", "private"].map((t) => path.join(store, t, "d", p.slug, "v" + i)).find((d) => fs.existsSync(d));
      p.bytes[i] = treeState(at);
      return r;
    };
    for (let i = 1; i <= n; i++) await p.publish(i);
    return p;
  }
  const site = (store) => path.join(host.root, host.projectOf(store), "site");
  const holding = (dir, text) => Object.keys(treeState(dir)).filter((f) => fs.readFileSync(path.join(dir, f), "latin1").includes(text));
  // Version i is private: its frozen bytes are in private/, and neither they
  // nor its text are under public/ or on the link site.
  function isPrivate(p, i, what, store = p.store) {
    what += ": v" + i;
    assert.deepStrictEqual(treeState(path.join(store, "private", "d", p.slug, "v" + i)), p.bytes[i], what + " waits in private/, byte for byte");
    assert.deepStrictEqual(holding(path.join(store, "public"), "TEXT-OF-V" + i + "."), [], what + "'s text is under public/");
    assert.deepStrictEqual(holding(site(store), "TEXT-OF-V" + i + "."), [], what + "'s text is on the link site");
    assert.ok(!fs.existsSync(path.join(site(store), "d", p.slug, "v" + i)), what + " has an address on the link site");
  }
  function isPublic(p, i, what, store = p.store) {
    assert.deepStrictEqual(treeState(path.join(site(store), "d", p.slug, "v" + i)), p.bytes[i], what + ": v" + i + " is on the link site, byte for byte");
  }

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

  await check("a remembered read whose commit is not in this copy's history, or is no commit id, vouches for nothing: v1 is listed as not confirmed", async () => {
    const p = await page(host.store(), 2);
    await forge(p.store, "share", "proposal");
    const file = path.join(p.store, ".git", "forge-linksite.json");
    const rec = JSON.parse(fs.readFileSync(file, "utf8"));
    const list = () => run(p.store, ["list"], { env: H }).out;
    assert.match(list(), /kept off the link site: v1$/m, "the read as made");
    const child = git(p.store, ["commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "not in the history"]);
    for (const liveCommit of [child, "HEAD", "0".repeat(40)]) {
      fs.writeFileSync(file, JSON.stringify({ ...rec, liveCommit }) + "\n");
      assert.match(list(), /kept off the link site: v1 \(not confirmed: see the link site line\)$/m, liveCommit);
    }
  });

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
