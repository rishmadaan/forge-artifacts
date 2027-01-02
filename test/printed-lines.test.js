// Runnable test: node test/printed-lines.test.js
// Every place the programs print a command line that is not forge itself (a
// git line, the installer's own line, an environment variable's setting) is
// run as printed by a named check, or is a template whose placeholders a
// person fills in, or is not a line someone runs. A new place fails here until
// it is listed: write the check that runs it as printed (on Windows in
// PowerShell 5.1, and in Git Bash too when the line is valid there; a line
// valid in PowerShell only says "in PowerShell"), then list it below.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { check, done, ENGINE } = require("./helpers.js");

// A line of source that prints such a command (comments aside).
const SITE = /\bgit (?:-C|add|commit|config|push|pull|fetch|reset|rm|stash|clone|checkout|merge|rebase|remote|worktree)\b|\$env:|INSTALL \+|node \\"|\bexport [A-Z]|NAME=\\"\$\(|set FORGE_WORKSPACE|npm config/;
const SOURCES = ["bin/forge", "bin/install", ...fs.readdirSync(path.join(ENGINE, "lib")).filter((f) => f.endsWith(".js")).map((f) => "lib/" + f), ...fs.readdirSync(path.join(ENGINE, "lib", "hosts")).map((f) => "lib/hosts/" + f)];

// [file, text the source line holds, how it is covered]: { runs: [[test file, the check's name, or a part of it], ...] }, or { template | not: why }.
const COVERED = [
  ["bin/forge", 'commit -m \\"store setting\\" config.json', { runs: [["windows.test.js", "PowerShell 5.1 runs as printed the lines that commit a hand-edited config.json"], ["quoting.test.js", "the line works as printed at a path with a space"]] }],
  ["bin/forge", "Push them first, then ", { runs: [["windows.test.js", "PowerShell 5.1 runs as printed the push and pull --rebase lines"]] }],
  ["bin/forge", '" pull --rebase"', { runs: [["windows.test.js", "PowerShell 5.1 runs as printed the push and pull --rebase lines"]] }],
  ["bin/forge", "brings it back with: git stash apply --index", { runs: [["windows.test.js", "the line recover --set-aside prints to bring hand edits back runs as printed in the store, in PowerShell 5.1 and in Git Bash"]] }],
  ["bin/forge", "brings them back with: git stash apply --index", { not: "the line above with a commit id in place of the ref (no path, valid in both shells); its cause, a failed git update-ref, is made only with a shell-script git (edge-rules.test.js, macOS and Linux)" }],
  ["bin/forge", "$env:NAME = (<your secret command> NAME)", { runs: [["windows.test.js", "PowerShell 5.1 runs the printed one-run --token-name line"]] }],
  ["bin/forge", "set it in this one with $env:", { not: "a variable named in a sentence, with no value to run" }],
  ["bin/forge", "git does not know your name and email", { not: "prose naming a git commit; the two lines after it are templates" }],
  ["bin/forge", "git config --global user.name \"Your Name\"", { template: "the person's own name and email go in place of the examples" }],
  ["bin/forge", "$env:FORGE_WORKSPACE = ", { runs: [["windows.test.js", "PowerShell 5.1 runs as printed the line forge init prints when it cannot record the store"]] }],
  ["bin/forge", "is not a git checkout, so", { not: "prose" }],
  ["bin/forge", "clone it again (git clone https://github.com/rishmadaan/forge-artifacts) and run node", { template: "<that clone> is the folder the person clones into" }],
  ["bin/forge", '"git fetch exit "', { not: "what failed, in an error" }],
  ["bin/forge", "(git remote origin) to look for a release", { not: "prose" }],
  ["bin/forge", '" reset --keep "', { runs: [["update.test.js", "otherwise it says what it found and how to go back"]] }],
  ["bin/forge", "update this copy of Forge (a git checkout)", { not: "the usage text" }],
  ["bin/forge", "commit NOT KNOWN (not a git checkout)", { not: "prose in forge feedback's block" }],
  ["bin/install", '"node \\"" + (IN_HOME', { not: "the launcher file's own line, run by forge.cmd (install-windows.test.js)" }],
  ["bin/install", '"export FORGE_INVOKED_AS=" + name', { not: "the Git Bash launcher's own line, run by that launcher (install-windows.test.js)" }],
  ["bin/install", "INSTALL + \"", { runs: [["install-windows.test.js", "the installer's own line (--command forgee) runs as printed there too"]] }],
  ["lib/recover.js", '" pull --ff-only', { runs: [["windows.test.js", "PowerShell 5.1 runs as printed the push and pull --rebase lines"], ["stop.test.js", "broken config.json here, mended elsewhere"]] }],
  ["lib/git.js", "(git worktree add)", { not: "what failed, in an error" }],
  ["lib/git.js", "(git stash)", { not: "what failed, in an error" }],
  ["lib/userpath.js", "[Microsoft.Win32.Registry]::CurrentUser.CreateSubKey", { not: "a PowerShell script forge runs itself, never printed (install-windows.test.js and the CI walk run it)" }],
  ["lib/workspace.js", "git -C <store> add .gitattributes", { template: "<store> is the folder where the store already works" }],
];

// One quoting function for every command forge prints (lib/command.js): a
// second one is how a fix to the first missed the lines that used the other.
// A line of source that quotes for a shell: the POSIX quote-in-quote, a quote
// split out to be doubled or escaped, or a replace of quotes.
const QUOTER = /'\\\\''|split\("'"\)|replace\(\/'\/g|"''"/;
// bin/install's sq writes the Git Bash launcher's own text (a file, not a printed line).
const QUOTER_EXEMPT = [["bin/install", "const sq = (s) => "]];

(async () => {
  await check("one quoting function: no line outside lib/command.js quotes for a shell, but the listed exemptions", () => {
    const hits = [];
    for (const f of SOURCES.filter((x) => x !== "lib/command.js")) {
      fs.readFileSync(path.join(ENGINE, f), "utf8").split("\n").forEach((l, i) => {
        if (/^\s*\/\//.test(l) || !QUOTER.test(l) || QUOTER_EXEMPT.some(([file, text]) => file === f && l.includes(text))) return;
        hits.push(f + ":" + (i + 1) + ": " + l.trim());
      });
    }
    assert.deepStrictEqual(hits, [], "quoting outside lib/command.js:\n" + hits.join("\n"));
    assert.ok(QUOTER.test(fs.readFileSync(path.join(ENGINE, "lib", "command.js"), "utf8")), "the rule finds the quoting in lib/command.js itself");
  });

  await check("every line the programs print that runs something other than forge is run as printed by a named check, or is a listed template", () => {
    const unlisted = [];
    const used = new Set();
    for (const f of SOURCES) {
      fs.readFileSync(path.join(ENGINE, f), "utf8").split("\n").forEach((l, i) => {
        if (/^\s*\/\//.test(l) || !SITE.test(l)) return;
        const hit = COVERED.filter(([file, text]) => file === f && l.includes(text));
        if (!hit.length) unlisted.push(f + ":" + (i + 1) + ": " + l.trim());
        for (const h of hit) used.add(h);
      });
    }
    assert.deepStrictEqual(unlisted, [], "printed command lines no check runs and no entry lists:\n" + unlisted.join("\n"));
    assert.deepStrictEqual(COVERED.filter((c) => !used.has(c)).map(([f, t]) => f + ": " + t), [], "entries that match no line any more");
    for (const [f, t, how] of COVERED) {
      for (const [test, name] of how.runs || []) assert.ok(fs.readFileSync(path.join(__dirname, test), "utf8").includes(name), f + ": " + t + ": " + test + " has no check named " + JSON.stringify(name));
      assert.ok(how.runs || how.template || how.not, f + ": " + t);
    }
  });

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
