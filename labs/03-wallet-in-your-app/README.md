# Lab 3: A wallet in your app

## Goal

Build a **self-custodial** Lightning wallet that runs inside a web page, **only by giving prompts to your agent**. Self-custodial means the person holds the keys, not a company and not your server.

Then add features one prompt at a time, and write the last two prompts yourself: the rules that stop a wallet from paying too much. An AI agent that pays for you in Lab 4 needs exactly those rules.

## What you will build

```
Your browser: the page + the Breez SDK (the wallet lives here)
      |                          |
      | files only               | payments
      v                          v
Your server (server.mjs)     Spark operators and Lightspark (regtest, a test network)
```

- **Breez SDK** is a kit for wallets. It is "nodeless": you run no Lightning node. It uses **Spark**, a Bitcoin layer where a group of operators co-sign transfers, and connects Spark to Lightning.
- The wallet runs **in the browser**. Your server only sends files. It never sees the keys.
- **Regtest** here is Breez's free test network, run by Lightspark. Its coins have no value. It needs no API key and no account.

Some words used in this lab:

- **Recovery phrase:** 12 words that are the wallet's key. Whoever has them owns the wallet.
- **Passkey:** a key that your device keeps, unlocked with your fingerprint, face or PIN. The wallet can come from a passkey, so there are no words to write down.
- **Faucet:** a web page that gives free test coins.
- **Content-Security-Policy (CSP):** a rule that your server sends with the page. It tells the browser where the page may load scripts from and talk to. It stops a stolen script from sending your keys away.

### The two paths

| | Path 3a: Breez SDK (this page) | Path 3b: Wavelength ([wavelength.md](wavelength.md)) |
| --- | --- | --- |
| Whose wallet | One per user, in their browser | One for the app, on its server |
| Technology | Spark, connected to Lightning | Ark, connected to Lightning by swaps |
| Test network | Breez's regtest (no API key) | Signet, a public test network (no API key) |
| You build | A web wallet, feature by feature | A prize app that pays from its own wallet, plus the wallet's MCP server for your agent |
| Needs | Google Chrome | Docker. Before class: about 20 minutes to build and fund |

Path 3b is described in [wavelength.md](wavelength.md). The rest of this page is Path 3a.

## Before class

1. Install what the [main README](../../README.md) lists, and **Google Chrome**: the checks use it.
2. Run this once, with a good internet connection:

   ```bash
   just up-lab3
   ```

   It installs the Breez SDK and two small packages into `labs/03-wallet-in-your-app/node_modules`. No Docker is needed.

## Start

```bash
just up-lab3
mkdir -p labs/03-wallet-in-your-app/my-wallet
```

Open your agent in `labs/03-wallet-in-your-app/my-wallet`.

## Steps

### Build the wallet

