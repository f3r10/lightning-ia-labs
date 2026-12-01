# Versions

Everything below was checked on **2026-11-04**. Tools change quickly, so check again before each course edition.

## Command runner

| Tool | Version | Notes |
| --- | --- | --- |
| just | 1.59.0 | Runs every command in the `justfile`. Recipe groups need just 1.27 or newer. |

## Shared regtest stack

| Tool | Version | Pinned digest | Network |
| --- | --- | --- | --- |
| Bitcoin Core (`bitcoin/bitcoin`) | 31.2 | `sha256:e1311441eb589e69588060cc7cc0868bc999ab1f359160d7c31fd6d16862a92d` | regtest |
| LND (`lightninglabs/lnd`) | v0.21.6-beta | `sha256:54b3c87ad0bc3fea3fab8af23ace6421147ea97e6b56bf3911592d7853c185b8` | regtest |
| strfry relay (`dockurr/strfry`) | 1.1.3 | `sha256:599ab3500dbfbe6cb78c668e1892cd9802c192d066df4660e8e3175034a8344d` | local |

## Lab 1

| Tool | Version | Notes |
| --- | --- | --- |
| LNbits (`lnbits/lnbits`) | v1.6.2, `sha256:284b9c2a0df9a1f867b4c52b694699fccade513c09368879922ff90bc7bf850e` | Latest stable. v1.7.0-rc1 also exists, but it is a release candidate. |
| LNbits NWC Service Provider extension | 1.1.3 | Works with LNbits 1.4.0 up to 1.7.0-rc1. Version 1.2.0 needs LNbits 1.7.0-rc1 or newer. |
| `@getalby/mcp` | 1.1.2 | Tools: `get_wallet_service_info`, `get_info`, `make_invoice`, `pay_invoice`, `get_balance`, `lookup_invoice`, `list_transactions`, `fetch_l402`, `fiat_to_sats`, `parse_invoice`, `request_invoice`. Installed from the lab's `package-lock.json`. |
| `@getalby/sdk` | 9.0.0 | Used by the check. The MCP server has its own copy, version 5.1.2. |
| `@modelcontextprotocol/sdk` | 1.32.2 | Used by the reference solution. |
| Alby Hub | v1.24.4 | Evaluated from its source only. Not used. See `GOTCHAS.md`. |

## Lab 2

| Tool | Version | Notes |
| --- | --- | --- |
| LNbits extensions | `tpos` 1.6.1, `events` 1.6.9, `inventory` 0.3.1, `orders` 0.1.0 | Exact catalog versions that work with LNbits 1.6.2. |
| `node` image | 22.21.1-alpine, `sha256:0340fa682d72068edf603c305bfbc10e23219fb0e40df58d9ea4d6f33a9798bf` | Runs the reference store. |
| `qrcode` | 1.5.4 | QR codes in the reference store. 29 packages in total, none with an install script. Installed by `just lab2-solution`. |
| `@moneydevkit/nextjs`, `@moneydevkit/create`, `@moneydevkit/core` | 0.22.0 | Published 2026-08-10. Tested on mainnet (2026-11-25): checkout and order status work, with no payment. Earlier on signet staging, payment failed (see `GOTCHAS.md`). |
| `@moneydevkit/lightning-js` | 0.1.87 | Installed by `@moneydevkit/nextjs` 0.22.0. Uses LSPS4 through a forked ldk-node. |
| `standardwebhooks` | 1.1.1 | Verifies moneydevkit's webhook signatures. |
| Next.js (`create-next-app`) | 16.4.5 | With React 19.3.0. Creating an app took 9.6 minutes on our test machine. |
| Vercel CLI (`vercel`) | 65.12.1 | Used to link, set environment variables and deploy. |

## Other agents

Tested only for connecting the Lab 1 wallet (`just lab1-mcp`). See `other-agents.md`.

| Tool | Version | Notes |
| --- | --- | --- |
| Codex CLI (`@openai/codex`) | 0.169.0 | `codex mcp add` saves the full connection string. |
| Gemini CLI (`@google/gemini-cli`) | 0.68.0 | `mcp add -e` cuts values at the second `=`, so the helper writes `settings.json` directly. |
| Grok Build (`grok`) | 1.0.70 | `grok mcp doctor` started the wallet server and found 11 tools. |
| Antigravity CLI | not tested | Config file only: `~/.gemini/config/mcp_config.json`. |

## Lab 3

| Tool | Version | Notes |
| --- | --- | --- |
| `@breeztech/breez-sdk-spark` | 0.28.6 | The wallet. Its web build runs in the browser with no bundler. Regtest needs no API key. It pulls in `better-sqlite3`, whose install script stays off: only the Node build needs it, not the web build. |
| `@scure/bip39` | 2.4.0 | Only its English wordlist file is served to the page. The page makes the 12 words itself. |
| `qrcode` | 1.5.4 | The wallet's server draws invoice QR codes. |
| `playwright-core` | 1.65.1 | Drives your installed Google Chrome in the checks. Downloads no browser. |

