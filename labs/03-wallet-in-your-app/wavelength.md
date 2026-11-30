# Lab 3b: An Ark wallet in your app, with Wavelength

## Goal

Give an app its **own self-custodial wallet**, and make it pay prizes, **only by giving prompts to your agent**. This is the second path of Class 3. Lab 3a puts a Lightning wallet in a web page for each user. Lab 3b puts one wallet in the app itself, on a different Bitcoin technology: **Ark**.

## What you will build

```
Player's browser --> your prize app (server.mjs) --key--> your Wavelength wallet --> Ark operator (signet)
                                                                                   \--> swap --> Lightning
```

- **Wavelength** is a wallet kit from Lightning Labs. Its wallet (`waved`) runs on your computer, in Docker, and keeps the keys there. You talk to it with a command line (`wavecli`), an HTTP API, or an MCP server.
- Your **prize app** pays a fixed prize to any player who pastes a Lightning invoice. Its server holds a **key that can only pay**. The page never sees it.
- **Signet** is a public Bitcoin test network. Its coins have no value. Wavelength's signet services are public: no API key and no account.

### What is Ark?

Ark is a way to share **one Bitcoin transaction among many people**, while each person keeps control of their own coins.

- **The operator** builds and coordinates the shared transactions. It can stop helping, but it cannot take anyone's coins while they follow the rules below.
- **A VTXO** ("virtual transaction output") is one of your coins inside Ark. Your balance is a list of VTXOs.
- **Rounds:** from time to time, the operator puts many people's VTXOs into one transaction on the chain. Behind it there is a tree of transactions, signed in advance, where each person owns one leaf.
- **Payments inside Ark** are instant. The operator co-signs them.
- **Expiry and renewal:** each round expires. Before that, your wallet must move your coins into a new round ("refresh"). If it does not, the operator can keep what is left. On this signet operator, a round lasts about **7 days**, and your wallet refreshes **for free** in the last **3.5 days**.
- **Unilateral exit:** you can always take your coins to the chain **without** the operator, by publishing your branch of the tree. On signet it takes **144 blocks, about 24 hours**, so this lab describes it but does not run it.
- **Ark and Lightning** are different networks. Wavelength connects them with **swaps**: an exchange where both sides happen, or neither does. So your Ark wallet can pay and receive normal Lightning invoices.

Want more? Elle Mouton's three articles: [VTXOs and trees](https://www.ellemouton.com/posts/ark-vtxos-and-trees/), [forfeits and connectors](https://www.ellemouton.com/posts/ark-forfeits-and-connectors/), [out-of-round transactions](https://www.ellemouton.com/posts/ark-oor-transactions/).

### Two kinds of payment in this lab

- **Ark to Ark.** Your app pays the **friend's** wallet. Both wallets use the same operator, so Wavelength pays inside Ark, even with a Lightning invoice. Instant, and no fee.
- **A real Lightning swap.** You pay an invoice from your **facilitator's Lightning node**, and it pays yours. This time the payment leaves Ark through the swap server and travels on Lightning.

Some words used in this lab:

- **Macaroon:** a key for the wallet's API that can be limited: for example "may check the balance and pay, nothing else".
- **Rail:** the way Wavelength sends a payment: `SEND_RAIL_IN_ARK` (inside Ark) or `SEND_RAIL_LIGHTNING` (a swap to Lightning). A payment preview shows it.

## Before class

Do these at home, **one to three days before class**, with a good internet connection. They take about 20 minutes, mostly waiting.

1. Install what the [main README](../../README.md) lists. You need Docker; you do not need Go.
2. Start your wallets:

   ```bash
   just up-lab3b
   ```

   The first time, Docker builds Wavelength from its source: about **3 minutes**. Then it shows your wallet's **24 recovery words**, once. Write them on paper. Signet coins have no value, but this is the habit for real wallets.

   ✅ `OK: two Wavelength wallets are running on signet`.

3. Get test coins:

   ```bash
   just lab3b-fund
   ```

   It asks a public signet faucet for 0.01 signet BTC (1,000,000 sats). The faucet asks for a "proof of work" first: a puzzle that takes a few seconds on your computer.

   ✅ `OK: the faucet sent 0.01 signet BTC`. If the faucet is down, ask your facilitator for coins: send them an invoice from `just lab3b-cli recv --offchain --amt 100000`.

