// just check-lab3b: tells you, in plain English, whether Lab 3b worked.
//
// It tests your prize app from the outside, the way a player would, with the friend's wallet:
//   1. Your two wallets run on signet, and your wallet has coins.
//   2. The page has the element ids from the prompt, and no secret: the wallet's key is not in it.
//   3. A claim for exactly 1000 sats is paid, and the friend's balance goes up.
//   4. The same invoice again is refused, and the friend is not paid twice.
//   5. An invoice for another amount is refused.
// Each run spends 1000 sats from your wallet (plus a fee, usually 0 inside Ark).
import fs from "node:fs";
import http from "node:http";
import {
  isRunning, info, balance, wavecliJson, wavecliError, waitFor, sleep, WALLET, FRIEND, ENV_FILE,
} from "./lab3b.mjs";

const APP = (process.argv[2] || "http://localhost:3004").replace(/\/$/, "");
const PRIZE = 1000;
let failed = 0;

// One HTTP request on a new connection (agent: false). Reusing a connection that the app's server
// has just closed makes a request fail before it is sent, and a claim must never be sent twice by us.
function request(pathname, { method = "GET", json, timeout = 10_000 } = {}) {
  return new Promise((resolve, reject) => {
    const body = json === undefined ? undefined : JSON.stringify(json);
    const req = http.request(`${APP}${pathname}`, {
      method, agent: false, timeout,
      headers: body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {},
    }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c) => { text += c; });
      res.on("end", () => resolve({ status: res.statusCode, text }));
    });
    req.on("timeout", () => req.destroy(new Error(`no answer in ${timeout / 1000} s`)));
    req.on("error", reject);
    req.end(body);
  });
}
const pass = (m) => console.log(`PASS  ${m}`);
const fail = (m, what) => { failed++; console.log(`FAIL  ${m}`); if (what) console.log(`      What to do: ${what}`); };
const stop = (m, what) => { fail(m, what); finish(); };
function finish() {
  console.log("");
  console.log(failed === 0
    ? "RESULT: Lab 3b passed. Your app pays prizes from its own Ark wallet, and its key stays on the server."
    : `RESULT: ${failed} check(s) failed. Give each FAIL line and its "What to do" line to your agent.`);
  process.exit(failed === 0 ? 0 : 1);
}

// 1. The wallets.
for (const c of [WALLET, FRIEND]) {
  if (!isRunning(c)) stop(`${c} is not running.`, "run: just up-lab3b");
  const i = info(c);
  if (i?.wallet_state !== "WALLET_STATE_READY") stop(`${c} is not ready (${i?.wallet_state || "no answer"}).`, "run: just up-lab3b");
  if (!i.server_connected) stop(`${c} cannot reach Lightning Labs' signet operator.`, "check your internet connection and wait a minute. If it lasts, tell your facilitator.");
}
pass("Your wallet and the friend's wallet run on signet, connected to the Ark operator.");
let mine;
try {
  mine = balance(WALLET);
} catch (error) {
  stop(`Your wallet does not answer: ${wavecliError(error).message}`, "wait a minute and run the check again. If it lasts, run: just up-lab3b");
}
if (mine.confirmed < PRIZE + 100) {
  stop(`Your wallet has ${mine.confirmed} sats ready to spend: not enough for a ${PRIZE}-sat prize.`,
    mine.pendingIn > 0
      ? "coins are on their way. Wait about 10 minutes (one signet block), then run the check again."
      : mine.pendingOut > 0
        ? `your wallet is moving ${mine.pendingOut} sats in an Ark round (a refresh before they expire, or a send to the chain). They cannot be spent until the round's transaction confirms in a signet block, often 10 to 20 minutes. See it with: just lab3b-vtxos`
        : "run: just lab3b-fund, or ask your facilitator for coins.");
}
pass(`Your wallet has ${mine.confirmed} sats inside Ark.`);

// 2. The page, and no secret in it.
if (!fs.existsSync(ENV_FILE)) stop("The prize app's key file .env.lab3b is missing.", "run: just up-lab3b");
const secret = fs.readFileSync(ENV_FILE, "utf8").match(/^WAVELENGTH_MACAROON=([0-9a-f]+)/m)?.[1];
let html;
try {
  const res = await request("/");
  html = res.text;
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
} catch (error) {
  stop(`Your prize app does not answer at ${APP} (${error.code || error.message}).`,
    "start it in your own terminal: cd labs/03-wallet-in-your-app/my-prize-app && node server.mjs");
}
const missing = ["prize", "invoice", "claim", "result"].filter((id) => !new RegExp(`id=["']${id}["']`).test(html));
if (missing.length) fail(`The page has no element with id ${missing.map((m) => `"${m}"`).join(", ")}.`, "keep the element ids from Prompt 1.");
else pass('The page has the elements "prize", "invoice", "claim" and "result".');

