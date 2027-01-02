// Runs every test/*.test.js, several at once; prints only FAIL lines, the slowest files and a count.
//   node test/run.js
// Any one file also runs alone: node test/<name>.test.js
// The browser tests (test/*.test.py: the Markdown export and dark mode) need
// Python Playwright; they run when python3 can import playwright and are
// reported as skipped otherwise, never silently.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawn, spawnSync } = require("node:child_process");
const { shard } = require("./helpers.js");

const dir = __dirname;
// Every test's scratch stores go in one folder, removed when the run ends.
// Real path: on macOS the temp folder is under /var, a link to /private/var,
// and forge prints real paths.
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "forge-run-")));
process.on("exit", () => fs.rmSync(scratch, { recursive: true, force: true }));
// FORGE_TEST_TAIL: how many lines of a failed file's output to print (15).
const tail = Number(process.env.FORGE_TEST_TAIL || 15);
// FORGE_TEST_JOBS: how many files run at once (one per processor, 8 at most).
const jobs = Math.max(1, Math.floor(Number(process.env.FORGE_TEST_JOBS)) || Math.min(8, os.availableParallelism()));
// FORGE_TEST_SHOW: a file whose whole output is printed even when it passes.
const show = process.env.FORGE_TEST_SHOW;

// The environment of one file: a temp folder of its own (TMPDIR on macOS and
// Linux, TEMP and TMP on Windows). On Windows also a scratch home folder (Node
// reads USERPROFILE there) and a scratch user PATH, so even a test that forgot
// to set its own never reaches the real ones, nor those of a file beside it.
function envFor(f) {
  const own = path.join(scratch, String(files.indexOf(f)));
  fs.mkdirSync(own);
  const env = { ...process.env, TMPDIR: own, TEMP: own, TMP: own };
  if (f.endsWith(".js")) env.FORGE_DEPLOY = "0";
  if (process.platform === "win32") {
    env.USERPROFILE = env.HOME = path.join(own, "home");
    fs.mkdirSync(env.HOME);
    env.FORGE_TEST_USER_PATH = path.join(own, "user-path.txt"); // lib/userpath.js: never the real user PATH
  }
  return env;
}

// The biggest files first, so a long one does not start last and run alone. The
// part this machine runs is taken before anything is skipped, so machines that
// differ in what they can run still share out every file.
let files = shard(fs.readdirSync(dir).filter((f) => /\.test\.(js|py)$/.test(f)).sort().sort((a, b) => fs.statSync(path.join(dir, b)).size - fs.statSync(path.join(dir, a)).size));
if (files.some((f) => f.endsWith(".py")) && spawnSync("python3", ["-c", "import playwright"]).status !== 0) {
  for (const f of files.filter((f) => f.endsWith(".py"))) console.log("SKIPPED " + f + " (python3 cannot import playwright)");
  files = files.filter((f) => !f.endsWith(".py"));
}

let failed = 0;
const took = [];
function runFile(f) {
  return new Promise((resolve) => {
    const from = Date.now();
    const c = spawn(f.endsWith(".py") ? "python3" : process.execPath, [path.join(dir, f)], { timeout: 900000, env: envFor(f), stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    c.stdout.setEncoding("utf8").on("data", (d) => (stdout += d));
    c.stderr.setEncoding("utf8").on("data", (d) => (stderr += d));
    c.on("error", (e) => (stderr += e.message));
    // Stopped at the time limit: a program it left running may hold the pipes open.
    c.on("exit", (status, signal) => { if (signal) for (const o of [c.stdout, c.stderr]) o.destroy(); });
    c.on("close", (status, signal) => {
      const out = (stdout + stderr).trim();
      // A file or check that cannot run on this operating system, or a browser
      // that did not start, is said, not hidden.
      for (const l of out.split("\n")) if (l.startsWith("SKIPPED ")) console.log(l + (l.startsWith("SKIPPED " + f) ? "" : " [" + f + "]"));
      if (status !== 0) {
        failed++;
        console.log("FAIL " + f + (signal ? " (stopped: " + signal + ")" : ""));
        console.log(out.split("\n").slice(-tail).map((l) => "    " + l).join("\n"));
      } else if (f === show) console.log(out);
      took.push([Math.round((Date.now() - from) / 1000), f]);
      resolve();
    });
  });
}

(async () => {
  const queue = [...files];
  await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) await runFile(queue.shift()); }));
  console.log("slowest: " + took.sort((a, b) => b[0] - a[0]).slice(0, 5).map(([s, f]) => f + " " + s + " s").join(", "));
  console.log("ran " + took.length + " test files, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})();
