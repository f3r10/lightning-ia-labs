// The facilitator's signet Lightning node (Lab 3b). Commands:
//   up                start Bitcoin Core and LND on signet (the first sync takes about 35 minutes)
//   status            sync progress, LND balance and channel
//   address           a new on-chain address, to fund LND with 0.01 signet BTC
//   channel           open a 1,000,000-sat channel to Lightning Labs' Loop signet node
//   invoice <sats>    an invoice that students pay from their Wavelength wallet (Ark out to Lightning)
//   pay <invoice>     pay a student's invoice (Lightning into Ark)
//   down              stop both (the data stays in Docker volumes)
import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
// Lightning Labs' Loop node on signet. Wavelength's signet invoices route through it.
const LOOP = "022b9e44b3a8093d9512b61f5f83a72d5634201efc49718efd34f2ee851b3afa8e@50.112.25.211:9735";
const CHANNEL_SATS = 1_000_000; // The Loop node refuses smaller channels.

const compose = (args) => spawnSync("docker", ["compose", ...args], { cwd: DIR, encoding: "utf8" });
const btc = (...a) => JSON.parse(execFileSync("docker", ["exec", "signet-bitcoind", "bitcoin-cli", "-signet", "-rpcuser=lab", "-rpcpassword=lab", ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
const lnd = (...a) => JSON.parse(execFileSync("docker", ["exec", "signet-lnd", "lncli", "--network=signet", ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
const fail = (m, what) => { console.log(`FAIL: ${m}`); if (what) console.log(`  What to do: ${what}`); process.exit(1); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function syncState() {
  try {
    const c = btc("getblockchaininfo");
    return { blocks: c.blocks, headers: c.headers, progress: c.verificationprogress, done: !c.initialblockdownload && c.headers > 0 && c.blocks >= c.headers };
  } catch {
    return null;
  }
}
function lndInfo() {
  try {
    return lnd("getinfo");
  } catch {
    return null;
  }
}

const [cmd, arg] = process.argv.slice(2);

if (cmd === "up") {
  const r = compose(["up", "-d"]);
  if (r.status !== 0) fail("could not start the signet node.", r.stderr.trim().split("\n").pop());
  console.log("Started. Waiting for Bitcoin Core to sync signet (about 35 minutes the first time)...");
  let last = -1;
  for (;;) {
    const s = syncState();
    if (s?.done) break;
    const pct = s ? Math.floor(s.progress * 100) : 0;
    if (s && pct !== last && pct % 5 === 0) { console.log(`  block ${s.blocks} of ${s.headers || "?"}, ${pct}% verified`); last = pct; }
    await sleep(15_000);
  }
  for (let i = 0; i < 60 && !lndInfo()?.synced_to_chain; i++) await sleep(5_000);
  const i = lndInfo();
  if (!i?.synced_to_chain) fail("LND did not sync to the chain.", "look at its log: docker logs signet-lnd");
  console.log(`OK: the signet node is synced at block ${i.block_height}. LND: ${i.identity_pubkey}`);
  console.log("Next, the first time: just signet-ln-address, send it 0.01 signet BTC, then: just signet-ln-channel");
} else if (cmd === "status") {
  const s = syncState();
  if (!s) fail("the signet node is not running.", "run: just signet-ln-up");
  console.log(`Bitcoin Core: block ${s.blocks} of ${s.headers}${s.done ? " (synced)" : `, ${(s.progress * 100).toFixed(1)}% verified`}`);
  const i = lndInfo();
  if (!i) fail("LND does not answer yet.", "wait a minute, or look at: docker logs signet-lnd");
  const w = lnd("walletbalance");
  const ch = lnd("listchannels").channels || [];
  console.log(`LND: ${i.synced_to_chain ? "synced" : "syncing"}, on-chain ${w.confirmed_balance} sats confirmed, ${w.unconfirmed_balance} unconfirmed`);
  if (!ch.length) console.log("Channel: none yet. Run: just signet-ln-channel");
  for (const c of ch) console.log(`Channel to ${c.remote_pubkey.slice(0, 12)}...: ${c.active ? "active" : "inactive"}, we can send ${c.local_balance} sats, we can receive ${c.remote_balance} sats`);
} else if (cmd === "address") {
  console.log(lnd("newaddress", "p2tr").address);
  console.log(`Send at least ${(CHANNEL_SATS + 20_000) / 1e8} signet BTC here (the channel needs ${CHANNEL_SATS} sats, plus fees and a reserve).`);
} else if (cmd === "channel") {
  if (!lndInfo()?.synced_to_chain) fail("LND is not synced yet.", "run: just signet-ln-up");
  const have = Number(lnd("walletbalance").confirmed_balance);
  if (have < CHANNEL_SATS + 15_000) fail(`LND has ${have} confirmed sats. The Loop node needs a channel of at least ${CHANNEL_SATS} sats.`, "fund it: just signet-ln-address");
  try { lnd("connect", LOOP); } catch { /* already connected */ }
  const r = lnd("openchannel", "--node_key", LOOP.split("@")[0], "--local_amt", String(CHANNEL_SATS), "--sat_per_vbyte", "2");
  console.log(`OK: channel opening, funding transaction ${r.funding_txid}. It is ready after 1 signet block (about 10 minutes).`);
  console.log("Check with: just signet-ln-status");
} else if (cmd === "invoice") {
  const sats = Number(arg);
  if (!Number.isInteger(sats) || sats < 1) fail("give an amount in sats. Example: just signet-ln-invoice 2000");
  console.log(lnd("addinvoice", "--amt", String(sats), "--memo", "Lab 3b: a real Lightning swap").payment_request);
} else if (cmd === "pay") {
  if (!/^lntbs[0-9a-z]+$/i.test(arg || "")) fail("give a signet invoice (it starts with lntbs).");
  const r = spawnSync("docker", ["exec", "signet-lnd", "lncli", "--network=signet", "payinvoice", "--force", "--fee_limit", "100", "--timeout", "120s", arg], { encoding: "utf8" });
  const line = (r.stdout + r.stderr).split("\n").filter((l) => /Payment status|Amount \+ fee|rpc error/.test(l)).pop();
  console.log(line || r.stderr.trim());
  process.exit(/SUCCEEDED/.test(r.stdout) ? 0 : 1);
} else if (cmd === "down") {
  compose(["stop"]);
  console.log("Stopped. The chain and the channel stay in Docker volumes.");
} else {
  fail("unknown command. Use: up, status, address, channel, invoice <sats>, pay <invoice>, down");
}
