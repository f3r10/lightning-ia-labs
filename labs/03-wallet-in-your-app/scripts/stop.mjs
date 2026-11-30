// just down-lab3: stop the Lab 3 wallet server (yours from my-wallet, or the reference one).
// It stops only a server that runs from this lab's folder. Anything else on the port is left running.
// Usage: node stop.mjs [port]   (default 3003)
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LAB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.argv[2] || 3003);

function run(cmd, args) {
  try { return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); }
  catch { return ""; }
}
const inLab = (p) => p === LAB || p.startsWith(LAB + path.sep);

if (run("sh", ["-c", "command -v lsof"]).trim() === "") {
  console.log(`lsof is not installed, so this could not check port ${PORT}. Stop your wallet with Ctrl+C in its terminal.`);
  process.exit(1);
}

const pids = [...new Set(run("lsof", ["-nP", `-iTCP:${PORT}`, "-sTCP:LISTEN", "-t"]).split("\n").filter(Boolean))];
if (pids.length === 0) {
  console.log(`Nothing listens on port ${PORT}. Lab 3 is already stopped.`);
  process.exit(0);
}

for (const pid of pids) {
  // Where it was started (cwd), and the script it runs (the first argument after "node").
  const cwd = run("lsof", ["-a", "-p", pid, "-d", "cwd", "-Fn"]).split("\n").find((l) => l.startsWith("n"))?.slice(1) ?? "";
  const [bin = "", script = ""] = run("ps", ["-o", "command=", "-p", pid]).trim().split(/\s+/);
  const isNode = path.basename(bin) === "node";
  const scriptPath = script && cwd ? path.resolve(cwd, script) : "";
  if (isNode && cwd && (inLab(cwd) || (scriptPath && inLab(scriptPath)))) {
    process.kill(Number(pid), "SIGTERM");
    console.log(`Stopped the Lab 3 wallet (process ${pid}) on port ${PORT}.`);
  } else {
    console.log(`Port ${PORT} is used by process ${pid}, which is not a Lab 3 wallet. Left it running.`);
  }
}
