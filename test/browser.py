# What the browser tests share: the page as publish stamps it, an environment
# the test owns, and a local server for its folder.
import functools
import http.server
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import threading

ROOT = pathlib.Path(__file__).resolve().parents[1]

STAMP_JS = """
const pages = require(process.argv[1] + "/lib/pages.js");
const meta = JSON.parse(process.argv[2]);
let src = ""; process.stdin.on("data", (c) => (src += c)).on("end", () => {
  process.stdout.write(pages.injectMarkdownExport(pages.injectDarkToggle(src), meta));
});
"""


def stamp(html, meta=None):
    """The page exactly as publish writes it: dark toggle, then the export block."""
    r = subprocess.run(["node", "-e", STAMP_JS, str(ROOT), json.dumps(meta)],
                       input=html, capture_output=True, text=True, check=True)
    return r.stdout


def own_environment(tmp):
    """Run with a HOME, caches and temp folder this test owns, like the Node
    tests: the browser's profile and caches land in tmp, never in the real
    home folder. Only the installed browser binaries are read from where
    Playwright put them, located before HOME changes."""
    real_home = pathlib.Path.home()
    default = real_home / ("Library/Caches/ms-playwright" if sys.platform == "darwin" else ".cache/ms-playwright")
    os.environ["PLAYWRIGHT_BROWSERS_PATH"] = os.environ.get("PLAYWRIGHT_BROWSERS_PATH") or str(default)
    for name, sub in (("HOME", "home"), ("XDG_CACHE_HOME", "cache"), ("XDG_CONFIG_HOME", "config"), ("TMPDIR", "tmp")):
        (tmp / sub).mkdir()
        os.environ[name] = str(tmp / sub)
    tempfile.tempdir = None  # re-read TMPDIR


def serve(folder):
    """Serve folder on a port the OS picks, inside this process: (server, its address)."""
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(folder)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, "http://127.0.0.1:%d" % server.server_address[1]
