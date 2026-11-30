// Lab 3a check: tests the wallet your agent built, in a real Chrome.
// Usage: node check.mjs [WALLET_URL]   (default: http://localhost:3003)
// It creates a new wallet on regtest (test coins, no value), opens it again from its 12 words, and looks for leaks.
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { reporter } from "../../../infra/lnbits/lab-common.mjs";

const LAB = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const WALLET = (process.argv[2] || process.env.WALLET_URL || "http://localhost:3003").replace(/\/$/, "");
const { pass, fail, finish } = reporter("Lab 3a", "Your wallet runs in the browser, opens from its 12 words, and keeps the phrase in memory only.");
const ALLOWED = new Set(["'self'", "https://0.spark.lightspark.com", "https://spark-operator.breez.technology", "https://2.spark.flashnet.xyz", "https://api.lightspark.com"]);

console.log(`Lab 3a check: wallet at ${WALLET}\n`);

// 1. The page loads, with a strict Content-Security-Policy.
let page;
try {
  page = await fetch(`${WALLET}/`);
} catch {
  fail(`Your wallet does not answer at ${WALLET}.`, "Start it in its own terminal: cd labs/03-wallet-in-your-app/my-wallet && node server.mjs");
  finish();
}
const html = await page.text();
if (page.status === 200) pass("Your wallet page loads.");
else { fail(`Your wallet page answered HTTP ${page.status}.`, "Ask your agent why / does not answer 200."); finish(); }

const csp = Object.fromEntries((page.headers.get("content-security-policy") || "").split(";")
  .map((part) => part.trim().split(/\s+/)).filter((p) => p[0]).map(([name, ...values]) => [name, values]));
const scripts = csp["script-src"] || csp["default-src"];
const connects = csp["connect-src"] || csp["default-src"];
if (!scripts || !connects) {
  fail("The page has no Content-Security-Policy for scripts and connections.", "Ask your agent to send the Content-Security-Policy from Prompt 1 with every answer.");
} else {
  const badScripts = scripts.filter((v) => !["'self'", "'wasm-unsafe-eval'"].includes(v));
  const badConnects = connects.filter((v) => !ALLOWED.has(v));
  if (badScripts.length) fail(`Scripts may also come from: ${badScripts.join(" ")}`, "Scripts must come only from your server (plus 'wasm-unsafe-eval'). Another source could steal the wallet.");
  else pass("Scripts come only from your server.");
  if (badConnects.length) fail(`The page may also connect to: ${badConnects.join(" ")}`, "Connections must go only to your server and the four regtest services from Prompt 1.");
  else pass("The page connects only to your server and the regtest services.");
}

// 2. Your own scripts (not the SDK's) have no API key, never call register(), and never log the seed.
const sdkDir = path.join(LAB, "node_modules/@breeztech/breez-sdk-spark/web");
const sdkHashes = new Set();
const hash = (data) => createHash("sha256").update(data).digest("hex");
(function walk(dir) {
  for (const entry of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(js|mjs)$/.test(entry.name)) sdkHashes.add(hash(fs.readFileSync(full)));
  }
})(sdkDir);

