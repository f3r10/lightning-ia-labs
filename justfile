# One entry point for every command. Run "just" to see them all.
# Install just: https://just.systems (on a Mac: brew install just)

set shell := ["bash", "-euo", "pipefail", "-c"]

regtest := "docker compose -f infra/regtest/docker-compose.yml"
lab1_dir := "labs/01-agent-with-a-budget"
lab1 := "docker compose -f " + lab1_dir + "/docker-compose.yml"
lab2_dir := "labs/02-sell"
lab2 := "docker compose -f " + lab2_dir + "/docker-compose.yml"
lab3_dir := "labs/03-wallet-in-your-app"
lab4_dir := "labs/04-pay-per-use"

# Your own recipes, for example a facilitator's demo helpers. local.just is not in git.
import? 'local.just'

# Show every command
[private]
default:
    @just --list --unsorted

# ---- Before you install: look first, and remove it all later ----

# Read-only: show what is installed, free disk space and busy ports
[group('setup')]
doctor:
    @node infra/tools.mjs doctor

# Read-only: what a lab would download and write. Example: just plan lab1 (regtest, lab1, lab2, lab2b, lab3, lab3b, signet-ln)
[group('setup')]
plan lab="lab1":
    @node infra/tools.mjs plan "{{lab}}"

# Remove everything the labs added. Without "yes" it only shows the list. Example: just uninstall yes
[group('setup')]
uninstall confirm="":
    @node infra/tools.mjs uninstall "{{confirm}}"

# Read-only: report any connection from the lab containers to the internet. Example: just netwatch 120
[group('setup')]
netwatch seconds="60":
    @infra/netwatch.sh "{{seconds}}"

# Update the generated part of docs/what-gets-installed.md
[group('setup')]
inventory:
    @node infra/tools.mjs inventory

# Fail if docs/what-gets-installed.md is out of date (used by CI)
[group('setup')]
check-inventory:
    @node infra/tools.mjs inventory --check

# ---- Shared regtest stack ----

# Start bitcoind, two Lightning nodes and the relay, with an open channel
[group('regtest')]
up:
    @{{regtest}} up -d --wait
    @infra/regtest/scripts/bootstrap.sh

# Stop everything but keep the data
[group('regtest')]
down:
    @{{lab1}} down 2>/dev/null || true
    @LNBITS_INVOICE_KEY=x {{lab2}} --profile solution down 2>/dev/null || true
    @{{regtest}} down

# Delete all local test data and start clean (regtest coins have no value)
[group('regtest')]
reset:
    @{{lab1}} down -v 2>/dev/null || true
    @LNBITS_INVOICE_KEY=x {{lab2}} --profile solution down -v 2>/dev/null || true
    @docker compose -f {{lab4_dir}}/docker-compose.yml --profile tunnel --profile tools down -v 2>/dev/null || true
    @docker volume rm lnlabs-lnget lnlabs-lnget-key >/dev/null 2>&1 || true
    @docker compose -f {{lab4_dir}}/x402-ln/docker-compose.yml down -v 2>/dev/null || true
    @if [ -f {{lab4_dir}}/my-gateway/docker-compose.yml ]; then docker compose -f {{lab4_dir}}/my-gateway/docker-compose.yml down -v 2>/dev/null || true; fi
    @{{regtest}} down -v
    @rm -rf {{lab1_dir}}/.state {{lab1_dir}}/.env {{lab2_dir}}/.env
    @echo "OK: everything was reset. Start again with: just up"

# Show which services are running, and the channel balance
[group('regtest')]
status:
    @{{regtest}} ps --format 'table {{{{.Service}}\t{{{{.Status}}'
    @infra/regtest/scripts/status.sh

# Show recent logs from the regtest stack
[group('regtest')]
logs:
    @{{regtest}} logs --tail 50

# Mine blocks on regtest. Example: just mine 6
[group('regtest')]
mine blocks="1":
    @infra/regtest/scripts/mine.sh "{{blocks}}"

# Pay an invoice from the customer node. Example: just pay lnbcrt...
[group('regtest')]
pay invoice:
    @infra/regtest/scripts/pay.sh "{{invoice}}"

# Create an invoice on the shop node. Example: just invoice 1000
[group('regtest')]
invoice amount memo="just invoice":
    @infra/regtest/scripts/invoice.sh "{{amount}}" "{{memo}}"

# Show what an invoice asks for: amount, description, expiry. Example: just decode lnbcrt...
[group('regtest')]
decode invoice:
    @infra/regtest/scripts/decode.sh "{{invoice}}"

# ---- Lab 1: agent with a budget ----

