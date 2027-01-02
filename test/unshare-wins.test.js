// Runnable test: node test/unshare-wins.test.js
// A take-down wins: forge unshare of a whole page is never refused because of
// bytes that were public before it (a link to the page, its text or its title
// on another shared page, in any version). Each route ends with the page
// private, its link not served, and every later command working, while new
// public bytes that name the private page are refused as ever.
// Through the real launch command against a fake link site (test/fakehost.js);
// the routes of one check run at the same time, each on its own store.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { check, done, makeSrc, manifest, git, runAsync, start, twoMachines, WIN } = require("./helpers.js");
const { startFakeHost, sharedPages } = require("./fakehost.js");
const core = require("../lib/core.js");
const workspace = require("../lib/workspace.js");

(async () => {
  const host = await startFakeHost();
  const { H, ok, each } = sharedPages(host);

  // A store with a source folder; the page to take down is always plan.
  function setup() {
    const store = host.store();
    const src = makeSrc();
    const forge = (...args) => runAsync(store, args, { cwd: src.dir, env: H });
    const s = {
      store, src, forge,
      good: async (...args) => ok(await forge(...args), args.join(" ")),
      entry: (name) => manifest(store).deliverables[name],
      link: (name) => host.baseUrl(host.projectOf(store)) + "/d/" + s.entry(name).slug + "/",
      served: (name) => host.get(store, "/d/" + s.entry(name).slug + "/").status,
    };
    return s;
  }
  const PLAN = ["plan.html", "Plan", "PLAN-TEXT"];
  async function sharedPlan(s) {
    s.src.page(...PLAN);
    await s.good("publish", "plan.html");
    await s.good("share", "plan");
  }
  // Taken down, for good: private, not served, and nothing later is blocked.
  async function isDown(s, what) {
    assert.strictEqual(s.entry("plan").visibility, "private", what);
    assert.strictEqual(s.served("plan"), 404, what + ": its link is not served");
    assert.strictEqual(host.marker(s.store).commit, git(s.store, ["rev-parse", "HEAD"]), what + ": the link site shows the take-down");
    s.src.page("later.html", "Later", "l");
    await s.good("publish", "later.html");
    await s.good("share", "later");
    await s.good("deploy");
    await s.good("check");
    await s.good("regenerate");
    // New public bytes naming the private page: refused, and never public.
    const marker = host.marker(s.store);
    s.src.page("new.html", "New", "see /d/" + s.entry("plan").slug + "/");
    await s.good("publish", "new.html");
    const r = await s.forge("share", "new");
    assert.strictEqual(r.status, 1, what + ": " + r.all);
    assert.match(r.err, /public\/d\/[^/]+\/index\.html contains the slug of private document plan/, what);
    assert.strictEqual(s.entry("new").visibility, "private", what);
    assert.deepStrictEqual(host.marker(s.store), marker, what + ": nothing was uploaded");
  }

  await check("unshare wins over what was already public, on every route: the page is private and not served, later commands work, a new page linking to it is refused", async () => {
    await each({
      "a link in the other page's current version": async (what, s) => {
        await sharedPlan(s);
        s.src.page("hub.html", "Hub", '<a href="' + s.link("plan") + '">plan</a>');
        await s.good("publish", "hub.html");
        await s.good("share", "hub");
        return ["note: hub, still shared, has a link to plan; to take the link out, edit hub and publish it again, or take hub down too: forge unshare hub"];
      },
      "a link only in its old version": async (what, s) => {
        await sharedPlan(s);
        s.src.page("hub.html", "Hub", '<a href="' + s.link("plan") + '">plan</a>');
        await s.good("publish", "hub.html");
        await s.good("share", "hub");
        s.src.page("hub.html", "Hub", "no link now");
        await s.good("publish", "hub.html", "--live");
        return ["note: hub v1, still shared, has a link to plan; to take hub v1 down too: forge unshare hub --version 1"];
      },
      "the same title, in the other page's old version": async (what, s) => {
        await sharedPlan(s);
        s.src.page("other.html", "Plan", "another plan");
        await s.good("publish", "other.html");
        await s.good("share", "other");
        s.src.page("other.html", "Summary", "another plan");
        await s.good("publish", "other.html", "--live");
        return ["note: other v1, still shared, has the same title as plan; to take other v1 down too: forge unshare other --version 1"];
      },
      "the same title now, the other page retitled only after": async (what, s) => {
        await sharedPlan(s);
        s.src.page("other.html", "Plan", "another plan");
        await s.good("publish", "other.html");
        await s.good("share", "other");
        return [];
      },
      "an identical sub-page": async (what, s) => {
        for (const d of ["plan", "other"]) {
          s.src.page(d + "/index.html", d, "the " + d);
          await s.good("publish", d);
          await s.good("share", d);
          s.src.page(d + "/terms.html", "Terms", "the same terms");
          await s.good("publish", d, "--live");
        }
        return ["note: other, still shared, has a page that is the same as one in plan; to take other down too: forge unshare other"];
      },
      "a link in the link site's own front page, written by hand": async (what, s) => {
        await sharedPlan(s);
        const front = path.join(s.store, "public", "index.html");
        fs.writeFileSync(front, '<!doctype html><html><head><title></title></head><body><a href="' + s.link("plan") + '">plan</a></body></html>'); // no tab icon, which forge adds on other writes: a take-down leaves the page alone
        git(s.store, ["commit", "-qam", "a front page"]);
        s.front = [front, fs.readFileSync(front)];
        return ["note: " + front + " has a link to plan; forge did not publish that file, so no forge command takes it down"];
      },
      "the title is the heading Forge puts on its master index": async (what, s) => {
        await sharedPlan(s);
        s.src.page("plan.html", "Published pages", "PLAN-TEXT");
        await s.good("publish", "plan.html", "--live");
        return [];
      },
    }, async (what, route) => {
      const s = setup();
      const notes = await route(what, s);
      const r = await s.good("unshare", "plan");
      assert.match(r.out, /^taken down: plan \(whole document\); .* now returns not found$/m, what);
      assert.deepStrictEqual(r.out.split("\n").filter((l) => l.startsWith("note: ")), notes, what);
      if (s.front) assert.deepStrictEqual(fs.readFileSync(s.front[0]), s.front[1], what + ": its bytes are as they were");
      if (what.includes("retitled only after")) {
        s.src.page("other.html", "Summary", "another plan");
        await s.good("publish", "other.html", "--live");
      }
      await isDown(s, what);
    });
  });

  await check("only the files that were public are let through, at the place they were: not the other page's next version, not a copy in another shared page", async () => {
    const s = setup();
    await sharedPlan(s);
    s.src.page("hub/index.html", "Hub", "h");
    s.src.page("hub/refs.html", "Refs", "see " + s.link("plan"));
    s.src.page("other/index.html", "Other", "o");
    for (const p of ["hub", "other"]) { await s.good("publish", p); await s.good("share", p); }
    await s.good("unshare", "plan");
    const at = "d/" + s.entry("hub").slug + "/";
    const refs = core.sha256(fs.readFileSync(path.join(s.store, "public", ...at.split("/"), "refs.html")));
    assert.deepStrictEqual(s.entry("plan").alreadyPublic, { takedown: 1, files: { [at + "refs.html"]: refs, [at + "v1/refs.html"]: refs } });
    for (const p of ["hub", "other"]) assert.strictEqual(s.entry(p).alreadyPublic, undefined, p);
    fs.copyFileSync(path.join(s.src.dir, "hub", "refs.html"), path.join(s.src.dir, "other", "refs.html"));
    s.src.page("hub/index.html", "Hub", "changed, with the same refs.html");
    for (const p of ["other", "hub"]) {
      const r = await s.forge("publish", p, "--live");
      assert.strictEqual(r.status, 1, p + ": " + r.all);
      assert.match(r.err, /v2\/refs\.html contains the slug of private document plan/, p);
    }
    // Shared and taken down again: worked out again, for this take-down.
    await s.good("share", "plan");
    await s.good("unshare", "plan");
    assert.deepStrictEqual(s.entry("plan").alreadyPublic, { takedown: 2, files: { [at + "refs.html"]: refs, [at + "v1/refs.html"]: refs } });
  });

  await check("bytes that leave the link site are forgotten: once the linking page is taken down too, sharing it again is refused while it links to the private page", async () => {
    await each({
      "the whole page": async (what, s) => {
        await s.good("unshare", "hub");
        assert.strictEqual(s.entry("plan").alreadyPublic, undefined, what);
        const r = await s.forge("share", "hub");
        assert.strictEqual(r.status, 1, what + ": " + r.all);
        assert.match(r.err, /contains the slug of private document plan/, what);
      },
      "its old version": async (what, s) => {
        s.src.page("hub.html", "Hub", "no link now");
        await s.good("publish", "hub.html", "--live");
        assert.deepStrictEqual(Object.keys(s.entry("plan").alreadyPublic.files), ["d/" + s.entry("hub").slug + "/index.html", "d/" + s.entry("hub").slug + "/v1/index.html"], what + ": recorded at the take-down");
        await s.good("unshare", "hub", "--version", "1");
        assert.strictEqual(s.entry("plan").alreadyPublic, undefined, what);
      },
    }, async (what, route) => {
      const s = setup();
      await sharedPlan(s);
      s.src.page("hub.html", "Hub", '<a href="' + s.link("plan") + '">plan</a>');
      await s.good("publish", "hub.html");
      await s.good("share", "hub");
      await s.good("unshare", "plan");
      await route(what, s);
    });
  });

  await check("another machine takes the linking page, or its old version, down meanwhile: the take-down does not say it is still shared", async () => {
    await each({ "the whole page": ["hub"], "its old version": ["hub", "--version", "1"] }, async (what, args) => {
      const { a, b } = twoMachines(() => host.store());
      const src = makeSrc();
      const on = async (store, ...x) => ok(await runAsync(store, x, { cwd: src.dir, env: H }), what + ": " + x.join(" "));
      src.page(...PLAN);
      await on(a, "publish", "plan.html");
      await on(a, "share", "plan");
      src.page("hub.html", "Hub", "see /d/" + manifest(a).deliverables.plan.slug + "/");
      await on(a, "publish", "hub.html");
      await on(a, "share", "hub");
      if (args.length > 1) { src.page("hub.html", "Hub", "no link now"); await on(a, "publish", "hub.html", "--live"); }
      const s = start(a, ["unshare", "plan"], { env: { ...H, FORGE_TEST_PAUSE: "pushed:" + (WIN ? 45000 : 15000) } });
      await s.waitFor(/forge-test: paused at pushed/);
      await on(b, "unshare", ...args);
      const r = ok(await s.closed, what);
      assert.match(r.out, /^taken down: plan \(whole document\)/m, what);
      assert.ok(!/still shared/.test(r.out), what + ": " + r.out);
    });
  });

  // In process: states a command sequence reaches only through several pages.
  const load = (store) => workspace.load(store);
  function pages(...list) {
    const s = setup();
    const ws = load(s.store);
    for (const [name, title, body] of list) { s.src.page(name + ".html", title, body); core.publish(ws, path.join(s.src.dir, name + ".html")); }
    return { ...s, ws };
  }

  await check("a second private page that was excused by the title of the page taken down does not block it", () => {
    const { ws, src } = pages(["plan", "Budget", "p"], ["draft", "Budget", "d"], ["other", "Budget", "o"]);
    core.share(ws, "plan", "");
    core.share(ws, "other", "");
    src.page("other.html", "Summary", "o");
    core.publish(ws, path.join(src.dir, "other.html"), { live: true });
    assert.deepStrictEqual(core.check(ws), [], "draft's title is plan's too, and plan is public");
    core.unshare(ws, "plan");
    assert.deepStrictEqual(core.check(ws), []);
  });

  await check("a take-down records nothing for another private page whose link leaked by hand: that is still named", () => {
    const { ws } = pages(["plan", "Plan", "p"], ["secret", "Secret", "s"], ["hub", "Hub", "h"]);
    core.share(ws, "plan", "");
    core.share(ws, "hub", "");
    const hub = path.join("public", "d", ws.manifest.deliverables.hub.slug);
    for (const f of [path.join(hub, "index.html"), path.join(hub, "v1", "index.html")]) fs.appendFileSync(path.join(ws.root, f), "<!-- " + ws.manifest.deliverables.secret.slug + " -->");
    core.unshare(ws, "plan");
    assert.strictEqual(core.check(ws).filter((p) => /contains the slug of private document secret/.test(p)).length, 2, core.check(ws).join("\n"));
  });

  await check("the same place with other bytes is not let through: a front page edited by hand after the take-down, still linking to the page", () => {
    const { ws } = pages(["plan", "Plan", "p"]);
    core.share(ws, "plan", "");
    const front = path.join(ws.root, "public", "index.html");
    const link = "/d/" + ws.manifest.deliverables.plan.slug + "/";
    fs.writeFileSync(front, "see " + link);
    core.unshare(ws, "plan");
    assert.deepStrictEqual(core.check(ws), []);
    fs.writeFileSync(front, "edited, see " + link);
    assert.deepStrictEqual(core.check(ws), ["privacy: public/index.html contains the slug of private document plan"]);
  });

  await check("a record an older Forge left behind (it shares and takes down without touching it) lets nothing through", () => {
    const { ws, src } = pages(["plan", "Plan", "p"]);
    core.share(ws, "plan", "");
    src.page("hub.html", "Hub", "see /d/" + ws.manifest.deliverables.plan.slug + "/");
    core.publish(ws, path.join(src.dir, "hub.html"));
    core.share(ws, "hub", "");
    core.unshare(ws, "plan");
    const left = ws.manifest.deliverables.plan.alreadyPublic;
    assert.ok(left);
    // The older Forge: plan shared again, hub taken down, plan taken down; the record as it was.
    core.share(ws, "plan", "");
    core.unshare(ws, "hub");
    core.unshare(ws, "plan");
    ws.manifest.deliverables.plan.alreadyPublic = left;
    assert.deepStrictEqual(core.check(ws), []);
    core.share(ws, "hub", ""); // the same bytes at the same place, and not public when plan was last taken down
    assert.strictEqual(core.check(ws).filter((p) => /contains the slug of private document plan/.test(p)).length, 2, core.check(ws).join("\n"));
  });

  await check("what the take-down itself writes is not already public: a master index that would still name the page is refused", () => {
    const { ws, src } = pages(["plan", "Plan", "p"]);
    core.share(ws, "plan", "");
    src.page("hub.html", "See /d/" + ws.manifest.deliverables.plan.slug + "/", "its title is what the master index lists");
    core.publish(ws, path.join(src.dir, "hub.html"));
    core.share(ws, "hub", "");
    const before = JSON.stringify(ws.manifest);
    const was = path.join(ws.root, "..", "as-it-was");
    fs.cpSync(ws.root, was, { recursive: true });
    core.unshare(ws, "plan");
    assert.deepStrictEqual(core.check(ws), ["privacy: public/d/" + ws.manifest.indexSlug + "/index.html contains the slug of private document plan"]);
    // The way out the reference names: give that page another title first.
    const again = { ...load(was), manifest: JSON.parse(before) };
    src.page("hub.html", "Hub", "its title is what the master index lists");
    core.publish(again, path.join(src.dir, "hub.html"), { live: true });
    core.unshare(again, "plan");
    assert.deepStrictEqual(core.check(again), []);
  });

  await check("two private pages holding the same sub-page: letting one through does not hide the other", () => {
    const { ws, src } = pages();
    for (const d of ["plan", "other", "third"]) {
      src.page(d + "/index.html", d, "the " + d);
      core.publish(ws, path.join(src.dir, d));
      core.share(ws, d, "");
      src.page(d + "/terms.html", "Terms", "the same terms");
      core.publish(ws, path.join(src.dir, d), { live: true });
    }
    core.unshare(ws, "plan");
    core.unshare(ws, "other");
    assert.deepStrictEqual(core.check(ws), [], "both were taken down while third held the page");
    delete ws.manifest.deliverables.plan.alreadyPublic; // as if only other had been let through
    assert.ok(core.check(ws).some((p) => /copy of a page of private document plan/.test(p)), "plan is named: " + core.check(ws).join("\n"));
    assert.ok(!core.check(ws).some((p) => /private document other/.test(p)));
  });

  await check("a store whose alreadyPublic is not a take-down's number with files and their hashes does not load", () => {
    const { ws, store } = pages(["plan", "Plan", "p"]);
    const hash = "a".repeat(64);
    for (const bad of ["x", [hash], {}, { takedown: 1 }, { takedown: "1", files: {} }, { takedown: 1, files: { "index.html": "x" } }, { takedown: 1, files: [hash] }]) {
      ws.manifest.deliverables.plan.alreadyPublic = bad;
      core.saveManifest(ws);
      assert.throws(() => load(store), /plan: alreadyPublic must be \{ takedown, files \}/, JSON.stringify(bad));
    }
  });

  host.stop();
  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
