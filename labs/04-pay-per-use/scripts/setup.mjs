// just up-lab4: put aperture (an L402 gateway) in front of your API, on the regtest network.
//
// 1. Check that the regtest stack runs (just up).
// 2. Build lnget, the command-line L402 client (about 1 minute, only the first time).
// 3. Give aperture the only two files it needs from the shop node: tls.cert and invoice.macaroon.
// 4. Give lnget a key for the customer node that can pay invoices, and nothing more.
// 5. Start aperture, and your API if my-api/server.mjs exists.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LAB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOP = "lnlabs-lnd-shop-1";
const CUSTOMER = "lnlabs-lnd-customer-1";

const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { cwd: LAB, encoding: "utf8", ...opts });
const compose = (args, opts) => run("docker", ["compose", "--profile", "tools", ...args], opts);
function fail(message, whatToDo) {
  console.log(`FAIL: ${message}`);
  if (whatToDo) console.log(`  What to do: ${whatToDo}`);
  process.exit(1);
}
const lastLine = (r) => (r.stderr || r.stdout || "").trim().split("\n").pop();

if (run("docker", ["info"], { stdio: "ignore" }).status !== 0) fail("Docker is not running.", "start Docker Desktop, then run: just up-lab4");
for (const c of [SHOP, CUSTOMER]) {
  const r = run("docker", ["inspect", "-f", "{{.State.Running}}", c]);
  if (r.stdout.trim() !== "true") fail(`the regtest node ${c} is not running.`, "run: just up   (then: just up-lab4)");
}

// 1. lnget's image.
const lngetImage = compose(["config", "--images", "lnget"]).stdout.trim();
if (run("docker", ["image", "inspect", lngetImage], { stdio: "ignore" }).status !== 0) {
  console.log("Building lnget from its source. This takes about 1 minute, only the first time...");
  const b = compose(["build", "--quiet", "lnget"], { stdio: ["ignore", "inherit", "inherit"] });
  if (b.status !== 0) fail("lnget did not build.", "check your internet connection and run: just up-lab4");
}

// Compose creates the volumes, so they belong to this lab.
const created = compose(["create", "--no-recreate", "aperture"]);
if (created.status !== 0) fail("could not prepare aperture.", lastLine(created));
for (const v of ["lnlabs-lnget-key", "lnlabs-lnget"]) run("docker", ["volume", "create", v], { stdio: "ignore" });

// Copy files out of one container into a volume, without a shell on your computer.
const apertureImage = compose(["config", "--images", "aperture"]).stdout.trim();
function copyInto(container, files, volume, dir) {
  for (const file of files) {
    const out = spawnSync("docker", ["cp", `${container}:${file}`, "-"], { maxBuffer: 1 << 20 });
    if (out.status !== 0) fail(`could not read ${file} from ${container}.`, "run: just up");
    const r = spawnSync("docker", ["run", "-i", "--rm", "--entrypoint", "sh", "-v", `${volume}:/to`, apertureImage,
      "-c", `mkdir -p /to/${dir} && tar -x -C /to/${dir}`], { input: out.stdout });
    if (r.status !== 0) fail(`could not copy ${file}.`, String(r.stderr).trim());
  }
}

// 3. aperture: the shop's TLS certificate and invoice macaroon. Copied again each time, because
//    "just reset" makes new ones.
copyInto(SHOP, ["/root/.lnd/tls.cert", "/root/.lnd/data/chain/bitcoin/regtest/invoice.macaroon"], "lnlabs-aperture", "lnd");

// 4. lnget: a macaroon that can read the node and pay Lightning invoices. It cannot open or close
//    channels, and cannot send on-chain coins.
const baked = run("docker", ["exec", CUSTOMER, "lncli", "--network=regtest", "bakemacaroon",
  "--save_to", "/tmp/lnget.macaroon", "info:read", "offchain:read", "offchain:write", "onchain:read"]);
if (baked.status !== 0) fail("could not make lnget's key.", lastLine(baked));
copyInto(CUSTOMER, ["/tmp/lnget.macaroon", "/root/.lnd/tls.cert"], "lnlabs-lnget-key", ".");
run("docker", ["exec", CUSTOMER, "rm", "-f", "/tmp/lnget.macaroon"]);

// 5. Start aperture (again, so it reads the new files), and your API if it exists.
const hasApi = fs.existsSync(path.join(LAB, "my-api", "server.mjs"));
const services = hasApi ? ["aperture", "api"] : ["aperture"];
const up = compose(["up", "-d", "--force-recreate", ...services]);
if (up.status !== 0) {
  fail("aperture did not start.", /port is already allocated|address already in use/.test(up.stderr)
    ? "port 8081 is busy. lsof -i :8081 shows which program uses it."
    : lastLine(up));
}

// Wait until aperture answers.
let ok = false;
for (let i = 0; i < 30 && !ok; i++) {
  try {
    const res = await fetch("http://127.0.0.1:8081/api/health", { signal: AbortSignal.timeout(2000) });
    ok = res.status > 0;
  } catch {
    await new Promise((r) => setTimeout(r, 1000));
  }
}
if (!ok) fail("aperture does not answer on http://127.0.0.1:8081.", "look at its log: docker logs lab4-aperture");

console.log("OK: aperture asks for an L402 payment at http://127.0.0.1:8081/api/... (an espresso costs 20 sats, a latte 40; invoices from the shop node).");
console.log("OK: lnget is ready. It pays from the customer node, with a key that can only pay invoices.");
console.log(hasApi
  ? "OK: your API (my-api/server.mjs) runs behind aperture. After a change, run: just lab4-api"
  : "Next: build your coffee shop with Prompt 1 in labs/04-pay-per-use/my-api, then run: just lab4-api");
