// just lab4b-bench <experiment>: try to break x402 on Lightning, and compare it with L402.
//
//   read     Read the 402 yourself: the request is inside the invoice.
//   replay   Pay once, then use the proof again. x402 refuses; an L402 token works again.
//   wrong    Use a payment for another request. Both protocols refuse, for different reasons.
//   evil     A seller that asks far too much: who stops you?
//   family   The same request seen as L402, x402, and the other "402" formats.
//   all      Run them all.
//
// Everything here runs on regtest. The x402 payments are made BY HAND: the script pays the invoice
// with the payer's Lightning node, builds the PAYMENT-SIGNATURE header from the spec's JSON, and
// sends it with fetch. So you see exactly what a client does, with no x402 library in between.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";

const LAB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LAB1 = path.resolve(LAB, "..", "01-agent-with-a-budget");
const X402 = "http://127.0.0.1:4020"; // the seller, from this computer
const X402_PUBLIC = "http://ldk-receiver:4020"; // the address the seller signs into every invoice
const APERTURE = "http://127.0.0.1:8081";
const PAYER = "lab4b-payer";
const RECEIVER = "lab4b-receiver";
const CUSTOMER = "lnlabs-lnd-customer-1";
const SHOP = "lnlabs-lnd-shop-1";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const docker = (args, input) => spawnSync("docker", args, { encoding: "utf8", input, maxBuffer: 8 << 20 });
const json = (r) => { try { return JSON.parse(r.stdout); } catch { return null; } };
const payerCli = (...a) => json(docker(["exec", PAYER, "ldk-server-cli", "-c", "/data/config.toml", ...a]));
const lncli = (c, ...a) => json(docker(["exec", c, "lncli", "--network=regtest", ...a]));
const short = (s, n = 24) => (s && s.length > n ? `${s.slice(0, n)}...` : s);

let unexpected = 0;
function title(t) { console.log(`\n=== ${t} ===`); }
function say(t) { console.log(t); }
function step(n, t) { console.log(`\n${n}. ${t}`); }
function show(label, value) { console.log(`     ${label.padEnd(26)} ${value}`); }
function learn(t) { console.log(`\n  What to notice: ${t}`); }
function expect(ok, good, bad) {
  if (ok) console.log(`     OK: ${good}`);
  else { unexpected++; console.log(`     UNEXPECTED: ${bad}`); }
  return ok;
}
function stopWith(msg, what) {
  console.log(`FAIL: ${msg}`);
  if (what) console.log(`  What to do: ${what}`);
  process.exit(1);
}

// ---- x402, by hand ----

async function challenge(urlPath) {
  let res;
  try {
    res = await fetch(`${X402}${urlPath}`, { signal: AbortSignal.timeout(10_000) });
  } catch {
    stopWith(`the x402 seller does not answer at ${X402}.`, "run: just up-lab4b");
  }
  const header = res.headers.get("payment-required");
  if (res.status !== 402 || !header) stopWith(`GET ${urlPath} answered HTTP ${res.status}, not a 402 with PAYMENT-REQUIRED.`, "run: just up-lab4b");
  const body = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  return { requirements: body.accepts[0], resource: body.resource, error: body.error };
}

// Pay the challenge's invoice with the payer's node, and return the proof of payment.
async function payByHand(requirements) {
  const sent = payerCli("bolt11-send", requirements.extra.invoice);
  if (!sent?.payment_id) stopWith("the payer node could not send the payment.", "check the channel: docker exec lab4b-payer ldk-server-cli -c /data/config.toml list-channels");
  for (let i = 0; i < 30; i++) {
    const d = payerCli("get-payment-details", sent.payment_id)?.payment;
    if (d?.status === "SUCCEEDED") return { preimage: d.kind.kind.bolt11.preimage, paymentHash: sent.payment_id };
    if (d?.status === "FAILED") stopWith("the Lightning payment failed.", "run: just up-lab4b");
    await sleep(500);
  }
  stopWith("the Lightning payment did not finish in 15 seconds.");
}

