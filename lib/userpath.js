// Windows only: the user PATH, the list of folders Windows keeps for this
// account (HKCU\Environment, value Path) and gives every terminal opened
// afterwards. bin/install adds its command folder to it when it is missing,
// and --uninstall removes the entry it added. Read and written unexpanded
// (a %USERPROFILE% in it stays as written) through the registry API, never
// setx, which cuts a long PATH short. A write also tells Windows the setting
// changed, so a terminal opened from the Start menu afterwards sees it.
//
// FORGE_TEST_USER_PATH names a file that stands in for it: every test sets
// it, so no test reads or changes the real one.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

// One PowerShell run, its script passed encoded (never re-read by a shell)
// and its value through the environment. Output is UTF-8, so a folder name
// outside ASCII survives. Throws with PowerShell's own message on failure.
function ps(script, env = {}) {
  const full = "$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [Text.Encoding]::UTF8; " + script;
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(full, "utf16le").toString("base64")], { encoding: "utf8", env: { ...process.env, ...env } });
  if (r.error || r.status !== 0) throw new Error("PowerShell " + (r.error ? "could not be started (" + (r.error.code || r.error.message) + ")" : "failed: " + ((r.stderr || "").trim().split("\n")[0] || "exit " + r.status)));
  return r.stdout;
}

// The value as stored, "" when there is none.
function read() {
  const t = process.env.FORGE_TEST_USER_PATH;
  if (t) return fs.existsSync(t) ? fs.readFileSync(t, "utf8") : "";
  return ps("$k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment'); if ($k) { [Console]::Out.Write([string]$k.GetValue('Path', '', 'DoNotExpandEnvironmentNames')) }");
}

function write(value) {
  const t = process.env.FORGE_TEST_USER_PATH;
  if (t) return fs.writeFileSync(t, value);
  // Deleting a variable that is not there sends Windows' "environment changed" message.
  ps("$k = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment'); $k.SetValue('Path', $env:FORGE_NEW_USER_PATH, 'ExpandString'); [Environment]::SetEnvironmentVariable('FORGE_PATH_CHANGED', $null, 'User')", { FORGE_NEW_USER_PATH: value });
}

// One entry names the folder: %NAME% expanded from this environment, then
// compared as Windows does, ignoring case and a trailing backslash.
const norm = (p) => path.win32.resolve(p.replace(/%([^%]+)%/g, (m, n) => (process.env[n] !== undefined ? process.env[n] : m))).toLowerCase();
const has = (value, dir) => value.split(";").some((e) => e.trim() && norm(e.trim()) === norm(dir));

// Adds dir when missing, at the end, in the value's own style (a value that
// ends with ";" still does), so remove() gives back the very same value.
// Returns true when it added it.
function add(dir) {
  const v = read();
  if (has(v, dir)) return false;
  write(!v ? dir : v.endsWith(";") ? v + dir + ";" : v + ";" + dir);
  return true;
}

// Removes the one entry that names dir, keeping every other entry as written;
// returns true when there was one.
function remove(dir) {
  const parts = read().split(";");
  const i = parts.findIndex((e) => e.trim() && norm(e.trim()) === norm(dir));
  if (i === -1) return false;
  parts.splice(i, 1);
  write(parts.join(";"));
  return true;
}

module.exports = { read, write, add, remove, has };
