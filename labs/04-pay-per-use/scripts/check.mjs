// just check-lab4 [path]: tells you, in plain English, whether the L402 flow of Lab 4a works.
//
// It talks to aperture like a client, and pays from the customer node:
//   0. The menu (GET /api/menu) is free, and lists each item with its id and price.
//   1. An order without a token gets "402 Payment Required", with a macaroon and an invoice for
//      the price in aperture.yaml, which must be the price on the menu.
//   2. After paying, the same request with "Authorization: L402 <macaroon>:<preimage>" gets your
//      API's answer.
//   3. A wrong preimage is refused.
//   4. Your API cannot be reached without aperture: it has no port on this computer.
//   5. aperture holds no key that can spend (only invoice.macaroon), and its image is pinned.
// Each run pays one order (an espresso, 20 sats, by default) on regtest.
//
// "just check-lab4-gateway" runs the same checks on the gateway you build yourself in my-gateway/
// (the "Go further" step): aperture on 127.0.0.1:8082, in containers mygw-aperture and mygw-api.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LAB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GATEWAY = process.env.LAB4_TARGET === "gateway";
const APERTURE = GATEWAY ? "http://127.0.0.1:8082" : "http://127.0.0.1:8081";
const APERTURE_CONTAINER = GATEWAY ? "mygw-aperture" : "lab4-aperture";
const API_CONTAINER = GATEWAY ? "mygw-api" : "lab4-api";
const CONFIG = GATEWAY ? path.join(LAB, "my-gateway", "aperture.yaml") : path.join(LAB, "aperture", "aperture.yaml");
const PATH = process.argv[2] || "/api/order/espresso";
const CUSTOMER = "lnlabs-lnd-customer-1";
const SHOP = "lnlabs-lnd-shop-1";

