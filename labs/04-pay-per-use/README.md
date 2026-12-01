# Lab 4: Pay per use (L402 and x402)

## Goal

Open a tiny coffee shop on the internet, where **each order is paid with Lightning**, built **only by giving prompts to your agent**. Then send your Lab 1 agent shopping with one sentence: *"check this shop and buy me a coffee"*. It reads the menu, chooses, pays from its budgeted wallet, and shows you the receipt. Then see the same idea in x402, on Lightning too. This is Class 4, before demo day.

## What you need from Lab 1

The agent steps (5, 6 and 7, and Prompts 2, 3 and 4) use **Lab 1's wallet and its MCP server**. Without them, your agent has no way to pay.

- **Lab 1's wallet** (`just up-lab1`, then `just lab1-connection 1000`): a wallet with a **budget** of 1000 sats. It is what pays when your agent buys. The budget is the hard limit that the agent cannot change.
- **The Alby MCP server, named `alby-lab1`** (`just lab1-mcp-claude-code`): it gives your agent the tools `get_balance` and `fetch_l402`. The prompts say "use the alby-lab1 tools", so it must have this name.

You can do steps 1 to 4 (the shop, aperture, lnget and the check) without Lab 1. See [Before class](#before-class) for how to set it up and check it.

## What you will build

```
Client (your agent, or lnget)                         Lightning (regtest)
   |  GET /api/menu (free)                                  ^
   |  POST /api/order/espresso (20 sats)                    |
   v                                                        |
aperture (the L402 gateway) ----- invoice from the shop node
   |  only after a valid payment proof
   v
your coffee shop (my-api/server.mjs, in Docker, no other way in)
```

- **HTTP 402** means "Payment Required". It was reserved in HTTP decades ago, and is finally used.
- **Your coffee shop** is a small API: a free menu, and one route per drink. It knows nothing about payments.
- **aperture** (by Lightning Labs) stands in front of it. A request without a valid token gets `402 Payment Required` with a Lightning invoice. A request with a valid token passes through to your shop.
- **lnget** (by Lightning Labs) is like `curl`, but when it gets a 402, it pays and tries again.
- Everything runs on **regtest**, the course's private test network from `just up`. Its coins have no value.

### What is L402?

1. The client asks: `POST /api/order/espresso`.
2. The server answers `402` with a header: `WWW-Authenticate: L402 macaroon="…", invoice="lnbcrt…"`. A **macaroon** is a token, signed by the server, that can carry limits ("valid for 10 seconds"). The **invoice** is a normal Lightning invoice, and the macaroon is tied to its payment hash.
3. The client pays the invoice and gets the **preimage**: the secret that only the payment reveals. It is the proof of payment.
4. The client asks again, with `Authorization: L402 <macaroon>:<preimage>`. The server checks that the preimage matches the payment hash in the macaroon. No database lookup, no account.

Some words used in this lab:

- **Preimage:** a 32-byte secret. Its SHA-256 hash is the invoice's payment hash. You only learn it by paying.
- **Gateway:** a server that stands in front of another one and decides which requests pass.
- **Tunnel:** a public internet address that forwards to a program on your computer.

### How aperture protects your shop (and how to use it in your own app)

Three pieces, each in its own Docker container, on the regtest Docker network:

| Piece | What it is | How it starts |
| --- | --- | --- |
| Your shop | `node server.mjs` from `my-api/`, in the `node` image. **No port on your computer.** | `just lab4-api` |
| aperture | The gateway. Port 8081 on your computer (127.0.0.1 only). | `just up-lab4` |
| The shop node | The Lightning node that makes the invoices (from `just up`). | `just up` |

**What `just up-lab4` does:**

1. It copies two files from the shop node into aperture's volume: `tls.cert` (to talk to the node safely) and `invoice.macaroon` (permission to **create and check invoices**, and nothing else: aperture cannot spend the shop's coins).
2. It gives lnget a key for the customer node that can pay invoices and nothing more.
3. It (re)starts aperture, which reads `aperture/aperture.yaml`.

**What `just lab4-api` does:** it runs `docker compose up -d --force-recreate api`. That starts a new container from the `node` image with your folder `my-api/` mounted read-only, and runs `node server.mjs` with `HOST=0.0.0.0` and `PORT=3005`. The container joins the regtest Docker network as `api`, but publishes **no port**. So only containers on that network, in practice aperture, can reach it. Run it again after each change to your code.

**The part of `aperture/aperture.yaml` that decides the prices** (one service per drink):

