"use client";

import { useState } from "react";
import { formatDate, metaApi, toMetaError, type MetaMetrics, type MetaScope, type MetaUiError } from "@/lib/meta";
import { Button, Card, ErrorPanel, Loading, Notice, Stat } from "./MetaUi";

export type HealthTarget = "pages" | "sync" | "recovery" | "events";

interface Warning {
  text: string;
  target: HealthTarget;
}

/**
 * Concise, actionable warnings from the backend's own counts. Not a second
 * alerting system: the backend raises (throttled) alerts itself; this only
 * reflects current state.
 */
export function healthWarnings(m: MetaMetrics, scope: MetaScope): Warning[] {
  const out: Warning[] = [];
  const n = (count: number, one: string, many: string) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
  if (m.pages.needs_reauth > 0) out.push({ target: "pages", text: `${n(m.pages.needs_reauth, "Page needs", "Pages need")} Meta reconnected.` });
  if (m.pages.connected_unhealthy_subscription > 0)
    out.push({ target: "pages", text: `${n(m.pages.connected_unhealthy_subscription, "connected Page isn't", "connected Pages aren't")} receiving new leads (subscription missing or failed).` });
  if (m.submissions.quarantined > 0) out.push({ target: "recovery", text: `${n(m.submissions.quarantined, "lead needs", "leads need")} attention.` });
  if (m.submissions.dead_letter > 0) out.push({ target: "recovery", text: `${n(m.submissions.dead_letter, "lead has", "leads have")} exhausted automatic retries.` });
  if (m.sync_runs.failed > 0) out.push({ target: "sync", text: `${n(m.sync_runs.failed, "sync has", "syncs have")} stopped and may need attention.` });
  if (m.sync_runs.paused > 0) out.push({ target: "sync", text: `${n(m.sync_runs.paused, "sync is", "syncs are")} paused with more work remaining.` });
  if (scope === "platform" && m.webhook_events) {
    if (m.webhook_events.backlog_older_than_15m > 0) out.push({ target: "events", text: `Webhook backlog: ${n(m.webhook_events.backlog_older_than_15m, "event is", "events are")} waiting longer than 15 minutes. Check that the cron tick runs.` });
    if (m.webhook_events.dead_letter > 0) out.push({ target: "events", text: `${n(m.webhook_events.dead_letter, "webhook event has", "webhook events have")} exhausted retries.` });
  }
  if (scope === "platform" && m.expired_leases) {
    const stuck = m.expired_leases.events + m.expired_leases.sync_runs + m.expired_leases.submissions;
    if (stuck > 0) out.push({ target: "events", text: `${n(stuck, "worker lease has", "worker leases have")} expired; the recovery watchdog will release ${stuck === 1 ? "it" : "them"}.` });
  }
  return out;
}

interface Props {
  scope: MetaScope;
  metrics: MetaMetrics | null;
  error: MetaUiError | null;
  onRefresh: () => void;
  onNavigate: (target: HealthTarget) => void;
}

