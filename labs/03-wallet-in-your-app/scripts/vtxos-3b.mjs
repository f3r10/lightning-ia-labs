// just lab3b-vtxos: show your coins inside Ark (VTXOs), and when each one expires.
import { isRunning, wavecliJson, info, WALLET, blocksToTime } from "./lab3b.mjs";

if (!isRunning(WALLET)) {
  console.log("FAIL: your Lab 3b wallet is not running.");
  console.log("  What to do: run  just up-lab3b");
  process.exit(1);
}

const now = info(WALLET);
const height = Number(now?.block_height || 0);
const server = now?.server_info || {};
const freeWindow = Number(server.free_refresh_window_blocks || 0);
const { vtxos = [] } = wavecliJson(WALLET, ["ark", "vtxos", "list", "--status", "live"]);
const { vtxos: moving = [] } = wavecliJson(WALLET, ["ark", "vtxos", "list", "--status", "forfeiting"]);
if (moving.length) {
  const sats = moving.reduce((s, v) => s + Number(v.amount_sat), 0);
  // The same thing happens for a refresh and for leaving Ark (a send to an address on the chain).
  const { activity } = wavecliJson(WALLET, ["activity"]);
  const leaving = (activity?.entries || []).some((e) => e.kind === "ENTRY_KIND_EXIT" && e.status === "ENTRY_STATUS_PENDING");
  console.log(leaving
    ? `Your wallet is moving ${sats} sats out of Ark, to an address on the chain: it gives up ${moving.length} VTXO(s) in a round.`
    : `Your wallet is refreshing ${sats} sats: it gives up ${moving.length} old VTXO(s) for new ones in a new round.`);
  const { rounds = [] } = wavecliJson(WALLET, ["ark", "rounds", "list"]);
  const open = rounds.find((r) => r.state !== "ROUND_STATE_CONFIRMED" && r.state !== "ROUND_STATE_FAILED");
  if (open?.commitment_txid) {
    console.log(`The round's transaction is ${open.commitment_txid}.`);
    console.log("It waits for the next signet block: often 10 to 20 minutes, sometimes more. Until then, these coins cannot be spent.");
    console.log(`  See it: https://mempool.space/signet/tx/${open.commitment_txid}`);
  } else {
    console.log("The round has not started yet. Until it closes and confirms in a block (often 10 to 30 minutes), these coins cannot be spent.");
  }
  console.log("");
}

console.log(`Signet is at block ${height}. A block comes about every 10 minutes.`);
if (vtxos.length === 0) {
  console.log(moving.length
    ? "You have no other VTXOs right now."
    : "You have no VTXOs yet. Get coins with  just lab3b-fund  and wait about 10 minutes.");
  process.exit(0);
}

console.log(`You have ${vtxos.length} VTXO(s), your coins inside Ark:`);
console.log("");
let total = 0;
for (const v of vtxos) {
  const left = Number(v.batch_expiry) - height;
  total += Number(v.amount_sat);
  const note = freeWindow && left <= freeWindow ? "  <- in the free refresh window: your wallet will renew it soon" : "";
  console.log(`  ${String(v.amount_sat).padStart(9)} sats  round ${v.round_id.slice(0, 8)}  expires at block ${v.batch_expiry}: in ${left} blocks (${blocksToTime(left)})${note}`);
}
console.log(`  ${String(total).padStart(9)} sats in total`);
console.log("");
console.log("What this means:");
console.log("  - A VTXO is one of your coins inside Ark. Many people's VTXOs share one transaction on the chain.");
console.log("  - Each round expires. Before that, your wallet must move your coins into a new round (\"refresh\").");
if (freeWindow) {
  console.log(`  - This operator refreshes for free in the last ${freeWindow} blocks (${blocksToTime(freeWindow)}) before expiry. Your wallet does it by itself, if it is running.`);
}
console.log("  - If your wallet stays off past the expiry, the operator can take what is left. Keep it running, or leave Ark first.");
console.log(`  - You can always leave without the operator ("unilateral exit"). It takes ${server.vtxo_exit_delay || "?"} blocks (${blocksToTime(Number(server.vtxo_exit_delay || 0))}) on signet.`);
