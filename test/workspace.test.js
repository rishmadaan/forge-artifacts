// Runnable test: node test/workspace.test.js
// The loader stops loudly on a missing or invalid store file, naming the
// problem, and never falls back to a default. Driven through bin/forge (the
// real path every command takes) and checked for which problem it names.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { check, done, tmp, run, git, env, makeStore, CONFIG, FORGE } = require("./helpers.js");

function edit(store, file, fn) {
  const p = path.join(store, file);
  fs.writeFileSync(p, fn(fs.readFileSync(p, "utf8")));
}
function setIcon(store, iconFile) {
  edit(store, "config.json", (t) => JSON.stringify({ ...JSON.parse(t), brand: { ...CONFIG.brand, iconFile } }));
}
function expectRefused(store, problem) {
  const r = run(store, ["list"]);
  assert.strictEqual(r.status, 1, "list should refuse: " + r.all);
  assert.match(r.err, /^store .* is not usable:/);
  assert.ok(r.err.includes(problem), "names the problem " + JSON.stringify(problem) + ", got:\n" + r.err);
  assert.strictEqual(r.out, "", "printed nothing as if it worked");
}

(async () => {
  await check("a healthy store loads", () => {
    const r = run(makeStore(), ["list"]);
    assert.strictEqual(r.status, 0, r.all);
    assert.strictEqual(r.out, "nothing published yet\nlink site: not known (no live read on this machine); run: forge list --live\n");
  });

  await check("loads: version gaps, and a wordmark file inside the store", () => {
    const s = makeStore();
    fs.writeFileSync(path.join(s, "mark.svg"), "<svg></svg>");
    edit(s, "config.json", (t) => JSON.stringify({ ...JSON.parse(t), brand: { ...CONFIG.brand, wordmarkFile: "mark.svg" } }));
    fs.writeFileSync(path.join(s, "manifest.json"), JSON.stringify({ indexSlug: null, deliverables: { a: { slug: "abcdefghijkl", source: "~/a.html", visibility: "private", versions: [1, 3, 7].map((n) => ({ n, date: "2026-01-01", sha256: "x" })), shared: [], takedowns: [] } } }));
    assert.strictEqual(require("../lib/workspace.js").load(s).brand.wordmarkSvg, "<svg></svg>");
  });

  await check("loads: an icon file with an XML declaration, comments and a byte-order mark; one of exactly 32 KiB; Forge's own icon; none set", () => {
    const load = (s) => require("../lib/workspace.js").load(s).brand.iconSvg;
    const s = makeStore();
    assert.strictEqual(load(s), undefined, "no iconFile: the pages use Forge's own");
    setIcon(s, null);
    assert.strictEqual(load(s), undefined, "iconFile null: the same");
    const svg = '\uFEFF<?xml version="1.0" encoding="UTF-8"?>\n<!-- drawn by hand -->\n<!-- two comments -->\n<SVG xmlns="http://www.w3.org/2000/svg"></SVG>\n';
    fs.writeFileSync(path.join(s, "icon.svg"), svg);
    setIcon(s, "icon.svg");
    assert.strictEqual(load(s), svg.trim());
    const full = "<svg>" + "x".repeat(32 * 1024 - 11) + "</svg>";
    assert.strictEqual(Buffer.byteLength(full), 32 * 1024);
    fs.writeFileSync(path.join(s, "icon.svg"), full);
    assert.strictEqual(load(s), full, "exactly 32 KiB loads");
    fs.copyFileSync(path.join(__dirname, "..", "lib", "icon.svg"), path.join(s, "icon.svg"));
    assert.strictEqual(load(s), fs.readFileSync(path.join(__dirname, "..", "lib", "icon.svg"), "utf8").trim(), "Forge's own icon passes the loader's checks");
  });

  await check("loads: the icon the pages carry is the one read and checked, not a second read of the file", () => {
    const s = makeStore();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>';
    const f = path.join(s, "icon.svg");
    fs.writeFileSync(f, svg + "\n");
    setIcon(s, "icon.svg");
    // A second read of the file would find it emptied after the checks.
    const real = fs.readFileSync;
    fs.readFileSync = (p, ...rest) => (path.resolve(String(p)) === f ? (rest.length ? "" : Buffer.alloc(0)) : real(p, ...rest));
    let loaded;
    try { loaded = require("../lib/workspace.js").load(s).brand.iconSvg; } finally { fs.readFileSync = real; }
    assert.strictEqual(loaded, svg);
  });

  await check("no store at all: says how to create one", () => {
    const r = run(path.join(tmp("none"), "nope"), ["list"]);
    assert.strictEqual(r.status, 1);
    assert.match(r.err, /^no store at .*nope \(from FORGE_WORKSPACE\)\n  make one there: +forge init .*nope'?\n  or use a store that exists: +forge store <path>/);
  });

  await check("a fresh forge init store loads as it is (private-only); a CHANGE-ME value someone writes still refuses", () => {
    const store = path.join(tmp("init"), "store");
    assert.strictEqual(run(store, ["init", store]).status, 0);
    const r = run(store, ["list"]);
    assert.strictEqual(r.status, 0, r.all);
    edit(store, "config.json", (t) => JSON.stringify({ ...JSON.parse(t), brand: { ...JSON.parse(t).brand, name: "CHANGE-ME" } }));
    expectRefused(store, "config.json still has CHANGE-ME placeholders");
  });

  const cases = [
    ["missing manifest.json", (s) => fs.rmSync(path.join(s, "manifest.json")), "missing file: manifest.json"],
    ["manifest.json not JSON", (s) => fs.writeFileSync(path.join(s, "manifest.json"), "{ nope"), "manifest.json is not valid JSON"],
    ["manifest.json without deliverables", (s) => fs.writeFileSync(path.join(s, "manifest.json"), '{"indexSlug":null}'), "manifest.json: deliverables must be an object"],
    ["a document with a bad visibility", (s) => fs.writeFileSync(path.join(s, "manifest.json"), JSON.stringify({ indexSlug: null, deliverables: { a: { slug: "abcdefghijkl", source: "~/a.html", visibility: "public", versions: [{ n: 1, date: "2026-01-01", sha256: "x" }], shared: [], takedowns: [] } } })), 'manifest.json: a: visibility must be "private" or "shared"'],
    ...[["versions out of order", [1, 3, 2]], ["a repeated version", [1, 1]], ["a version 0", [0, 1]]].map(([what, ns]) => [what, (s) => fs.writeFileSync(path.join(s, "manifest.json"), JSON.stringify({ indexSlug: null, deliverables: { a: { slug: "abcdefghijkl", source: "~/a.html", visibility: "private", versions: ns.map((n) => ({ n, date: "2026-01-01", sha256: "x" })), shared: [], takedowns: [] } } })), "manifest.json: a: version numbers must be positive and increasing"]),
    ["an indexSlug that is a path", (s) => fs.writeFileSync(path.join(s, "manifest.json"), JSON.stringify({ indexSlug: "../../elsewhere", deliverables: {} })), "manifest.json: indexSlug must be 12 URL-safe characters, or null"],
    ["a wordmark file outside the store", (s) => { fs.writeFileSync(path.join(s, "..", "outside.svg"), "<svg></svg>"); edit(s, "config.json", (t) => JSON.stringify({ ...JSON.parse(t), brand: { ...CONFIG.brand, wordmarkFile: "../outside.svg" } })); }, "config.json: brand.wordmarkFile must be inside the store (symlinks followed): ../outside.svg"],
    ["a wordmark symlink that points outside the store", (s) => { fs.writeFileSync(path.join(s, "..", "outside.svg"), "<svg></svg>"); fs.symlinkSync(path.join(s, "..", "outside.svg"), path.join(s, "mark.svg")); edit(s, "config.json", (t) => JSON.stringify({ ...JSON.parse(t), brand: { ...CONFIG.brand, wordmarkFile: "mark.svg" } })); }, "config.json: brand.wordmarkFile must be inside the store (symlinks followed): mark.svg"],
    ["an icon file that is not there", (s) => setIcon(s, "brand/icon.svg"), "config.json: brand.iconFile not found in the store: brand/icon.svg"],
    ["an icon file outside the store", (s) => { fs.writeFileSync(path.join(s, "..", "outside.svg"), "<svg></svg>"); setIcon(s, "../outside.svg"); }, "config.json: brand.iconFile must be inside the store (symlinks followed): ../outside.svg"],
    ["an icon symlink that points outside the store", (s) => { fs.writeFileSync(path.join(s, "..", "outside.svg"), "<svg></svg>"); fs.symlinkSync(path.join(s, "..", "outside.svg"), path.join(s, "icon.svg")); setIcon(s, "icon.svg"); }, "config.json: brand.iconFile must be inside the store (symlinks followed): icon.svg"],
    ["an icon file that is not an SVG", (s) => { fs.writeFileSync(path.join(s, "icon.svg"), '<html><svg xmlns="http://www.w3.org/2000/svg"></svg></html>'); setIcon(s, "icon.svg"); }, "config.json: brand.iconFile is not an SVG file (after an optional XML declaration and comments it must start with <svg): icon.svg"],
    ["an icon file that is a PNG", (s) => { fs.writeFileSync(path.join(s, "icon.png"), Buffer.from("89504e470d0a1a0a0000000d49484452", "hex")); setIcon(s, "icon.png"); }, "config.json: brand.iconFile is not an SVG file (after an optional XML declaration and comments it must start with <svg): icon.png"],
    ["an icon file over 32 KiB", (s) => { fs.writeFileSync(path.join(s, "icon.svg"), "<svg>" + "x".repeat(32 * 1024 - 10) + "</svg>"); setIcon(s, "icon.svg"); }, "config.json: brand.iconFile is 32769 bytes, over the 32 KiB limit for a tab icon: icon.svg"],
    ["an icon file that is a folder", (s) => { fs.mkdirSync(path.join(s, "icon.svg")); setIcon(s, "icon.svg"); }, "config.json: brand.iconFile is not a file: icon.svg"],
    ["a wordmark file that is a folder", (s) => { fs.mkdirSync(path.join(s, "mark.svg")); edit(s, "config.json", (t) => JSON.stringify({ ...JSON.parse(t), brand: { ...CONFIG.brand, wordmarkFile: "mark.svg" } })); }, "config.json: brand.wordmarkFile is not a file: mark.svg"],
    ["an icon file that is not a path", (s) => setIcon(s, 42), "config.json: brand.iconFile, when set, must be a path inside the store to an SVG file"],
    ["missing config.json", (s) => fs.rmSync(path.join(s, "config.json")), "missing file: config.json"],
    ["config.json not JSON", (s) => fs.writeFileSync(path.join(s, "config.json"), "nope"), "config.json is not valid JSON"],
    ["config.json without baseUrl", (s) => edit(s, "config.json", (t) => JSON.stringify({ ...JSON.parse(t), baseUrl: undefined })), "config.json: baseUrl and host are set together (forge host sets both), or neither for a private-only store"],
    ["baseUrl with a trailing slash", (s) => edit(s, "config.json", (t) => JSON.stringify({ ...JSON.parse(t), baseUrl: "https://x.example.org/" })), "config.json: baseUrl must be an http(s) address with no trailing slash"],
    ["host without tokenSecret", (s) => edit(s, "config.json", (t) => JSON.stringify({ ...JSON.parse(t), host: { ...CONFIG.host, tokenSecret: "" } })), "config.json: host.tokenSecret is required"],
    ["an unknown host kind", (s) => edit(s, "config.json", (t) => JSON.stringify({ ...JSON.parse(t), host: { ...CONFIG.host, kind: "github-pages" } })), 'config.json: host.kind must be one of "cloudflare-pages", "vercel", "netlify"'],
    ["a wordmark file that is not there", (s) => edit(s, "config.json", (t) => JSON.stringify({ ...JSON.parse(t), brand: { ...CONFIG.brand, wordmarkFile: "brand/mark.svg" } })), "config.json: brand.wordmarkFile not found in the store: brand/mark.svg"],
    ["no brand", (s) => edit(s, "config.json", (t) => JSON.stringify({ ...JSON.parse(t), brand: undefined })), "config.json: brand is required"],
    ["missing TEMPLATE_VERSION", (s) => fs.rmSync(path.join(s, "TEMPLATE_VERSION")), "missing file: TEMPLATE_VERSION"],
    ["a TEMPLATE_VERSION this engine does not read", (s) => fs.writeFileSync(path.join(s, "TEMPLATE_VERSION"), "2\n"), 'TEMPLATE_VERSION is "2"; this engine reads version 1'],
    ["missing public/", (s) => fs.rmSync(path.join(s, "public"), { recursive: true }), "missing folder: public"],
    ["missing private/", (s) => fs.rmSync(path.join(s, "private"), { recursive: true }), "missing folder: private"],
    ["missing public/_headers", (s) => fs.rmSync(path.join(s, "public", "_headers")), "missing file: public/_headers"],
    ["not a git repo", (s) => fs.rmSync(path.join(s, ".git"), { recursive: true }), "missing folder: .git (the store must be its own git repo)"],
  ];
  for (const [what, breakIt, problem] of cases) {
    await check("refused, naming it: " + what, () => {
      const store = makeStore();
      breakIt(store);
      expectRefused(store, problem);
    });
  }

  await check("init refuses a folder that exists and is not empty, and leaves it alone", () => {
    const dir = tmp("full");
    fs.writeFileSync(path.join(dir, "keep.txt"), "mine");
    const r = run(dir, ["init", dir]);
    assert.strictEqual(r.status, 1);
    assert.match(r.err, /refusing: .* exists and is not empty/);
    assert.deepStrictEqual(fs.readdirSync(dir), ["keep.txt"]);
  });

  await check("init with no git identity refuses before writing anything and prints the two git config lines", () => {
    const parent = tmp("noident");
    const store = path.join(parent, "pages", "store");
    // No identity from the environment, and git may not guess one from the host name.
    const e = { ...env(store), GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "user.useConfigOnly", GIT_CONFIG_VALUE_0: "true" };
    for (const k of ["GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL", "FORGE_WORKSPACE"]) delete e[k];
    const r = spawnSync(process.execPath, [FORGE, "init", store], { cwd: parent, env: e, encoding: "utf8" });
    assert.strictEqual(r.status, 1, r.stdout + r.stderr);
    assert.ok(r.stderr.includes('git config --global user.name "Your Name"') && r.stderr.includes('git config --global user.email "you@example.com"'), r.stderr);
    assert.match(r.stderr, /^refusing: git does not know your name and email, and every change to the store is a git commit, so nothing was created/, "forge's own refusal, before git is asked to commit");
    assert.ok(!/failed while making the store/.test(r.stderr), "no commit was attempted: " + r.stderr);
    assert.deepStrictEqual(fs.readdirSync(parent), [], "nothing made, not even the parent folder");
    assert.ok(!fs.existsSync(path.join(e.XDG_CONFIG_HOME, "forge")), "no setting recorded");
  });

  await check("init that fails part way leaves nothing behind, so the same init can run again", () => {
    const parent = tmp("initfail");
    const store = path.join(parent, "store");
    const r = run(store, ["init", store], { env: { FORGE_TEST_THROW: "init" } });
    assert.strictEqual(r.status, 1, r.all);
    assert.deepStrictEqual(fs.readdirSync(parent), [], "no store and no temporary folder");
    const again = run(store, ["init", store]);
    assert.strictEqual(again.status, 0, again.all);
  });

  await check("init makes a git store from the template with one commit, on branch main", () => {
    const store = path.join(tmp("init"), "store");
    const r = run(store, ["init", store]);
    assert.strictEqual(r.status, 0, r.all);
    assert.strictEqual(git(store, ["symbolic-ref", "--short", "HEAD"]), "main");
    assert.strictEqual(git(store, ["log", "--format=%s"]), "init: store from template v1");
    assert.deepStrictEqual(git(store, ["ls-files"]).split("\n").sort(), [
      ".gitattributes", ".gitignore", "README.md", "TEMPLATE_VERSION", "config.example.json", "config.json", "manifest.json",
      "private/.gitkeep", "public/404.html", "public/_headers", "public/index.html", "schema.md",
    ]);
  });

  // Windows holds names equal after upper-casing as one (the loader refuses such
  // a store there; windows.test.js clones one): the pure part, on every system.
  await check("the names a Windows folder holds as one: files and folders equal after upper-casing, the two Greek sigmas, and none for names that differ otherwise", () => {
    const { caseClashes } = require("../lib/workspace.js");
    const cases = [
      [["p/Logo.svg", "p/logo.svg"], [["p/Logo.svg", "p/logo.svg"]]],
      [["p/Images/a.png", "p/images/b.png"], [["p/Images", "p/images"]]],
      [["p/Images/a.png", "p/images/A.png"], [["p/Images", "p/images"], ["p/Images/a.png", "p/images/A.png"]]],
      [["p/\u03c3.txt", "p/\u03c2.txt", "p/\u03a3.txt"], [["p/\u03c3.txt", "p/\u03c2.txt"], ["p/\u03c3.txt", "p/\u03a3.txt"]]],
      [["p/stra\u00dfe.svg", "p/STRASSE.svg"], [["p/stra\u00dfe.svg", "p/STRASSE.svg"]]],
      [["P/a.svg", "p/b.svg", "q/a.svg"], [["P", "p"]]],
      [["p/logo.svg", "p/logo.svg.bak", "p/log0.svg", "q/logo.svg", "manifest.json", "public/_headers"], []],
    ];
    for (const [paths, want] of cases) assert.deepStrictEqual(caseClashes(paths), want, JSON.stringify(paths));
  });

  // On a system whose folders tell such names apart, the store keeps working.
  if (process.platform === "linux") {
    await check("Linux: a folder page holding Logo.svg and logo.svg publishes, and the store loads", () => {
      const store = makeStore();
      const src = tmp("src");
      fs.writeFileSync(path.join(src, "index.html"), "<html><head><title>Case</title></head><body><img src=Logo.svg><img src=logo.svg></body></html>");
      fs.writeFileSync(path.join(src, "Logo.svg"), "<svg xmlns='http://www.w3.org/2000/svg'><text>upper</text></svg>");
      fs.writeFileSync(path.join(src, "logo.svg"), "<svg xmlns='http://www.w3.org/2000/svg'><text>lower</text></svg>");
      let r = run(store, ["publish", src, "--name", "case-pair"]);
      assert.strictEqual(r.status, 0, r.all);
      const files = git(store, ["ls-files"]).split("\n");
      assert.ok(files.some((f) => f.endsWith("/v1/Logo.svg")) && files.some((f) => f.endsWith("/v1/logo.svg")), files.join("\n"));
      r = run(store, ["check"]);
      assert.strictEqual(r.status, 0, r.all);
    });
  }

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
