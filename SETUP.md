# Setting up Forge (a guide for an agent)

You are an AI agent helping a person set up Forge on their machine. Walk them
through these steps in order. Do every step you can do yourself (running
commands, editing files); stop and ask only for what only they can do (signing
in to a host, creating a project and a token, choosing names). Explain each step in one or
two plain sentences before doing it. Never print a token, never write one into
a file in a repository, and never paste one into the chat: the person types it
into their own terminal or secret manager.

Forge publishes HTML pages to a link site the person owns. A new page is
private; one more command shares it. Read `README.md` in this repository, and
`docs/reference.md` for each command in full, if you need detail.

**The clone** is the folder Forge is installed from: the one this SETUP.md
sits in, or the folder step 2's installer names when it says Forge is
already installed from another folder. The lines below write it as
`"$HOME/forge-artifacts"`; if it is another folder (`forge-artifacts-2`,
and so on), use its path there instead. Once Forge is installed, the clone
stays where it is, under its name: the command runs from that folder. The
installer prints the exact lines that run the command by its full path
(`full path:`), and the command's name: `forge`, or `forgee` when another
program owns that name (step 2); the steps say `forge`.

**If something goes wrong** and the person wants help, run `forge feedback`.
When `forge` is not found in a terminal opened before the install, run the
installer's `full path` line with ` feedback` after it; before the install,
`node "$HOME/forge-artifacts/bin/forge" feedback` (the clone, above). It prints only
versions, counts, yes/no facts and fixed words Forge chose (the host's kind,
the shell's name), with no names of theirs, paths, tokens or error text, and
never runs their secret command. It hands the block to a clipboard tool,
and its last line says whether one took it; the
person pastes it, with a screenshot of the error, where they ask for help. A
helper who needs more asks for a screenshot of `forge check`, which the person
reads before sending.

## 1. Check the prerequisites

macOS, Linux, or Windows 10 or 11, with:

- Node 22 or newer: `node --version` (it brings `npx`, which runs the host's
  upload tool).
- git: `git --version` (on Windows, Git for Windows), with a name and email
  set, since every change to the store is a git commit:
  `git config --global user.name` and `git config --global user.email` must
  each print a value. If one is empty, ask for it and set it with
  `git config --global user.name "Their Name"` and
  `git config --global user.email "their@email"`.
- On macOS and Linux, perl (in bash or zsh: `perl -v`; the store lock uses
  it there). Windows needs no perl.

If one is missing, help them install it with their system's usual package
manager (on Windows, the installers from nodejs.org and git-scm.com, or
`winget install OpenJS.NodeJS.LTS` and `winget install Git.Git`), then open a
new terminal and check again (an agent's own session sees a new install only
once it is restarted, or by the program's full path).

### On Windows

Forge runs natively on Windows; it needs no WSL. Do the setup in Windows
PowerShell, the one Windows opens by default: steps 1 to 4 below were walked
there as written. Once installed, `forge` also runs from PowerShell 7, the
Command Prompt and Git Bash. What differs:

- Type the install commands exactly as step 2 shows them: `node` first, then
  the path in double quotes. Typed without `node`, PowerShell hands the file
  `bin/install` to Windows, which does not run it, and nothing is installed.
  Every installer line in this guide, and in Forge's own messages, starts
  with `node`.
- `bin/install` writes the command as two small files in
  `%USERPROFILE%\.local\bin`: `forge.cmd`, which PowerShell and the Command
  Prompt run, and `forge`, which Git Bash runs (Claude Code on Windows runs
  its commands in Git Bash). It adds that folder to their user PATH (the list
  of folders Windows keeps for their account) and says so. Only a terminal
  opened afterwards finds `forge`: after step 2, they close the terminal and
  open a new PowerShell window (an editor's built-in terminal needs the editor
  restarted). `node "$HOME/forge-artifacts/bin/install" --uninstall` removes
  that folder from the user PATH again, only if it added it.
- The skill folders are junctions, Windows' folder links, which need no
  administrator rights.
- Make pages with a text editor, the agent's own file tool, or PowerShell's
  `Set-Content -Encoding UTF8`, never with `>` or a bare `Set-Content`:
  Windows PowerShell writes UTF-16 or the system's code page that way, and
  Forge reads a page as UTF-8, so an accented letter or any non-Latin text
  would be garbled in the published page.
- Keep the clone under their home folder (step 2's default): there
  `forge.cmd` names it through `%USERPROFILE%` and holds only plain letters.
  From a folder outside it whose name holds a letter outside ASCII (such as
  `ë`), the Command Prompt can misread `forge.cmd`, since it reads a batch
  file in the console's code page.
- In PowerShell, a file or page name that holds `&` or `^` with no space in
  it, or a `%NAME%` pair with or without a space, reaches Forge changed,
  quoted or not: PowerShell hands it to `forge.cmd`, and the Command Prompt
  reads it. `'Q&A.html'` arrives as `Q` (and the Command Prompt tries to run
  `A.html` as a command), `a^b.html` as `ab.html`, `'%TEMP%.html'` and
  `'%TEMP% b.html'` with the temp folder's path in them; a lone `%`
  (`100%.html`) arrives as typed, and so does `'a b&c.html'` (PowerShell puts
  a name with a space in double quotes, which keep `&` and `^` but not a
  `%NAME%` pair). In the Command Prompt, quote such a name (`"Q&A.html"`); a
  `%NAME%` pair is read there whatever the quotes. For such names use Git
  Bash's `forge`, or in PowerShell `node "$HOME/forge-artifacts/bin/forge" ...`,
  which passes every name as typed. The lines Forge prints on Windows are
  PowerShell lines, whether or not a line says so ("in PowerShell"); run
  them there. When such a line holds one of these names, put
  `node "$HOME/forge-artifacts/bin/forge"` in place of its `forge` and run it
  in PowerShell.

Forge already set up inside WSL keeps working there, and `forge open` there
now opens the page in the Windows browser (with `xdg-open`, as before, when
WSL leaves the Windows folders off its PATH). WSL puts a Windows install's
`forge` (the Git Bash one) on its PATH too, where it stops with one line. An
installer from Forge 0.1.3 or earlier takes that file for another program
and installs the command as `forgee`, so inside WSL update Forge (step 7)
before running its installer again after a Windows install: run `forgee
update` if the WSL installer named the command `forgee`; otherwise run `forge
update`. If it said `forgee`,
`node "$HOME/forge-artifacts/bin/install" --command forge`, run with WSL's
own clone, takes the name back.

## 2. Install the command

These commands work as written in bash, zsh and Windows PowerShell.

1. Clone this repository somewhere they will keep it, for example
   `git clone https://github.com/rishmadaan/forge-artifacts "$HOME/forge-artifacts"`.
   If you are reading this file from a clone you just made, this item is
   done: that folder is the clone. If git says that folder already exists
   (an earlier attempt, or Forge installed before), that is expected: leave
   it as it is and run nothing from it. Clone into the next free folder instead,
   `"$HOME/forge-artifacts-2"` (then `-3`, and so on), and use that folder
   from then on ("The clone", at the top). The old folder is theirs, unless the installer, in item 2, says Forge is already
   installed from it (on macOS and Linux, it names a link to that folder's
   `bin/forge`): then keep it where it is, under its name (the command runs
   from it), and the new clone is the one to delete.
   Before they delete an old folder, run `forge store` (after item 2), which
   says where their pages are, and look for a `workspace` folder inside the
   old one: pages can be kept there. Delete it only when it holds none.
2. Run `node "$HOME/forge-artifacts/bin/install"`, then
   `node "$HOME/forge-artifacts/bin/install" --check`.
   If the installer says Forge is already installed from another folder
   (Windows), or names a link to another folder's `bin/forge` that still
   exists (macOS and Linux), Forge is installed and nothing was changed: tell
   them so and stop there (`forge update` updates it, step 7). If the folder
   it names is gone, follow the refusal instead: move the old command aside
   and run the installer again.
   If the agent already has Forge's `publish` skill from a plugin store (a
   Claude Code plugin, a Gemini CLI extension, or `npx skills add`), run
   `node "$HOME/forge-artifacts/bin/install" --no-skill` instead: it links the
   command only, and records that choice so later runs keep it
   (`node "$HOME/forge-artifacts/bin/install" --skill` links the skill again).
3. On macOS and Linux: if `--check` says `~/.local/bin` is not on `PATH`, add
   it to their shell profile, in bash or zsh (for example
   `export PATH="$HOME/.local/bin:$PATH"` in `~/.zshrc` or `~/.bashrc`). On
   Windows the installer added it to the user PATH (`--check` says
   `user PATH: ok`). Then:
   - **The person** closes this terminal and opens a new one (on Windows, a
     new PowerShell window): `forge` works there.
   - **You, the agent,** keep the PATH your session started with. If it
     started before the install, add the folder for this session
     (PowerShell: `$env:Path += ";$HOME\.local\bin"`; Git Bash:
     `export PATH="$HOME/.local/bin:$PATH"`). If your shell starts fresh for
     every command (Claude Code's does), that is gone by the next one: run
     forge by the full path the installer printed instead, on its line
     `full path:` (on Windows, `full path, in PowerShell:` and
     `full path, in Git Bash:`; `--check` prints them again). That line names
     the command the installer chose, `forge` or `forgee`. Tell them that
     later agent sessions find the command by its name once the agent is
     restarted.
4. The command's name is the one the installer printed:
   `node "$HOME/forge-artifacts/bin/install" --check` says it on its line
   `command: <name>`. It is `forge`, or `forgee` when
   another program already owns the name `forge`. Do not find out by running
   `forge` itself: on such a machine that starts the other program
   (`docs/reference.md`, "The command's name", owns this rule). Use that
   name in every step below (the steps say `forge`).

## 3. Choose where the pages live (the store)

The store is a folder that is its own git repository. Ask where they want it:

- The default, `~/.forge`: run `forge init`.
- Anywhere else (for example inside a folder they already back up): run
  `forge init <path>`. forge records the path in its setting file,
  `$XDG_CONFIG_HOME/forge/settings.json` (else `~/.config/forge/settings.json`),
  so every agent finds it.

Then `forge store` shows which store is in use and why.

**Optional, for several machines:** create a private repository for the
store (for example a private GitHub repository; it **must** be private, because
the store holds the private pages), then in the store:
`git -C <store> remote add origin <url>` and
`git -C <store> push -u origin HEAD`. On each other machine: clone it, then
`forge store <path-of-the-clone>` if it is not at `~/.forge`. Every forge
change is pushed there. Once a host is set (step 5), each machine that shares or
deploys needs the token too, under the same name: in its environment, or
through its own `secretCommand` in its own setting file. Without it, a command
there that must upload ends `NOT FINISHED`.

## 4. A first private page (no host needed)

A new store works at once for private pages: there is nothing to fill in and
no host account is needed yet.

1. Make a small page in a new empty folder (`mkdir hello-test`, then, only
   if that worked, `cd hello-test`; if the name is taken, pick another, so
   an earlier page is never written over), for example
   `hello.html` with a `<title>Hello</title>`. In PowerShell:
   `Set-Content -Encoding UTF8 hello.html '<title>Hello</title><p>Hello</p>'`;
   in bash or zsh:
   `printf '<title>Hello</title><p>Hello</p>\n' > hello.html`. On Windows
   never use PowerShell's `>` or a bare `Set-Content` (see "On Windows").
2. `forge publish hello.html`. It prints `published hello v1 (private)` and a
   `private:` link: the page's file on this machine. `forge open hello`
   opens it in the browser. Forge adds a dark-mode switch (unless the page
   marks itself dark-only with `<meta name="color-scheme" content="dark">`)
   and Markdown copy and download buttons ("Copy as Markdown", "Download
   .md") to every page it publishes; the source file is not changed.
3. Change the page and run `forge publish hello.html` again: it prints
   `published hello v2 (private)`. The link stays the same and shows the
   latest version; every version keeps a frozen link of its own. Publishing an
   unchanged file makes no new version.
4. `forge list` shows every page; `link site: none` there just means no host
   is set yet. To change a page's name later, `forge rename hello <new-name>`:
   only the name commands take changes, never its links (the steps below keep
   saying `hello`).

If a command ends `NOT FINISHED` or `NOT KNOWN`, read its message to them and
follow the step it names (`docs/reference.md`, "Exit codes").

Optional: `privateBaseUrl` in the store's `config.json`, set only if something
serves the store's `private/` and `public/` folders at one address, and only to people
who may see every private page; and the
store's own look in `brand` (`name`, an `accent` colour like `#3451b2`, a
`fontStylesheet` address for its fonts, an `iconFile` SVG for the browser tab;
`workspace-template/schema.md` in the Forge folder lists them).
Commit a change to `config.json` with
`git -C <store> commit -m "store look" config.json`. An `iconFile` SVG is
committed with it, since forge writes from the committed store:
`git -C <store> add icon.svg` (your file's path in the store), then
`git -C <store> commit -m "store look" config.json icon.svg`. When the store has a remote
(step 3) push it at once: `git -C <store> push`. forge refuses to write while
this copy has commits its remote lacks, and says so; an uncommitted change to the store refuses too (its
message gives the commit line for `config.json`).

## 5. Pick a host and create its project and token (to share pages)

Only when they want to share pages: a shared page goes on a public link site,
a static site on a host account the person owns. Ask which host they use or
prefer; Cloudflare Pages is the one tested for real, Vercel and Netlify are
supported but so far tested only against a stand-in host.

Each has a free plan. Tell them its limits before they choose (read on the
hosts' own sites on 2 January 2027; they change, so check again, and read the
host's terms first if the pages are for a business):

- **Cloudflare Pages:** up to 20,000 files on the site.
- **Vercel:** its terms say "You shall only use the Services under a Hobby
  plan for your personal or non-commercial use" (Hobby is the free plan).
- **Netlify:** on accounts made since 4 September 2025, 300 credits a month.
  Each successful production deploy takes 15 (a Forge upload that succeeds is
  one), and visits use credits too. Once the credits are used up, "all of your web
  projects (sites/apps) are paused", and visitors find a "Site not available"
  page, until the next billing cycle or a paid plan. So do not use an account
  that holds a site they need. Older accounts are on a legacy plan, with
  limits of its own.

Setting the host, sharing, updating a shared page and taking one down can each
upload.

**Create a new, empty project used only for Forge. Never use a project that
already serves a site: Forge's upload replaces what it serves.** This holds for
all three hosts.

Do it in this order: the project and the token first, then the token stored
under a name and checked, then `forge host`, then a first share. `forge host`
deploys to the new link site and reads it back, so it proves the project, the
token and the address at the step where they were made. The person signs in
and creates the project and the token; you run the commands with the ids they read out (ids
are not secrets; the token is).

### Cloudflare Pages

1. Create a new, empty Pages project for direct upload (no Git connection), named for
   example `pages-<something>`, with production branch `main`:
   https://developers.cloudflare.com/pages/get-started/direct-upload/
   The dashboard asks for a zip file or a folder to start with: a folder
   holding one small file will do, since Forge's first upload replaces it.
   Note the address Cloudflare shows for the project: if the name was already
   taken, it has a few more characters than the name. Use that address for
   `--url`.
2. Find the account ID (shown in the Cloudflare dashboard for the account).
3. Create an API token with the permission **Account, Cloudflare Pages,
   Edit**: https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/
   forge looks for it under the name `FORGE_CLOUDFLARE_TOKEN`.

### Vercel

1. Create a new, empty project (Forge uploads a plain folder with no build). Find its **Project ID** (`prj_...`) in the project's settings and
   the **Team ID** of the team that owns it in the team's settings.
2. Create a token: https://vercel.com/account/tokens. forge looks for it under
   the name `FORGE_VERCEL_TOKEN`.
3. The link site must be public: if their deployment protection covers the
   production domain, forge will report `not confirmed live`.

### Netlify

1. Create a new, empty site (Netlify calls it a project) to deploy manually, and find its
   **Project ID** in the project's configuration.
2. Create a personal access token: Applications, Personal access tokens, New
   access token (https://app.netlify.com/user/applications#personal-access-tokens).
   It is shown once. forge looks for it under the name `FORGE_NETLIFY_TOKEN`.

### Store the token under a name

forge reads the token by its name (the host's name above): from the
environment, or from their secret manager. Offer the two:

- **Environment:** in bash or zsh, they add `export FORGE_CLOUDFLARE_TOKEN=<token>` (their
  host's name) to their shell profile themselves (you do not see the value),
  then open a new terminal: a profile change reaches only new terminals. On
  Windows they run this in PowerShell themselves; it asks for the token
  without showing it and keeps it as a variable of their account, which
  only new terminals see:
  `$t = Read-Host 'token' -AsSecureString; [Environment]::SetEnvironmentVariable('FORGE_CLOUDFLARE_TOKEN', [Net.NetworkCredential]::new('', $t).Password, 'User')`
- **Secret manager:** they store the token there under that name, then you set
  in the setting file (`$XDG_CONFIG_HOME/forge/settings.json`, else
  `~/.config/forge/settings.json`) the key `"secretCommand"` to the command
  that prints it, with `{name}` where the name goes, for example
  `"fnox get {name}"` or `"op read op://Private/{name}/credential"`. On
  Windows the command must start a program (an `.exe`), not a `.cmd` or `.bat`
  file, named by a path without spaces: give just its name when its folder is
  on PATH.

Check it without printing the value, by its length. In bash or zsh: `printenv
FORGE_CLOUDFLARE_TOKEN | wc -c` for the environment, or the secret command
with the real name piped to `wc -c`; a number above 1 means it is there. In
PowerShell: `$env:FORGE_CLOUDFLARE_TOKEN.Length`, or
`"$(fnox get FORGE_CLOUDFLARE_TOKEN)".Length` for the secret command; a number
above 0 means it is there.
If your own length check reads 0 after they changed their shell profile (on
Windows, their account's variables), your
session started before the change and does not see it: ask them to restart
the agent's session from a new terminal, then check again. For an agent, the
secret manager with the default name is the smoother route: the secret
command runs fresh every time, in any session.

### Set the host

Run the line for their host (the `--url` may be their own domain once it
points at the project). The values given to `--project` and `--account` are ids, not secrets: they are
saved in `config.json`, committed and printed. Never put a token there.

- `forge host cloudflare-pages --project <project name> --account <account id> --url https://<the address Cloudflare shows>`
- `forge host vercel --project <project id> --account <team id> --url https://<project>.vercel.app`
- `forge host netlify --project <project id> --url https://<site>.netlify.app`

1. **The default name.** Keep the host's default token name (above), so
   `--token-name` is not needed. If that name resolves to no secret here,
   `forge host` refuses and saves nothing.
2. **A name of your own.** A name typed with `--token-name` is looked up in
   the environment only, never handed to the secret command (a token pasted
   there by mistake would otherwise reach another program's command line).
   For a token kept in a secret manager under another name, put it in the
   environment for that one run: `NAME="$(fnox get NAME)" forge host ...
   --token-name NAME` (in PowerShell: `$env:NAME = (fnox get NAME); forge
   host ... --token-name NAME`, which keeps it in that terminal until it
   closes). The name is saved, and every later share and deploy
   reads it from the environment, then from the secret command, so a
   later deploy needs NAME in the environment again, or a secretCommand that
   answers NAME. forge never prints what was typed; if what was typed was the
   token itself, the refusal says to revoke it and create a new one.
3. **Success.** It writes the host into the store's `config.json`, commits it,
   deploys the link site, reads it back, and prints `host set: ...` and
   `try: forge share <name>`.
4. **Not proven.** If it prints `host saved, not proven: ...` and ends
   `NOT FINISHED` (exit 3), the host is saved but the site was not confirmed.
   Its last line names both fixes: `finish with: a wrong project or address:
   run the same forge host line with the right values and --replace; a token
   problem: fix the token, then forge deploy; the site not answering yet, or
   a network failure: forge deploy again in a minute`. If another machine
   set the host meanwhile, the last line names that host instead and the
   same three causes; for a wrong project or address there it says to ask
   them before replacing it (that would undo the other machine's change).
5. **Replacing a host.** A store that already has a host refuses; moving to
   another host is `--replace`: when the address changes, every public link
   moves, and the old address keeps serving what was deployed to it. When the project changes, the note
   about the old one says: if forge deployed pages to that project, every
   page shared until then stays public there, out of unshare's reach; delete
   it there when nothing should stay public. If that project is used for
   something else, forge's upload replaced what it served there: redeploy it
   from its own source. (`docs/reference.md`, `forge host`, says
   what moves.)

### Try sharing

Only when the person wants the sample public, and only after `forge list` shows
that `hello` is the sample from step 4: its `source:` line names the file made
there.

`forge share hello` uploads to the host and prints a `public:` line once the
link site was read back showing it. Sharing a private page puts up only its
newest version, and the output says so: `hello` was published twice in step 4, so it reads

```text
shared hello (latest v2)
kept private: v1 (only the newest version is shared)
public: https://<their link site>/d/<12 characters>/
private: <the page's private link>
```

`forge unshare hello` takes it down again. On Cloudflare the old link can still
show a saved copy for up to a week (`docs/reference.md`, "Taking something
down"). If it ends `NOT FINISHED`, the page
may still be public: follow the message. If it says another machine shared the
page again, ask them before repeating the take-down.
Once a host is set, `forge list` also prints a `master index:` line: a page
forge generates on the link site listing every shared page, never a private
one (`docs/reference.md`, "Is the link site current?").
`forge check` checks the store and reads the link site too: `forge check OK` is
about the store, and a `note:` before it says when the link site is behind or
could not be read.

## 6. Make every agent use Forge

1. Run `node "$HOME/forge-artifacts/bin/install" --check` again and read its
   two skill lines. `linked:` means agents that read skills from that folder
   (`~/.agents/skills` or `~/.claude/skills`) find Forge's `publish` skill
   there. `skipped:` means another tool's `publish` skill is there, and agents
   reading that folder get that one, not Forge's. For a folder marked
   `skipped:`, and for agents that read neither folder, point them at Forge's
   skill file by its full path, `<this repository>/skills/publish/SKILL.md`
   (`--check` prints it). `not linked, by choice:` means only that skill
   linking was turned off
   (`node "$HOME/forge-artifacts/bin/install" --no-skill`). It does not check
   that a plugin store installed the skill: for each agent, confirm Forge's
   skill is enabled where that agent will use it.
2. Paste this paragraph into the instructions file each agent reads (for
   example `AGENTS.md`, `CLAUDE.md`, or the agent's global instructions),
   with `<command>` replaced by the name from step 2 (`forge` or `forgee`),
   and `<skill>` by `the publish skill` when both skill lines say `linked:`;
   when they say `not linked, by choice:`, by that agent's confirmed name for
   Forge's skill (a Claude Code plugin shows it as `forge-artifacts:publish`);
   otherwise, or when either says `skipped:`, by the full path of Forge's
   `SKILL.md`:

> To publish any page meant to be read (a report, plan, explainer, deck,
> mockup), use Forge, never a vendor's own artifact or publish feature: run
> `<command> publish <file.html | folder>` and give me the `private:` link it
> prints. On this machine the command is `<command>` (another program may own
> the other name, so never run a different one). Share a page
> (`<command> share <name>`) only when I say to share or send it. Updating a
> page that is already shared needs `--live`: ask me first.
> Follow <skill> for everything else.

3. Done. Tell them, in one line each: where the store is (`forge store`),
   which host serves the link site, where the token is read from, and the
   name of the command on this machine.

## 7. Later: updating Forge

This step is for later: the setup is finished at step 6. Tell the person how
to update. When a new release is out (GitHub can say so: on the repository
page, Watch, then Custom, then Releases), run `forge update --check` to see
what it brings, then `forge update`. It fast-forwards this repository to the
release and prints what changed. It updates the command in this clone, and
skill links made by `bin/install` update with it. A skill installed through a
plugin store updates separately, through that store:
`claude plugin update forge-artifacts@forge-artifacts`,
`gemini extensions update forge-artifacts`, or `npx skills update`. `forge
update` refuses, changing nothing, when this copy is not a git checkout, has uncommitted changes or commits of its own,
or while another forge command holds the store lock; run it when no other
forge command is running. The
store is not touched. `CHANGELOG.md` lists every release.
