// Runnable test: node test/census.test.js
// Every command in the documents a newcomer or an agent follows (SETUP.md,
// README.md, the publish skill), judged by the real shells: each must parse
// and its first word must resolve in every shell its label does not exclude.
//  - A command is a code span or a fenced line of two words or more whose
//    first word resolves as a program, builtin or alias in a shell available
//    here (run from an empty folder), or is a path; one word alone is a name.
//    Placeholders (<name>) are filled in first.
//  - Its label is decidable only: the fence's language, else the nearest
//    shell name before it in its paragraph or list item (PowerShell; Git Bash,
//    bash, zsh, sh; the Command Prompt, which is judged by neither). No label:
//    every shell. forge's own output quoted in a document is listed in OUTPUT.
//  - Judges: bash (bash -n, command -v; Git Bash on Windows) everywhere;
//    Windows PowerShell 5.1 on Windows (its parser, Get-Command, and a program
//    must carry an extension in PATHEXT: an extensionless file is handed to
//    Windows, which runs nothing, the way bin/install once failed there).
// Each shell finds forge as installed (a stand-in forge and forge.cmd first on
// PATH); PowerShell's PATH is what a new terminal on a person's machine holds
// (Windows, node, Git's cmd folder, and the user PATH's default WindowsApps
// folder, where winget is), not the runner's.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { check, done, tmp, ENGINE, WIN } = require("./helpers.js");

const DOCS = ["SETUP.md", "README.md", "skills/publish/SKILL.md"];
// forge's output, quoted in the documents: not commands.
const OUTPUT = ["link site: none", "host set: ...", "host saved, not proven: ..."];
const SHELL = [[/PowerShell/g, "powershell"], [/Command Prompt/g, "cmd"], [/Git Bash|\bbash\b|\bzsh\b|\bsh\b/g, "bash"]];

