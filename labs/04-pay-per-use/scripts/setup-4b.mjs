// just up-lab4b: x402 on Lightning, on regtest (the facilitator's demo of Lab 4b).
//
// 1. Build the image with LDK Server and x402-ln (about 5 minutes, only the first time).
// 2. Write the config of two LDK Server nodes: a receiver (the seller) and a payer (the buyer).
// 3. Start them on the regtest bitcoind of "just up".
// 4. The first time: fund the payer with 1 regtest BTC and open a 500,000-sat channel to the receiver.
// 5. Start the x402 seller ("x402-ln serve") on the receiver.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "x402-ln");
const BITCOIND = "lnlabs-bitcoind-1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { cwd: DIR, encoding: "utf8", ...opts });
const compose = (args, opts) => run("docker", ["compose", ...args], opts);
const lastLine = (r) => (r.stderr || r.stdout || "").trim().split("\n").pop();
function fail(message, whatToDo) {
  console.log(`FAIL: ${message}`);
  if (whatToDo) console.log(`  What to do: ${whatToDo}`);
  process.exit(1);
}
function json(r) {
  try { return JSON.parse(r.stdout); } catch { return null; }
}
const ldk = (node, ...args) => json(run("docker", ["exec", `lab4b-${node}`, "ldk-server-cli", "-c", "/data/config.toml", ...args]));
const btc = (...args) => run("docker", ["exec", BITCOIND, "bitcoin-cli", "-regtest", "-rpcuser=regtest", "-rpcpassword=regtest", "-rpcwallet=miner", ...args]);
function mine(n) {
  const address = btc("getnewaddress").stdout.trim();
  btc("generatetoaddress", String(n), address);
}
async function waitFor(fn, seconds) {
  for (let i = 0; i < seconds; i++) {
    const v = await fn();
    if (v) return v;
    await sleep(1000);
  }
  return null;
}

if (run("docker", ["info"], { stdio: "ignore" }).status !== 0) fail("Docker is not running.", "start Docker Desktop, then run: just up-lab4b");
if (run("docker", ["inspect", "-f", "{{.State.Running}}", BITCOIND]).stdout.trim() !== "true") fail("the regtest stack is not running.", "run: just up");

// 1. The image.
const image = compose(["config", "--images", "ldk-payer"]).stdout.trim();
if (run("docker", ["image", "inspect", image], { stdio: "ignore" }).status !== 0) {
  console.log("Building LDK Server and x402-ln from their source. This takes about 5 minutes (longer on slower computers), only the first time,");
  console.log("and needs a few GB of free disk while it builds (the image itself is about 220 MB)...");
  const b = compose(["build", "--quiet", "ldk-payer"], { stdio: ["ignore", "inherit", "inherit"] });
  if (b.status !== 0) fail("the image did not build.", "check your internet connection and free disk, then run: just up-lab4b");
}

// 2. The two nodes' config, in their volumes. Written once.
const created = compose(["create", "--no-recreate"]);
if (created.status !== 0) fail("could not prepare the nodes.", lastLine(created));
for (const node of ["receiver", "payer"]) {
  const config = [
    "[node]", 'network = "regtest"', 'listening_addresses = ["0.0.0.0:9735"]',
    'grpc_service_address = "127.0.0.1:3536"', `alias = "lab4b-${node}"`, "",
    "[storage.disk]", 'dir_path = "/data"', "",
    "[log]", 'level = "Info"', "log_to_file = false", "",
    "[bitcoind]", 'rpc_address = "bitcoind:18443"', 'rpc_user = "regtest"', 'rpc_password = "regtest"', "",
  ].join("\n");
  const r = run("docker", ["run", "-i", "--rm", "--entrypoint", "sh", "-v", `lnlabs-ldk-${node}:/data`, image,
    "-c", "[ -s /data/config.toml ] || cat > /data/config.toml"], { input: config });
  if (r.status !== 0) fail(`could not write the ${node}'s config.`, lastLine(r));
}

// 3. Start the nodes.
const up = compose(["up", "-d", "ldk-receiver", "ldk-payer"]);
if (up.status !== 0) {
  fail("the nodes did not start.", /port is already allocated|address already in use/.test(up.stderr)
    ? "port 4020 is busy. lsof -i :4020 shows which program uses it." : lastLine(up));
}
for (const node of ["receiver", "payer"]) {
  if (!(await waitFor(() => ldk(node, "get-node-info")?.node_id, 60))) {
    fail(`the ${node} node does not answer.`, `look at its log: docker logs lab4b-${node}. After "just reset", run: just lab4b-reset`);
  }
}

// 4. A channel from the payer to the receiver, the first time.
const usable = () => (ldk("payer", "list-channels")?.channels || []).some((c) => c.is_usable);
if (!usable()) {
  const pending = (ldk("payer", "list-channels")?.channels || []).length > 0;
  if (!pending) {
    if (Number(ldk("payer", "get-balances")?.spendable_onchain_balance_sats || 0) === 0) {
      console.log("Funding the payer with 1 regtest BTC...");
      const address = ldk("payer", "onchain-receive")?.address;
      if (!address || btc("sendtoaddress", address, "1").status !== 0) fail("could not fund the payer.", "run: just up, then try again");
      mine(6);
      if (!(await waitFor(() => Number(ldk("payer", "get-balances")?.spendable_onchain_balance_sats || 0) > 0, 60))) fail("the payer did not see its coins.", "docker logs lab4b-payer");
    }
    console.log("Opening a 500,000-sat channel from the payer to the receiver...");
    const receiver = ldk("receiver", "get-node-info").node_id;
    const r = run("docker", ["exec", "lab4b-payer", "ldk-server-cli", "-c", "/data/config.toml", "open-channel", receiver, "ldk-receiver:9735", "500000sat"]);
    if (r.status !== 0) fail("could not open the channel.", lastLine(r));
    await sleep(3000);
  }
  mine(6);
  if (!(await waitFor(usable, 90))) fail("the channel is not usable yet.", "run: just up-lab4b again in a minute");
}

// 5. The x402 seller.
const seller = compose(["up", "-d", "x402-server"]);
if (seller.status !== 0) fail("the x402 seller did not start.", lastLine(seller));
const ok = await waitFor(async () => {
  try {
    return (await fetch("http://127.0.0.1:4020/api/coffee", { signal: AbortSignal.timeout(2000) })).status === 402;
  } catch {
    return false;
  }
}, 30);
if (!ok) fail("the x402 seller does not answer on http://127.0.0.1:4020.", "docker logs lab4b-x402-server");

console.log("OK: the x402 seller sells every path at http://127.0.0.1:4020 for 10 sats, with x402's Lightning scheme on regtest.");
console.log("OK: the payer has a usable channel to the seller's node.");
console.log("Next: just lab4b-pay /api/coffee   (pay one request)   or   just lab4b-test /api/coffee   (pay once, then try to cheat)");
