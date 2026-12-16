// The program forge open starts to show a link in the default browser, by
// platform, never through a shell (a link or path is never read as shell
// syntax):
//   macOS     open <link>
//   Linux     xdg-open <link>
//   Windows   rundll32.exe url.dll,FileProtocolHandler <link>: Windows' own
//             "open this address" call; a file link is a file:// URL, so a
//             space in its path is %20 and the link is one plain argument.
//   WSL       Linux inside Windows has no browser of its own: the Windows one,
//             through the same rundll32.exe call, given the file's Windows form
//             (wslpath -w) as a file:// URL. When rundll32.exe is not on PATH
//             (a WSL that leaves the Windows PATH out), xdg-open as on Linux.
// Returns { file, args } to start, or { file, error } when the link cannot be
// handed over (the caller says so and exits 1).
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { fileURLToPath, pathToFileURL } = require("node:url");

// FORGE_TEST_PROC points the /proc read at a test's tree (as in lib/git.js),
// so a test run inside WSL can stand for plain Linux.
function inWsl() {
  if (process.platform !== "linux") return false;
  if (process.env.WSL_DISTRO_NAME) return true;
  try {
    return /microsoft/i.test(fs.readFileSync((process.env.FORGE_TEST_PROC || "/proc") + "/version", "utf8"));
  } catch {
    return false;
  }
}

const RUNDLL = ["url.dll,FileProtocolHandler"];
const onPath = (name) => (process.env.PATH || "").split(path.delimiter).some((d) => d && fs.existsSync(path.join(d, name)));
function opener(link) {
  if (process.platform === "darwin") return { file: "open", args: [link] };
  if (process.platform === "win32") return { file: "rundll32.exe", args: [...RUNDLL, link] };
  if (!inWsl() || !onPath("rundll32.exe")) return { file: "xdg-open", args: [link] };
  if (!link.startsWith("file:")) return { file: "rundll32.exe", args: [...RUNDLL, link] };
  const w = spawnSync("wslpath", ["-w", fileURLToPath(link)], { encoding: "utf8" });
  const win = (w.stdout || "").trim();
  if (w.error || w.status !== 0 || !win) return { file: "wslpath", error: w.error ? w.error.code || w.error.message : "exit " + w.status };
  return { file: "rundll32.exe", args: [...RUNDLL, pathToFileURL(win, { windows: true }).href] };
}

module.exports = { opener, inWsl };
