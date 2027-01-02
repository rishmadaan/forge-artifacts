// Runnable test: node test/line-endings.test.js
// Git for Windows turns LF into CRLF on checkout and CRLF into LF on commit by
// default (core.autocrlf true). Under that setting, set here in the test's own
// git configuration on every OS, a store made by forge init keeps every
// file's bytes: a page's committed bytes, its bytes in this machine's copy and
// the source's bytes are the same, its recorded hashes are the ones pinned
// below (the same on every OS, so a page published on Windows matches one
// published on Linux), and republishing it changes nothing.
// Nor do a person's own ignore rules (core.excludesFile, .git/info/exclude)
// keep a page's file out of the store, on publish, share or take-down.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { check, done, run, git, tmp, makeSrc, manifest, CONFIG, GIT_ENV } = require("./helpers.js");

// Pinned on Linux: the version's sha256 (the stamped page with blank version
// metadata) and the plain hash of the source index.html. A change to what
// Forge stamps into pages changes the first; update it then, on purpose.
const PINNED = {
  sha256: "51425b02d79e187779cb624334330d1bed2a335ce15b9e7fbd71f8903accd7a6",
  sourceHashes: ["2244133457560468f296c83bf4a6e49c457496fb82f24f94d2649abf68ce9a1b"],
};

const gitconfig = path.join(tmp("gitconfig"), "config");
fs.writeFileSync(gitconfig, "[core]\n\tautocrlf = true\n");
const AUTOCRLF = { GIT_CONFIG_GLOBAL: gitconfig };
const blob = (store, rev, p) => spawnSync("git", ["cat-file", "blob", rev + ":" + p], { cwd: store, env: { ...process.env, ...GIT_ENV, ...AUTOCRLF } }).stdout;

