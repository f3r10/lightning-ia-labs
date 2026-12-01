# What gets installed, and how to check it yourself

You should know what runs on your computer before you run it. This page lists everything the labs download and write, who publishes it, and how to check it. It also shows how to do each step yourself, and how to remove everything at the end.

The short version:

- Labs 1 and 2a run on **regtest**, a private test network on your own computer. Its coins have no value. No real wallet and no real key is needed.
- Every Docker image is pinned by **digest**, and every npm package by **exact version and integrity hash**.
- **npm install scripts are turned off.** No package runs code while it installs.
- Every port listens on **127.0.0.1** only. Other computers cannot reach it.
- After setup, **the lab containers make no connections to the internet.** We measured it, and you can too: `just netwatch`.
- Only optional steps use real money or third-party accounts, and they are marked clearly.

## Look before you install

These commands only read. They download and change nothing.

| Command | What it shows |
| --- | --- |
| `just doctor` | The tools you have, free disk space, busy ports, which images are already downloaded |
| `just plan lab1` | What `just up-lab1` would download (with sizes), write, and connect to. Also `regtest`, `lab2` and `lab2b` |
| `just --show up-lab1` | The recipe itself |
| `just --dry-run up-lab1` | The exact commands it would run, in order, without running them |
| `just netwatch 120` | For 120 seconds, any connection from the running lab containers to the internet |

Every recipe is a short wrapper around plain `docker compose`, `node` and `bash` commands, in the `justfile` and in the `scripts/` folders. You can run them one by one instead of using `just`.

## What you install yourself

The labs never install these for you. Get them from their official sources, and verify them the way you usually do.

| Tool | Official source | Notes |
| --- | --- | --- |
| Docker Desktop or Docker Engine with Compose v2 | https://docs.docker.com/get-docker/ | |
| git | https://git-scm.com | |
| Node.js 22 or newer | https://nodejs.org | Release files are signed; see "Verifying binaries" on that site |
| just | https://github.com/casey/just | Prebuilt releases with checksums, or `cargo install just`, or your package manager |
| A coding agent | see [other-agents.md](other-agents.md) | Some installers are `curl ... \| bash`. You can download the script, read it, then run it |

## Docker images

`docker compose` checks each image against its pinned digest, and refuses an image whose content is different.

To look at an image before you download it:

```bash
docker buildx imagetools inspect bitcoin/bitcoin:31.2@sha256:e1311441eb589e69588060cc7cc0868bc999ab1f359160d7c31fd6d16862a92d
```

**One image is built, not downloaded: Wavelength (Lab 3b).** Lightning Labs publishes no Docker image for it. `just up-lab3b` builds `lightning-ia-labs/waved` on your computer with [our build file](../labs/03-wallet-in-your-app/wavelength/Dockerfile): it fetches release v0.2.1 by its exact commit from GitHub, and uses `golang` and `alpine` base images pinned by digest. It is a short file: read it before you run it.

### Use your own images

Two of the images are not built by the project that wrote the software: Bitcoin Core (`bitcoin/bitcoin`) and the relay (`dockurr/strfry`). See the table below. If you prefer, build or choose your own image and set its variable before you start:

```bash
export LNLABS_BITCOIND_IMAGE=my-bitcoind:31.2
just up
```

The variables are `LNLABS_BITCOIND_IMAGE`, `LNLABS_LND_IMAGE`, `LNLABS_RELAY_IMAGE`, `LNLABS_LNBITS_IMAGE`, `LNLABS_NODE_IMAGE`, `LNLABS_WAVED_IMAGE` (Lab 3b; it must provide `waved` and `wavecli`), `LNLABS_APERTURE_IMAGE`, `LNLABS_CLOUDFLARED_IMAGE`, `LNLABS_LNGET_IMAGE` (Lab 4) and `LNLABS_X402LN_IMAGE` (Lab 4b; it must provide `ldk-server`, `ldk-server-cli` and `x402-ln`). Your image must work with the same command line and paths as the default one. For example, a Bitcoin Core image must provide `bitcoind` and `bitcoin-cli`, and keep its data in `/home/bitcoin/.bitcoin`. Read `infra/regtest/docker-compose.yml` for each service's flags and paths. Then run `just check-lab1` or `just check-lab2` to see that everything still works.

## npm packages

