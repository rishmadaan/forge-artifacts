---
name: publish
description: Use whenever a page meant to be read (a report, plan, explainer, deck, mockup, any HTML deliverable) should get a link, in any folder, with any model or harness. Publishes it with the `forge` command (Forge), private until the owner says to share it. NOT for documents that belong in a team's own tools (Notion, Google Docs), and never a vendor's own artifact or publish feature unless the owner asks for that vendor's by name.
---

# Publish a page with `forge`

**The command** is `forge`, or `forgee` on a machine where another program
already owns the name `forge`. Take the name from the owner's instructions;
else from the `command` key of the forge setting file
(`~/.config/forge/settings.json`, or under `$XDG_CONFIG_HOME`); else from
`node "<the clone>/bin/install" --check` (its `command:` line). Never find
out by running `forge`: where another program owns that name, that starts
it. The rule in full: `docs/reference.md`, "The command's name". Every
example here says `forge`: type `forgee` instead when that is the name it has
on this machine. forge's own messages print the name it was started as, so a
command they name can be run as printed; on Windows those lines are
PowerShell lines, whether or not a line says so ("in PowerShell"): run them
in PowerShell (Git Bash reads some of them otherwise). On Windows, PowerShell and the Command
Prompt start forge through `forge.cmd`, a Command Prompt script, which changes
a file or page name holding `&` or `^` with no space, or a `%NAME%` pair with
or without a space, quoted or not; give such a name through Git Bash's
`forge`, or in PowerShell as `node "<the clone>/bin/forge" ...`, and run a
printed line holding one in PowerShell with `node "<the clone>/bin/forge"` in
place of its `forge`.

