// Temporary: facts about Windows the Windows support is built on. Prints, decides nothing.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync, spawn } = require("node:child_process");

const say = (k, v) => console.log("PROBE " + k + ": " + (typeof v === "string" ? v : JSON.stringify(v)));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "probe with space-"));
say("tmpdir", os.tmpdir());
say("tmpdir realpath", fs.realpathSync(os.tmpdir()));
say("tmpdir realpath.native", fs.realpathSync.native(os.tmpdir()));
say("homedir", os.homedir());
say("homedir with USERPROFILE override", spawnSync(process.execPath, ["-e", "console.log(require('os').homedir())"], { env: { ...process.env, USERPROFILE: "C:\\fake home" }, encoding: "utf8" }).stdout.trim());
say("tmpdir with TMPDIR override", spawnSync(process.execPath, ["-e", "console.log(require('os').tmpdir())"], { env: { ...process.env, TMPDIR: "C:\\fake tmp" }, encoding: "utf8" }).stdout.trim());
say("tmpdir with TEMP override", spawnSync(process.execPath, ["-e", "console.log(require('os').tmpdir())"], { env: { ...process.env, TEMP: "C:\\fake tmp" }, encoding: "utf8" }).stdout.trim());
say("execPath", process.execPath);
say("PATHEXT", process.env.PATHEXT);

// 1. Exclusive sharing open (UV_FS_O_EXLOCK).
const EX = 0x10000000;
const lock = path.join(dir, "forge.lock");
let fd;
try { fd = fs.openSync(lock, fs.constants.O_RDWR | fs.constants.O_CREAT | EX); say("exlock first open", "ok fd " + fd); } catch (e) { say("exlock first open", "ERR " + e.code + " " + e.message); }
try { const f2 = fs.openSync(lock, fs.constants.O_RDWR | fs.constants.O_CREAT | EX); say("exlock second open same process", "ok?! fd " + f2); } catch (e) { say("exlock second open same process", "ERR " + e.code); }
try { const f3 = fs.openSync(lock, "r"); say("plain open while exlocked", "ok fd " + f3); fs.closeSync(f3); } catch (e) { say("plain open while exlocked", "ERR " + e.code); }
const child = spawnSync(process.execPath, ["-e", "try{require('fs').openSync(process.argv[1], require('fs').constants.O_RDWR|0x10000000);console.log('ok')}catch(e){console.log('ERR '+e.code)}", lock], { encoding: "utf8" });
say("exlock open from another process", child.stdout.trim());
fs.closeSync(fd);
try { const f4 = fs.openSync(lock, fs.constants.O_RDWR | EX); say("exlock open after close", "ok"); fs.closeSync(f4); } catch (e) { say("exlock open after close", "ERR " + e.code); }

