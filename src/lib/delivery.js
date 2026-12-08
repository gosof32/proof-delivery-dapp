// Reads, formatting, validation and write wrappers for the
// Proof-of-Delivery Subscription contract (contracts/proof_delivery_subscription.py).
// The UI mirrors the contract's guards so it only offers actions the contract
// will accept. Everything here is pure except the read* helpers, which take
// an already-created genlayer-js client.

// ---------- contract constants (keep in sync with proof_delivery_subscription.py)

export const SUBSCRIPTION_STATES = ["ACTIVE", "PAUSED", "EXHAUSTED", "CANCELLED"];
export const READING_STATUSES = ["DELIVERED", "NOT_DELIVERED", "UNREADABLE"];
export const SOURCE_KINDS = ["atom", "text"];
export const PERIOD_DAYS_LIMIT = [1, 90];
export const MIN_CHECK_INTERVAL_S = 3600; // one check per hour per subscription
export const MIN_CREATE_INTERVAL_S = 60; // one new subscription per minute per subscriber
export const MAX_SUBSCRIPTIONS = 500;
export const MAX_SUBSCRIPTIONS_PER_SUBSCRIBER = 10;
export const MAX_URL_LEN = 300;
export const MAX_DESC_LEN = 500;
export const HISTORY_LIMIT = 20;

// One-click fill-in for the create form: the demo subscription the contract was
// deployed with. Same source, same deliverable, same 7-day period.
export const DEMO_EXAMPLE = {
  source_url: "https://github.com/gosof32.atom",
  source_kind: "atom",
  period_days: 7,
  amount_per_period_gen: "0.000001",
  deposit_gen: "0.000003",
  deliverable_desc: "weekly progress report",
};

// ---------- formatting

export function fmtTs(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
}

export function shortAddr(a) {
  return a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "";
}

// genlayer-js read results can contain BigInt (u256) and Map values.
// Convert them to plain JSON-safe values before rendering or stringifying.
export function plain(v) {
  if (typeof v === "bigint") return v.toString();
  if (v instanceof Map) return Object.fromEntries([...v.entries()].map(([k, x]) => [k, plain(x)]));
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
}

// GEN (18 decimals) <-> wei. String parsing, no floats: "0.000001" -> 1000000000000n.
export function genToWei(gen) {
  const s = String(gen ?? "").trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error("Amount must be a number in GEN (e.g. 0.000001).");
  const [whole, frac = ""] = s.split(".");
  if (frac.length > 18) throw new Error("Amount has more than 18 decimal places.");
  return BigInt(whole) * 10n ** 18n + BigInt((frac + "0".repeat(18)).slice(0, 18) || "0");
}

