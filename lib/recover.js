// What forge recover ends with, decided here alone, from facts it is given
// (bin/forge reads them): the last changes saved in the store, and the steps
// that finish them. A step is named only past the gates its command passes:
// trouble, the writing commands' own (copyTrouble in bin/forge), base, the
// error that reading the store's remote gave, and loads, why this copy does not
// load, which refuses every command but recover. Nothing is ever said to be
// finished: a state this does not know must not read as one that is.
//   { root, trouble, base, remote (has one), saved: [{ at, subject }], behind, host,
//     config (why config.json at the store's head can not be read), loads, now }
// Returns { code, out (lines), err }.
const command = require("./command.js");
const CMD = command();

const utc = (ms) => new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC";

module.exports = function closing(s) {
  if (s.trouble) return { code: 1, out: [], err: s.trouble };
  if (s.base && s.base.kind === "unreachable") {
    return { code: 4, out: [], err: "not known what was saved: the store's remote could not be reached. Run " + CMD + " recover again when online.\n" + s.base.err.replace(/^/gm, "  ") };
  }
  if (s.base) return { code: 1, out: [], err: s.base.message };
  const out = ["the last changes saved in the store, newest first (it is now " + utc(s.now) + "):", ...s.saved.map((c) => "  " + utc(c.at) + "  " + c.subject)];
  const commit = s.remote ? ", commit and push it" : " and commit it";
  const again = ", then run " + CMD + " recover again";
  const site = "Until then the link site may not show the store.";
  if (s.config) return { code: 1, out, err: s.config + "\nMend config.json" + (s.behind ? " on the machine that pushed it" : "") + commit + again + ". " + site };
  if (s.loads && !s.behind) return { code: 1, out, err: s.loads + "\nMend what that names" + commit + again + ". " + site };
  if (s.loads) { // forge sync would bring it level, and does not run on a copy that does not load
    return { code: 1, out, err: s.loads + "\nThis copy is behind the store, so it may only be old. Bring it level" + again + command.PS +
      ":\n  git -C " + command.shq(s.root) + " pull --ff-only\n" + site };
  }
  const steps = [...(s.behind ? [CMD + " sync"] : []), ...(s.host ? [CMD + " deploy"] : [])];
  out.push(
    "If yours is there, with the time you ran it, it was saved. " +
      (steps.length ? "Finish with: " + steps.join(", then ") + "." : "This copy is level with the store, and the store has no host to deploy to.") +
      (s.host ? " Until the deploy succeeds, a page you took down may still be public." : ""),
    "If yours is not there and you still want it, run it again.",
    ...(s.host ? ["If it was a share you meant to stop, do neither: run " + CMD + " unshare <name>."] : []),
  );
  return { code: 0, out, err: null };
};
