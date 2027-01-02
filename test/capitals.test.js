// Runnable test: node test/capitals.test.js
// A file name whose capitals change between two publishes (Logo.png, then
// logo.png) is committed as it is now spelled. Where a folder ignores case
// (macOS and Windows, by default) git keeps the spelling it has on record
// unless told otherwise, and the store then fails its own check.
// The checks run in this machine's temp folder with git told that it ignores
// case (core.ignorecase, which git itself sets on macOS and Windows). On Linux
// that shows git's half of it, so they run a second time in a folder that
// really ignores case (a case-folding tmpfs, mounted for this test only, in a
// user namespace); where that cannot be had, a SKIPPED line says so.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { check, done, run, git, tmp, makeSrc, manifest, treeState, GIT_ENV } = require("./helpers.js");
const { startFakeHost } = require("./fakehost.js");
const lib = require("../lib/git.js");

Object.assign(process.env, GIT_ENV); // for the one check that calls lib/git.js here: never the real git settings

const probe = tmp("case");
fs.writeFileSync(path.join(probe, "Name"), "");
const IGNORES_CASE = fs.existsSync(path.join(probe, "name"));
const where = IGNORES_CASE ? " (in a folder that ignores case)" : " (git told that the folder ignores case)";

// In two steps: where case is ignored, a rename to other capitals alone can do nothing.
function respell(dir, from, to) {
  fs.renameSync(path.join(dir, from), path.join(dir, from + ".tmp"));
  fs.renameSync(path.join(dir, from + ".tmp"), path.join(dir, to));
}