- `npm ci` installs the exact versions in `package-lock.json`, and checks each package against its integrity hash.
- `.npmrc` in each Node.js folder sets `ignore-scripts=true`, so packages do not run install scripts.
- To check the registry signatures yourself: `cd labs/01-agent-with-a-budget && npm audit signatures`. On 2026-11-19 it reported 142 packages with verified registry signatures, and 31 with verified attestations.

**Three Lab 1 packages have install scripts, and none of them runs.** They come from Alby's MCP server (`@getalby/mcp` → `websocket-polyfill` → `websocket`):

- `bufferutil` and `utf-8-validate` would compile a native add-on. Without their scripts, they use the prebuilt binary shipped in the package if there is one for your system, or else their plain JavaScript version (`fallback.js`). Both work.
- `es5-ext` only prints a message in its install script.

## What the containers contact while they run

Downloads happen only during setup: the images from Docker Hub, the npm packages, and the LNbits extensions from GitHub (exact release archives). After that, nothing in Labs 1 and 2 needs the internet.

**Lab 3 runs on public test networks, so it does use the internet while it runs.** Lab 3a's page talks to Breez's regtest services. In Lab 3b, each Wavelength wallet stays connected to Lightning Labs' signet Ark operator (`signet.wavelength.lightning.finance`) and swap server (`swap.signet.wavelength.lightning.finance`), and reads the chain from `mempool-signet.testnet.lightningcluster.com`. The facilitator's signet Lightning node also joins the signet peer-to-peer network, and connects to Lightning Labs' Loop signet node. None of them needs an account or an API key.

**Lab 4 stays on regtest, with one exception you choose.** aperture, lnget and the x402 demo talk only to the regtest nodes. But `just lab4-tunnel` opens a Cloudflare quick tunnel (no account), and **while it runs, aperture is reachable from the whole internet** at a random `trycloudflare.com` address. Only aperture goes through it: not your API, not the Lightning nodes. Anyone can ask it for an invoice; nobody gets your API's answer without paying, and the payments are regtest. `just down-lab4` stops it.

**LNbits calls outside services by default,** and the labs turn this off:

- With its default settings, LNbits asks price services for the bitcoin exchange rate (for example `price.lnbits.com`), and downloads its extension catalogs from GitHub every 10 minutes. In our test, it connected to both within 90 seconds of starting.
- The compose files turn off the price lookups (`LNBITS_PRICE_AGGREGATOR_ENABLED=false`, `LNBITS_EXCHANGE_RATE_PROVIDERS=[]`).
- The setup scripts turn off the catalogs after installing the extensions, because LNbits checks each release against the catalog when it installs it.

**What we measured (2026-11-19):** after setup, we watched every lab container for 330 seconds while running Lab 1, and again for Lab 2. No container connected to a public address: not bitcoind, the two LND nodes, the relay, LNbits or the reference store.

Measure it yourself while you work. It reads each container's connection table five times a second, and changes nothing:

```bash
just netwatch 300
```

Bitcoin Core and LND do not look for peers on regtest. If you use your own images, run `just netwatch` again.

Your coding agent is not a container of the labs: it sends your prompts, and the files it reads, to its provider.

## MCP: what changes in your agent's settings

Only Lab 1 and Lab 3b touch your agent. Lab 1 does it only when you run `just lab1-mcp` (or `just lab1-mcp-claude-code`). It adds one MCP server entry, which contains that connection's string. You choose where:

- `user` scope (the default): in the agent's settings in your home folder. The agent sees the wallet in every folder.
- `project` scope: in this folder only, in a file that git ignores. Start your agent from this folder.

```bash
just lab1-mcp-claude-code alby-lab1 project   # writes .mcp.json here; Claude Code asks you to approve it
just lab1-mcp gemini alby-lab1 project        # writes .gemini/settings.json here
just lab1-mcp grok alby-lab1 project          # writes .grok/config.toml here; Grok needs the folder trusted
```

Codex only has user scope in this helper.

Lab 3b adds one more, only when you run `just lab3b-mcp claude-code`: the entry `wavelength-lab3b`, in Claude Code's user scope. It holds **no secret**: it runs `docker exec ... wavecli mcp serve`, and the wallet's key stays inside Docker. By default that key is read-only. `just lab3b-mcp config` writes the same entry to a file instead, for other agents.

Lab 4 adds nothing to your agent: it uses Lab 1's MCP server (`fetch_l402`), and lnget runs from your agent's shell through `just lab4-lnget`.

