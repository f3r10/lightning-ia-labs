// just lab4-tunnel: give aperture a public https address, for the Lab 1 agent's fetch_l402 tool.
//
// fetch_l402 refuses local addresses (localhost, 127.0.0.1, private networks) on purpose: an agent
// must not be tricked into paying for something inside your own network. A Cloudflare quick tunnel
// (no account) gives aperture a public address. Only aperture goes through it, not your API and
// not the Lightning nodes; the payment itself stays on regtest.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LAB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const compose = (args) => spawnSync("docker", ["compose", "--profile", "tunnel", ...args], { cwd: LAB, encoding: "utf8" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (m, what) => { console.log(`FAIL: ${m}`); if (what) console.log(`  What to do: ${what}`); process.exit(1); };

const running = spawnSync("docker", ["inspect", "-f", "{{.State.Running}}", "lab4-aperture"], { encoding: "utf8" }).stdout.trim();
if (running !== "true") fail("aperture is not running.", "run: just up-lab4");

// A new container each time: a restarted one keeps its old log, which still shows its old address.
const up = compose(["up", "-d", "--force-recreate", "tunnel"]);
if (up.status !== 0) fail("the tunnel did not start.", up.stderr.trim().split("\n").pop());

let url = "";
for (let i = 0; i < 30 && !url; i++) {
  const logs = spawnSync("docker", ["logs", "lab4-tunnel"], { encoding: "utf8" });
  // The newest address, in case the log has more than one.
  url = (`${logs.stdout}${logs.stderr}`.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/g) || [""]).pop();
  if (!url) await sleep(1000);
}
if (!url) fail("Cloudflare gave no address.", "check your internet connection, then: docker logs lab4-tunnel");

// A new address takes a while to work everywhere: in our tests, about 80 seconds. Asking too early
// can make your computer remember "this name does not exist" for a while, so wait a bit first.
console.log(`Cloudflare gave the address ${url}. Waiting until it answers (often 1 to 2 minutes)...`);
await sleep(20_000);
let ok = false;
for (let i = 0; i < 25 && !ok; i++) {
  try {
    ok = (await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(5000) })).status === 200;
  } catch {
    // Not there yet.
  }
  if (!ok) await sleep(3000);
}
if (!ok) fail(`${url} does not answer yet.`, "wait a minute and run: just lab4-tunnel. If it lasts, Cloudflare's quick tunnels may be down: use lnget instead.");

console.log(`OK: aperture is public at ${url}`);
console.log(`  The menu (free): ${url}/api/menu   An order (paid): ${url}/api/order/espresso`);
console.log("  Anyone with this address can ask for an invoice. Nobody gets data without paying, and it is regtest.");
console.log("  The address changes each time the tunnel starts. Stop it with: just down-lab4");
