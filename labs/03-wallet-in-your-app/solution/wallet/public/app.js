// Lab 3a reference wallet. Everything here runs in the browser.
// The wallet comes from a 12-word recovery phrase, or from a passkey.
// Either way the seed stays in memory: it is never saved, logged or sent to our server.
import init, { connect, defaultConfig, PasskeyClient } from "/sdk/index.js";
import { PasskeyProvider } from "/sdk/passkey-prf-provider/index.js";
import { wordlist } from "/wordlist.js";

const $ = (id) => document.getElementById(id);
const status = (text) => { $("status").textContent = text; };

let sdk = null;

await init();

// ---- BIP39: 12 words = 128 random bits + a 4-bit SHA-256 checksum, 11 bits per word ----
async function checksumBits(entropy) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", entropy));
  return hash[0] >> 4;
}
async function newPhrase() {
  const entropy = crypto.getRandomValues(new Uint8Array(16));
  let bits = [...entropy].map((b) => b.toString(2).padStart(8, "0")).join("");
  bits += (await checksumBits(entropy)).toString(2).padStart(4, "0");
  return bits.match(/.{11}/g).map((chunk) => wordlist[parseInt(chunk, 2)]).join(" ");
}
async function isValidPhrase(phrase) {
  const words = phrase.split(" ");
  if (words.length !== 12 || words.some((w) => !wordlist.includes(w))) return false;
  const bits = words.map((w) => wordlist.indexOf(w).toString(2).padStart(11, "0")).join("");
  const entropy = new Uint8Array(bits.slice(0, 128).match(/.{8}/g).map((byte) => parseInt(byte, 2)));
  return (await checksumBits(entropy)) === parseInt(bits.slice(128), 2);
}

// ---- Passkeys (step 6). rpId "localhost": the passkey belongs to this development address. ----
const provider = new PasskeyProvider({ rpId: "localhost", rpName: "Lab 3 wallet" });
const passkey = new PasskeyClient(provider);

async function start(mode) {
  const label = $("label").value.trim() || "personal";
  try {
    let seed;
    if (mode === "create") {
      const mnemonic = await newPhrase();
      $("seed-phrase").textContent = mnemonic;
      $("phrase-box").classList.remove("hidden");
      seed = { type: "mnemonic", mnemonic };
    } else if (mode === "open") {
      const mnemonic = $("words").value.trim().toLowerCase().split(/\s+/).join(" ");
      if (!(await isValidPhrase(mnemonic))) return status("These are not 12 valid recovery words. Check each word and its order.");
      $("words").value = "";
      seed = { type: "mnemonic", mnemonic };
    } else {
      status(mode === "passkey-create" ? "Creating a passkey..." : "Waiting for your passkey...");
      // A new passkey first, then the wallet from it. We do not use passkey.register():
      // without a Breez API key it saves the wallet name on public Nostr relays.
      if (mode === "passkey-create") await provider.createPasskey();
      ({ wallet: { seed } } = await passkey.signIn({ label }));
    }

    status("Connecting to the regtest network...");
    const config = defaultConfig("regtest");
    config.realTimeSyncServerUrl = undefined; // optional sync service; it needs an API key
    sdk = await connect({ config, seed, storageDir: `lab3-${label}` });

    await sdk.addEventListener({ onEvent: (event) => {
      if (["synced", "paymentSucceeded", "paymentPending", "paymentFailed", "claimedDeposits"].includes(event.type)) refresh();
    } });

    const spark = await sdk.receivePayment({ paymentMethod: { type: "sparkAddress" } });
    $("spark-address").textContent = spark.paymentRequest;
    $("login").classList.add("hidden");
    $("wallet").classList.remove("hidden");
    status(`Opened the wallet "${label}".`);
    await refresh();
  } catch (error) {
    status(`Could not open the wallet: ${error.message || error}`);
  }
}

async function refresh() {
  if (!sdk) return;
  const info = await sdk.getInfo({ ensureSynced: false });
  $("balance").textContent = String(info.balanceSats);
  const { payments } = await sdk.listPayments({ limit: 20 }); // newest first
  $("payments").replaceChildren(...payments.map((p) => {
    const li = document.createElement("li");
    li.textContent = `${p.paymentType === "receive" ? "Received" : "Sent"} ${p.amount} sats, fee ${p.fees} sats (${p.method}, ${p.status})`;
    return li;
  }));
}

async function createInvoice() {
  const amountSats = Number($("invoice-amount").value);
  if (!Number.isInteger(amountSats) || amountSats < 1) return status("Enter a whole number of sats.");
  const res = await sdk.receivePayment({
    paymentMethod: { type: "bolt11Invoice", description: "Lab 3 wallet", amountSats },
  });
  $("invoice").value = res.paymentRequest;
  // The server draws the QR code. An invoice is public: it holds no secret.
  $("invoice-qr").src = `/qr.svg?text=${encodeURIComponent(res.paymentRequest)}`;
  $("invoice-qr").classList.remove("hidden");
  status(`Invoice for ${amountSats} sats created. Waiting for payment...`);
}

async function pay() {
  const input = $("pay-input").value.trim();
  if (!input) return;
  $("pay-result").textContent = "Paying...";
  try {
    const prepareResponse = await sdk.prepareSendPayment({ paymentRequest: { type: "input", input } });
    const { payment } = await sdk.sendPayment({ prepareResponse });
    $("pay-result").textContent = `Payment ${payment.status}: ${payment.amount} sats, fee ${payment.fees} sats.`;
    await refresh();
  } catch (error) {
    $("pay-result").textContent = `Payment failed: ${error.message || error}`;
  }
}

$("create").onclick = () => start("create");
$("open").onclick = () => start("open");
$("passkey-create").onclick = () => start("passkey-create");
$("passkey-sign-in").onclick = () => start("passkey-sign-in");
$("create-invoice").onclick = createInvoice;
$("pay-button").onclick = pay;