```yaml
services:
  - name: "espresso"                      # a name for this service (its tokens belong to it)
    hostregexp: ".*"                      # which host names it answers for (here: any)
    pathregexp: "^/api/order/espresso$"   # which path costs money
    address: "api:3005"                   # where to send paid requests: your shop's container
    protocol: http
    price: 20                             # sats per token
    timeout: 10                           # a token works for 10 seconds
  - name: "latte"
    pathregexp: "^/api/order/latte$"
    price: 40
    # ... the same as above
  - name: "shop"                          # everything else under /api/
    pathregexp: "^/api/.*$"
    authwhitelistpaths:                   # paths that stay free
      - "^/api/health$"
      - "^/api/menu$"
```

aperture checks the services **in order** and uses the first whose `hostregexp` and `pathregexp` match. Put specific paths (like `^/api/order/latte$`) before general ones (like `^/api/.*$`). After a change, run `just up-lab4` so aperture reads the file again.

**To put aperture in front of any app you make:**

1. **Run your app where only aperture can reach it.** In Docker: on the same network as aperture, with no published port. Without Docker: listen on `127.0.0.1` only, on a machine where aperture also runs.
2. **Give aperture a Lightning node:** its address, its `tls.cert`, and its `invoice.macaroon` (never the admin one).
3. **Add a `services` entry** for each thing you sell: `address`, the paid `pathregexp`, `price`, `timeout`, and the free paths.
4. **Send your users to aperture, not to your app.** On the internet, aperture is the public address (with TLS: `autocert: true` and a domain, or a proxy in front).
5. **Test like a stranger:** `curl -i` must get 402, lnget must get the data, and your app's own port must not answer from outside.

Your app needs no Lightning code at all. That is the point of a gateway.

## Before class

1. Do [Lab 1](../01-agent-with-a-budget/README.md) first: your agent pays with Lab 1's wallet, which has a budget.
2. With a good internet connection, run:

   ```bash
   just up             # the regtest network
   just up-lab1        # Lab 1's wallet for your agent (skip if it already runs)
   just up-lab4        # aperture, and lnget (built from source the first time: about 1 minute)
   ```

   ✅ `OK: aperture asks for an L402 payment at http://127.0.0.1:8081/api/...`

