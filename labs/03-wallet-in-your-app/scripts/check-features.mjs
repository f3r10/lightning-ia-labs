// Lab 3a feature check: tests the features you added with prompts, on your own wallet page.
// Usage: node check-features.mjs [FEATURE] [WALLET_URL]
//   FEATURE: passkey, receive, pay, history, confirm, budget (default: all)
// It opens two "check wallets" in your page (regtest only, test coins). Their 12 words are saved in
// .check-wallets.json, which git ignores. One wallet creates invoices with your Receive feature,
// the other pays them with your Pay feature. Fund one of them once from the faucet.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LAB = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FEATURES = ["passkey", "receive", "pay", "history", "confirm", "budget"];
const args = process.argv.slice(2);
const only = args.find((a) => FEATURES.includes(a));
const unknown = args.find((a) => !FEATURES.includes(a) && !/^https?:\/\//.test(a));
if (unknown) { console.log(`Unknown feature "${unknown}". Use one of: ${FEATURES.join(", ")}`); process.exit(1); }
const WALLET = (args.find((a) => /^https?:\/\//.test(a)) || process.env.WALLET_URL || "http://localhost:3003").replace(/\/$/, "").replace("127.0.0.1", "localhost");
const wanted = (f) => !only || only === f;

let failures = 0;
const pass = (m) => console.log(`  PASS     ${m}`);
const fail = (m, fix) => { failures += 1; console.log(`  FAIL     ${m}\n           What to do: ${fix}`); };
const notYet = (f, m) => { if (only === f) fail(m, ["confirm", "budget"].includes(f) ? "Write your own prompt for this step first (steps 11 and 12)." : "Use the prompt for this step first."); else console.log(`  NOT YET  ${m}`); };
const note = (m) => console.log(`  NOTE     ${m}`);
const section = (f, title) => console.log(`\n${f}: ${title}`);
function finish() {
  console.log("");
  console.log(failures ? `RESULT: ${failures} check(s) failed.` : "RESULT: every feature you added works.");
  process.exit(failures ? 1 : 0);
}

console.log(`Lab 3a feature check: wallet at ${WALLET}`);
try { await fetch(`${WALLET}/`); } catch { console.log(`\nYour wallet does not answer at ${WALLET}. Start it first.`); process.exit(1); }

const { chromium } = await import("playwright-core");
const { generateMnemonic } = await import("@scure/bip39");
const { wordlist } = await import("@scure/bip39/wordlists/english.js");
const browser = await chromium.launch({ channel: "chrome", headless: true }).catch(() => null);
if (!browser) { console.log("Could not start Google Chrome. Install it, then run the check again."); process.exit(1); }
const context = await browser.newContext();

// ---- helpers ----
const read = (tab, id) => tab.evaluate((id) => { const el = document.getElementById(id); return ((el && "value" in el ? el.value : el?.textContent) || "").trim(); }, id);
const exists = (tab, id) => tab.evaluate((id) => !!document.getElementById(id), id);
const visible = (tab, id) => tab.evaluate((id) => { const el = document.getElementById(id); return !!el && !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length); }, id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const number = async (tab) => Number((await read(tab, "balance")).replace(/[^\d]/g, "") || "0");
async function waitFor(fn, seconds) {
  for (let i = 0; i < seconds * 2; i++) { if (await fn()) return true; await sleep(500); }
  return false;
}
async function openTab(wallet) {
  const tab = await context.newPage();
  await tab.goto(`${WALLET}/`);
  await tab.fill("#label", wallet.label);
  await tab.fill("#words", wallet.phrase);
  await tab.click("#open");
  const ok = await waitFor(async () => /^sparkrt1/.test(await read(tab, "spark-address")), 90);
  if (!ok) return null;
  await waitFor(async () => (await number(tab)) > 0, 15); // let the balance sync
  return tab;
}

// ---- passkey (Prompt 2) ----
if (wanted("passkey")) {
  section("passkey", "open the wallet with a passkey (Prompt 2)");
  const tab = await context.newPage();
  await tab.goto(`${WALLET}/`);
  if (!(await exists(tab, "passkey-create")) || !(await exists(tab, "passkey-sign-in"))) notYet("passkey", 'No buttons with ids "passkey-create" and "passkey-sign-in" yet.');
  else {
    const cdp = await context.newCDPSession(tab);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", { options: {
      protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true,
    } });
    const label = `check-pk-${randomBytes(3).toString("hex")}`;
    const openWith = async (button) => {
      await tab.goto(`${WALLET}/`);
      await tab.fill("#label", label);
      await tab.click(`#${button}`);
      return (await waitFor(async () => /^sparkrt1/.test(await read(tab, "spark-address")), 90)) ? read(tab, "spark-address") : null;
    };
    const first = await openWith("passkey-create");
    if (!first) fail(`A new passkey did not open a wallet. Status: "${await read(tab, "status")}"`, "Give your agent this line and the browser console errors.");
    else {
      pass("A new passkey opened a wallet (a test passkey, with PRF).");
      const again = await openWith("passkey-sign-in");
      if (again === first) pass("Signing in again with the same passkey opens the same wallet.");
      else fail("Signing in again did not open the same wallet.", "The wallet must come from PasskeyClient.signIn({ label }) with the same wallet name.");
    }
    note("This uses a test passkey. Try your own device too: some password managers do not support PRF.");
  }
  await tab.close();
}

