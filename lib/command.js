// The name forge was started as: forge, or forgee where another program owns
// that name (bin/install). bin/forge records it once in FORGE_INVOKED_AS, so
// every command it prints for someone to run, from any layer and from the copy
// the store lock re-launches, names this tool and never the other program.
module.exports = () => process.env.FORGE_INVOKED_AS || "forge";
// The one quoting function for every command Forge prints for someone to run
// (test/printed-lines.test.js holds every other file to it). q: a value in
// single quotes, a quote inside becoming '\''. Joined, never a pattern
// replacement, so no character in it is read as one. On Windows the line is
// for PowerShell (5.1 included): a quote inside is doubled, the typographic
// ones too (PowerShell reads them as quotes). It is a PowerShell line, not one
// for Git Bash, which reads a doubled quote otherwise: such a line says
// "(in PowerShell)" (PS) before it. shq: a path as it is when every character
// is safe in a shell word (on Windows a backslash is not), else q. qsh: always
// the sh form.
const WIN = process.platform === "win32";
const QUOTES = ["'", "\u2018", "\u2019", "\u201a", "\u201b"];
const posix = (s) => "'" + String(s).split("'").join("'\\''") + "'";
const q = WIN
  ? (s) => "'" + QUOTES.reduce((t, x) => t.split(x).join(x + x), String(s)) + "'"
  : posix;
module.exports.q = q;
// A line for sh or Git Bash on any system (on Windows, Git Bash's own line beside the PowerShell one).
module.exports.qsh = posix;
module.exports.shq = (s) => ((WIN ? /^[A-Za-z0-9_\/.:-]+$/ : /^[A-Za-z0-9_\/.,:@+-]+$/).test(s) ? s : q(s));
module.exports.PS = WIN ? " (in PowerShell)" : "";
