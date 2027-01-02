<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.svg">
    <img alt="Forge: your agents' pages, on a link site you own. Private until you share, every version frozen, your files on your host." src="docs/assets/hero-light.svg" width="860">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/rishmadaan/forge-artifacts/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/rishmadaan/forge-artifacts?sort=semver"></a>
  <a href="https://github.com/rishmadaan/forge-artifacts/actions/workflows/ci.yml"><img alt="Tests" src="https://github.com/rishmadaan/forge-artifacts/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p align="center">
  <a href="#try-forge">Try Forge</a> ·
  <a href="#forge-and-chat-app-artifacts">Forge and chat-app artifacts</a> ·
  <a href="SETUP.md">Setup guide</a> ·
  <a href="docs/reference.md">Reference</a> ·
  <a href="ROADMAP.md">Roadmap</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/rishmadaan/forge-artifacts/discussions">Discussions</a>
</p>

When your AI makes a report or a deck as an HTML page, Forge saves it privately.
When you want to send it, you can share a link on a site you own. Your files
and every version stay in your own Git repository.

## Try Forge

macOS, Linux and Windows. Your first page stays private on your computer: no hosting
account needed. Sharing it is a later, separate step.

**Let your agent do it.** Paste this into Claude Code, Codex, Gemini CLI or
any agent that can run commands on your computer:

```text
Set up Forge for me: clone https://github.com/rishmadaan/forge-artifacts to
"$HOME/forge-artifacts". If git says that folder exists, leave it as it is and
run nothing from it: clone into "$HOME/forge-artifacts-2" (or the next free
number) and use that one. Follow its SETUP.md steps 1 to 4 only, making the
test page in a new empty folder. If its SETUP.md says Forge is already
installed from another folder, tell me and stop there. Explain each
step, run the commands yourself, and stop once the private page opens. Do not
set up a host or share anything until I ask.
```

Your agent may ask for permission to download Forge or save files in your home folder.

<a id="quick-start"></a>**Or do it yourself.** Run the three blocks in order, continuing only when each succeeds (on Windows, follow [SETUP.md](SETUP.md) steps 1 to 4 in PowerShell instead).

1. Check the prerequisites: Node 22 or newer, git with your name and email
   set (every change to the store is a git commit), and perl (the store lock
   uses it). Every line must print something:

   ```sh
   node --version && git --version && perl -e 'print "perl ok\n"' &&
     git config --global user.name && git config --global user.email
   ```

   If the name or email is missing, set it with
   `git config --global user.name "Your Name"` and
   `git config --global user.email "you@example.com"`.