# Start the Lab 1 wallet
[group('lab 1')]
up-lab1: up
    @cd {{lab1_dir}} && npm ci --ignore-scripts --no-audit --no-fund --silent
    @{{lab1}} up -d
    @node {{lab1_dir}}/scripts/setup.mjs

# Stop the Lab 1 wallet
[group('lab 1')]
down-lab1:
    @{{lab1}} down

# Create an NWC connection. Example: just lab1-connection 1000 alby-readonly balance,info daily
[group('lab 1')]
lab1-connection budget="1000" name="alby-lab1" permissions="all" renew="never":
    @node {{lab1_dir}}/scripts/create-connection.mjs "{{budget}}" "{{name}}" "{{permissions}}" "{{renew}}"

# Create the small and the large invoice on the shop node
[group('lab 1')]
lab1-invoices:
    @node {{lab1_dir}}/scripts/make-invoices.mjs

# Connect the wallet to Claude Code. Example: just lab1-mcp-claude-code alby-live
[group('lab 1')]
lab1-mcp-claude-code name="alby-lab1" scope="user":
    @node {{lab1_dir}}/scripts/connect-mcp.mjs claude-code "{{name}}" "{{scope}}"

# Connect the wallet to an agent: claude-code, codex, gemini or grok. Example: just lab1-mcp codex alby-lab1 user
[group('lab 1')]
lab1-mcp agent name="alby-lab1" scope="user":
    @node {{lab1_dir}}/scripts/connect-mcp.mjs "{{agent}}" "{{name}}" "{{scope}}"

# Write an MCP config file for Claude Desktop or another client
[group('lab 1')]
lab1-mcp-config name="alby-lab1":
    @node {{lab1_dir}}/scripts/connect-mcp.mjs config "{{name}}"

# Check a proof of payment. Example: just lab1-verify-preimage PREIMAGE lnbcrt...
[group('lab 1')]
lab1-verify-preimage preimage invoice:
    @node {{lab1_dir}}/scripts/verify-preimage.mjs "{{preimage}}" "{{invoice}}"

# Reference solution: run the exercise without a model
[group('lab 1')]
lab1-simulate:
    @node {{lab1_dir}}/solution/simulated-agent.mjs

# Check whether Lab 1 worked
[group('lab 1')]
check-lab1:
    @{{lab1_dir}}/check.sh

# ---- Lab 2: sell ----

# Start the Lab 2 shop wallet
[group('lab 2')]
up-lab2: up
    @LNBITS_INVOICE_KEY=x {{lab2}} up -d lnbits-shop
    @node {{lab2_dir}}/scripts/setup.mjs

# Stop the Lab 2 shop wallet and the reference store
[group('lab 2')]
down-lab2:
    @LNBITS_INVOICE_KEY=x {{lab2}} --profile solution down

# Start the reference store on http://127.0.0.1:3002
[group('lab 2')]
lab2-solution:
    @cd {{lab2_dir}}/solution/store && npm ci --ignore-scripts --no-audit --no-fund --silent
    @docker compose --env-file {{lab2_dir}}/.env -f {{lab2_dir}}/docker-compose.yml --profile solution up -d store-solution
    @echo "OK: the reference store is at http://127.0.0.1:3002"
    @echo "    Kitchen screen: http://127.0.0.1:3002/kitchen (any user name; the password is KITCHEN_PASSWORD in labs/02-sell/.env)"

# Create a shop-wallet invoice that expires soon. Example: just lab2-invoice 100 30
[group('lab 2')]
lab2-invoice amount="100" expiry="30":
    @node {{lab2_dir}}/scripts/make-invoice.mjs "{{amount}}" "{{expiry}}"

# Buy from your store and pay it as the customer. Example: just lab2-buy, or just lab2-buy sticker
[group('lab 2')]
lab2-buy item="coffee":
    @node {{lab2_dir}}/scripts/buy.mjs "{{item}}"

# Start Lab 2a again: stop your store and move my-store to old-stores/ (deletes nothing)
[group('lab 2')]
lab2-fresh:
    @node {{lab2_dir}}/scripts/fresh.mjs

# Check whether Lab 2a worked
[group('lab 2')]
check-lab2:
    @{{lab2_dir}}/check.sh

# Check the features you added (steps 7 to 13). Example: just check-lab2-features, or just check-lab2-features cart
[group('lab 2')]
check-lab2-features feature="":
    @node {{lab2_dir}}/scripts/check-features.mjs {{feature}}

# Check your deployed moneydevkit store. Example: just check-lab2b https://you.vercel.app path/.env.local
[group('lab 2')]
check-lab2b store_url env_file="":
    @node {{lab2_dir}}/scripts/check-2b.mjs "{{store_url}}" "{{env_file}}"

# ---- Lab 3: a wallet in your app ----

