// just lab3b-fund [address]: get free signet coins for a Wavelength wallet.
// With no address, it asks your Lab 3b wallet for a new one.
//
// The signet faucet (https://robinet.eldamar.icu, linked from Wavelength's docs) asks for a
// "proof of work" before it pays: find a number N so that sha256(challenge + ":" + N) starts
// with many zero bits. Its web page does this in the browser, which can take 10 to 30 minutes.
// Here Node does the same work on every CPU core, which takes a few seconds.
//
// Signet coins have no value. The faucet pays 0.01 signet BTC (1,000,000 sats) per request.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { createHash } from "node:crypto";
import os from "node:os";

const FAUCET = "https://robinet.eldamar.icu";
const EXPLORER = "https://mempool.space/signet/tx/";

function leadingZeroBits(hash) {
  let n = 0;
  for (const byte of hash) {
    if (byte === 0) { n += 8; continue; }
    return n + Math.clz32(byte) - 24;
  }
  return n;
}

if (!isMainThread) {
  // A worker: try every `step`-th number, starting at `start`.
  const { challenge, difficulty, start, step } = workerData;
  const prefix = challenge + ":";
  for (let nonce = start; ; nonce += step) {
    if (leadingZeroBits(createHash("sha256").update(prefix + nonce).digest()) >= difficulty) {
      parentPort.postMessage(String(nonce));
      break;
    }
  }
} else {
  let address = (process.argv[2] || "").trim();
  if (!address) {
    const { isRunning, wavecliJson, WALLET } = await import("./lab3b.mjs");
    if (!isRunning(WALLET)) {
      console.log("FAIL: your Lab 3b wallet is not running.");
      console.log("  What to do: run  just up-lab3b  first.");
      process.exit(1);
    }
    address = wavecliJson(WALLET, ["recv", "--onchain"]).onchain_address || "";
    console.log(`Your wallet's address: ${address}`);
  }
  if (!/^tb1[02-9ac-hj-np-z]{8,90}$/.test(address)) {
    console.log("FAIL: give a signet address. It starts with tb1.");
    console.log("  What to do: run  just lab3b-fund  with no address, to use your Lab 3b wallet.");
    process.exit(1);
  }

  async function getJson(url, options) {
    let res;
    try {
      res = await fetch(url, { ...options, signal: AbortSignal.timeout(30_000) });
    } catch (error) {
      if (error.name === "TimeoutError") throw new Error("the faucet did not answer in 30 seconds. It may be down");
      throw new Error(`could not reach the faucet (${error.cause?.code || error.message})`);
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `the faucet answered HTTP ${res.status}`);
    return body;
  }

  try {
    const info = await getJson(`${FAUCET}/api/info`);
    if (info.network !== "signet") throw new Error(`the faucet is on "${info.network}", not signet`);
    console.log(`Faucet: pays ${info.payout_btc} signet BTC, and has ${info.balance_btc} BTC left.`);

    const { challenge, difficulty } = await getJson(`${FAUCET}/api/challenge`);
    const workers = os.availableParallelism();
    console.log(`Solving the faucet's proof of work (${difficulty} bits) on ${workers} CPU cores...`);
    const started = Date.now();
    const running = [];
    const nonce = await new Promise((resolve, reject) => {
      for (let i = 0; i < workers; i++) {
        const w = new Worker(new URL(import.meta.url), { workerData: { challenge, difficulty, start: i, step: workers } });
        w.once("message", resolve);
        w.once("error", reject);
        running.push(w);
      }
    });
    for (const w of running) w.terminate();
    console.log(`Solved in ${((Date.now() - started) / 1000).toFixed(1)} s.`);

    const paid = await getJson(`${FAUCET}/api/faucet`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address, challenge, nonce }),
    });
    console.log(`OK: the faucet sent ${paid.amount_btc} signet BTC to ${address}.`);
    console.log(`  Transaction: ${EXPLORER}${paid.txid}`);
    console.log("  It needs 1 confirmation (about 10 minutes). Then your wallet boards it into Ark by itself.");
  } catch (error) {
    console.log(`FAIL: ${error.message}`);
    console.log(`  What to do: try again in a minute. If it still fails, use the faucet page (${FAUCET}) or ask your facilitator for coins.`);
    process.exit(1);
  }
}