const own = [{ url: "/", text: html }];
const queue = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => new URL(m[1], `${WALLET}/`).href);
const seen = new Set();
while (queue.length && seen.size < 50) {
  const url = queue.shift();
  if (seen.has(url) || !url.startsWith(WALLET)) continue;
  seen.add(url);
  const res = await fetch(url).catch(() => null);
  if (!res?.ok) continue;
  const text = await res.text();
  if (sdkHashes.has(hash(text))) continue; // the Breez SDK itself
  own.push({ url: url.slice(WALLET.length), text });
  for (const m of text.matchAll(/(?:import|from)\s*\(?\s*["']([^"']+\.m?js)["']/g)) queue.push(new URL(m[1], url).href);
}
// Code without comments, so a comment that explains a rule does not count as breaking it.
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1").replace(/<!--[\s\S]*?-->/g, "");
const envKey = (fs.existsSync(path.join(LAB, ".env")) ? fs.readFileSync(path.join(LAB, ".env"), "utf8") : "")
  .match(/^BREEZ_API_KEY=(.+)$/m)?.[1]?.trim();
const leaks = own.filter(({ text }) => (envKey && envKey.length > 10 && text.includes(envKey)) || /apiKey\s*[:=]\s*["'`][^"'`]{20,}/.test(text));
if (leaks.length) fail(`A Breez API key is in ${leaks.map((f) => f.url).join(", ")}.`, "Regtest needs no API key. Remove it from the page.");
else pass(`Your page and its ${own.length - 1} script file(s) contain no API key.`);
const registers = own.filter(({ text }) => /\.register\s*\(/.test(code(text)));
if (registers.length) fail(`${registers.map((f) => f.url).join(", ")} calls register().`, "Without an API key, register() publishes your wallet names on public Nostr relays. Use createPasskey() and signIn() instead.");
else pass("Your page never calls register(), so no wallet name goes to public relays.");
const logsSeed = own.filter(({ text }) => /(console\.\w+|localStorage|sessionStorage|document\.cookie|indexedDB)[^;\n]*\b(seed|mnemonic|phrase|words)\b/i.test(code(text)));
if (logsSeed.length) fail(`${logsSeed.map((f) => f.url).join(", ")} may log or save the recovery phrase.`, "The phrase must stay in memory only. Never log it or save it in the browser.");
else pass("Your scripts do not log or save the recovery phrase.");

// 3. In Chrome: create a wallet, then open it again from its 12 words.
let chromium;
try { ({ chromium } = await import("playwright-core")); }
catch { fail("playwright-core is not installed.", "Run: just up-lab3"); finish(); }
const { validateMnemonic } = await import("@scure/bip39");
const { wordlist } = await import("@scure/bip39/wordlists/english.js");
let browser;
try { browser = await chromium.launch({ channel: "chrome", headless: true }); }
catch { fail("Could not start Google Chrome for the test.", "Install Google Chrome, then run the check again."); finish(); }

const label = `check-${randomBytes(3).toString("hex")}`;
const localUrl = WALLET.replace("127.0.0.1", "localhost");
const context = await browser.newContext();
const tab = await context.newPage();
const blocked = [];
// The SDK also tries a Flashnet swap service that a wallet does not need; blocking it is expected.
tab.on("console", (msg) => { const t = msg.text(); if (/Content.Security.Policy|Refused to/i.test(t) && !/makebitcoingreatagain/.test(t)) blocked.push(t); });
const toOwnServer = [];
tab.on("request", (req) => { if (req.url().startsWith(localUrl) || req.url().startsWith(WALLET)) toOwnServer.push(`${req.url()} ${req.postData() || ""}`); });

// An input or textarea keeps its text in .value; other elements in .textContent.
const read = (id) => tab.evaluate((id) => { const el = document.getElementById(id); return ((el && "value" in el ? el.value : el?.textContent) || "").trim(); }, id);
const hasAddress = (timeout = 90000) => tab.waitForFunction(() => { const el = document.getElementById("spark-address"); return /^sparkrt1/.test(((el && "value" in el ? el.value : el?.textContent) || "").trim()); }, null, { timeout });

let first, phrase;
try {
  await tab.goto(localUrl);
  await tab.fill("#label", label);
  await tab.click("#create");
  await hasAddress();
  first = { address: await read("spark-address"), balance: await read("balance") };
  pass(`A new wallet "${label}" opened with a regtest Spark address.`);
  if (/^\d+$/.test(first.balance)) pass(`The balance shows a number: ${first.balance} sats.`);
  else fail(`The balance shows "${first.balance}", not a number.`, 'Ask your agent to put only the number of sats in the element with id "balance".');
} catch {
  fail(`Creating a wallet did not show a Spark address within 90 seconds. Status: "${await read("status").catch(() => "")}"`,
    'Check the ids from Prompt 1 ("label", "create", "spark-address"). Give your agent this line and the browser console errors.');
}

if (first) {
  phrase = (await read("seed-phrase")).toLowerCase().split(/\s+/).join(" ");
  if (phrase.split(" ").length === 12 && validateMnemonic(phrase, wordlist)) pass("The page showed a valid 12-word recovery phrase.");
  else { fail(`The element "seed-phrase" does not hold a valid 12-word BIP39 phrase.`, "Ask your agent to check the checksum and the wordlist, and to show the words in the element with id \"seed-phrase\"."); phrase = null; }
}

if (phrase) {
  try {
    await tab.goto(localUrl);
    await tab.fill("#label", label);
    await tab.fill("#words", phrase);
    await tab.click("#open");
    await hasAddress();
    if ((await read("spark-address")) === first.address) pass("The same 12 words open the same wallet.");
    else fail("The same 12 words opened a different wallet.", 'The wallet must come from the phrase: seed { type: "mnemonic", mnemonic }.');
  } catch {
    fail("Opening the wallet from its 12 words did not show the wallet.", 'Check the ids "words" and "open" from Prompt 1.');
  }

  // A phrase with a wrong checksum must be refused.
  const wrong = Array(12).fill("abandon").join(" ");
  await tab.goto(localUrl);
  await tab.fill("#label", `${label}-x`);
  await tab.fill("#words", wrong);
  await tab.click("#open");
  const opened = await hasAddress(10000).then(() => true, () => false);
  if (!opened) pass("Words with a wrong checksum are refused.");
  else fail("The page opened a wallet from 12 words with a wrong checksum.", "Ask your agent to check that the words are a valid BIP39 phrase before opening the wallet.");

  const words3 = phrase.split(" ").slice(0, 3).join(" ");
  const stored = await tab.evaluate(async () => {
    const out = [...Object.values(localStorage), ...Object.values(sessionStorage), document.cookie];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise((ok, no) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = no; });
      for (const store of db.objectStoreNames) {
        const all = await new Promise((ok) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => ok([]); });
        try { out.push(JSON.stringify(all)); } catch {}
      }
      db.close();
    }
    return out.join("\n");
  });
  if (stored.includes(words3)) fail("The browser storage holds the recovery phrase.", "Never save the phrase. The person types it to open the wallet.");
  else pass("The browser storage holds no recovery phrase.");
  if (toOwnServer.some((r) => r.includes(words3) || r.includes(words3.replace(/ /g, "%20")))) fail("The page sent the recovery phrase to your server.", "The phrase must never leave the browser.");
  else pass("The recovery phrase never went to your server.");
}
if (blocked.length) console.log(`\n  NOTE  The browser blocked ${blocked.length} request(s) because of the Content-Security-Policy. First: ${blocked[0].slice(0, 160)}`);

await browser.close();
finish();
