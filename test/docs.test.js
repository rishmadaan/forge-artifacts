// Runnable test: node test/docs.test.js
// The documents a stranger or an agent starts from say what they must: the
// README (install, store, hosts tested honestly, forgee, limits, platforms),
// SETUP.md (every step an agent walks a person through), the skill and the
// agent rule (forge or forgee, and how to tell), AGENTS.md as the single
// source with CLAUDE.md importing it, and an MIT LICENSE.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { check, done, ENGINE } = require("./helpers.js");

const read = (f) => fs.readFileSync(path.join(ENGINE, f), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");

(async () => {
  await check("README: what and why, install, where the store lives, hosts tested honestly, forgee, limits, macOS, Linux and Windows", () => {
    const r = flat(read("README.md"));
    for (const s of [
      "a private-by-default page publisher any AI agent can use",
      "## Install", "macOS, Linux and Windows (in PowerShell, no WSL", "bin/install",
      "## Where the store lives", "FORGE_WORKSPACE", "~/.forge", "forge store <path>",
      "### `forge` or `forgee`", 'node "$HOME/forge-artifacts/bin/install" --command forgee', "prints `Forge <version>`",
      "| `cloudflare-pages` |", "| `vercel` |", "| `netlify` |", "for real", "against a stand-in host only",
      "secretCommand", "## Page names", "^[a-z0-9][a-z0-9._-]*$",
      "forge open <name>", "## Limits", "SETUP.md", "docs/adding-a-host.md",
    ]) assert.ok(r.includes(s), "README lacks: " + s);
    assert.ok(!/<engine>\/workspace/.test(r), "the old default store location is gone");
  });

  await check("README is for a first-time reader: an example, a short command table, the clone address; the detail is in docs/reference.md", () => {
    const raw = read("README.md");
    // A landing page: pictures, badges, the comparison and the store install lines add markup, not reading; the detail stays in the reference.
    assert.ok(raw.split("\n").length < 320, "README is short: " + raw.split("\n").length + " lines");
    assert.ok(raw.includes("$ forge publish report.html\npublished report v1 (private)\nprivate: "), "a short example of a publish and its result");
    assert.ok(raw.includes("git clone https://github.com/rishmadaan/forge-artifacts"), "the clone address");
    const rows = raw.split("\n").filter((l) => l.startsWith("| `forge "));
    assert.ok(rows.length >= 8 && rows.every((l) => l.length < 300), "one short row per command");
    const rename = rows.find((l) => l.startsWith("| `forge rename")) || "";
    assert.ok(/breaks the name rule/.test(rename), "the rename row names the name-rule refusal: " + rename);
    assert.ok(raw.includes("[docs/reference.md](docs/reference.md)"), "points to the reference");
    assert.ok(!/Ask the owner first/.test(raw), "the agent rules live in the skill, not the README");
    const ref = flat(read("docs/reference.md"));
    for (const x of ["## Exit codes", "## Safety rules every writing command follows", "## Setting changes aside (only when the owner asks)", "## For a tool built on forge", "## Access model", "| `forge import "]) assert.ok(ref.includes(x), "reference lacks: " + x);
    assert.ok(!ref.includes("of the same layout"), "import is described plainly, not by a layout only an old tool had");
  });

  await check("SETUP.md walks an agent through every step, in order", () => {
    const s = flat(read("SETUP.md"));
    const steps = ["## 1. Check the prerequisites", "## 2. Install the command", "## 3. Choose where the pages live", "## 4. A first private page (no host needed)", "## 5. Pick a host and create its project and token", "## 6. Make every agent use Forge"];
    let at = -1;
    for (const h of steps) {
      const i = s.indexOf(h);
      assert.ok(i > at, "SETUP.md step missing or out of order: " + h);
      at = i;
    }
    for (const x of ["### Cloudflare Pages", "### Vercel", "### Netlify", "private repository", "secretCommand", 'bin/install" --check', "forgee", "forge open hello", "Never print a token", "forge host cloudflare-pages --project", "forge host vercel --project", "forge host netlify --project"]) assert.ok(s.includes(x), "SETUP.md lacks: " + x);
  });

  await check("the command's name comes from the owner's instructions, else the setting file's command key, else bin/install --check; the reference owns the rule and no document has an agent run forge to find out", () => {
    const ref = flat(read("docs/reference.md"));
    const i = ref.indexOf("## The command's name");
    assert.ok(i >= 0, "the reference owns the rule");
    const rule = ref.slice(i, ref.indexOf("## ", i + 5));
    let at = -1;
    for (const x of ["the owner's instructions", "the `command` key", '`node "<clone>/bin/install" --check`']) {
      const j = rule.indexOf(x);
      assert.ok(j > at, "the rule names, in order: " + x + "\n" + rule);
      at = j;
    }
    assert.ok(rule.includes("Never find out by running `forge`"), rule);
    const skill = flat(read("skills/publish/SKILL.md"));
    assert.ok(skill.includes("`forgee`"), "the skill names forgee");
    for (const [f, s] of [["skills/publish/SKILL.md", skill], ["README.md", flat(read("README.md"))], ["SETUP.md", flat(read("SETUP.md"))]]) {
      assert.ok(!s.includes("`forge --version` prints `Forge <version>` for this tool") && !s.includes("`forgee --version`") && !/To tell[^.]*`forge --version`/.test(s), f + " has an agent run forge --version to learn the name");
      assert.ok(s.includes("The command's name"), f + " points to the reference's rule");
    }
    assert.ok(!skill.includes("forge --version"), "the skill never runs forge --version");
  });

  await check("the skill sends an agent to SETUP.md when forge is not installed or has no store, and says printed commands already use the right name", () => {
    const s = flat(read("skills/publish/SKILL.md"));
    assert.ok(s.includes("**Not installed, or no store?**"), s.slice(0, 600));
    assert.ok(s.includes("`SETUP.md`") && s.includes("no store at"), "names SETUP.md and the no-store stop");
    assert.ok(s.includes("forge's own messages print the name it was started as"), "printed commands are already right");
    assert.ok(!s.includes("every message the tool prints says `forge`"), "the old instruction to retype forge's messages is gone");
  });

  await check("no message or document uses one owner's vocabulary, and the skill carries no owner status field", () => {
    // Both words are spelled in pieces so this file does not carry them either.
    const ownerWords = new RegExp("bo" + "ard card|" + "sh" + "elf", "i");
    const hits = [];
    for (const f of ["bin/forge", "bin/install", ...fs.readdirSync(path.join(ENGINE, "lib")).filter((x) => x.endsWith(".js")).map((x) => "lib/" + x), "README.md", "SETUP.md", "AGENTS.md", "docs/reference.md", "docs/adding-a-host.md", "skills/publish/SKILL.md", "workspace-template/README.md", "workspace-template/schema.md"]) {
      read(f).split("\n").forEach((l, i) => { if (ownerWords.test(l)) hits.push(f + ":" + (i + 1) + ": " + l.trim()); });
    }
    assert.deepStrictEqual(hits, [], "found:\n" + hits.join("\n"));
    assert.ok(!/^status:/m.test(read("skills/publish/SKILL.md").split("---")[1]), "the skill's front matter has no status field");
  });

  await check("no file carries a build-review label (a letter and number, with or without a letter or number after it); messages say the reason instead", () => {
    const hits = [];
    const walk = (dir, rel) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!rel && ["workspace", ".git", "node_modules", ".tmp"].includes(e.name)) continue;
        const p = path.join(dir, e.name);
        const r = rel ? rel + "/" + e.name : e.name;
        if (e.isDirectory()) walk(p, r);
        else if (e.isFile() && !/\.(gif|png)$/.test(e.name)) { // images are bytes, not text
          fs.readFileSync(p, "utf8").split("\n").forEach((l, i) => {
            if (/\b[CFNPRS][0-9]+(-[0-9]+)?[a-z]?\b/.test(l)) hits.push(r + ":" + (i + 1) + ": " + l.trim());
          });
        }
      }
    };
    walk(ENGINE, "");
    assert.deepStrictEqual(hits, [], "labels found:\n" + hits.join("\n"));
  });

  // One spelling for running the installer, in every shipped file: node and its
  // path. Typed without node (bin/install --check, ~/forge-artifacts/bin/install),
  // Windows PowerShell hands the file to Windows, which runs nothing. A command
  // is bin/install with a flag after it or a path in front of it; the name
  // alone in a sentence ("bin/install writes ...") is not one.
  await check("every shipped file runs the installer as node <its path>: no bin/install with a flag after it or a path in front, outside the listed exemptions", () => {
    // What must not change, and the launchers' marker line (the launcher's text, kept so an installed launcher stays current).
    const EXEMPT = { "gemini-extension.json": ["(bin/install --no-skill)"], "bin/install": ['" bin/install --uninstall removes it."'] };
    const NODE = /node\s+(?:\\?"[^"\n]*?|'[^'\n]*?|[^\s"'`]*?)bin[\/\\]+install/g;
    const RUN = /[^\s"'`(]+[\/\\]+bin[\/\\]+install|bin[\/\\]+install["'`]?\s+\[?--[a-z]|\b[Rr]un\s+["'`]?bin[\/\\]+install/;
    // Every file in the engine but the tests (which hold the bare form on purpose), the store and images.
    const files = [];
    const walk = (rel) => {
      for (const e of fs.readdirSync(path.join(ENGINE, rel), { withFileTypes: true })) {
        const r = rel ? rel + "/" + e.name : e.name;
        if (!rel && ["workspace", ".git", "node_modules", ".tmp", "test"].includes(e.name)) continue;
        if (e.isDirectory()) walk(r);
        else if (e.isFile() && !/\.(gif|png|ico)$/.test(e.name)) files.push(r);
      }
    };
    walk("");
    assert.ok(files.includes("README.md") && files.includes("bin/forge") && files.includes("skills/publish/SKILL.md"), "the walk finds the engine's files");
    const hits = [];
    for (const f of files) {
      let text = read(f);
      // Released CHANGELOG sections are frozen; the rule reads the Unreleased one.
      if (f === "CHANGELOG.md") text = text.slice(0, text.indexOf("\n## [", text.indexOf("## [Unreleased]")));
      for (const e of EXEMPT[f] || []) text = text.split(e).join("");
      text.split("\n").forEach((l, i) => { if (RUN.test(l.replace(NODE, ""))) hits.push(f + ":" + (i + 1) + ": " + l.trim()); });
    }
    assert.deepStrictEqual(hits, [], "the installer run without node:\n" + hits.join("\n"));
  });

  await check("SETUP's install commands work as written in bash, zsh and Windows PowerShell: node runs bin/install, the path in double quotes from $HOME; Windows needs no perl and a new terminal", () => {
    const s = flat(read("SETUP.md"));
    const two = s.split("## 2. Install the command")[1].split("## 3.")[0];
    assert.ok(two.includes('`git clone https://github.com/rishmadaan/forge-artifacts "$HOME/forge-artifacts"`'), "the clone line");
    for (const x of ['`node "$HOME/forge-artifacts/bin/install"`', '`node "$HOME/forge-artifacts/bin/install" --check`', '`node "$HOME/forge-artifacts/bin/install" --no-skill`']) assert.ok(two.includes(x), "step 2 lacks " + x);
    assert.ok(!/`~\/forge-artifacts\/bin\/install/.test(two), "no bare ~/... path PowerShell would hand to Windows");
    const win = s.split("### On Windows")[1].split("## 2.")[0];
    for (const x of ["no WSL", "Windows needs no perl", "user PATH", "open a new PowerShell window", 'bin/install" --uninstall']) assert.ok(s.includes(x), "SETUP lacks: " + x);
    assert.ok(win.includes("forge open") && win.includes("Windows browser"), "the note for Forge inside WSL");
  });

  // A document cannot carry a program's guards (which checkout this is, its
  // origin, files git ignores), so the guides never change a folder they did
  // not make, nor run anything from it: a new clone is made beside it, and
  // whether Forge is installed is the new clone's installer's answer.
  await check("SETUP, README and the skill run no git command that changes a folder (pull, reset, rm, checkout, merge); for an existing folder the README prompt and SETUP step 2 item 1 run nothing from it (no bin/install there) and clone beside it", () => {
    const MUTATES = /\bgit\s+(?:-C\s+(?:"[^"]*"|'[^']*'|\S+)\s+)?(?:pull|reset|rm|checkout|merge)\b/;
    const hits = [];
    for (const f of ["SETUP.md", "README.md", "skills/publish/SKILL.md"]) {
      const text = read(f);
      // Commands: every inline code span (fence lines removed first, so their backticks pair nothing), and every line of a fenced block.
      const code = [...flat(text.replace(/^```.*$/gm, "")).matchAll(/`([^`]+)`/g)].map((m) => m[1]);
      for (const block of text.split(/^```.*$/m).filter((x, i) => i % 2)) code.push(...block.split("\n"));
      for (const c of code) if (MUTATES.test(c)) hits.push(f + ": " + c.trim());
    }
    assert.deepStrictEqual(hits, [], "a git command that changes a folder:\n" + hits.join("\n"));
    const prompt = flat((/```text\n(Set up Forge for me:[\s\S]*?)```/.exec(read("README.md")) || [])[1] || "");
    const item1 = flat(read("SETUP.md").split("## 2. Install the command")[1].split(/^2\. /m)[0]);
    for (const [where, s] of [["README prompt", prompt], ["SETUP step 2 item 1", item1]]) {
      assert.ok(s.includes('"$HOME/forge-artifacts-2"') && s.includes("run nothing from it"), where + ": an existing folder is left as it is, and a new one cloned beside it:\n" + s);
      assert.ok(!/bin\/install/.test(s), where + " runs the installer of a folder it did not just clone:\n" + s);
    }
    assert.ok(prompt.includes("If its SETUP.md says Forge is already installed from another folder, tell me and stop there"), "the prompt stops where the installer says Forge is installed");
  });

  // The command's full path depends on the name the installer chose (forge or
  // forgee), so the guides never write it as a line to run: the installer
  // prints it ("full path"), and the guides point there.
  await check("SETUP, README and the skill never give the command's full path as a line to run; SETUP points at the installer's full path line", () => {
    const RUNNABLE = /^(?:&\s*)?["']?(?:~|\$HOME|%USERPROFILE%)[\/\\]\.local[\/\\]bin[\/\\]forgee?(?:\.cmd)?["']?(?:\s|$)/;
    const hits = [];
    for (const f of ["SETUP.md", "README.md", "skills/publish/SKILL.md"]) {
      const code = [...flat(read(f).replace(/^```.*$/gm, "")).matchAll(/`([^`]+)`/g)].map((m) => m[1]);
      for (const block of read(f).split(/^```.*$/m).filter((x, i) => i % 2)) code.push(...block.split("\n").map((l) => l.trim()));
      for (const c of code) if (RUNNABLE.test(c)) hits.push(f + ": `" + c + "`");
    }
    assert.deepStrictEqual(hits, [], "the command's full path written as a line to run:\n" + hits.join("\n"));
    assert.ok(flat(read("SETUP.md")).includes("run forge by the full path the installer printed instead, on its line `full path:`"), "SETUP points at the installer's line");
  });

  await check("SETUP never has an agent run forge --version to learn the name (another program may own it): the installer's line or bin/install --check says it", () => {
    const s = flat(read("SETUP.md"));
    assert.ok(!s.includes("forge --version") && !s.includes("forgee --version"), "SETUP runs --version");
    assert.ok(s.includes("`command: <name>`"), "names the line bin/install --check prints");
  });

  await check("SETUP step 6 branches on the installer's skipped: label, and the pasted paragraph names Forge's SKILL.md path when its skill was skipped", () => {
    const raw = read("SETUP.md");
    const s6 = flat(raw.slice(raw.indexOf("## 6. Make every agent use Forge")));
    assert.ok(s6.includes("`linked:`") && s6.includes("`skipped:`"), "step 6 reads both labels:\n" + s6.slice(0, 600));
    assert.ok(s6.includes("skills/publish/SKILL.md"), "names the skill file");
    assert.ok(s6.includes("Follow <skill> for everything else"), "the paragraph's skill is a filled-in value");
    assert.ok(!s6.includes("Follow the `publish` skill for everything else"), "never the bare name another tool's skill may answer to");
  });

  await check("SETUP step 5 in order: project, token, the token stored under a name and checked by length, then forge host, then share", () => {
    const s = flat(read("SETUP.md"));
    const order = ["## 5. Pick a host", "### Cloudflare Pages", "### Store the token under a name", "wc -c", "### Set the host", "forge host cloudflare-pages --project", "### Try sharing", "forge share hello"];
    let at = -1;
    for (const x of order) {
      const i = s.indexOf(x, at + 1);
      assert.ok(i > at, "SETUP.md step 5 out of order or missing: " + x);
      at = i;
    }
    for (const [name, kind] of [["FORGE_CLOUDFLARE_TOKEN", "cloudflare-pages"], ["FORGE_VERCEL_TOKEN", "vercel"], ["FORGE_NETLIFY_TOKEN", "netlify"]]) {
      assert.ok(read("lib/hosts/" + kind + ".js").includes('tokenName: "' + name + '"'), kind + " default token name");
      assert.ok(s.includes(name), "SETUP names " + name);
    }
  });

  await check("the reference's forge host row is two sentences and a pointer; the rest is its own section below the table", () => {
    const raw = read("docs/reference.md");
    const row = raw.split("\n").find((l) => l.startsWith("| `forge host "));
    const cell = row.split(" | ").slice(1).join(" | ").replace(/ \|$/, "");
    const sentences = cell.replace(/\(see [^)]*\)/g, "").split(/[.!?](?:\s|$)/).filter((x) => x.trim());
    assert.strictEqual(sentences.length, 2, "the row holds " + sentences.length + " sentences:\n" + cell);
    assert.ok(cell.includes("](#forge-host)"), "the row points to the section:\n" + cell);
    const parts = raw.split("\n### forge host\n");
    assert.strictEqual(parts.length, 2, "one ### forge host section");
    assert.ok(parts[0].lastIndexOf("| `forge host ") > parts[0].lastIndexOf("\n## "), "the section follows the command table");
    const sec = flat(parts[1].split(/\n## /)[0]);
    for (const x of ["--replace", "resolves to no secret", "host saved, not proven", "every public link moves to the new address", "Once replaced, about the host in use now", "which another machine set: a token problem"]) assert.ok(sec.includes(x), "the section lacks: " + x);
  });

  await check("no document says forge host prints a host's setup steps; the reference owns forge host's rules, --replace and the default token names", () => {
    for (const f of ["README.md", "SETUP.md", "docs/reference.md", "docs/adding-a-host.md", "skills/publish/SKILL.md"]) {
      assert.ok(!/prints that host's|host's (setup )?steps|setup steps/i.test(flat(read(f))), f);
    }
    const ref = flat(read("docs/reference.md"));
    for (const x of ["--replace", "every public link moves to the new address", "frozen versions keep the old address in their Markdown export", "the old address keeps serving what was deployed to it", "if forge deployed pages to that project, every page shared until then stays public there", "If that project is used for something else, forge's upload replaced what it served there: redeploy it from its own source", "FORGE_CLOUDFLARE_TOKEN", "resolves to no secret"]) assert.ok(ref.includes(x), "reference lacks: " + x);
  });

  await check("a config.json change committed by hand: SETUP, the store README and the skill each say to push it", () => {
    for (const f of ["SETUP.md", "workspace-template/README.md", "skills/publish/SKILL.md", "docs/reference.md"]) assert.ok(flat(read(f)).includes("git -C <store> push"), f + " lacks the push");
  });

  await check("README and SETUP say forge adds a dark-mode switch and Markdown buttons; SETUP renames and republishes and explains the master index line; FORGE_DEPLOY=0 is a testing switch in the reference only", () => {
    for (const f of ["README.md", "SETUP.md"]) {
      const s = flat(read(f));
      assert.ok(s.includes("dark-mode switch") && /Markdown (copy and download )?buttons/.test(s), f);
      assert.ok(!s.includes("FORGE_DEPLOY"), f + " mentions the testing switch");
    }
    const s = flat(read("SETUP.md"));
    assert.ok(s.includes("forge rename hello") && s.includes("published hello v2"), "a rename and republish step");
    assert.ok(s.includes("master index:"), "the master index line");
    assert.ok(/`FORGE_DEPLOY=0` is a testing switch/.test(flat(read("docs/reference.md"))), "the reference calls it a testing switch");
  });

  await check("AGENTS.md's frozen rule says what makes a new version (the source bytes), not that a stamp change versions every page; the reference's rename note matches the result lines", () => {
    const a = flat(read("AGENTS.md"));
    assert.ok(!a.includes("the next republish of every page becomes a new version"), "stale frozen wording");
    assert.ok(a.includes("source bytes"), a.slice(a.indexOf("Frozen"), a.indexOf("Frozen") + 500));
    const ref = flat(read("docs/reference.md"));
    assert.ok(!ref.includes("cannot be built from the final manifest"), "stale rename note");
    assert.ok(ref.includes("another machine has since renamed"), "the rename note names the line the result carries");
  });

  await check("setup wording: ids are not secrets; every machine needs the token; restart the agent when its own length check reads 0; an uncommitted edit refuses too; the setting file's XDG path; how to fix a host that was not confirmed", () => {
    const s = flat(read("SETUP.md"));
    for (const x of [
      "are ids, not secrets",
      "each machine that shares or deploys needs the token too",
      "restart the agent's session",
      "an uncommitted change to the store refuses too",
      "$XDG_CONFIG_HOME/forge/settings.json",
      "a wrong project or address: run the same forge host line with the right values and --replace",
      "a token problem: fix the token, then forge deploy",
      "if forge deployed pages to that project, every page shared until then stays public there",
      "If that project is used for something else, forge's upload replaced what it served there: redeploy it from its own source",
      "host saved, not proven",
      "a later deploy needs NAME in the environment again, or a secretCommand that answers NAME",
    ]) assert.ok(s.includes(x), "SETUP.md lacks: " + x);
    // The host section is short steps, not one long block.
    const hostSection = read("SETUP.md").split("### Set the host")[1].split("### Try sharing")[0];
    for (const step of ["The default name.", "A name of your own.", "Success.", "Not proven.", "Replacing a host."]) {
      assert.ok(new RegExp("^\\d+\\. \\*\\*" + step.replace(".", "\\.") + "\\*\\*", "m").test(hostSection), "SETUP's host section lacks the step: " + step);
    }
    // The old advice told the person to delete a project forge may still deploy to.
    for (const f of ["README.md", "SETUP.md", "docs/reference.md", "skills/publish/SKILL.md", "bin/forge"]) {
      assert.ok(!/until (its|that) project is (deleted|delete)/.test(flat(read(f))), f + " still says a project keeps serving until it is deleted");
    }
    const r = flat(read("README.md"));
    for (const n of ["FORGE_CLOUDFLARE_TOKEN", "FORGE_VERCEL_TOKEN", "FORGE_NETLIFY_TOKEN"]) assert.ok(r.includes(n), "README's host table lacks the default name " + n);
  });

  await check("exit 0 on a store with no host reads no link site: the reference and bin/forge's header say so", () => {
    assert.ok(flat(read("docs/reference.md")).includes("On a store with no host, exit 0 reads no link site"), "reference");
    assert.ok(flat(read("bin/forge")).includes("on a store with no host, 0 reads no link site"), "bin/forge header");
  });

  await check("versions: the CHANGELOG's sections and links, the reference's update row and releases section, SETUP's update step, AGENTS.md's release steps, USAGE's update line", () => {
    const c = read("CHANGELOG.md");
    for (const x of ["Semantic Versioning", "Keep a Changelog", "forge update", "\n## [Unreleased]\n", "\n[Unreleased]: https://github.com/rishmadaan/forge-artifacts/compare/"]) assert.ok(c.includes(x), "CHANGELOG lacks: " + x);
    for (const m of c.matchAll(/^## \[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}$/gm)) {
      assert.ok(c.includes("\n[" + m[1] + "]: https://github.com/rishmadaan/forge-artifacts/releases/tag/v" + m[1] + "\n"), "CHANGELOG lacks the link for " + m[1]);
    }
    const ref = flat(read("docs/reference.md"));
    for (const x of ["| `forge update [--check]` |", "## Versions and releases", "Watch, then Custom, tick Releases", "`CHANGELOG.md`"]) assert.ok(ref.includes(x), "reference lacks: " + x);
    assert.ok(flat(read("SETUP.md")).includes("## 7. Later: updating Forge"), "SETUP's update step");
    const a = flat(read("AGENTS.md"));
    assert.ok(a.indexOf("## Releasing") >= 0 && a.indexOf("CHANGELOG.md", a.indexOf("## Releasing")) < a.indexOf("scripts/release.sh X.Y.Z"), "AGENTS.md: CHANGELOG first, then the release script");
    assert.match(spawnSync(process.execPath, [path.join(ENGINE, "bin", "forge"), "--help"], { encoding: "utf8" }).stdout, /^ {2}update \[--check\] /m, "USAGE lists update");
  });

  await check("exit codes: README, USAGE, the publish skill and the reference give them as the codes of the commands that write the store, and say forge update has its own", () => {
    const readme = flat(read("README.md"));
    assert.ok(readme.includes("Every command that writes the store ends with one exit code: 0 finished; 1 refused, nothing changed;"), "README scopes the codes");
    assert.ok(readme.includes("`forge update` changes Forge itself, not the store, and has its own exit codes (in the reference): its exit 1 does not always mean nothing changed."), "README: update's own codes");
    const help = flat(spawnSync(process.execPath, [path.join(ENGINE, "bin", "forge"), "--help"], { encoding: "utf8" }).stdout);
    assert.ok(help.includes("Exit codes of the commands that write the store: 0 finished; 1 refused, nothing changed;"), "USAGE scopes the codes");
    assert.ok(help.includes("update has its own exit codes (docs/reference.md): its exit 1 can come after this copy of Forge moved."), "USAGE: update's own codes");
    const skill = flat(read("skills/publish/SKILL.md"));
    assert.ok(skill.includes("Read the exit code first (these are the codes of the commands that write the store; `forge update` has its own, in the reference's update row, and its exit 1 can come after this copy of Forge moved):"), "the skill scopes the codes");
    const ref = flat(read("docs/reference.md"));
    assert.ok(ref.includes("These are the codes of the commands that write the store, and of `forge check`. `forge update` changes Forge itself and has its own codes, in its row of the command table."), "the reference scopes its table");
  });

  await check("earlier versions: README, the reference and the changelog give the rule (newest only, --all-versions, never one taken down by name); the skill asks the version first and keeps the old warning for an older Forge", () => {
    const readme = flat(read("README.md"));
    for (const x of ["- **Earlier versions**: on a private page, `forge share <name>` shares the newest version only and prints the ones it kept private. To share those too, add `--all-versions` while the page is private (on a shared page, `forge unshare <name>` first). On a page already shared, it leaves the public versions as they are and lists them. It never brings back a version you took down by name (`--version N`).", "Forge before 0.3.0 shares every version."]) assert.ok(readme.includes(x), "README's bullet lacks: " + x);
    for (const f of ["README.md", "docs/reference.md"]) assert.ok(read(f).includes("| `forge share <name> [--all-versions] [note]` |"), f + ": the share row");
    assert.ok(flat(read("CHANGELOG.md")).includes("**Update every machine that uses the same store.**"), "the changelog says to update every machine");
    const skill = flat(read("skills/publish/SKILL.md"));
    const at = ["first run `<command> --version`, with the command's name you found above", "**0.3.0 or newer:** `forge share <name> [note]` on a private page shares the newest version only; on a page already shared it leaves its public versions as they are and lists them.", "every `kept private:`, `held back:`, `also public:` and `also shared:` line",
      "Add `--all-versions` only when the owner asks for earlier versions to be public too.", "**Older than 0.3.0:**",
      "Before sharing a page with more than one version, tell the owner its earlier versions go public too, and offer to keep one off (`forge unshare <name> --version N` before sharing, which needs a host set; after sharing it takes the version down, but it was public until then) or to publish a clean copy under a new `--name`."].map((x) => { assert.ok(skill.includes(x), "the skill's share step lacks: " + x); return skill.indexOf(x); });
    assert.deepStrictEqual(at, [...at].sort((a, b) => a - b), "in that order");
    const older = skill.slice(at[4], skill.indexOf("4. **Take something down:**"));
    assert.ok(older.length > 0 && !older.includes("--all-versions"), "no new flag for an older Forge, which takes it as a note");
    const step = (from, to) => skill.slice(skill.indexOf(from), skill.indexOf(to));
    assert.ok(step("On yes, add --live.", "2. **Hand over").includes("pass on to the owner any `still public:` or `also shared:` line"), "the update step says what to pass on");
    assert.ok(step("3. **Share only", "**0.3.0 or newer:**").includes("Sharing a folder publishes every file in it"), "the share step names a folder's other files");
    assert.ok(step("4. **Take something down:**", "5. **Rename:**").includes("run this with 0.3.0 or newer: an older Forge says it is already done and records nothing"), "the take-down step names the older Forge");
    assert.ok(!/<command> --help|forge \S+ (--help|-h)\b/.test(skill), "the skill never suggests a command with --help after it: an older Forge acts on it");
  });

  await check("SETUP step 5 says to use a new, empty project before any host's steps, and in each host's; Try sharing shows the kept version; what each free plan allows is said first", () => {
    const s = flat(read("SETUP.md"));
    const five = s.slice(s.indexOf("## 5. Pick a host"), s.indexOf("## 6. "));
    const plans = five.slice(0, five.indexOf("### Cloudflare Pages"));
    assert.ok(!/free plans that are enough/.test(plans) && plans.includes('"You shall only use the Services under a Hobby plan for your personal or non-commercial use"') && plans.includes("accounts made since 4 September 2025, 300 credits a month"), "what each free plan allows:\n" + plans);
    const warning = five.indexOf("Create a new, empty project used only for Forge. Never use a project that already serves a site: Forge's upload replaces what it serves.");
    assert.ok(warning > 0 && warning < five.indexOf("### Cloudflare Pages"), "before the project is chosen");
    for (const h of ["### Cloudflare Pages", "### Vercel", "### Netlify"]) assert.ok(/^### [A-Za-z ]+ 1\. Create a new, empty /.test(five.slice(five.indexOf(h))), h + ": its first step");
    assert.ok(five.slice(five.indexOf("### Try sharing")).includes("shared hello (latest v2) kept private: v1 (only the newest version is shared) public: "), "the share's output");
  });

  await check("AGENTS.md is the single source, CLAUDE.md imports it, LICENSE is MIT", () => {
    assert.strictEqual(read("CLAUDE.md").trim(), "@AGENTS.md");
    assert.ok(read("AGENTS.md").includes("Forge"));
    const l = read("LICENSE");
    assert.ok(l.startsWith("MIT License") && l.includes("Permission is hereby granted, free of charge"));
  });

  // Last, so a part that is gone fails its own check above before the links to it do.
  await check("a stranger's first screen: what Forge is, whether it is for them and what a link needs, before any install step; the sharing prompt keeps its promises; every link inside the documents resolves", () => {
    const raw = read("README.md");
    const first = flat(raw.slice(0, raw.indexOf("## Try Forge")));
    for (const x of ["Forge saves the reports, plans and decks your AI writes as web pages", "### Is it for you?", "- **Yes**, if", "- **Not yet**, if", "- **To send a link** you also need three things from a host (Cloudflare Pages, Vercel or Netlify): an account, a new, empty project, and a token", "docs/assets/example-page.png"]) assert.ok(first.includes(x), "the first screen lacks: " + x);
    assert.ok(!/forge-artifacts-2|forgee|perl|PATH/.test(first), "no setup detail before the install steps");
    const prompt = flat((/```text\n(Set up sharing for Forge:[\s\S]*?)```/.exec(raw) || [])[1] || "");
    for (const x of ["in a new, empty project: never one that already serves a site, because the upload replaces it.", "I sign in and create the token myself: never ask me to paste it into this chat.", "never run forge to guess", "Share nothing until I ask."]) assert.ok(prompt.includes(x), "the sharing prompt lacks: " + x);
    // GitHub's own rule for a heading's link: lower case, punctuation gone, spaces to dashes.
    const anchors = (f) => [...read(f).matchAll(/^#+ (.+)$/gm)].map((m) => m[1].toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-")).concat([...read(f).matchAll(/<a id="([^"]+)"/g)].map((m) => m[1]));
    for (const f of ["README.md", "SETUP.md", "docs/reference.md"]) {
      for (const [, to] of read(f).matchAll(/(?:\]\(|href="|src(?:set)?=")(?!https?:)([^)"\s]+)/g)) {
        const [file, hash] = to.split("#");
        const target = file ? path.posix.join(path.posix.dirname(f), file) : f;
        assert.ok(fs.existsSync(path.join(ENGINE, target)), f + " points at a missing file: " + to);
        if (hash) assert.ok(anchors(target).includes(hash), f + " points at a missing part: " + to);
      }
    }
    for (const old of ["try-forge", "quick-start", "private-until-you-share", "install", "forge-or-forgee", "hosts", "forge-and-chat-app-artifacts"]) assert.ok(anchors("README.md").includes(old), "an address others link to is gone: #" + old);
  });

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
