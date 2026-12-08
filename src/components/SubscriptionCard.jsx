import {
  STATE_TEXT,
  STATE_TONE,
  OUTCOME_TEXT,
  OUTCOME_TONE,
  fmtTs,
  shortAddr,
  weiToGen,
  isSubscriber,
  checkAllowed,
} from "../lib/delivery.js";

function Field({ label, children }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <span className="field-value">{children}</span>
    </div>
  );
}

export default function SubscriptionCard({ sub, period, nextPeriod, history, account, busy, onCheck, onResume, onCancel }) {
  if (!sub) return null;
  const mine = isSubscriber(sub, account);
  const allowed = checkAllowed(sub);
  const canCheck = sub.status === "ACTIVE";
  const canResume = mine && sub.status === "PAUSED";
  const canCancel = mine && ["ACTIVE", "PAUSED", "EXHAUSTED"].includes(sub.status);
  const periodEnded = period?.ended === true;

  return (
    <article className="card sub-card">
      <header className="sub-head">
        <h3>
          Subscription #{sub.id}{" "}
          <span className={`badge tone-${STATE_TONE[sub.status] ?? "mute"}`}>{sub.status}</span>
        </h3>
        <span className="sub-state-text">{STATE_TEXT[sub.status]}</span>
      </header>

      <div className="fields">
        <Field label="Subscriber">{shortAddr(sub.subscriber)} <span className="mono">{sub.subscriber}</span></Field>
        <Field label="Provider">{shortAddr(sub.provider)} <span className="mono">{sub.provider}</span></Field>
        <Field label="Amount / period">{weiToGen(sub.amount_per_period)} GEN</Field>
        <Field label="Period length">{sub.period_days} days</Field>
        <Field label="Escrow balance">{weiToGen(sub.balance)} GEN</Field>
        <Field label="Total paid">{weiToGen(sub.total_paid)} GEN</Field>
        <Field label="Total refunded">{weiToGen(sub.total_refunded)} GEN</Field>
        <Field label="Periods settled / paid">{sub.periods_settled} / {sub.periods_paid}</Field>
        <Field label="Source kind">{sub.source_kind}</Field>
        <Field label="Source URL">
          <a href={sub.source_url} target="_blank" rel="noreferrer">{sub.source_url}</a>
        </Field>
        <Field label="Deliverable">{sub.deliverable_desc}</Field>
        <Field label="Deliverable token"><span className="mono">{sub.deliverable_token || "—"}</span></Field>
        <Field label="Started">{fmtTs(sub.start_at)}</Field>
        <Field label="Created">{fmtTs(sub.created_at)}</Field>
        <Field label="Last check">
          {sub.last_check_at ? `${fmtTs(sub.last_check_at)} — ${sub.last_status} (${sub.last_reason || "ok"})` : "—"}
        </Field>
        <Field label="Checks">{sub.check_count}</Field>
        {sub.ended_at && (
          <Field label="Ended">{fmtTs(sub.ended_at)} — {sub.ended_reason}</Field>
        )}
      </div>

      {period && (
        <div className="period-box">
          <strong>Earliest unsettled period #{nextPeriod}</strong>
          <span>
            {" "}{fmtTs(period.window_start)} → {fmtTs(period.window_end)}
            {" · "}
            {period.ended ? "ended" : "still running"}
            {" · "}
            settled: {period.settled || "not yet"}
          </span>
          {!period.ended && <div className="hint">A period can only be checked once it has ended.</div>}
          {nextPeriod <= Number(sub.periods_settled ?? 0) && (
            <div className="hint">An earlier period is still unsettled — it is checked before later periods.</div>
          )}
          {period.settled && <div className="hint">This period was just settled — reload the subscription to pick the next unsettled one.</div>}
        </div>
      )}

      <div className="actions">
        <button
          type="button"
          disabled={busy || !canCheck || !periodEnded || !allowed.allowed}
          onClick={() => onCheck(sub.id, nextPeriod)}
          title={
            !canCheck
              ? "Only ACTIVE subscriptions can be checked"
              : !periodEnded
                ? "The period has not ended yet"
                : !allowed.allowed
                  ? `One check per hour — next check at ${fmtTs(new Date(allowed.nextAt).toISOString())}`
                  : "Anyone may check an ended period"
          }
        >
          Check period #{nextPeriod}
        </button>
        <button type="button" disabled={busy || !canResume} onClick={() => onResume(sub.id)} title={mine ? "Subscriber only, PAUSED only" : "Only the subscriber can resume"}>
          Resume
        </button>
        <button type="button" className="danger" disabled={busy || !canCancel} onClick={() => onCancel(sub.id)} title={mine ? "Refunds the full remaining escrow to you" : "Only the subscriber can cancel"}>
          Cancel &amp; refund
        </button>
      </div>
      {!mine && account && (
        <p className="hint">You are not this subscription&apos;s subscriber — resume and cancel are subscriber-only. Anyone may check an ended period.</p>
      )}
      {!account && <p className="hint">Connect your wallet to check, resume or cancel.</p>}

      {history && history.length > 0 && (
        <details className="history">
          <summary>Check history ({history.length})</summary>
          <ul>
            {history.map((h) => (
              <li key={h.n} className={`tone-${OUTCOME_TONE[h.outcome] ?? "mute"}`}>
                <strong>#{h.n} · period {h.period} · {h.outcome}</strong>
                <span> {fmtTs(h.at)} · by {shortAddr(h.by)}</span>
                <span> · paid {weiToGen(h.paid)} GEN</span>
                {h.evidence && <span> · evidence: <span className="mono">{String(h.evidence).slice(0, 120)}</span></span>}
                {h.reason && h.reason !== "ok" && <span> · reason: {h.reason}</span>}
                <span> · {h.state_before} → {h.state_after}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
