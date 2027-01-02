<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.svg">
    <img alt="Forge: save the pages your AI makes, privately, and share the ones you choose on a small site in your own hosting account." src="docs/assets/hero-light.svg" width="860">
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

Forge saves the reports, plans and decks your AI writes as web pages (HTML
files). They stay private on your computer, with every version kept. When you
want someone to read one, Forge puts it on a small separate site in your own
hosting account and gives you a link to send. You set that site up once.

### Is it for you?

- **Yes**, if your AI can run commands on your computer (Claude Code, Codex,
  Gemini CLI or similar), or if you use a terminal yourself.
- **Not yet**, if you only use an AI in a browser tab or a phone app: it cannot
  run Forge. Use that app's own share button. Not sure? Ask it: "Can you run
  commands on my computer?"
- **To send a link** you also need three things from a host (Cloudflare Pages,
  Vercel or Netlify): an account, a new, empty project, and a token (a password
  that lets Forge upload). You create all three; your agent explains each step and runs the Forge commands. Only Cloudflare is tested on
  a real account so far; Vercel's free plan is for personal or non-commercial use only. Saving pages privately needs none of this.

<p align="center"><img alt="Two screens. Left, a made-up report shared with Forge, as the person you send it to sees it: a question, a short answer and a chart. Right, your private history page of it, before you share, listing three versions." src="docs/assets/example-page.png" width="860"></p>

## Try Forge