// Every span in a document: { doc, line, text, label }.
function spans(doc, text) {
  const out = [];
  const lineOf = (i) => text.slice(0, i).split("\n").length;
  // Fenced blocks: one span per command line (a line ending in && | or \ goes on).
  for (const m of text.matchAll(/^( *)```(\w*)\n([\s\S]*?)^ *```/gm)) {
    const lang = m[2];
    if (lang === "text") continue; // words for an agent to read, not commands
    let at = lineOf(m.index) + 1;
    let cur = null;
    for (const l of m[3].split("\n")) {
      const t = l.trim().replace(/\s+#.*$/, "");
      if (cur) cur.text += " " + t;
      else if (t && !t.startsWith("#")) cur = { doc, line: at, text: t, label: lang === "sh" || lang === "bash" ? "bash" : lang === "powershell" ? "powershell" : null };
      if (cur && !/(&&|\||\\)$/.test(cur.text)) { out.push(cur); cur = null; }
      at++;
    }
  }
  // Inline spans outside fences, each labelled by its paragraph.
  const bare = text.replace(/^ *```[\s\S]*?^ *```/gm, (f) => f.replace(/[^\n]/g, " "));
  let start = 0;
  for (const para of bare.split(/\n\s*\n|\n(?=\s*(?:\d+\.|-) )/)) {
    const at = bare.indexOf(para, start);
    start = at + para.length;
    for (const m of para.matchAll(/`([^`]+)`/g)) {
      let label = null;
      let best = -1;
      for (const [re, name] of SHELL) for (const s of para.slice(0, m.index).matchAll(re)) if (s.index > best) { best = s.index; label = name; }
      out.push({ doc, line: lineOf(at + m.index), text: m[1].replace(/\s+/g, " ").trim(), label });
    }
  }
  return out;
}
// Placeholders filled in: <name> and "<the clone>" become plain words.
const fill = (s) => s.replace(/<[^<>]*>/g, "x");

// A folder with stand-ins for an installed forge (sh and .cmd).
const stub = tmp("census");
fs.writeFileSync(path.join(stub, "forge"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
fs.writeFileSync(path.join(stub, "forge.cmd"), "@exit /b 0\r\n");
const empty = tmp("census-cwd"); // a relative name in a span resolves against nothing

// bash: Git Bash's on Windows.
const BASH = WIN ? (() => {
  let d = path.dirname(spawnSync("where", ["git"], { encoding: "utf8" }).stdout.split(/\r?\n/)[0]);
  while (!fs.existsSync(path.join(d, "bin", "bash.exe")) && path.dirname(d) !== d) d = path.dirname(d);
  return path.join(d, "bin", "bash.exe");
})() : "bash";

// One run per shell for all spans: { parses, resolves, first } for each.
function judgeBash(list) {
  // One file per span, read whole by bash: no other tool needed.
  const dir = path.join(stub, "spans");
  fs.mkdirSync(dir);
  list.forEach((s, i) => fs.writeFileSync(path.join(dir, String(i).padStart(4, "0")), s));
  const script = 'u() { cygpath -u "$1" 2>/dev/null || printf %s "$1"; }\nPATH="$(u "$STUB"):$PATH"\n' +
    'for f in "$(u "$SPANS")"/*; do s="$(cat "$f")"; if bash -n -c "$s" 2>/dev/null; then p=1; else p=0; fi\n' +
    'set -f; set -- $s; set +f; w="$1"; if [ -n "$w" ] && command -v -- "$w" >/dev/null 2>&1; then r=1; else r=0; fi; echo "$p $r"; done\n';
  const r = spawnSync(BASH, ["-c", script], { cwd: empty, encoding: "utf8", env: { ...process.env, STUB: stub, SPANS: dir } });
  const rows = r.stdout.trim().split(/\r?\n/);
  assert.strictEqual(rows.length, list.length, "bash judged every span:\n" + r.stdout + r.stderr);
  return rows.map((l) => { const [p, rv] = l.split(" "); return { parses: p === "1", resolves: rv === "1" }; });
}
function judgePowerShell(list) {
  const file = path.join(stub, "spans.json");
  fs.writeFileSync(file, JSON.stringify(list));
  const sys = process.env.SystemRoot || "C:\\Windows";
  const gitCmd = path.join(path.dirname(path.dirname(BASH)), "cmd");
  const apps = process.env.LOCALAPPDATA ? [path.join(process.env.LOCALAPPDATA, "Microsoft", "WindowsApps")] : [];
  const PATH = [stub, path.join(sys, "System32"), sys, path.join(sys, "System32", "WindowsPowerShell", "v1.0"), path.dirname(process.execPath), gitCmd, ...apps].join(";");
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$exts = $env:PATHEXT.ToLower().Split(';')",
    "$out = foreach ($s in (Get-Content -Raw -Encoding UTF8 $env:SPANS | ConvertFrom-Json)) {",
    "  $t = $null; $e = $null",
    "  $ast = [System.Management.Automation.Language.Parser]::ParseInput($s, [ref]$t, [ref]$e)",
    "  $cmd = $ast.Find({ param($n) $n -is [System.Management.Automation.Language.CommandAst] }, $true)",
    "  $w = if ($cmd) { $cmd.GetCommandName() } else { $null }",
    "  $c = if ($w) { Get-Command -Name $w -ErrorAction SilentlyContinue | Select-Object -First 1 } else { $null }",
    "  $ok = [bool]$c -and ($c.CommandType -ne 'Application' -or $exts -contains [IO.Path]::GetExtension($c.Source).ToLower())",
    "  '' + [int]($e.Count -eq 0) + ' ' + [int]$ok + ' ' + $(if ($c) { $c.CommandType } else { '-' })",
    "}",
    "$out -join \"`n\"",
  ].join("\n");
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { cwd: empty, encoding: "utf8", env: { ...process.env, PATH, SPANS: file } });
  const rows = r.stdout.trim().split(/\r?\n/);
  assert.strictEqual(rows.length, list.length, "PowerShell judged every span:\n" + r.stdout + r.stderr);
  return rows.map((l) => { const [p, rv, kind] = l.split(" "); return { parses: p === "1", resolves: rv === "1", kind }; });
}

(async () => {
  await check("every command in SETUP.md, README.md and the publish skill parses and resolves in every shell its label does not exclude (bash" + (WIN ? ", Git Bash and Windows PowerShell 5.1" : "") + ")", () => {
    const all = DOCS.flatMap((d) => spans(d, fs.readFileSync(path.join(ENGINE, d), "utf8")));
    const texts = all.map((s) => fill(s.text));
    const judges = { bash: judgeBash(texts) };
    if (WIN) judges.powershell = judgePowerShell(texts);
    const rows = [];
    const failed = [];
    all.forEach((s, i) => {
      const words = texts[i].split(" ");
      if (words.length < 2 || OUTPUT.includes(s.text)) return; // a name, or forge's output
      if (!/[\\/]/.test(words[0]) && !Object.values(judges).some((j) => j[i].resolves)) return; // not a command
      const verdict = Object.entries(judges).filter(([name]) => !s.label || s.label === name).map(([name, j]) => [name, j[i].parses && j[i].resolves]);
      if (s.label === "cmd") return;
      rows.push(s.doc + ":" + s.line + " [" + (s.label || "any") + "] " + verdict.map(([n, ok]) => n + "=" + (ok ? "ok" : "FAIL")).join(" ") + "  " + s.text);
      if (verdict.some(([, ok]) => !ok)) failed.push(rows[rows.length - 1]);
    });
    console.log("  " + rows.length + " commands judged" + (process.env.FORGE_CENSUS_TABLE ? ":\n    " + rows.join("\n    ") : ""));
    assert.ok(rows.length > 20, "the census found the documents' commands: " + rows.length);
    assert.deepStrictEqual(failed, [], failed.length + " commands fail a shell their label does not exclude:\n" + failed.join("\n"));
  });

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
