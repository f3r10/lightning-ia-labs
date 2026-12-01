# Gotchas

Surprises found while building the labs, and what to do about them.

## Regtest stack

- **The strfry image blocks unknown authors by default.** The default config of `dockurr/strfry` runs a write policy with a fixed allow-list. The wallet's events are refused without a clear error on the wallet's side, and clients then report `no info event (kind 13194) returned from relay`. We mount `infra/regtest/strfry.conf`, which turns the policy off. Use that only for local testing.
- **A regtest chain left for a day stops LND from syncing.** Bitcoin Core treats a node whose newest block is over 24 hours old as still downloading the chain (`initialblockdownload: true`). LND also counts as synced only when the newest block is recent. So `just up` timed out with `waiting for: the shop node to sync` nine days after the last session. The fix: bitcoind runs with `-maxtipage=315360000`, and the bootstrap always mines one fresh block.
- **Two copies of this repository share the same Docker names.** Containers and volumes are named `lnlabs-...` in every clone, so a second clone reuses the first one's containers and data. Use one copy at a time, or run `just down` in the other copy first.
- **The strfry image needs a database folder.** Without a volume at `/app/strfry-db`, it restarts forever with `mdb_env_open: No such file or directory`.

## Lab 1: which wallet service, and why LNbits

The class creates the budget in Alby. For a path with no real money we need a wallet service that runs locally on regtest and enforces budgets.

**Chosen: LNbits with the NWC Service Provider extension.**

- It enforces the budget on the server. `tracked_spend_nwc` adds up what was spent and refuses before paying.
- We tested this end to end. With a 1,000-sat budget and 100 sats already spent, 600 was paid, 600 was refused, 300 was paid and 150 was refused. The refusals were `QUOTA_EXCEEDED`, and the wallet held about 19,000 sats.
- Its `relay_alias` setting solves a Docker problem: the wallet reaches the relay as `ws://relay:7777`, while the agent, outside Docker, needs `ws://127.0.0.1:7777`.
- Lab 2 uses LNbits too, so students learn one tool and download one image.

**Not chosen: Alby Hub.** We read its source but did not run it on regtest. It also enforces budgets on the server (`QUOTA_EXCEEDED`) and it has a better budget page. But its `RELAY` setting is used both for its own connection and, from what we read, for the connection string. That is likely to need a workaround in Docker. It also adds a second tool to learn. It remains the natural choice for the optional real-money path.

## Lab 1: other surprises

- **The class script says "create the connection in Alby". The default path uses LNbits.** The MCP server is still Alby's, and it works with any NWC wallet.
- **Budgets count the invoice amount, not routing fees.** So total spending can be slightly above the budget.
- **`make_invoice` and budgets:** only payments use the budget. Receiving does not.
- **The extension's single-connection endpoint always reports 0 sats used.** `GET /api/v1/nwc/{pubkey}` does not calculate spending. Use `GET /api/v1/nwc?calculate_spent_budget=true`.
- **A relay change needs an extension restart.** The extension reads the relay address when it starts, so the setup script restarts it after saving the setting.
- **Before the first install, LNbits answers every route with a redirect**, including `/api/v1/health`. The setup script treats that as "up".
- **`@getalby/sdk` 9 changed its exports.** `import { nwc } from "@getalby/sdk"` fails. Use `import { NWCClient } from "@getalby/sdk"`.
- **NIP-04 warning.** The SDK prints `NIP-04 encryption is about to be deprecated`, because this version of the extension does not offer NIP-44. It works today. Check it again before each edition.
- **An MCP error is not always a budget refusal.** A broken relay also makes `pay_invoice` fail. So the check looks for the code `QUOTA_EXCEEDED`, not for any error.
- **Use the `node` on the PATH in MCP configs.** `process.execPath` gives the versioned folder Node.js runs from (for example `/opt/homebrew/Cellar/node/26.9.0/bin/node` on a Mac with Homebrew). That folder disappears when Node.js is updated, and the MCP server stops starting. The helper now saves the path that `command -v node` finds, such as `/opt/homebrew/bin/node`.
- **Pinning.** `npx @getalby/mcp@1.1.2` pins only the top package, and its dependencies can still change. So the lab installs it with a lockfile and runs it from `node_modules`.