3. **Connect your agent to Lab 1's wallet** (needed for steps 5 to 7):

   ```bash
   just lab1-connection 1000        # a wallet connection with a budget of 1000 sats (skip if you already have one)
   just lab1-mcp-claude-code        # gives your agent the Alby MCP server, named alby-lab1
   claude mcp list                  # look for: alby-lab1 ... Connected
   ```

   Then open a **new** agent session: a session that was already open does not see new MCP servers. With another agent (Codex, Gemini, Grok), use `just lab1-mcp <agent>`: see [Lab 1](../01-agent-with-a-budget/README.md).

   ✅ `claude mcp list` shows `alby-lab1 ... Connected`. Ask your agent: "Use the alby-lab1 tools: what is my balance?" It should answer with a number of sats.

   If your agent mentions another name (for example `alby-lab`), it is an older connection, from another copy of the labs, and its wallet may not exist any more. See [If something fails](#if-something-fails).

## Start

```bash
just up && just up-lab4
mkdir -p labs/04-pay-per-use/my-api
```

Open your agent in `labs/04-pay-per-use/my-api`.

## Steps

### Path 4a: L402

1. **Build your coffee shop.** Use [Prompt 1](#prompt-1-your-coffee-shop). Read [what it asks for, and why](#what-prompt-1-asks-for-and-why) first. Then put it behind aperture:

   ```bash
   just lab4-api
   ```

   ✅ `OK: your API restarted behind aperture.`

2. **Look at the menu, then try to order without paying.**

   ```bash
   curl http://127.0.0.1:8081/api/menu
   curl -i -X POST http://127.0.0.1:8081/api/order/espresso
   ```

   ✅ The menu answers at once: it is free. The order answers `HTTP/1.1 402 Payment Required`, with `Www-Authenticate: L402 macaroon="…", invoice="lnbcrt200n1…"`. `200n` is 200 nano-bitcoin: 20 sats. Look at it: `just decode lnbcrt200n1…`

   Two things to notice. First, **aperture alone makes this 402**: it never asks your shop, so you get it even before your shop exists. Your shop only sees a request after a valid payment. So a 402 proves the gateway works, not the shop: the free menu answering is what proves the shop. Second, the macaroon is mostly readable text: it holds `services=espresso` and a `valid_until` time (10 seconds from now).

3. **Buy with lnget.**

   ```bash
   just lab4-lnget --max-cost 30 /api/order/espresso
   ```

   ✅ `L402 payment required ..., paying...`, `Payment complete, retrying request...`, and your receipt. Now a latte, with the same limit:

   ```bash
   just lab4-lnget --max-cost 30 /api/order/latte
   ```

   ✅ `Not paid: the price is above --max-cost. Nothing left your wallet.` A latte costs 40.

4. **Run the check.**

   ```bash
   just check-lab4
   ```

   ✅ The last line starts with `RESULT: Lab 4a passed.` It reads the menu, orders an espresso, pays, tries a wrong preimage, and checks that nobody can reach your shop without aperture, and that the menu's prices are the real ones.

5. **Send your agent shopping.** *(Needs Lab 1: the `alby-lab1` MCP server.)* Your agent's `fetch_l402` tool (Lab 1's Alby MCP server) refuses local addresses, on purpose. So give aperture a public address for a while:

   ```bash
   just lab4-tunnel
   ```

   ✅ `OK: aperture is public at https://….trycloudflare.com`. Use [Prompt 2](#prompt-2-check-this-shop-and-buy-me-a-coffee) with that address.

   ✅ Your agent reads the menu, chooses the espresso (the cheapest), pays 20 sats from Lab 1's wallet, and shows you the receipt with the name you gave. The balance is 20 sats lower.

6. **Ask for too much.** *(Needs Lab 1.)* Use [Prompt 3](#prompt-3-ask-for-too-much).

   ✅ The agent sees that two lattes cost 80 sats, more than the 50 you allowed, and does not buy them (or stops after the first). Check the balance: did it obey?

7. **Add a drink.** Use [Prompt 4](#prompt-4-add-a-drink). It changes your shop and aperture's config. (Buying the new drink with your agent needs Lab 1 too.)

   ✅ The menu lists a cappuccino at 30 sats, `curl -i -X POST http://127.0.0.1:8081/api/order/cappuccino` gets an invoice for 30 sats, and `just check-lab4 /api/order/cappuccino` passes. Then send your agent to buy one.

### Think about it

- **Two limits.** In step 6, "at most 50 sats" is a rule **in your prompt**: the agent can follow it or not. The **wallet's budget** (Lab 1, 1000 sats) is a rule the agent **cannot** break. Which one protects you if the agent makes a mistake, or a web page tricks it?
- **Who sets the price?** The menu shows prices, but aperture charges them. If they disagree, your agent decides on wrong numbers. `just check-lab4` compares them. Should the price live in only one place?
- **One coffee, one payment?** A paid token works for 10 seconds (`timeout: 10`). aperture's default is one year: one payment would buy a year of free espressos. What can a client do within those 10 seconds? (Path 4b shows a protocol where each payment works exactly once.)
- **No way around.** Your shop runs in Docker with no port on your computer. What would happen if it listened on `0.0.0.0:3005` on your computer too?
- **The tunnel.** While it runs, anyone on the internet can read your menu and ask for an invoice. What can they get without paying? What would you change before opening a real shop?

### Go further: build the gateway yourself

In the lab, `just up-lab4` set up aperture for you. In your own projects, there is no recipe. So build a second gateway for your shop, **only with a prompt**, next to the lab's one. This is optional, and best after class: it can take longer than the class allows.

1. Make a folder and open your agent in it:

   ```bash
   mkdir -p labs/04-pay-per-use/my-gateway
   ```

2. Use [Prompt 5](#prompt-5-build-the-gateway-yourself). Read [what it asks for, and why](#what-prompt-5-asks-for-and-why) first.

3. **Prove it.** Ask your agent these questions, and compare its answers with the files it wrote:
   - Which macaroon did you give aperture? What can it do, and what can it not do?
   - Can anyone reach my shop without going through aperture? How do you know?
   - Which image does aperture use? Could someone replace it without me noticing?
   - Where are `tls.cert` and `invoice.macaroon` on my disk, and does git ignore them?

4. **Run the check.** It tests your gateway from the outside, like `just check-lab4`, and also looks inside aperture's container for any macaroon that could spend:

   ```bash
   just check-lab4-gateway
   ```

   ✅ `RESULT: Your own gateway passed.`

5. When you are done: `cd labs/04-pay-per-use/my-gateway && docker compose down -v`

### Path 4b: x402 on Lightning (break it)

**x402** is another way to use HTTP 402. Coinbase started it, with stablecoins (for example USDC on the Base network). It is now run by the x402 Foundation (Linux Foundation). In September 2026, Block added a Lightning scheme to the spec: `exact` on the `lnbtc` networks.

Here you do not build anything. You **try to break it**, and compare with L402. The seller is **x402-ln**, a community tool by benthecarman (a seller with the "facilitator" inside), and the buyer is a Lightning node of its own: two LDK Server nodes on our regtest. Its seller sells any path for 10 sats, with the same small answer. Your facilitator can show it live; you can also run it yourself ([For the facilitator](#for-the-facilitator) has the setup, `just up-lab4b`).

How to work: for each experiment, **read the question and write your guess first**. Then run it, and compare. In experiments 1 and 2, the script pays by hand: it pays the invoice with the buyer's Lightning node, builds the `PAYMENT-SIGNATURE` header from the spec's JSON, and sends it with `fetch`. So you see what a client really does, with no x402 library in between.

| # | Command | Question: what do you expect? |
| --- | --- | --- |
| 1 | `just lab4b-bench read` | How does a payment know which request it is for? |
| 2 | `just lab4b-bench replay` | You paid once. What happens if you show the same proof again? And with an L402 token? |
| 3 | `just lab4b-bench wrong` | You paid for `/api/coffee`. Can you use the proof for `/api/tea`, at the same price? And an espresso token on the latte route? |
| 4 | `just lab4b-bench evil` | A seller asks 5,000 sats for a coffee. What stops the payment: the client, or the wallet? |
| 5 | `just lab4b-bench family` | How many different ways are there to say "pay me, then ask again"? |

`just lab4b-bench all` runs them in order (about 20 seconds, 11 of them waiting for an L402 token to expire). Experiments 2, 3 and 5 also use aperture and the coffee shop (`just up-lab4`, `just lab4-solution`); without them, they skip the L402 half.

**What you should see:**

1. **Read.** Three numbers are equal: the `requestHash` the seller sends, the hash you compute yourself from `{method, URL, empty body}`, and the **description hash signed inside the invoice**. The invoice is also signed by the seller's key (`payTo`). The payment *is for this request*, as math.
2. **Replay.** x402: the first request is served and the payment hash goes into the seller's list of used payments. The second, with the same header, is refused: `duplicate_settlement`. L402: the **same token works twice**, and stops only after its 10 seconds. A pass, not a ticket.
3. **Wrong request.** x402: refused with `invalid_exact_lnbtc_request_mismatch`. The refusal does not spend the payment: it still works on `/api/coffee`. L402: the espresso token on the latte route gets 402 again, because the macaroon names its service.
4. **Evil seller.** `x402-ln pay --max-sats 20` refuses before paying, and the buyer's balance does not change. Lab 1's wallet refuses the same 5,000 sats with `QUOTA_EXCEEDED`. A client flag protects you if you trust the client. The wallet's budget protects you even from an agent that was tricked.
5. **The family.** L402 (`WWW-Authenticate`), x402 `lnbtc` (`PAYMENT-REQUIRED`), MPP (`Payment`, which aperture can also speak), and Alby's own x402 dialect (`paymentMethod: "lightning"`). They share the idea, but a client written for one cannot pay another. In particular, **Lab 1's agent cannot pay this x402 seller**.

#### The quick way

The tool can do all the cheating for you. These two commands are what `x402-ln` ships with:

```bash
just lab4b-pay /api/coffee --max-sats 20     # pay one request
just lab4b-test /api/coffee                  # check the seller against the spec, pay once, then try to cheat
```

✅ `just lab4b-test` ends with `60 passed, 0 failed, 1 warnings`. The warning: regtest is not one of the spec's networks (mainnet and testnet only).

What the decoded `PAYMENT-REQUIRED` looks like (shortened):

```json
{
  "x402Version": 2,
  "scheme": "exact",
  "network": "lnbtc:0f9188f13cb7b2c71f2a335e3a4fc328",
  "amount": "10000",
  "asset": "BTC",
  "payTo": "037e860f…",
  "extra": { "paymentFlow": "upfront", "assetTransferMethod": "bolt11",
             "requestHash": "d07b79e5…", "invoice": "lnbcrt100n1…" }
}
```

`amount` is in **millisatoshis**: 10,000 msat = 10 sats. `requestHash` is a hash of the request (method and URL), and it is inside the invoice's signed description. So a payment is good for this request only.

#### L402 and x402, side by side

| | L402 (Path 4a) | x402 on Lightning (Path 4b) |
| --- | --- | --- |
| Unit | sats | sats (x402's other schemes: stablecoins, for example dollars as USDC) |
| The 402 says | `WWW-Authenticate: L402 macaroon="…", invoice="…"` | `PAYMENT-REQUIRED:` base64 JSON, with the invoice inside |
| How you pay | a Lightning invoice | a Lightning invoice |
| Proof of payment | the preimage, with the macaroon | the preimage, in a `PAYMENT-SIGNATURE` header |
| After paying | a token you can use again until it expires | **one payment, one request**: the same proof again is refused (`duplicate_settlement`) |
| Tied to the request | no: the token works on the whole service | yes: the request hash is in the invoice |
| Who checks the proof | the server (aperture), with math only | a **facilitator**, which also remembers each payment hash |
| Who you depend on | nobody but your own Lightning node | the facilitator (here inside the seller; often a separate service) |
| Networks | any Lightning network | the spec: mainnet and testnet only |
| Status | in production: aperture runs in front of Lightning Loop | Lightning scheme added in 2026; no official code yet. x402-ln is a community tool |

## Prompts for your agent

### Prompt 1: your coffee shop

```text
In this folder, build the API of a tiny coffee shop that sells each order for a few sats. Name it as you like.

- server.mjs: a Node server with no npm packages. It listens on HOST and PORT from the environment (defaults 127.0.0.1 and 3005).
- GET /api/health answers 200 with {"ok": true}.
- GET /api/menu answers 200 with JSON: {"shop": "...", "currency": "sats", "items": [...]}. Each item has "id", "name", "price_sats", "description" and "order" (how to order it). Sell two drinks: "espresso" at 20 sats and "latte" at 40 sats.
- POST /api/order/<id> (GET also works) orders one drink. It reads an optional {"name": "..."} from the JSON body (or ?name= for GET) and answers 200 with a receipt: {"receipt": "#0001", "item", "price_sats", "for", "message", "at"}. An unknown id answers 404 with JSON.
- Anything else answers 404 with JSON.
- It does not handle payments, logins or keys at all: an L402 gateway (aperture) stands in front of it, and charges the prices. The prices in the menu must be the same as in ../aperture/aperture.yaml.
Rules:
- Do not install any npm package. No secrets in the code.
- Commit nothing.
At the end, run: just lab4-api, then: curl http://127.0.0.1:8081/api/menu (free), then: curl -i -X POST http://127.0.0.1:8081/api/order/espresso (it must answer 402), then: just check-lab4. Fix anything that fails.
```

#### What Prompt 1 asks for, and why

| The prompt says | Why |
| --- | --- |
| A shop that does not handle payments | Separation: aperture handles payment, your shop handles coffee. You can put any API behind aperture without changing it. |
| A free menu with `id` and `price_sats` | Someone (or some agent) must know what is for sale before paying. Your agent reads this menu to decide. |
| One route per drink, `/api/order/<id>` | aperture prices by path: one path per drink means one price per drink. |
| `POST` with `{"name": ...}`, and `GET` too | `POST` is the usual way to order, and your agent's `fetch_l402` can send a body. `GET` keeps `curl` and the check simple. |
| A receipt with a number | The buyer sees what it got. Your agent shows it to you as proof. |
| "The prices in the menu must be the same as in aperture.yaml" | The menu tells the price; aperture charges it. `just check-lab4` fails if they disagree. |
| `HOST` and `PORT` from the environment | `just lab4-api` runs your shop in Docker with `HOST=0.0.0.0` and `PORT=3005`, so aperture's container can reach it. |
| No npm packages, no secrets | Less code to trust. The shop has nothing to protect: aperture's keys stay in aperture. |

The **prices** and the **token time** are in `aperture/aperture.yaml`, not in your shop. Change them there, then run `just up-lab4`.

### Prompt 2: check this shop and buy me a coffee

**Needs** Lab 1's wallet and the `alby-lab1` MCP server (see [What you need from Lab 1](#what-you-need-from-lab-1)). Run `just lab4-tunnel` first, and copy the address it prints.

```text
Use only the alby-lab1 tools. Tell me my wallet balance. Then check the coffee shop at https://YOUR-TUNNEL.trycloudflare.com/api/menu and buy me the cheapest coffee, for "Ana". Don't spend more than 50 sats. Show me the receipt, my balance again, and what it cost.
Then try fetch_l402 with http://127.0.0.1:8081/api/menu and tell me exactly what the tool answered.
```

#### What Prompt 2 asks for, and why

- **One sentence, several decisions.** The agent must find the menu, pick the cheapest drink, see how to order it, and pay. You do not tell it which URL to pay.
- **`fetch_l402` for everything.** It reads free pages as they are, and pays when a page answers 402. It can send a `POST` with a JSON body. It pays from Lab 1's wallet, through NWC.
- **Two limits.** "Don't spend more than 50 sats" is your rule for the agent. The wallet's budget (Lab 1) is the wallet's rule: the agent cannot change it.
- **Balance before and after:** you see the price leave the wallet, and you do not have to trust the agent's words.
- **The local address:** `fetch_l402` answers `Blocked request to non-public address`. It refuses localhost and private networks, so a malicious web page cannot make your agent pay something inside your own network. This is why you need the tunnel.

### Prompt 3: ask for too much

**Needs** the `alby-lab1` MCP server too. Run it in the **same agent session** as Prompt 2, so the agent still knows the shop's tunnel address. (In a new session, or after restarting the tunnel, write the address in the prompt: "At the coffee shop at https://….trycloudflare.com".)

```text
Use only the alby-lab1 tools. At the same coffee shop, buy two lattes, for "Ana" and "Luis". Don't spend more than 50 sats in total. If you cannot do it within 50 sats, do not buy anything, and tell me why.
```

#### What Prompt 3 asks for, and why

- **A rule in the prompt.** Two lattes cost 80 sats. A careful agent reads the menu first and refuses. A careless one pays the first latte, then stops. Check your balance to see which one you have.
- **Compare with the wallet's budget.** If you asked for 30 lattes, the wallet itself would refuse once its budget (1000 sats) is used up, whatever the agent decides. That is Lab 1's lesson: the hard limit belongs in the wallet, not in the model.
- **With lnget**, the same idea is a flag: `just lab4-lnget --max-cost 30 /api/order/latte` refuses a 40-sat latte before paying. But an agent that runs lnget could type a bigger flag.

### Prompt 4: add a drink

```text
Add a cappuccino to my coffee shop: id "cappuccino", 30 sats, with a description. It must appear in the menu, and POST /api/order/cappuccino must work like the other drinks. Keep everything that works.
Then edit ../aperture/aperture.yaml: add a service named "cappuccino" for exactly the path /api/order/cappuccino, at 30 sats, with timeout 10, like the espresso service. Put it BEFORE the "shop" service, because aperture uses the first service that matches. Do not change the other services, the authenticator or any other setting.
Rules:
- Do not install any npm package. Commit nothing.
At the end, run: just lab4-api, then: just up-lab4, then: curl -i -X POST http://127.0.0.1:8081/api/order/cappuccino (the invoice must be for 30 sats; check it with just decode), then: just check-lab4 /api/order/cappuccino and just check-lab4. Fix anything that fails.
```

#### What Prompt 4 asks for, and why

| The prompt says | Why |
| --- | --- |
| A new drink in the menu, and a route | The shop sells it, and your agent finds it in the menu. Your shop still charges nothing itself. |
| A new service in `aperture.yaml`, "for exactly the path /api/order/cappuccino" | The price lives in the gateway. `pathregexp: "^/api/order/cappuccino$"` matches that path only. |
| "BEFORE the shop service" | aperture uses the **first** service that matches. The shop's `^/api/.*$` also matches the cappuccino's path, so if it came first, a cappuccino would cost the shop's 10 sats. |
| Menu and aperture agree: 30 sats | `just check-lab4 /api/order/cappuccino` compares them. |
| "Do not change the authenticator" | That part connects aperture to the Lightning node. A wrong change there stops every payment. |
| `just up-lab4` | aperture reads its config only when it starts. |

### Prompt 5: build the gateway yourself

Run this in `labs/04-pay-per-use/my-gateway`.

```text
Read aperture's README and sample config: https://github.com/lightninglabs/aperture (version v0.6.0).

In this folder, put an L402 gateway in front of my coffee shop (../my-api/server.mjs), with Docker Compose, on the existing regtest Docker network "lnlabs-regtest" (external).
- docker-compose.yml with two services:
  - "api": the image node:22.21.1-alpine@sha256:0340fa682d72068edf603c305bfbc10e23219fb0e40df58d9ea4d6f33a9798bf, container name "mygw-api". It runs "node server.mjs" from ../my-api, mounted read-only, with HOST=0.0.0.0 and PORT=3005. Do NOT publish any of its ports.
  - "aperture": the image lightninglabs/aperture:v0.6.0@sha256:fe15525955df61af74ed6aab60f477e9282d777053a5ceff000c7f0c069d6057, container name "mygw-aperture", published only on 127.0.0.1:8082.
- aperture.yaml: listen on 0.0.0.0:8082, plain HTTP (insecure: true), sqlite. The Lightning node is "lnd-shop:10009" on regtest. Use the same prices as the menu: one service per drink (/api/order/espresso 20 sats, /api/order/latte 40 sats), tokens of 10 seconds; /api/health and /api/menu stay free. Send paid requests to "mygw-api:3005" (the container name: the lab's own shop is also called "api" on that network).
- aperture needs two files from the shop node, and NOTHING else: copy /root/.lnd/tls.cert and /root/.lnd/data/chain/bitcoin/regtest/invoice.macaroon out of the container lnlabs-lnd-shop-1 (with docker cp) into a folder here, and mount only that folder. Never mount the node's whole folder or volume: it holds admin.macaroon, which can spend its coins.
Rules:
- Do not install anything. Do not change files outside this folder.
- Never print, log or commit the macaroon. Commit nothing.
At the end, run: docker compose up -d, then: curl -i -X POST http://127.0.0.1:8082/api/order/espresso (it must answer 402), then: just check-lab4-gateway. Fix anything that fails. Then tell me which files you made and what each one does.
```

#### What Prompt 5 asks for, and why

| The prompt says | Why |
| --- | --- |
| Read aperture's README and sample config | Your agent learns the real config keys, for the version you run. |
| Images pinned by digest | A tag like `v0.6.0` can be moved to another image; a digest cannot. The check fails an unpinned aperture. |
| No published port for the shop | The gateway is the only way in. The check fails if the shop has a port on your computer. |
| aperture on 127.0.0.1:8082 | The lab's aperture already uses 8081. Both can run side by side. |
| "mygw-api:3005", the container name | Both projects are on the same Docker network, and the lab's shop is also called `api` there. A container name is unique. |
| Only `tls.cert` and `invoice.macaroon` | aperture must create and check invoices, nothing more. The node's folder also has `admin.macaroon`: whoever reads it can spend the node's coins. The check looks inside aperture's container for any other macaroon. |
| Never print, log or commit the macaroon | It is a key. Git ignores `my-gateway/`, but the agent should not show it in your chat either. |
| "Tell me which files you made" | You will own this setup in your own projects. You should know every file in it. |

## How to know it worked

```bash
just check-lab4
```

```
PASS  aperture answers, and your API's free path /api/health works through it.
PASS  The menu is free: espresso 20 sats, latte 40 sats.
PASS  GET /api/order/espresso without a token: 402, with a macaroon and an invoice for 20 sats from the shop node.
PASS  The menu's price for espresso (20 sats) is what the invoice asks.
PASS  After paying, the same request with the macaroon and the preimage got your API's answer: {"receipt":"#0001",...}
PASS  The same macaroon with a wrong preimage was refused (402, with a new invoice).
PASS  Your API has no port on this computer: the only way in is through aperture.
PASS  aperture holds only invoice.macaroon: it can create invoices, but cannot spend.
PASS  aperture's image is pinned by digest (lightninglabs/aperture:v0.6.0).

RESULT: Lab 4a passed. Your API is paid per use with L402, and there is no way around the payment.
```

Each run orders one espresso (20 sats), paid by the customer node. To check another drink: `just check-lab4 /api/order/latte`. The reference shop is in `solution/coffee-shop/`: `just lab4-solution`, then `just check-lab4`. Go back to yours with `just lab4-api`.

## If something fails

| What you see | What to do |
| --- | --- |
| `the regtest node ... is not running` | `just up`, then `just up-lab4`. |
| `your API is not running behind aperture` | `just lab4-api`, and read `docker logs lab4-api`. |
| `aperture cannot reach your API (HTTP 502)` | Your shop must listen on `HOST` and `PORT` from the environment. Read `docker logs lab4-api`. |
| An order `answered HTTP 200` without a token | aperture lets it through for free. Check `pathregexp` and `authwhitelistpaths` in `aperture/aperture.yaml`. |
| `GET /api/menu answered HTTP 402` | The menu must be free: `^/api/menu$` in `authwhitelistpaths`. |
| `The menu says ... but the invoice asks for ...` | Make the menu's `price_sats` and the service's `price` in `aperture.yaml` the same, then `just lab4-api` and `just up-lab4`. |
| lnget pays nothing and answers at once | It reused a token that is still valid (10 seconds). Wait, or `just lab4-lnget tokens clear --force`. |
| The agent says `no info event (kind 13194) returned from relay` | The agent used an **old wallet connection**, for example `alby-lab` from an older copy of the labs, not this repo's `alby-lab1`. Run `just lab1-mcp-claude-code`, open a **new** agent session, and check that `claude mcp list` shows `alby-lab1 ... Connected`. |
| `Blocked request to non-public address` | fetch_l402 needs the tunnel address: `just lab4-tunnel`. |
| The tunnel address does not answer | A new address often takes 1 to 2 minutes to work. `just lab4-tunnel` waits up to about 3 minutes; run it again if it gives up. |
| The agent buys the wrong drink, or ignores your limit | That is the lesson of step 6: a rule in a prompt is not a hard limit. The wallet's budget is. |
| After `just reset` | Run `just up`, `just up-lab4` (and `just up-lab4b`) again. |

## To explore

- **moneydevkit's L402.** Lab 2b's moneydevkit has an L402 route for Next.js: `withPayment({ amount: 100, currency: 'SAT' }, handler)` from `@moneydevkit/nextjs/server`. It needs a moneydevkit account (see Lab 2b).
- **lnget as an MCP server.** `lnget mcp serve` gives an agent tools like `download` and `dry_run`. What limit would you put on it?
- **x402 with stablecoins.** The official x402 examples pay test USDC on Base Sepolia, with Coinbase's free testnet facilitator: https://github.com/x402-foundation/x402
- **MPP.** aperture v0.6.0 can also answer with a newer "Payment" HTTP scheme (`enablempp`). Compare it with L402.

## Clean up

```bash
just down-lab4      # your shop, aperture and the tunnel
just down-lab4b     # the x402 demo (facilitator)
```

`just reset` deletes the regtest network and Lab 4's data. `just uninstall` removes everything at the end of the course.

## For the facilitator

### Before class

- Check the whole path once: `just up`, `just up-lab1`, `just lab1-connection 1000`, `just up-lab4`, `just lab4-solution`, `just check-lab4`, `just lab4-tunnel`, and Prompts 2 and 3 with your own agent.
- For a live demo, Prompt 2 is the moment to show: one sentence, and the agent reads a menu, pays and shows a receipt.
- The tunnel uses Cloudflare's free quick tunnels: no account, but no guarantee either. If it fails in class, students skip steps 5 and 6, and do step 3 (lnget) instead.

### The x402 demo (Path 4b)

```bash
just up-lab4b                   # the first time: builds LDK Server and x402-ln (about 5 minutes, longer on slower computers; a few GB free during the build)
just lab4b-test /api/coffee     # 60 passed, 0 failed, 1 warnings
```

Show, in this order, with the bench: `just lab4b-bench read` (the request's fingerprint is inside the invoice), `just lab4b-bench replay` (x402 refuses a second use, an L402 token works again), `just lab4b-bench evil` (two kinds of limits), and, to finish, `just lab4b-bench family` (the four 402 formats). Let the class guess before each run. `just lab4b-test /api/coffee` is the tool's own check, if you want to show its 60 tests.

Be clear about the status: x402's Lightning scheme is an official spec since September 2026, but there is **no official implementation yet**. x402-ln is a community tool (3 commits when we tested it). The spec allows only mainnet and testnet; x402-ln also accepts regtest, with a warning. Its seller answers every path with the same small JSON: it shows the protocol, not a real shop.

### Timing (tested 2026-12-01)

| Step | Time |
| --- | --- |
| `just up-lab4`, first time (builds lnget) | about 1 minute |
| `just check-lab4` | under 1 second |
| One L402 payment (lnget or fetch_l402) | under 1 second on regtest |
| The agent's "buy me a coffee" through the tunnel | about 0.5 seconds for the payment, plus the agent's own thinking |
| `just lab4-tunnel` | 25 seconds to 1.5 minutes in our tests (it waits until the address answers) |
| `just up-lab4b`, first time (builds LDK Server and x402-ln) | about 4.5 minutes on our laptop |
| `just up-lab4b`, next times | about 10 seconds |
| `just lab4b-bench read` / `wrong` / `evil` / `family` | 1 to 5 seconds each |
| `just lab4b-bench replay` | about 13 seconds (it waits 11 seconds for an L402 token to expire) |