const needsWallets = ["receive", "pay", "history", "confirm", "budget"].some(wanted);
if (!needsWallets) { await browser.close(); finish(); }

// ---- the two check wallets ----
const walletsFile = path.join(LAB, ".check-wallets.json");
let wallets;
try { wallets = JSON.parse(fs.readFileSync(walletsFile, "utf8")); }
catch {
  wallets = ["a", "b"].map((n) => ({ label: `check-wallet-${n}`, phrase: generateMnemonic(wordlist, 128) }));
  fs.writeFileSync(walletsFile, JSON.stringify(wallets, null, 2) + "\n", { mode: 0o600 });
}
const tabs = [];
for (const w of wallets) tabs.push(await openTab(w));
if (tabs.includes(null)) {
  fail("Your page could not open the check wallets from their 12 words.", "Run just check-lab3 first: the base wallet must work.");
  await browser.close(); finish();
}
// The richer wallet pays; the other one receives.
const balances = await Promise.all(tabs.map(number));
const [payer, receiver] = balances[0] >= balances[1] ? [tabs[0], tabs[1]] : [tabs[1], tabs[0]];
const payerAddress = await read(payer, "spark-address");

// ---- receive (Prompt 3) ----
let canReceive = false;
if (["receive", "pay", "history", "confirm", "budget"].some(wanted)) {
  section("receive", "a Lightning invoice and its QR code (Prompt 3)");
  if (!(await exists(receiver, "invoice-amount")) || !(await exists(receiver, "create-invoice"))) notYet("receive", 'No "invoice-amount" input and "create-invoice" button yet.');
  else {
    await receiver.fill("#invoice-amount", "21");
    await receiver.click("#create-invoice");
    const ok = await waitFor(async () => /^lnbcrt/i.test(await read(receiver, "invoice")), 30);
    const invoice = await read(receiver, "invoice");
    if (!ok) fail(`No invoice appeared in "invoice". Status: "${await read(receiver, "status")}"`, "Give your agent this line.");
    else {
      canReceive = true;
      if (/^lnbcrt210n1/i.test(invoice)) pass("A 21-sat regtest invoice was created.");
      else fail(`The invoice does not ask for 21 sats: ${invoice.slice(0, 20)}...`, "The amount in sats must go into receivePayment as amountSats.");
      // Give the image time to load: the browser fetches it after the invoice appears.
      await waitFor(() => receiver.evaluate(() => { const el = document.getElementById("invoice-qr"); const img = el && (el.tagName === "IMG" ? el : el.querySelector("img")); return !img || (img.complete && img.naturalWidth > 0); }), 10);
      const qr = await receiver.evaluate(() => {
        const el = document.getElementById("invoice-qr");
        if (!el) return { kind: "none" };
        const img = el.tagName === "IMG" ? el : el.querySelector("img");
        if (img) return { kind: "img", src: img.currentSrc || img.src, loaded: img.complete && img.naturalWidth > 0 };
        if (el.tagName === "CANVAS" || el.querySelector("canvas, svg") || el.tagName.toLowerCase() === "svg") return { kind: "drawn" };
        return { kind: "empty" };
      });
      if (qr.kind === "none") fail('No element with id "invoice-qr".', "Ask your agent to show the QR code in an element with id \"invoice-qr\".");
      else if (qr.kind === "img" && qr.loaded) pass("The invoice has a QR code image.");
      else if (qr.kind === "drawn") pass("The invoice has a QR code.");
      else fail("The QR code did not load.", "Open the page, create an invoice and look at the browser console. Give the error to your agent.");
    }
  }
}