(async () => {
  await check("under core.autocrlf true, a folder page's files keep their bytes: committed, in this machine's copy, and as in the source; the recorded hashes are the pinned ones; a republish is unchanged", () => {
    assert.strictEqual(spawnSync("git", ["config", "core.autocrlf"], { env: { ...process.env, ...GIT_ENV, ...AUTOCRLF }, encoding: "utf8" }).stdout.trim(), "true", "the setting is in force for git");
    const store = path.join(tmp("store"), "store");
    let r = run(store, ["init", store], { env: AUTOCRLF });
    assert.strictEqual(r.status, 0, r.all);
    fs.writeFileSync(path.join(store, "config.json"), JSON.stringify(CONFIG, null, 2) + "\n");
    git(store, ["-c", "core.autocrlf=true", "commit", "-qam", "configure"]);
    const src = makeSrc();
    const index = Buffer.from("<html><head><title>Lines</title></head>\r\n<body>\r\n<p>crlf line</p>\n<p>lf line</p>\r\n</body></html>\r\n");
    src.file("page/index.html", index);
    src.file("page/notes.txt", "one\r\ntwo\r\n");
    src.file("page/style.css", "p { color: red; }\nh1 { margin: 0; }\n");
    r = run(store, ["publish", "page", "--name", "lines"], { cwd: src.dir, env: AUTOCRLF });
    assert.strictEqual(r.status, 0, r.all);
    const d = manifest(store).deliverables.lines;
    const v = d.versions[0];
    assert.deepStrictEqual({ sha256: v.sha256, sourceHashes: v.sourceHashes }, PINNED, "the recorded hashes");
    const vdir = path.join("private", "d", d.slug, "v1");
    for (const f of ["index.html", "notes.txt", "style.css"]) {
      const rel = vdir.split(path.sep).join("/") + "/" + f;
      const onDisk = fs.readFileSync(path.join(store, vdir, f));
      assert.ok(onDisk.equals(blob(store, "HEAD", rel)), f + ": this machine's copy is not the committed bytes");
      if (f !== "index.html") assert.ok(onDisk.equals(fs.readFileSync(path.join(src.dir, "page", f))), f + ": not the source's bytes");
    }
    const page = fs.readFileSync(path.join(store, vdir, "index.html"));
    assert.ok(page.includes("<body>\r\n<p>crlf line</p>\n<p>lf line</p>\r\n"), "the page keeps the source's mixed line endings");
    r = run(store, ["publish", "page", "--name", "lines"], { cwd: src.dir, env: AUTOCRLF });
    assert.strictEqual(r.status, 0, r.all);
    assert.match(r.out, /^unchanged lines is already at v1/m, r.all);
    assert.strictEqual(git(store, ["-c", "core.autocrlf=true", "status", "--porcelain"]), "", "this machine's copy is clean");
  });

  await check("a page's files that the person's own git settings ignore are all committed by publish, share and unshare, and a second identical publish is unchanged", () => {
    const dir = tmp("ignore");
    fs.writeFileSync(path.join(dir, "ignore"), "dist/\n*.log\n");
    fs.writeFileSync(path.join(dir, "config"), "[core]\n\texcludesFile = " + path.join(dir, "ignore").split(path.sep).join("/") + "\n");
    const env = { GIT_CONFIG_GLOBAL: path.join(dir, "config") };
    const store = path.join(tmp("ignorestore"), "store");
    const forge = (...args) => { const r = run(store, args, { cwd: src.dir, env }); assert.strictEqual(r.status, 0, args.join(" ") + ": " + r.all); return r; };
    const src = makeSrc();
    forge("init", store);
    fs.writeFileSync(path.join(store, "config.json"), JSON.stringify(CONFIG, null, 2) + "\n");
    git(store, ["commit", "-qam", "configure"]);
    fs.writeFileSync(path.join(store, ".git", "info", "exclude"), "*.dat\n");
    src.page("deck/index.html", "Deck", "<script src=dist/app.js></script>");
    src.file("deck/dist/app.js", "app");
    src.file("deck/run.log", "log");
    src.file("deck/table.dat", "dat");
    const page = ["dist/app.js", "index.html", "run.log", "table.dat"];
    const all = (tree, slug) => [...page, ...page.map((f) => "v1/" + f), "versions/index.html"].map((f) => tree + "/d/" + slug + "/" + f).sort();
    const committed = (slug) => git(store, ["ls-tree", "-r", "--name-only", "HEAD", "--", "public/d/" + slug, "private/d/" + slug]).split("\n").sort();
    forge("publish", "deck");
    const slug = manifest(store).deliverables.deck.slug;
    assert.deepStrictEqual(committed(slug), all("private", slug), "publish");
    assert.match(forge("publish", "deck").out, /^unchanged deck is already at v1 \(private\), nothing published$/m);
    forge("share", "deck");
    assert.deepStrictEqual(committed(slug), all("public", slug), "share");
    forge("unshare", "deck");
    assert.deepStrictEqual(committed(slug), all("private", slug), "unshare");
    assert.match(forge("publish", "deck").out, /^unchanged deck is already at v1/m, "after both");
  });

  await check("an engine checkout whose files git turned into CRLF (lib/pages.js, lib/icon.svg) stamps the same bytes as one with LF", () => {
    const pages = require("../lib/pages.js");
    const lib = path.join(tmp("crlf-engine"), "lib");
    fs.mkdirSync(lib);
    for (const f of ["pages.js", "icon.svg"]) fs.writeFileSync(path.join(lib, f), fs.readFileSync(path.join(__dirname, "..", "lib", f), "utf8").replace(/\r?\n/g, "\r\n"));
    const crlf = require(path.join(lib, "pages.js"));
    assert.ok(fs.readFileSync(path.join(lib, "pages.js")).includes(13) && crlf.injectMarkdownExport.toString().includes("\r\n"), "the copy really holds CRLF line ends");
    const s = "<html><head><title>Line ends</title></head><body><p>x</p></body></html>";
    const stamp = (p) => p.injectIcon(p.injectMarkdownExport(p.injectDarkToggle(s), null), null);
    assert.strictEqual(stamp(crlf), stamp(pages), "the stamped page differs between a CRLF and an LF checkout");
    assert.ok(!stamp(crlf).includes("\r"), "no CR byte in the stamped page");
  });

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
