// Regression test for the steward ACTION NEEDED (8 Dec 2026, zoefunds):
// the dApp's check action must select an actually unsettled period, not
// periods_settled + 1. The contract permits out-of-order settlement, so when
// period 2 settles before period 1, periods_settled is 1 and +1 points at the
// already-settled period 2, leaving period 1 unreachable from the UI.
//
// Run: node scripts/test-next-period.mjs  (or: npm test)
// No network, no wallet: the genlayer-js client is stubbed with canned reads.

import { strict as assert } from "node:assert";
import { readSubscriptionDetail, settledPeriodsFromHistory } from "../src/lib/delivery.js";

function makeClient({ sub, history, periods }) {
  return {
    async readContract({ functionName, args }) {
      if (functionName === "get_subscription") return sub;
      if (functionName === "get_period_history") return history;
      if (functionName === "get_period") {
        const p = args[1];
        const found = (periods ?? []).find((x) => x.period === p);
        if (!found) throw new Error(`no period ${p}`);
        return found;
      }
      throw new Error(`unexpected read ${functionName}`);
    },
  };
}

function period(p, { ended, settled }) {
  return {
    subscription_id: 99,
    period: p,
    window_start: "2026-12-09T00:00:00Z",
    window_end: "2026-12-10T00:00:00Z",
    ended,
    settled,
  };
}

function subWith(periodsSettled) {
  return {
    id: 99,
    subscriber: "0x0000000000000000000000000000000000000001",
    provider: "0x0000000000000000000000000000000000000001",
    amount_per_period: "1000000000000",
    period_days: 1,
    start_at: "2026-12-09T00:00:00Z",
    source_url: "https://github.com/gosof32.atom",
    source_kind: "atom",
    deliverable_desc: "weekly progress report",
    deliverable_token: "weekly",
    balance: "1000000000000000000",
    periods_settled: String(periodsSettled),
    periods_paid: String(periodsSettled),
    status: "ACTIVE",
    created_at: "2026-12-09T00:00:00Z",
    last_check_at: "",
    last_status: "",
    last_reason: "",
    last_body_sha256: "",
    check_count: String(periodsSettled),
    total_paid: "0",
    total_refunded: "0",
    ended_at: "",
    ended_reason: "",
  };
}

function historyEntry(period, outcome) {
  return {
    n: 1,
    at: "2026-12-11T00:00:00Z",
    by: "0x0000000000000000000000000000000000000001",
    period,
    window_start: "2026-12-09T00:00:00Z",
    window_end: "2026-12-10T00:00:00Z",
    source_status: outcome,
    outcome,
    evidence: "",
    reason: "ok",
    body_sha256: "",
    http_status: 200,
    paid: 0,
    state_before: "ACTIVE",
    state_after: "ACTIVE",
  };
}

let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (e) {
    console.log(`FAIL ${name}: ${e.message}`);
    process.exitCode = 1;
  }
}

// 1. The steward's scenario: period 2 settled, period 1 NOT settled.
//    Old code returned periods_settled + 1 = 2 (already settled). Fixed code
//    must return 1.
await check("steward scenario: period 2 settled first -> selects period 1", async () => {
  const client = makeClient({
    sub: subWith(1),
    history: [historyEntry(2, "DELIVERED")],
    periods: [period(1, { ended: true, settled: "" }), period(2, { ended: true, settled: "DELIVERED" })],
  });
  const d = await readSubscriptionDetail(client, "0x0", 99);
  assert.equal(d.nextPeriod, 1);
  assert.equal(d.period.settled, "");
  assert.equal(d.period.ended, true);
});

// 2. Fresh subscription: nothing settled -> period 1.
await check("fresh subscription -> selects period 1", async () => {
  const client = makeClient({
    sub: subWith(0),
    history: [],
    periods: [period(1, { ended: false, settled: "" })],
  });
  const d = await readSubscriptionDetail(client, "0x0", 99);
  assert.equal(d.nextPeriod, 1);
});

// 3. In-order, caught up: periods 1-2 settled, period 3 not ended yet.
await check("in-order caught up -> selects upcoming period 3", async () => {
  const client = makeClient({
    sub: subWith(2),
    history: [historyEntry(2, "DELIVERED"), historyEntry(1, "DELIVERED")],
    periods: [period(3, { ended: false, settled: "" })],
  });
  const d = await readSubscriptionDetail(client, "0x0", 99);
  assert.equal(d.nextPeriod, 3);
  assert.equal(d.period.ended, false);
});

// 4. UNREADABLE does not settle: history has an UNREADABLE check on period 1,
//    periods_settled is still 0 -> period 1 is still the target.
await check("UNREADABLE history entry does not count as settled", async () => {
  const client = makeClient({
    sub: subWith(0),
    history: [historyEntry(1, "UNREADABLE")],
    periods: [period(1, { ended: true, settled: "" })],
  });
  const d = await readSubscriptionDetail(client, "0x0", 99);
  assert.equal(d.nextPeriod, 1);
});

// 5. Wider gap: periods 2 and 3 settled out of order, period 1 still open.
await check("gap: periods 2+3 settled, period 1 open -> selects period 1", async () => {
  const client = makeClient({
    sub: subWith(2),
    history: [historyEntry(3, "DELIVERED"), historyEntry(2, "NOT_DELIVERED")],
    periods: [
      period(1, { ended: true, settled: "" }),
      period(2, { ended: true, settled: "NOT_DELIVERED" }),
      period(3, { ended: true, settled: "DELIVERED" }),
    ],
  });
  const d = await readSubscriptionDetail(client, "0x0", 99);
  assert.equal(d.nextPeriod, 1);
});

// 6. Unit: settledPeriodsFromHistory only counts DELIVERED / NOT_DELIVERED.
await check("settledPeriodsFromHistory ignores UNREADABLE", async () => {
  const s = settledPeriodsFromHistory([
    historyEntry(1, "UNREADABLE"),
    historyEntry(2, "DELIVERED"),
    historyEntry(3, "NOT_DELIVERED"),
  ]);
  assert.deepEqual([...s].sort(), [2, 3]);
});

console.log(`\n${passed}/6 passed`);
if (process.exitCode) console.log("FAILED");
