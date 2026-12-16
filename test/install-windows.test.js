// Runnable test: node test/install-windows.test.js
// bin/install on Windows (elsewhere it says so and stops; install.test.js
// covers macOS and Linux), against a scratch home folder only. The user PATH
// is a scratch file here (FORGE_TEST_USER_PATH, lib/userpath.js), so no test
// reads or changes the real one; the CI walk exercises the real one on a
// throwaway machine.
//  - the command is a launcher file, ~\.local\bin\forge.cmd, "ours" only when
//    its text is exactly what this installer writes; it runs this checkout's
//    bin/forge under the installed name;
//  - the skill links are junctions to absolute paths;
//  - the command folder is added to the user PATH only when missing, recorded,
//    and --uninstall removes that entry only, every other entry kept as written;
//  - nothing it did not make is replaced or removed.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { check, done, tmp, ENGINE, WIN, skipFile } = require("./helpers.js");

if (!WIN) skipFile("Windows only");

const INSTALL = path.join(ENGINE, "bin", "install");
const SYSTEM = [path.join(process.env.SystemRoot || "C:\\Windows", "System32"), path.dirname(process.execPath)];
// One scratch machine: a home folder and a user PATH file holding `user` at the start.
function machine(user = "%USERPROFILE%\\AppData\\Local\\Microsoft\\WindowsApps;") {
  const home = tmp("winhome");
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
    agents: path.join(home, ".agents", "skills", "publish"),
    claude: path.join(home, ".claude", "skills", "publish"),
    settings: () => { const f = path.join(home, ".config", "forge", "settings.json"); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null; },
  };
}
const TEXT = (name) => "@echo off\r\nrem Forge's command, written by Forge's bin/install; bin/install --uninstall removes it.\r\nsetlocal\r\nset \"NoDefaultCurrentDirectoryInExePath=1\"\r\nset \"FORGE_INVOKED_AS=" + name + "\"\r\nnode \"" + path.join(ENGINE, "bin", "forge") + "\" %*\r\n";
// Run a launcher the way a terminal does (through cmd.exe), with PATH holding node.
function runLauncher(file, args) {
  const r = spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "\"\"" + file + "\" " + args + "\""], { windowsVerbatimArguments: true, env: { ...process.env, FORGE_WORKSPACE: path.join(tmp("nostore"), "absent") }, encoding: "utf8" });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

(async () => {
  await check("install writes the launcher, links the skill by junctions, adds the command folder to the user PATH once and records it; a second install changes nothing", () => {
    const m = machine();
    let r = m.install();
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.strictEqual(fs.readFileSync(m.launcher(), "utf8"), TEXT("forge"), "the launcher's exact text");
    assert.strictEqual(fs.readlinkSync(m.agents), path.join(ENGINE, "skills", "publish"));
    assert.strictEqual(fs.readlinkSync(m.claude), m.agents, "the claude junction holds the absolute agents path");
    assert.ok(fs.existsSync(path.join(m.claude, "SKILL.md")), "the claude link resolves to the skill");
    assert.strictEqual(m.userPath(), "%USERPROFILE%\\AppData\\Local\\Microsoft\\WindowsApps;" + m.bin + ";", "every earlier entry kept as written, the folder added once, the value's trailing ; kept");
    assert.deepStrictEqual(m.settings(), { pathAdded: m.bin });
    assert.ok(r.out.includes("added to your user PATH: " + m.bin) && r.out.includes("open a new terminal window: `forge` works there"), r.out);
    r = m.install();
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.strictEqual((r.out.match(/already linked/g) || []).length, 3, r.out);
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
  });

  await check("--check reports the launcher, the junctions and the user PATH entry; exit 1 while the entry is missing", () => {
    const m = machine();
    let r = m.install("--check");
    assert.strictEqual(r.status, 1, r.out);
    assert.ok(r.out.includes("user PATH: MISSING: " + m.bin), r.out);
    assert.strictEqual(m.install().status, 0);
    r = m.install("--check");
    assert.strictEqual(r.status, 0, r.out);
    assert.ok(r.out.includes("ok: " + m.launcher() + " -> ") && r.out.includes("user PATH: ok: " + m.bin + " (added by bin/install)"), r.out);
    m.setUserPath("C:\\elsewhere");
    r = m.install("--check");
    assert.strictEqual(r.status, 1, r.out);
    assert.ok(r.out.includes("user PATH: MISSING: " + m.bin), r.out);
    assert.strictEqual(m.userPath(), "C:\\elsewhere", "--check changes nothing");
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
    assert.ok(!fs.existsSync(m.launcher()) && !fs.existsSync(m.agents) && !fs.existsSync(m.claude), r.out);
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

  await check("install refuses a forge.cmd it did not write, changing nothing; a junction to another folder at the skill path is skipped and left alone", () => {
    const m = machine();
    fs.mkdirSync(m.bin, { recursive: true });
    fs.writeFileSync(m.launcher(), "@echo another program\r\n");
    let r = m.install();
    assert.strictEqual(r.status, 1, r.out + r.err);
    assert.ok(r.err.includes("refusing: " + m.launcher() + " is a file or folder, not made by this installer") && r.err.includes("bin/install --command forgee"), r.err);
    assert.strictEqual(fs.readFileSync(m.launcher(), "utf8"), "@echo another program\r\n");
    assert.ok(!fs.existsSync(m.agents) && m.userPath() === "%USERPROFILE%\\AppData\\Local\\Microsoft\\WindowsApps;", "nothing else was done");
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
    assert.strictEqual(fs.readFileSync(m.launcher("forgee"), "utf8"), TEXT("forgee"));
    const ours = machine();
    assert.strictEqual(ours.install().status, 0);
    const m2 = machine();
    r = m2.install([ours.bin]);
    assert.strictEqual(r.status, 0, r.out + r.err);
    assert.ok(fs.existsSync(m2.launcher("forge")) && !r.out.includes("another program"), r.out);
  });

  done();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