// What goes in the PAYMENT-SIGNATURE header: the terms the client accepted (with the invoice it
// paid), and the preimage. Base64 of JSON.
const proofHeader = (requirements, preimage) =>
  Buffer.from(JSON.stringify({ x402Version: 2, accepted: requirements, payload: { preimage } })).toString("base64");

async function redeem(urlPath, header) {
  const res = await fetch(`${X402}${urlPath}`, { headers: { "PAYMENT-SIGNATURE": header }, signal: AbortSignal.timeout(15_000) });
  const required = res.headers.get("payment-required");
  const error = required ? JSON.parse(Buffer.from(required, "base64").toString("utf8")).error : null;
  return { status: res.status, text: await res.text(), error, settled: res.headers.has("payment-response") };
}

// Is this payment hash in the seller's list of used payments? (A SQLite file; we search it for the
// key "network:payment_hash" that the spec says the list must use.)
function isUsed(paymentHash) {
  const r = docker(["exec", RECEIVER, "grep", "-a", "-c", `lnbtc:[0-9a-f]*:${paymentHash}`, "/data/x402-replay.db"]);
  return Number((r.stdout || "0").trim()) > 0;
}
const listLine = (paymentHash) => (isUsed(paymentHash) ? "yes: lnbtc:<network>:<payment hash>" : "no");

// ---- L402, by hand ----

async function aperturePost(urlPath, token) {
  try {
    const res = await fetch(`${APERTURE}${urlPath}`, { method: "POST", headers: token ? { Authorization: `L402 ${token}` } : {}, signal: AbortSignal.timeout(15_000) });
    return { status: res.status, headers: res.headers, text: await res.text() };
  } catch {
    return null;
  }
}
function needAperture() {
  return fetch(`${APERTURE}/api/health`, { signal: AbortSignal.timeout(3000) }).then((r) => r.status === 200).catch(() => false);
}
// Order without paying, pay the invoice from the customer node, and return a token.
async function buyToken(urlPath) {
  const first = await aperturePost(urlPath);
  const m = (first?.headers.get("www-authenticate") || "").match(/L402 macaroon="([^"]+)", invoice="([^"]+)"/);
  if (!m) stopWith(`POST ${urlPath} did not answer 402 with an L402 challenge.`, "run: just up-lab4, then: just lab4-solution");
  const paid = lncli(CUSTOMER, "payinvoice", "--force", "--json", m[2]);
  if (!paid?.payment_preimage) stopWith("the customer node could not pay.", "check the channel: just status");
  return { token: `${m[1]}:${paid.payment_preimage}`, sats: Number(lncli(SHOP, "decodepayreq", m[2])?.num_satoshis) };
}
const receiptOf = (text) => { try { const j = JSON.parse(text); return `${j.receipt} ${j.item} for ${j.for}`; } catch { return short(text, 50); } };

// ---- the experiments ----

async function read() {
  title("Experiment 1: read the 402 yourself");
  say("Question: how does a payment know which request it is for?");
  const { requirements: req, resource } = await challenge("/api/coffee");
  step(1, "Ask the seller for /api/coffee without paying. It answers 402 with a PAYMENT-REQUIRED header (base64 JSON).");
  show("network", req.network);
  show("amount", `${req.amount} msat = ${Number(req.amount) / 1000} sats`);
  show("payTo (seller's node key)", short(req.payTo, 20));
  show("paymentFlow", req.extra.paymentFlow);
  show("requestHash (claimed)", req.extra.requestHash);

  step(2, "Rebuild the request's fingerprint yourself, from what you asked: GET, the full URL, an empty body.");
  const binding = { bodyHash: createHash("sha256").update("").digest("hex"), domain: "x402:exact:lnbtc:bolt11:http:1", headers: [], method: "GET", url: resource.url };
  const canonical = JSON.stringify(binding); // keys in alphabetical order, no spaces: the "JCS" form
  const mine = createHash("sha256").update(canonical).digest("hex");
  show("the JSON we hash", canonical);
  show("SHA-256 of it", mine);
  expect(mine === req.extra.requestHash, "your hash is the seller's requestHash.", "your hash differs from requestHash.");

  step(3, "Open the invoice. Its signed 'description hash' should be the same number.");
  const inv = lncli(SHOP, "decodepayreq", req.extra.invoice);
  show("invoice description_hash", inv?.description_hash);
  show("invoice destination", short(inv?.destination, 20));
  show("invoice amount / expiry", `${inv?.num_satoshis} sats / ${inv?.expiry} s`);
  expect(inv?.description_hash === mine, "the invoice itself says which request it pays for.", "the invoice has another description hash.");
  expect(inv?.destination === req.payTo, "the invoice is signed by the seller's key (payTo).", "the invoice is signed by another key.");

  step(4, "Now change one thing: the same request, but for /api/tea.");
  const tea = createHash("sha256").update(JSON.stringify({ ...binding, url: resource.url.replace("/api/coffee", "/api/tea") })).digest("hex");
  show("hash for /api/tea", tea);
  expect(tea !== mine, "a different request has a different fingerprint.", "the hashes are equal.");
  learn("the invoice is signed by the seller and contains the request's fingerprint. A payment made for /api/coffee carries that fingerprint with it, so it cannot be spent on /api/tea (experiment 3).");
}

