// just up-lab3b: start two Wavelength wallets on signet, and give the prize app its key.
//
// 1. Build the Wavelength image (about 3 minutes the first time; Docker does it, no Go needed).
// 2. Give each wallet a random password, inside its own Docker volume, so it unlocks itself at start.
// 3. Start both wallets, and create them the first time. Your wallet's 24 words are shown once.
// 4. Make the prize app's key: a macaroon that can only check the balance and pay. Save it in .env.lab3b.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import {
  compose, wavecli, info, waitFor, WALLET, FRIEND, ENV_FILE, GATEWAY, PRIZE_PERMISSIONS,
} from "./lab3b.mjs";

function fail(message, whatToDo) {
  console.log(`FAIL: ${message}`);
  if (whatToDo) console.log(`  What to do: ${whatToDo}`);
  process.exit(1);
}

if (spawnSync("docker", ["info"], { stdio: "ignore" }).status !== 0) {
  fail("Docker is not running.", "start Docker Desktop (or the Docker service) and run: just up-lab3b");
}

// 1. The image.
const image = compose(["config", "--images"]).stdout.trim().split("\n")[0];
if (spawnSync("docker", ["image", "inspect", image], { stdio: "ignore" }).status !== 0) {
  console.log("Building the Wavelength image from its source. This takes about 3 minutes, only the first time...");
  const built = compose(["build", "--quiet"], { stdio: ["ignore", "inherit", "inherit"] });
  if (built.status !== 0) fail("the Wavelength image did not build.", "check your internet connection and run: just up-lab3b");
}

// 2. A password file in each wallet's volume. The file never leaves Docker.
for (const service of ["wallet", "friend"]) {
  const made = compose([
    "run", "--rm", "--no-deps", "--entrypoint", "sh", service, "-c",
    "umask 077; [ -s /root/.waved/password ] || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \\n' > /root/.waved/password",
  ]);
  if (made.status !== 0) fail(`could not prepare the ${service} wallet.`, made.stderr.trim().split("\n").pop());
}

// 3. Start both wallets.
const up = compose(["up", "-d"]);
if (up.status !== 0) {
  const busy = /port is already allocated|address already in use/.test(up.stderr);
  fail("the wallets did not start.", busy
    ? "port 10031 is busy. Stop the program that uses it (lsof -i :10031), then run: just up-lab3b"
    : up.stderr.trim().split("\n").pop());
}

let words = null;
for (const container of [WALLET, FRIEND]) {
  const state = await waitFor(() => info(container)?.wallet_state, 60);
  if (!state) fail(`the ${container} daemon does not answer.`, `look at its log: docker logs ${container}`);
  if (state === "WALLET_STATE_NONE") {
    // The 12 words go to stderr, once. We keep them only for your own wallet, to show them below.
    const r = spawnSync("docker", ["exec", container, "sh", "-c", "wavecli --network=signet create --password-stdin < /root/.waved/password"], { encoding: "utf8" });
    if (r.status !== 0) fail(`could not create the ${container} wallet.`, r.stderr.trim().split("\n").pop());
    if (container === WALLET) words = r.stderr;
  }
  const ready = await waitFor(() => {
    const i = info(container);
    return i?.wallet_state === "WALLET_STATE_READY" && i.server_connected;
  }, 90);
  if (!ready) {
    fail(`the ${container} wallet cannot reach Lightning Labs' signet operator.`,
      "check your internet connection, wait a minute, and run: just up-lab3b. If it still fails, the public signet service may be down: tell your facilitator.");
  }
}

// 4. The prize app's key. Baked again at each start; older copies keep working.
let macaroon;
try {
  const baked = JSON.parse(wavecli(WALLET, ["bakemacaroon", ...PRIZE_PERMISSIONS]));
  macaroon = baked.macaroon;
} catch (error) {
  fail("could not make the prize app's key.", String(error.stderr || error.message).trim().split("\n").pop());
}
if (!/^[0-9a-f]+$/.test(macaroon || "")) fail("the prize app's key has an unexpected format.", "run: just up-lab3b");
fs.writeFileSync(ENV_FILE, [
  "# Lab 3b: written by just up-lab3b. Git ignores this file. It is a secret: never put it in the page.",
  `WAVELENGTH_URL=${GATEWAY}`,
  "# A macaroon that can only check the balance and pay (Balance, PrepareSend, Send).",
  `WAVELENGTH_MACAROON=${macaroon}`,
  "",
].join("\n"), { mode: 0o600 });

console.log("OK: two Wavelength wallets are running on signet:");
console.log(`  ${WALLET}: your app's wallet. Its gateway is ${GATEWAY} (this computer only).`);
console.log(`  ${FRIEND}: a friend who receives prizes.`);
console.log("OK: the prize app's key is in labs/03-wallet-in-your-app/.env.lab3b. It can only check the balance and pay.");
if (words) {
  console.log("");
  console.log("Your wallet's 24 recovery words. They are shown only now. Write them on paper.");
  console.log("(Signet coins have no value, but this is the habit for real wallets.)");
  console.log(words.trim());
}
console.log("");
console.log("Next: get test coins with  just lab3b-fund");
