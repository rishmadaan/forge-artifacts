// Runnable test: node test/install-windows.test.js
// bin/install on Windows (elsewhere it says so and stops; install.test.js
// covers macOS and Linux), against a scratch home folder only. The user PATH
// is a scratch file here (FORGE_TEST_USER_PATH, lib/userpath.js), so no test
// reads or changes the real one; the CI walk exercises the real one on a
// throwaway machine.
//  - the command is two launcher files in ~\.local\bin: forge.cmd (PowerShell,
//    the Command Prompt) and forge (Git Bash, which stops with one line when
//    Linux or macOS runs it, and runs under any other system name); its text
//    for a clone in the home folder is the fixture install.test.js puts on a
//    Linux PATH; each is "ours" when it carries Forge's mark and names
//    this checkout, so an earlier installer's text is rewritten and another
//    checkout's or tool's file is refused; each runs this checkout's bin/forge
//    under the installed name, from a home folder named with a letter outside
//    ASCII too, and never a node.exe stand-in in the current folder;
//  - the skill links are junctions to absolute paths;
//  - the command folder is added to the user PATH only when missing, recorded,
//    and --uninstall removes that entry only, every other entry kept as written;
//  - nothing it did not make is replaced or removed;
//  - an earlier clone whose files git left with CRLF line ends is refused,
//    saying to clone fresh, with no git line to run;
//  - a clone whose installer finds Forge's command written for another clone
//    says Forge is already installed from there, changing nothing.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { check, done, tmp, ENGINE, WIN, GIT_ENV, skipFile } = require("./helpers.js");

if (!WIN) skipFile("Windows only");