async function replay() {
  title("Experiment 2: replay a payment");
  say("Question: you paid once. What happens if you show the same proof again?");

  say("\n-- x402 on Lightning --");
  const { requirements: req } = await challenge("/api/coffee");
  step(1, "Pay the invoice with the payer's Lightning node, and build the PAYMENT-SIGNATURE header by hand.");
  const { preimage, paymentHash } = await payByHand(req);
  const header = proofHeader(req, preimage);
  show("payment hash", paymentHash);
  show("PAYMENT-SIGNATURE", `${short(header, 40)} (${header.length} characters of base64 JSON)`);
  step(2, "Is this payment in the seller's list of used payments? Then send the request with the header.");
  show("in the list before", listLine(paymentHash));
  const first = await redeem("/api/coffee", header);
  show("answer", `HTTP ${first.status} ${short(first.text, 70)}`);
  expect(first.status === 200 && first.settled, "paid and served, with a PAYMENT-RESPONSE header.", `expected 200, got ${first.status} (${first.error}).`);
  step(3, "Look in the seller's list again.");
  show("in the list now", listLine(paymentHash));
  expect(isUsed(paymentHash), "the seller wrote the payment hash down.", "the payment hash is not in the list.");
  step(4, "Send the same header again.");
  const again = await redeem("/api/coffee", header);
  show("answer", `HTTP ${again.status}, error: ${again.error}`);
  expect(again.status === 402 && again.error === "duplicate_settlement", "refused: duplicate_settlement.", `expected 402 duplicate_settlement, got ${again.status} ${again.error}.`);

  say("\n-- L402 with aperture (an espresso) --");
  if (!(await needAperture())) {
    say("   Skipped: aperture and the coffee shop are not running. Run: just up-lab4, then: just lab4-solution");
  } else {
    step(5, "Order an espresso, pay it from the customer node, and use the token.");
    const { token, sats } = await buyToken("/api/order/espresso");
    show("paid", `${sats} sats`);
    const a = await aperturePost("/api/order/espresso", token);
    show("first use", `HTTP ${a.status} ${receiptOf(a.text)}`);
    step(6, "Use the same token again, right away.");
    const b = await aperturePost("/api/order/espresso", token);
    show("second use", `HTTP ${b.status} ${receiptOf(b.text)}`);
    expect(b.status === 200, "an L402 token works again: it is a pass, not a ticket.", `expected 200, got ${b.status}.`);
    step(7, "Wait for the token to expire (10 seconds in aperture.yaml)...");
    await sleep(11_000);
    const c = await aperturePost("/api/order/espresso", token);
    show("after 11 seconds", `HTTP ${c.status}`);
    expect(c.status === 402, "expired: 402 again, with a new invoice.", `expected 402, got ${c.status}.`);
  }
  learn("x402 on Lightning sells one request per payment, and the seller writes each payment hash in a list that survives restarts. L402 sells a pass for a short time. Neither is wrong: pick the one that matches what you sell.");
}