macOS, Linux and Windows. Your first page stays private on your computer: no hosting
account needed. Sharing it is a later, separate step: [Share a page](#share-a-page).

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

<a id="quick-start"></a>**Or do it yourself.** Run the two blocks in order, continuing only when the first succeeds (on Windows, follow [SETUP.md](SETUP.md) steps 1 to 4 in PowerShell instead).

1. Install the command. It needs Node 22 or newer, git and perl, and an empty
   destination for the clone.

   ```sh
   node --version && git --version && perl -e 'print "perl ok\n"' &&
     git clone https://github.com/rishmadaan/forge-artifacts "$HOME/forge-artifacts" &&
     node "$HOME/forge-artifacts/bin/install" &&
     export PATH="$HOME/.local/bin:$PATH" &&
     node "$HOME/forge-artifacts/bin/install" --check
   ```

   Near the end it prints `command: forge`, the command's name. If it says
   `command: forgee`, use `forgee` wherever a guide says `forge` (see
   [`forge` or `forgee`](#forge-or-forgee)). For new terminals in zsh or bash, add
   `export PATH="$HOME/.local/bin:$PATH"` to `~/.zshrc` or `~/.bashrc`.

2. Create your store (the folder Forge keeps your pages in, `~/.forge`), then
   save a sample page and open it. If you already have a store, start at the
   `sample_dir=` line. If Forge says git does not know your name, run the two
   lines it prints, with your own name and email, then this block again.

   ```sh
   forge init &&
     sample_dir=$(mktemp -d) && cd "$sample_dir" &&
     printf '<title>Hello</title>\n<h1>Hello from Forge</h1>\n' > hello.html &&
     forge publish hello.html &&
     forge open hello
   ```

The publish prints where the page was saved:

```text
$ forge publish hello.html
published hello v1 (private)
private: file:///home/you/.forge/private/d/k3Jq9xW2aB7c/index.html
  (a file on this computer: it opens here only, and is not a link to send)
to share it: set a host first with forge host (how: /home/you/forge-artifacts/SETUP.md, step 5), then run forge share hello
```

Edit the sample and publish it again for v2: same place, with v1 kept.
`forge list` shows every page. From now on, ask your agent to "publish it with Forge"; to make that its habit, follow [SETUP.md](SETUP.md) step 6.

## Share a page

<a id="private-until-you-share"></a>Nothing is public until you share it. Sharing needs a setup, done once:

- an account at a host (Cloudflare Pages, Vercel or Netlify) and a token: a
  password you create there so Forge can upload;
- a **new, empty project** there, used only for Forge. It becomes your link
  site: the small site your shared pages are on. Never use the project of a
  site you already have: Forge's upload replaces what that project serves;
- one `forge host` line that joins them.

You create the account, the project and the token; your agent explains each step and runs the Forge commands. Paste this:

```text
Set up sharing for Forge: follow step 5 of the SETUP.md in the folder Forge is
installed from, with the command name its installer's --check reports (forge or forgee);
never run forge to guess.
Use Cloudflare Pages unless I name another host, in a new, empty project: never
one that already serves a site, because the upload replaces it. I sign in and
create the token myself: never ask me to paste it into this chat. If you must
be restarted to see the token, tell me first and give me the line to paste
afterwards. Stop when the host is set; if it says "host saved, not proven",
show me the fix it prints and stop. Share nothing until I ask.
```

Or follow [SETUP.md step 5](SETUP.md#5-pick-a-host-and-create-its-project-and-token-to-share-pages) yourself, up to "Try sharing" (it is written to an agent: "they" means you). Then share a page by its name. To try it with the sample, first check in `forge list` that `hello` is the sample: its `source:` line names the file. After an edit and a second publish, so with two versions, the first share prints:

```text
$ forge share hello
shared hello (latest v2)
kept private: v1 (only the newest version is shared)
public: https://your-project.pages.dev/d/k3Jq9xW2aB7c/
private: file:///home/you/.forge/public/d/k3Jq9xW2aB7c/index.html
```

- **Anyone with the `public:` link can open it.** There is no sign-in. The link
  holds 12 random characters, and search engines are told not to list it.
- **The `private:` line is still the file on your computer.** Sharing moved it into your store's `public` folder.
- **Sharing a private page puts up only its newest version**, unless you add `--all-versions`. Sharing a page that is already shared leaves its public versions as they are, and Forge lists them.
- **To update a shared page**, publish it with `--live`. Once Forge confirms the upload, the same link shows the new version. Versions shared before stay public at their own links, and Forge prints the line that takes one down.
- **`forge unshare hello` takes it down** from your link site. On Cloudflare, someone who opens the old link can still get a saved copy for up to a week ([why](docs/reference.md#taking-something-down)). If it ends `NOT FINISHED`, the page may still be public: follow the message. If it says another machine shared the page again, ask whoever shared it before you repeat the take-down.
- **Forge has no delete.** Saved versions stay in your store and its git
  history, so do not save what you may need to erase completely.
- **No host yet?** A page that is one file, with no separate images, can go as an email attachment.

## Forge and chat-app artifacts

Chat apps can turn a model's output into a shareable page too. The difference
is who holds the pages and who can make them. Vendors change fast; check yours.

| | Forge | Claude's artifacts (checked November 2026) |
|---|---|---|
| Who can publish | Any agent that runs a command, or you | That vendor's apps |
| Where pages are kept | Plain files in a git repository you own | The vendor's servers |
| Public links | Your host account, at its address or your own domain (Cloudflare Pages, Vercel, Netlify) | The vendor's domain |
| Private by default | Yes | Yes |
| Versions | Every version kept, each at its own frozen link; sharing a private page puts up only the newest unless you choose | One link, showing the version you pick |
| Leaving | Nothing to export: it is already yours | Export per page type; the link and its history stay with the vendor |
| Pages that call the model, store data, or read your apps | No: static pages only | Yes |
| Comments, roles, team sharing | Comments: next on the [roadmap](ROADMAP.md). Roles and invites: later (pages behind a sign-in) | Yes, on some plans |
| Cost | Free and open source; hosting on your host's plan (check its terms: Vercel's free plan is for personal or non-commercial use only) | Part of the vendor's plan |

**When a chat-app artifact is the better fit:** an interactive tool that calls
the model or keeps shared data, a team that comments together in one app, or
a page you need in a minute with nothing set up.

## Why Forge

Forge is a private-by-default page publisher any AI agent can use.

- **Works with every agent** that can run a command. The `publish` skill teaches it the rules.
- **More than the host's upload command.** `wrangler`, `vercel deploy` and
  `netlify deploy` put files online. Forge adds the rest: pages private by
  default, every version at a frozen link, a git store you own, share and
  unshare, a read-back of the live site, and a skill any agent follows.
- **Reads well everywhere.** Each page gets a dark-mode switch (unless it marks
  itself dark-only with `<meta name="color-scheme" content="dark">`),
  Markdown copy and download buttons, and a browser-tab icon; your source file
  is not changed.
- **Refuses instead of guessing.** A command finishes, refuses and changes nothing, or says what is left to do. When it cannot
  tell whether a change was saved, it says that (exit 4). It never reports a share or a take-down as finished before reading the live site back.
- **Yours, end to end.** The store is a git repository you own, and the link
  site is on your own host account. Stop using Forge and both stay as they are:
  plain HTML files. There is nothing to export.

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

A folder you publish needs an `index.html` at its top, with its images beside it. Every file in the folder and its subfolders is published with it, except names starting with a dot, and sharing the page puts them all online: take out drafts and private files first.

Every command that writes the store ends with one exit code: 0 finished; 1
refused, nothing changed; 3 saved, but unfinished (the message says what
is left); 4 not known whether the change was saved; 75 the
store was busy. `forge update` changes Forge itself, not the store, and has
its own exit codes (in the reference): its exit 1 does not always mean nothing
changed. Each command in full, the safety rules, and what a tool built on forge
can rely on are in [docs/reference.md](docs/reference.md).

## Install

macOS, Linux and Windows (in PowerShell, no WSL: [SETUP.md](SETUP.md#on-windows)
says what differs). Needs Node 22 or newer (with `npx`, which comes with it),
git, and on macOS and Linux perl (for the store lock). Forge itself needs no npm packages; an upload
downloads and runs the host's own tool with `npx --yes <cli>@latest`. The steps are
in [Try Forge](#try-forge); [SETUP.md](SETUP.md) owns the full setup.

`bin/install` links the command into `~/.local/bin` (on Windows, `forge.cmd` and a Git Bash
`forge` there, the folder added to the user PATH) and the `publish` skill into
`~/.agents/skills/publish` and `~/.claude/skills/publish`; with `--check`
(`node "$HOME/forge-artifacts/bin/install" --check`) it reports what it linked. If the clone (SETUP.md, "The clone")
is another folder, use its path in these lines: for `forge-artifacts-2`, `node "$HOME/forge-artifacts-2/bin/install" --check`.
On a second machine, clone the store's remote and run `forge store <path>`. To remove Forge, first run `forge store`: it says where your pages are, and they may be inside the clone. Then run `node "$HOME/forge-artifacts/bin/install" --uninstall`, and delete the clone only when your pages are somewhere else. Update with `forge update` when no other forge command is running (`--check` only looks; releases are in [CHANGELOG.md](CHANGELOG.md)).

Your agent's plugin store can supply the `publish` skill in place of the installer's copy (Claude Code, Gemini CLI, skills.sh):
[docs/reference.md](docs/reference.md#from-your-agents-plugin-store) has the lines.

### `forge` or `forgee`

If another program named `forge` is already on your `PATH`, `bin/install` leaves that name to it and
installs this one as **`forgee`**, and records the choice. Choose it yourself by adding `--command forge`
or `--command forgee`: `node "$HOME/forge-artifacts/bin/install" --command forgee`, with the clone's path
(for `forge-artifacts-2`, `node "$HOME/forge-artifacts-2/bin/install" --command forgee`). This tool's
`--version` prints `Forge <version>`; that is how the installer tells the two apart. An agent learns this
machine's name from its instructions, else the `command` key in your setting file, else the installer's
`--check` (docs/reference.md, "The command's name"). Every command forge prints for you to run uses the name you started it as.

## Private and shared

- **Private link**: every page has one: by default the page's file in this
  machine's copy of the store (`forge open <name>` opens it). Set `privateBaseUrl` in
  the store's `config.json` when something on your machines serves the store at one address.
- **Public link**: only after `forge share <name>`, on your link site, open to
  anyone who has it ([Share a page](#share-a-page)). The master index that
  lists your shared pages has an unguessable link of its own.
- **Earlier versions**: on a private page, `forge share <name>` shares the newest version only and
  prints the ones it kept private. To share those too, add `--all-versions`
  while the page is private (on a shared page, `forge unshare <name>` first). On a page already shared, it leaves the public versions as they are and lists them.
  It never brings back a version you took down by name (`--version N`). Updating
  with `--live` leaves earlier public versions public until you take them down.
  Forge before 0.3.0 shares every version.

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

The link site is a static site on a host you own, in a new project used only for Forge: an upload replaces what the project serves. Set it once with
`forge host <kind> --project <p> [--account <id>] --url <https://...>`: it
checks the token, saves the host, deploys the link site and reads it back.

| `<kind>` | `forge host` needs | Token (default name) | Tested |
|---|---|---|---|
| `cloudflare-pages` | `--project`, `--account` (the account ID) | Cloudflare API token, Pages Edit (`FORGE_CLOUDFLARE_TOKEN`) | for real |
| `vercel` | `--project` (`prj_...`), `--account` (the team ID) | Vercel token (`FORGE_VERCEL_TOKEN`) | against a stand-in host only |
| `netlify` | `--project` (the site's Project ID) | Netlify personal access token (`FORGE_NETLIFY_TOKEN`) | against a stand-in host only |

"Against a stand-in host only" means the tests run the real deploy path against
a fake CLI and a local server, not the host itself. The token is read by name:
from the environment, then from `secretCommand` in your setting file, a command
with `{name}` where the name goes (for example `"op read op://Private/{name}/credential"`).
SETUP.md step 5 says how to make each host's project and token and what each free plan
allows; docs/adding-a-host.md says how to add another host.

## Limits

- On Windows, a command waiting for the store lock cannot name its holder, and
  `forge open` knows only that Windows took the link, not that a browser showed it. In PowerShell, a name holding `&` or `^` with no space, or a `%NAME%` pair with or without one, reaches Forge changed (`forge.cmd` hands it to the Command Prompt; SETUP.md says how): use Git Bash's `forge` for it, or `node "<clone>/bin/forge"` in place of `forge`, also in a line Forge prints. Keep the clone under your home folder.
- Static pages only: no server code, no database, no calls to a model.
- What is next is in [ROADMAP.md](ROADMAP.md).

## Contributing

When something goes wrong, run `forge feedback` (if `forge` is not found: `node "$HOME/forge-artifacts/bin/forge" feedback`, with the folder you installed Forge from, such as `forge-artifacts-2`, in place of `forge-artifacts`) and paste the block it prints, with a screenshot of the error, where you ask for help: it holds only versions, counts, yes/no facts and fixed words Forge chose (the host's kind, the shell's name), with no names of yours, paths, tokens or error text, and it is handed to a clipboard tool (its last line says whether one took it). A helper who needs more asks for a screenshot of `forge check`, which you read before sending. Issues and pull requests are welcome; questions, ideas and things you built
with Forge go in [Discussions](https://github.com/rishmadaan/forge-artifacts/discussions). Run the tests with `node test/run.js`
(and `node test/mutate.js`, which checks that every guard's test can fail).
[AGENTS.md](AGENTS.md) holds the rules the code follows.

## License

MIT. See [LICENSE](LICENSE).
