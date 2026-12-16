# Changelog

What changed in each release of Forge, written for the people who use it.

Forge follows [Semantic Versioning](https://semver.org/) and this file follows
[Keep a Changelog](https://keepachangelog.com/). While the version starts with
0, a minor release (0.1 to 0.2) may carry a breaking change; this file says
so under that release. To update a copy cloned with git, run `forge update`
(`forge update --check` only says whether a newer release exists).

## [Unreleased]

- Forge runs on Windows 10 and 11 in plain PowerShell (PowerShell 7 and the Command Prompt work too), with no WSL and no perl: it needs Node 22 or newer and Git for Windows. Install it with `git clone https://github.com/rishmadaan/forge-artifacts "$HOME/forge-artifacts"`, then `node "$HOME/forge-artifacts/bin/install"`; these two lines work as written in bash and zsh too. If an earlier attempt already left a `forge-artifacts` folder, SETUP.md step 2 says how to bring it up to date instead of cloning again. On Windows the installer writes the command as two small files in `%USERPROFILE%\.local\bin`, `forge.cmd` for PowerShell and the Command Prompt and `forge` for Git Bash (where Claude Code runs its commands), links the skill with junctions (no administrator rights needed), and adds that folder to your user PATH, saying so: open a new terminal window afterwards. `node "$HOME/forge-artifacts/bin/install" --uninstall` takes the folder off your user PATH again, only if the installer added it. Commands Forge prints there run as printed in PowerShell. SETUP.md's "On Windows" section says what differs, including the PowerShell forms for storing a host token.
- On Windows Forge keeps the same promises: one writing command at a time per store, frozen versions, the privacy check, the exit codes and the installer's refusal to replace what it did not make. There the lock lasts until the command, the git it started and the host's upload tool have all ended, even when the command was ended from Task Manager, so a later `forge unshare` waits for an upload still running and deploys after it; a hook or push transport git itself started, still running after both, is not covered (it does not touch the link site). A command waiting for the lock there cannot name what holds it. Checked on macOS and Linux only, because those tests' stand-ins are shell scripts, POSIX signals or POSIX file modes: the exit codes after a push whose answer was lost, or after a failure once the push landed (3 and 4, and their printed next steps), and a temporary folder that cannot be removed after the push; the edge cases in `test/edge-rules.test.js`, among them a private page in another encoding copied into a shared folder; Ctrl-C while waiting for the lock; `forge open`'s timeout and `privateBaseUrl`; and a setting file or folder Forge cannot read or write.
- New stores carry a `.gitattributes` file that stops git from changing line endings in them (Git for Windows does by default), so a page is byte-identical on every machine. A store made earlier needs nothing on macOS and Linux. To use one on Windows, add that file first, on the machine where it lives, then clone it on Windows; Forge on Windows refuses a store without it and gives the steps (`workspace-template/schema.md`, ".gitattributes", has them in full).
- Inside WSL, `forge open` now opens the page in the Windows browser.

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

[Unreleased]: https://github.com/rishmadaan/forge-artifacts/compare/v0.1.3...HEAD
[0.1.3]: https://github.com/rishmadaan/forge-artifacts/releases/tag/v0.1.3
[0.1.2]: https://github.com/rishmadaan/forge-artifacts/releases/tag/v0.1.2
[0.1.1]: https://github.com/rishmadaan/forge-artifacts/releases/tag/v0.1.1
[0.1.0]: https://github.com/rishmadaan/forge-artifacts/releases/tag/v0.1.0