1. **Build it.** Use [Prompt 1](#prompt-1-build-the-wallet). Before you paste it, read [what Prompt 1 asks for](#what-prompt-1-asks-for-and-why): every line is there for a reason.

2. **Start it in your own terminal**, and keep that terminal open:

   ```bash
   cd labs/03-wallet-in-your-app/my-wallet && node server.mjs
   ```

   Open **http://localhost:3003**. Use `localhost`, not `127.0.0.1`: passkeys need it later.

   Your agent may start the server for you, but agents stop the programs they started when the session ends. Your own terminal keeps it running.

3. **Create a wallet.** Type a name and click "Create a new wallet". Write the 12 words on paper.

   ✅ You see your balance (0) and a Spark address that starts with `sparkrt1`.

4. **Get test coins.** Open https://app.lightspark.com/regtest-faucet. Paste your Spark address and click "Send Funds".

   ✅ After a minute or less, your balance changes by itself. You did not reload the page.

5. **Open it again from the words.** Reload the page. Type the same name and your 12 words, and click "Open my wallet".

   ✅ The same balance and the same address. Your wallet was never on the server: it came back from the words.

6. **Run the check.**

   ```bash
   just check-lab3
   ```

   ✅ The last line starts with `RESULT: Lab 3a passed.` If a line says `FAIL`, give that line and its "What to do" line to your agent.

### Add features

Each feature is one prompt. After each one:

- try it in the browser;
- run `just check-lab3-features`. It opens two **check wallets** in your page: one creates an invoice with your Receive feature, the other pays it with your Pay feature. A feature you have not built yet shows `NOT YET`;
- run `just check-lab3` again. It must still pass.

The first time, the pay check shows `NOT YET` and an address: the check wallets need test coins. Send them 10,000 sats from the faucet, wait a minute, and run the check again. You do this only once.

In class, do steps 7 to 10. Your facilitator may choose differently.

7. **Open it with a passkey.** Use [Prompt 2](#prompt-2-a-passkey). Then click "Create a wallet with a passkey", with a new wallet name.

   ✅ Your device asks for your fingerprint, face or PIN, and the wallet opens with no words to write down. Reload, and sign in with the same passkey: the same wallet. `just check-lab3-features passkey` shows `PASS`.

   If your device says it does not support **PRF** (the passkey feature the wallet needs), delete that passkey in your password manager and try once more with a new name. If it still fails, use the 12 words: they work everywhere.

8. **Receive with Lightning.** Use [Prompt 3](#prompt-3-receive-with-lightning).

   ✅ An invoice for 1000 sats starts with `lnbcrt10u1`, and a QR code appears. `just check-lab3-features receive` shows `PASS`.

9. **Pay.** Use [Prompt 4](#prompt-4-pay). Open a second wallet in a private window, create an invoice there, and pay it from your first wallet.

   ✅ The second wallet's balance grows by itself. `just check-lab3-features pay` shows `PASS`.

10. **Payment history.** Use [Prompt 5](#prompt-5-payment-history).

    ✅ Both wallets list the payment, with its amount and fee. `just check-lab3-features history` shows `PASS`.

### Write your own prompt

In these two steps there is no prompt to copy. You get the goal and the **contract**: the exact names the check uses. You write the prompt yourself.

Today's agents often get these rules right from a short prompt. That is not the end of the step. When software handles money, "the agent says it works" is not enough. So each step has three parts:

- **Write** the prompt from the contract. Look at Prompts 2 to 5 first: their rules are a good start.
- **Question** your agent with the "Prove it" questions, and compare its answers with the code it wrote.
- **Run** the check. It tests the rules from the outside, whatever the agent says.

11. **Ask before paying.** Today your wallet pays as soon as you click. A wallet should show what a payment costs, and wait for a yes.

    The contract:
    - After a click on `pay-button`, the page shows the amount and the fee in an element with id `pay-summary`.
    - Two buttons: `confirm-pay` pays, and `cancel-pay` drops the payment.

    Prove it, by asking your agent:
    - Where does the fee come from, before anything is paid?
    - Which line sends the money? Can anything reach it before the click on `confirm-pay`?
    - What happens if I change the invoice while the summary is showing?

    ✅ `just check-lab3-features confirm` shows `PASS`.

12. **A daily budget.** The person sets the most sats the wallet may spend in one day, fees included. A payment that would go over it is refused.

    The contract:
    - A number field with id `budget`: the most sats the wallet may spend per day, fees included.
    - A refused payment says why, in `pay-result`.

    Prove it, by asking your agent:
    - Where does "what I spent today" come from? What if I reload the page, or open the wallet in another tab?
    - Is the budget checked again after the yes, right before the money leaves?
    - In Lab 4, an AI agent will pay for you. Which of these rules must it follow too? Which other rules would you add?

    ✅ `just check-lab3-features budget` shows `PASS`. It pays twice, reloads your page, opens the wallet again, and tries a third payment that goes over the budget.

## Prompts for your agent

### Prompt 1: build the wallet

```text
Read the Breez SDK docs: https://sdk-doc-spark.breez.technology/llms.txt and the JavaScript install page.

In this folder, build a Lightning wallet that runs in the browser, on Breez's free "regtest" network. The wallet starts from a 12-word recovery phrase.

- server.mjs: a Node server with no npm packages. It listens on 127.0.0.1, port PORT from the environment or 3003. It serves the files in public/, the Breez SDK web build from ../node_modules/@breeztech/breez-sdk-spark/web at /sdk/ (the .wasm file as application/wasm), and only the English wordlist file ../node_modules/@scure/bip39/wordlists/english.js at /wordlist.js. It refuses paths outside those.
- Every answer has a Content-Security-Policy: scripts only from this server (plus 'wasm-unsafe-eval' for the SDK), and connections only to this server and the regtest services: https://0.spark.lightspark.com, https://spark-operator.breez.technology, https://2.spark.flashnet.xyz and https://api.lightspark.com.
- The page has a wallet name (input id "label") and two ways in:
  - "Create a new wallet" (button id "create"): makes a new 12-word BIP39 phrase in the browser (16 random bytes from crypto.getRandomValues, the SHA-256 checksum, the words from /wordlist.js), shows it once in the element with id "seed-phrase" so I can write it down, and opens the wallet.
  - "Open my wallet" (textarea id "words", button id "open"): opens the wallet from the 12 words I type. Refuse words that are not a valid BIP39 phrase, with a clear message.
- Connect with defaultConfig("regtest"), seed { type: "mnemonic", mnemonic }, and set config.realTimeSyncServerUrl to undefined. Use the wallet name for the storage folder.
- After opening, show my balance in sats (id "balance", only the number), my Spark address to receive test coins (id "spark-address"), and a short status message (id "status"). The balance updates by itself when a payment arrives.

Rules:
- The phrase is the wallet's key. Never save it (no localStorage, no cookies, no files), never send it to the server, never log it. Keep it only in memory.
- No API key: regtest does not need one.
- Do not install any npm package. The SDK and the wordlist are already installed in ../node_modules.
- Commit nothing.
At the end, start the server, check with curl that /, /sdk/index.js and /wordlist.js answer 200 with the Content-Security-Policy header, then tell me the command to start it and the address to open (http://localhost:3003).
```

#### The docs link: what is `llms.txt`?

The prompt starts by sending your agent to https://sdk-doc-spark.breez.technology/llms.txt. An **llms.txt** file is a table of contents of a website, written for AI agents: plain text, one link per page, with no menus or scripts to get in the way. Every Breez page is also published as Markdown: add `.md` to its path.

The Breez file starts like this:

> **Breez SDK.** End-to-end SDK for instant, non-custodial bitcoin and stablecoin payments, with bindings for nine languages. Start from the language edition matching your project's dependency.

Then it lists:

- **The language editions:** Rust, Swift, Kotlin, C#, **Javascript (Wasm)**, React Native, Flutter, Python and Go. We use Javascript (Wasm): the SDK is Rust code compiled to WebAssembly, so it runs in a browser.
- **Getting started:** installing the SDK (the "JavaScript install page" in the prompt is `/guide/install_javascript.md`), testing and development, initializing the SDK, getting the SDK info, listening to events, handling errors, logging.
- **Payments:** parsing inputs, receiving, sending, listing payments, and on-chain deposits.
- **More features:** LNURL and Lightning addresses, passkey login (Prompt 2), stablecoins, fiat currencies, fees.
- **Operations and UX:** running on a server, advanced configuration, moving to production, and a UX guide for wallets.

For Prompt 1, the agent needs only a few pages: **installing** (how to load the web build), **initializing** (`defaultConfig` and `connect`), **getting the SDK info** (the balance), **receiving payments** (the Spark address) and **listening to events** (the balance that updates by itself).

Why send the agent to the docs at all? The agent learned about the SDK from old training data. The SDK changes often (this lab uses version 0.28.6), and names change between versions. With the docs, the agent writes code for the SDK you really installed.

#### What Prompt 1 asks for, and why

**The server (`server.mjs`)**

| The prompt says | Why |
| --- | --- |
| No npm packages | Every package is code you must trust. Node's own `http` module is enough to send files. |
| Listens on `127.0.0.1` | Only your computer can reach it, not other people on your Wi-Fi. |
| Serves only `public/`, `/sdk/` and `/wordlist.js`, and refuses other paths | The folder above holds `.env` and `.check-wallets.json`. A request like `/../.env` must not read them. |
| The `.wasm` file as `application/wasm` | The browser compiles the SDK's WebAssembly only when the server gives it this type. |
| Only the English wordlist | The page needs one wordlist, so the server sends one file, nothing else from `node_modules`. |

**The Content-Security-Policy**

The CSP is the wall around your wallet. The page holds the 12 words, so it matters where the page may load code from and send data to.

- **Scripts only from this server:** no script from another site, and no script written inside the HTML. A stolen or injected script cannot run.
- **`'wasm-unsafe-eval'`:** lets the browser compile WebAssembly. The SDK needs it. It does not allow `eval()` on normal JavaScript.
- **Connections only to this server and four regtest services:** the Spark operators that co-sign transfers (Lightspark, Breez, Flashnet), and Lightspark's API, which connects Spark to Lightning. If code in the page tries to send anything to another address, the browser blocks it.

**The page**

- **"Create a new wallet"** follows the BIP39 standard: 16 random bytes (128 bits) from `crypto.getRandomValues`, the browser's secure source of randomness (`Math.random` is not safe for keys). The SHA-256 hash of those bytes gives 4 checksum bits. 132 bits, cut into 11-bit pieces, make 12 numbers, and each number picks one of the 2048 words in `/wordlist.js`. The words are shown **once**, because the page never saves them.
- **"Open my wallet"** checks the words first. The checksum catches most typos. Without this check, a wrong word would quietly open a different, empty wallet, and you would think your coins were gone.
- **The element ids** (`label`, `create`, `seed-phrase`, `words`, `open`, `balance`, `spark-address`, `status`) are the **contract** with `just check-lab3`. The check clicks and reads these ids, so they must be exact.

**Connecting to Breez**

- **`defaultConfig("regtest")`:** the settings for the free test network.
- **`seed: { type: "mnemonic", mnemonic }`:** the SDK makes the wallet's keys from the 12 words.
- **`config.realTimeSyncServerUrl = undefined`:** real-time sync keeps one wallet in step across several devices through a Breez server. It needs an API key, we do not need it, and that server is not in our CSP, so we turn it off.
- **The wallet name as the storage folder:** the SDK keeps the wallet's data (payments, not the words) in the browser's storage (IndexedDB). Each name gets its own folder, so two wallets in one browser do not mix.
- **The balance updates by itself:** the SDK sends **events** when a payment arrives. The page listens to them, so you never need to reload.

**The rules**

- **Never save, send or log the phrase.** Whoever has the words owns the coins. Logs, cookies, `localStorage` and server requests are all places where the words could leak. `just check-lab3` looks for them there.
- **No API key.** Regtest does not need one. A key in a browser page is public anyway (see [To explore](#to-explore)).
- **No new npm packages.** `just up-lab3` already installed exactly what the lab needs, at fixed versions.
- **Commit nothing.** You decide what goes into git, not the agent.
- **Check with curl at the end.** The agent must test its own work: the three files answer, and every answer has the CSP. Then it tells you how to start the server in your own terminal.

### Prompt 2: a passkey

```text
Add a second way to open the wallet: a passkey, so there is no phrase to write down. Read https://sdk-doc-spark.breez.technology/guide/passkey.html.
- A button with id "passkey-create": create a new passkey with PasskeyProvider from the SDK (rpId "localhost"), with createPasskey(). Then call signIn({ label }) on a PasskeyClient with the wallet name, and open the wallet with the seed it returns.
- A button with id "passkey-sign-in": signIn({ label }) with the wallet name, and open the wallet.
- Never call register(): without an API key, it publishes wallet names on public Nostr relays.
- If the passkey does not support the PRF extension, say so in "status", and suggest the 12 words instead.
Rules:
- Keep everything that works, and every element id from before.
- Never save, log or send the recovery phrase or any seed. No API key.
- Do not install any npm package without asking me first. Give its name, exact version and why.
- Restart the server when you are done, then run: just check-lab3 and just check-lab3-features passkey. Fix anything that fails.
- Commit nothing.
```

#### What Prompt 2 asks for, and why

**How a passkey becomes a wallet**

A passkey is a key that your device keeps and never shows to anyone. Normally a website uses it only to check that you are you. The **PRF extension** lets a passkey do one more thing: give the page the same secret number each time you unlock it. The Breez docs put it like this: "No keys or seed phrases are stored. The SDK uses the WebAuthn PRF extension to deterministically derive a seed phrase from the user's passkey on-demand, and regenerates it on each sign-in."

So the passkey replaces the paper with 12 words. The wallet comes back each time you unlock the passkey, and the seed only lives in memory, just like the phrase in Prompt 1.

**The two buttons**

| The prompt says | Why |
| --- | --- |
| `PasskeyProvider` with rpId `"localhost"` | The **rpId** is the website a passkey belongs to. The browser gives the passkey only to that site, so a fake site cannot use it. Our wallet runs at `localhost`, so the passkey belongs to `localhost`. This is why you must open `localhost`, not `127.0.0.1`. |
| `passkey-create`: `createPasskey()`, then `signIn({ label })` | `createPasskey()` makes a new passkey on your device. `signIn` unlocks it and gives back the seed. |
| `passkey-sign-in`: only `signIn({ label })` | You already have a passkey: unlock it and open the same wallet. |
| The wallet name as `label` | One passkey can hold several wallets. The label picks which one, so "personal" and "savings" are two different wallets from one passkey. |

**The rules special to this prompt**

- **Never call `register()`.** `register()` also saves the wallet's label so your other devices can find it. It saves it through **Nostr relays**: public servers that anyone can read. That storage is meant to go through Breez's relay with an API key. We have no key, so we skip `register()`. We use `createPasskey()` and `signIn()` instead, which save nothing anywhere.
- **No PRF, say so.** Some password managers and devices make passkeys without PRF. With them, the SDK cannot make a seed at all. A clear message in `status` and a pointer to the 12 words is better than a page that only fails.

**The rules at the end of Prompts 2 to 5**

Prompts 2 to 5 end with the same rules:

- **Keep everything that works, and every element id from before.** An agent that adds a feature sometimes rewrites the page and drops old parts. The checks use the ids, so a lost id is a broken wallet.
- **Never save, log or send the recovery phrase or any seed.** A passkey seed is a key too, just like the 12 words.
- **Ask before installing a package.** In Prompt 1 the rule was "never". Now the agent may ask, but it must give the name, the exact version and the reason, so you decide what code joins your wallet.
- **Restart the server and run the checks.** The agent tests its own work: `just check-lab3` (nothing broke, nothing leaks) and the check for the new feature.
- **Commit nothing.** You decide what goes into git.

### Prompt 3: receive with Lightning

```text
Add "Receive with Lightning": an amount in sats (input id "invoice-amount") and a button (id "create-invoice") that creates a Lightning invoice with receivePayment. Accept only a whole number of sats, at least 1.
- Show the invoice text (id "invoice") and a QR code of it (an image with id "invoice-qr").
- Draw the QR code on the server: GET /qr.svg?text=INVOICE answers an SVG made with the qrcode package, version 1.5.4, which is already installed in ../node_modules. Accept only text that starts with "lnbcrt", at most 2000 characters. An invoice is public, so it may go to the server; the phrase never does.
Rules:
- Keep everything that works, and every element id from before.
- Never save, log or send the recovery phrase or any seed. No API key.
- Do not install any npm package without asking me first. Give its name, exact version and why.
- Restart the server when you are done, then run: just check-lab3 and just check-lab3-features receive. Fix anything that fails.
- Commit nothing.
```

#### What Prompt 3 asks for, and why

Your Spark address from Prompt 1 receives only from Spark wallets. A **Lightning invoice** lets any Lightning wallet pay you. It is a one-time payment request: it says how much, to whom, and until when.

| The prompt says | Why |
| --- | --- |
| `receivePayment` | The same SDK call as the Spark address in Prompt 1, with another payment method: a Lightning invoice (BOLT11) with an amount. |
| Only a whole number of sats, at least 1 | A sat is the smallest unit a person pays in. 0, -5 or 1.5 make no sense, so the page refuses them before it asks the SDK. |
| Show the invoice text (`invoice`) | You can copy it and paste it into another wallet. |
| It starts with `lnbcrt` | `lnbc` means a Lightning invoice for bitcoin, and `rt` means regtest. A mainnet invoice starts with `lnbc` only. After the prefix comes the amount: `10u` is 10 millionths of a bitcoin, so 1000 sats. |
| A QR code (`invoice-qr`) | A phone wallet can scan it instead of you typing a long text. |

**Why the server draws the QR code**

The CSP lets the page load scripts only from your server, and the page has no build step to bundle a QR library. The `qrcode` package is already installed for Node, so the server draws the QR code and sends it as an SVG picture.

This is the first time the page sends something to the server, so the rule is precise:

- **An invoice is public.** You give it to the person who pays you, so the server may see it. The phrase never goes to the server.
- **Only text that starts with `lnbcrt`, at most 2000 characters.** The server draws regtest invoices and nothing else. It cannot be used to draw any text, and a page bug cannot send it your 12 words by mistake: they do not start with `lnbcrt`, so the server refuses them.
- **Exact version 1.5.4, already installed.** No new package and no surprise update.

### Prompt 4: pay

```text
Add "Pay": a text box (id "pay-input") where I paste a Lightning invoice, and a button (id "pay-button"). Use prepareSendPayment, then sendPayment. Show the result in plain words (id "pay-result"): the amount and the fee when it is paid, or why it failed. Update the balance after.
Rules:
- Keep everything that works, and every element id from before.
- Never save, log or send the recovery phrase or any seed. No API key.
- Do not install any npm package without asking me first. Give its name, exact version and why.
- Restart the server when you are done, then run: just check-lab3 and just check-lab3-features pay. Fix anything that fails.
- Commit nothing.
```

#### What Prompt 4 asks for, and why

This is the first prompt where your wallet sends money out, so the SDK splits paying into two calls:

| The prompt says | Why |
| --- | --- |
| `prepareSendPayment` | Reads the invoice and works out the fee. **Nothing is paid yet.** If the invoice is wrong or expired, it fails here, before any money moves. |
| then `sendPayment` | Sends the money, using exactly what `prepareSendPayment` returned. This is the only call that spends. |
| The result in plain words (`pay-result`) | "Paid 1000 sats, fee 2 sats", or the reason it failed: not enough balance, an expired invoice, an invoice that was already paid. A raw error object tells a person nothing. |
| Update the balance after | You see the money leave at once. |

Today the page calls the two steps one after the other, with no pause. In [step 11](#write-your-own-prompt) you put a question between them: show the amount and the fee from `prepareSendPayment`, and call `sendPayment` only after a yes. That is why the two steps matter.

Pay with a second wallet in a private window: a private window has its own browser storage, so the two wallets do not mix.

### Prompt 5: payment history

```text
Add a payment history: a list with id "payments", newest first. Each line shows if the payment was received or sent, the amount in sats, the fee and the status. It updates by itself when a payment arrives or leaves.
Rules:
- Keep everything that works, and every element id from before.
- Never save, log or send the recovery phrase or any seed. No API key.
- Do not install any npm package without asking me first. Give its name, exact version and why.
- Restart the server when you are done, then run: just check-lab3 and just check-lab3-features history. Fix anything that fails.
- Commit nothing.
```

#### What Prompt 5 asks for, and why

| The prompt says | Why |
| --- | --- |
| A list with id `payments` | The SDK keeps every payment in the wallet's storage. `listPayments` reads them. Nothing comes from your server. |
| Newest first | The payment you just made is the one you look for. |
| Received or sent | The SDK gives one amount, always positive. The type tells you which way the money went. |
| The amount and the fee | The fee is part of what a payment costs. The balance drops by the amount plus the fee. |
| The status | A payment can be **pending** (on its way), **completed** or **failed**. A pending payment is not money you can count on yet. |
| Updates by itself | The same SDK **events** that update the balance (a payment succeeded, is pending, or failed) also refresh the list. |

The history matters for the budget in [step 12](#write-your-own-prompt): "what I spent today" can come from this list, which the wallet keeps even after a reload.

## How to know it worked

```bash
just check-lab3
```

It opens your page in Chrome, with no window. It creates a wallet, opens it again from its 12 words, tries 12 wrong words, and looks for the phrase where it must never be: in the browser's storage, and in what the page sends to your server. It also reads your scripts and your CSP.

```bash
just check-lab3-features            # every feature
just check-lab3-features pay        # one feature: passkey, receive, pay, history, confirm, budget
```

The check wallets' 12 words are in `labs/03-wallet-in-your-app/.check-wallets.json`. Git ignores that file. They hold only test coins.

The reference wallet has every feature of Prompts 1 to 5. Run it with `just lab3-solution`. Steps 11 and 12 have no reference solution, on purpose.

## If something fails

| What you see | What to do |
| --- | --- |
| `Could not start Google Chrome` | Install Google Chrome. The checks need it. |
| `Your wallet does not answer` | Start it in your own terminal (step 2). |
| `does not support the WebAuthn PRF extension` | Delete that passkey in your password manager (in Chrome: chrome://password-manager/passwords, search "localhost"), and try again with a new name. Or use the 12 words. |
| The balance stays at 0 after the faucet | Wait a minute. Check that you pasted the address that starts with `sparkrt1`. |
| `NOT YET` with an address in the pay check | Send 10,000 sats from the faucet to that address, once. |
| The passkey does not work at `127.0.0.1` | Open http://localhost:3003. The passkey belongs to `localhost`. |

## To explore

- **Mainnet.** On mainnet, Breez needs an API key, and in a browser wallet that key is in the page, where anyone can read it. That breaks this course's rule that keys live on the server. Ask your agent: how would you protect a key that must be in the page?
- **Spark itself.** open-ssp is an open-source Spark Service Provider. See `docs/GOTCHAS.md` for what we tried.

## Clean up

```bash
just down-lab3                      # stop the wallet server on port 3003 (yours or the reference one)
just lab3-fresh                     # move my-wallet to old-wallets/, to start again
rm -rf labs/03-wallet-in-your-app/old-wallets
```

The wallets stay in your browser's storage for `localhost:3003`. Your test passkeys stay in your password manager under "localhost": delete them there.