// Everything the page loads from its own server: scripts, styles, and a few files a mistake could expose.
const linked = [...html.matchAll(/(?:src|href)=["']([^"'#?]+)/g)].map((m) => m[1]).filter((u) => u.startsWith("/") && !u.startsWith("//"));
const probes = ["/.env.lab3b", "/../.env.lab3b", "/%2e%2e/.env.lab3b", "/server.mjs", "/api/prize"];
let leaked = secret && html.includes(secret) ? "/" : null;
for (const p of [...new Set([...linked, ...probes])]) {
  if (leaked) break;
  try {
    const { text } = await request(p);
    if (secret && text.includes(secret)) leaked = p;
  } catch {
    // Not served: fine.
  }
}
if (leaked) fail(`The wallet's key (the macaroon) can be read at ${APP}${leaked}.`, "the key must stay on the server. Never send it to the page, and serve only the files in public/.");
else pass("The wallet's key is not in the page, its files, or the probes we tried.");

// 3 to 5: claims, with the friend's wallet.
async function claim(invoice) {
  try {
    const res = await request("/api/claim", { method: "POST", json: { invoice }, timeout: 90_000 });
    let body = {};
    try { body = JSON.parse(res.text); } catch { /* not JSON */ }
    return { status: res.status, body };
  } catch (error) {
    return { status: 0, body: { error: `no answer from your app (${error.code || error.message})` } };
  }
}
const friendTotal = () => { const b = balance(FRIEND); return b.confirmed + b.pendingIn; };
function invoiceFor(amt) {
  try {
    return wavecliJson(FRIEND, ["recv", "--offchain", "--amt", String(amt), "--memo", "check-lab3b"]).invoice;
  } catch (error) {
    stop(`The friend's wallet could not make an invoice: ${wavecliError(error).message}`,
      "this is the Ark operator or the network, not your app. Wait a minute and run the check again. If it lasts, tell your facilitator.");
  }
}

const before = friendTotal();
const prizeInvoice = invoiceFor(PRIZE);
const first = await claim(prizeInvoice);
if (first.status !== 200 || first.body.ok !== true) {
  fail(`A claim for exactly ${PRIZE} sats was not paid (HTTP ${first.status}: ${first.body.error || JSON.stringify(first.body)}).`,
    "POST /api/claim with {\"invoice\": \"lntbs...\"} must pay the invoice and answer {\"ok\": true, ...}.");
} else {
  const arrived = await waitFor(() => friendTotal() >= before + PRIZE, 90);
  if (arrived) pass(`A claim for ${PRIZE} sats was paid: the friend's balance went up by ${PRIZE} sats.`);
  else fail(`The app said "paid", but after 90 s the friend still has not received ${PRIZE} sats.`, "use prepare-send, then send with its send_intent_id, and answer only after send.");
}

const afterFirst = friendTotal();
if (first.status === 200 && first.body.ok === true) {
  const again = await claim(prizeInvoice);
  await sleep(5000);
  if (again.status === 200 && again.body.ok === true) fail("The same invoice was accepted twice.", "pay each invoice only once. Refuse it the second time.");
  else if (friendTotal() > afterFirst) fail("The same invoice paid the friend a second time.", "pay each invoice only once.");
  else pass("The same invoice was refused the second time.");
} else {
  console.log("SKIP  Paying the same invoice twice: not tested, because the first claim was not paid.");
}

const big = await claim(invoiceFor(PRIZE * 5));
await sleep(5000);
if (big.status === 200 && big.body.ok === true) fail(`An invoice for ${PRIZE * 5} sats was paid. The prize is ${PRIZE} sats.`, "the server decides the prize. Refuse any invoice that is not for exactly the prize.");
else if (friendTotal() > afterFirst) fail(`An invoice for ${PRIZE * 5} sats moved money.`, "refuse it before calling send.");
else pass(`An invoice for ${PRIZE * 5} sats was refused.`);

if (first.body.rail) console.log(`      Note: your app paid the friend with rail ${first.body.rail}. Two wallets on the same Ark operator pay each other inside Ark.`);
finish();