let failed = 0;
const pass = (m) => console.log(`PASS  ${m}`);
const fail = (m, what) => { failed++; console.log(`FAIL  ${m}`); if (what) console.log(`      What to do: ${what}`); };
const stop = (m, what) => { fail(m, what); finish(); };
function finish() {
  console.log("");
  console.log(failed === 0
    ? (GATEWAY
      ? "RESULT: Your own gateway passed. Your API is paid per use with L402, and there is no way around the payment."
      : "RESULT: Lab 4a passed. Your API is paid per use with L402, and there is no way around the payment.")
    : `RESULT: ${failed} check(s) failed. Give each FAIL line and its "What to do" line to your agent.`);
  process.exit(failed === 0 ? 0 : 1);
}
const running = (c) => spawnSync("docker", ["inspect", "-f", "{{.State.Running}}", c], { encoding: "utf8" }).stdout.trim() === "true";
const lncli = (c, args) => JSON.parse(execFileSync("docker", ["exec", c, "lncli", "--network=regtest", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));

// The price of the service that aperture uses for PATH: like aperture, take the first service
// (in file order) whose pathregexp matches. Each service starts with "- name:".
function priceFor(p) {
  if (!fs.existsSync(CONFIG)) return 0;
  const yaml = fs.readFileSync(CONFIG, "utf8");
  const services = yaml.slice(yaml.indexOf("\nservices:")).split(/\n\s*-\s+name:/).slice(1);
  for (const s of services) {
    const regex = s.match(/^\s*pathregexp:\s*["']?(.+?)["']?\s*$/m)?.[1];
    if (!regex || new RegExp(regex).test(p)) return Number(s.match(/^\s*price:\s*(\d+)/m)?.[1] || 0);
  }
  return 0;
}
const price = priceFor(PATH);

async function get(p, headers = {}) {
  try {
    const res = await fetch(`${APERTURE}${p}`, { headers, signal: AbortSignal.timeout(15_000) });
    return { status: res.status, headers: res.headers, text: await res.text() };
  } catch (error) {
    return { status: 0, headers: new Headers(), text: error.cause?.code || error.message };
  }
}

// What runs.
for (const c of [CUSTOMER, SHOP]) if (!running(c)) stop(`the regtest node ${c} is not running.`, "run: just up, then: just up-lab4");
if (GATEWAY) {
  if (!fs.existsSync(CONFIG)) stop("there is no my-gateway/aperture.yaml.", "build your gateway with the Go further prompt, in labs/04-pay-per-use/my-gateway");
  if (!running(APERTURE_CONTAINER)) stop(`there is no running container named ${APERTURE_CONTAINER}.`, "start your gateway: cd labs/04-pay-per-use/my-gateway && docker compose up -d");
  if (!running(API_CONTAINER)) stop(`there is no running container named ${API_CONTAINER}.`, "your gateway's compose file must run your API in a container named mygw-api");
} else {
  if (!running(APERTURE_CONTAINER)) stop("aperture is not running.", "run: just up-lab4");
  if (!running(API_CONTAINER)) {
    stop("your API is not running behind aperture.", fs.existsSync(path.join(LAB, "my-api", "server.mjs"))
      ? "run: just lab4-api, and look at its log: docker logs lab4-api"
      : "build it with Prompt 1 in labs/04-pay-per-use/my-api, then run: just lab4-api");
  }
}
const health = await get("/api/health");
if (health.status === 200) pass("aperture answers, and your API's free path /api/health works through it.");
else if (health.status === 502 || health.status === 503) stop(`aperture cannot reach your API (HTTP ${health.status}).`, `look at your API's log: docker logs ${API_CONTAINER}. It must listen on PORT (3005) and HOST (0.0.0.0) from its environment, and aperture's "address" must point to it.`);
else stop(`GET /api/health through aperture at ${APERTURE} answered HTTP ${health.status || `nothing (${health.text})`}${health.status === 402 ? " (it asked for a payment)" : ""}.`, health.status === 0 ? `aperture must answer on ${APERTURE}.` : "your API needs a free GET /api/health that answers 200, as in Prompt 1, and aperture must let it through (authwhitelistpaths).");

// 0. The menu: free, and with prices an agent can trust.
const menuRes = await get("/api/menu");
let menu = null;
try { menu = JSON.parse(menuRes.text); } catch { /* not JSON */ }
const items = Array.isArray(menu?.items) ? menu.items : [];
if (menuRes.status !== 200) fail(`GET /api/menu answered HTTP ${menuRes.status}${menuRes.status === 402 ? " (it asked for a payment)" : ""}.`, "the menu must be free: your API answers GET /api/menu, and aperture lists it in authwhitelistpaths.");
else if (!items.length || !items.every((i) => typeof i.id === "string" && Number.isInteger(i.price_sats))) fail("GET /api/menu has no items with an id and a price_sats.", 'answer {"items": [{"id": "espresso", "name": "...", "price_sats": 20, ...}]}, as in Prompt 1.');
else pass(`The menu is free: ${items.map((i) => `${i.id} ${i.price_sats} sats`).join(", ")}.`);
const menuItem = items.find((i) => PATH === `/api/order/${i.id}`);

// 1. The challenge.
const first = await get(PATH);
const challenge = first.headers.get("www-authenticate") || "";
const m = challenge.match(/L402 macaroon="([^"]+)", invoice="([^"]+)"/);
if (first.status !== 402 || !m) {
  stop(`GET ${PATH} without a token answered HTTP ${first.status}, not 402 with an L402 challenge.`,
    first.status === 200 ? `aperture lets ${PATH} through for free. Check pathregexp and authwhitelistpaths in aperture/aperture.yaml.` : "does your API have this route? Run: just check-lab4 /api/order/your-item");
}
const [, macaroon, invoice] = m;
let decoded;
try {
  decoded = lncli(SHOP, ["decodepayreq", invoice]);
} catch {
  stop("the invoice in the 402 could not be decoded.", "run: just up-lab4 again");
}
if (Number(decoded.num_satoshis) === price) pass(`GET ${PATH} without a token: 402, with a macaroon and an invoice for ${price} sats from the shop node.`);
else fail(`The invoice asks for ${decoded.num_satoshis} sats, but aperture.yaml says ${price}.`, GATEWAY ? "restart your aperture after changing its config." : "restart aperture after changing its config: just up-lab4");
if (menuItem) {
  if (menuItem.price_sats === Number(decoded.num_satoshis)) pass(`The menu's price for ${menuItem.id} (${menuItem.price_sats} sats) is what the invoice asks.`);
  else fail(`The menu says ${menuItem.id} costs ${menuItem.price_sats} sats, but the invoice asks for ${decoded.num_satoshis}.`, "an agent decides from the menu: make the menu and aperture.yaml agree.");
}

// 2. Pay, then use the token.
let preimage;
try {
  const paid = lncli(CUSTOMER, ["payinvoice", "--force", "--json", invoice]);
  preimage = paid.payment_preimage || paid.preimage;
} catch (error) {
  stop(`the customer node could not pay the invoice: ${String(error.stderr || error.message).trim().split("\n").pop()}`, "check the channel with: just status");
}
const paid = await get(PATH, { Authorization: `L402 ${macaroon}:${preimage}` });
const compact = (text) => { try { return JSON.stringify(JSON.parse(text)); } catch { return text; } };
if (paid.status === 200 && paid.text.length > 0) pass(`After paying, the same request with the macaroon and the preimage got your API's answer: ${compact(paid.text).slice(0, 100)}`);
else fail(`After paying, the request answered HTTP ${paid.status}: ${paid.text.slice(0, 120)}`, `GET ${PATH} must answer 200 when aperture passes the request on.`);

// 3. A wrong preimage.
const wrong = preimage.slice(0, -1) + (preimage.endsWith("0") ? "1" : "0");
const bad = await get(PATH, { Authorization: `L402 ${macaroon}:${wrong}` });
if (bad.status === 402) pass("The same macaroon with a wrong preimage was refused (402, with a new invoice).");
else fail(`A wrong preimage answered HTTP ${bad.status}.`, "aperture must check the preimage. Do not add your own Authorization handling in front of it.");

// 4. No way around aperture.
const ports = spawnSync("docker", ["port", API_CONTAINER], { encoding: "utf8" }).stdout.trim();
if (ports) fail(`Your API has a port on this computer (${ports.replace(/\n/g, ", ")}): anyone could skip the payment.`, "do not publish the API's port in docker-compose.yml. aperture reaches it inside Docker.");
else pass("Your API has no port on this computer: the only way in is through aperture.");

// 5. aperture's keys: it must hold no macaroon but invoice.macaroon. An admin macaroon would let
//    anyone who breaks into aperture spend the node's coins.
const found = spawnSync("docker", ["exec", APERTURE_CONTAINER, "find", "/", "-xdev", "-name", "*.macaroon", "-type", "f"], { encoding: "utf8" });
const macaroons = (found.stdout || "").split("\n").filter(Boolean);
const mounted = JSON.parse(spawnSync("docker", ["inspect", "-f", "{{json .Mounts}}", APERTURE_CONTAINER], { encoding: "utf8" }).stdout || "[]");
for (const mnt of mounted) {
  const inMount = spawnSync("docker", ["exec", APERTURE_CONTAINER, "find", mnt.Destination, "-name", "*.macaroon", "-type", "f"], { encoding: "utf8" });
  macaroons.push(...(inMount.stdout || "").split("\n").filter(Boolean));
}
const others = [...new Set(macaroons)].filter((f) => path.basename(f) !== "invoice.macaroon");
const admin = others.find((f) => path.basename(f) === "admin.macaroon");
const shown = (admin ? [admin, ...others.filter((f) => f !== admin)] : others).slice(0, 3).join(", ");
if (others.length) {
  fail(`aperture can read ${others.length} other macaroon(s)${admin ? ", including admin.macaroon" : ""}: ${shown}${others.length > 3 ? ", ..." : ""}.`,
    "give aperture only tls.cert and invoice.macaroon. Never mount the whole LND folder: it holds admin.macaroon, which can spend the node's coins.");
} else if (!macaroons.length) fail("aperture holds no invoice.macaroon that we could find.", "aperture needs the shop node's invoice.macaroon in its macdir.");
else pass("aperture holds only invoice.macaroon: it can create invoices, but cannot spend.");

const image = spawnSync("docker", ["inspect", "-f", "{{.Config.Image}}", APERTURE_CONTAINER], { encoding: "utf8" }).stdout.trim();
if (/@sha256:[0-9a-f]{64}$/.test(image)) pass(`aperture's image is pinned by digest (${image.split("@")[0]}).`);
else fail(`aperture's image is "${image}", not pinned by digest.`, "use lightninglabs/aperture:v0.6.0@sha256:fe15525955df61af74ed6aab60f477e9282d777053a5ceff000c7f0c069d6057 so nobody can swap the image under the same name.");

finish();