### Lab 3b: Wavelength (checked 2026-11-29)

| Tool | Version | Notes |
| --- | --- | --- |
| Wavelength (`lightninglabs/wavelength`) | v0.2.1, commit `76fabd09430b476367145009441e6622a5e2e12c` (released 2026-10-31) | MIT. An Ark wallet with Lightning through swaps. Its docs call it "alpha software". v0.2.0 (2026-10-23) was its "first public mainnet release"; mainnet needs `--allow-mainnet`. No official Docker image: `labs/03-wallet-in-your-app/wavelength/Dockerfile` builds `lightning-ia-labs/waved:v0.2.1-lab` from that commit, with the tags `wavewalletrpc swapruntime` that the wallet verbs (`create`, `balance`, `send`, `recv`), the HTTP gateway's `/v1/wallet/*` routes and `wavecli mcp serve` need. The build took 2 min 52 s. |
| `golang` image (build stage) | 1.27.3-alpine, `sha256:fa3d596898d9f126af7c01d14ee7597bab3f39cccf392ef36b69fe77cd681f18` | The version Wavelength's own `Dockerfile` names; we pin it by digest. |
| `alpine` image (runtime) | 3.21, `sha256:bc21487101ae47172509130ee1092cc273a831968d64b617776d1f69c81e42ab` | The version Wavelength's own `Dockerfile` names; we pin it by digest. |
| Facilitator's signet Lightning node | Bitcoin Core 31.2 and LND v0.21.6-beta, the same pinned images as the regtest stack | `infra/signet-lightning/`. Pruned (`prune=550`). First sync 33 minutes; about 5.5 GB on disk (4.6 GB is the chainstate). A 1,000,000-sat channel to the Loop signet node. |
| Network | signet (the default signet, block ~333,000) | Built-in endpoints: Ark `signet.wavelength.lightning.finance:443`, swap `swap.signet.wavelength.lightning.finance:443`, Esplora `https://mempool-signet.testnet.lightningcluster.com/api`. No API key and no account. |
| Signet faucet | https://robinet.eldamar.icu/ | Linked from Wavelength's docs. Third-party. Pays 0.01 signet BTC per request, after a 26-bit SHA-256 proof of work. |

## Lab 4 (checked 2026-12-01)

| Tool | Version | Notes |
| --- | --- | --- |
| aperture (`lightninglabs/aperture`) | v0.6.0, `sha256:fe15525955df61af74ed6aab60f477e9282d777053a5ceff000c7f0c069d6057` | MIT. The L402 gateway. Official image for amd64 and arm64. Works on regtest with `authenticator.network: regtest`. It sends both `WWW-Authenticate: LSAT ...` and `L402 ...`. |
| lnget (`lightninglabs/lnget`) | v1.1.0, commit `c855f418fc6eb872921f09f85b56d185af0e197e` (2026-03-20) | MIT. No official image: `labs/04-pay-per-use/lnget/Dockerfile` builds `lightning-ia-labs/lnget:v1.1.0-lab` (about 1 minute). `--max-cost` (default 1000 sats), token cache per domain, `lnget mcp serve`. |
| cloudflared (`cloudflare/cloudflared`) | 2026.11.2, `sha256:55c7e3e8d89d5e8d20b75a82f3602cbf98e06db406e73e282073cfdc5a9a3af6` | A free quick tunnel (no account), only for `fetch_l402`. |
| `@getalby/mcp` | 1.1.2 (Lab 1) | `fetch_l402` still exists, but refuses every non-public address (`assertPublicUrl`), with no setting to change it. |
| Lightning Agent Tools (`lightninglabs/lightning-agent-tools`) | v0.2.5 | Skills for agents (lnget, aperture, ...) and a read-only MCP server. Its `versions.env` pins aperture v0.4.2; we use v0.6.0. Not used directly. |
| x402 spec (`x402-foundation/x402`) | spec v2; `@x402/*` 2.32.0 on npm | Run by the x402 Foundation (Linux Foundation). Lightning: `specs/schemes/exact/scheme_exact_lnbtc.md` (Block, 2026-09-24) defines only mainnet and testnet, and the repo has no Lightning code. No `@x402` npm package mentions `lnbtc`. |
| x402-ln-tools (`benthecarman/x402-ln-tools`) | commit `ed8c0fbec8eacbc3663bbde278bc8928296ea74a` (2026-10-03, 3 commits) | MIT. Community tool for the `lnbtc` scheme: `check`, `test`, `pay`, `serve`. Accepts regtest and signet with a warning. LDK Server only. |
| LDK Server (`lightningdevkit/ldk-server`) | commit `08316de8795a759eee08dc3873d32f980fbd0fe0` (2026-09-29) | The commit x402-ln-tools pins. `labs/04-pay-per-use/x402-ln/Dockerfile` builds both into `lightning-ia-labs/x402-ln:ed8c0fb-lab` (4 min 23 s, about 220 MB, with `rust:1.99.1-slim-bookworm` and `debian:bookworm-slim` pinned by digest). |