(async () => {
  const host = await startFakeHost();
  const H = host.env();

  // A store with a folder page; rename changes the capitals of its files.
  function setup() {
    const store = host.store();
    git(store, ["config", "core.ignorecase", "true"]);
    const src = makeSrc();
    src.page("site/index.html", "Site", "s");
    src.file("site/Logo.png", "logo");
    src.file("site/Img/a.png", "a");
    src.page("other.html", "Other", "o");
    const rename = (from, to) => respell(path.join(src.dir, "site"), from, to);
    const good = (...args) => { const r = run(store, args, { cwd: src.dir, env: H }); assert.strictEqual(r.status, 0, args.join(" ") + ": " + r.all); return r; };
    good("publish", "site");
    const slug = manifest(store).deliverables.site.slug;
    return { store, src, rename, good, slug };
  }
  // The page's committed files under one tree, versions/ aside; and this
  // machine's copy holds the same names, with nothing git calls a change.
  const V1 = ["Img/a.png", "Logo.png", "index.html"];
  function holds(s, tree, versions, what) {
    const want = [...versions.at(-1), ...versions.flatMap((files, i) => files.map((f) => "v" + (i + 1) + "/" + f))].sort();
    const at = tree + "/d/" + s.slug;
    assert.deepStrictEqual(git(s.store, ["ls-tree", "-r", "--name-only", "HEAD:" + at]).split("\n").filter((f) => !f.startsWith("versions/")).sort(), want, what + ": committed");
    assert.deepStrictEqual(Object.keys(treeState(path.join(s.store, at))).filter((f) => !f.startsWith("versions/")).sort(), want, what + ": in this machine's copy");
    assert.strictEqual(git(s.store, ["status", "--porcelain", "--untracked-files=all"]), "", what);
  }

  await check("only the capitals of a page's file and folder names change: the new spelling is committed, the frozen version keeps the old one, and the store still passes its check and takes another page" + where, () => {
    const s = setup();
    s.rename("Logo.png", "logo.png");
    s.rename("Img", "img");
    assert.match(s.good("publish", "site").out, /^published site v2 /);
    holds(s, "private", [V1, ["img/a.png", "index.html", "logo.png"]], "v2");
    s.good("check");
    s.good("publish", "other.html");
    assert.match(s.good("publish", "site").out, /^unchanged site is already at v2/);
  });

  await check("the same on a shared page: the link site serves the new spelling, and the page can be taken down" + where, () => {
    const s = setup();
    s.good("share", "site");
    s.rename("Logo.png", "logo.png");
    s.good("publish", "site", "--live");
    holds(s, "public", [V1, ["Img/a.png", "index.html", "logo.png"]], "v2");
    assert.ok(host.uploads(s.store).at(-1).files.includes("d/" + s.slug + "/logo.png"));
    s.good("unshare", "site");
    holds(s, "private", [V1, ["Img/a.png", "index.html", "logo.png"]], "taken down");
    s.good("check");
  });

  // What an earlier forge left: the stable copy's old spelling on record
  // beside the new version's. (Where case counts, the two would be two files.)
  if (IGNORES_CASE) await check("a store an earlier forge left with the old spelling is put right by the page's next publish" + where, () => {
    const s = setup();
    s.rename("Logo.png", "logo.png");
    s.good("publish", "site");
    const at = "private/d/" + s.slug + "/";
    const blob = git(s.store, ["rev-parse", "HEAD:" + at + "logo.png"]);
    git(s.store, ["rm", "-q", "--cached", at + "logo.png"]);
    git(s.store, ["update-index", "--add", "--cacheinfo", "100644," + blob + "," + at + "Logo.png"]);
    git(s.store, ["commit", "-qm", "as an earlier forge left it"]);
    respell(path.join(s.store, at), "logo.png", "Logo.png");
    const stuck = run(s.store, ["check"], { env: H });
    assert.match(stuck.err, /stable copy has a file that is in no version and was not recorded at import: Logo\.png/, "the state it was left in: " + stuck.all);
    s.src.page("site/index.html", "Site", "s, changed");
    s.good("publish", "site");
    const now = ["Img/a.png", "index.html", "logo.png"];
    holds(s, "private", [V1, now, now], "v3");
    s.good("check");
    s.good("publish", "other.html");
  });

  // Made on Linux: a frozen version with two files, and two folders, that differ
  // in capitals alone. A folder that ignores case shows one of each. (Forge on
  // Windows refuses such a store.)
  if (IGNORES_CASE && process.platform !== "win32") await check("a frozen version recorded with names that differ in capitals alone keeps every one of them when another page is published" + where, () => {
    const s = setup();
    s.src.page("site/index.html", "Site", "s, second");
    s.good("publish", "site");
    const at = "private/d/" + s.slug + "/v1/";
    const blob = git(s.store, ["rev-parse", "HEAD:" + at + "Logo.png"]);
    fs.copyFileSync(path.join(s.store, at, "Logo.png"), path.join(s.store, at, "Img", "b.png"));
    for (const f of ["logo.png", "img/b.png"]) git(s.store, ["update-index", "--add", "--cacheinfo", "100644," + blob + "," + at + f]);
    git(s.store, ["commit", "-qm", "as Linux recorded it"]);
    const recorded = () => git(s.store, ["ls-tree", "-r", "HEAD:" + at]).split("\n");
    const before = recorded();
    assert.deepStrictEqual(before.map((l) => l.split("\t")[1]).sort(), ["Img/a.png", "Logo.png", "img/b.png", "index.html", "logo.png"]);
    s.good("publish", "other.html");
    assert.deepStrictEqual(recorded(), before);
  });

  await check("a commit holds the paths it was given (additions, changes, deletions) and nothing else" + where, () => {
    const dir = tmp("paths");
    git(dir, ["init", "-q"]);
    for (const [k, v] of [["user.name", "t"], ["user.email", "t@example.invalid"], ["core.ignorecase", "true"]]) git(dir, ["config", k, v]);
    const put = (f, text) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); };
    for (const f of ["public/a", "public/gone", "private/b", "config.json", "README.md"]) put(f, "1");
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-qm", "start"]);
    for (const f of ["public/a", "public/new", "private/b", "README.md", "stray"]) put(f, "2");
    fs.rmSync(path.join(dir, "public", "gone"));
    lib.commit(dir, ["public", "config.json"], "only these");
    assert.deepStrictEqual(git(dir, ["show", "--format=", "--name-status", "HEAD"]).split("\n"), ["M\tpublic/a", "D\tpublic/gone", "A\tpublic/new"]);
    assert.deepStrictEqual(git(dir, ["ls-tree", "-r", "--name-only", "HEAD"]).split("\n"), ["README.md", "config.json", "private/b", "public/a", "public/new"]);
  });

  // What is on record stays as it was recorded: with core.autocrlf, a CRLF file taken off the record and added again comes back as LF.
  await check("a commit takes off git's record only names that changed: a respelled folder and file, a deleted file, accents in both forms and a name with a line break; every other file keeps its recorded bytes" + where, () => {
    const dir = tmp("names");
    git(dir, ["init", "-q"]);
    for (const [k, v] of [["user.name", "t"], ["user.email", "t@example.invalid"], ["core.ignorecase", "true"]]) git(dir, ["config", k, v]);
    const put = (f, text) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); };
    const odd = ["public/caf\u00e9.txt", "public/re\u0301sume\u0301.txt", "public/a 'quoted' $name.txt", ...(process.platform === "win32" ? [] : ["public/two\nlines.txt", "public/:(glob)*.txt"])];
    for (const f of ["private/x.txt", "public/Img/a.txt", "public/Img/b.txt", "public/Logo.txt", "public/Keep.txt", "public/gone.txt", ...odd]) put(f, f + "\r\n");
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-qm", "start"]);
    git(dir, ["config", "core.autocrlf", "input"]);
    const recorded = () => Object.fromEntries(git(dir, ["ls-tree", "-r", "-z", "HEAD"]).split("\0").filter(Boolean).map((l) => [l.slice(l.indexOf("\t") + 1), l.split(/\s/)[2]]));
    const before = recorded();
    respell(path.join(dir, "public"), "Img", "img");
    respell(path.join(dir, "public"), "Logo.txt", "logo.txt");
    fs.rmSync(path.join(dir, "public", "gone.txt"));
    lib.commit(dir, ["public", "private"], "respelled");
    const after = recorded();
    const kept = Object.keys(before).filter((f) => !/Img|Logo|gone/.test(f));
    assert.deepStrictEqual(Object.keys(after).sort(), [...kept, "public/img/a.txt", "public/img/b.txt", "public/logo.txt"].sort());
    assert.deepStrictEqual(kept.map((f) => [f, after[f]]), kept.map((f) => [f, before[f]]), "same names, same bytes");
    // No disk here lists accents in another form than git records, so that is asked of the comparison itself.
    assert.deepStrictEqual(lib.respelled(["caf\u00e9", "\u00c9t\u00e9", "B"], ["cafe\u0301", "e\u0301te\u0301", "b"]), ["\u00c9t\u00e9", "B"]);
    // Two names on record that differ in capitals alone, of files or folders: neither is taken off.
    assert.deepStrictEqual(lib.respelled(["v1/Logo.png", "v1/logo.png", "v2/Logo.png", "v1/Img/a", "v1/img/b"], ["v1/Logo.png", "v2/logo.png", "v1/Img/a", "v1/Img/b"]), ["v2/Logo.png"]);
  });

  host.stop();
  done();

  if (process.platform !== "linux" || IGNORES_CASE) return;
  const at = tmp("casefold");
  const mount = 'mount -t tmpfs -o casefold tmpfs "$1" && mkdir "$1/t" && chattr +F "$1/t"';
  const inside = (then) => spawnSync("unshare", ["-rm", "sh", "-c", mount + then, "sh", at, process.execPath, __filename], { encoding: "utf8", env: { ...process.env, TMPDIR: path.join(at, "t") } });
  const can = inside("");
  if (can.status !== 0) return console.log("SKIPPED: the same in a folder that really ignores case: this machine cannot mount one (" + ((can.stderr || "").trim().split("\n")[0] || (can.error && can.error.code)) + "); macOS and Windows run it in their own temp folder");
  const r = inside(' && exec "$2" "$3"');
  process.stdout.write(r.stdout);
  process.stderr.write(r.stderr);
  if (r.status !== 0) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