export default function MetaHealthPanel({ scope, metrics, error, onRefresh, onNavigate }: Props) {
  const [reconciling, setReconciling] = useState(false);
  const [result, setResult] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function reconcile() {
    setReconciling(true);
    setResult(null);
    try {
      const r = (await metaApi.reconcile()).data;
      setResult({
        tone: "success",
        text: `Checked ${r.pages_checked} Page${r.pages_checked === 1 ? "" : "s"} (bounded per run): ${r.needs_reauth} need reconnecting, ${r.unsubscribed} not subscribed, ${r.connections_expired} expired connection${r.connections_expired === 1 ? "" : "s"}.`,
      });
      onRefresh();
    } catch (e) {
      setResult({ tone: "error", text: toMetaError(e).message });
    } finally {
      setReconciling(false);
    }
  }

  if (error) return <Card title="Health"><ErrorPanel error={error} onRetry={onRefresh} /></Card>;
  if (!metrics) return <Card title="Health"><Loading label="Loading health…" /></Card>;

  const warnings = healthWarnings(metrics, scope);

  return (
    <div className="space-y-5">
      <Card
        title={scope === "platform" ? "Platform health (all accounts)" : "Health"}
        description={scope === "platform" ? "Counts across every account. Pages are re-checked with Meta automatically every few hours." : "Your account's Meta lead import at a glance."}
        actions={
          <>
            <Button variant="secondary" onClick={onRefresh}>Refresh</Button>
            {scope === "platform" && <Button onClick={reconcile} busy={reconciling}>Run health check now</Button>}
          </>
        }
      >
        {result && <div className="mb-4"><Notice tone={result.tone} onDismiss={() => setResult(null)}>{result.text}</Notice></div>}
        {warnings.length === 0 ? (
          <Notice tone="success">Everything looks healthy. No Pages, syncs or leads need attention.</Notice>
        ) : (
          <ul className="space-y-2" aria-label="Items needing attention">
            {warnings.map((w, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-900 dark:text-amber-200">
                <span>⚠ {w.text}</span>
                <button type="button" onClick={() => onNavigate(w.target)} className="text-xs font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-primary rounded">
                  View
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Need attention" value={metrics.submissions.quarantined} tone={metrics.submissions.quarantined > 0 ? "warn" : "neutral"} hint={`${metrics.submissions.quarantined_24h} in last 24 h`} />
        <Stat label="Retries exhausted" value={metrics.submissions.dead_letter} tone={metrics.submissions.dead_letter > 0 ? "bad" : "neutral"} />
        <Stat label="Reprocessing" value={metrics.submissions.retrying} />
        <Stat label="Active syncs" value={metrics.sync_runs.active + metrics.sync_runs.pending} hint={`${metrics.sync_runs.pending} queued`} />
        <Stat label="Paused / failed syncs" value={`${metrics.sync_runs.paused} / ${metrics.sync_runs.failed}`} tone={metrics.sync_runs.failed > 0 ? "bad" : metrics.sync_runs.paused > 0 ? "warn" : "neutral"} />
        <Stat label="Pages needing action" value={metrics.pages.needs_reauth + metrics.pages.connected_unhealthy_subscription} tone={metrics.pages.needs_reauth + metrics.pages.connected_unhealthy_subscription > 0 ? "warn" : "neutral"} />
      </div>

      {scope === "platform" && metrics.webhook_events && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-7">
          <Stat label="Webhooks pending" value={metrics.webhook_events.pending} />
          <Stat label="Processing" value={metrics.webhook_events.processing} />
          <Stat label="Retrying" value={metrics.webhook_events.retrying} />
          <Stat label="Backlog > 15 min" value={metrics.webhook_events.backlog_older_than_15m} tone={metrics.webhook_events.backlog_older_than_15m > 0 ? "warn" : "neutral"} />
          <Stat label="Quarantined" value={metrics.webhook_events.quarantined} />
          <Stat label="Dead letters" value={metrics.webhook_events.dead_letter} tone={metrics.webhook_events.dead_letter > 0 ? "bad" : "neutral"} hint={`${metrics.webhook_events.dead_letter_24h} in last 24 h`} />
          <Stat label="Expired leases" value={(metrics.expired_leases?.events ?? 0) + (metrics.expired_leases?.sync_runs ?? 0) + (metrics.expired_leases?.submissions ?? 0)} />
        </div>
      )}

      {metrics.sync_runs.gaps.length > 0 && (
        <Card title="Date ranges not yet covered" description="Unfinished syncs and the part of their range still missing.">
          <ul className="space-y-1.5 text-sm">
            {metrics.sync_runs.gaps.map((g) => (
              <li key={g.sync_run_id} className="flex flex-wrap gap-x-2 text-foreground/85">
                <span className="font-medium">Sync #{g.sync_run_id}</span>
                <span>{formatDate(g.uncovered_from)} – {formatDate(g.uncovered_to)}</span>
                <span className="text-foreground/65">({g.status}{g.reason ? `: ${g.reason.replace(/_/g, " ")}` : ""})</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
