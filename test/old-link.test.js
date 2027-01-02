// Runnable test: node test/old-link.test.js
// After a take-down forge opens the old link once and says what it saw there.
// The link site's marker shows what was uploaded last, not that the page is
// gone: a host can go on serving a copy (Cloudflare Pages does, for up to a
// week). So no line may say a link returns not found unless it just did.
// Through the real launch command against a fake link site (test/fakehost.js).
const assert = require("node:assert");
const { check, suite, run, makeSrc, manifest } = require("./helpers.js");
const { startFakeHost } = require("./fakehost.js");

const COPIES = /^saved copies: where the page was opened, Cloudflare can show a copy .*reference\.md, "Taking something down"\)$/m;

suite(async () => {
  const host = await startFakeHost();
  const H = host.env();
  const good = (store, ...a) => { const r = run(store, a, { env: H }); assert.strictEqual(r.status, 0, a.join(" ") + ": " + r.all); return r; };
  // A page shared with both its versions, and the link and path of each.
  function shared(kind) {
    const store = host.store(kind);
    const src = makeSrc("plan");
    const pub = () => assert.strictEqual(run(store, ["publish", "plan.html"], { cwd: src.dir, env: H }).status, 0);
    pub();
    src.page("plan.html", "Plan", "second");
    pub();
    good(store, "share", "plan", "--all-versions");
    const at = "/d/" + manifest(store).deliverables.plan.slug + "/";
    return { store, at, link: host.baseUrl(host.projectOf(store)) + at };
  }
  const has = (r, line) => assert.ok(r.out.split("\n").includes(line), "expected the line: " + line + "\n" + r.all);

  await check("gone: the old link is named with where it was checked from, for a version and for the whole page; the saved-copies line on Cloudflare only", () => {
    for (const kind of ["cloudflare-pages", "vercel", "netlify"]) {
      const { store, at, link } = shared(kind);
      const v = good(store, "unshare", "plan", "--version", "1");
      has(v, "taken down: plan v1; it is off the link site");
      has(v, "old link: " + link + "v1/ returns not found, checked from this computer");
      const all = good(store, "unshare", "plan");
      has(all, "taken down: plan (whole document); it is off the link site");
      has(all, "old link: " + link + " returns not found, checked from this computer");
      assert.strictEqual(host.get(store, at).status, 404);
      for (const r of [v, all]) assert.strictEqual(COPIES.test(r.out), kind === "cloudflare-pages", kind + ": " + r.out);
    }
  });

  await check("a copy the host still serves at the exact old link is never called not found: forge says it STILL ANSWERS, each time it is asked", () => {
    const { store, at, link } = shared();
    host.mode(store, "keeps-copies");
    assert.strictEqual(host.get(store, at).status, 200);
    const first = good(store, "unshare", "plan");
    assert.strictEqual(host.get(store, at).status, 200, "the stand-in host still serves its copy");
    assert.strictEqual(host.get(store, at + "?x=1").status, 404, "and only at the exact link");
    const again = good(store, "unshare", "plan");
    has(again, "plan was already private; it is off the link site");
    for (const r of [first, again]) {
      has(r, "old link: " + link + " STILL ANSWERS, checked from this computer: the page may still open there for anyone who has the link (usually a saved copy). To look again later, unless you have shared it again by then, run: forge unshare plan");
      assert.ok(!/not found/.test(r.out) && COPIES.test(r.out), r.out);
    }
  });

  await check("an error or a sign-in page at the old link says nothing about the page: could not be checked", () => {
    for (const mode of ["pages-fail", "sign-in"]) {
      const { store, link } = shared();
      host.mode(store, mode);
      const r = good(store, "unshare", "plan");
      has(r, "old link: " + link + " could not be checked from this computer");
      assert.ok(!/not found|STILL ANSWERS/.test(r.out), mode + ": " + r.out);
    }
  });

  await check("a page that was never shared has no old link, and one whose upload failed is not said to be off the link site", () => {
    const store = host.store();
    const src = makeSrc("plan");
    assert.strictEqual(run(store, ["publish", "plan.html"], { cwd: src.dir, env: H }).status, 0);
    const never = good(store, "unshare", "plan");
    assert.ok(!/old link:|saved copies:/.test(never.out), never.out);
    good(store, "share", "plan");
    host.mode(store, "fail-before");
    const r = run(store, ["unshare", "plan"], { env: H });
    assert.strictEqual(r.status, 3, r.all);
    assert.ok(!/old link:|saved copies:|off the link site/.test(r.all), r.all);
  });

  host.stop();
});
