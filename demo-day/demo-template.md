# Demo day: your 3-minute demo

Class 4 ends with demo day. Each person shows their best project in **3 minutes**, with **a live payment**. Then everyone uses the other projects with a small budget in sats, and leaves two comments on each: what they liked, and what they would improve.

Copy this file, fill in the brackets, and practice once with a timer.

## The 3 minutes

| Time | What you say or show |
| --- | --- |
| 0:00 to 0:30 | **What it does.** One sentence for who it is for and what problem it solves. |
| 0:30 to 1:15 | **Which tools, and why.** Which Lightning tools you used, and why those and not others. |
| 1:15 to 2:30 | **A live payment.** Show it happen: someone pays, or your agent pays, and something changes on screen. |
| 2:30 to 3:00 | **One thing you didn't know was possible** before this course. |

## Fill it in

**Project name:** [name]

**What it does (one sentence):** [For ___, it ___, and you pay ___ with Lightning.]

**The tools, and why:**

- [Tool, for example LNbits / moneydevkit / Breez SDK / Wavelength / aperture]: [why this one]
- [Where the keys and secrets live: in the server, in the user's wallet, in the app's wallet]
- [What sets the spending limit, if an agent pays: the wallet's budget, a client flag, a rule in a prompt]

**The live payment:**

- Who pays: [a classmate's wallet / my agent / the regtest customer node]
- What they pay for: [the thing], and how much: [sats]
- What the audience sees change: [the order turns "paid" / the answer appears / the balance moves]

**One thing I didn't know was possible:** [one sentence]

## Before you present

- [ ] Everything is running: `just status` (regtest), your app, and any lab you need (`just up-lab4`, ...).
- [ ] You did the exact payment once today, from the same wallet you will use.
- [ ] The wallet that pays has enough sats, and its budget allows the payment.
- [ ] No secret on screen: no `.env` file, no NWC connection string, no API key, no recovery words.
- [ ] A plan B: a screenshot or a short recording of the payment, in case the network fails.
- [ ] The font is big enough to read from the back of the room.

## Tips

- **Show, don't list.** One payment that works is worth more than five features described.
- **Say what is tested.** "It works on regtest" and "it works on mainnet" are different claims. Say which one you tested.
- **Keep the agent's part short.** If an agent pays, show the result and the balance, not the whole conversation.
- **Name the limits.** One sentence on what your project does not do yet makes the rest more believable.

## Feedback for the others

For each project you try:

- **What I liked:** [one concrete thing]
- **What I would improve:** [one concrete, kind suggestion]
