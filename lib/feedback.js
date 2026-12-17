// The parts of forge feedback's block that come from outside Forge (the
// system, git's version, an error's code), each reduced to a word from this
// file or a number. What a system, a program or an error says about itself
// (a custom OS label, a version's tail, an error's text) never reaches the
// block, so nothing private can. Pure, so a test can feed them anything.

// The error codes feedback names; any other is "error".
const CODES = ["ENOENT", "EACCES", "EPERM", "ETIMEDOUT", "ENOBUFS", "EINVAL", "EISDIR", "ENOTDIR", "EBUSY", "ELOOP", "EMFILE", "EIO"];
const code = (e) => (e && CODES.includes(e.code) ? e.code : "error");

// How a program ended: its exit code, or a fixed phrase when a signal ended it.
const ended = (r) => (r.status === null ? "ended by a signal" : "exit " + r.status);

// A version: two or three dot-separated numbers at the start of the text.
const version = (s) => (/^\d+\.\d+(?:\.\d+)?/.exec(String(s || "")) || [null])[0];

// Platforms named as themselves; any other is "other".
const PLATFORMS = ["aix", "android", "freebsd", "netbsd", "openbsd", "sunos", "cygwin"];
// The system line from Node's platform, the OS release, Windows' edition text
// and whether this is WSL. Windows says 10, 11 or Server and its year; Linux
// its kernel's version, never the distribution's name.
function system(platform, release, edition, wsl) {
  const v = version(release) || "version not read";
  if (platform === "win32") {
    const m = /^Windows (?:(10|11)|Server (\d{4}))\b/.exec(String(edition || ""));
    return "Windows" + (m ? " " + (m[1] || "Server " + m[2]) : "") + ", version " + v;
  }
  if (platform === "darwin") return "macOS, Darwin " + v;
  if (platform === "linux") return "Linux, kernel " + v + (wsl ? ", WSL" : "");
  return (PLATFORMS.includes(platform) ? platform : "other") + ", version " + v;
}

// git's version from what git --version printed: its leading numbers only, else null.
const git = (out) => {
  const m = /^git version (\d+\.\d+(?:\.\d+)?)/.exec(String(out || ""));
  return m ? "git version " + m[1] : null;
};

module.exports = { CODES, code, ended, system, git };
