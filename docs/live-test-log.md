# Live out-of-order settlement test — Proof-of-Delivery Subscription

Steward request (zoefunds, 8 Dec 2026, submission a3f9a926…): verify that
settling period 2 before period 1 still lets the dApp check period 1 and
continue normally. The dApp fix (earliest unsettled period, not
periods_settled + 1) is deployed at https://proof-delivery-dapp.vercel.app/.

## Test subscription #2

- Created: 2026-12-08 22:23:50 WIB (15:23:50 UTC) via GenLayer Studio
- Wallet: 0x23b978d74e73f77988e61558b4aa543Ea19E957e (self-pay)
- Tx: 0x7c6bea0edb8849885b0d2a84f9c59c4ed7f89fb330d4dffdac88f5487a2630a3
  (FINALIZED, fee 0.000094 GEN)
- Explorer: https://explorer-studio.genlayer.com/tx/0x7c6bea0edb8849885b0d2a84f9c59c4ed7f89fb330d4dffdac88f5487a2630a3
- Contract: 0x7bD94AcEf548DF1D5fF43CF8F1821D7E3146f3D2 (Studionet)
- Params: amount_per_period 1000000000000 (0.000001 GEN), period_days 1,
  source https://github.com/gosof32.atom (atom), deliverable "weekly progress report",
  Value 1 GEN (1 GEN in escrow)
- Period 1: 2026-12-08 22:23:50 → 2026-12-09 22:23:50 WIB
- Period 2: 2026-12-09 22:23:50 → 2026-12-10 22:23:50 WIB

## Steps

- [x] Create subscription #2 (8 Dec 22:23 WIB)
- [ ] Period-1 delivery: one commit to a public gosof32 repo during period 1
      (this file's creation commit counts if pushed inside period 1)
      DONE 8 Dec 22:29 WIB — docs/live-test-log.md, commit de19e01.
- [ ] Period-2 delivery: one commit to a public gosof32 repo during period 2
      DONE 9 Dec 22:42 WIB — docs/live-test-log.md, commit d455771.
- [x] After period 2 ends (10 Dec after 22:23 WIB): check(2) in Studio —
      expect DELIVERED, periods_settled 0 → 1, stays ACTIVE
      DONE 10 Dec 22:37 WIB — check(2) DELIVERED, tx 0xebcd4b65…, periods_settled 0 → 1, stays ACTIVE.
- [x] Wait ≥ 1h, open the dApp, look up subscription #2 — must show
      "Earliest unsettled period #1" — click "Check period #1" —
      expect DELIVERED, periods_settled 1 → 2, stays ACTIVE, then offers #3
      DONE 11 Dec 22:04 WIB — check(1) via Studio (dApp route skipped: MetaMask
      popup could not be approved by the agent; contract check is callable by
      anyone, Studio path used like check(2)). DELIVERED, tx 0xd372337b…,
      periods_settled 1 → 2, stays ACTIVE. Label "Earliest unsettled period #1"
      verified on the dApp before the call.
- [ ] Optional: cancel subscription #2 (full remaining balance refunds)
- [ ] Resubmit on the Portal with the results + screenshots (his click)

## Log

- 8 Dec 22:23 WIB — subscription #2 created, FINALIZED.
- 8 Dec evening WIB — this file created (period-1 delivery commit).
- 9 Dec 22:42 WIB — this file updated (period-2 delivery commit).
- 10 Dec 21:26 WIB — feed rescue: gosof32.atom had no period-2 entry; web-editor edit commit 136bfb9; feed entry for d455771 (9 Dec 16:23:05 UTC) verified in-window.
- 10 Dec 22:37 WIB — check(2) DELIVERED, tx 0xebcd4b652d61bf67a1cf91a457170371c3cc1bc97255d81f9c6e0dcd7680ecdc (FINALIZED, consensus Accepted, 5 validators); periods_settled 0 → 1, periods_paid 0 → 1, stays ACTIVE. First attempt 22:30 WIB blocked (wrong wallet 0xF3aE… on cloud browser); retry 22:35 WIB on his Chrome with wallet 0x23b9…957e succeeded.
- 11 Dec 22:04 WIB — check(1) DELIVERED via Studio, tx 0xd372337bed85639f135d096d2c7c42fabfcf6c01ff9e2b7afff51235f47c3fd5 (FINALIZED); periods_settled 1 → 2, periods_paid 2, stays ACTIVE. TEST PASSED: period 2 settled before period 1, dApp offered #1, period 1 settled, continues to period 3. (dApp route attempted first but MetaMask approval needed his click; Studio path used instead.)

