import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CONTRACT_ADDRESS, CHAIN_ID, EXPLORER_BASE, CONTRACT_REPO, DEMO_SUBSCRIPTION_ID } from "./config.js";
import { createReadClient, connectWallet, writeAndFinalize } from "./lib/wallet.js";
import {
  DEMO_EXAMPLE,
  readStats,
  readConfig,
  readSubscriptionDetail,
  listSubscriptions,
  subscriptionsOfSubscriber,
  checkSourceUrl,
  validateCreateForm,
  validateSubscriptionId,
  validatePeriod,
  parseWriteReturn,
  shortAddr,
  weiToGen,
  OUTCOME_TONE,
} from "./lib/delivery.js";
import SubscriptionCard from "./components/SubscriptionCard.jsx";
import TxLog from "./components/TxLog.jsx";

let logSeq = 0;

export default function App() {
  const readClient = useMemo(() => createReadClient(), []);
  const [wallet, setWallet] = useState(null); // { address, client, provider }
  const [walletError, setWalletError] = useState("");
  const [stats, setStats] = useState(null);
  const [config, setConfig] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [txLog, setTxLog] = useState([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  // Create form
  const [form, setForm] = useState({
    provider: "",
    amountPerPeriodGen: DEMO_EXAMPLE.amount_per_period_gen,
    depositGen: DEMO_EXAMPLE.deposit_gen,
    periodDays: String(DEMO_EXAMPLE.period_days),
    sourceUrl: DEMO_EXAMPLE.source_url,
    sourceKind: DEMO_EXAMPLE.source_kind,
    deliverableDesc: DEMO_EXAMPLE.deliverable_desc,
  });
  const [formError, setFormError] = useState("");
  const [sourceCheck, setSourceCheck] = useState(null);

  // Lookup
  const [lookupId, setLookupId] = useState(String(DEMO_SUBSCRIPTION_ID));
  const [detail, setDetail] = useState(null);
  const [detailError, setDetailError] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);

  // My subscriptions + recent list
  const [mine, setMine] = useState([]);
  const [recent, setRecent] = useState([]);
  const [listError, setListError] = useState("");

  const busyRef = useRef(false);
  const setBusyBoth = (v) => {
    busyRef.current = v;
    setBusy(v);
  };

  const upsertLog = useCallback((id, patch) => {
    setTxLog((prev) => {
      const i = prev.findIndex((e) => e.id === id);
      if (i < 0) return [{ id, ...patch }, ...prev].slice(0, 20);
      const next = [...prev];
      next[i] = { ...next[i], ...patch };
      return next;
    });
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([readStats(readClient, CONTRACT_ADDRESS), readConfig(readClient, CONTRACT_ADDRESS)]);
      setStats(s);
      setConfig(c);
      setLoadError("");
    } catch (e) {
      setLoadError(`Could not read the contract (${e?.message ?? e}). The Studionet RPC may be unreachable from here — retry in a moment.`);
    }
  }, [readClient]);

  useEffect(() => {
    refreshStats();
  }, [refreshStats]);

  const refreshRecent = useCallback(async () => {
    try {
      const list = await listSubscriptions(readClient, CONTRACT_ADDRESS, 0, 10);
      setRecent(list);
    } catch (e) {
      setListError(`Could not list subscriptions: ${e?.message ?? e}`);
    }
  }, [readClient]);

  useEffect(() => {
    refreshRecent();
  }, [refreshRecent]);

  const loadDetail = useCallback(
    async (id) => {
      const n = validateSubscriptionId(id);
      setDetailLoading(true);
      setDetailError("");
      try {
        const d = await readSubscriptionDetail(readClient, CONTRACT_ADDRESS, n);
        setDetail(d);
      } catch (e) {
        setDetail(null);
        setDetailError(`Subscription #${n}: ${e?.message ?? e}`);
      } finally {
        setDetailLoading(false);
      }
    },
    [readClient],
  );

  useEffect(() => {
    loadDetail(DEMO_SUBSCRIPTION_ID);
  }, [loadDetail]);

  const refreshMine = useCallback(async () => {
    if (!wallet?.address) {
      setMine([]);
      return;
    }
    try {
      const list = await subscriptionsOfSubscriber(readClient, CONTRACT_ADDRESS, wallet.address);
      setMine(list);
    } catch (e) {
      setListError(`Could not list your subscriptions: ${e?.message ?? e}`);
    }
  }, [readClient, wallet]);

  useEffect(() => {
    refreshMine();
  }, [refreshMine]);

  const onConnect = async () => {
    setWalletError("");
    try {
      const w = await connectWallet();
      setWallet(w);
      setForm((f) => (f.provider ? f : { ...f, provider: w.address }));
    } catch (e) {
      setWalletError(e?.message ?? String(e));
    }
  };

  const onDisconnect = () => setWallet(null);

  async function runWrite({ label, functionName, args, value = 0n, after }) {
    if (!wallet?.client) {
      setWalletError("Connect your wallet first.");
      return null;
    }
    if (busyRef.current) return null;
    setBusyBoth(true);
    setNotice("");
    const id = ++logSeq;
    upsertLog(id, { label, phase: "signing", tone: "mute" });
    try {
      const { hash, result } = await writeAndFinalize({
        walletClient: wallet.client,
        readClient,
        address: CONTRACT_ADDRESS,
        account: wallet.address,
        functionName,
        args,
        value,
        onUpdate: (u) => {
          if (u.phase === "pending" || u.phase === "poll") {
            upsertLog(id, { phase: u.phase, hash: u.hash, tone: "mute" });
          } else if (u.phase === "fee-retry") {
            upsertLog(id, { phase: "fee-retry", tone: "warn" });
          } else if (u.phase === "finalized") {
            upsertLog(id, { phase: "finalized", hash: u.hash, tone: "good", detail: u.result?.returnValue ? `Returned: ${u.result.returnValue}` : undefined });
          }
        },
      });
      if (!result?.ok) {
        throw new Error(result?.error ?? "Transaction did not finalize successfully.");
      }
      const returned = parseWriteReturn(result.returnValue);
      if (after) await after({ hash, result, returned });
      await refreshStats();
      await refreshRecent();
      await refreshMine();
      return { hash, result, returned };
    } catch (e) {
      upsertLog(id, { phase: "error", tone: "bad", error: e?.message ?? String(e) });
      return null;
    } finally {
      setBusyBoth(false);
    }
  }

  const onCreate = async (e) => {
    e.preventDefault();
    setFormError("");
    setSourceCheck(null);
    let clean;
    try {
      clean = validateCreateForm(form);
    } catch (err) {
      setFormError(err?.message ?? String(err));
      return;
    }
    const res = await runWrite({
      label: `Create subscription (provider ${shortAddr(clean.provider)}, ${weiToGen(clean.amountWei)} GEN/period, ${clean.periodDays}d)`,
      functionName: "create_subscription",
      args: [clean.provider, clean.amountWei, clean.periodDays, clean.sourceUrl, clean.sourceKind, clean.deliverableDesc],
      value: clean.depositWei,
      after: async ({ returned }) => {
        const sid = returned?.subscription_id ?? returned?.id;
        setNotice(
          sid
            ? `Subscription #${sid} created. Escrow locked: ${weiToGen(clean.depositWei)} GEN. Period 1 starts now.`
            : "Subscription created (id not parsed from the receipt — look it up below).",
        );
        if (sid) {
          setLookupId(String(sid));
          await loadDetail(sid);
        }
      },
    });
    if (res === null) setFormError("Create failed — see the transaction log below.");
  };

  const onCheckSource = async () => {
    setSourceCheck(null);
    setFormError("");
    try {
      const r = await checkSourceUrl(readClient, CONTRACT_ADDRESS, form.sourceUrl, form.sourceKind);
      setSourceCheck(r);
    } catch (e) {
      setFormError(`Source check failed: ${e?.message ?? e}`);
    }
  };

  const onCheck = async (subId, period) => {
    const p = validatePeriod(period);
    await runWrite({
      label: `Check subscription #${subId}, period ${p}`,
      functionName: "check",
      args: [subId, p],
      after: async ({ returned }) => {
        const tone = returned?.outcome ? OUTCOME_TONE[returned.outcome] ?? "mute" : "mute";
        setNotice(
          returned?.outcome
            ? `Period ${p} of subscription #${subId}: ${returned.outcome} — paid ${weiToGen(returned.paid ?? 0)} GEN.`
            : `Check of subscription #${subId} period ${p} finalized.`,
        );
        // Show the outcome tone in the log's last entry is handled by runWrite; refresh detail.
        void tone;
        await loadDetail(subId);
      },
    });
  };

  const onResume = async (subId) => {
    await runWrite({
      label: `Resume subscription #${subId}`,
      functionName: "resume",
      args: [subId],
      after: async () => {
        setNotice(`Subscription #${subId} resumed — ACTIVE again.`);
        await loadDetail(subId);
      },
    });
  };

  const onCancel = async (subId) => {
    await runWrite({
      label: `Cancel subscription #${subId} (refund remaining escrow)`,
      functionName: "cancel",
      args: [subId],
      after: async ({ returned }) => {
        setNotice(
          returned?.refunded !== undefined
            ? `Subscription #${subId} cancelled — refunded ${weiToGen(returned.refunded)} GEN to you.`
            : `Subscription #${subId} cancelled.`,
        );
        await loadDetail(subId);
      },
    });
  };

  const fillDemo = () =>
    setForm((f) => ({
      ...f,
      amountPerPeriodGen: DEMO_EXAMPLE.amount_per_period_gen,
      depositGen: DEMO_EXAMPLE.deposit_gen,
      periodDays: String(DEMO_EXAMPLE.period_days),
      sourceUrl: DEMO_EXAMPLE.source_url,
      sourceKind: DEMO_EXAMPLE.source_kind,
      deliverableDesc: DEMO_EXAMPLE.deliverable_desc,
    }));

  return (
    <div className="page">
      <header className="hero">
        <h1>Proof-of-Delivery Subscription</h1>
        <p className="lede">
          Lock GEN in escrow and pay a provider per period <strong>only when GenLayer validators
          agree the provider delivered that period</strong> — verified against a public Atom feed
          or a text page. No admin keys, no fees. The only money moves are deposit in, per-period
          release, and cancel refund.
        </p>
        <div className="contract-line">
          <span>Contract (Studionet, chain {CHAIN_ID})</span>
          <code className="mono">{CONTRACT_ADDRESS}</code>
          <a href={`${EXPLORER_BASE}/address/${CONTRACT_ADDRESS}`} target="_blank" rel="noreferrer">Explorer</a>
          <a href={CONTRACT_REPO} target="_blank" rel="noreferrer">Contract source</a>
        </div>
      </header>

      {loadError && <div className="banner bad">{loadError}</div>}
      {notice && <div className="banner good">{notice}</div>}

      <section className="panel wallet-panel">
        <h2>Wallet</h2>
        {wallet ? (
          <div className="wallet-connected">
            <span>
              Connected: <strong className="mono">{wallet.address}</strong> (Studionet)
            </span>
            <button type="button" onClick={onDisconnect}>Disconnect</button>
          </div>
        ) : (
          <div className="wallet-connect">
            <p>Connect an EIP-1193 wallet (MetaMask or similar). The app switches it to GenLayer Studionet (chain 61999). Your key never leaves the wallet.</p>
            <button type="button" onClick={onConnect}>Connect wallet</button>
          </div>
        )}
        {walletError && <div className="error">{walletError}</div>}
      </section>

      {stats && (
        <section className="panel stats-panel">
          <h2>On-chain stats</h2>
          <div className="stat-grid">
            <div><strong>{stats.subscriptions}</strong><span>subscriptions</span></div>
            <div><strong>{weiToGen(stats.locked_balance)} GEN</strong><span>locked in escrow</span></div>
            <div><strong>{stats.checks}</strong><span>checks run</span></div>
            <div><strong>{stats.periods_paid}</strong><span>periods paid</span></div>
            <div><strong>{stats.periods_unpaid}</strong><span>periods unpaid</span></div>
            <div><strong>{stats.cancels}</strong><span>cancels</span></div>
          </div>
          {config && (
            <p className="hint">
              Limits: period {config.period_days_min}–{config.period_days_max} days · one check per hour per
              subscription · one create per minute per subscriber · max {config.max_subscriptions_per_subscriber} open
              subscriptions per subscriber · kinds: {config.source_kinds?.join(", ")}.
            </p>
          )}
        </section>
      )}

      <section className="panel">
        <h2>Create a subscription</h2>
        <form onSubmit={onCreate} className="form">
          <label>
            Provider address
            <input
              value={form.provider}
              onChange={(e) => setForm({ ...form, provider: e.target.value })}
              placeholder="0x… (who gets paid per delivered period)"
              spellCheck={false}
            />
          </label>
          <div className="form-row">
            <label>
              Amount per period (GEN)
              <input
                value={form.amountPerPeriodGen}
                onChange={(e) => setForm({ ...form, amountPerPeriodGen: e.target.value })}
                placeholder="0.000001"
                inputMode="decimal"
              />
            </label>
            <label>
              Deposit / escrow (GEN)
              <input
                value={form.depositGen}
                onChange={(e) => setForm({ ...form, depositGen: e.target.value })}
                placeholder="0.000003"
                inputMode="decimal"
              />
            </label>
            <label>
              Period days (1–90)
              <input
                value={form.periodDays}
                onChange={(e) => setForm({ ...form, periodDays: e.target.value })}
                placeholder="7"
                inputMode="numeric"
              />
            </label>
          </div>
          <label>
            Source URL (https, public host)
            <input
              value={form.sourceUrl}
              onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })}
              placeholder="https://github.com/gosof32.atom"
              spellCheck={false}
            />
          </label>
          <div className="form-row">
            <label>
              Source kind
              <select value={form.sourceKind} onChange={(e) => setForm({ ...form, sourceKind: e.target.value })}>
                <option value="atom">atom — feed timestamps in the period window</option>
                <option value="text">text — page quote bound to the period</option>
              </select>
            </label>
            <label>
              Deliverable description
              <input
                value={form.deliverableDesc}
                onChange={(e) => setForm({ ...form, deliverableDesc: e.target.value })}
                placeholder="weekly progress report"
              />
            </label>
          </div>
          <p className="hint">
            Deposit must cover at least one period. Period 1 starts when the transaction finalizes.
            For <strong>atom</strong>, DELIVERED means some feed entry&apos;s &lt;updated&gt; timestamp falls inside
            the period window. For <strong>text</strong>, the LLM&apos;s quote must occur verbatim on the page and
            reference the period (a date in the window, or the deliverable&apos;s key word).
          </p>
          <div className="actions">
            <button type="submit" disabled={busy || !wallet}>
              {wallet ? "Create subscription (payable)" : "Connect wallet to create"}
            </button>
            <button type="button" onClick={fillDemo} disabled={busy}>Fill demo example</button>
            <button type="button" onClick={onCheckSource} disabled={busy}>Check source URL</button>
          </div>
          {sourceCheck && (
            <div className={sourceCheck.ok ? "banner good" : "banner bad"}>
              {sourceCheck.ok
                ? `Source OK: ${sourceCheck.url} (${sourceCheck.kind})`
                : `Source rejected: ${sourceCheck.error || "invalid source"}`}
            </div>
          )}
          {formError && <div className="error">{formError}</div>}
        </form>
      </section>

      <section className="panel">
        <h2>Look up a subscription</h2>
        <form
          className="lookup"
          onSubmit={(e) => {
            e.preventDefault();
            loadDetail(lookupId);
          }}
        >
          <input
            value={lookupId}
            onChange={(e) => setLookupId(e.target.value)}
            placeholder="Subscription ID"
            inputMode="numeric"
            aria-label="Subscription ID"
          />
          <button type="submit" disabled={detailLoading}>Look up</button>
          <button type="button" disabled={detailLoading} onClick={() => { setLookupId(String(DEMO_SUBSCRIPTION_ID)); loadDetail(DEMO_SUBSCRIPTION_ID); }}>
            Demo #1
          </button>
        </form>
        {detailLoading && <p className="hint">Loading…</p>}
        {detailError && <div className="error">{detailError}</div>}
        {detail && (
          <SubscriptionCard
            sub={detail.sub}
            period={detail.period}
            nextPeriod={detail.nextPeriod}
            history={detail.history}
            account={wallet?.address}
            busy={busy}
            onCheck={onCheck}
            onResume={onResume}
            onCancel={onCancel}
          />
        )}
      </section>

      {wallet && mine.length > 0 && (
        <section className="panel">
          <h2>Your open subscriptions</h2>
          {mine.map((s) => (
            <div key={s.id} className="mine-row">
              <span>
                <strong>#{s.id}</strong> · {s.status} · {weiToGen(s.amount_per_period)} GEN / {s.period_days}d · escrow {weiToGen(s.balance)} GEN · provider {shortAddr(s.provider)}
              </span>
              <button type="button" onClick={() => { setLookupId(String(s.id)); loadDetail(s.id); }}>Open</button>
            </div>
          ))}
        </section>
      )}

      {recent.length > 0 && (
        <section className="panel">
          <h2>Recent subscriptions</h2>
          {recent.map((s) => (
            <div key={s.id} className="mine-row">
              <span>
                <strong>#{s.id}</strong> · {s.status} · {weiToGen(s.amount_per_period)} GEN / {s.period_days}d · {s.source_kind} · {shortAddr(s.subscriber)} → {shortAddr(s.provider)}
              </span>
              <button type="button" onClick={() => { setLookupId(String(s.id)); loadDetail(s.id); }}>Open</button>
            </div>
          ))}
        </section>
      )}
      {listError && <div className="error">{listError}</div>}

      <section className="panel">
        <h2>Transactions</h2>
        <TxLog entries={txLog} />
      </section>

      <footer className="footer">
        <p>
          Proof-of-Delivery Subscription — contract{" "}
          <a href={CONTRACT_REPO} target="_blank" rel="noreferrer">gosof32/genlayer-proof-delivery-subscription</a>{" "}
          (78 direct-mode tests, all passing) · this app{" "}
          <a href="https://github.com/gosof32/proof-delivery-dapp" target="_blank" rel="noreferrer">gosof32/proof-delivery-dapp</a>.
          A subscription only means something if the subscriber accepts the source: a feed the provider controls can
          fake delivery forever. Testnet only — Studionet GEN has no value.
        </p>
      </footer>
    </div>
  );
}