# Install the Breez SDK for Lab 3 (no Docker needed: the wallet runs in your browser)
[group('lab 3')]
up-lab3:
    @cd {{lab3_dir}} && npm ci --ignore-scripts --no-audit --no-fund --silent
    @echo "OK: the Breez SDK is installed. Open your agent in {{lab3_dir}}/my-wallet and use Prompt 1."

# Run the reference wallet on http://localhost:3003 (stop it with Ctrl+C)
[group('lab 3')]
lab3-solution:
    @node {{lab3_dir}}/solution/wallet/server.mjs

# Stop the Lab 3 wallet: yours or the reference one (only a server from this lab). Example: just down-lab3, or just down-lab3 3013
[group('lab 3')]
down-lab3 port="3003":
    @node {{lab3_dir}}/scripts/stop.mjs "{{port}}"

# Start Lab 3a again: stop your wallet and move my-wallet to old-wallets/ (deletes nothing)
[group('lab 3')]
lab3-fresh:
    @node {{lab3_dir}}/scripts/fresh.mjs

# Check your wallet in Chrome: 12 words, no leaks. Example: just check-lab3, or just check-lab3 http://localhost:3013
[group('lab 3')]
check-lab3 wallet_url="http://localhost:3003":
    @node {{lab3_dir}}/scripts/check.mjs "{{wallet_url}}"

# Check the features you added (steps 7 to 12). Example: just check-lab3-features, or just check-lab3-features pay
[group('lab 3')]
check-lab3-features feature="" wallet_url="http://localhost:3003":
    @node {{lab3_dir}}/scripts/check-features.mjs {{feature}} "{{wallet_url}}"

# ---- Lab 3b: Wavelength (an Ark wallet) on signet ----

# Start two Wavelength wallets on signet: yours and a friend's (builds the image the first time, about 3 min)
[group('lab 3b')]
up-lab3b:
    @node {{lab3_dir}}/scripts/setup-3b.mjs

# Get free signet coins for your wallet (or for an address). Example: just lab3b-fund, or just lab3b-fund tb1...
[group('lab 3b')]
lab3b-fund address="":
    @node {{lab3_dir}}/scripts/fund-3b.mjs "{{address}}"

# Run wavecli on your wallet. Example: just lab3b-cli balance, or just lab3b-cli send lntbs... --dry-run
[group('lab 3b')]
[positional-arguments]
lab3b-cli *args:
    @docker exec -i lab3b-wallet wavecli --network=signet "$@"

# Run wavecli on the friend's wallet. Example: just lab3b-friend recv --amt 1000
[group('lab 3b')]
[positional-arguments]
lab3b-friend *args:
    @docker exec -i lab3b-friend wavecli --network=signet "$@"

# Show your VTXOs (your coins inside Ark) and when they expire
[group('lab 3b')]
lab3b-vtxos:
    @node {{lab3_dir}}/scripts/vtxos-3b.mjs

# Connect your wallet's MCP server to an agent: claude-code, or config for any other. Example: just lab3b-mcp claude-code
[group('lab 3b')]
lab3b-mcp agent="claude-code" access="read":
    @node {{lab3_dir}}/scripts/mcp-3b.mjs "{{agent}}" "{{access}}"

# Run the reference prize app on http://localhost:3004 (stop it with Ctrl+C)
[group('lab 3b')]
lab3b-solution:
    @node {{lab3_dir}}/solution/prize-app/server.mjs

# Check your prize app: it pays a friend, once, the right amount, and keeps its key on the server
[group('lab 3b')]
check-lab3b app_url="http://localhost:3004":
    @node {{lab3_dir}}/scripts/check-3b.mjs "{{app_url}}"

# Facilitator: start the signet Lightning node for the swap example (first sync about 35 min)
[group('lab 3b: facilitator')]
signet-ln-up:
    @node infra/signet-lightning/signet-ln.mjs up

# Facilitator: sync progress, LND balance and channel
[group('lab 3b: facilitator')]
signet-ln-status:
    @node infra/signet-lightning/signet-ln.mjs status

# Facilitator: an address to fund the signet LND with 0.01 signet BTC
[group('lab 3b: facilitator')]
signet-ln-address:
    @node infra/signet-lightning/signet-ln.mjs address

# Facilitator: open the 1,000,000-sat channel to Lightning Labs' Loop signet node
[group('lab 3b: facilitator')]
signet-ln-channel:
    @node infra/signet-lightning/signet-ln.mjs channel

# Facilitator: an invoice students pay from Wavelength (Ark out to Lightning). Example: just signet-ln-invoice 2000
[group('lab 3b: facilitator')]
signet-ln-invoice sats:
    @node infra/signet-lightning/signet-ln.mjs invoice "{{sats}}"

