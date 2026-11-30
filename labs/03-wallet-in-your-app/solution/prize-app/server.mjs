// Reference solution for Lab 3b: a prize app with its own Wavelength wallet.
//
// A player pastes a Lightning invoice for the prize, and the app pays it from its wallet.
// The server holds the wallet's key (a macaroon that can only check the balance and pay).
// The page never sees it. No npm packages.
//
// Run it with: just lab3b-solution   (it reads ../../.env.lab3b, written by just up-lab3b)
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.resolve(HERE, "../../.env.lab3b");
if (!process.env.WAVELENGTH_MACAROON) process.loadEnvFile(ENV_FILE);
const { WAVELENGTH_URL, WAVELENGTH_MACAROON } = process.env;
if (!WAVELENGTH_URL || !WAVELENGTH_MACAROON) {
  console.error("The wallet's address or key is missing. Run: just up-lab3b");
  process.exit(1);
}

const PORT = Number(process.env.PORT || 3004);
const PRIZE_SATS = 1000; // The server decides the prize, never the invoice.
const MAX_FEE_SATS = 10; // Refuse a payment whose fee could be higher.
const paidInvoices = new Set(); // One prize per invoice (by payment hash).

// Call the wallet's HTTP/JSON gateway. The macaroon travels only from this server to the wallet.
async function wallet(method, body = {}) {
  const res = await fetch(`${WAVELENGTH_URL}/v1/wallet/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", macaroon: WAVELENGTH_MACAROON },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || `the wallet answered HTTP ${res.status}`);
  return json;
}

async function claim(invoice) {
  if (typeof invoice !== "string") return { status: 400, error: "Paste a Lightning invoice." };
  invoice = invoice.trim().toLowerCase();
  if (!/^lntbs[0-9a-z]+$/.test(invoice) || invoice.length > 2000) {
    return { status: 400, error: "This is not a signet Lightning invoice (it starts with lntbs)." };
  }
  // 1. Prepare: the wallet reads the invoice and works out the fee. Nothing is paid yet.
  let quote;
  try {
    quote = await wallet("prepare-send", { invoice, max_fee_sat: MAX_FEE_SATS });
  } catch (error) {
    return { status: 400, error: `The wallet cannot pay this invoice: ${error.message}` };
  }
  const amount = Number(quote.amount_sat);
  const fee = Number(quote.expected_fee_sat);
  if (amount !== PRIZE_SATS) {
    return { status: 400, error: `The prize is ${PRIZE_SATS} sats. Make an invoice for exactly ${PRIZE_SATS} sats (this one asks for ${amount}).` };
  }
  if (!quote.fee_known || fee > MAX_FEE_SATS) {
    return { status: 400, error: `The fee would be over ${MAX_FEE_SATS} sats, so the prize is not paid.` };
  }
  if (paidInvoices.has(quote.payment_hash)) {
    return { status: 409, error: "This invoice already got its prize." };
  }
  // 2. Send: mark the invoice first, so two clicks at once cannot pay twice.
  paidInvoices.add(quote.payment_hash);
  try {
    const sent = await wallet("send", { send_intent_id: quote.send_intent_id });
    const entry = sent.entry || {};
    return {
      status: 200,
      ok: true,
      paid_sat: PRIZE_SATS,
      fee_sat: Number(entry.fee_sat || fee),
      payment_status: entry.status || "ENTRY_STATUS_PENDING",
      rail: quote.rail,
    };
  } catch (error) {
    paidInvoices.delete(quote.payment_hash); // Nothing left the wallet: the player may try again.
    return { status: 502, error: `The payment failed: ${error.message}` };
  }
}

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'";
const FILES = { "/": "index.html", "/app.js": "app.js", "/style.css": "style.css" };
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "Content-Type": type, "Content-Security-Policy": CSP, "Cache-Control": "no-store" });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (req.method === "GET" && url.pathname === "/api/prize") {
      const b = await wallet("balance");
      return send(res, 200, { prize_sat: PRIZE_SATS, pool_sat: Number(b.confirmed_sat) });
    }
    if (req.method === "POST" && url.pathname === "/api/claim") {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 10_000) return send(res, 413, { ok: false, error: "Too long." });
      }
      let invoice;
      try {
        ({ invoice } = JSON.parse(raw));
      } catch {
        return send(res, 400, { ok: false, error: "Send JSON: {\"invoice\": \"lntbs...\"}" });
      }
      const { status, ...result } = await claim(invoice);
      return send(res, status, status === 200 ? result : { ok: false, error: result.error });
    }
    if (req.method === "GET" && FILES[url.pathname]) {
      const file = FILES[url.pathname];
      return send(res, 200, await fs.readFile(path.join(HERE, "public", file)), TYPES[path.extname(file)]);
    }
    send(res, 404, "Not found", "text/plain");
  } catch (error) {
    send(res, 500, { ok: false, error: `Something went wrong: ${error.message}` });
  }
});

server.listen(PORT, "127.0.0.1", () => console.log(`Prize app running. Open http://localhost:${PORT}`));