// ---- pay (Prompt 4) ----
async function invoiceFor(amount) {
  await receiver.fill("#invoice-amount", String(amount));
  await receiver.fill("#invoice", "").catch(() => {});
  await receiver.click("#create-invoice");
  await waitFor(async () => new RegExp(`^lnbcrt${amount}0n1`, "i").test(await read(receiver, "invoice")), 30);
  return read(receiver, "invoice");
}
// Pay through the page. confirm: what to do if the page asks first ("yes", "no").
async function payThroughPage(invoice, confirm = "yes") {
  await payer.fill("#pay-input", invoice);
  await payer.click("#pay-button");
  const asked = await waitFor(() => visible(payer, "confirm-pay"), 8);
  if (asked) await payer.click(confirm === "yes" ? "#confirm-pay" : "#cancel-pay");
  return asked;
}
const received = async (before, amount, seconds) => waitFor(async () => (await number(receiver)) >= before + amount, seconds);

let canPay = false;
const payerBalance = await number(payer);
const payFeatures = ["pay", "history", "confirm", "budget"].filter(wanted);
if (payFeatures.length) {
  section("pay", "pay a Lightning invoice (Prompt 4)");
  if (!(await exists(payer, "pay-input")) || !(await exists(payer, "pay-button"))) notYet("pay", 'No "pay-input" box and "pay-button" button yet.');
  else if (!canReceive) notYet("pay", "The pay check needs your Receive feature (Prompt 3) to create an invoice.");
  else if (payerBalance < 200) {
    console.log("  NOT YET  The check wallets have no test coins yet. Fund one once:");
    console.log(`           1. Open https://app.lightspark.com/regtest-faucet`);
    console.log(`           2. Send 10000 sats to: ${payerAddress}`);
    console.log("           3. Wait a minute, then run this check again.");
    if (only && payFeatures.includes(only)) failures += 1;
  } else {
    const before = await number(receiver);
    const invoice = await invoiceFor(21);
    await payThroughPage(invoice, "yes");
    if (await received(before, 21, 60)) {
      canPay = true;
      pass(`Your page paid a 21-sat invoice (the paying check wallet had ${payerBalance} sats).`);
      const result = await read(payer, "pay-result");
      if (result) pass(`It shows the result: "${result.slice(0, 80)}"`);
      else fail('Nothing in "pay-result" after paying.', "Ask your agent to show the result of each payment.");
    } else fail(`The 21 sats did not arrive within 60 seconds. "pay-result" says: "${await read(payer, "pay-result")}"`, "Give your agent this line and the browser console errors.");
  }
}

// ---- history (Prompt 5) ----
if (wanted("history") && canPay) {
  section("history", "the payment history (Prompt 5)");
  if (!(await exists(payer, "payments"))) notYet("history", 'No list with id "payments" yet.');
  else {
    const ok = await waitFor(async () => /sent|paid|out|-\s*21/i.test(await read(payer, "payments")) && /21/.test(await read(payer, "payments")), 20);
    if (ok) pass("The payer's history shows the 21 sats it sent.");
    else fail(`The history does not show the 21 sats sent: "${(await read(payer, "payments")).slice(0, 120)}"`, "Each line needs the direction (sent or received), the amount and the fee.");
    const recv = await waitFor(async () => /receiv|in\b|\+\s*21/i.test(await read(receiver, "payments")), 20);
    if (recv) pass("The receiver's history shows the payment it received.");
    else fail("The receiver's history does not show a received payment.", "The history must update by itself when a payment arrives.");
  }
}