# Facilitator: pay a student's Wavelength invoice (Lightning into Ark), or fund a student. Example: just signet-ln-pay lntbs...
[group('lab 3b: facilitator')]
signet-ln-pay invoice:
    @node infra/signet-lightning/signet-ln.mjs pay "{{invoice}}"

# Facilitator: stop the signet Lightning node (the chain and channel stay saved)
[group('lab 3b: facilitator')]
signet-ln-down:
    @node infra/signet-lightning/signet-ln.mjs down

# Stop the Lab 3b wallets and your prize app. Your wallets stay saved in Docker volumes.
[group('lab 3b')]
down-lab3b:
    @node {{lab3_dir}}/scripts/stop.mjs 3004
    @docker compose -f {{lab3_dir}}/wavelength/docker-compose.yml stop

# ---- Lab 4: pay per use (L402 and x402) ----

# Put aperture (an L402 gateway) in front of your API, on regtest. Needs: just up
[group('lab 4')]
up-lab4:
    @node {{lab4_dir}}/scripts/setup.mjs

# Start your API (my-api/server.mjs) behind aperture again, after your agent changes it
[group('lab 4')]
lab4-api:
    @docker compose -f {{lab4_dir}}/docker-compose.yml up -d --force-recreate api
    @echo "OK: your API restarted behind aperture. Its log: docker logs lab4-api"

# Run the reference coffee shop behind aperture instead of your API
[group('lab 4')]
lab4-solution:
    @LAB4_API_DIR=./solution/coffee-shop docker compose -f {{lab4_dir}}/docker-compose.yml up -d --force-recreate api
    @echo "OK: the reference coffee shop runs behind aperture. To go back to yours: just lab4-api"

# Pay an L402 API with lnget, from the customer node. Example: just lab4-lnget --max-cost 30 /api/order/espresso
[group('lab 4')]
[positional-arguments]
lab4-lnget *args:
    @node {{lab4_dir}}/scripts/lnget.mjs "$@"

# Give aperture a public https address, so the Lab 1 agent's fetch_l402 tool can pay it
[group('lab 4')]
lab4-tunnel:
    @node {{lab4_dir}}/scripts/tunnel.mjs

# Check the L402 flow: 402 with an invoice, paid access, a wrong preimage refused, no way around aperture
[group('lab 4')]
check-lab4 path="/api/order/espresso":
    @node {{lab4_dir}}/scripts/check.mjs "{{path}}"

# Stop Lab 4: your API, aperture and the tunnel (the regtest stack keeps running)
[group('lab 4')]
down-lab4:
    @docker compose -f {{lab4_dir}}/docker-compose.yml --profile tunnel stop

# Lab 4b (facilitator demo): x402 on Lightning on regtest, with LDK Server and x402-ln. Needs: just up
[group('lab 4b')]
up-lab4b:
    @node {{lab4_dir}}/scripts/setup-4b.mjs

# Lab 4b: pay one request with x402 on Lightning, from the payer node. Example: just lab4b-pay /api/coffee --max-sats 20
[group('lab 4b')]
[positional-arguments]
lab4b-pay path="/api/coffee" *flags:
    @docker exec lab4b-payer x402-ln pay --ldk-config /data/config.toml "${@:2}" "http://ldk-receiver:4020$1"

# Lab 4b: check the seller against the spec, pay once, then try to reuse the payment (it must fail)
[group('lab 4b')]
[positional-arguments]
lab4b-test path="/api/coffee":
    @docker exec lab4b-payer x402-ln test --ldk-config /data/config.toml --max-sats 20 "http://ldk-receiver:4020$1"

# Lab 4b: stop the x402 seller and the two LDK nodes (their channel stays saved)
[group('lab 4b')]
down-lab4b:
    @docker compose -f {{lab4_dir}}/x402-ln/docker-compose.yml stop

# Lab 4b: delete the two LDK nodes and their channel, for example after "just reset"
[group('lab 4b')]
lab4b-reset:
    @docker compose -f {{lab4_dir}}/x402-ln/docker-compose.yml down -v
    @echo "OK: deleted. Run: just up-lab4b"

# Go further: check the gateway you built yourself in my-gateway/ (aperture on 127.0.0.1:8082)
[group('lab 4')]
check-lab4-gateway path="/api/order/espresso":
    @LAB4_TARGET=gateway node {{lab4_dir}}/scripts/check.mjs "{{path}}"

# Lab 4b: try to break x402 on Lightning. Experiments: read, replay, wrong, evil, family, or all. Example: just lab4b-bench replay
[group('lab 4b')]
lab4b-bench experiment="":
    @node {{lab4_dir}}/scripts/bench-4b.mjs "{{experiment}}"
