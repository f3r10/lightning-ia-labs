// Start Lab 3a again from an empty my-wallet folder.
// It stops your wallet (only if it runs from my-wallet), and moves my-wallet to old-wallets/.
// It deletes nothing.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LAB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WALLET = path.join(LAB, "my-wallet");
const OLD = path.join(LAB, "old-wallets");
const PORT = 3003;

function run(cmd, args) {
  try { return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); }
  catch { return ""; }
}

// 1. Stop the wallet that listens on port 3003, if it runs from my-wallet.
const hasLsof = run("sh", ["-c", "command -v lsof"]).trim() !== "";
if (!hasLsof) console.log(`lsof is not installed, so this could not check port ${PORT}. Stop your wallet yourself if it is running.`);
const pids = hasLsof ? run("lsof", ["-nP", `-iTCP:${PORT}`, "-sTCP:LISTEN", "-t"]).split("\n").filter(Boolean) : [];
for (const pid of new Set(pids)) {
  // The process's working folder ("cwd") tells us where it was started.
  const cwd = run("lsof", ["-a", "-p", pid, "-d", "cwd", "-Fn"]).split("\n").find((l) => l.startsWith("n"))?.slice(1);
  if (cwd && (cwd === WALLET || cwd.startsWith(WALLET + path.sep))) {
    process.kill(Number(pid), "SIGTERM");
    console.log(`Stopped your wallet (process ${pid}) on port ${PORT}.`);
  } else {
    console.log(`Port ${PORT} is used by process ${pid}, which does not run from my-wallet. Left it running.`);
    console.log("  If it is the reference wallet, stop it with Ctrl+C in its terminal");
  }
}

// 2. Move my-wallet out of the way.
if (!fs.existsSync(WALLET)) {
  console.log("There is no my-wallet folder. You can start with Prompt 1.");
  process.exit(0);
}
const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
const target = path.join(OLD, `my-wallet-${stamp}`);
fs.mkdirSync(OLD, { recursive: true });
fs.renameSync(WALLET, target);
console.log(`Moved your wallet to ${path.relative(process.cwd(), target)}`);
console.log("OK: my-wallet is empty now. Start again with Prompt 1 of Lab 3.");
console.log("  Nothing was deleted. To delete the old wallets: rm -rf labs/03-wallet-in-your-app/old-wallets");
