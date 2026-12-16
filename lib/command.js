// The name forge was started as: forge, or forgee where another program owns
// that name (bin/install). bin/forge records it once in FORGE_INVOKED_AS, so
// every command it prints for someone to run, from any layer and from the copy
// the store lock re-launches, names this tool and never the other program.
module.exports = () => process.env.FORGE_INVOKED_AS || "forge";
// A path in a printed command someone will run: as it is when every character
// is safe in a shell word, else in single quotes (a quote inside becomes '\'').
// Joined, never a pattern replacement, so no character in it is read as one.
// On Windows the line is for PowerShell (5.1 included): a quote inside is
// doubled, the typographic ones too (PowerShell reads them as quotes), and a
// backslash is quoted as well. It is a PowerShell line, not one for Git Bash,
// which reads a doubled quote otherwise.
const QUOTES = ["'", "\u2018", "\u2019", "\u201a", "\u201b"];
module.exports.shq = process.platform === "win32"
  ? (s) => (/^[A-Za-z0-9_\/.:-]+$/.test(s) ? s : "'" + QUOTES.reduce((t, q) => t.split(q).join(q + q), String(s)) + "'")
  : (s) => (/^[A-Za-z0-9_\/.,:@+-]+$/.test(s) ? s : "'" + String(s).split("'").join("'\\''") + "'");
