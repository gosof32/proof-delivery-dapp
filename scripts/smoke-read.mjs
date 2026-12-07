// Read-only smoke test against the live Proof-of-Delivery Subscription contract
// on GenLayer Studionet. Uses the same read helpers as the app. No wallet, no key, no writes.
//   npm run smoke:studionet            (or: node scripts/smoke-read.mjs [contractAddress])
import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import {
  readConfig,
  readStats,
  readSubscription,
} from "../src/lib/delivery.js";

const address = process.argv[2] || process.env.CONTRACT_ADDRESS || "0x7bD94AcEf548DF1D5fF43CF8F1821D7E3146f3D2";
const client = createClient({ chain: studionet });

let ok = true;
const fail = (msg) => {
  ok = false;
  console.log(`✗ ${msg}`);
};

const config = await readConfig(client, address);
console.log(
  `config: period ${config.period_days_min}-${config.period_days_max}d · ` +
    `check interval ${config.min_check_interval_s}s · create interval ${config.min_create_interval_s}s · ` +
    `max ${config.max_subscriptions} subs / ${config.max_subscriptions_per_subscriber} per subscriber · kinds ${config.source_kinds}`,
);
if (Number(config.period_days_min) !== 1 || Number(config.period_days_max) !== 90) fail("period_days limits mismatch (expected 1-90)");
if (Number(config.min_check_interval_s) !== 3600) fail("min_check_interval_s mismatch (expected 3600)");

const stats = await readStats(client, address);
console.log(
  `stats: ${stats.subscriptions} subscriptions, ${stats.checks} checks ` +
    `(${stats.checks_delivered} delivered, ${stats.checks_not_delivered} not delivered, ${stats.checks_unreadable} unreadable), ` +
    `${stats.periods_paid} periods paid, ${stats.periods_unpaid} unpaid, ${stats.cancels} cancels, ` +
    `locked ${stats.locked_balance} wei`,
);
if (Number(stats.subscriptions) < 1) fail("expected at least 1 subscription (demo #1)");

// Subscription #1 is the live demo created at deploy time (2026-12-07):
// provider = subscriber = deployer wallet, 0.000001 GEN/period, 7-day periods,
// Atom source gosof32.atom, deliverable "weekly progress report".
const sub = await readSubscription(client, address, 1);
console.log(
  `sub #1: ${sub.status} · ${sub.amount_per_period} wei/period · ${sub.period_days}d · ` +
    `${sub.source_kind} ${sub.source_url} · "${sub.deliverable_desc}" · balance ${sub.balance} wei`,
);
if (sub.source_url !== "https://github.com/gosof32.atom") fail(`sub #1 source_url = ${sub.source_url}`);
if (sub.source_kind !== "atom") fail(`sub #1 source_kind = ${sub.source_kind}`);
if (sub.deliverable_desc !== "weekly progress report") fail(`sub #1 deliverable_desc = ${sub.deliverable_desc}`);
if (String(sub.amount_per_period) !== "1000000000000") fail(`sub #1 amount_per_period = ${sub.amount_per_period} (expected 1000000000000 wei)`);
if (Number(sub.period_days) !== 7) fail(`sub #1 period_days = ${sub.period_days} (expected 7)`);
if (sub.status !== "ACTIVE") fail(`sub #1 status = ${sub.status} (expected ACTIVE)`);

console.log(ok ? "SMOKE OK" : "SMOKE MISMATCH");
process.exit(ok ? 0 : 1);
