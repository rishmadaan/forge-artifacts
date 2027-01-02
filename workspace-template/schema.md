# Store schema, template version 1

`TEMPLATE_VERSION` holds the template version this store was made from. The
engine refuses a store whose version it does not read; when the version
changes, this file says what to migrate.

## config.json

| Field | Meaning |
|---|---|
| `baseUrl` | Optional, set with `host` by `forge host`: the public link site, for example `https://pages.example.org`. No trailing slash. With neither, the store is private-only (sharing refuses until a host is set). |
| `privateBaseUrl` | Optional. An address where something serves this store privately, for example `http://127.0.0.1:8080/forge`. No trailing slash. Without it, a private link is the page's file in this machine's copy of the store. It serves `private/` and `public/` together at the same paths (no slug is in both, except a shared page's versions kept off the link site, which sit in `private/` under the page's slug). |
| `host` | Optional, set with `baseUrl` by `forge host`. Required once any page is shared. |
| `host.kind` | `"cloudflare-pages"`, `"vercel"` or `"netlify"` (one adapter each in the engine's `lib/hosts/`). |
| `host.project` | Cloudflare Pages: the project name. Vercel: the project ID. Netlify: the site's Project ID. |
| `host.accountId` | Cloudflare Pages: the account ID. Vercel: the team ID. Not used by Netlify. |
| `host.tokenSecret` | The NAME of the secret holding the deploy token. It is read from the environment, then from the user's `secretCommand` setting when one is set (README, "Secrets"). Never the token itself. |
| `brand.name` | Shown in the footer of the generated pages and as the wordmark's spoken name. A leading `<name> ·` is dropped from titles on the generated pages. |
| `brand.wordmarkFile` | Path, inside the store, to an SVG wordmark drawn with `currentColor`; or `null` to show `brand.name` as text. Its real path (symlinks followed) must be inside the store. |
| `brand.indexTagHtml` | The tag in the master index's header (trusted HTML). |
| `brand.historyFooterHtml` | The line in each history page's footer (trusted HTML). |
| `brand.accent` | Optional. One colour, `#rrggbb`, for links, the accent bar and the stamped buttons. Without it, a neutral blue. |
| `brand.fontStylesheet` | Optional. An `https` address of a stylesheet the generated pages load (for the store's own fonts). Without it they use the system's fonts and request nothing from another site. |
| `brand.iconFile` | Optional. Path, inside the store, to an SVG file (at most 32 KiB; after an optional XML declaration and comments it starts with `<svg`): the browser-tab icon on every page Forge writes. Its real path (symlinks followed) must be inside the store. Absent or `null`: Forge's own icon. A file that is missing, outside the store, not a file, does not start like an SVG, or is too large stops every command that loads the store; Forge never falls back to its own icon when this is set. Added without a template version change: older stores omit it and need no migration. |

A new store's `config.json` needs no editing: neutral `brand` values, no
`host`. A value reading `CHANGE-ME` stops every command (it marks a value
someone meant to fill in).

## manifest.json

```
{
  "indexSlug": "<12 chars>" | null,       // the secret slug of the master index, made on the first publish
  "deliverables": {
    "<name>": {
      "slug": "<12 chars>",               // assigned once, never changes
      "source": "~/path/page.html",       // the home folder is written as ~, so both machines agree
      "visibility": "private" | "shared",
      "versions": [
        { "n": 1, "date": "YYYY-MM-DD", "source": "~/...", "sha256": "<hash>",
          "sourceHashes": [ "<sha256>" ],  // optional; see below
          "takenDown": "YYYY-MM-DD",       // only on a version kept off the link site (taken down, marked before sharing, or held back by share)
          "heldByShare": true }            // optional, only beside takenDown: share held it back; see below
      ],
      "shared": [ { "date": "YYYY-MM-DD", "note": "...", "latestAtShare": 1 } ],
      "takedowns": [ { "date": "YYYY-MM-DD", "version": 3 | "all" } ],
      "stableExtras": [ "preview.jpg" ],     // optional; only import writes it (see below)
      "alreadyPublic": { "takedown": 1, "files": { "d/<slug>/v1/index.html": "<sha256>" } } // optional; see below
    }
  }
}
```

Version numbers are positive and increasing; gaps are allowed. A publish
writes the last number plus one and refuses if that folder already exists.

`stableExtras` lists files that sit in the stable folder but in no version:
files a site's owner put there by hand before an import, found by `forge import`. They
are kept across republishes; `forge check` names any other such file. Optional,
so a version 1 store without it needs no migration.

`sourceHashes` (optional) lists the plain sha256 of every source HTML file
the version was published from: the file itself, or every `.html` file of a
folder. `forge check` uses them to recognise a copy of a private page's source on
the link site. Versions published before the field existed (imported ones)
have none and are covered by their stored page bytes only. Optional, so a
version 1 store without it needs no migration.

`heldByShare` (optional, only ever `true`, always beside `takenDown`) says the
version is kept off the link site because `forge share` puts up the newest
version only, not because the owner took it down. Only `forge share` sets it.
Two commands clear it: `forge share --all-versions`, which then clears
`takenDown` on that version too, so it goes public; and
`forge unshare <name> --version N`, which keeps `takenDown` and records the
take-down in `takedowns`, so no `forge share` puts that version up again. A held
version is not in `takedowns`: nothing was taken down. An older Forge ignores
the field and respects `takenDown`, so it keeps the version private too.
Optional, so a version 1 store without it needs no migration.

`alreadyPublic` (optional, on a private page) lists the files under `public/`,
each with its plain sha256, that name this page (its slug, a page or source the
same as one of its own, or its title) and were public already when
`forge unshare` took the page down: another shared page that links to it, say,
in any version. `forge check` lets exactly those files through for this page,
at that path and with those bytes, and nothing else. `takedown` is how many
whole-page take-downs the page had then. When `takedowns` holds another
number, the list is void: an older Forge shared the page and took it down again
without touching it. A page with the same title as the one taken down gets a
list the same way, when only that page being public had excused its title. Every
take-down drops the files that are no longer there as they were. An older
Forge ignores the field, so its check fails on such a store and it refuses to write there: update it.
Optional, so a version 1 store without it needs no migration.

A republish is a new version only when its source bytes differ from the last
version's: `sourceHashes` and, for a folder, every other file's bytes against
that version's frozen copy. So a change in what the engine stamps into pages
never makes a new version. A version without `sourceHashes` (an imported one)
is compared on `sha256` instead: the hash of the stamped page with its
version metadata left blank, not the hash of the written file (the written
page carries its version number and date).

## .gitattributes

```
* -text
```

Git never changes a file's line endings in the store, whatever a machine's
git settings say (Git for Windows turns LF into CRLF on checkout by default),
so every page is byte-identical on every machine and a republish of an
unchanged page stays unchanged. Added without a template version change:
macOS and Linux need no migration. On Windows the loader refuses a store
without this line, because a copy of it there may already have had its line
endings changed.

To bring an older store to Windows:

1. Where the store already works (macOS, Linux or WSL), add the file and
   save it to the store's history and remote:

   ```
   printf '* -text\n' > <store>/.gitattributes
   git -C <store> add .gitattributes
   git -C <store> commit -m "keep file bytes" -- .gitattributes
   git -C <store> push
   ```

   (`git add` first: a new file is not tracked yet, and `git commit --
   <path>` refuses an untracked one.) If the store already has a
   `.gitattributes`, it was edited by hand, since Forge writes only this
   line: replace its content with this one line, or ask whoever added the
   other lines first; Forge supports a store whose file holds only this rule.
   If git on that machine converts line endings
   (`git -C <store> config core.autocrlf` prints `true`), that copy's files
   may differ from the bytes git holds, and this commit does not change
   them: after it, use a fresh clone on that machine too, and keep the
   original until `forge check` passes in both fresh copies.
2. On Windows, clone the store into a new folder, never one cloned before
   step 1 (its files may already have changed line endings), and use it:
   `git clone <the store's remote> "$HOME/forge-store"`, then
   `forge store "$HOME/forge-store"`.
3. Run `forge check` there. Keep any earlier copy on Windows until it says
   `forge check OK`; then that earlier copy can go.

## Folders

```
public/_headers, public/index.html, public/404.html    served as-is
public/d/<indexSlug>/index.html                         master index (shared pages only)
<tree>/d/<slug>/index.html (+ the page's other files)  the stable link, always the latest version
<tree>/d/<slug>/v<N>/                                   frozen version N, never rewritten
<tree>/d/<slug>/versions/index.html                     the page's history page
```

`<tree>` is `public` for a shared page and `private` for a private one.