const INSTALL = path.join(ENGINE, "bin", "install");
const SYSTEM = [path.join(process.env.SystemRoot || "C:\\Windows", "System32"), path.dirname(process.execPath)];
// One scratch machine: a home folder and a user PATH file holding `user` at the start.
function machine(user = "%USERPROFILE%\\AppData\\Local\\Microsoft\\WindowsApps;", sub = "") {
  const home = sub ? path.join(tmp("winhome"), sub) : tmp("winhome");
  fs.mkdirSync(home, { recursive: true });
  const up = path.join(home, "user-path.txt");
  fs.writeFileSync(up, user);
  const install = (...args) => {
    const pathDirs = Array.isArray(args[0]) ? args.shift() : [];
    const r = spawnSync(process.execPath, [INSTALL, ...args], { env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, ".config"), FORGE_TEST_USER_PATH: up, PATH: [...pathDirs, ...SYSTEM].join(";") }, encoding: "utf8" });
    return { status: r.status, out: r.stdout, err: r.stderr };
  };
  const bin = path.join(home, ".local", "bin");
  return {
    home, bin, install,
    userPath: () => fs.readFileSync(up, "utf8"),
    setUserPath: (v) => fs.writeFileSync(up, v),
    launcher: (name = "forge") => path.join(bin, name + ".cmd"),
    shLauncher: (name = "forge") => path.join(bin, name),
    agents: path.join(home, ".agents", "skills", "publish"),
    claude: path.join(home, ".claude", "skills", "publish"),
    settings: () => { const f = path.join(home, ".config", "forge", "settings.json"); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null; },
  };
}
// What makes a launcher this checkout's: Forge's mark first, and its own line naming the checkout.
const CMD_MARK = "@echo off\r\nrem Forge's command, written by Forge's bin/install;";
const SH_MARK = "#!/bin/sh\n# Forge's command, written by Forge's bin/install;";
const ours = (file, engine = ENGINE) => {
  const t = fs.readFileSync(file, "utf8");
  const cmd = file.endsWith(".cmd");
  return t.startsWith(cmd ? CMD_MARK : SH_MARK) && t.split(/\r?\n/).includes((cmd ? "rem " : "# ") + "Forge checkout: " + engine) && (cmd || !t.includes("\r"));
};
// Run a launcher the way a terminal does (through cmd.exe), with PATH holding node.
function runLauncher(file, args, opts = {}) {
  const r = spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "\"\"" + file + "\" " + args + "\""], { windowsVerbatimArguments: true, cwd: opts.cwd, env: { ...process.env, FORGE_WORKSPACE: path.join(tmp("nostore"), "absent"), ...opts.env }, encoding: "utf8" });
  return { status: r.status, out: r.stdout, err: r.stderr };
}
// The folders the command runs from are copied one by one (a test run's scratch folder may sit inside the engine),
// file by file as bin/forge copies (on the runner, node found no bin/install in a copy made under Zoë Q by cpSync with no filter).
const copyTree = (from, to) => { fs.mkdirSync(to, { recursive: true }); for (const e of fs.readdirSync(from, { withFileTypes: true })) (e.isDirectory() ? copyTree : fs.copyFileSync)(path.join(from, e.name), path.join(to, e.name)); };
// Git Bash: bash.exe of the Git for Windows that runs git here.
const BASH = (() => {
  let d = path.dirname(spawnSync("where", ["git"], { encoding: "utf8" }).stdout.split(/\r?\n/)[0]);
  while (!fs.existsSync(path.join(d, "bin", "bash.exe")) && path.dirname(d) !== d) d = path.dirname(d);
  return path.join(d, "bin", "bash.exe");
})();
// Run the sh launcher in Git Bash, a folder of stand-ins first on its PATH when given.
function runInBash(file, args, opts = {}) {
  const r = spawnSync(BASH, ["-c", (opts.first ? "PATH=\"$(cygpath -u \"$FIRST\"):$PATH\"; " : "") + "\"$(cygpath -u \"$LAUNCHER\")\" " + args], { env: { ...process.env, FORGE_WORKSPACE: path.join(tmp("nostore"), "absent"), LAUNCHER: file, FIRST: opts.first || "", ...opts.env }, encoding: "utf8" });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

(async () => {
  await check("install writes the launcher, links the skill by junctions, adds the command folder to the user PATH once and records it; a second install changes nothing", () => {
    const m = machine();
    let r = m.install();
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.ok(ours(m.launcher()), fs.readFileSync(m.launcher(), "utf8"));
    assert.ok(ours(m.shLauncher()), "the Git Bash launcher: mark, checkout line, LF ends:\n" + fs.readFileSync(m.shLauncher(), "utf8"));
    assert.strictEqual(fs.readlinkSync(m.agents), path.join(ENGINE, "skills", "publish"));
    assert.strictEqual(fs.readlinkSync(m.claude), m.agents, "the claude junction holds the absolute agents path");
    assert.ok(fs.existsSync(path.join(m.claude, "SKILL.md")), "the claude link resolves to the skill");
    assert.strictEqual(m.userPath(), "%USERPROFILE%\\AppData\\Local\\Microsoft\\WindowsApps;" + m.bin + ";", "every earlier entry kept as written, the folder added once, the value's trailing ; kept");
    assert.deepStrictEqual(m.settings(), { pathAdded: m.bin });
    assert.ok(r.out.includes("added to your user PATH: " + m.bin) && r.out.includes("open a new terminal window: `forge` works there"), r.out);
    r = m.install();
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.strictEqual((r.out.match(/already linked/g) || []).length, 4, r.out);
    assert.ok(r.out.includes("already on your user PATH: " + m.bin), r.out);
    assert.strictEqual(m.userPath(), "%USERPROFILE%\\AppData\\Local\\Microsoft\\WindowsApps;" + m.bin + ";", "not added twice");
  });

  await check("the launcher runs this checkout's bin/forge under the installed name, passes arguments with spaces through, and returns forge's exit code", () => {
    const m = machine();
    assert.strictEqual(m.install().status, 0);
    let r = runLauncher(m.launcher(), "--version");
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.match(r.out, /^Forge \d+\.\d+\.\d+/);
    r = runLauncher(m.launcher(), "open \"a name with spaces\"");
    assert.strictEqual(r.status, 1, r.out + r.err);
    assert.ok(r.err.includes("forge init"), "forge's own refusal, under the name forge:\n" + r.err);
    const m2 = machine();
    assert.strictEqual(m2.install("--command", "forgee").status, 0);
    r = runLauncher(m2.launcher("forgee"), "publish");
    assert.strictEqual(r.status, 1, r.out + r.err);
    assert.ok(/forgee (init|publish)/.test(r.err) && !/(^|[^\w])forge (init|publish)/m.test(r.err), "printed commands say forgee:\n" + r.err);
    r = runInBash(m2.shLauncher("forgee"), "publish");
    assert.strictEqual(r.status, 1, r.out + r.err);
    assert.ok(/forgee (init|publish)/.test(r.err) && !/(^|[^\w])forge (init|publish)/m.test(r.err), "in Git Bash too:\n" + r.err);
  });

  await check("Git Bash runs the sh launcher, under MSYS2's other system names too (UCRT64); under Linux (as in WSL) or macOS it stops with one line naming itself the Windows Forge, starting nothing", () => {
    const m = machine();
    assert.strictEqual(m.install().status, 0);
    let r = runInBash(m.shLauncher(), "--version");
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.match(r.out, /^Forge \d+\.\d+\.\d+/);
    // A stand-in uname saying the given system name; a stand-in node that says it was started.
    const as = (system) => {
      const fake = tmp("uname");
      fs.writeFileSync(path.join(fake, "uname"), "#!/bin/sh\necho " + system + "\n");
      fs.writeFileSync(path.join(fake, "node"), "#!/bin/sh\necho node-was-started\n");
      return runInBash(m.shLauncher(), "--version", { first: fake });
    };
    r = as("UCRT64_NT-10.0-26100");
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.strictEqual(r.out.trim(), "node-was-started", "a Windows shell runs it: " + r.out + r.err);
    for (const system of ["Linux", "Darwin"]) {
      r = as(system);
      assert.strictEqual(r.status, 1, system + ": " + r.out + r.err);
      // (bash may add warnings of its own on stderr)
      assert.ok(r.err.split("\n").includes("forge: this is the Windows Forge, for Git Bash; to use Forge here, install it here (SETUP.md, step 2)"), r.err);
      assert.strictEqual(r.out, "", system + ": nothing was started");
    }
  });

  await check("a checkout under a home folder named with a letter outside ASCII, in a folder named with $ and a backtick: both launchers start it (the Command Prompt does not read the batch file as UTF-8)", () => {
    const home = path.join(tmp("winhome"), "Zo\u00eb Q");
    const engine = path.join(home, "forge $x `y`");
    fs.mkdirSync(home);
    for (const d of ["bin", "lib", "skills", "workspace-template"]) copyTree(path.join(ENGINE, d), path.join(engine, d));
    const up = path.join(home, "user-path.txt");
    fs.writeFileSync(up, "");
    const r0 = spawnSync(process.execPath, [path.join(engine, "bin", "install")], { env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, ".config"), FORGE_TEST_USER_PATH: up, PATH: SYSTEM.join(";") }, encoding: "utf8" });
    assert.strictEqual(r0.status, 0, r0.stdout + r0.stderr);
    const bin = path.join(home, ".local", "bin");
    assert.ok(ours(path.join(bin, "forge.cmd"), "%USERPROFILE%\\forge $x `y`") && ours(path.join(bin, "forge"), "%USERPROFILE%\\forge $x `y`"));
    let r = runLauncher(path.join(bin, "forge.cmd"), "--version", { env: { USERPROFILE: home } });
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.match(r.out, /^Forge \d+\.\d+\.\d+/);
    assert.ok(/^[\x00-\x7f]*$/.test(fs.readFileSync(path.join(bin, "forge.cmd"), "latin1")), "the batch file holds only ASCII");
    r = runInBash(path.join(bin, "forge"), "--version", { env: { USERPROFILE: home } });
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.match(r.out, /^Forge \d+\.\d+\.\d+/);
  });

  await check("the Git Bash launcher for a clone at %USERPROFILE%\\forge-artifacts is exactly the fixture install.test.js puts on a Linux PATH", () => {
    const home = tmp("winhome");
    const engine = path.join(home, "forge-artifacts");
    for (const d of ["bin", "lib", "skills", "workspace-template"]) copyTree(path.join(ENGINE, d), path.join(engine, d));
    const up = path.join(home, "user-path.txt");
    fs.writeFileSync(up, "");
    const r = spawnSync(process.execPath, [path.join(engine, "bin", "install")], { env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, ".config"), FORGE_TEST_USER_PATH: up, PATH: SYSTEM.join(";") }, encoding: "utf8" });
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.strictEqual(fs.readFileSync(path.join(home, ".local", "bin", "forge"), "utf8"), fs.readFileSync(path.join(__dirname, "windows-sh-launcher.fixture"), "utf8"));
  });

  await check("an earlier clone whose files have CRLF line ends (lib/pages.js among them) is refused, installing nothing and changing nothing, and says to clone fresh, with no git line to run; from a folder named with an apostrophe, & and %, the installer's own line (--command forgee) runs as printed there too", () => {
    const home = tmp("winhome");
    const engine = path.join(home, "Pat O'Brien & 100%", "forge-artifacts");
    for (const d of ["bin", "lib", "skills", "workspace-template"]) copyTree(path.join(ENGINE, d), path.join(engine, d));
    fs.copyFileSync(path.join(ENGINE, ".gitattributes"), path.join(engine, ".gitattributes"));
    const genv = { ...process.env, ...GIT_ENV };
    const g = (...a) => { const r = spawnSync("git", ["-C", engine, ...a], { encoding: "utf8", env: genv }); assert.strictEqual(r.status, 0, r.stderr); };
    g("init", "-q");
    g("add", "-A");
    g("commit", "-qm", "the engine");
    const pages = path.join(engine, "lib", "pages.js");
    const committed = fs.readFileSync(pages);
    fs.writeFileSync(pages, committed.toString("latin1").split("\n").join("\r\n"), "latin1");
    const up = path.join(home, "user-path.txt");
    fs.writeFileSync(up, "");
    const ienv = { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, ".config"), FORGE_TEST_USER_PATH: up, PATH: SYSTEM.join(";") };
    const install = () => spawnSync(process.execPath, [path.join(engine, "bin", "install")], { env: ienv, encoding: "utf8" });
    // By its full path: the installer's PATH here holds only System32 and node's folder.
    const ps = (line, e) => spawnSync(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(line + "\nexit $LASTEXITCODE", "utf16le").toString("base64")], { encoding: "utf8", env: e });
    let r = install();
    assert.strictEqual(r.status, 1, r.stdout + r.stderr);
    assert.ok(r.stderr.startsWith("refusing: this clone's files have Windows line ends (CRLF)"), r.stderr);
    assert.ok(r.stderr.includes("Clone Forge again into a new folder and install from there (SETUP.md, step 2)") && !r.stderr.split("\n").some((l) => /^\s*git\s/.test(l)) && !r.stderr.includes("git -C"), "clone fresh, and no git line:\n" + r.stderr);
    assert.ok(!fs.existsSync(path.join(home, ".local")) && fs.readFileSync(up, "utf8") === "", "nothing was installed");
    assert.ok(fs.readFileSync(pages).includes(13), "the clone's files are left as they were");
    // As a fresh clone holds them, for the next part.
    fs.writeFileSync(pages, committed);
    // Another program's forge.cmd: the refusal names the installer's own way on, which runs as printed.
    fs.mkdirSync(path.join(home, ".local", "bin"), { recursive: true });
    fs.writeFileSync(path.join(home, ".local", "bin", "forge.cmd"), "@echo another program\r\n");
    r = install();
    assert.strictEqual(r.status, 1, r.stdout + r.stderr);
    const way = (r.stderr.match(/install the command as forgee: (node .* --command forgee)\)\.$/m) || [])[1];
    assert.ok(way && way.includes("Pat O''Brien & 100%"), r.stderr);
    const x = ps(way, ienv);
    assert.strictEqual(x.status, 0, way + "\n" + x.stdout + x.stderr);
    assert.ok(ours(path.join(home, ".local", "bin", "forgee.cmd"), "%USERPROFILE%\\Pat O'Brien & 100%\\forge-artifacts"), "installed as forgee:\n" + x.stdout);
  });

  await check("forge.cmd never runs a node stand-in in the current folder (a node.cmd planted there): it runs node from PATH", () => {
    const m = machine();
    assert.strictEqual(m.install().status, 0);
    const here = tmp("planted");
    const mark = path.join(here, "planted-ran.txt");
    fs.writeFileSync(path.join(here, "node.cmd"), "@echo planted> \"" + mark + "\"\r\n");
    fs.writeFileSync(path.join(here, "node.bat"), "@echo planted> \"" + mark + "\"\r\n");
    const r = runLauncher(m.launcher(), "--version", { cwd: here });
    assert.ok(!fs.existsSync(mark), "the planted node ran");
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.match(r.out, /^Forge \d+\.\d+\.\d+/);
  });

  await check("--check reports the launcher, the junctions and the user PATH entry; exit 1 while the entry is missing", () => {
    const m = machine();
    let r = m.install("--check");
    assert.strictEqual(r.status, 1, r.out);
    assert.ok(r.out.includes("user PATH: MISSING: " + m.bin), r.out);
    assert.strictEqual(m.install().status, 0);
    r = m.install("--check");
    assert.strictEqual(r.status, 0, r.out);
    assert.ok(r.out.includes("ok: " + m.launcher() + " -> ") && r.out.includes("ok: " + m.shLauncher() + " -> ") && r.out.includes("user PATH: ok: " + m.bin + " (added by bin/install)"), r.out);
    fs.unlinkSync(m.shLauncher());
    r = m.install("--check");
    assert.strictEqual(r.status, 1, r.out);
    assert.ok(r.out.includes("MISSING: " + m.shLauncher()), r.out);
    assert.strictEqual(m.install().status, 0);
    m.setUserPath("C:\\elsewhere");
    r = m.install("--check");
    assert.strictEqual(r.status, 1, r.out);
    assert.ok(r.out.includes("user PATH: MISSING: " + m.bin), r.out);
    assert.strictEqual(m.userPath(), "C:\\elsewhere", "--check changes nothing");
  });

  await check("a terminal opened before the install (its PATH lacks the command folder) is told so by --check and by a second install; one opened after is not; the exit code is the same", () => {
    const m = machine();
    const OLD = "this terminal was opened before the install, so it does not find `forge` yet: open a new terminal window";
    let r = m.install();
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.ok(r.out.includes("open a new terminal window: `forge` works there") && !r.out.includes(OLD), "the first install says to open a new window once:\n" + r.out);
    for (const args of [[], ["--check"]]) {
      r = m.install(...args);
      assert.strictEqual(r.status, 0, r.out + r.err);
      assert.ok(r.out.includes(OLD), (args[0] || "install") + " in a terminal without the folder on its PATH:\n" + r.out);
      r = m.install([m.bin], ...args);
      assert.strictEqual(r.status, 0, r.out + r.err);
      assert.ok(!r.out.includes("this terminal was opened before"), (args[0] || "install") + " in a terminal with the folder on its PATH:\n" + r.out);
      // One user PATH line, the true one (the old-terminal line once made a second, false one).
      if (args[0] === "--check") assert.deepStrictEqual(r.out.split("\n").filter((l) => l.startsWith("user PATH: ")), ["user PATH: ok: " + m.bin + " (added by bin/install)"], r.out);
    }
  });

  await check("the full-path lines the installer prints (install and --check) name the command it chose and run as printed, in PowerShell 5.1 and in Git Bash, from a home folder with a space and an apostrophe", () => {
    const m = machine(undefined, "Pat O'Brien");
    for (const args of [["--command", "forgee"], ["--check"]]) {
      const r = m.install(...args);
      assert.strictEqual(r.status, 0, r.out + r.err);
      const ps = (r.out.split("\n").find((l) => l.startsWith("full path, in PowerShell: ")) || "").slice("full path, in PowerShell: ".length).trim();
      const sh = (r.out.split("\n").find((l) => l.startsWith("full path, in Git Bash: ")) || "").slice("full path, in Git Bash: ".length).trim();
      assert.ok(ps.endsWith("\\.local\\bin\\forgee.cmd'") && sh.endsWith("/.local/bin/forgee'"), r.out);
      const script = ps + " --version\nexit $LASTEXITCODE";
      let x = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { encoding: "utf8" });
      assert.match(x.stdout, /^Forge \d+\.\d+\.\d+/, args[0] + ", PowerShell 5.1: " + ps + "\n" + x.stdout + x.stderr);
      x = spawnSync(BASH, ["-c", sh + " --version"], { encoding: "utf8" });
      assert.match(x.stdout, /^Forge \d+\.\d+\.\d+/, args[0] + ", Git Bash: " + sh + "\n" + x.stdout + x.stderr);
    }
  });

  await check("--uninstall gives the user PATH back exactly as it was before the install", () => {
    for (const before of ["C:\\one;%USERPROFILE%\\two;", "C:\\one;%USERPROFILE%\\two", ""]) {
      const m = machine(before);
      assert.strictEqual(m.install().status, 0);
      assert.notStrictEqual(m.userPath(), before, "the install added the folder");
      assert.strictEqual(m.install("--uninstall").status, 0);
      assert.strictEqual(m.userPath(), before, JSON.stringify(before));
    }
  });

  await check("--uninstall removes the launcher, the junctions (never the engine's skill) and only the user PATH entry it added; entries added later stay as written", () => {
    const m = machine("C:\\one;%USERPROFILE%\\two");
    assert.strictEqual(m.install().status, 0);
    m.setUserPath(m.userPath() + ";C:\\added later");
    const r = m.install("--uninstall");
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.ok(!fs.existsSync(m.launcher()) && !fs.existsSync(m.shLauncher()) && !fs.existsSync(m.agents) && !fs.existsSync(m.claude), r.out);
    assert.ok(fs.existsSync(path.join(ENGINE, "skills", "publish", "SKILL.md")), "the engine's own skill is untouched");
    assert.strictEqual(m.userPath(), "C:\\one;%USERPROFILE%\\two;C:\\added later");
    assert.deepStrictEqual(m.settings(), {}, "the record is gone");
  });

  await check("a command folder already on the user PATH is not added or recorded, and --uninstall leaves it there", () => {
    // The entry names the folder through %USERPROFILE% (this machine's home), with a trailing backslash.
    const m = machine("C:\\one;%USERPROFILE%\\.local\\bin\\");
    const r = m.install();
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.ok(r.out.includes("already on your user PATH: " + m.bin), r.out);
    assert.strictEqual(m.userPath(), "C:\\one;%USERPROFILE%\\.local\\bin\\");
    assert.strictEqual((m.settings() || {}).pathAdded, undefined);
    assert.strictEqual(m.install("--uninstall").status, 0);
    assert.strictEqual(m.userPath(), "C:\\one;%USERPROFILE%\\.local\\bin\\", "left as written");
  });

  // good test: it caught the installer calling an old launcher up to date instead of rewriting it (December 2026).
  await check("an earlier installer's launchers of this checkout are rewritten; another checkout's Forge launcher, and a file naming this checkout without Forge's mark, are refused, changing nothing", () => {
    const m = machine();
    assert.strictEqual(m.install().status, 0);
    const want = { cmd: fs.readFileSync(m.launcher(), "utf8"), sh: fs.readFileSync(m.shLauncher(), "utf8") };
    // An earlier text: the same mark and checkout line, another body.
    fs.writeFileSync(m.launcher(), CMD_MARK + " old\r\nrem Forge checkout: " + ENGINE + "\r\nnode \"" + ENGINE + "\\bin\\forge\" %*\r\n");
    fs.writeFileSync(m.shLauncher(), SH_MARK + " old\n# Forge checkout: " + ENGINE + "\nexec node '" + ENGINE + "\\bin\\forge' \"$@\"\n");
    // --check says so, and names the command that rewrites them (forge update runs --check).
    let r = m.install("--check");
    assert.strictEqual(r.status, 0, r.out + r.err);
    const rewrites = " (an earlier installer's text; node " + require("../lib/command.js").shq(INSTALL) + " rewrites it)";
    assert.ok(r.out.split("\n").includes("ok: " + m.launcher() + " -> " + path.join(ENGINE, "bin", "forge") + rewrites) && r.out.split("\n").includes("ok: " + m.shLauncher() + " -> " + path.join(ENGINE, "bin", "forge") + rewrites), r.out);
    r = m.install();
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.ok(r.out.includes("updated: " + m.launcher()) && r.out.includes("updated: " + m.shLauncher()), r.out);
    assert.deepStrictEqual({ cmd: fs.readFileSync(m.launcher(), "utf8"), sh: fs.readFileSync(m.shLauncher(), "utf8") }, want, "rewritten to this installer's text");
    r = m.install("--check");
    assert.ok(!r.out.includes("an earlier installer's text"), "current text: no note\n" + r.out);
    for (const [what, text] of [["another checkout's", CMD_MARK + " x\r\nrem Forge checkout: C:\\elsewhere\\forge-artifacts\r\n"], ["unmarked", "@echo off\r\nrem Forge checkout: " + ENGINE + "\r\n"]]) {
      const m2 = machine();
      fs.mkdirSync(m2.bin, { recursive: true });
      fs.writeFileSync(m2.launcher(), text);
      r = m2.install();
      assert.strictEqual(r.status, 1, what + ": " + r.out + r.err);
      // Another checkout's launcher alone, naming a folder that is not there: not "already installed" (that is said only when it is so).
      assert.ok(r.err.includes("refusing: " + m2.launcher() + " is a file or folder, not made by this installer. Move it aside"), what + ": " + r.err);
      assert.ok(!r.err.includes("already installed"), what + ": " + r.err);
      assert.strictEqual(fs.readFileSync(m2.launcher(), "utf8"), text, what + " launcher untouched");
      assert.ok(!fs.existsSync(m2.shLauncher()) && !fs.existsSync(m2.agents), "nothing else was done");
      r = m2.install("--uninstall");
      assert.strictEqual(fs.readFileSync(m2.launcher(), "utf8"), text, what + " launcher left alone by --uninstall");
    }
  });

  // A second setup run clones beside the installed one (SETUP.md step 2): its
  // installer says where Forge is installed from, and changes nothing.
  await check("Forge installed from one clone: a second clone's installer refuses, saying Forge is already installed from the first and how to update it, then the full-path lines; both launchers, the skill links, the user PATH and the setting file are as they were", () => {
    const home = tmp("winhome");
    const [a, b] = ["forge-artifacts-2", "forge-artifacts-3"].map((n) => path.join(home, n));
    for (const e of [a, b]) for (const d of ["bin", "lib", "skills", "workspace-template"]) copyTree(path.join(ENGINE, d), path.join(e, d));
    const up = path.join(home, "user-path.txt");
    fs.writeFileSync(up, "");
    const install = (engine) => spawnSync(process.execPath, [path.join(engine, "bin", "install")], { env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, ".config"), FORGE_TEST_USER_PATH: up, PATH: SYSTEM.join(";") }, encoding: "utf8" });
    let r = install(a);
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    const bin = path.join(home, ".local", "bin");
    const files = [path.join(bin, "forge.cmd"), path.join(bin, "forge"), path.join(home, ".config", "forge", "settings.json"), up];
    const before = files.map((f) => fs.readFileSync(f));
    r = install(b);
    assert.strictEqual(r.status, 1, r.stdout + r.stderr);
    assert.ok(r.stderr.startsWith("refusing: Forge is already installed from " + a + " (" + path.join(bin, "forge.cmd") + " is its command); nothing was changed. forge update updates it.\n"), r.stderr);
    assert.ok(r.stderr.includes("full path, in PowerShell: & '" + path.join(bin, "forge.cmd") + "'") && r.stderr.includes("this terminal was opened before the install"), r.stderr);
    files.forEach((f, i) => assert.ok(fs.readFileSync(f).equals(before[i]), f + " changed"));
    assert.strictEqual(fs.readlinkSync(path.join(home, ".agents", "skills", "publish")), path.join(a, "skills", "publish"), "the skill link still points into the first clone");
  });

  // "Already installed" only when it is so: otherwise the refusal whose "move it aside" works.
  await check("not said to be installed from another clone when a launcher is missing, the clone named is gone, or the two launchers name two clones: the move-aside refusal, changing nothing", () => {
    const cases = {
      "forge.cmd deleted": ({ bin }) => fs.rmSync(path.join(bin, "forge.cmd")),
      "the installed clone renamed": ({ a }) => fs.renameSync(a, a + "-moved"),
      "the Git Bash launcher names a third clone": ({ bin, home, a }) => {
        const c = path.join(home, "forge-artifacts-4");
        fs.mkdirSync(path.join(c, "bin"), { recursive: true });
        fs.writeFileSync(path.join(c, "bin", "forge"), "");
        const f = path.join(bin, "forge");
        fs.writeFileSync(f, fs.readFileSync(f, "utf8").split(path.basename(a)).join(path.basename(c)));
      },
    };
    for (const [what, change] of Object.entries(cases)) {
      const home = tmp("winhome");
      const [a, b] = ["forge-artifacts-2", "forge-artifacts-3"].map((n) => path.join(home, n));
      for (const e of [a, b]) for (const d of ["bin", "lib", "skills", "workspace-template"]) copyTree(path.join(ENGINE, d), path.join(e, d));
      const up = path.join(home, "user-path.txt");
      fs.writeFileSync(up, "");
      const install = (engine) => spawnSync(process.execPath, [path.join(engine, "bin", "install")], { env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, ".config"), FORGE_TEST_USER_PATH: up, PATH: SYSTEM.join(";") }, encoding: "utf8" });
      let r = install(a);
      assert.strictEqual(r.status, 0, what + ": " + r.stdout + r.stderr);
      const bin = path.join(home, ".local", "bin");
      change({ bin, home, a });
      const left = [path.join(bin, "forge.cmd"), path.join(bin, "forge")].filter((f) => fs.existsSync(f));
      const before = [...left, path.join(home, ".config", "forge", "settings.json"), up].map((f) => [f, fs.readFileSync(f)]);
      r = install(b);
      assert.strictEqual(r.status, 1, what + ": " + r.stdout + r.stderr);
      assert.ok(!r.stderr.includes("already installed"), what + ": " + r.stderr);
      for (const f of left) assert.ok(r.stderr.includes("refusing: " + f + " is a file or folder, not made by this installer. Move it aside, then run node " + require("../lib/command.js").shq(path.join(b, "bin", "install")) + " again"), what + ": " + r.stderr);
      assert.ok(r.stderr.endsWith("nothing was changed\n"), what + ": " + r.stderr);
      for (const [f, bytes] of before) assert.ok(fs.readFileSync(f).equals(bytes), what + ": " + f + " changed");
    }
  });

  await check("install refuses a forge.cmd it did not write, changing nothing; a junction to another folder at the skill path is skipped and left alone", () => {
    const m = machine();
    fs.mkdirSync(m.bin, { recursive: true });
    fs.writeFileSync(m.launcher(), "@echo another program\r\n");
    let r = m.install();
    assert.strictEqual(r.status, 1, r.out + r.err);
    // The way on names this installer as PowerShell runs it: node and its path.
    assert.ok(r.err.includes("refusing: " + m.launcher() + " is a file or folder, not made by this installer") && r.err.includes("node " + require("../lib/command.js").shq(INSTALL) + " --command forgee"), r.err);
    assert.strictEqual(fs.readFileSync(m.launcher(), "utf8"), "@echo another program\r\n");
    assert.ok(!fs.existsSync(m.agents) && m.userPath() === "%USERPROFILE%\\AppData\\Local\\Microsoft\\WindowsApps;", "nothing else was done");
    // The same for the Git Bash launcher's name: another program's forge there refuses the install.
    const m3 = machine();
    fs.mkdirSync(m3.bin, { recursive: true });
    fs.writeFileSync(m3.shLauncher(), "#!/bin/sh\necho another program\n");
    r = m3.install();
    assert.strictEqual(r.status, 1, r.out + r.err);
    assert.ok(r.err.includes("refusing: " + m3.shLauncher() + " is a file or folder, not made by this installer"), r.err);
    assert.ok(!fs.existsSync(m3.launcher()) && fs.readFileSync(m3.shLauncher(), "utf8") === "#!/bin/sh\necho another program\n", "nothing was changed");
    const m2 = machine();
    const other = tmp("otherskill");
    fs.mkdirSync(path.dirname(m2.agents), { recursive: true });
    fs.symlinkSync(other, m2.agents, "junction");
    r = m2.install();
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.ok(r.out.includes("skipped: " + m2.agents), r.out);
    assert.strictEqual(fs.readlinkSync(m2.agents), other);
    assert.strictEqual(m2.install("--uninstall").status, 0);
    assert.strictEqual(fs.readlinkSync(m2.agents), other, "--uninstall left it alone");
  });

  await check("another program's forge.cmd on PATH keeps its name: this one installs as forgee; a Forge launcher on PATH is this tool", () => {
    const other = tmp("otherprog");
    fs.writeFileSync(path.join(other, "forge.cmd"), "@echo a different forge\r\n");
    const m = machine();
    let r = m.install([other]);
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.ok(r.out.includes("another program named forge is on PATH: " + path.join(other, "forge.cmd")), r.out);
    assert.ok(ours(m.launcher("forgee")) && ours(m.shLauncher("forgee")) && !fs.existsSync(m.launcher("forge")));
    const mine = machine();
    assert.strictEqual(mine.install().status, 0);
    const m2 = machine();
    r = m2.install([mine.bin]);
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.ok(fs.existsSync(m2.launcher("forge")) && !r.out.includes("another program"), r.out);
  });

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