Every entry the helpers add is listed in `.lnlabs/mcp-added.json` (no secrets), so `just uninstall` can remove exactly those.

## Remove everything

```bash
just uninstall       # shows the list; removes nothing
just uninstall yes   # removes it
```

It stops the containers, and deletes the Docker volumes, the pinned images, `node_modules`, the local `.env` files and the MCP entries that the helpers added. It also lists what it does not remove: the tools you installed yourself, the npm cache, your own code and your accounts.

## Isolation

See [security.md](security.md#6-where-to-run-the-labs). In short: the labs need no real wallet, so keep real wallets and seed phrases off the computer you use for them. If you want more separation, use a separate user account or a virtual machine.

## Inventory

This part is generated from the compose files and lockfiles. A check fails when it no longer matches them.

<!-- inventory:start (generated by: just inventory) -->

### Docker images

Each downloaded image is pinned by tag and digest. Docker refuses an image whose content does not match the digest. Three images are not downloaded: `just up-lab3b`, `just up-lab4` and `just up-lab4b` build Wavelength, lnget and x402-ln on your computer from pinned commits, with base images pinned by digest.

| Image | Pinned reference | Who publishes it | Source | Replace it with |
| --- | --- | --- | --- | --- |
| `lightninglabs/lnd` | `lightninglabs/lnd:v0.21.6-beta@sha256:54b3c87ad0bc3fea3fab8af23ace6421147ea97e6b56bf3911592d7853c185b8` | Official, by Lightning Labs. | https://github.com/lightningnetwork/lnd | `LNLABS_LND_IMAGE` |
| `bitcoin/bitcoin` | `bitcoin/bitcoin:31.2@sha256:e1311441eb589e69588060cc7cc0868bc999ab1f359160d7c31fd6d16862a92d` | Unofficial: built by CI in willcl-ark/bitcoin-core-docker, not by the Bitcoin Core project. Its Debian images use Bitcoin Core's release binaries, checked against guix.sigs during the build. | https://github.com/willcl-ark/bitcoin-core-docker | `LNLABS_BITCOIND_IMAGE` |
| `dockurr/strfry` | `dockurr/strfry:1.1.3@sha256:599ab3500dbfbe6cb78c668e1892cd9802c192d066df4660e8e3175034a8344d` | Third party: dockur builds it from source in CI. Not by strfry's author (hoytech). | https://github.com/dockur/strfry (upstream: https://github.com/hoytech/strfry) | `LNLABS_RELAY_IMAGE` |
| `lnbits/lnbits` | `lnbits/lnbits:v1.6.2@sha256:284b9c2a0df9a1f867b4c52b694699fccade513c09368879922ff90bc7bf850e` | Official, by LNbits. | https://github.com/lnbits/lnbits | `LNLABS_LNBITS_IMAGE` |
| `node` | `node:22.21.1-alpine@sha256:0340fa682d72068edf603c305bfbc10e23219fb0e40df58d9ea4d6f33a9798bf` | Docker Official Image. | https://github.com/nodejs/docker-node | `LNLABS_NODE_IMAGE` |
| `lightning-ia-labs/waved` | `lightning-ia-labs/waved:v0.2.1-lab` | Built on your computer by `just up-lab3b`, from Wavelength's source (by Lightning Labs). Not downloaded. | https://github.com/lightninglabs/wavelength (our build file: `labs/03-wallet-in-your-app/wavelength/Dockerfile`) | `LNLABS_WAVED_IMAGE` |
| `lightninglabs/aperture` | `lightninglabs/aperture:v0.6.0@sha256:fe15525955df61af74ed6aab60f477e9282d777053a5ceff000c7f0c069d6057` | Official, by Lightning Labs. | https://github.com/lightninglabs/aperture | `LNLABS_APERTURE_IMAGE` |
| `cloudflare/cloudflared` | `cloudflare/cloudflared:2026.11.2@sha256:55c7e3e8d89d5e8d20b75a82f3602cbf98e06db406e73e282073cfdc5a9a3af6` | Official, by Cloudflare. | https://github.com/cloudflare/cloudflared | `LNLABS_CLOUDFLARED_IMAGE` |
| `lightning-ia-labs/lnget` | `lightning-ia-labs/lnget:v1.1.0-lab` | Built on your computer by `just up-lab4`, from lnget's source (by Lightning Labs). Not downloaded. | https://github.com/lightninglabs/lnget (our build file: `labs/04-pay-per-use/lnget/Dockerfile`) | `LNLABS_LNGET_IMAGE` |
| `lightning-ia-labs/x402-ln` | `lightning-ia-labs/x402-ln:ed8c0fb-lab` | Built on your computer by `just up-lab4b`, from LDK Server (by the LDK project) and x402-ln (a community tool by benthecarman). Not downloaded. | https://github.com/lightningdevkit/ldk-server and https://github.com/benthecarman/x402-ln-tools (our build file: `labs/04-pay-per-use/x402-ln/Dockerfile`) | `LNLABS_X402LN_IMAGE` |

### Ports

Every port listens on 127.0.0.1 only, so other computers cannot reach it.

| Port | Service | Lab |
| --- | --- | --- |
| 127.0.0.1:7777 | relay | regtest |
| 127.0.0.1:5001 | lnbits-agent | lab1 |
| 127.0.0.1:5002 | lnbits-shop | lab2 |
| 127.0.0.1:3002 | store-solution | lab2 |
| 127.0.0.1:10031 | wallet | lab3b |
| 127.0.0.1:8081 | aperture | lab4 |
| 127.0.0.1:4020 | ldk-receiver | lab4b |

### npm packages

**labs/01-agent-with-a-budget**: 142 packages, exact versions and integrity hashes in `package-lock.json`.

- Direct dependencies: `@getalby/mcp@1.1.2`, `@getalby/sdk@9.0.0`, `@modelcontextprotocol/sdk@1.32.2`, `nostr-tools@2.25.5`
- Install scripts: turned off by `.npmrc` (`ignore-scripts=true`). Packages that have one: `bufferutil`, `es5-ext`, `utf-8-validate`.

**labs/02-sell/solution/store**: 29 packages, exact versions and integrity hashes in `package-lock.json`.

- Direct dependencies: `qrcode@1.5.4`
- Install scripts: turned off by `.npmrc` (`ignore-scripts=true`). Packages that have one: none.

**labs/02-sell/solution/mdk-store**: 516 packages, exact versions and integrity hashes in `package-lock.json`.

- Direct dependencies: `@moneydevkit/core@0.22.0`, `@moneydevkit/nextjs@0.22.0`, `next@16.4.5`, `react@19.3.0`, `react-dom@19.3.0`, `standardwebhooks@1.1.1`, `@types/node@20.19.43`, `@types/react@19.3.0`, `@types/react-dom@19.3.0`, `eslint@9.39.5`, `eslint-config-next@16.4.5`, `typescript@5.9.3`
- Install scripts: turned off by `.npmrc` (`ignore-scripts=true`). Packages that have one: none.

**labs/03-wallet-in-your-app**: 85 packages, exact versions and integrity hashes in `package-lock.json`.

- Direct dependencies: `@breeztech/breez-sdk-spark@0.28.6`, `@scure/bip39@2.4.0`, `qrcode@1.5.4`, `playwright-core@1.65.1`
- Install scripts: turned off by `.npmrc` (`ignore-scripts=true`). Packages that have one: `better-sqlite3`.

### Per lab

**Shared regtest stack (just up)**

- Writes: Docker volumes lnlabs-bitcoind, lnlabs-lnd-shop, lnlabs-lnd-customer, lnlabs-relay.
- Connects to: Docker Hub (registry-1.docker.io), only to download the images.
- Accounts: none.

**Lab 1: Agent with a budget (just up-lab1)**

- Writes: labs/01-agent-with-a-budget/.env and .state/ (your local test secrets); labs/01-agent-with-a-budget/node_modules/; Docker volume lnlabs-lnbits-agent; Only when you run just lab1-mcp: one MCP entry in your agent's settings (user scope: in your home folder; project scope: in this folder).
- Connects to: Docker Hub, to download the images; the npm registry (registry.npmjs.org), to download the packages; github.com, once during setup, for the LNbits extension nwcprovider 1.1.3 (exact release archive).
- Accounts: none.

**Lab 2a: Sell with LNbits (just up-lab2)**

- Writes: labs/02-sell/.env; Docker volume lnlabs-lnbits-shop; LNbits extensions tpos, events, inventory and orders, downloaded from GitHub into that volume; Only when you run just lab2-solution: labs/02-sell/solution/store/node_modules/ (the QR code package); Only if your agent installs packages for your store: labs/02-sell/my-store/node_modules/.
- Connects to: Docker Hub, to download the images; github.com, once during setup, for the four LNbits extensions (exact release archives); the npm registry, only when you run just lab2-solution, or when your agent installs a package.
- Accounts: none.

**Lab 2b: Sell with moneydevkit (optional)**

- Writes: your own my-store folder, outside this repository; my-store/.env.local, with your moneydevkit secrets.
- Connects to: the npm registry; moneydevkit (moneydevkit.com) and its Lightning service provider, on mainnet; Vercel.
- Runs with npx: `create-next-app@16.4.5`, `vercel@65.12.1`, `@moneydevkit/create@0.22.0`.
- Accounts: Vercel (free account); moneydevkit (free account).

**Lab 3a: A wallet in your app (just up-lab3)**

- Writes: labs/03-wallet-in-your-app/node_modules/ (the Breez SDK, the BIP39 wordlist, qrcode, and playwright-core for the checks); Your agent's wallet in labs/03-wallet-in-your-app/my-wallet/; Only when you run just check-lab3-features: labs/03-wallet-in-your-app/.check-wallets.json (the 12 words of two test wallets); In your browser: the wallets' data for localhost:3003; in your password manager: the passkeys you create.
- Connects to: the npm registry, once, to download the packages; Breez's regtest network, run by Lightspark: 0.spark.lightspark.com, spark-operator.breez.technology, 2.spark.flashnet.xyz and api.lightspark.com; app.lightspark.com/regtest-faucet, when you ask for test coins.
- Accounts: none.

**Lab 3b: An Ark wallet in your app, with Wavelength (just up-lab3b)**

- Writes: the Docker image lightning-ia-labs/waved, built on your computer from Wavelength's source (about 3 minutes, about 270 MB); Docker volumes lab3b_wallet-data and lab3b_friend-data: two signet wallets, each with its keys and a random password that never leaves the volume; labs/03-wallet-in-your-app/.env.lab3b: the prize app's key, a macaroon that can only check the balance and pay; your own prize app in labs/03-wallet-in-your-app/my-prize-app/; Only with just lab3b-mcp: an MCP server entry in your agent's settings (no secret in it).
- Connects to: GitHub (github.com/lightninglabs/wavelength), Docker Hub and the Go module proxy (proxy.golang.org), once, to build the image; Lightning Labs' signet services: signet.wavelength.lightning.finance (the Ark operator) and swap.signet.wavelength.lightning.finance (Lightning swaps); mempool-signet.testnet.lightningcluster.com, to read the signet chain; robinet.eldamar.icu, a third-party signet faucet, when you run just lab3b-fund.
- Accounts: none.

**Lab 3b, facilitator only: a Lightning node on signet (just signet-ln-up)**

- Writes: Docker volumes signet-lightning_bitcoind-data (about 5.5 GB: the signet chainstate, and the last 550 MB of blocks) and signet-lightning_lnd-data (LND, with no seed backup: signet coins only).
- Connects to: the signet peer-to-peer network, to sync (about 35 minutes the first time); Lightning Labs' Loop signet node (50.112.25.211:9735), for the channel.
- Accounts: none.

**Lab 4a: Pay per use with L402 (just up-lab4)**

- Writes: the Docker image lightning-ia-labs/lnget, built on your computer from lnget's source (about 1 minute); Docker volumes lnlabs-aperture (aperture's database, and the shop node's tls.cert and invoice.macaroon), lnlabs-lnget (lnget's tokens) and lnlabs-lnget-key (a macaroon for the customer node that can pay invoices only); your own API in labs/04-pay-per-use/my-api/.
- Connects to: Docker Hub, GitHub and the Go module proxy (proxy.golang.org), once, to download aperture and build lnget; Only with just lab4-tunnel: Cloudflare (a free quick tunnel, no account), which makes aperture reachable from the internet while it runs.
- Accounts: none.

**Lab 4b, facilitator demo: x402 on Lightning (just up-lab4b)**

- Writes: the Docker image lightning-ia-labs/x402-ln, built on your computer from source (about 5 minutes, a few GB of build cache, about 220 MB image); Docker volumes lnlabs-ldk-receiver and lnlabs-ldk-payer: two LDK Server nodes on regtest, and the seller's list of used payments.
- Connects to: GitHub, Docker Hub, Debian's package servers and crates.io, once, to build the image.
- Accounts: none.

<!-- inventory:end -->
