# Proof-of-Delivery Subscription — dApp

A subscriber locks GEN in escrow and pays a provider per period **only when GenLayer
validators agree the provider delivered that period**, verified against a public source
(an Atom feed, or a text page). This is the frontend for the Intelligent Contract in
[`gosof32/genlayer-proof-delivery-subscription`](https://github.com/gosof32/genlayer-proof-delivery-subscription)
(contract source included in `contracts/` — the Portal previously rejected a dApp repo
that lacked it).

- **Deployed contract (Studionet, chain 61999):**
  [`0x7bD94AcEf548DF1D5fF43CF8F1821D7E3146f3D2`](https://explorer-studio.genlayer.com/address/0x7bD94AcEf548DF1D5fF43CF8F1821D7E3146f3D2)
  (deployed 2026-12-07 via GenLayer Studio; no constructor args).
- **Demo subscription #1** is live on that contract: provider = subscriber = deployer
  wallet, 0.000001 GEN/period, 7-day periods, Atom source `https://github.com/gosof32.atom`,
  deliverable "weekly progress report". Period 1 ends 2026-12-14. The app loads it by
  default — click **Demo #1**.

## What it does

- **Connect wallet** on Studionet (chain 61999) via any EIP-1193 wallet. The app adds /
  switches the network for you; your key never leaves the wallet.
- **Create a subscription** — provider address, amount per period (GEN), deposit/escrow
  (GEN), period days (1–90), source URL (plain https), source kind (`atom`/`text`),
  deliverable description. The form validates exactly what the contract validates, and
  a **Check source URL** button dry-runs the contract's own source validation before
  you pay. One-click **Fill demo example**.
- **Look up any subscription by id** — status, subscriber, provider, amount/period,
  period days, escrow balance, total paid/refunded, periods settled/paid, source,
  deliverable + key token, start/created times, last check, next period window, and the
  full check history.
- **Check a period** (anyone, `ACTIVE` only, once the period ended, at most once per
  hour), **Resume** (subscriber, `PAUSED` only), **Cancel & refund** (subscriber,
  `ACTIVE`/`PAUSED`/`EXHAUSTED` — full remaining escrow back).
- **Your open subscriptions** and **recent subscriptions** lists.
- **Full transaction lifecycle in the log**: signing → submitted → polling → FINALIZED,
  with the explorer link and the contract's return value. A hash alone is never shown
  as success — success means FINALIZED with consensus agreement and a normal execution.
  Errors (including the chain's fee-policy rejection, retried once with estimated fees)
  are shown in full.

## How the contract settles a period

`check(sub_id, period)` runs validator consensus on the source: for `atom`, DELIVERED
iff some feed entry's `<updated>` timestamp falls inside the period window; for `text`,
the LLM's quote must occur verbatim on the page and reference the period (a date in the
window, or the deliverable's key word). Agreement is exact equality on canonical values
— no tolerance anywhere. DELIVERED pays the provider, NOT_DELIVERED settles unpaid and
pauses the subscription, UNREADABLE records only and changes nothing.

## Run locally

```sh
npm install
npm run dev        # http://localhost:5173
```

Point the app at your own deployment with `VITE_CONTRACT_ADDRESS` (see `.env.example`).

## Build

```sh
npm run build      # outputs dist/
npm run preview    # serve the production build locally
```

## Smoke test (read-only, against the live contract)

```sh
npm run smoke:studionet
```

Reads config, stats and demo subscription #1 from Studionet and asserts the known
values. No wallet, no key, no writes.

## Deploy (Vercel)

The user deploys this repo to Vercel himself (no automated deploys):

1. Push this repo to GitHub (`gosof32/proof-delivery-dapp`).
2. In Vercel: **Add New → Project → Import** the repo.
3. Framework preset: **Vite**. Build command `npm run build`, output directory `dist`.
4. No environment variables needed (the contract address is hard-wired in
   `src/config.js`; set `VITE_CONTRACT_ADDRESS` only to point at a different deployment).
5. Deploy. The build uses relative paths (`base: "./"`), so it also works on any static
   host.

## Repo layout

```
contracts/proof_delivery_subscription.py   # the contract (verbatim copy, sha256-verified)
public/favicon.svg
scripts/smoke-read.mjs                     # read-only smoke test vs live Studionet contract
src/config.js                              # contract address, Studionet, explorer, repo links
src/main.jsx                               # React entrypoint
src/App.jsx                                # wallet, stats, create form, lookup, lists, tx log
src/components/SubscriptionCard.jsx        # subscription detail + check/resume/cancel
src/components/TxLog.jsx                  # transaction lifecycle log
src/lib/wallet.js                          # connect, Studionet switch, write + finalize
src/lib/tx.js                              # receipt interpretation (FINALIZED + consensus)
src/lib/delivery.js                        # reads, GEN math, validation (mirrors the contract)
src/styles.css
```

## Limits, stated honestly

- **The source is provider-chosen and public.** A feed the provider controls can fake
  delivery forever, so a subscription only means something if the subscriber accepts
  the source.
- **One check per hour per subscription**, and a settled period never re-opens.
- **Studionet only, testnet GEN has no value.** The demo subscription #1's escrow is
  3,000,000,000,000 GEN, not 0.000003 GEN — Studio's Value field only accepts whole GEN
  (×10^18); the per-period amount is exactly 0.000001 GEN and the escrow was covered by
  Studio simulated funding, not the deployer's wallet.
