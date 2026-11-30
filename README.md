# Lightning + AI: labs

Hands-on labs for the course **"Lightning + AI: Tools to Build"**, course 7 of Lightning Path by B4OS. There are four classes of 90 minutes each.

You do not need to be a software engineer. You build with your own coding agent, and each lab gives you prompts, checkpoints and a command that tells you whether it worked.

## What you need

- Docker Desktop, or Docker Engine with Compose v2
- git
- Node.js 22 or newer
- [just](https://just.systems), a command runner. On a Mac: `brew install just`. On Linux or WSL: see https://just.systems/man/en/packages.html
- your coding agent. The labs use Claude Code. With ChatGPT, Gemini or Grok, read [Following the labs with another agent](docs/other-agents.md)

On Windows, run everything inside WSL 2.

## Look before you install

Nothing on this list is installed for you. To see what the labs would download and change, without changing anything:

```bash
just doctor      # what you have, free disk, busy ports
just plan lab1   # what "just up-lab1" would download and write
```

[What gets installed](docs/what-gets-installed.md) lists every image, package and port, who publishes each one, and how to use your own. `just uninstall` removes it all at the end.

## How to start

```bash
git clone https://github.com/f3r10/lightning-ia-labs.git
cd lightning-ia-labs
just up
just
```

`just up` starts a private test network called **regtest**. Its coins have no value. It runs Bitcoin Core, two Lightning nodes (a "shop" and a "customer"), an open channel between them, and a relay.

| Command | What it does |
| --- | --- |
| `just up` | Start the test network |
| `just status` | Show what is running |
| `just mine 6` | Mine blocks |
| `just invoice 1000` | Create an invoice on the shop node |
| `just pay lnbcrt...` | Pay an invoice from the customer node |
| `just reset` | Delete all local test data and start clean |

## Labs

| Lab | Class | What you do |
| --- | --- | --- |
| [Lab 1: Agent with a budget](labs/01-agent-with-a-budget/README.md) | 1 | Connect your agent to a wallet, and see the wallet refuse a payment above the budget |
| [Lab 2: Sell](labs/02-sell/README.md) | 2 | Build a store that marks an order as paid only after the invoice settles |
| [Lab 3: A wallet in your app](labs/03-wallet-in-your-app/README.md) | 3 | 3a: build a self-custodial Lightning wallet in a web page, with Breez SDK. [3b](labs/03-wallet-in-your-app/wavelength.md): give an app its own Ark wallet with Wavelength, and make it pay prizes |

More labs are added here as each one passes its check from a clean clone.

## To explore

- [Lightning Ecommerce](https://github.com/f3r10/lightning-ecommerce): an idea from the course author, still in development.

## Security

Read [docs/security.md](docs/security.md). The main rule: API keys and NWC connection strings live on the server, never in the page and never in a chat.

## More documents

- [Versions](docs/VERSIONS.md)
- [Gotchas](docs/GOTCHAS.md)
- [Following the labs with another agent](docs/other-agents.md)
- [What gets installed](docs/what-gets-installed.md)

## License

[MIT](LICENSE)
