# Changelog

What changed in each release of Forge, written for the people who use it.

Forge follows [Semantic Versioning](https://semver.org/) and this file follows
[Keep a Changelog](https://keepachangelog.com/). While the version starts with
0, a minor release (0.1 to 0.2) may carry a breaking change; this file says
so under that release. To update a copy cloned with git, run `forge update`
(`forge update --check` only says whether a newer release exists).

## [Unreleased]

## [0.4.0] - 2027-01-02

Forge explains itself to someone meeting it for the first time. While the version starts with 0, a minor release may change behaviour; the changes that can affect you are marked **Changed**.

- **A new README.** It starts with what Forge is, whether it is for you, and what you need before you can send a link, and shows a picture of a saved page. A new "Share a page" part has a prompt your agent can follow to set up sharing. The plugin-store install lines moved to `docs/reference.md`.
- **Changed: `forge` alone prints a short screen** with the six commands a first day needs. `forge --help` still prints every command and rule; a script or agent that ran bare `forge` to read them should run that instead. `forge -help` and `forge help -help`, which were errors, print the short screen too.
- **An unknown command gets two lines, not the full text.** `forge delete`, `remove`, `rm` and `unpublish` say that Forge has no delete and name `forge unshare`.
- **A private link that is a file says so.** `forge publish` and `forge open` add a line under it: `(a file on this computer: it opens here only, and is not a link to send)`.
- **These messages now give SETUP.md's full path and step:** what `forge init`, `publish` and `list` say about setting a host, the refusal when no host is set, and a failed upload. The refusal also says to use a new, empty project, because an upload replaces what the project serves, and no longer suggests `--token-name`, which the guide says to leave out.
- **Changed: taking down a whole page no longer needs a host.** On a store with none, `forge unshare <name>` ends with exit 0 for a page it has (`report is private: nothing to take down`), and says `unknown document` for a name it does not know. `forge unshare <name> --version N` still needs a host and refuses without one.
- **An upload says what goes up:** `uploading the link site (5 files) to Cloudflare Pages project site; private pages are never uploaded ...`, where it said `deploying 5 files`, even after you saved a private page.
- **The installer ends with the next step**, under the name it installed (`forge` or `forgee`).
- **The guides now say how long a take-down can take on Cloudflare.** A page you take down can stay open at its old link for up to a week, from the copy Cloudflare keeps where it was opened, and earlier uploads keep it at their own addresses. This was always so; `docs/reference.md` ("Taking something down") says what you can do.
- **Corrected in SETUP: what each host's free plan allows.** It said all three were enough. Vercel's is for personal or non-commercial use only. On Netlify accounts made since 4 September 2025, each successful production deploy takes 15 of the free plan's 300 credits a month, and all the account's sites are paused when they run out. SETUP also says to use the address Cloudflare shows, which can differ from the project's name.

## [0.3.0] - 2027-01-02

Sharing a page now makes public only what you meant to share. While the version starts with 0, a minor release may change behaviour; the changes that can affect you are marked **Changed**.

- The publish skill says that only a pasted **public** link counts as the
  owner's yes to update a shared page; a private link only names the page.
- **Changed: sharing puts up the newest version only.** `forge share <name>` used to make every earlier version of the page public too. Now it holds them back and names them: `kept private: v1 (only the newest version is shared)`. A kept version is not deleted: it stays in your store at `private/d/<slug>/vN/`. While the page is shared, its history page lists only the public versions. To share the earlier ones as well, add `--all-versions` while the page is private. The same rule applies when you share a page again after `forge unshare`: versions that were public before stay private this time. A version you took down by name (`forge unshare <name> --version N`) is never shared again, not even with `--all-versions`.
- **Nothing that is public now changes by updating.** A page you already shared keeps every version it has online. `forge list` now shows them (`also shared: v1`); take one down with `forge unshare <name> --version N`.
- **Update every machine that uses the same store.** An older Forge can still use the store and keeps held versions private, but its own `forge share` still puts up every version that is not held or taken down. Take down a held version by name from an updated machine only: an older Forge says it is already done and records nothing, so a later `--all-versions` would put it up.
- **Updating a public page says what is still public.** `forge publish --live` replaces only the newest version, so a mistake in an older one stays at its own link. Forge now lists those versions and gives the line that takes one down: `still public: v1, v2 (to take one down for good: ...)`. `forge share` on a page already shared lists them too.
- **Forge calls a version private or public only once it has read your link site back.** When an upload fails, it says `held back: v1, but it may still be public until forge deploy succeeds` instead, and `forge list` marks such a list `(not confirmed: see the link site line)`.
- **Changed: asking for help never acts.** `--help` or `-h` anywhere on a line prints that command's help and does nothing else, and `forge help <command>` works too. The one exception is a line that also holds `--token-name`: the check for a pasted token comes first, so such a line can be refused instead. Before, `forge share b --help` shared the page and `forge init --help` made a store in a folder named `--help`.
- **Changed: a word starting with a dash is no longer swallowed.** `forge share`, `init`, `deploy`, `sync` and `regenerate` refuse one they do not know. So a share note can no longer hold a word that starts with a dash; a dash inside a word or a quoted note is fine.
- **Changed: `forge publish` refuses a file whose name does not end in `.html` or `.htm`, and a page that holds a zero byte** (as most pictures and PDFs, and UTF-16 pages, do). It checks nothing else about the content. Before, a Markdown file or a picture became a broken page. A page you already saved from such a file stays as it is, but it cannot be published again from that file, even unchanged. To update it, publish an HTML file with `--name <the page's name>` (and `--live` if it is shared), which keeps its link; renaming the file alone does not update the page (usually it makes a new one).
- **Changed: `forge share` and `forge publish --live` print `public:` before `private:`.** A script that reads them should look for the label. On a shared page `forge list` says `not shared: v1` where it said `taken down: v1`; `forge list --json` keeps its shape, and its `takenDown` list now includes the versions share held back.
- SETUP says to use a new, empty project at your host, never one that already serves a site: Forge's upload replaces what it serves.

## [0.2.0] - 2026-12-17

Forge now runs on Windows. While the version starts with 0, a minor release may change behaviour; the changes that can affect you are marked **Changed**.

- **Windows, natively.** Forge runs on Windows 10 and 11 in plain PowerShell, with no WSL and no perl: it needs Node 22 or newer and Git for Windows. Install with `git clone https://github.com/rishmadaan/forge-artifacts "$HOME/forge-artifacts"`, then `node "$HOME/forge-artifacts/bin/install"`, then open a new terminal window. The installer puts `forge.cmd` (PowerShell and the Command Prompt) and `forge` (Git Bash, where Claude Code runs commands) in `%USERPROFILE%\.local\bin` and adds that folder to your user PATH, saying so; `--uninstall` takes off only what it added. SETUP.md's "On Windows" section covers the rest, including storing a host token in PowerShell. Every promise Forge makes on macOS and Linux holds there: one writing command at a time per store, frozen versions, the privacy check, the exit codes. The tests check a few cases on macOS and Linux only, because their stand-ins are shell scripts: the exit codes after a push whose answer was lost or after a failure once the push landed, Ctrl-C while waiting for the lock, `forge open`'s timeout, and a setting file Forge cannot read or write.
- **An earlier attempt is safe.** If a `forge-artifacts` folder is already there, the guides leave it untouched and clone beside it (`forge-artifacts-2`); the installer says when Forge is already installed from another folder, and changes nothing.
- **New command: `forge feedback`.** When something goes wrong, it prints one block to paste where you ask for help, made only of versions, counts, yes/no facts and fixed words (your system and its version number, the shell, whether this terminal finds `forge`, how many problems `forge check` finds, the host kind, whether a token is set), and copies it to the clipboard when it can. It never prints a name, path, token or error text, and never runs your secret command. It still runs when the store or the setting file is broken.
- **Changed: a forced stop can no longer undo an unshare.** The store lock now also covers the git and upload programs a command starts, on every system. If a command is killed mid-upload, the next command waits for that upload (or ends "busy", naming it) instead of running alongside it, so a later `forge unshare` deploys last. In 0.1.3 and earlier the leftover upload could finish after the unshare and put the page back online. Tested with npm and a stand-in for the hosts' upload tools; if a real tool lets go of the lock early, `forge deploy` after it ends puts the site right.
- **Changed: `V1` and `Versions` folders are refused.** `forge publish` refuses a folder whose top level holds `V1`, `Versions` or any capitalisation of the store's own version folders, as it already refused `v1` and `versions`. On a folder that ignores case (Windows, and macOS by default) such a folder in a later version overwrote a frozen version's files; 0.1.3 had this gap on macOS.
- **Stores keep their exact bytes everywhere.** New stores carry a `.gitattributes` file so git never rewrites line endings, and a page is byte-identical on every machine. An existing store needs nothing on macOS and Linux; to use one on Windows, add that file where it lives first, then clone it there (`workspace-template/schema.md` has the steps; Forge on Windows refuses a store without it and says so). On Windows Forge also refuses a store holding two names that differ only by case, which Windows cannot keep apart.
- **The installer is run as `node "<clone>/bin/install"` everywhere**, so the same line works in PowerShell, bash and zsh; its own messages print that form.
- **Inside WSL**, `forge open` opens the page in the Windows browser. If you install Forge both on Windows and inside WSL, update the WSL copy before running its installer again.
- **Fixed:** a Forge clone whose files git turned into CRLF line ends now stamps the same page bytes as any other.

## [0.1.3] - 2026-12-09

- Every page Forge writes now has a browser-tab icon instead of the browser's blank square: each published page's `index.html` (other HTML files in a published folder are copied unchanged), every history page, the master index, and the store's 404 page and root placeholder. It is Forge's own icon unless the store sets `brand.iconFile` in `config.json` to an SVG file inside the store (at most 32 KiB); commit the file together with `config.json`. A file that is missing, outside the store, not a file, does not start like an SVG or is too large stops every command that loads the store, with a message naming it, and Forge never quietly uses its own icon instead. A page that declares its own icon keeps it. The icon is embedded in the page, so it also shows on a private link and adds no file to upload.
- Pages you already published keep no icon: a frozen version never changes, and publishing an unchanged file again changes nothing. A page gets the icon the next time its source changes and you publish it (with `--live` if it is shared). A page brought in with `forge import` from a site made before Forge added icons, and not published since, gets one new version, with the icon, the next time you publish it, even unchanged. History pages, the master index, the 404 page and the root placeholder get the icon on the next publish that makes a new version, or the next `forge share`, `forge unshare` or `forge rename`, or at once with `forge regenerate`. A new store's 404 page and root placeholder get the icon from its first publish. The 404 page and the placeholder are stamped once, so changing `brand.iconFile` later does not change the icon on them. On a store with a host, the first command after updating that writes the store (a private publish included) also uploads the link site once, adding the icon to its 404 page and root placeholder; running `forge regenerate` right after updating does this on purpose.
- Fixed: the dark-mode switch and the Markdown buttons could land in the wrong place on a page holding a character that grows when lowercased (such as the Turkish dotted capital I), because the end of the page was found in a lowercased copy.

## [0.1.2] - 2026-11-27

- Dark mode no longer shows a page that sets no colours of its own as black on black. Dark mode follows the reader's device setting by default, so every reader in dark mode saw such a page as empty. Its text, plain links and form fields now read light on dark, as on pages that set their own colours. One case is unchanged: a page with no colours of its own that says it supports both light and dark (`color-scheme: light dark`) still reads black on black for a reader whose device is in dark mode, until they press the page's Light button; setting the text and background colours of the page's `body` avoids it. The scrollbar stays dark in browsers that support `scrollbar-color` (current Chrome, Edge, Firefox, and Safari 26.2 or later); older browsers may now draw it light, where 0.1.1 drew it dark. One rare case reads worse than in 0.1.1: an image whose own background uses `light-dark()` and that sits inside an element set to `color-scheme: light` now shows its dark background in dark mode; setting `color-scheme: light` on the image itself keeps it light.
- Pages you already published keep the dark mode they were published with: a frozen version never changes, and publishing an unchanged file again changes nothing. To give a page the fix, change its source (any change) and publish it again (with `--live` if it is shared). That makes a new version, and the page's link shows it; each older version keeps the old dark mode at its own link. A page brought in with `forge import` and not published since may get one new version, with the fix, the next time you publish it unchanged: Forge makes one when the page as stamped now differs from what was recorded at import. History pages and the master index, which were not affected, get the new dark mode on the next change to the store, or with `forge regenerate`.
- The `publish` skill also finds a Forge clone you already made through the command's own link (`~/.local/bin/forge` or `forgee`), so an agent whose skill came from a plugin store walks you through that clone instead of offering a second one.

## [0.1.1] - 2026-11-26

- Install Forge's `publish` skill from your agent's plugin store: Claude Code (`claude plugin marketplace add rishmadaan/forge-artifacts`, then `claude plugin install forge-artifacts@forge-artifacts`), Gemini CLI (`gemini extensions install https://github.com/rishmadaan/forge-artifacts`) or skills.sh (`npx skills add rishmadaan/forge-artifacts`). The `forge` command still comes from a clone of this repository. `forge update` updates the command; a skill from a plugin store updates through that store (`claude plugin update forge-artifacts@forge-artifacts`, `gemini extensions update forge-artifacts`, `npx skills update`).
- `bin/install --no-skill` links the command only, for an agent that gets the skill from a store. It removes the skill links this checkout made earlier, and only those; the choice is recorded and kept by later runs (`bin/install --skill` links the skill again). `bin/install --check` says `not linked, by choice:` for each skill path.
- The `publish` skill now tells an agent how to install the command when it is missing, with your yes first.
- The README shows Forge at work (a short recording), says that older versions stay at their own links, and answers "why not just run wrangler?".

## [0.1.0] - 2026-11-25

The first public release.

- `forge publish <file.html | folder>` publishes a page and prints a private link; a new page is private until you share it.
- Every version is frozen at its own link; republishing unchanged content changes nothing.
- `forge share` and `forge unshare` put a page on your own link site and take it down again; updating a shared page needs `--live`.
- Link sites on Cloudflare Pages, Vercel or Netlify (Vercel and Netlify tested against a stand-in host so far), set with `forge host`; every deploy is read back before forge calls it live.
- The store is a git repository you own (`~/.forge` by default); give it a remote to use the same pages from several machines.
- One exit code per store-writing command says whether the change was saved and whether the link site shows it.
- Every page gets a dark-mode switch (unless it is dark-only) and Markdown copy and download buttons; your source file is not changed.
- `bin/install` links the command and the `publish` skill for agents, as `forgee` where another program already owns the name `forge`.

[Unreleased]: https://github.com/rishmadaan/forge-artifacts/compare/v0.4.0...HEAD
[0.4.0]: https://github.com/rishmadaan/forge-artifacts/releases/tag/v0.4.0
[0.3.0]: https://github.com/rishmadaan/forge-artifacts/releases/tag/v0.3.0
[0.2.0]: https://github.com/rishmadaan/forge-artifacts/releases/tag/v0.2.0
[0.1.3]: https://github.com/rishmadaan/forge-artifacts/releases/tag/v0.1.3
[0.1.2]: https://github.com/rishmadaan/forge-artifacts/releases/tag/v0.1.2
[0.1.1]: https://github.com/rishmadaan/forge-artifacts/releases/tag/v0.1.1
[0.1.0]: https://github.com/rishmadaan/forge-artifacts/releases/tag/v0.1.0
