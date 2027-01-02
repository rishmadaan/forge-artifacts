// The store lock: an operating-system lock (flock, through perl, which Forge
// requires on every machine), held by the write command itself.
//
// How it is held: bin/forge re-launches itself through a small perl program.
// Perl opens <store>/.git/forge.lock, waits for flock(LOCK_EX), clears the
// descriptor's close-on-exec flag, and then REPLACES itself with the real
// command (exec, same process). So the process that holds the lock is the
// process that writes: if it dies, by any signal, the lock goes with it, and
// no writer can ever run on after its lock is gone.
//
// Node marks that descriptor close-on-exec again when it starts (measured on
// Linux and macOS), so the command hands it on itself, as the standard input
// of each program that writes the store or the link site: git (stdio) and
// the deploy's upload tool (stdin). A flock lasts while any process holds a
// descriptor for the open file it was taken on (a copy passed on, not a
// second open), so a git or upload tool still running after the command
// was killed keeps the store locked while it keeps that descriptor (checked
// during a git commit and through real npm to a local stand-in tool, not the
// hosts' real tools: one that lets go of its standard input can still upload
// after the lock is gone, and forge deploy then applies the store as it is
// now). Standard input, not a
// spare descriptor: git passes a spare one on to everything it starts, and
// its credential cache daemon then held the store lock after git had ended
// (measured on Linux); git starts its hooks, transports and helpers with
// their own standard input, so none of those gets it. The lock file is
// opened for reading too, and is empty: a program reading its input reads
// end of file, as from /dev/null. A browser forge open starts is never
// handed the lock. A command that has to wait names each process that has
// the lock file open, by pid and program name (never its command line,
// which may carry a typed value).
//
// Inside, the command proves it holds the lock (the descriptor it was handed
// is the lock file, and a second, non-blocking flock attempt from outside
// fails) before it touches anything.
//
// On Windows there is no exec that replaces a process and no close-on-exec
// flag, and perl is not needed there, so the writing command takes the lock
// itself, in its own process (take): it opens the same lock file with
// exclusive sharing (libuv's UV_FS_O_EXLOCK), which Windows refuses to every
// second opener and frees only when the LAST handle to it closes. git, which
// writes the store and its remote, is handed that handle (stdio): a git that
// runs on after the command was ended (inside a commit, say) keeps the store
// locked until it ends. The deploy's upload tool gets the handle as its
// standard input (stdin): Windows programs pass their standard handles on to
// what they start (npm through cmd.exe to the tool), and Node drops every
// other handle it inherits when it starts (a fourth stdio entry never reached
// the tool), so stdin is the slot that does (checked through npm to a local
// stand-in tool, with the limit above). The file is empty, so the tool reads
// end of file, as it did from "ignore". Not covered on Windows: what
// git itself starts (a hook, the push's transport, a credential helper);
// whether git passes the handle on to those was not measured, so one of them
// outliving the command, and its git, may run unlocked; it cannot touch the
// link site. A browser forge open starts is never handed the lock.
// Windows does not say which process holds a file open, so a waiting command
// names no holder; its refusal says what may hold it after a forge command
// was closed.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const HOLDER = String.raw`
use strict; use Fcntl qw(:flock F_GETFD F_SETFD FD_CLOEXEC); use Cwd qw(abs_path);
my $file = shift @ARGV;
open(my $fh, "+>>", $file) or die "forge: cannot open the store lock $file: $!\n";
my $real = abs_path($file);
# Every other process with the lock file open: the holder, and any command
# waiting like this one. /proc on Linux, lsof on macOS.
sub holders {
  my @p;
  if (-d "/proc/self/fd") {
    for my $d (glob "/proc/[0-9]*/fd/*") { my $l = readlink $d; push @p, (split m{/}, $d)[2] if defined $l && $l eq $real }
  } elsif (open(my $l, "-|", "lsof", "-t", "--", $file)) { chomp(@p = <$l>); close $l }
  my %seen; @p = grep { $_ != $$ && !$seen{$_}++ } @p;
  return "" unless @p;
  # The program only (the first word of its arguments, folder stripped), never
  # the command line, which may carry a value typed by the person.
  my @who = map { my ($w) = split " ", (qx(ps -o args= -p $_ 2>/dev/null) // ""); $w = defined $w ? $w =~ s{.*/}{}r : "ended"; "pid $_: $w" } @p;
  return "\nprocesses with the store lock file open: " . join("; ", @who);
}
my $wait = defined $ENV{FORGE_LOCK_WAIT} ? $ENV{FORGE_LOCK_WAIT} : 120;
my $t0 = time; my $said = 0;
until (flock($fh, LOCK_EX | LOCK_NB)) {
  if (time - $t0 >= $wait) { print STDERR "forge: refused: another forge command has held the store lock for $wait seconds; nothing was changed; run the same command again" . holders() . "\n"; exit 75 }
  print STDERR "forge: waiting for another forge command on this store to finish" . holders() . "\n" unless $said++;
  select(undef, undef, undef, 0.1);
}
my $flags = fcntl($fh, F_GETFD, 0) or die "forge: cannot read the store lock's flags: $!\n";
fcntl($fh, F_SETFD, $flags & ~FD_CLOEXEC) or die "forge: cannot hand the store lock to the command: $!\n";
$ENV{FORGE_LOCK_HELD} = $file;
$ENV{FORGE_LOCK_FD} = fileno($fh);
exec { $ARGV[0] } @ARGV or die "forge: could not start the command: $!\n";
`;

// Exit 0 when SOMEONE holds the lock (our non-blocking attempt fails).
const PROBE = String.raw`
use Fcntl qw(:flock);
open(my $fh, ">>", $ARGV[0]) or exit 2;
exit(flock($fh, LOCK_EX | LOCK_NB) ? 1 : 0);
`;

function lockFile(root) {
  return path.join(root, ".git", "forge.lock");
}

// Run argv (node + script + args) under the lock, then end as it did: with its
// exit code, or 128 + the signal that ended it. A stop signal sent to this
// process only (a tool's timeout, kill <pid>) is passed on to the one that
// writes, and this process ends after it, so "stopped" is never said of a
// command that is still running. After a stop signal it ends by that signal
// too, as a program that does not catch it would: whoever started it can tell
// that from an exit code, and a shell reads 128 + signal. In a terminal Ctrl-C
// reaches both processes already; the second one the writer may then get
// changes nothing. SIGKILL cannot be caught, so it is not passed on.
const STOPS = ["SIGTERM", "SIGINT", "SIGHUP"];
function runLocked(root, argv) {
  for (const s of STOPS) process.on(s, () => c.kill(s)); // before the start, so no signal falls between
  const c = spawn("perl", ["-e", HOLDER, lockFile(root), ...argv], { stdio: "inherit" });
  c.on("error", (e) => {
    console.error("could not start perl to take the store lock: " + e.message);
    process.exit(1);
  });
  c.on("exit", (code, signal) => {
    if (code !== null) process.exit(code);
    if (STOPS.includes(signal)) {
      process.removeAllListeners(signal); // the system's own action again: end
      process.kill(process.pid, signal);
    }
    process.exit(128 + (os.constants.signals[signal] || 0));
  });
}

function isHeld(root) {
  const r = spawnSync("perl", ["-e", PROBE, lockFile(root)], { stdio: "ignore" });
  return r.status === 0;
}

// The descriptor this process was handed the lock on, when it is that lock
// file (never a number some other process left in the environment); else null.
function handed() {
  const fd = Number(process.env.FORGE_LOCK_FD);
  if (!process.env.FORGE_LOCK_HELD || !Number.isInteger(fd) || fd < 3) return null;
  try {
    const a = fs.fstatSync(fd);
    const b = fs.statSync(process.env.FORGE_LOCK_HELD);
    return a.ino === b.ino && a.dev === b.dev ? fd : null;
  } catch {
    return null;
  }
}

// The stdio git is started with: the lock as its standard input while this
// process holds it. The upload tool's standard input: the lock likewise.
const stdio = (base) => {
  const fd = handed();
  return fd === null ? base : [fd, ...base.slice(1)];
};
const stdin = () => {
  const fd = handed();
  return fd === null ? "ignore" : fd;
};

// True when this process was handed the lock for THIS store (its descriptor is
// that lock file) and the lock is held right now.
function weHoldIt(root) {
  return process.env.FORGE_LOCK_HELD === lockFile(root) && handed() !== null && isHeld(root);
}

// Windows (see the top of this file).
const EXLOCK = 0x10000000; // UV_FS_O_EXLOCK: open with exclusive sharing
let held = null; // { file, fd }: the lock this process holds, open until it exits

// The descriptor, or null when another process has the file open (EBUSY:
// Windows' sharing violation); any other failure is thrown.
function openExclusive(file) {
  try {
    return fs.openSync(file, fs.constants.O_RDWR | fs.constants.O_CREAT | EXLOCK);
  } catch (e) {
    if (e.code === "EBUSY") return null;
    throw new Error("forge: cannot open the store lock " + file + ": " + (e.code || e.message));
  }
}

// Take the lock in this process, waiting like the perl program does. Returns
// null once held (until this process exits), or the refusal (exit 75) when
// another command held it for the whole wait.
function take(root) {
  const file = lockFile(root);
  const wait = process.env.FORGE_LOCK_WAIT !== undefined ? Number(process.env.FORGE_LOCK_WAIT) : 120;
  const t0 = Date.now();
  let said = false;
  for (;;) {
    const fd = openExclusive(file);
    if (fd !== null) {
      held = { file, fd };
      return null;
    }
    if ((Date.now() - t0) / 1000 >= wait) return "forge: refused: another forge command has held the store lock for " + wait + " seconds; nothing was changed; run the same command again\nWindows does not say what holds it: if no forge command is running, a git or upload tool started by a forge command that was closed still does (in Task Manager: git.exe or node.exe), until it ends";
    if (!said) process.stderr.write("forge: waiting for another forge command on this store to finish\n");
    said = true;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
}

const windows = {
  IN_PROCESS: true,
  take,
  lockFile,
  // While this process holds the lock, its handle goes to the program (git) as
  // one more stdio entry (an inheritable copy), so the store stays locked
  // while that program runs on.
  stdio: (base) => (held ? [...base, held.fd] : base),
  // The upload tool's standard input: the handle, while this process holds it.
  stdin: () => (held ? held.fd : "ignore"),
  // Someone holds it when an exclusive open fails (this process included).
  isHeld(root) {
    const fd = openExclusive(lockFile(root));
    if (fd === null) return true;
    fs.closeSync(fd);
    return false;
  },
  // This process holds the lock for THIS store: its handle is open, and a
  // second exclusive open fails.
  weHoldIt(root) {
    if (!held || held.file !== lockFile(root)) return false;
    try {
      fs.fstatSync(held.fd);
    } catch {
      return false;
    }
    return windows.isHeld(root);
  },
};

module.exports = process.platform === "win32" ? windows : { IN_PROCESS: false, runLocked, isHeld, weHoldIt, lockFile, stdio, stdin };