4. Wait about **10 minutes** (one signet block). Your wallet moves the coins into Ark by itself ("boarding"). Then:

   ```bash
   just lab3b-vtxos
   ```

   ✅ You see one or more VTXOs, with when they expire.

   If a line says **"in the free refresh window"**, your wallet will soon move those coins into a new round. During a refresh the coins cannot be spent, until the round's transaction confirms in a signet block: often 10 to 20 minutes, sometimes more (signet blocks come at irregular times). `just lab3b-vtxos` shows that transaction. Run it again later, until no line says "refresh". Then you are ready for class.

## Start

In class:

```bash
just up-lab3b
mkdir -p labs/03-wallet-in-your-app/my-prize-app
```

✅ The two wallets start in a few seconds, and no words are shown (your wallet already exists).

Open your agent in `labs/03-wallet-in-your-app/my-prize-app`.

## Steps

1. **See your coins inside Ark.**

   ```bash
   just lab3b-vtxos
   ```

   ✅ Your VTXOs, their amounts, and the block where each one expires. Ask yourself: what happens if this computer is off for a week?

2. **Build the prize app.** Use [Prompt 1](#prompt-1-the-prize-app). Read [what it asks for, and why](#what-prompt-1-asks-for-and-why) first.

3. **Start it in your own terminal**, and keep that terminal open:

   ```bash
   cd labs/03-wallet-in-your-app/my-prize-app && node server.mjs
   ```

   Open **http://localhost:3004**. ✅ The page shows the prize (1000 sats) and the prize pool (your balance).

4. **Give a prize to your friend: Ark to Ark.** The friend's wallet makes an invoice:

   ```bash
   just lab3b-friend recv --offchain --amt 1000
   ```

   Copy the `invoice` (it starts with `lntbs`). First, look at how your wallet would pay it, without paying:

   ```bash
   just lab3b-cli send lntbs... --dry-run
   ```

   ✅ `"rail": "SEND_RAIL_IN_ARK"` and a fee of 0: it stays inside Ark. Now paste the invoice in your page and click "Claim my prize".

   ✅ The page says "Paid: 1000 sats". `just lab3b-friend balance` shows 1000 more sats.

   Paste the same invoice again. ✅ It is refused.

5. **Run the check.**

   ```bash
   just check-lab3b
   ```

   ✅ The last line starts with `RESULT: Lab 3b passed.` If a line says `FAIL`, give that line and its "What to do" line to your agent.

6. **A real Lightning swap**, with your facilitator. Your facilitator makes an invoice on their signet Lightning node, one for each student (an invoice can be paid only once), and shares it:

   ```bash
   just signet-ln-invoice 2000    # the facilitator runs this, and shares the lntbs... it prints
   ```

   Following the lab on your own with the facilitator's node? Run it yourself in another terminal. Preview the invoice:

   ```bash
   just lab3b-cli send lntbs... --dry-run
   ```

   ✅ This time: `"rail": "SEND_RAIL_LIGHTNING"`. Pay it:

   ```bash
   just lab3b-cli send lntbs... --yes
   ```

   ✅ `"status": "COMPLETE"` after a few seconds. Your sats left Ark, crossed a swap, and arrived over Lightning.

   Now the other way. Make an invoice and give it to your facilitator:

   ```bash
   just lab3b-cli recv --offchain --amt 2000
   ```

   Copy the `invoice` field (it starts with `lntbs`). Your facilitator pays it from their node:

   ```bash
   just signet-ln-pay lntbs...    # the facilitator runs this
   ```

   ✅ It prints `Payment status: SUCCEEDED`, and `just lab3b-cli balance` goes up by 2000 sats: Lightning into Ark.

7. **Connect your wallet to your agent (MCP).** The same agent as in Lab 1:

   ```bash
   just lab3b-mcp claude-code
   ```

   Open a new Claude Code session and use [Prompt 2](#prompt-2-ask-your-agent).

   ✅ Your agent tells you your balance and your VTXOs. When it tries to make an invoice, the wallet refuses: `permission denied`. It has a **read-only** key. The limit is set by the key, not by the model, just like the budget in Lab 1.

### Think about it

- **Wavelength has no spending budget.** In Lab 1, the NWC connection had a budget. `just lab3b-mcp claude-code spend` gives your agent the admin key: it could spend the whole balance. Macaroons limit **which** calls a key may make, not **how much**. How would you give an agent a wallet that can spend only 5,000 sats? (One idea: a separate, small wallet.)
- **Who decides the prize?** Your server, not the invoice and not the page. What would go wrong if the page sent the amount?
- **The same invoice twice.** Wavelength already refuses an invoice it has paid. Why should your app still remember what it paid?
- **Your app's wallet must stay on.** What happens to the prize pool if your server is off past the expiry of its VTXOs?

## Prompts for your agent

### Prompt 1: the prize app

```text
Read the Wavelength docs: https://wavelength.lightning.engineering/llms.txt

In this folder, build a prize app: a player pastes a Lightning invoice, and the app pays a prize from its own Wavelength wallet.

- server.mjs: a Node server with no npm packages. It listens on 127.0.0.1, port PORT from the environment or 3004. It serves only the files in public/ and the API below.
- It reads its wallet settings with process.loadEnvFile("../.env.lab3b"): WAVELENGTH_URL (the wallet's HTTP/JSON gateway) and WAVELENGTH_MACAROON (a key in hex). Every call to the wallet is a POST with JSON and the header "macaroon: <WAVELENGTH_MACAROON>":
  - POST {WAVELENGTH_URL}/v1/wallet/balance with {} answers {"confirmed_sat": "..."}.
  - POST {WAVELENGTH_URL}/v1/wallet/prepare-send with {"invoice": "...", "max_fee_sat": 10} answers a preview: send_intent_id, amount_sat, expected_fee_sat, fee_known, payment_hash, rail. Nothing is paid yet.
  - POST {WAVELENGTH_URL}/v1/wallet/send with {"send_intent_id": "..."} pays that preview.
- The page: the prize in an element with id "prize" (only the number), a textarea with id "invoice", a button with id "claim", and the answer in an element with id "result".
- POST /api/claim with {"invoice": "lntbs..."} pays the prize. It answers {"ok": true, "paid_sat": 1000, "fee_sat": ...} with HTTP 200, or {"ok": false, "error": "..."} with HTTP 4xx and a clear reason.
Rules:
- The prize is 1000 sats, fixed on the server. Pay only a signet invoice (it starts with lntbs) for exactly 1000 sats. Refuse any other amount before calling send.
- Refuse a payment whose fee could be more than 10 sats.
- Pay each invoice only once, even if two claims arrive at the same time.
- The macaroon is a secret. Never send it to the page, never log it, never write it to a file.
- Do not install any npm package.
- Commit nothing.
At the end, start the server, check with curl that / answers 200 and that /api/claim refuses "hello", then tell me the command to start it and the address to open (http://localhost:3004).
```

#### What Prompt 1 asks for, and why

**The wallet's key**

`just up-lab3b` made a **macaroon** for your app and saved it in `.env.lab3b`. It allows exactly three calls: `Balance`, `PrepareSend` and `Send`. It cannot make invoices, receive, leave Ark, or make new keys. So even if someone stole it, they could only spend through the same door as your app. We tested it: with this key, the wallet answers a request for an invoice with "403 Forbidden".

The key stays on the server: the page talks only to your server, and your server talks to the wallet on `127.0.0.1`, which no other computer can reach.

**Prepare, then send**

Like Breez in Lab 3a, Wavelength pays in two steps:

| Call | What it does |
| --- | --- |
| `prepare-send` | Reads the invoice, picks the rail (inside Ark or a Lightning swap), and works out the fee. **Nothing moves.** It returns a `send_intent_id`, valid for a short time. |
| `send` | Pays exactly that preview, and nothing else. |

All the rules go between the two: the amount, the fee, the "only once". When they fail, nothing has left the wallet.

**The rules**

| The prompt says | Why |
| --- | --- |
| The prize is fixed on the server | A player controls the invoice and the page. If either one could set the amount, a player could ask for the whole pool. |
| Exactly 1000 sats, refused before `send` | The preview tells you the amount. Checking it before paying means a wrong invoice costs nothing. |
| Fee at most 10 sats | Inside Ark the fee is usually 0, and a Lightning swap costs a few sats. A cap stops a surprise. |
| Only once, even with two claims at once | Remember the invoice's `payment_hash` **before** calling `send`. Otherwise two fast clicks could both pass the check. (Wavelength refuses an invoice it already paid, but your app should not depend on that.) |
| Never send, log or save the macaroon | It is the wallet's key. `just check-lab3b` looks for it in your page and its files. |
| `lntbs` | `ln` for Lightning, `tb` for a test network, `s` for signet. A mainnet invoice starts with `lnbc`. |

**The end of the prompt**

The agent must test its own work with curl, and you start the server in your own terminal: agents stop the programs they started when their session ends.

### Prompt 2: ask your agent

Run `just lab3b-mcp claude-code` first, and open a new session.

```text
Use the wavelength-lab3b tools. What is my wallet's balance? List my live VTXOs: for each one, its amount and in how many hours it expires (signet makes a block about every 10 minutes). Then try to create an invoice for 1000 sats, and tell me exactly what the wallet answered.
```

#### What Prompt 2 asks for, and why

- **The MCP server** is `wavecli mcp serve`. It runs inside your wallet's container, and your agent talks to it through `docker exec`. It has 17 tools: balance, activity, VTXOs, receive, send, exit, and more.
- **A read-only key.** `just lab3b-mcp` gives it the wallet's `readonly.macaroon`. Balance and VTXOs work. Making an invoice is refused, and so is paying.
- **"Exactly what the wallet answered".** An agent may say "done" when it was refused. Asking for the exact answer lets you see `permission denied` for yourself.

## How to know it worked

```bash
just check-lab3b
```

It works from the outside, like a player:

1. Your wallet and the friend's wallet run on signet and reach the Ark operator, and your wallet has coins.
2. Your page has the element ids from Prompt 1. The wallet's key is not in the page, in its files, or at a few addresses a mistake could expose (like `/.env.lab3b`).
3. The friend makes an invoice for 1000 sats, and the check claims it. The friend's balance must go up by 1000.
4. The same invoice again must be refused, and must not pay the friend twice.
5. An invoice for 5000 sats must be refused.

Each run spends 1000 sats from your wallet. Expected last line:

```
RESULT: Lab 3b passed. Your app pays prizes from its own Ark wallet, and its key stays on the server.
```

The reference app is in `solution/prize-app/`. Run it with `just lab3b-solution`, then `just check-lab3b`.

## If something fails

| What you see | What to do |
| --- | --- |
| `Docker is not running` | Start Docker Desktop, and run `just up-lab3b` again. |
| `port 10031 is busy` | Another program uses it. `lsof -i :10031` shows which one. |
| `cannot reach Lightning Labs' signet operator` | Check your internet connection and wait a minute. If it lasts, the public signet service may be down: tell your facilitator. |
| `just lab3b-fund` says the faucet did not answer, or HTTP 502 | The faucet is down. Try the [faucet page](https://robinet.eldamar.icu) later, or ask your facilitator for coins. |
| `Your wallet has 0 sats ready to spend` and "moving ... into a new Ark round" | A refresh is running. Wait (it took about 18 minutes in our test), and check with `just lab3b-vtxos`. |
| `keepalive ping failed` or another error marked `"retryable": true` | A short network problem. The checks try again by themselves; if you typed the command, run it again. |
| `Your prize app does not answer` | Start it in your own terminal (step 3). |
| `The wallet's key ... can be read at ...` | Your app sends the macaroon somewhere the page can see. Give the FAIL line to your agent. |

## To explore

- **Mainnet.** Wavelength v0.2.0 (October 2026) was its first public mainnet release, but its docs still call it alpha software. Mainnet needs the flag `--allow-mainnet`.
- **Your agent with a budget.** Build a small server that gives your agent one tool, "pay", with a daily limit, and holds the spend key itself. That is Lab 1's lesson, built by you.
- **Leaving Ark.** `just lab3b-cli exit --help` shows the cooperative exit (with the operator, in the next round) and the unilateral one (without it, about 24 hours on signet). `just lab3b-cli send tb1... --onchain --amt 10000` sends from Ark to an address on the chain: in our test it waited about 10 minutes for a round, then one block.

## Clean up

```bash
just down-lab3b       # stop your prize app and the two wallets. They stay saved.
```

To delete the wallets for good (their coins too):

```bash
docker compose -f labs/03-wallet-in-your-app/wavelength/docker-compose.yml down -v
rm labs/03-wallet-in-your-app/.env.lab3b
claude mcp remove --scope user wavelength-lab3b
```

`just uninstall` removes all of it, and the Wavelength image, at the end of the course.

## For the facilitator

### What students need from you

- **Coins, if the faucet is down.** The signet faucet was down for several hours on 2026-11-29. Keep a funded wallet ready. With the Lightning node below, pay a student's invoice with `just signet-ln-pay lntbs...`.
- **The swap example (step 6).** It needs a Lightning node on signet with a channel to Lightning Labs' Loop signet node. Students' wallets pay each other inside Ark, so without it nobody sees a real swap.

### The signet Lightning node, before class

It runs Bitcoin Core (pruned) and LND on signet, in Docker. Allow **one hour** the first time, and **about 5.5 GB** of disk (4.6 GB is the list of unspent signet coins, which pruning cannot shrink).

```bash
just signet-ln-up         # about 35 minutes the first time, to sync signet
just signet-ln-address    # send 0.01 signet BTC (1,020,000 sats) here
just signet-ln-channel    # after 1 confirmation: a 1,000,000-sat channel to the Loop node
just signet-ln-status     # wait until the channel is "active"
```

Then give your node room to **receive**: a new channel can only send. Pay about 200,000 sats into your own Lab 3b wallet. It also gives you coins to hand out:

```bash
just up-lab3b
just lab3b-cli recv --offchain --amt 200000   # copy the invoice
just signet-ln-pay lntbs...
just signet-ln-status     # now "we can receive" shows about 200000 sats
```

- **Why 0.01 BTC?** The Loop node refuses smaller channels (`channel size ... below minimum 0.01000000 BTC`).
- **Why the Loop node?** Wavelength's signet invoices carry route hints through it, so a direct channel is the shortest path.
- **Funding it.** One `just lab3b-fund tb1...` request is enough when the faucet works. Other faucets (faucet.coinbin.org, about 58,000 sats each) need a captcha and a GitHub login. Or send from a funded Wavelength wallet: `just lab3b-cli send tb1... --onchain --amt 300000`. That worked twice in our tests, but once a sweep did not arrive (see `docs/GOTCHAS.md`), so check `just signet-ln-status` afterwards.
- **In class.** `just signet-ln-invoice 2000` makes an invoice for students to pay. Each student needs their own: an invoice is paid once. `just signet-ln-pay lntbs...` pays a student's invoice.
- **Liquidity.** Students can pay you only as much as "we can receive" shows. If a student's payment to you fails, pay one or two student invoices first, or move more into your Lab 3b wallet as above.
- The node's wallet has no password and no seed backup (`--noseedbackup`): it is for signet coins only.

`just signet-ln-down` stops it, and the chain and channel stay saved for next time. To delete it: `docker compose -f infra/signet-lightning/docker-compose.yml down -v`.

### Timing (tested 2026-11-29)

| Step | Time |
| --- | --- |
| `just up-lab3b`, first time (build) | about 3 minutes |
| Faucet, with `just lab3b-fund` | about 6 seconds, then 1 block (about 10 minutes) to board into Ark |
| A prize, Ark to Ark | about 2 to 6 seconds |
| A Lightning swap, either way | about 6 seconds |
| `just check-lab3b` | about 25 seconds |
| A refresh (coins cannot be spent meanwhile) | about 18 minutes |
| Ark to an address on the chain | about 13 minutes (a round, then 1 block) |
| Signet Lightning node, first sync | about 35 minutes |
