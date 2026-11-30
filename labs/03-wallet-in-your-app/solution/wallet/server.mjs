// Reference solution for Lab 3a: a static server for a wallet that runs in the browser.
// The server only serves files. It holds no key and no seed: the wallet lives in the page.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, "public");
// The Breez SDK web build: plain ES modules plus one .wasm file. No bundler needed.
const SDK = path.resolve(HERE, "../../node_modules/@breeztech/breez-sdk-spark/web");
// Only the English BIP39 wordlist: one file with no imports. The page makes the phrase itself.
const WORDLIST = path.resolve(HERE, "../../node_modules/@scure/bip39/wordlists/english.js");
const PORT = Number(process.env.PORT || 3003);
const HOST = "127.0.0.1";

// The page may load scripts only from this server, and talk only to the regtest Spark
// operators and Lightspark's Spark Service Provider. 'wasm-unsafe-eval' lets it compile the SDK.
const REGTEST_HOSTS = [
  "https://0.spark.lightspark.com",
  "https://spark-operator.breez.technology",
  "https://2.spark.flashnet.xyz",
  "https://api.lightspark.com",
];
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  `connect-src 'self' ${REGTEST_HOSTS.join(" ")}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
].join("; ");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json",
};

// Resolve a URL path inside a base folder, refusing anything that escapes it.
function inside(base, urlPath) {
  const file = path.resolve(base, "." + path.posix.normalize("/" + urlPath));
  return file.startsWith(base + path.sep) ? file : null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  // A QR code of an invoice, drawn on the server. Only regtest invoices, of a sane length.
  if (url.pathname === "/qr.svg") {
    const text = url.searchParams.get("text") || "";
    if (!/^lnbcrt[0-9a-z]+$/i.test(text) || text.length > 2000) {
      res.writeHead(400, { "Content-Type": "text/plain", "Content-Security-Policy": CSP });
      return res.end("Only a regtest Lightning invoice (lnbcrt...) can become a QR code.");
    }
    const svg = await QRCode.toString(`lightning:${text.toUpperCase()}`, { type: "svg", margin: 2 });
    res.writeHead(200, { "Content-Type": "image/svg+xml", "Content-Security-Policy": CSP, "Cache-Control": "no-store" });
    return res.end(svg);
  }
  let file;
  if (url.pathname === "/") file = path.join(PUBLIC, "index.html");
  else if (url.pathname === "/wordlist.js") file = WORDLIST;
  else if (url.pathname.startsWith("/sdk/")) file = inside(SDK, url.pathname.slice("/sdk".length));
  else file = inside(PUBLIC, url.pathname);
  try {
    if (!file) throw new Error("outside");
    const body = await fs.readFile(file);
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
      "Content-Security-Policy": CSP,
      "Cache-Control": "no-store",
    });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Wallet running. Open http://localhost:${PORT}`);
});
