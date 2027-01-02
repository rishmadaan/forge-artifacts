// Runnable test: node test/stray-words.test.js
// A question never acts, and a mistyped option is never swallowed: a command
// line holding --help or -h changes no store, setting, folder or link site,
// for any command and wherever it stands; and a word starting with a dash
// that share, init, deploy, sync or regenerate does not know is refused.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { check, done, run, runAsync, git, makeStore, makeSrc, treeState, tmp, twoMachines } = require("./helpers.js");
const { startFakeHost } = require("./fakehost.js");

(async () => {
  const host = await startFakeHost();

  // A place where every command below would do something: a private and a
  // shared page, each with a changed source; a share whose upload failed (so
  // a deploy uploads); a remote this copy is behind (so a sync moves it).
  async function place() {
    const { a, b } = twoMachines(() => host.store());
    const src = makeSrc();
    const home = tmp("home");
    const env = { ...host.env(), HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, ".config") };
    for (const n of ["draft", "public"]) src.page(n + ".html", n, "one");
    const go = async (store, code, ...args) => { const r = await runAsync(store, args, { cwd: src.dir, env }); assert.strictEqual(r.status, code, args.join(" ") + ": " + r.all); };
    await go(a, 0, "publish", "draft.html");
    await go(a, 0, "publish", "public.html");
    host.mode(a, "fail-before");
    await go(a, 3, "share", "public");
    host.mode(a, null);
    src.page("other.html", "other", "one");
    await go(b, 0, "sync");
    await go(b, 0, "publish", "other.html", "--name", "elsewhere");
    fs.rmSync(path.join(host.root, host.projectOf(a), "site"), { recursive: true, force: true });
    for (const n of ["draft", "public"]) src.page(n + ".html", n, "two");
    const state = () => ({
      store: treeState(a), head: git(a, ["rev-parse", "HEAD"]), remote: git(a, ["ls-remote", "origin"]), folder: treeState(src.dir), folders: fs.readdirSync(src.dir),
      home: treeState(home), uploads: host.log(host.projectOf(a), "attempts").length, live: host.live(a),
    });
    return { a, src, env, state, run: (args, store = a) => runAsync(store, args, { cwd: src.dir, env }) };
  }

  await check("a command line holding --help or -h changes no store, setting, folder or link site: every command, wherever it stands", async () => {
    const p = await place();
    const other = makeStore();
    const COMMANDS = [
      ["share", "draft"], ["share", "draft", "a note"], ["share", "draft", "--all-versions"], ["publish", "draft.html"], ["publish", "public.html", "--live"],
      ["unshare", "public"], ["unshare", "draft", "--version", "1"], ["rename", "draft", "plan"], ["regenerate"], ["deploy"], ["sync"], ["recover", "--set-aside"],
      ["import", "site", "manifest.json", "--source-root", "."], ["host", "netlify", "--project", "p", "--url", "https://x.example", "--replace"],
      ["init"], ["init", "new-store"], ["store"], ["store", other], ["update"], ["update", "--check"], ["feedback"], ["open", "draft"], ["list", "--live"], ["check"],
    ];
    const before = p.state();
    const lines = [];
    for (const c of COMMANDS) {
      for (const h of ["--help", "-h"]) for (let at = 0; at <= c.length; at++) lines.push([c[0], [...c.slice(0, at), h, ...c.slice(at)]]);
      lines.push([c[0], ["help", ...c]]);
    }
    // Groups of eight at a time, half of them where there is no store at all.
    const none = path.join(tmp("none"), "x");
    for (let i = 0; i < lines.length; i += 8) {
      await Promise.all(lines.slice(i, i + 8).map(async ([cmd, args], j) => {
        const r = await p.run(args, j % 2 ? none : p.a);
        assert.deepStrictEqual([r.status, r.err], [0, ""], args.join(" ") + ": " + r.all);
        assert.ok(r.out.startsWith("usage: forge " + cmd) && r.out.endsWith("\nmore: forge --help\n"), args.join(" ") + " prints that command's help: " + r.out);
      }));
      assert.deepStrictEqual(p.state(), before, "changed by one of: " + lines.slice(i, i + 8).map((l) => l[1].join(" ")).join(" | "));
    }
    assert.ok(!fs.existsSync(none), "no store is made where there was none");
  });

  await check("one command's help is that command's part of the full text, so the two never differ; share's names --all-versions", () => {
    const full = run(tmp("x"), ["--help"]).out;
    assert.strictEqual(run(tmp("x"), ["help"]).out, full);
    const names = full.split("\n\n")[1].split("\n").map((l) => /^ {2}(\S+)/.exec(l)).filter(Boolean).map((m) => m[1]);
    assert.ok(names.length >= 18, names.join(" "));
    let covered = 0;
    for (const n of names) {
      const r = run(tmp("x"), ["help", n]);
      const said = r.out.trimEnd().split("\n").slice(0, -1).map((l, i) => (i ? l.trim() : l.replace("usage: forge ", "")));
      assert.ok(r.status === 0 && said.length > 1, n + ": " + r.all);
      for (const l of said) assert.ok(full.includes(l), n + ": not in the full text: " + l);
      covered += said.length;
    }
    assert.ok(covered >= full.split("\n\n")[1].split("\n").length, "every line of the command list is in one command's help");
    assert.strictEqual(run(tmp("x"), ["help", "share"]).out, "usage: forge share <name> [--all-versions] [note]\n  put a page's newest version on the link site and print its public link (needs a host)\n" +
      "  --all-versions   also share the earlier versions share would hold back\nmore: forge --help\n");
    const bad = run(tmp("x"), ["nosuch", "--help"]);
    assert.ok(bad.status === 1 && bad.err.startsWith("unknown command: nosuch\n"), bad.all);
  });

  await check("a token pasted beside --help, or as the first word, is still refused first, with the advice to revoke it, and never printed", () => {
    const store = makeStore();
    const T = "Zx9Yw8Vu7Ts6Rq5Po4Nm3Lk2Ji1Hg0Fe";
    for (const args of [["share", "b", "--token-name", T, "--help"], ["share", "b", "-h", "--token-name=" + T], ["help", "deploy", "--token-name", T],
      ["--token-name=" + T, "--help"], ["--token-name=" + T], ["--token-name", T],
      ["host", "netlify", "--project", "p", "--url", "https://x.example", "--token-name", T, "--help"], ["host", "--help", "--token-name=" + T], ["host", "netlify", "-h", "--token-name", T]]) {
      const r = run(store, args);
      assert.deepStrictEqual([r.status, r.out], [1, ""], args.join(" ") + ": " + r.all);
      assert.match(r.err, /revoke it and create a new one/, args.join(" "));
      assert.ok(!r.all.includes(T), args.join(" ") + ": printed: " + r.all);
    }
  });

  await check("share, init, deploy, sync and regenerate refuse a word starting with any dash, wherever it stands, and change nothing", async () => {
    const p = await place();
    const before = p.state();
    const words = ["--latest-only", "-help", "-", "--All-versions", ...["\u2010", "\u2011", "\u2012", "\u2013", "\u2014", "\u2015", "\u2212"].map((d) => d + "all-versions")];
    const lines = [];
    for (const w of words) {
      for (const args of [["share", "draft", w], ["share", w, "draft"], ["share", "draft", "--all-versions", "sent", w], ["init", w], ["deploy", w], ["sync", w], ["regenerate", w]]) lines.push([w, args]);
    }
    for (let i = 0; i < lines.length; i += 7) {
      await Promise.all(lines.slice(i, i + 7).map(async ([w, args]) => {
        const r = await p.run(args);
        assert.deepStrictEqual([r.status, r.out], [1, ""], args.join(" ") + ": " + r.all);
        assert.ok(r.err.startsWith("refusing: " + args[0] + " does not know " + w + "; nothing was changed. "), args.join(" ") + ": " + r.err);
      }));
      assert.deepStrictEqual(p.state(), before, "changed by one of: " + lines.slice(i, i + 7).map((l) => l[1].join(" ")).join(" | "));
    }
    assert.ok((await p.run(["share", "draft", "--latest-only"])).err.endsWith("Its only option is --all-versions.\nNo word in a note may start with a dash.\n"));
  });

  await check("a dash inside a note is fine, and the note is kept as typed", () => {
    const store = makeStore();
    const src = makeSrc();
    src.page("plan.html", "Plan", "p");
    assert.strictEqual(run(store, ["publish", "plan.html"], { cwd: src.dir }).status, 0);
    for (const note of ["sent - final", "to-do \u2013 done"]) {
      const r = run(store, ["share", "plan", note, "v-2"]);
      assert.strictEqual(r.status, 0, r.all);
      assert.strictEqual(JSON.parse(fs.readFileSync(path.join(store, "manifest.json"), "utf8")).deliverables.plan.shared.pop().note, note + " v-2");
    }
  });

  host.stop();
  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
