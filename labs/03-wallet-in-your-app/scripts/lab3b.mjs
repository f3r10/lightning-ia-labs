// Shared helpers for Lab 3b (Wavelength on signet).
import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const LAB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const COMPOSE_DIR = path.join(LAB, "wavelength");
// The prize app's server reads its wallet address and its spending key (a macaroon) from here.
// Git ignores it (.env.*).
export const ENV_FILE = path.join(LAB, ".env.lab3b");
export const WALLET = "lab3b-wallet";
export const FRIEND = "lab3b-friend";
export const GATEWAY = "http://127.0.0.1:10031";
export const PRIZE_APP = "http://localhost:3004";

// The only wallet calls the prize app's key may make: read the balance, prepare a payment, send it.
// It cannot create invoices, receive, leave Ark, or do anything else.
export const PRIZE_PERMISSIONS = [
  "uri:/wavewalletrpc.WalletService/Balance",
  "uri:/wavewalletrpc.WalletService/PrepareSend",
  "uri:/wavewalletrpc.WalletService/Send",
];

export function compose(args, options = {}) {
  return spawnSync("docker", ["compose", ...args], { cwd: COMPOSE_DIR, encoding: "utf8", ...options });
}

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// The short reason wavecli gives for an error, from its JSON on stderr.
export function wavecliError(error) {
  const text = String(error?.stderr || error?.message || error);
  try {
    const e = JSON.parse(text).error;
    return { message: `${e.message}${e.details ? ` (${e.details})` : ""}`, retryable: Boolean(e.retryable) };
  } catch {
    return { message: text.trim().split("\n").pop(), retryable: false };
  }
}

// Run wavecli inside a wallet's container. Returns stdout. Throws with stderr on failure.
// When Wavelength says an error is "retryable" (for example a dropped connection to the operator),
// it tries again, up to 4 times in about 20 seconds.
export function wavecli(container, args, { input } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return execFileSync("docker", ["exec", "-i", container, "wavecli", "--network=signet", ...args], {
        encoding: "utf8",
        input,
        stdio: ["pipe", "pipe", "pipe"],
        maxBuffer: 16 * 1024 * 1024,
      });
    } catch (error) {
      if (attempt >= 4 || !wavecliError(error).retryable) throw error;
      pause(attempt * 3000);
    }
  }
}

export function wavecliJson(container, args) {
  return JSON.parse(wavecli(container, [...args, "--json"]));
}

export function isRunning(container) {
  const r = spawnSync("docker", ["inspect", "-f", "{{.State.Running}}", container], { encoding: "utf8" });
  return r.status === 0 && r.stdout.trim() === "true";
}

export function info(container) {
  try {
    return JSON.parse(wavecli(container, ["getinfo"]));
  } catch {
    return null;
  }
}

export function balance(container) {
  const b = JSON.parse(wavecli(container, ["balance"]));
  return { confirmed: Number(b.confirmed_sat), pendingIn: Number(b.pending_in_sat), pendingOut: Number(b.pending_out_sat) };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Poll until fn() returns a truthy value, or give up after `seconds`.
export async function waitFor(fn, seconds, every = 2000) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // Not ready yet.
    }
    await sleep(every);
  }
  return null;
}

// signet makes a block about every 10 minutes.
export function blocksToTime(blocks) {
  const minutes = blocks * 10;
  if (minutes < 120) return `about ${minutes} minutes`;
  if (minutes < 48 * 60) return `about ${Math.round(minutes / 60)} hours`;
  return `about ${Math.round(minutes / 60 / 24)} days`;
}
