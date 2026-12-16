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
// What it does not cover: Node marks the descriptor close-on-exec when it
// starts (measured on Linux: a git still inside a commit after its command
// was killed held no lock, and a second writer went ahead), so the programs
// the command starts (git, the deploy's upload tool) do not get the lock; one
// left running after the command was killed runs unlocked. A command that
// has to wait names each process that has the lock file open, by pid and
// program name (never its command line, which may carry a typed value).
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
// the tool), so stdin is the slot that does. The file is empty, so the tool
// reads end of file, as it did from "ignore". Not covered on Windows: what
// git itself starts (a hook, the push's transport) gets only git's own
// standard handles, so one of those outliving the command, and its git, runs
// unlocked; it cannot touch the link site. A browser forge open starts is
// never handed the lock.
// Windows does not say which process holds a file open, so a waiting command
// names no holder; its refusal says what may hold it after a forge command
// was closed.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const HOLDER = String.raw`
use strict; use Fcntl qw(:flock F_GETFD F_SETFD FD_CLOEXEC); use Cwd qw(abs_path);
my $file = shift @ARGV;
open(my $fh, ">>", $file) or die "forge: cannot open the store lock $file: $!\n";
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

// Run argv (node + script + args) under the lock; returns the exit status.
function runLocked(root, argv) {
  const r = spawnSync("perl", ["-e", HOLDER, lockFile(root), ...argv], { stdio: "inherit" });
  if (r.error) throw new Error("could not start perl to take the store lock: " + r.error.message);
  if (r.status != null) return r.status;
  return 128 + (os.constants.signals[r.signal] || 0);
}

function isHeld(root) {
  const r = spawnSync("perl", ["-e", PROBE, lockFile(root)], { stdio: "ignore" });
  return r.status === 0;
}

// The stdio a program that writes the store or its remote is started with,
// and the upload tool's standard input: on macOS and Linux base as it is, and
// no input (unchanged; the top of this file says what that leaves out).
const stdio = (base) => base;
const stdin = () => "ignore";

// True when this process was handed the lock for THIS store (its descriptor is
// that lock file) and the lock is held right now.
function weHoldIt(root) {
  const fd = Number(process.env.FORGE_LOCK_FD);
  if (process.env.FORGE_LOCK_HELD !== lockFile(root) || !Number.isInteger(fd) || fd < 3) return false;
  try {
    const a = fs.fstatSync(fd);
    const b = fs.statSync(lockFile(root));
    if (a.ino !== b.ino || a.dev !== b.dev) return false;
  } catch {
    return false;
  }
  return isHeld(root);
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
  // While this process holds the lock, its handle goes to the program as one
  // more stdio entry (an inheritable copy), so the store stays locked while
  // that program, or one it starts, runs on.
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