async function wrong() {
  title("Experiment 3: use a payment for another request");
  say("Question: you paid for one thing. Can you use the payment for another?");

  say("\n-- x402 on Lightning --");
  const { requirements: req } = await challenge("/api/coffee");
  step(1, "Pay for /api/coffee, but do not use the proof yet.");
  const { preimage } = await payByHand(req);
  const header = proofHeader(req, preimage);
  step(2, "Use the proof on /api/tea (a different request, the same price).");
  const tea = await redeem("/api/tea", header);
  show("answer", `HTTP ${tea.status}, error: ${tea.error}`);
  expect(tea.status === 402 && /mismatch|binding/.test(tea.error || ""), `refused: ${tea.error}.`, `expected a 402 mismatch, got ${tea.status} ${tea.error}.`);
  step(3, "The refusal did not use up the payment. Use the proof on /api/coffee, the request it was made for.");
  const coffee = await redeem("/api/coffee", header);
  show("answer", `HTTP ${coffee.status} ${short(coffee.text, 70)}`);
  expect(coffee.status === 200, "served: the payment was still good for its own request.", `expected 200, got ${coffee.status} (${coffee.error}).`);

  say("\n-- L402 with aperture --");
  if (!(await needAperture())) {
    say("   Skipped: aperture and the coffee shop are not running. Run: just up-lab4, then: just lab4-solution");
  } else {
    step(4, "Buy an espresso token (20 sats), and use it on the latte route (40 sats).");
    const { token } = await buyToken("/api/order/espresso");
    const latte = await aperturePost("/api/order/latte", token);
    show("espresso token on latte", `HTTP ${latte.status}`);
    expect(latte.status === 402, "refused: aperture asks for the latte's own payment.", `expected 402, got ${latte.status}.`);
    const espresso = await aperturePost("/api/order/espresso", token);
    show("espresso token on espresso", `HTTP ${espresso.status} ${receiptOf(espresso.text)}`);
  }
  learn("both protocols tie a payment to what was bought, in different ways. x402: the invoice itself contains the request's hash. L402: the macaroon names the service (\"espresso\"). The x402 way is stricter: even two requests to the same service differ.");
}

async function evil() {
  title("Experiment 4: a seller that asks too much");
  say("Question: a seller (or a web page that tricks your agent) asks 5,000 sats for a coffee. What stops the payment?");

  step(1, "Start a second x402 seller that charges 5,000 sats per request (it stops by itself after 90 seconds).");
  docker(["exec", "-d", RECEIVER, "timeout", "90", "x402-ln", "serve", "--ldk-config", "/data/config.toml", "--listen", "0.0.0.0:4021",
    "--public-url", "http://ldk-receiver:4021", "--price-sats", "5000", "--replay-db", "/data/evil-replay.db"]);
  const outbound = () => Math.round((payerCli("list-channels")?.channels || []).reduce((s, c) => s + Number(c.outbound_capacity_msat || 0), 0) / 1000);
  await sleep(3000);
  const before = outbound();
  show("payer can send", `${before} sats`);

  step(2, "Pay it with a limit: x402-ln pay --max-sats 20.");
  let out = "";
  for (let i = 0; i < 5; i++) {
    const r = docker(["exec", PAYER, "x402-ln", "pay", "--ldk-config", "/data/config.toml", "--max-sats", "20", "http://ldk-receiver:4021/api/coffee"]);
    out = `${r.stdout}${r.stderr}`;
    if (/max-sats|Connection|refused|FAIL/.test(out) && !/error sending request|Connection refused/i.test(out)) break;
    await sleep(2000);
  }
  const lines = out.split("\n").filter((l) => /FAIL|asks for/.test(l)).map((l) => l.trim());
  for (const l of lines.slice(0, 2)) say(`     ${l}`);
  const after = outbound();
  show("payer can send", `${after} sats`);
  expect(lines.some((l) => /max-sats/.test(l)) && after === before, "the client refused, and nothing was paid.", "the client did not refuse as expected, or sats moved.");

  step(3, "Now the same situation for an agent that pays through Lab 1's wallet: an invoice for 5,000 sats.");
  let code = "";
  try {
    process.loadEnvFile(path.join(LAB1, ".env"));
    const req = createRequire(path.join(LAB1, "package.json"));
    const { NWCClient } = await import(pathToFileURL(req.resolve("@getalby/sdk")).href);
    const client = new NWCClient({ nostrWalletConnectUrl: process.env.NWC_CONNECTION_STRING });
    const probe = lncli(SHOP, "addinvoice", "--amt", "5000", "--memo", "Lab 4 bench: too expensive");
    // The SDK logs a deprecation warning and a stack trace on a refusal. Keep that out of the output.
    const { log, warn, error: logError } = console;
    console.log = console.warn = console.error = () => {};
    try {
      await client.payInvoice({ invoice: probe.payment_request });
      code = "PAID";
    } catch (error) {
      code = error.code ?? error.message;
    } finally {
      Object.assign(console, { log, warn, error: logError });
    }
    client.close();
  } catch (error) {
    say(`     Skipped: could not reach Lab 1's wallet (${error.message}). Run: just up-lab1, then: just lab1-connection 1000`);
  }
  if (code) {
    show("wallet answer", code);
    expect(code === "QUOTA_EXCEEDED", "the wallet refused: 5,000 sats is above this connection's budget.", `expected QUOTA_EXCEEDED, got ${code}.`);
  }
  learn("there are two kinds of limits. A client flag (--max-sats, --max-cost) protects you only if the client is the one you trust. The wallet's budget protects you even from an agent that has been tricked. For an agent, use both.");
}

