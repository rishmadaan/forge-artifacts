// Runnable test: node test/public-rule.test.js
// One rule over every route into public/: after any command that succeeds,
// every public file that names a private page was in public/ just before that
// command, at the same path with the same bytes. So a take-down may leave such
// files where they are, and nothing ever brings one in.
// The test judges by its own reading of the bytes (the page's slug, or a page
// of it byte for byte), never by forge check. Some steps are taken by an older
// Forge, which knows nothing of the take-down's record (alreadyPublic), or by
// hand. The routes run side by side, each on its own store.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { check, done, makeStore, makeSrc, manifest, git, runAsync, treeState } = require("./helpers.js");
const core = require("../lib/core.js");
const workspace = require("../lib/workspace.js");

const read = (store, tree) => treeState(path.join(store, tree));
// The public files that name a private page: its slug in them, or the same bytes as one of its HTML files.
function naming(store) {
  const hidden = Object.values(manifest(store).deliverables).filter((d) => d.visibility === "private");
  const pages = new Set(hidden.flatMap((d) => Object.entries(read(store, "private/d/" + d.slug)).filter(([f]) => /\.html$/.test(f) && !/^versions\//.test(f)).map(([, h]) => h)));
  return Object.entries(read(store, "public")).filter(([f, h]) => pages.has(h) || hidden.some((d) => fs.readFileSync(path.join(store, "public", f)).includes(d.slug)));
}

// plan is the page taken down. hub links to it from a sub-page, in v1 and v2;
// twin holds the same sub-page as plan; other holds nothing of it.
async function setup() {
  const store = makeStore();
  const src = makeSrc();
  const s = { store, src };
  const forge = (args) => runAsync(store, args, { cwd: src.dir });
  const commit = (what) => { git(store, ["add", "-A"]); git(store, ["commit", "-q", "--allow-empty", "-m", what]); };
  const save = (m) => fs.writeFileSync(path.join(store, "manifest.json"), JSON.stringify(m, null, 2) + "\n");
  const WRITERS = {
    new: forge,
    // What 0.4.0 does (v0.4.0:lib/core.js): it reads no alreadyPublic, so every such file is a refusal, and it writes each page's entry back as it found it.
    async old(args) {
      const head = git(store, ["rev-parse", "HEAD"]);
      const without = (m) => { for (const d of Object.values(m.deliverables)) delete d.alreadyPublic; return m; };
      const kept = new Map(Object.values(manifest(store).deliverables).map((d) => [d.slug, d.alreadyPublic]));
      save(without(manifest(store)));
      commit("as an older Forge reads it");
      const r = await forge(args);
      if (r.status === 0) {
        const ws = workspace.load(store);
        without(ws.manifest);
        const bad = core.check(ws);
        if (!bad.length) {
          for (const d of Object.values(ws.manifest.deliverables)) if (kept.get(d.slug)) d.alreadyPublic = kept.get(d.slug);
          save(ws.manifest);
          commit("as an older Forge writes it");
          return r;
        }
        Object.assign(r, { status: 1, all: "refused (older Forge): " + bad.join("\n") });
      }
      git(store, ["reset", "-q", "--hard", head]);
      return r;
    },
  };
  // One step, and the rule after it. want: the exit code this route is about.
  s.step = async (writer, want, ...args) => {
    const before = read(store, "public");
    const r = await WRITERS[writer](args);
    const what = writer + " forge " + args.join(" ");
    if (r.status === 0) assert.deepStrictEqual(naming(store).filter(([f, h]) => before[f] !== h).map(([f]) => f), [], what + " brought in files that name a private page");
    assert.strictEqual(r.status, want, what + ": " + r.all);
  };
  s.hand = (file, text) => { fs.writeFileSync(path.join(store, file), text); commit("by hand"); };
  s.slug = (name) => manifest(store).deliverables[name].slug;
  s.page = (name, files) => { for (const [f, text] of Object.entries(files)) src.page(name + "/" + f, name + " " + f, text); };
  const TERMS = "the same terms in both";
  s.page("plan", { "index.html": "p" });
  src.page("plan/terms.html", "Terms", TERMS);
  s.page("other", { "index.html": "o" });
  for (const n of ["plan", "other"]) { await s.step("new", 0, "publish", n); await s.step("new", 0, "share", n); }
  s.page("hub", { "index.html": "h", "refs.html": "see /d/" + s.slug("plan") + "/" });
  s.page("twin", { "index.html": "t" });
  for (const n of ["hub", "twin"]) { await s.step("new", 0, "publish", n); await s.step("new", 0, "share", n); }
  s.page("hub", { "index.html": "h, second" });
  src.page("twin/terms.html", "Terms", TERMS);
  for (const n of ["hub", "twin"]) await s.step("new", 0, "publish", n, "--live");
  return s;
}
const copy = (s, from, to) => fs.copyFileSync(path.join(s.src.dir, from), path.join(s.src.dir, to));

const ROUTES = {
  "an older Forge takes the page with the same sub-page down, then it is shared again": async (s) => {
    await s.step("new", 0, "unshare", "plan");
    await s.step("old", 1, "publish", "other"); // the files are public, so it refuses every write that leaves them there
    await s.step("old", 1, "unshare", "twin"); // hub's files are still there
    await s.step("new", 0, "unshare", "hub");
    await s.step("old", 0, "unshare", "twin");
    await s.step("new", 1, "share", "twin");
  },
  "an older Forge takes the page with the link down, then it is shared again": async (s) => {
    await s.step("new", 0, "unshare", "plan");
    await s.step("new", 0, "unshare", "twin");
    await s.step("old", 0, "unshare", "hub");
    await s.step("new", 1, "share", "hub");
    await s.step("new", 1, "share", "hub", "--all-versions");
  },
  "a let-through file copied into another shared page": async (s) => {
    await s.step("new", 0, "unshare", "plan");
    copy(s, "hub/refs.html", "other/refs.html");
    await s.step("new", 1, "publish", "other", "--live");
    copy(s, "twin/terms.html", "other/refs.html");
    await s.step("new", 1, "publish", "other", "--live");
  },
  "an older Forge shares the page again and takes everything down": async (s) => {
    fs.rmSync(path.join(s.src.dir, "twin", "terms.html")); // or the older Forge could take neither plan nor twin down
    await s.step("new", 0, "publish", "twin", "--live");
    await s.step("new", 0, "unshare", "twin", "--version", "2");
    await s.step("new", 0, "unshare", "plan");
    await s.step("old", 0, "share", "plan");
    await s.step("old", 0, "unshare", "hub");
    await s.step("old", 0, "unshare", "plan");
    await s.step("new", 1, "share", "hub");
  },
  "a front page made by hand that links to the page": async (s) => {
    s.hand("public/index.html", "<title></title>see /d/" + s.slug("plan") + "/");
    await s.step("new", 0, "unshare", "plan");
    s.page("other", { "index.html": "o, second" });
    await s.step("new", 0, "publish", "other", "--live");
    await s.step("new", 0, "regenerate");
    await s.step("new", 0, "rename", "other", "another");
    await s.step("new", 0, "unshare", "another", "--version", "1");
  },
  "an old version with the link, shared again with --all-versions": async (s) => {
    fs.rmSync(path.join(s.src.dir, "hub", "refs.html"));
    await s.step("new", 0, "publish", "hub", "--live");
    await s.step("new", 0, "unshare", "plan");
    await s.step("new", 0, "unshare", "hub");
    await s.step("new", 0, "share", "hub"); // v3, without the link
    await s.step("new", 0, "unshare", "hub");
    await s.step("new", 1, "share", "hub", "--all-versions");
  },
  "a link to a private page put into public/ by hand, which no take-down found there": async (s) => {
    await s.step("new", 0, "unshare", "plan");
    s.page("secret", { "index.html": "s" });
    await s.step("new", 0, "publish", "secret");
    s.hand("public/404.html", "see /d/" + s.slug("secret") + "/");
    await s.step("new", 1, "unshare", "other");
    await s.step("new", 1, "regenerate");
  },
};

(async () => {
  await check("after any command that succeeds, every public file that names a private page was public just before it, at the same path with the same bytes: " + Object.keys(ROUTES).length + " routes", async () => {
    const failed = [];
    await Promise.all(Object.entries(ROUTES).map(async ([what, route]) => {
      try { await route(await setup()); } catch (e) { failed.push("route " + what + ": " + e.message.split("\n").slice(0, 7).join("\n  ")); }
    }));
    assert.ok(!failed.length, failed.length + " routes failed\n" + failed.join("\n"));
  });
  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