// Held by a child that is then killed with taskkill /F.
(async () => {
  const holder = spawn(process.execPath, ["-e", "require('fs').openSync(process.argv[1], require('fs').constants.O_RDWR|0x10000000); console.log('held'); setInterval(()=>{}, 1000)", lock], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((r) => holder.stdout.once("data", r));
  try { fs.openSync(lock, fs.constants.O_RDWR | EX); say("exlock while child holds", "ok?!"); } catch (e) { say("exlock while child holds", "ERR " + e.code); }
  const k = spawnSync("taskkill", ["/F", "/PID", String(holder.pid)], { encoding: "utf8" });
  say("taskkill", k.status + " " + (k.stdout || "").trim());
  await new Promise((r) => holder.on("exit", r));
  try { const f = fs.openSync(lock, fs.constants.O_RDWR | EX); say("exlock after taskkill /F", "ok"); fs.closeSync(f); } catch (e) { say("exlock after taskkill /F", "ERR " + e.code); }

  // A handle opened by a parent: does a spawned child inherit it (keeping the file busy after the parent dies)?
  const parent = spawn(process.execPath, ["-e", "const fs=require('fs');fs.openSync(process.argv[1], fs.constants.O_RDWR|0x10000000);const c=require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},30000)'],{detached:true,stdio:'ignore'});c.unref();console.log(c.pid);setTimeout(()=>process.exit(0),300)", lock], { stdio: ["ignore", "pipe", "inherit"] });
  let gpid = "";
  parent.stdout.on("data", (d) => (gpid += d));
  await new Promise((r) => parent.on("exit", r));
  try { const f = fs.openSync(lock, fs.constants.O_RDWR | EX); say("exlock after parent exit with a child still running", "ok (not inherited)"); fs.closeSync(f); } catch (e) { say("exlock after parent exit with a child still running", "ERR " + e.code + " (inherited)"); }
  spawnSync("taskkill", ["/F", "/PID", gpid.trim()]);

  // 2. Spawning npx without a shell.
  const n = spawnSync("npx", ["--version"], { encoding: "utf8" });
  say("spawn npx no shell", n.error ? "ERR " + n.error.code : "status " + n.status);
  const nc = spawnSync("npx.cmd", ["--version"], { encoding: "utf8" });
  say("spawn npx.cmd no shell", nc.error ? "ERR " + nc.error.code : "status " + nc.status);
  for (const d of (process.env.PATH || "").split(path.delimiter)) {
    if (d && fs.existsSync(path.join(d, "npx.cmd"))) {
      say("npx.cmd at", d);
      say("npx-cli.js beside it", fs.existsSync(path.join(d, "node_modules", "npm", "bin", "npx-cli.js")));
      say("npx.cmd text", fs.readFileSync(path.join(d, "npx.cmd"), "utf8"));
    }
  }
  const cli = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js");
  say("npx-cli.js beside node", fs.existsSync(cli));
  const echo = path.join(dir, "echo.js");
  fs.writeFileSync(echo, "console.log(JSON.stringify(process.argv.slice(2)))");
  const weird = ["a b", "&", "^", "%PATH%", "x\"y", "c:\\with space\\", "100%", "'q'"];
  const ev = spawnSync(process.execPath, [echo, ...weird], { encoding: "utf8" });
  say("node argv round trip", JSON.parse(ev.stdout).every((a, i) => a === weird[i]) ? "exact" : ev.stdout);

  // 3. Junctions.
  const target = path.join(dir, "target dir");
  fs.mkdirSync(target);
  const j = path.join(dir, "junction");
  fs.symlinkSync(target, j, "junction");
  say("junction lstat isSymbolicLink", fs.lstatSync(j).isSymbolicLink());
  say("junction readlink", fs.readlinkSync(j));
  say("junction realpath", fs.realpathSync(j));
  fs.unlinkSync(j);
  say("junction removed by unlink", !fs.existsSync(j) && fs.existsSync(target));
  try { fs.symlinkSync(target, path.join(dir, "symlink"), "dir"); say("dir symlink", "ok"); } catch (e) { say("dir symlink", "ERR " + e.code); }
  try { fs.symlinkSync(path.join("..", "x"), path.join(dir, "rel junction"), "junction"); say("relative junction readlink", fs.readlinkSync(path.join(dir, "rel junction"))); } catch (e) { say("relative junction", "ERR " + e.code); }

  // 4. Rename a folder onto an existing empty folder, and onto a non-empty one.
  const a = path.join(dir, "a");
  const b = path.join(dir, "b");
  fs.mkdirSync(a);
  fs.mkdirSync(b);
  try { fs.renameSync(a, b); say("rename dir onto empty dir", "ok"); } catch (e) { say("rename dir onto empty dir", "ERR " + e.code); }
  const c = path.join(dir, "c");
  const dd = path.join(dir, "d");
  fs.mkdirSync(c);
  fs.mkdirSync(dd);
  fs.writeFileSync(path.join(dd, "f"), "x");
  try { fs.renameSync(c, dd); say("rename dir onto non-empty dir", "ok?!"); } catch (e) { say("rename dir onto non-empty dir", "ERR " + e.code); }
  const fl = path.join(dir, "file");
  fs.writeFileSync(fl, "x");
  try { fs.renameSync(c, fl); say("rename dir onto file", "ok?!"); } catch (e) { say("rename dir onto file", "ERR " + e.code); }

  // 5. git and /dev/null, worktree paths.
  const g = (args, cwd = dir, env = process.env) => spawnSync("git", args, { cwd, encoding: "utf8", env });
  say("git version", g(["--version"]).stdout.trim());
  say("git config --show-origin core.autocrlf", g(["config", "--show-origin", "--get-all", "core.autocrlf"]).stdout.trim());
  const nul = g(["config", "--global", "--list"], dir, { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" });
  say("GIT_CONFIG_GLOBAL=/dev/null", "status " + nul.status + " out=" + JSON.stringify(nul.stdout) + " err=" + JSON.stringify(nul.stderr));
  const repo = path.join(dir, "repo");
  fs.mkdirSync(repo);
  g(["init", "-q"], repo);
  fs.writeFileSync(path.join(repo, "f.txt"), "a\n");
  g(["add", "."], repo);
  g(["-c", "user.name=x", "-c", "user.email=x@x", "commit", "-qm", "x"], repo);
  const wt = path.join(os.tmpdir(), "forge-wt-probe", "store");
  g(["worktree", "add", "-q", "--detach", wt, "HEAD"], repo);
  say("worktree list", g(["worktree", "list", "--porcelain"], repo).stdout);
  say("rev-parse --show-toplevel", g(["rev-parse", "--show-toplevel"], repo).stdout.trim());
  say("f.txt bytes in worktree (autocrlf from runner config)", JSON.stringify(fs.readFileSync(path.join(wt, "f.txt"), "latin1")));

  // 6. An index.lock held open by another process: exclusive open fails?
  const il = path.join(dir, "index.lock");
  fs.writeFileSync(il, "");
  const h2 = spawn(process.execPath, ["-e", "require('fs').openSync(process.argv[1], 'r+'); console.log('held'); setInterval(()=>{},1000)", il], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((r) => h2.stdout.once("data", r));
  try { fs.openSync(il, fs.constants.O_RDONLY | EX); say("exclusive probe on a file another process has open", "ok?!"); } catch (e) { say("exclusive probe on a file another process has open", "ERR " + e.code); }
  try { fs.renameSync(il, il + ".moved"); say("rename a file another process has open", "ok"); fs.renameSync(il + ".moved", il); } catch (e) { say("rename a file another process has open", "ERR " + e.code); }
  h2.kill();

  // 7. Openers: exit codes (no browser check here; the walk checks Edge).
  const html = path.join(dir, "open me.html");
  fs.writeFileSync(html, "<title>x</title>");
  const url = require("node:url").pathToFileURL(html).href;
  say("file url", url);
  const ex = spawnSync("explorer.exe", [html], { encoding: "utf8", timeout: 15000 });
  say("explorer.exe <path> exit", ex.error ? "ERR " + ex.error.code : ex.status);
  const rd = spawnSync("rundll32.exe", ["url.dll,FileProtocolHandler", url], { encoding: "utf8", timeout: 15000 });
  say("rundll32 FileProtocolHandler <url> exit", rd.error ? "ERR " + rd.error.code : rd.status);
  const rdBad = spawnSync("rundll32.exe", ["url.dll,FileProtocolHandler", "file:///C:/no/such/file.html"], { encoding: "utf8", timeout: 15000 });
  say("rundll32 FileProtocolHandler <missing file> exit", rdBad.error ? "ERR " + rdBad.error.code : rdBad.status);
  await new Promise((r) => setTimeout(r, 8000));
  const procs = spawnSync("powershell.exe", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'open' -and $_.CommandLine -match 'me' } | ForEach-Object { $_.Name + ' :: ' + $_.CommandLine }"], { encoding: "utf8" });
  say("processes naming the page after opening", procs.stdout.trim() || "(none)");
  say("done", "ok");
  process.exit(0);
})();