**Not installed, or no store?** If the command is not found (and
`node "<the clone>/bin/install" --check` does not say it is installed), look
for a Forge clone the owner already made (a folder holding `bin/install` and
`SETUP.md`): two
levels up from the target of the command's link, `forge` or `forgee` in
`~/.local/bin` (read the link with `readlink`; never run it; on Windows these
are small files, `forge.cmd` and `forge` or `forgee.cmd` and `forgee`, whose
`Forge checkout:` line names the clone itself, `%USERPROFILE%` standing for
the home folder: read the file as text, never run it), or two levels up from this
skill's real path, unless that is a folder kept by an agent's plugin or
extension manager (such as one under `~/.claude/plugins` or
`~/.gemini/extensions`). If there is one, walk the owner through that
clone's `SETUP.md` from step 1. Otherwise ask the owner first, then clone
`https://github.com/rishmadaan/forge-artifacts` into a folder they choose
(suggest `"$HOME/forge-artifacts"`: in Windows PowerShell, git makes a folder
named `~` of `~/forge-artifacts`) and walk them through that clone's `SETUP.md`
from step 1 (its step 2 says to run
`node "<the clone>/bin/install" --no-skill` when this skill came from a
plugin, an extension or skills.sh). If forge stops with `no store
at ...`, walk the owner through `SETUP.md` in the Forge repository (the
folder the command's real path is in, one level up) from its step 3. Do not
publish elsewhere meanwhile.

1. **Publish:** `forge publish <file.html>`, or `forge publish <folder>` when the
   page has images or other files (the folder needs `index.html` at its top;
   images referenced by relative paths). Write the page as UTF-8: on Windows
   never with PowerShell's `>` or a bare `Set-Content` (in Windows PowerShell
   they write another encoding; `Set-Content -Encoding UTF8` writes UTF-8).
   Add `--name <name>` to choose the link's name; republishing the same
   source updates the same link.
   Updating a page that is already **shared** is refused unless you add
   `--live`, because the new version goes public at once; forge's refusal
   prints the rule. Ask the owner first: "<name> is public at <link>;
   update the public page now?" Skip the question only if the owner's own
   request already named that public page or its link (for example "update
   the public <name>", or the link pasted): then the request is the yes.
   Never infer it from "update" alone. Naming the page without calling it
   the public or sent one (for example "update the plan") is not a yes: ask.
   On yes, add --live. On no, or if you cannot ask, keep it private with --name '<new-name>' and say a new
   private page was made.
   After an update with `--live`, pass on to the owner any `still public:` or
   `also shared:` line, with the take-down command it gives: older versions
   keep their own public links.
   "The link pasted" means the page's public link: a pasted private link only
   names the page, so ask.
2. **Hand over the private link.** A new page is private. Give the owner the
   `private:` line `forge` prints (see exit 3 below for when it is not on this
   machine's copy yet). When the line under it says it is a file on this
   computer, tell the owner so: it opens there only and cannot be sent to
   anyone. Republishing unchanged content is a no-op.
3. **Share only when the owner says so** ("share it", "send it to X"). Sharing
   puts the page on the public link site; it is the one outward step. Sharing
   a folder publishes every file in it, so an old draft left in the folder
   goes public with it. Whether earlier versions go up too depends on which
   Forge this is, so first run `<command> --version`, with
   the command's name you found above in place of `<command>`.
   - **0.3.0 or newer:** `forge share <name> [note]` on a private page shares
     the newest version only; on a page already shared it leaves its public
     versions as they are and lists them. Give the `public:` line, and pass on to the owner every
     `kept private:`, `held back:`, `also public:` and `also shared:` line,
     with the take-down command when it gives one. Add `--all-versions` only when
     the owner asks for earlier versions to be public too. No word of a note
     may start with a dash.
   - **Older than 0.3.0:** `forge share <name> [note]`, then give the
     `public:` line. It shares the page's earlier versions too; its history
     page lists them for anyone with the link. Before sharing a page with more than one version, tell the
     owner its earlier versions go public too, and offer to keep one off
     (`forge unshare <name> --version N` before sharing, which needs a host
     set; after sharing it takes the version down, but it was public until
     then) or to publish a clean copy under a new `--name`.
4. **Take something down:** `forge unshare <name>` (whole page) or
   `forge unshare <name> --version N` (one old version). Pass on the
   `old link:` and `saved copies:` lines; never say a page is gone everywhere.
   When the old link `STILL ANSWERS`, tell the owner it may still be read, and
   offer to look again later with the command it prints (not if the page was
   shared again since: it would take it down). When it `could not be
   checked`, say so. An older Forge prints neither line (it says `now returns
   not found` or `is confirmed not to serve it` without opening the link): on Cloudflare,
   tell the owner the old link can still show a saved copy for up to a week. If it ends `NOT
   FINISHED`, treat the page as possibly still public and follow the message. If
   it says another machine shared the page again, ask the owner before repeating
   the take-down. When `forge share`
   held that version back (`kept private:`), run this with 0.3.0 or newer: an
   older Forge says it is already done and records nothing, so a later
   `--all-versions` could put the version up. When a `note:` line names another
   page that still links to it, or has the same title or sub-page, tell the
   owner, with what the line says to do.
5. **Rename:** `forge rename <old> <new>` changes only the page's name; its
   links, versions and visibility stay the same, so it needs no owner ask, for a
   private or a shared page (no new version goes public). Tell the owner the old
   name stops working in forge, and update notes or scripts that name it.
6. **Never** use a vendor's own artifact or publish feature (for example
   Claude's Artifact tool) unless the owner asks for that vendor's by name.

Other commands: `forge list` (every page and its links), `forge check`. What a
command takes: `forge help <command>`, in that order.
When a forge command fails and the owner wants to report it, run
`forge feedback` and give them the block it prints (only versions, counts,
yes/no facts and fixed words Forge chose, such as the host's kind and the
shell's name: no names of the owner's, paths, tokens or error text; it is handed to a
clipboard tool, and its last line says whether one took it), to paste, with a screenshot of the error, where they ask for help. A
helper who needs more asks for a screenshot of `forge check`, which the owner
reads before sending.

**Running it safely:**
- Give every `forge` command a timeout of at least 10 minutes, and never stop it
  mid-run: a deploy can take minutes. If one was stopped anyway, never say it
  was cancelled: its change may already be saved, or still finish in the
  background, and a share may be public or become so. Run `forge recover`,
  which waits for what still runs, and do the steps it names.
- `forge` writes to the store outside this folder and uses the network. In a
  sandboxed session, ask to run it outside the sandbox.
- Never edit the store or run git in it. On a refusal about the store (hand
  edits, `STOP`, `NOT FINISHED`, `NOT KNOWN`), quote the message to the owner,
  then say in plain words what it means for the page: whether it was saved,
  and whether the public link shows it. The exceptions the messages
  themselves name: `forge recover` after an interrupted command (it removes
  forge's own temporary copies and lists the last changes saved), then the
  steps it names, or the same command again if it is not
  in that list with the time you ran it and the owner still wants it; `forge sync`,
  `forge list` and `forge deploy` when a message names them as the next step.
  One more the message names: when forge refuses because this copy has
  commits its remote lacks (a `config.json` change the owner committed by
  hand), the owner pushes them with `git -C <store> push`; then run the
  same command again. And when forge refuses over a `config.json` change and
  the owner confirms they made it on purpose, the commit line the refusal
  prints (never when the change put a token into `config.json`).
  Clearing hand edits (or a half-updated copy) is the owner's call: only
  when asked, run `forge recover --set-aside` (it keeps every version under a
  named git ref, then clears the copy), then `forge sync`. The refusal prints
  the path of the engine's reference (`docs/reference.md`) and the section
  that explains it.
- Read the exit code first (these are the codes of the commands that write
  the store; `forge update` has its own, in the reference's update row, and
  its exit 1 can come after this copy of Forge moved):
  - 0 finished; the results are on stdout.
  - 1 refused, nothing changed.
  - 3 saved, but not finished: the link site is not confirmed, or a later
    step failed. The results are still on stdout: hand over the `private:`
    link. It works on this machine unless stderr says `not in this machine's
    copy of the store until it catches up`; then say so. A `public:` line
    means the link site was confirmed to show the page; without one, the
    public link is not confirmed until the step is done, and on a
    take-down the page may still be public until then. Do the next step stderr names after `finish with:`; it is not always
    `forge deploy`. A take-down whose stderr says `is public: another machine
    has since shared it` was undone by another machine: tell the owner, and run the printed `forge unshare` only if the owner still wants it down; never report it taken down.
  - 4 not known whether the change was saved. When online, run forge sync,
    then forge list: if the change is there, run forge deploy to finish; if it
    is not, run the same command again. After a `forge unshare`, run forge
    sync, then the same command again instead: a take-down is safe to repeat,
    and forge list does not always show whether this one was saved.
    Do not tell the owner it is done
    before that last step exits 0.
  - 75 busy, nothing changed: run it again. From `forge sync`: the store was
    busy; its pages can still be read, possibly slightly behind.
