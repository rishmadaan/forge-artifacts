# Roadmap

Where Forge is going, as a board: each item moves from **Later** to **Next**
to **Now** to **Done**. One line says why it matters. Items are not promises
of a date. Open an issue to suggest one, or to say which you need first.

## Now

- [ ] **First real deploys on Vercel and Netlify.** Both adapters pass every
  test against a stand-in host; neither has deployed to a real account yet.

## Next

- [ ] **Comments on shared pages.** Readers leave notes on a page and you read
  them in one place. Needs Forge's own small optional service on your host (for
  example a Cloudflare Worker with storage) to keep the comments; the pages
  themselves stay static.
- [ ] **A logo and a favicon** for Forge and for the generated pages.
- [ ] **Deck template.** A page made of slides: arrow keys to move, full screen,
  speaker notes kept out of the page.
- [ ] **A second machine, end to end.** A guided path for using one store from
  two machines, tested from a fresh clone.
- [ ] **A take-down that also reaches saved copies.** On Cloudflare Pages a page
  opened in the last days can stay open at its old link for up to a week after
  `forge unshare`, and earlier uploads keep it at their own addresses. Forge
  should answer the old link itself until the saved copies expire.
- [ ] **Source hashes for imported pages.** Pages moved in with `forge import`
  lack them, so republishing one unchanged makes a new version instead of
  saying "unchanged".
- [ ] **Clearer refusal when another machine set the host.** `forge host`
  without `--replace` should say when the host it names came from another
  machine, and suggest `forge sync` before any replace.

- [ ] **Keep a version off the link site before a host is set.** Today
  `forge unshare <name> --version N` needs a host; it should also mark a
  version on a store that has none yet.
- [ ] **A sturdier release script.** Honour the repository's own commit
  signing and hooks in the release copy, read origin back when a push
  answer is lost, push to every push address, and bring the checked-out
  branch up only when it is main.
- [ ] **An unshare that a late upload cannot undo.** The store lock covers
  one machine. If a share or deploy is cut off on one machine while its
  upload is still running, and the page is unshared from another machine,
  the late upload can finish last and put the page back on the link site
  until the next deploy. Each deploy should carry the store revision it was
  made from, and every command that reads the live site back should deploy
  again when the site is older than the store.

## Later

- [ ] **Pages behind a sign-in, with named people and roles.** Today privacy
  is the unguessable link; some pages need a login (for example a recipe for
  Cloudflare Access).
- [ ] **Custom domain helper** for each host.
- [ ] **Install with a package manager** (Homebrew, npm) besides `git clone`.
- [ ] **Search across your pages** from the command line and the master index.
- [ ] **Links that expire** after a date you choose.
- [ ] **View counts**, opt-in, kept on your own host.

## Not planned

- **A delete.** `forge unshare` takes a page off your link site, but saved
  versions stay in your store and its git history. Erasing them would mean
  rewriting that history, which every machine using the store relies on.
- **Pages that run server code or call a model.** Forge publishes static pages
  on hosts you own; interactive apps that need a backend are a different tool.

## Done

- [x] **A front page and answers for newcomers** (0.4.0): the README says what
  Forge is, who it is for and what a link needs before any install step;
  `forge` alone prints a short screen; messages say where a file is. See
  [CHANGELOG.md](CHANGELOG.md).
- [x] **Windows support** (2026-12-17, 0.2.0): Forge installs and runs in
  plain PowerShell, with no WSL and no perl. See [CHANGELOG.md](CHANGELOG.md).
- [x] **Store listings** (2026-11-26): Forge's `publish` skill installs as a
  Claude Code plugin, a Gemini CLI extension, or with skills.sh;
  `node "$HOME/forge-artifacts/bin/install" --no-skill` adds the command beside it.
- [x] **macOS checks in CI** (2026-11-25): the full test suite runs on Linux
  and macOS with every change, including the store lock's `lsof` path.
- [x] **0.1.0, first public release** (2026-11-25): publish privately, share at
  a link on your own host (Cloudflare Pages, Vercel, Netlify; Vercel and
  Netlify tested against a stand-in host so far), frozen versions,
  `--live` for shared pages, rename, `forgee` beside another `forge`, the store
  anywhere you choose, an agent-guided setup, versioned releases with
  `forge update`. See [CHANGELOG.md](CHANGELOG.md).
