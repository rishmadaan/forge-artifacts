#!/usr/bin/env bash
# Remakes docs/assets/example-page.png: bash docs/assets/example-page.sh
# The README's picture: docs/assets/example-page.html, a made-up report, saved
# three times with the real forge. Right: its private history page, as it is
# before the page is shared (a plain share moves the history page to the link
# site, where it lists only the newest version). Left: the page after a plain
# share, cropped above the buttons Forge floats over a page's lower edge.
# Needs Python Playwright with Chromium. Everything runs in a scratch folder
# under /tmp, removed at the end: a scratch home folder, a store made with
# forge init, and the stand-in host the tests use (test/fakehost.js), so
# nothing is deployed anywhere.
# Two narrow windows side by side, so the words can still be read when GitHub
# shrinks the picture to a phone's width.
set -euo pipefail
# An empty environment, as demo.sh does it: nothing the caller has set can
# point forge or git at a real store or setting file.
if [ "${1:-}" != "--clean" ]; then
  exec env -i HOME="$HOME" PATH="$PATH" LANG="${LANG:-C.UTF-8}" bash "$0" --clean
fi
for v in $(compgen -e); do case "$v" in HOME | PATH | LANG | PWD | OLDPWD | SHLVL | _) ;; *) echo "example-page.sh: refusing: $v came in from the caller; run it as bash docs/assets/example-page.sh" >&2; exit 1 ;; esac; done
assets="$(cd "$(dirname "$0")" && pwd -P)"
engine="$(cd "$assets/../.." && pwd -P)"
work="$(mktemp -d /tmp/example-page.XXXXXX)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/home" "$work/tmp"

cat > "$work/shot.py" <<'PY'
import base64, sys
from playwright.sync_api import sync_playwright
url, history, out = sys.argv[1], sys.argv[2], sys.argv[3]
W, H, CROP = 340, 900, 590
with sync_playwright() as p:
    b = p.chromium.launch()
    shots = []
    for go in (url, history):
        pg = b.new_page(viewport={"width": W, "height": H}, device_scale_factor=2, color_scheme="light")
        pg.goto(go)
        pg.wait_for_timeout(300)
        shots.append(base64.b64encode(pg.screenshot(clip={"x": 0, "y": 0, "width": W, "height": CROP})).decode())
    panel = lambda title, s: '<figure><figcaption>%s</figcaption><img src="data:image/png;base64,%s"></figure>' % (title, s)
    pg = b.new_page(viewport={"width": 760, "height": 690}, device_scale_factor=2)
    pg.set_content("""<style>body{margin:0;width:760px;box-sizing:border-box;padding:20px 24px 24px;display:flex;justify-content:space-between;background:#eef1f5;font:600 21px system-ui,sans-serif;color:#1c2126}
figure{margin:0}figcaption{margin:0 0 12px}img{display:block;width:%dpx;height:%dpx;border:1px solid #cdd3da;border-radius:12px}</style>""" % (W, CROP)
        + panel("The page you send", shots[0]) + panel("Your copy, before you share", shots[1]))
    pg.locator("body").screenshot(path=out)
    b.close()
PY

env HOME="$work/home" XDG_CONFIG_HOME="$work/home/.config" TMPDIR="$work/tmp" GIT_CONFIG_NOSYSTEM=1 FORGE_WORKSPACE="$work/home/.forge" \
  node - "$engine" "$work" "$HOME" <<'JS'
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const [engine, work, realHome] = process.argv.slice(2);
const { startFakeHost } = require(path.join(engine, "test", "fakehost.js"));
(async () => {
  const host = await startFakeHost();
  const env = { ...process.env, ...host.env(), FORGE_CLOUDFLARE_TOKEN: "stand-in" };
  delete env.FORGE_DEPLOY; // the real upload path, to the stand-in host
  const run = (file, args, e = env) => {
    const r = spawnSync(file, args, { env: e, encoding: "utf8" });
    if (r.status !== 0) throw new Error(args.join(" ") + ":\n" + r.stdout + r.stderr);
    return r.stdout;
  };
  const forge = (...a) => run(process.execPath, [path.join(engine, "bin", "forge"), ...a]);
  run("git", ["config", "--global", "user.name", "Example"]);
  run("git", ["config", "--global", "user.email", "example@example.org"]);
  forge("init");
  forge("host", "cloudflare-pages", "--project", "site", "--account", "example", "--url", host.baseUrl("site"));
  // Two earlier versions, each with its own number of weeks, then the page itself.
  const html = fs.readFileSync(path.join(engine, "docs", "assets", "example-page.html"), "utf8");
  const page = path.join(work, "monday-report.html");
  for (const weeks of ["two", "four", null]) {
    const text = weeks ? html.replace("We tried six Mondays", "We have tried " + weeks + " Mondays so far") : html;
    if (weeks && text === html) throw new Error("example-page.html no longer holds the sentence the earlier versions change");
    fs.writeFileSync(page, text);
    forge("publish", page);
  }
  // The private history page, kept as a file before the share moves it.
  const entry = JSON.parse(forge("list", "--json")).documents.find((d) => d.name === "monday-report");
  const history = path.join(work, "history.html");
  fs.copyFileSync(path.join(process.env.FORGE_WORKSPACE, "private", "d", entry.slug, "versions", "index.html"), history);
  const url = /^public: (.*)$/m.exec(forge("share", "monday-report"))[1];
  // Playwright finds its browsers through the real home folder; only this step has it.
  run("python3", [path.join(work, "shot.py"), url, "file://" + history, path.join(engine, "docs", "assets", "example-page.png")], { ...process.env, HOME: realHome });
  host.stop();
})().catch((e) => { console.error(e.message); process.exit(1); });
JS
