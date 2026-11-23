"use client";

import { useCallback, useEffect, useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import Pagination from "@/components/Pagination";
import { formatDateTime, isEventReplayable, metaApi, reasonLabel, toMetaError, type EventStatus, type MetaEvent, type MetaUiError, type Paged } from "@/lib/meta";
import { Button, Card, Empty, ErrorPanel, EventStatusPill, Field, inputClass, Loading, Notice } from "./MetaUi";

type Filter = "replayable" | EventStatus;

const FILTERS: { id: Filter; label: string }[] = [
  { id: "replayable", label: "Replayable now" },
  { id: "dead_letter", label: "Retries exhausted" },
  { id: "quarantined", label: "Quarantined" },
  { id: "retrying", label: "Retrying" },
  { id: "received", label: "Waiting" },
  { id: "processing", label: "Processing" },
  { id: "processed", label: "Processed" },
  { id: "ignored", label: "Ignored (not lead events)" },
];

function policyText(e: MetaEvent): string {
  if (e.status === "dead_letter") return "Recoverable: replay once the cause is fixed.";
  if (e.recovery_policy === "terminal") return "Can never be processed (incomplete or not a lead notification). No replay.";
  if (e.recovery_policy === "automatic") return "Recovers automatically when the Page is usable; replay is also possible.";
  if (e.recovery_policy === "manual") return "Replay after the cause is fixed.";
  if (e.status === "processed") return (e.unresolved_leads ?? 0) > 0 ? "Processed, but some of its leads are still unresolved: replay to retry them." : "Fully processed. Nothing to replay.";
  return "";
}

/**
 * Super Admin only (the backend route requires super_admin + a website
 * session). Shows the backend's safe event view: never the payload, lead
 * answers or Meta error text.
 */
export default function MetaEventsPanel({ onChanged }: { onChanged?: () => void }) {
  const [filter, setFilter] = useState<Filter>("replayable");
  const [page, setPage] = useState(1);
  const [list, setList] = useState<Paged<MetaEvent> | null>(null);
  const [error, setError] = useState<MetaUiError | null>(null);
  const [flash, setFlash] = useState<{ tone: "info" | "warning" | "error"; text: string } | null>(null);
  const [confirm, setConfirm] = useState<MetaEvent | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(() => {
    return metaApi
      .events(filter === "replayable" ? { replayable: true } : { status: filter }, page)
      .then((r) => { setList(r); setError(null); })
      .catch((e) => setError(toMetaError(e)));
  }, [filter, page]);
  useEffect(() => { setList(null); load(); }, [load]);

  async function replay(e: MetaEvent) {
    setBusy(e.id);
    setFlash(null);
    try {
      const res = await metaApi.replayEvent(e.id);
      setList((prev) => (prev ? { ...prev, data: prev.data.map((x) => (x.id === e.id ? { ...res.data, unresolved_leads: x.unresolved_leads } : x)) } : prev));
      setFlash({ tone: "info", text: `Event #${e.id} queued for replay. It's processed by the normal webhook worker within a few minutes; refresh to see the outcome.` });
      onChanged?.();
    } catch (err) {
      const m = toMetaError(err);
      setFlash({ tone: m.kind === "conflict" ? "warning" : "error", text: m.message });
      load();
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  }

  return (
    <Card
      title="Webhook events"
      description="Notifications received from Meta. Payloads are never shown; replay re-runs the stored event through the normal pipeline."
      actions={<Button variant="secondary" onClick={() => load()}>Refresh</Button>}
    >
      <div className="mb-4 max-w-xs">
        <Field label="Show">
          <select className={inputClass} value={filter} onChange={(ev) => { setFilter(ev.target.value as Filter); setPage(1); }} aria-label="Event filter">
            {FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </Field>
      </div>
      {flash && <div className="mb-4"><Notice tone={flash.tone} onDismiss={() => setFlash(null)}>{flash.text}</Notice></div>}
      {error ? (
        <ErrorPanel error={error} onRetry={() => load()} />
      ) : list === null ? (
        <Loading label="Loading events…" />
      ) : list.data.length === 0 ? (
        <Empty title={filter === "replayable" ? "No events need replaying." : "No events with this status."} />
      ) : (
        <>
          <ul className="divide-y divide-border/60" aria-live="polite">
            {list.data.map((e) => (
              <li key={e.id} className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">Event #{e.id}</span>
                    <EventStatusPill status={e.status} />
                    {e.quarantine_reason && <span className="text-sm text-foreground/85">{reasonLabel(e.quarantine_reason)}</span>}
                  </div>
                  <p className="text-xs text-foreground/70">
                    Received {formatDateTime(e.received_at)}
                    {e.processed_at && <> · Processed {formatDateTime(e.processed_at)}</>}
                    {" "}· {e.entry_count} entr{e.entry_count === 1 ? "y" : "ies"} · Delivered {e.delivery_count}× · Attempts {e.attempts}
                    {e.unresolved_leads !== null && <> · Unresolved leads {e.unresolved_leads}</>}
                    {e.last_error && <> · Last problem: {e.last_error.category}{e.last_error.code ? ` (${e.last_error.code})` : ""}</>}
                    {e.payload_purged && <> · Payload removed (retention)</>}
                  </p>
                  {policyText(e) && <p className="text-xs text-foreground/80">{policyText(e)}</p>}
                </div>
                {isEventReplayable(e) && <Button busy={busy === e.id} onClick={() => setConfirm(e)}>Replay</Button>}
              </li>
            ))}
          </ul>
          <Pagination page={list.meta.current_page} lastPage={list.meta.last_page} total={list.meta.total} onChange={setPage} />
        </>
      )}

      <ConfirmDialog
        open={confirm !== null}
        title={`Replay event #${confirm?.id ?? ""}?`}
        message={"The stored event is processed again by the normal webhook pipeline. Each lead's account is re-derived from its Facebook Page; if a Page now belongs to a different account the replay is refused. Leads are never imported twice, and existing CRM leads are never changed.\n\nThis action is audited."}
        confirmLabel="Replay event"
        busy={confirm !== null && busy === confirm.id}
        onConfirm={() => confirm && replay(confirm)}
        onCancel={() => setConfirm(null)}
      />
    </Card>
  );
}
