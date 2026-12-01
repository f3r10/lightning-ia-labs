// just lab4-lnget [flags] <url>: run lnget, which pays L402 invoices by itself, from the customer node.
//
// A path like /api/order/espresso means your own aperture (http://lab4-aperture:8081/api/order/espresso inside Docker).
// lnget pays at most --max-cost sats per request (default 1000). If the price is higher, it pays
// nothing and stops with exit code 2.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LAB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2).map((a) => (a.startsWith("/api/") ? `http://lab4-aperture:8081${a}` : a));
if (!args.some((a) => /^https?:\/\//.test(a)) && !["ln", "tokens", "version", "schema", "--help", "-h"].includes(args[0])) {
  console.log("Give a URL or a path. Example: just lab4-lnget --max-cost 30 /api/order/espresso");
  process.exit(1);
}
const r = spawnSync("docker", ["compose", "--profile", "tools", "run", "--rm", "--no-TTY", "lnget", ...args], {
  cwd: LAB, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
});
// Keep lnget's own messages. Drop Docker Compose's progress lines, and the whole "Usage:" help
// that lnget prints after an error (up to the JSON error line, which we also replace below).
const keep = [];
let inHelp = false;
for (const line of (r.stderr || "").split("\n")) {
  if (line.startsWith("Usage:")) inHelp = true;
  if (inHelp) { if (line.startsWith("{")) inHelp = false; else continue; }
  if (!line.trim() || /^\s*(Container |time=)/.test(line) || line.startsWith("Error: ") || line.startsWith('{"error":true')) continue;
  // lnget v1.1.0 fails a migration of its event log (for its dashboard) from the second run on.
  // Payments and the token cache are not affected. See docs/GOTCHAS.md.
  if (line.includes("event logging unavailable")) continue;
  if (r.status === 2 && line.includes("paying...")) continue; // It did not pay: see below.
  keep.push(line);
}
process.stdout.write(r.stdout || "");
if (keep.length) console.error(keep.join("\n"));
if (r.status === 2) console.error("Not paid: the price is above --max-cost. Nothing left your wallet.");
else if (r.status !== 0) {
  const json = (r.stderr || "").split("\n").find((l) => l.startsWith('{"error":true'));
  if (json) console.error(`lnget stopped: ${JSON.parse(json).code}`);
}
process.exit(r.status ?? 1);