export function weiToGen(wei) {
  const w = BigInt(wei ?? 0);
  const whole = w / 10n ** 18n;
  const frac = (w % 10n ** 18n).toString().padStart(18, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : String(whole);
}

// ---------- text for states and check outcomes

export const STATE_TEXT = {
  ACTIVE: "Active — periods can be checked and paid",
  PAUSED: "Paused — a period came back NOT_DELIVERED; resume to continue",
  EXHAUSTED: "Exhausted — escrow is below one period's amount",
  CANCELLED: "Cancelled — remaining escrow was refunded",
};

export const STATE_TONE = { ACTIVE: "good", PAUSED: "warn", EXHAUSTED: "mute", CANCELLED: "mute" };

export const OUTCOME_TEXT = {
  DELIVERED: "Delivered — the period's amount was released to the provider",
  NOT_DELIVERED: "Not delivered — the period settled unpaid and the subscription paused",
  UNREADABLE: "Unreadable — recorded only; the period stays open, nothing paid, nothing paused",
};

export const OUTCOME_TONE = { DELIVERED: "good", NOT_DELIVERED: "warn", UNREADABLE: "mute" };

export const isSubscriber = (sub, account) =>
  Boolean(account && sub?.subscriber && String(sub.subscriber).toLowerCase() === String(account).toLowerCase());

// ---------- reads (client is a genlayer-js client; address is the contract)

export async function readContract(client, address, functionName, args = []) {
  const raw = await client.readContract({ address, functionName, args, stateStatus: "accepted" });
  return plain(raw);
}

export const readStats = (client, address) => readContract(client, address, "get_stats", []);
export const readConfig = (client, address) => readContract(client, address, "get_config", []);
export const readSubscription = (client, address, id) => readContract(client, address, "get_subscription", [id]);
export const readPeriod = (client, address, id, period) => readContract(client, address, "get_period", [id, period]);
export const readPeriodHistory = (client, address, id) => readContract(client, address, "get_period_history", [id]);
export const listSubscriptions = (client, address, offset = 0, limit = 10) =>
  readContract(client, address, "list_subscriptions", [offset, limit]);
export const subscriptionsOfSubscriber = (client, address, addr) =>
  readContract(client, address, "subscriptions_of_subscriber", [addr]);
export const subscriptionsOfProvider = (client, address, addr) =>
  readContract(client, address, "subscriptions_of_provider", [addr]);
export const checkSourceUrl = (client, address, url, kind) =>
  readContract(client, address, "check_source_url", [url, kind]);

// Settled periods from the check history. Only DELIVERED / NOT_DELIVERED settle
// a period — an UNREADABLE check records nothing and leaves the period open,
// so UNREADABLE history entries must NOT count as settled.
export function settledPeriodsFromHistory(history) {
  const settled = new Set();
  for (const h of history ?? []) {
    const n = Number(h?.period);
    if (
      Number.isInteger(n) &&
      n >= 1 &&
      (h?.outcome === "DELIVERED" || h?.outcome === "NOT_DELIVERED")
    ) {
      settled.add(n);
    }
  }
  return settled;
}

// Select the earliest actually-unsettled period. The contract permits
// out-of-order settlement, so `periods_settled + 1` is wrong: if period 2
// settles before period 1, periods_settled is 1 and +1 points at the
// already-settled period 2, leaving period 1 unreachable from the UI.
// The earliest unsettled period is always <= periods_settled + 1 (pigeonhole:
// there are only periods_settled settled periods), so scanning 1..S+1 finds
// it. History proves some periods settled without a read; every other
// candidate is verified with get_period, which also supplies the window the
// UI shows.
export async function findEarliestUnsettledPeriod(client, address, id, sub, history) {
  const settled = settledPeriodsFromHistory(history);
  const upper = Number(sub?.periods_settled ?? 0) + 1;
  const candidates = [];
  for (let p = 1; p <= upper; p += 1) {
    if (!settled.has(p)) candidates.push(p);
  }
  const checks = await Promise.all(
    candidates.map(async (p) => {
      try {
        const per = await readPeriod(client, address, id, p);
        return { p, settled: Boolean(per?.settled), period: per };
      } catch {
        return { p, settled: false, period: null };
      }
    }),
  );
  const found = checks.find((c) => !c.settled);
  if (found) return { nextPeriod: found.p, period: found.period };
  // Unreachable by the pigeonhole bound unless chain state moved mid-load.
  // Fall back to the upcoming period so the UI still shows a window.
  let period = null;
  try {
    period = await readPeriod(client, address, id, upper + 1);
  } catch {
    period = null;
  }
  return { nextPeriod: upper + 1, period };
}

// Load everything the subscription detail needs: the record, its check history,
// and the earliest unsettled period's window.
export async function readSubscriptionDetail(client, address, id) {
  const [sub, history] = await Promise.all([
    readSubscription(client, address, id),
    readPeriodHistory(client, address, id),
  ]);
  const { nextPeriod, period } = await findEarliestUnsettledPeriod(client, address, id, sub, history);
  return { sub, history, period, nextPeriod };
}

// The write returns a dict; the receipt's returnValue carries it as a JSON
// string (tx.js stringifies non-string payloads). Parse it back, or null.
export function parseWriteReturn(value) {
  if (!value) return null;
  if (typeof value === "object") return value;
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

// Next time a check is allowed for this subscription (1h after the last check).
export function nextCheckAt(sub, intervalS = MIN_CHECK_INTERVAL_S) {
  if (!sub?.last_check_at) return null;
  return new Date(sub.last_check_at).getTime() + intervalS * 1000;
}

export function checkAllowed(sub, now = Date.now(), intervalS = MIN_CHECK_INTERVAL_S) {
  const next = nextCheckAt(sub, intervalS);
  return { allowed: next === null || now >= next, nextAt: next };
}

// ---------- validation (mirrors the contract's guards — same messages, same
// order, so the UI rejects exactly what the contract would reject)

const URL_RE = /^https:\/\/([A-Za-z0-9.-]+)(\/[^\s<>"'\\@#]*)?$/;
const HOST_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

export function validateAddress(addr) {
  const s = String(addr ?? "").trim();
  if (!ADDRESS_RE.test(s)) throw new Error("Provider must be a 0x address (40 hex characters).");
  if (s.toLowerCase() === `0x${"0".repeat(40)}`) throw new Error("Provider must not be the zero address.");
  return s;
}

export function validateSubscriptionId(id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1) throw new Error("Subscription ID must be a whole number of 1 or more.");
  return n;
}

export function validatePeriod(period) {
  const n = Number(period);
  if (!Number.isInteger(n) || n < 1) throw new Error("Period must be a whole number of 1 or more.");
  return n;
}

export function validateSourceUrl(raw) {
  const u = String(raw ?? "").trim();
  if (u.length > MAX_URL_LEN) throw new Error(`Source URL is too long (max ${MAX_URL_LEN}).`);
  const m = URL_RE.exec(u);
  if (!m) throw new Error("Source URL must be a plain https URL.");
  if (!HOST_RE.test(m[1].toLowerCase())) throw new Error("Source URL must use a public host name.");
  return u;
}

export function validateSourceKind(kind) {
  const k = String(kind ?? "").trim().toLowerCase();
  if (!SOURCE_KINDS.includes(k)) throw new Error("Source kind must be atom or text.");
  return k;
}

export function validateDeliverableDesc(raw) {
  const s = String(raw ?? "").split(/\s+/).join(" ").trim();
  if (!(s.length >= 1 && s.length <= MAX_DESC_LEN)) {
    throw new Error(`Deliverable description must be 1-${MAX_DESC_LEN} characters.`);
  }
  return s;
}

export function validatePeriodDays(days) {
  const n = Number(days);
  if (!Number.isInteger(n) || n < PERIOD_DAYS_LIMIT[0] || n > PERIOD_DAYS_LIMIT[1]) {
    throw new Error(`Period days must be ${PERIOD_DAYS_LIMIT[0]}-${PERIOD_DAYS_LIMIT[1]}.`);
  }
  return n;
}

// Validate the whole create form; returns the cleaned values the contract takes.
export function validateCreateForm(f) {
  const provider = validateAddress(f.provider);
  const amountWei = genToWei(f.amountPerPeriodGen);
  if (amountWei <= 0n) throw new Error("Amount per period must be > 0.");
  const periodDays = validatePeriodDays(f.periodDays);
  const sourceUrl = validateSourceUrl(f.sourceUrl);
  const sourceKind = validateSourceKind(f.sourceKind);
  const deliverableDesc = validateDeliverableDesc(f.deliverableDesc);
  const depositWei = genToWei(f.depositGen);
  if (depositWei <= 0n) throw new Error("Deposit must be > 0 GEN (send GEN with create_subscription).");
  if (depositWei < amountWei) throw new Error("Deposit must cover at least one period.");
  return { provider, amountWei, periodDays, sourceUrl, sourceKind, deliverableDesc, depositWei };
}