// ---- confirm (step: write your own prompt) ----
if (wanted("confirm") && canPay) {
  section("confirm", "ask before paying (your own prompt)");
  const before = await number(receiver);
  const invoice = await invoiceFor(22);
  await payer.fill("#pay-input", invoice);
  await payer.click("#pay-button");
  const asked = await waitFor(() => visible(payer, "confirm-pay"), 8);
  if (!asked) {
    if (await received(before, 22, 20)) notYet("confirm", 'Your page paid at once, without asking. No "confirm-pay" button yet.');
    else notYet("confirm", 'No "confirm-pay" button appeared after clicking "pay-button".');
  } else {
    const summary = await read(payer, "pay-summary");
    if (/\b22\b/.test(summary) && /fee/i.test(summary)) pass(`Before paying, it shows the amount and the fee: "${summary.slice(0, 80)}"`);
    else fail(`"pay-summary" does not show the amount (22) and the fee: "${summary.slice(0, 80)}"`, "Show the amount and the fee from prepareSendPayment before asking.");
    if (await received(before, 22, 6)) fail("It paid before anyone clicked confirm.", "Call sendPayment only after the person clicks \"confirm-pay\".");
    else {
      await payer.click("#cancel-pay");
      if (await received(before, 22, 10)) fail("It paid after cancel.", "\"cancel-pay\" must drop the payment.");
      else pass("Nothing is paid until you confirm, and cancel pays nothing.");
      await payThroughPage(invoice, "yes");
      if (await received(before, 22, 60)) pass("After confirm, it pays.");
      else fail("After confirm, the 22 sats did not arrive within 60 seconds.", "Give your agent this line.");
    }
  }
}

// ---- budget (step: write your own prompt) ----
if (wanted("budget") && canPay) {
  section("budget", "a daily budget (your own prompt)");
  if (!(await exists(payer, "budget"))) notYet("budget", 'No "budget" input yet.');
  else {
    const setBudget = async (tab, n) => { await tab.fill("#budget", String(n)); await tab.locator("#budget").dispatchEvent("change"); };
    // A fresh wallet that has spent nothing today. The payer funds it with 200 sats through your page.
    const spender = { label: `check-spender-${randomBytes(3).toString("hex")}`, phrase: generateMnemonic(wordlist, 128) };
    const sTab = await context.newPage();
    const openSpender = async () => {
      await sTab.goto(`${WALLET}/`);
      await sTab.fill("#label", spender.label);
      await sTab.fill("#words", spender.phrase);
      await sTab.click("#open");
      return waitFor(async () => /^sparkrt1/.test(await read(sTab, "spark-address")), 90);
    };
    await openSpender();
    await setBudget(payer, 100000);
    await sTab.fill("#invoice-amount", "200");
    await sTab.click("#create-invoice");
    await waitFor(async () => /^lnbcrt2u1/i.test(await read(sTab, "invoice")), 30);
    await payThroughPage(await read(sTab, "invoice"), "yes");
    const funded = await waitFor(async () => (await number(sTab)) >= 200, 60);
    if (!funded) fail("Could not fund a fresh test wallet with 200 sats through your page.", "Run just check-lab3-features pay first.");
    else {
      // Pay from the spender, through your page. Returns true if the receiver got the sats.
      const spend = async (amount) => {
        const before = await number(receiver);
        const invoice = await invoiceFor(amount);
        await sTab.fill("#pay-input", invoice);
        await sTab.click("#pay-button");
        if (await waitFor(() => visible(sTab, "confirm-pay"), 8)) await sTab.click("#confirm-pay");
        return received(before, amount, 30);
      };
      await setBudget(sTab, 60);
      const p1 = await spend(21);
      // Reload, open the same wallet again, and set the same budget.
      await openSpender();
      await setBudget(sTab, 60);
      const p2 = await spend(22);
      const p3 = await spend(23);
      if (!p1 || !p2) fail(`With a budget of 60 sats, payments of 21 and 22 sats (with fees, under 60) were refused.`, "Count only today's payments that left this wallet: amount plus fee.");
      else if (p3) fail("After a reload, the budget started from zero again: 21 + 22 + 23 sats were paid with a budget of 60.", "The page forgets everything on reload. Count today's spending from the wallet's own history (listPayments), not from memory.");
      else {
        const message = await read(sTab, "pay-result");
        pass(`The budget survives a reload: after 21 and 22 sats, a 23-sat payment is refused: "${message.slice(0, 70)}"`);
      }
    }
    await setBudget(payer, 100000);
    await sTab.close();
  }
}

await browser.close();
finish();