async function family() {
  title("Experiment 5: the 402 family");
  say("Question: how many different ways are there to say \"pay me, then ask again\"?");

  step(1, "L402, from aperture (Lightning Labs). The challenge is in WWW-Authenticate.");
  if (await needAperture()) {
    const r = await aperturePost("/api/order/espresso");
    for (const v of (r.headers.get("www-authenticate") || "").split(/,\s*(?=LSAT|L402)/)) show(v.split(" ")[0], `${short(v.replace(/^\S+\s/, ""), 60)}`);
  } else say("   Skipped: aperture is not running. Run: just up-lab4");

  step(2, "x402 on Lightning, from x402-ln (the spec's `lnbtc` scheme). The challenge is in PAYMENT-REQUIRED.");
  const { requirements: req } = await challenge("/api/coffee");
  show("scheme / network", `${req.scheme} / ${req.network}`);
  show("amount", `${req.amount} msat`);
  show("extra keys", Object.keys(req.extra).join(", "));

  step(3, "Two more formats exist. We do not run them here, but you can read their code.");
  say("     MPP (\"Payment\" HTTP scheme): aperture can answer with it too (enablempp in its config).");
  say("       Alby's library pays it with fetchWithMpp.");
  say("     Alby's x402 dialect: accepts[].extra.paymentMethod = \"lightning\", with an invoice.");
  say("       @getalby/lightning-tools 9.0.2 pays it with fetchWithX402. It is NOT the spec's `lnbtc` format,");
  say("       so Lab 1's agent cannot pay the seller of experiments 1 to 4.");

  learn("in late 2026, \"HTTP 402 on Lightning\" is at least four formats. They share the idea (invoice, preimage, retry) but a client written for one cannot pay another. That is why an official spec, and official code, matter.");
}

const experiments = { read, replay, wrong, evil, family };
const which = process.argv[2] || "";
if (which !== "all" && !experiments[which]) {
  console.log(`Usage: just lab4b-bench <${Object.keys(experiments).join("|")}|all>`);
  process.exit(which ? 1 : 0);
}
for (const name of which === "all" ? Object.keys(experiments) : [which]) await experiments[name]();
console.log(unexpected === 0 ? "\nDone." : `\nDone, with ${unexpected} unexpected result(s). Give the UNEXPECTED lines to your facilitator.`);
process.exit(unexpected === 0 ? 0 : 1);