## Lab 2

- **No extension is simply called "webshop" in the LNbits catalog.** The class script lists a web shop. The catalog has `tpos`, `inventory`, `orders`, `events`, `lnticket`, `offlineshop`, `nostrmarket` and `shipping`. `nostrmarket` is the closest to a web shop. Its description is "Nostr Webshop/market on LNbits".
- **Each LNbits instance has one funding source.** Lab 1 uses the customer node and Lab 2 uses the shop node, so each lab runs its own LNbits container.
- **LNbits refuses webhooks to private addresses.** It accepts a `webhook` field when it creates an invoice, but on regtest its log says `Invalid webhook URL: Webhook target IP address is not allowed.` This is a protection against requests to private networks. So a regtest store learns about payments by asking LNbits (polling).
- **`localhost` can reach the wrong store.** If an old store still listens on port 3002 on the IPv6 address, `localhost:3002` reaches it instead of the Docker store on `127.0.0.1:3002`. The exercises use `127.0.0.1`.
- **The reference store crashed on `{"item":"__proto__"}`** (HTTP 500), because every JavaScript object has that property. It now checks items with `Object.hasOwn`.
- **Regtest cannot be public.** The class script says "publish". On regtest, the store runs on your own computer. A public store needs a public network.
- **moneydevkit networks.** Its public docs do not state the networks. Its repository documents staging on signet (Mutinynet), selected with `MDK_NETWORK=signet` and other `MDK_*` variables in `STAGING-TESTING.md`. Mainnet is the default.
- **moneydevkit custody.** Its docs say "We never have access to your funds". The merchant holds `MDK_MNEMONIC`, and the node runs on the merchant's own hosting. moneydevkit's nodes provide the channels and inbound liquidity.
- **moneydevkit credentials need a person.** `@moneydevkit/create` shows a device code, and someone must click Authorize in a browser.
- **moneydevkit webhooks need a public address.** Its service calls your app to claim paid invoices, so local tests need a tunnel. Its own guide uses ngrok.
- **The 2% beta fee is on moneydevkit's own site,** although the docs pages we read do not mention it.
- **moneydevkit uses LSPS4 with its own LSP (checked in code).** `@moneydevkit/lightning-js` (0.1.87, the version `@moneydevkit/nextjs` 0.22.0 installs) builds its forked ldk-node with `set_liquidity_source_lsps4`, and creates invoices with `receive_via_lsps4_jit_channel`. The LSP is `lsp.moneydevkit.com:9735` on mainnet and `lsp.staging.moneydevkit.com:9735` on signet. The student configures nothing for liquidity; signet staging only needs `MDK_LSP_NODE_ID` and `MDK_LSP_ADDRESS`. A background task moves idle on-chain funds into the largest LSP channel after one channel closes and a new one opens.
- **The only public LSPS4 document is a draft,** the "Ephemeral SCIDs" page in `ZmnSCPxj-jr/lsp`.

## Lab 2a: building features with an agent (tested 2026-11-24)

- **Coding agents stop the store they started.** Claude Code stops a program it started in the background when the background time limit ends (10 minutes by default), or when the session closes. In our test, the agent restarted the store with a longer limit by itself. Students should run the store in their own terminal; step 2 of the Lab 2 README shows the command.
- **Agents read the reference solution.** Before choosing a QR package, the agent read `solution/store/package.json`.
- **A route name can give away a rule.** For the "write your own prompt" summary, the route was first `/api/kitchen/summary`. The agent reused the kitchen password just because of the name, so a prompt with no rules passed. With `/api/summary`, the same prompt left the sales public, and the check caught it.

## Lab 3a: Breez SDK and its test network