2. Install the command. Use an empty destination for the clone.

   ```sh
   git clone https://github.com/rishmadaan/forge-artifacts "$HOME/forge-artifacts" &&
     node "$HOME/forge-artifacts/bin/install" &&
     export PATH="$HOME/.local/bin:$PATH" &&
     node "$HOME/forge-artifacts/bin/install" --check
   ```

   The last line it prints, `command: forge`, names the command. If it says
   `command: forgee`, another program already owns the name `forge` (see
   [`forge` or `forgee`](#forge-or-forgee)): use `forgee` in every Forge command below and
   in the linked guides, including sharing and updates. For new terminals in zsh or bash, add
   `export PATH="$HOME/.local/bin:$PATH"` to `~/.zshrc` or `~/.bashrc`.

3. Create your store, then make a sample in a fresh folder and publish it privately.
   If you already have a store, start at the `sample_dir=` line.

   ```sh
   forge init &&
     sample_dir=$(mktemp -d) && cd "$sample_dir" &&
     printf '<title>Report</title>\n<h1>Hello from Forge</h1>\n' > report.html &&
     forge publish report.html &&
     forge open report
   ```

The publish prints the page's private link:

```text
$ forge publish report.html
published report v1 (private)
private: file:///home/you/.forge/private/d/k3Jq9xW2aB7c/index.html
```

Open the printed link in a browser on the same computer. Edit the sample and
publish it again for v2. The private link stays the same.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/how-it-works-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/how-it-works-light.svg">
    <img alt="How Forge works: forge publish saves your page privately in your own store; forge share puts it on your own link site; every version keeps its own frozen link." src="docs/assets/how-it-works-light.svg" width="860">
  </picture>
</p>

### Private, until you share

A new page stays in your store. When you want someone else to read it,
[connect your hosting account](SETUP.md#5-pick-a-host-and-create-its-project-and-token-to-share-pages), and share the page by its published name.
For the manual sample, run `forge share report` and use `report` wherever the
guide says `hello`. If your agent published `hello`, use `forge share hello`.
Forge prints a `public:` link only after reading the live
site back, and `forge unshare report` takes it down. To make every agent
publish this way, see SETUP.md step 6.

## Install

macOS, Linux and Windows (in PowerShell, no WSL: [SETUP.md](SETUP.md#on-windows)
says what differs). Needs Node 22 or newer (with `npx`, which comes with it),
git, and on macOS and Linux perl (for the store lock). No npm packages are installed: a deploy
runs the host's official CLI through `npx --yes <cli>@latest`. The steps are
in [Try Forge](#try-forge); [SETUP.md](SETUP.md) owns the full setup.

`bin/install` links the command into `~/.local/bin` (on Windows, `forge.cmd` and a Git Bash
`forge` there, the folder added to the user PATH) and the `publish` skill into
`~/.agents/skills/publish` and `~/.claude/skills/publish`; with `--check`
(`node "$HOME/forge-artifacts/bin/install" --check`) it reports what it linked. If the clone (SETUP.md, "The clone")
is another folder, use its path in these lines: for `forge-artifacts-2`, `node "$HOME/forge-artifacts-2/bin/install" --check`.
On a second machine, clone the store's remote and run `forge store <path>`. Update with `forge update` when no other forge command is running (`--check` only looks; releases are in [CHANGELOG.md](CHANGELOG.md)).

<details>
<summary>From your agent's plugin store</summary>

A plugin store gives your agent the `publish` skill, not the `forge` command.
Install the skill from the store your agent uses:

```sh
claude plugin marketplace add rishmadaan/forge-artifacts   # Claude Code
claude plugin install forge-artifacts@forge-artifacts
```

```sh
gemini extensions install https://github.com/rishmadaan/forge-artifacts   # Gemini CLI
```

```sh
npx skills add rishmadaan/forge-artifacts   # skills.sh (add -g for every project)
```

Then install the command alone with `node "$HOME/forge-artifacts/bin/install" --no-skill`
after cloning, so your agent does not see the skill twice (run it once if you already installed
without it), with the clone's path: for `forge-artifacts-2`, `node "$HOME/forge-artifacts-2/bin/install" --no-skill`.
`forge update` updates the command only; update the skill with `claude plugin update forge-artifacts@forge-artifacts`,
`gemini extensions update forge-artifacts`, or `npx skills update`.

</details>

### `forge` or `forgee`

If another program named `forge` is already on your `PATH`, `bin/install` leaves that name to it and
installs this one as **`forgee`**, and records the choice. Choose it yourself by adding `--command forge`
or `--command forgee`: `node "$HOME/forge-artifacts/bin/install" --command forgee`, with the clone's path
(for `forge-artifacts-2`, `node "$HOME/forge-artifacts-2/bin/install" --command forgee`). This tool's
`--version` prints `Forge <version>`; that is how the installer tells the two apart. An agent learns this
machine's name from its instructions, else the `command` key in your setting file, else the installer's
`--check` (docs/reference.md, "The command's name"). Every command forge prints for you to run uses the name you started it as.

## Why Forge

Forge is a private-by-default page publisher any AI agent can use.

- **Works with every agent.** Any model or harness that can run a command can
  publish: Claude Code, Codex, Gemini, a script, or you in a terminal. The
  `publish` skill teaches agents the rules. Plain commands, so no agent is
  needed either.
- **More than the host's upload command.** `wrangler`, `vercel deploy` and
  `netlify deploy` put files online. Forge adds the rest: pages private by
  default, every version at a frozen link, a git store you own, share and
  unshare, a read-back of the live site, and a skill any agent follows.
- **Reads well everywhere.** Each page gets a dark-mode switch (unless it marks
  itself dark-only with `<meta name="color-scheme" content="dark">`),
  Markdown copy and download buttons, and a browser-tab icon; your source file
  is not changed.
- **Private until you say.** A shared page changes only when you ask with
  `--live`. No server needed: pages are static files on your host.
- **Refuses instead of guessing.** Every command finishes, refuses and changes
  nothing, or says exactly what is left; it never reports success it has not
  read back from the live site.
- **Yours, end to end.** The store is a git repository you own; the public
  site is on your own host account, at its address or your own domain. If you
  stop using Forge, your store is still a folder of HTML files and your link
  site keeps serving what it has. There is nothing to export.

## Forge and chat-app artifacts

Chat apps can turn a model's output into a shareable page too. The difference
is who holds the pages and who can make them. Vendors change fast; check yours.

| | Forge | Claude's artifacts (checked November 2026) |
|---|---|---|
| Who can publish | Any agent or harness that runs a command, or you | That vendor's apps |
| Where pages are kept | Plain files in a git repository you own | The vendor's servers |
| Public links | Your host account, at its address or your own domain (Cloudflare Pages, Vercel, Netlify) | The vendor's domain |
| Private by default | Yes | Yes |
| Versions | Every version at its own frozen link | One link, showing the version you pick |
| Leaving | Nothing to export: it is already yours | Export per page type; the link and its history stay with the vendor |
| Pages that call the model, store data, or read your apps | No: static pages only | Yes |
| Comments, roles, team sharing | Comments: next on the [roadmap](ROADMAP.md). Roles and invites: later (pages behind a sign-in) | Yes, on some plans |
| Cost | Free and open source; hosting on your host's plan (all three have free tiers) | Part of the vendor's plan |

**When a chat-app artifact is the better fit:** an interactive tool that calls
the model or keeps shared data, a team that comments together in one app, or
a page you need in a minute with nothing set up.

## Commands

| Command | What it does |
|---|---|
| `forge publish <file.html \| folder> [--name <name>] [--live]` | Publish a page, or a new version of one. A new page is private. A shared page is updated only with `--live`. Unchanged content is a no-op. |
| `forge open <name>` | Open a page's private link in your browser. |
| `forge list [--json] [--live]` | Every page with its links; `--live` reads the link site now. |
| `forge share <name> [--all-versions] [note]` | Put a page's newest version on the link site (with `--all-versions`, earlier ones too); prints its `public:` link once the site is read back showing it. |
| `forge unshare <name> [--version N]` | Take a page, or one old version, off the link site. Nothing is deleted. |
| `forge rename <old> <new>` | Change a page's name only; links, versions and visibility stay. Refused when `<new>` is taken or breaks the name rule (below). |
| `forge host <kind> ...` | Set the link site's host, so pages can be shared (see [Hosts](#hosts)). |
| `forge init [<path>]` | Make a store (default `~/.forge`); private pages work at once. |
| `forge store [<path>]` | Say which store forge uses and why; with a path, use that one. |
| `forge update [--check]` | Update Forge to its newest release, or only check for one. |
| `forge check`, `deploy`, `sync`, `recover`, `regenerate`, `import` | Check the store, bring the link site level, catch up, clean up after an interrupted command, rebuild generated pages, move an existing site in. |

A folder you publish needs an `index.html`, with its images beside it.

Every command that writes the store ends with one exit code: 0 finished; 1
refused, nothing changed; 3 saved, but the link site is not confirmed (do the
step after `finish with:`); 4 not known whether the change was saved; 75 the
store was busy. `forge update` changes Forge itself, not the store, and has
its own exit codes (in the reference): its exit 1 does not always mean nothing
changed. Each command in full, the safety rules, and what a tool built on forge
can rely on are in [docs/reference.md](docs/reference.md).

## Private and shared

- **Private link**: every page has one. By default it is the page's file in
  this machine's copy of the store; `forge open <name>` opens it. Set
  `privateBaseUrl` in the store's `config.json` when something on your
  machines serves the store at one address.
- **Public link**: only after `forge share <name>`, on your link site. Privacy
  there is the link itself: 12 random characters, `noindex`, no login. Sending
  a link shares the page; `forge unshare` takes it down again. The master
  index that lists your shared pages has an unguessable link of its own.
- **Earlier versions**: `forge share <name>` shares the newest version only and prints the ones it kept private.
  To share those too, add `--all-versions` while the page is private (on a shared page, `forge unshare <name>` first).
  It never brings back a version you took down by name (`--version N`). Updating with `--live` leaves earlier
  public versions public, each at its own link, until you take them down, and says which. Forge before 0.3.0
  shares every version.

## Page names

A page's name is what `forge share`, `forge unshare` and `publish --name` take.
Every name fits one rule: `^[a-z0-9][a-z0-9._-]*$`, at most 100 characters,
not digits only. A name taken from the file name is fitted to it
(`My Plan.html` becomes `my-plan`); a name you give that breaks it is refused,
naming the nearest name that fits.

## Where the store lives

forge uses, in this order: the `FORGE_WORKSPACE` environment variable; the
`store` in your setting file (`$XDG_CONFIG_HOME/forge/settings.json`, else
`~/.config/forge/settings.json`); `~/.forge`. `forge store` prints the store in
use and where that came from; `forge store <path>` records another one. When
there is no store where forge looks, every command that needs a store stops
and says so; it never falls back to another store. Give the store a private
git remote to use it from several machines.

## Hosts

The link site is a static site on a host you own. Set it once with
`forge host <kind> --project <p> [--account <id>] --url <https://...>`: it
checks the token, saves the host, deploys the link site and reads it back.
After every upload forge reads the live marker back; that is the only proof
it accepts that the site is live.

| `<kind>` | `forge host` needs | Token (default name) | Tested |
|---|---|---|---|
| `cloudflare-pages` | `--project`, `--account` (the account ID) | Cloudflare API token, Pages Edit (`FORGE_CLOUDFLARE_TOKEN`) | for real |
| `vercel` | `--project` (`prj_...`), `--account` (the team ID) | Vercel token (`FORGE_VERCEL_TOKEN`) | against a stand-in host only |
| `netlify` | `--project` (the site's Project ID) | Netlify personal access token (`FORGE_NETLIFY_TOKEN`) | against a stand-in host only |

"Against a stand-in host only" means the tests run the real deploy path against
a fake CLI and a local server, not the host itself. The token is read by name:
from the environment, then from `secretCommand` in your setting file, a command
with `{name}` where the name goes (for example `"op read op://Private/{name}/credential"`).
SETUP.md says how to make each host's project and token; docs/adding-a-host.md
says how to add another host.

## Limits

- On Windows, a command waiting for the store lock cannot name its holder, and
  `forge open` knows only that Windows took the link, not that a browser showed it. In PowerShell, a name holding `&` or `^` with no space, or a `%NAME%` pair with or without one, reaches Forge changed (`forge.cmd` hands it to the Command Prompt; SETUP.md says how): use Git Bash's `forge` for it, or `node "<clone>/bin/forge"` in place of `forge`, also in a line Forge prints. Keep the clone under your home folder.
- Static pages only: no server code, no database, no calls to a model.
- Cloudflare Pages is tested for real; Vercel and Netlify against a stand-in.
- A private link without `privateBaseUrl` is a file on this machine.
- What is next is in [ROADMAP.md](ROADMAP.md).

## Contributing

When something goes wrong, run `forge feedback` (if `forge` is not found: `node "$HOME/forge-artifacts/bin/forge" feedback`, with the folder you installed Forge from, such as `forge-artifacts-2`, in place of `forge-artifacts`) and paste the block it prints, with a screenshot of the error, where you ask for help: it holds only versions, counts, yes/no facts and fixed words Forge chose (the host's kind, the shell's name), with no names of yours, paths, tokens or error text, and it is handed to a clipboard tool (its last line says whether one took it). A helper who needs more asks for a screenshot of `forge check`, which you read before sending. Issues and pull requests are welcome; questions, ideas and things you built
with Forge go in [Discussions](https://github.com/rishmadaan/forge-artifacts/discussions). Run the tests with `node test/run.js`
(and `node test/mutate.js`, which checks that every guard's test can fail).
[AGENTS.md](AGENTS.md) holds the rules the code follows.

## License

MIT. See [LICENSE](LICENSE).