- **Breez's regtest has Lightning between Spark wallets (tested 2026-11-19).** It is run by Lightspark, free, and needs no API key. Breez's testing guide says regtest "doesn't have a developed Lightning Network". Still, a Lightning invoice paid from a second Spark wallet on regtest worked, with a 5-sat fee: both wallets use the same Spark Service Provider. Paying from outside Spark (for example from the course's LND nodes) is not possible: they are different networks.
- **A passkey can fail once, then work (tested 2026-11-29).** The wallet's seed comes from the passkey's PRF extension. With Chrome 158 on macOS 15.7, the first try created a passkey but failed with `the active credential provider does not support the WebAuthn PRF extension`. A second try in the same Chrome, saving to Google Password Manager again, worked: the wallet received faucet coins and paid a Lightning invoice to a second wallet. We do not know why the first try failed. If it happens, delete the passkey (chrome://password-manager/passwords, search "localhost") and create the wallet again with a new name. On iPhone, only iCloud Keychain supports PRF, per the error message. `just check-lab3` uses a virtual passkey with PRF, so it cannot catch this: test your own device before class.
- **Breez's local Spark setup is not public.** `regtest/local` in `breez/spark-sdk` builds its operators from `ghcr.io/breez/spark-operator`, which needs authentication.
- **open-ssp on MutinyNet did not work with Breez SDK (tested 2026-11-06).** With `@breeztech/breez-sdk-spark` 0.28.0 on signet, a wallet connected and created a real invoice. A faucet payment of 20,000 sats arrived, and its preimage matched. But every claim failed with `consensus claim transfer failed ... refund transaction validation`, and wallet sync failed with `Something went wrong`.
- **open-ssp's Breez fork has no signet.** The pinned commit (`benthecarman/spark-sdk` `2472fdc0`) accepts only `mainnet` and `regtest`. Using `regtest` with the MutinyNet config never saw the payment, and the operators answered `service rate limit exceeded`. The fork's `signet` branch (`b5c4ace6`) lacks open-ssp's fixes. open-ssp's note about MutinyNet seems to refer to a fork of Spark's JavaScript SDK instead.
- **open-ssp is still interesting** for a future lab about Spark itself.
- **The MutinyNet faucet's API needs a GitHub-login token.** Only its web page works without setup.

## Lab 3b: Wavelength on signet (tested 2026-11-29, v0.2.1)

- **What worked.** `waved --network=signet --wallet.type=lwwallet` in Docker connected to the public operator. A faucet deposit of 1,000,000 sats was boarded **by itself** about 20 s after 1 confirmation (`wavecli ark board` then answered `no_boarding_utxos`). The operator fee was 255 sats. A Lightning invoice (`lntbs...`) from a second wallet was paid in 5.8 s with a 0-sat fee, and `wavecli mcp serve` listed 17 tools over stdio.
- **The operator splits large amounts.** `max_vtxo_amount` is 200,000 sats, so 1,000,000 sats became 5 VTXOs. Minimum boarding: 1,000 sats.
- **Between two Wavelength wallets, "Lightning" stays inside Ark.** The payment preview said `"rail": "SEND_RAIL_IN_ARK"`: both wallets use the same operator, so the daemon skips the Lightning swap. To show a real swap, you need a Lightning node on signet.
- **A real Lightning swap works in both directions (tested 2026-11-29).** With our own LND on signet and a 1,000,000-sat channel to the Loop signet node:
  - LND paid a 20,000-sat Wavelength invoice in 6.7 s, with a 2-sat routing fee. The Wavelength balance went up at once.
  - Wavelength paid a 10,000-sat LND invoice in 6.2 s, with a 1-sat fee. The preview said `"rail": "SEND_RAIL_LIGHTNING"`, and LND's invoice was `SETTLED`.
  - After a received payment, `wavecli activity` kept showing `waiting_for_payment` for a while, even though `wavecli balance` had already gone up. Trust the balance.
- **Unilateral exit is too slow for class.** `vtxo_exit_delay` is 144 blocks (about 24 hours on signet), and 512 blocks for a boarding output. The lab describes the exit; it does not run it.
- **VTXOs expire after 1008 blocks (about 7 days).** `wavecli ark vtxos list` shows `batch_expiry` (a block height). Free refresh opens in the last `free_refresh_window_blocks` = 504 blocks; the daemon renews by itself only then, and only at zero fee.
- **The faucet's proof of work is slow in a browser.** 26 bits is about 67 million SHA-256 tries on average. The page does one `crypto.subtle.digest` per try, so it can take 10 to 30 minutes, and much longer in a background tab. In Node, with one worker per CPU, it took 6 s.
- **The faucet can go down.** On 2026-11-29 robinet.eldamar.icu answered HTTP 502 on every endpoint for over 30 minutes. Of the other signet faucets in Lightning Labs' signet guide, signetfaucet.com did not answer, signet257.bublina.eu.org refused scripts (HTTP 403), and faucet.coinbin.org needs a captcha and a GitHub login. Fund wallets before class, and keep a funded wallet the facilitator can send from.
- **Sending from Ark to an on-chain address waits for a round.** `wavecli send <tb1...> --onchain --amt 300000` was queued for the next scheduled batch (registration opened 6 minutes later), paid an 892-sat fee, and the coins were confirmed at the destination 13 minutes after the send. The sender's activity list showed "pending" for a few more minutes after the coins arrived.
- **A real Lightning swap needs a channel of at least 0.01 BTC.** Wavelength's signet invoices carry route hints through Lightning Labs' Loop signet node (`022b9e44...@50.112.25.211:9735`). That node refused a 250,000-sat channel: `channel size 0.00250000 BTC below minimum 0.01000000 BTC`. Our test LND runs on a pruned signet Bitcoin Core (`prune=550`): the sync took 33 minutes and uses about 0.5 GB for blocks.
- **`wavecli create` prints 24 recovery words once, to stderr.** Not 12. Scripts must not log stderr when they create a wallet.
- **During a refresh, the coins cannot be spent.** Coins received through a Lightning swap landed in an older round that expired in 296 blocks, already inside the 504-block free-refresh window. The wallet refreshed them by itself: the VTXO went to `VTXO_STATUS_FORFEITING`, the balance showed `confirmed_sat: 0` and `pending_out_sat: 198000`, and it could not pay for **1,058 seconds (about 18 minutes)**. Students should fund their wallets before class, and check `just lab3b-vtxos` until no VTXO is in the refresh window.
- **The connection to the operator sometimes drops for a moment.** `wavecli recv` once failed with `keepalive ping failed to receive ACK within timeout` and `"retryable": true`. A second try worked. The lab's scripts retry such errors by themselves.
- **The wallet's HTTP gateway takes a limited macaroon.** `wavecli bakemacaroon uri:/wavewalletrpc.WalletService/Balance uri:/wavewalletrpc.WalletService/PrepareSend uri:/wavewalletrpc.WalletService/Send` makes a key that can pay but not receive: `/v1/wallet/recv` answered `403 Forbidden`. The gateway reads it from a `macaroon` header, in hex, over plain HTTP. The prize app uses it.
- **MCP with the read-only macaroon works.** `wavecli --macaroonpath=.../readonly.macaroon mcp serve`: the `balance` tool answered, and `recv` answered `permission denied`. Wavelength has no spending budget, so the lab gives the agent the read-only key by default.
- **`waved --wallet.password_file` unlocks the wallet at start.** After `docker restart`, the wallet was `WALLET_STATE_READY` at once, and reconnected to the operator in about 2 seconds.
- **The signet chainstate is 4.6 GB.** With `prune=550`, the blocks folder stays near 480 MB, but the list of unspent signet coins cannot be pruned. The facilitator's node needs about 5.5 GB.
- **A Lightning swap out can be refused when your coins expire soon, and then it is refunded.** Paying a 183,000-sat LND invoice from VTXOs that expired in 291 blocks failed with `funded vHTLC claim path batch expiry too close: in_swap_claim_expiry_refresh_margin`, and Wavelength refunded it by itself (`phase: refunded`). A 2,000-sat swap from the same VTXOs had worked an hour before. We did not find the exact rule. Paying inside Ark, and receiving, still worked.
- **Open question: one on-chain sweep did not reach its address.** `wavecli send tb1pvttrl... --onchain --sweep-all --amt 0` (185,000 sats) was marked `ENTRY_STATUS_COMPLETE`, and the activity entry shows the right destination. But its round transaction (`07c83f7f...`, block 333056) paid 185,000 sats to `tb1pmufds687...`, a different address, still unspent an hour later, and LND never saw the coins. Two earlier sends to LND (300,000 sats, and a 693,853-sat `--sweep-all`) arrived directly. We did not find the cause. Do not rely on on-chain sends from Ark in class.
- **A payment must leave at least 1,000 sats of change, or none.** Sending all but 482 sats failed: `change 482 is below minimum change amount 1000`. The operator's `min_vtxo_amount_sat` is 1000. To empty a wallet, use `--sweep-all` (on-chain), or leave 1,000 sats or more.
- **A new channel can only send.** The facilitator's LND must pay something out (for example into its own Wavelength wallet) before students can pay it.
- **The docs disagree on the Go version** (1.25, 1.26 or 1.27). The `Dockerfile` uses 1.27.3, and students build in Docker, so it does not matter for the lab.

## Lab 4: pay per use (tested 2026-12-01)

- **`fetch_l402` refuses local addresses.** In `@getalby/mcp` 1.1.2 it calls `assertPublicUrl` first: `Blocked request to non-public address (127.0.0.1)`. There is no setting to turn it off (`ALLOWED_HOSTS` is for another check). So the agent reaches aperture through a Cloudflare quick tunnel (`just lab4-tunnel`). With it, `fetch_l402` paid 10 sats from Lab 1's wallet in 627 ms.
- **A new tunnel address can fail for a minute on some computers.** Right after it started, `curl` on macOS got only IPv6 addresses from the system's DNS cache and could not connect; Node's `fetch` worked. `just lab4-tunnel` waits until the address answers.
- **An L402 token is reusable.** A paid token kept working for the same request; aperture's default expiry is one year. The lab sets `timeout: 60`: after 62 s the same token got 402, and lnget paid again by itself.
- **A wrong preimage gets 402 with a new invoice, not 401.** aperture treats it as "not authenticated".
- **lnget reuses its cached token.** A test with `--max-cost` below the price "worked" because no payment was needed. `lnget tokens clear` needs `--force` when not interactive.
- **lnget v1.1.0 shows a migration warning from its second run on:** `event logging unavailable (failed to run migration 000002_add_scheme.up.sql: ... duplicate column name: scheme)`. Payments and tokens still work; only its dashboard's event log is affected. `just lab4-lnget` hides the line.
- **lnget prints its whole help after a refused payment.** `just lab4-lnget` shows only the reason.
- **On Linux, `host.docker.internal` cannot reach a service on 127.0.0.1.** So the student's API runs in Docker on the regtest network, with no published port: aperture is the only way in, on every system. `just check-lab4` fails if the API's port is published.
- **aperture needs only two files from the shop node:** `tls.cert` and `invoice.macaroon`. `just up-lab4` copies them into aperture's volume, instead of mounting the whole LND data folder (which also holds `admin.macaroon`).
- **lnget can pay with a narrow macaroon:** `lncli bakemacaroon info:read offchain:read offchain:write onchain:read` worked for `lnget ln status` and paying.
- **x402 on Lightning: the spec exists, official code does not.** `scheme_exact_lnbtc.md` allows only mainnet and testnet; no `@x402` package or facilitator supports `lnbtc`. We first built the EVM version (test USDC on Base Sepolia, `@x402/*` 2.32.0): the 402 and the signature worked, but it needs Circle's faucet and is not about Lightning, so we dropped it.
- **x402-ln works on regtest.** With two LDK Server nodes and a channel, `x402-ln test` gave `60 passed, 0 failed, 1 warnings` (the warning: regtest is not in the spec). A payment proof used again, or on another URL, was refused (`duplicate_settlement`); of 3 concurrent redemptions, exactly one succeeded. `x402-ln serve` answers every path with a fixed JSON: it cannot front a real API.
- **x402 on Lightning can be built by hand in about 20 lines.** The `PAYMENT-SIGNATURE` header is base64 of `{"x402Version": 2, "accepted": <the accepts[0] from the 402, with its invoice>, "payload": {"preimage": "<64 hex>"}}`. We paid the invoice with `ldk-server-cli bolt11-send`, got the preimage from `ldk-server-cli get-payment-details <payment_id>` (for a BOLT11 payment, the payment id is the payment hash), and sent the header with `fetch`: the seller answered 200 with a `PAYMENT-RESPONSE` header. The same header again got `402` with `error: duplicate_settlement`. The seller's SQLite file (`/data/x402-replay.db`) then contains `lnbtc:<network genesis prefix>:<payment hash>`. A proof made for `/api/coffee` and sent to `/api/tea` got `invalid_exact_lnbtc_request_mismatch`, and still worked on `/api/coffee` afterwards. `just lab4b-bench` does all of this.
- **The request hash can be rebuilt by hand and found in the invoice.** `SHA-256` of the JSON `{"bodyHash":"e3b0c442...","domain":"x402:exact:lnbtc:bolt11:http:1","headers":[],"method":"GET","url":"<resource.url>"}` (keys in alphabetical order, no spaces) equals both `extra.requestHash` and the invoice's `description_hash` (`lncli decodepayreq`). The URL is the seller's `--public-url`, not the address the request was sent to.
- **Alby's x402 client speaks another Lightning dialect.** `@getalby/lightning-tools` 9.0.2 has `fetchWithX402`, but it looks for `accepts[].extra.paymentMethod === "lightning"` with an `extra.invoice`, and checks only the invoice amount. The official spec's scheme (`exact` on `lnbtc:...`, `paymentFlow: upfront`, request binding with `requestHash`) does not use `paymentMethod`. So Lab 1's agent cannot pay an x402-ln seller. Alby's MCP server 1.1.2 does not expose x402 anyway (only `fetch_l402`). The same library also has `fetchWithMpp` for the "Payment" scheme that aperture can speak (`enablempp`). In late 2026, "HTTP 402 on Lightning" is at least four formats: L402, x402 `lnbtc`, Alby's x402 dialect and MPP.
- **Building LDK Server needs OpenSSL's headers** (`libssl-dev`); the first build failed on `openssl-sys`. The Rust build cache grew by several GB.
- **LDK Server logs "Failed to retrieve fee rate estimates" again and again on a fresh regtest chain**, and falls back to 1 sat/vB. Harmless.
- **x402-ln binds a payment to the full URL.** `x402-ln serve --public-url` must be the address the payer uses (`http://ldk-receiver:4020` inside Docker).

## Lab 2b: moneydevkit surprises

- **`@moneydevkit/create` 0.22.0 ignores `--no-clipboard` and `--no-open`.** It copied the secrets to the clipboard and did not print the authorization link.
- **Its Next.js setup step fails.** The error is `ENOENT ... @moneydevkit/create/template`, because the published package has no template folder. Add the files by hand, as the docs show.
- **Cloudflare quick tunnels expire.** Ours stopped after a few hours with `Tunnel not found`, and every new tunnel gets a new address. moneydevkit must then be told the new address. So Lab 2b publishes the store on Vercel instead, at an address that does not change.
- **Saving orders to a file does not work on Vercel,** because a deployment's files do not persist. The Lab 2b store reads order status from moneydevkit (`getCheckout`), and fulfills orders in the signed webhook.
- **The checkout page from moneydevkit's docs fails to build with Cache Components.** The error is `Error occurred prerendering page "/checkout/[id]"`. The app from `create-next-app` 16.4.5 plus moneydevkit's plugin config has `cacheComponents: true`. The fix is to render the component that reads `params` inside `<Suspense>`.
- **moneydevkit has two kinds of webhook.** The app's webhook address (set by `@moneydevkit/create --webhook-url`) is where moneydevkit wakes the store's node: it posts to `ADDRESS/api/mdk`. A separate endpoint, added in the dashboard, receives signed `checkout.completed` events. If the first one points to an old address, creating a checkout fails with `Merchant webhook did not respond within the spin-up window`.
- **Vercel reads new environment variables only on a new deployment.** After adding `MDK_WEBHOOK_SECRET`, deploy again.
- **`vercel link` adds `VERCEL_OIDC_TOKEN` to `.env.local`.** It does not remove other lines.
- **Payments on signet staging failed (tested 2026-11-07).** The store's node registered with the staging LSP through LSPS4 (`[LSPS4 Client] register_node ... from peer 03fd9a37...` in the Vercel logs). The invoice carried a route hint through that LSP (`cumulo-mutinynet`), which has direct channels to the MutinyNet faucet's node. But paying from the faucet failed twice with `FailureReasonNoRoute`, and the LSP never called the store's `/api/mdk` to open the channel. The cause is outside the app. Mainnet was not tested.
- **`create-next-app` took 9.6 minutes on our test machine.** Do it before class.

## What gets installed

- **The `bitcoin/bitcoin` image is not from the Bitcoin Core project.** Its own page says it is unofficial, built by CI in `willcl-ark/bitcoin-core-docker` from Bitcoin Core's release binaries, checked against `guix.sigs`. The relay image `dockurr/strfry` is also a third-party build. Both can be replaced with `LNLABS_*_IMAGE`.
- **Three Lab 1 packages have install scripts**, all from `@getalby/mcp` → `websocket-polyfill` → `websocket`: `bufferutil`, `utf-8-validate` (native add-ons) and `es5-ext` (prints a message). With `ignore-scripts=true`, the first two load a prebuilt binary, or their JavaScript `fallback.js` where none exists (for example on Linux ARM64). So we turned install scripts off. Our own check no longer imports `websocket-polyfill`: Node.js 22 has `WebSocket` built in.

- **LNbits calls outside services by default.** Its background tasks fetch the bitcoin price (`price.lnbits.com`, and exchange-rate APIs) and refresh its extension catalogs from GitHub every 10 minutes. Our monitor saw connections to both within 90 seconds of starting. Setting `LNBITS_EXTENSIONS_MANIFESTS=[]` from the start breaks extension installs (`Release not found`), because LNbits checks each release against the catalog. So the compose files turn off the price lookups, and the setup scripts turn off the catalogs after installing (`PATCH /admin/api/v1/settings`). After that, a 330-second watch saw no public connections from any lab container.

## Other agents (Codex, Gemini CLI, Grok Build)

- **Gemini CLI 0.68.0 cuts `mcp add -e` values at the second `=`.** Its code does `const [key, value] = curr.split("=")`. An NWC connection string has `relay=` and `secret=`, so only 92 of its 184 characters were saved, and the wallet's MCP server stopped with `No relay URL found in connection string`. `gemini mcp list` showed only `Disconnected`. `just lab1-mcp gemini` writes `~/.gemini/settings.json` directly instead. Codex and Grok Build saved the full value.
- **Gemini CLI starts no MCP server in an untrusted folder,** not even user-level ones. `gemini mcp list` shows `Disabled`. Its docs mention a `gemini trust` command, but version 0.68.0 does not have one: use the first-run question or `/permissions trust`.
- **Grok Build also loads Claude Code's MCP servers** from `~/.claude.json` and `.mcp.json`, as `grok mcp doctor` shows. Project-scoped servers need a trusted folder.
- **Antigravity CLI replaced Gemini CLI for unpaid and Google One accounts on 2026-06-18,** according to Google's docs. It has no `mcp add` command; servers go in `~/.gemini/config/mcp_config.json`. Not tested.
- **The chat pages cannot do the labs.** chatgpt.com, gemini.google.com and grok.com cannot run local commands or start a local (stdio) MCP server.

## Testing with `claude -p`

- **`claude -p` can stay attached to a server that the agent started.** The store worked after about 30 seconds, but the command did not return. This affected only our automated test.
- **It waits up to the background time limit (10 minutes).** It returns only when Claude Code's background limit stops the agent's store. `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=5000` did not change this in Claude Code 2.1.331. What worked: `--append-system-prompt` telling the agent that a script starts the store, so it stops its own copy before it finishes. The student prompts stay unchanged.

## Lab 4 warning (found during Lab 1 research)

- **`fetch_l402` in `@getalby/mcp` 1.1.2 refuses non-public addresses.** `assertPublicUrl` blocks `localhost` and private IPs. A local regtest API cannot be fetched directly with this tool.
